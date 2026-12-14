#!/usr/bin/env python3
"""Process only Call CRM recordings explicitly queued by the pilot account."""

import argparse
import getpass
import io
import json
import re
import shutil
import sys
import tempfile
import time
import wave
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

CONFIG_ERROR = 78


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def config_error(message):
    print(message, file=sys.stderr)
    raise SystemExit(CONFIG_ERROR)


def check_audio_decoder():
    from faster_whisper.audio import decode_audio

    # Exercise Faster Whisper's decoder before reserving a customer's recording.
    sample = io.BytesIO()
    with wave.open(sample, "wb") as wav_file:
        wav_file.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        wav_file.writeframes(bytes(3200))
    sample.seek(0)
    try:
        decode_audio(sample)
    except TypeError as exc:
        if "metadata_errors" not in str(exc):
            raise
        config_error(
            "PyAV est incompatible avec Faster Whisper. Dans cet environnement Python, "
            "installez av==18.1.1 puis relancez le script."
        )


def read_token(path):
    if path is None:
        token = getpass.getpass("Jeton Whisper de Call CRM : ").strip()
    else:
        try:
            if path.stat().st_mode & 0o077:
                config_error("Le fichier du jeton doit être réservé à son propriétaire (chmod 600).")
            token = path.read_text(encoding="utf-8").strip()
        except (OSError, UnicodeError):
            config_error("Impossible de lire le fichier du jeton Whisper.")
    if not re.fullmatch(r"[a-f0-9]{64}", token):
        config_error("Le jeton Call CRM doit contenir 64 caractères hexadécimaux.")
    return token


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="URL HTTPS complète de Call CRM, sans /api")
    parser.add_argument("--watch", action="store_true", help="Attendre les demandes suivantes")
    parser.add_argument("--token-file", type=Path, help="Fichier privé contenant le jeton pour le service systemd")
    args = parser.parse_args()
    url = urlsplit(args.url)
    if (url.scheme != "https" or not url.hostname or url.username or url.password
            or url.query or url.fragment or not url.path.rstrip("/").endswith("/apps/callcrm")):
        parser.error("URL attendue : https://…/index.php/apps/callcrm")

    from faster_whisper import WhisperModel

    check_audio_decoder()
    token = read_token(args.token_file)
    opener = build_opener(NoRedirect)

    def request(path, payload=None):
        data = None if payload is None else json.dumps(payload).encode()
        headers = {"Authorization": f"Bearer {token}"}
        if data is not None:
            headers["Content-Type"] = "application/json"
        return opener.open(Request(f"{args.url.rstrip('/')}/api/transcribe/{path}", data, headers), timeout=60)

    print("Chargement du modèle multilingue small…", flush=True)
    model = WhisperModel("small", device="cpu", compute_type="int8")
    print("Whisper prêt. Seuls les appels demandés dans Call CRM seront traités.", flush=True)
    while True:
        with request("claim-requested", {}) as response:
            calls = json.load(response)["calls"]
        if not calls:
            if not args.watch:
                print("Aucun appel en attente.")
                return
            time.sleep(5)
            continue

        call = calls[0]
        call_id = int(call["id"])
        print(f"Transcription de l’enregistrement {call_id}…", flush=True)
        try:
            with tempfile.TemporaryDirectory(prefix="callcrm-whisper-") as directory:
                audio = Path(directory, "audio")
                with request(f"{call_id}/audio") as response, audio.open("wb") as output:
                    shutil.copyfileobj(response, output)
                segments, info = model.transcribe(str(audio), vad_filter=True)
                result = {
                    "segments": [
                        {"ch": None, "start": segment.start, "end": segment.end, "text": segment.text}
                        for segment in segments
                    ],
                    "model": "faster-whisper small",
                    "language": info.language,
                }
        except (OSError, ValueError, RuntimeError, TypeError) as exc:
            result = {"error": f"Échec de lecture ou de transcription ({type(exc).__name__})."}
            print(result["error"], file=sys.stderr, flush=True)

        with request(str(call_id), {"lease": call["lease"], "result": result}) as response:
            if not json.load(response).get("ok"):
                raise RuntimeError("Call CRM n’a pas confirmé la réception du résultat.")
        if "error" not in result:
            print(f"Transcription {call_id} envoyée à Call CRM.", flush=True)
        if not args.watch:
            return int("error" in result)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except HTTPError as exc:
        if exc.code in (401, 403, 404) or 300 <= exc.code < 400:
            config_error(f"Call CRM a répondu HTTP {exc.code}. Vérifiez l’URL et le jeton de transcription.")
        sys.exit(f"Call CRM a répondu HTTP {exc.code}. Le service réessaiera s’il est géré par systemd.")
    except (URLError, TimeoutError):
        sys.exit("Connexion à Call CRM indisponible.")
    except KeyboardInterrupt:
        sys.exit(130)
