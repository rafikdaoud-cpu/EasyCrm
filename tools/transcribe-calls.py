#!/usr/bin/env python3
"""Process only Call CRM recordings explicitly queued by the pilot account."""

import argparse
import getpass
import json
import re
import shutil
import sys
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="URL HTTPS complète de Call CRM, sans /api")
    parser.add_argument("--watch", action="store_true", help="Attendre les demandes suivantes")
    args = parser.parse_args()
    url = urlsplit(args.url)
    if (url.scheme != "https" or not url.hostname or url.username or url.password
            or url.query or url.fragment or not url.path.rstrip("/").endswith("/apps/callcrm")):
        parser.error("URL attendue : https://…/index.php/apps/callcrm")

    from faster_whisper import WhisperModel

    token = getpass.getpass("Jeton Whisper de Call CRM : ").strip()
    if not re.fullmatch(r"[a-f0-9]{64}", token):
        parser.error("Le jeton Call CRM doit contenir 64 caractères hexadécimaux.")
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
        except (OSError, ValueError, RuntimeError) as exc:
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
        sys.exit(f"Call CRM a répondu HTTP {exc.code}. Vérifiez l’URL et le jeton.")
    except (URLError, TimeoutError):
        sys.exit("Connexion à Call CRM indisponible.")
    except KeyboardInterrupt:
        sys.exit(130)
