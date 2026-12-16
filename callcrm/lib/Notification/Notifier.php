<?php
namespace OCA\CallCrm\Notification;

use OCP\IURLGenerator;
use OCP\Notification\INotification;
use OCP\Notification\INotifier;
use OCP\Notification\UnknownNotificationException;

/** Notifications Nextcloud de Call CRM : documents envoyés par un client via son lien de dépôt. */
class Notifier implements INotifier {
	public function __construct(private IURLGenerator $url) {}
	public function getID(): string { return 'callcrm'; }
	public function getName(): string { return 'Call CRM'; }
	public function prepare(INotification $n, string $languageCode): INotification {
		if ($n->getApp() !== 'callcrm' || !in_array($n->getSubject(), ['documents_started', 'documents_received', 'wa_routed', 'client_message', 'client_document', 'quality_eval', 'quality_ack', 'wa_wait', 'daily_report', 'colleague_call', 'colleague_callback'], true)) {
			throw new UnknownNotificationException();
		}
		$p = $n->getSubjectParameters();
		$name = trim((string)($p['name'] ?? '')) ?: 'Un client';
		$count = (int)($p['count'] ?? 0);
		if ($n->getSubject() === 'quality_eval') {
			$n->setParsedSubject('Nouvelle évaluation qualité de votre appel.');
			$n->setParsedMessage('Ouvrez « Mes évaluations » pour lire le commentaire et réécouter l’appel.');
			$n->setLink($this->url->linkToRouteAbsolute('callcrm.page.index') . '#evaluation=' . (int)$n->getObjectId());
			$n->setIcon($this->url->getAbsoluteURL($this->url->imagePath('core', 'actions/checkmark.svg')));
			return $n;
		}
		if ($n->getSubject() === 'quality_ack') {
			$text = trim((string)($p['text'] ?? ''));
			$n->setParsedSubject($name . ((int)($p['state'] ?? 0) === 2 ? ' conteste votre évaluation qualité' . ($text !== '' ? ' : « ' . $text . ' »' : '.') : ' a lu et compris votre évaluation qualité' . ($text !== '' ? ' : « ' . $text . ' »' : '.')));
			$n->setLink($this->url->linkToRouteAbsolute('callcrm.page.index') . '#qualite=' . (int)$n->getObjectId());
			$n->setIcon($this->url->getAbsoluteURL($this->url->imagePath('core', 'actions/comment.svg')));
			return $n;
		}
		if ($n->getSubject() === 'colleague_call') {
			$n->setParsedSubject(($p['colleague'] ?? 'Un collègue') . ' a répondu à votre client ' . $name . (($p['at'] ?? '') !== '' ? ' à ' . $p['at'] : '') . '.');
			$n->setParsedMessage('Le client vous reste affecté. Ouvrez la fiche pour voir l’appel et son classement.');
			$n->setLink($this->url->linkToRouteAbsolute('callcrm.page.index') . '#fiche=' . (int)$n->getObjectId());
			$n->setIcon($this->url->getAbsoluteURL($this->url->imagePath('core', 'actions/phone.svg')));
			return $n;
		}
		if ($n->getSubject() === 'colleague_callback') {
			$n->setParsedSubject(($p['colleague'] ?? 'Un collègue') . ' a programmé un rappel pour votre client ' . $name . ' le ' . ($p['at'] ?? '') . '.');
			$n->setParsedMessage('Ce rappel est dans votre liste « À rappeler ».');
			$n->setLink($this->url->linkToRouteAbsolute('callcrm.page.index') . '#fiche=' . (int)$n->getObjectId());
			$n->setIcon($this->url->getAbsoluteURL($this->url->imagePath('core', 'actions/phone.svg')));
			return $n;
		}
		if ($n->getSubject() === 'daily_report') {
			$n->setParsedSubject((string)($p['text'] ?? 'Rapport d’activité') . ' disponible.');
			$n->setParsedMessage('Envoyé aussi par e-mail. Ouvrez Rapport pour le consulter ou choisir une autre période.');
			$n->setLink($this->url->linkToRouteAbsolute('callcrm.page.index') . '#rapport=1');
			$n->setIcon($this->url->getAbsoluteURL($this->url->imagePath('core', 'actions/info.svg')));
			return $n;
		}
		if ($n->getSubject() === 'wa_wait') {
			$h = intdiv((int)($p['minutes'] ?? 0), 60); $m = (int)($p['minutes'] ?? 0) % 60;
			$n->setParsedSubject($name . ' attend une réponse sur WhatsApp depuis ' . ($h ? $h . ' h ' . sprintf('%02d', $m) : $m . ' min') . ' (heures ouvrées).');
			$n->setParsedMessage(($p['owner'] ?? '') !== '' ? 'Conversation suivie par ' . $p['owner'] . '. Relancez-le ou réattribuez la conversation.' : 'Conversation sans commercial : attribuez-la.');
			$n->setLink($this->url->linkToRouteAbsolute('callcrm.page.index') . '#wa=' . (int)$n->getObjectId());
			$n->setIcon($this->url->getAbsoluteURL($this->url->imagePath('core', 'actions/error.svg')));
			return $n;
		}
		if ($n->getSubject() === 'client_message') {
			$what = ['image' => 'une photo', 'document' => 'une pièce jointe', 'audio' => 'un message vocal', 'video' => 'une vidéo'][$p['kind'] ?? ''] ?? 'un message';
			$text = trim((string)($p['text'] ?? ''));
			$wait = (int)($p['waiting_minutes'] ?? 0);
			if ($wait > 0) {
				$n->setParsedSubject($name . ' vous relance sur WhatsApp après ' . $wait . ' min d’attente.');
				$n->setParsedMessage($text === '' ? 'Ouvrez la conversation pour lui répondre.' : '« ' . $text . ' »');
			} else {
				$n->setParsedSubject($name . (($p['kind'] ?? 'text') === 'text' && $text !== '' ? ' vous a écrit sur WhatsApp : « ' . $text . ' »' : ' vous a envoyé ' . $what . ' sur WhatsApp'));
			}
			$n->setLink($this->url->linkToRouteAbsolute('callcrm.page.index') . '#wa=' . (int)$n->getObjectId());
			$n->setIcon($this->url->getAbsoluteURL($this->url->imagePath('core', 'actions/comment.svg')));
			return $n;
		}
		if ($n->getSubject() === 'client_document') {
			$n->setParsedSubject($name . ' a envoyé une pièce par e-mail' . (($p['file'] ?? '') !== '' ? ' : ' . $p['file'] : '') . '.');
			$n->setLink($this->url->linkToRouteAbsolute('callcrm.page.index') . '#fiche=' . (int)$n->getObjectId());
			$n->setIcon($this->url->getAbsoluteURL($this->url->imagePath('core', 'actions/download.svg')));
			return $n;
		}
		if ($n->getSubject() === 'wa_routed') {
			$n->setParsedSubject($name . ' vous attend sur WhatsApp' . (($p['category'] ?? '') !== '' ? ' (' . $p['category'] . ')' : '') . '.');
			$n->setParsedMessage('Le chatbot vous a confié ce client : répondez-lui dans l’onglet WhatsApp.');
			$n->setLink($this->url->linkToRouteAbsolute('callcrm.page.index') . '#fiche=' . (int)$n->getObjectId());
			$n->setIcon($this->url->getAbsoluteURL($this->url->imagePath('core', 'actions/comment.svg')));
			return $n;
		}
		$n->setParsedSubject($n->getSubject() === 'documents_received'
			? $name . ' a terminé l’envoi de ses documents' . ($count ? ' (' . $count . ')' : '') . '.'
			: $name . ' a commencé à envoyer ses documents.');
		$n->setParsedMessage('Ouvrez la fiche pour les consulter : ils sont aussi dans votre dossier Nextcloud.');
		$n->setLink($this->url->linkToRouteAbsolute('callcrm.page.index') . '#fiche=' . (int)$n->getObjectId());
		$n->setIcon($this->url->getAbsoluteURL($this->url->imagePath('core', 'actions/download.svg')));
		return $n;
	}
}
