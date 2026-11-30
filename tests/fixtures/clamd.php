<?php
declare(strict_types=1);

namespace OCA\CallCrm\Service;

// Remplace uniquement la connexion à clamd dans ces tests autonomes.
// Le vrai code garde son analyse de type et traite la réponse INSTREAM.
function stream_socket_client(string $address, ?int &$errno, ?string &$error, float $timeout) {
	if ($address !== 'unix:///run/clamav/clamd.sock') {
		throw new \LogicException('Connexion antivirus inattendue.');
	}
	static $peer;
	if (is_resource($peer)) fclose($peer);
	[$socket,$peer] = stream_socket_pair(STREAM_PF_UNIX, STREAM_SOCK_STREAM, STREAM_IPPROTO_IP);
	fwrite($peer,"stream: OK\0");
	stream_socket_shutdown($peer,STREAM_SHUT_WR);
	return $socket;
}

require_once __DIR__.'/../../callcrm/lib/Service/Antivirus.php';
