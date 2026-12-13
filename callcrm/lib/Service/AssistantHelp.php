<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

/** Procédures vérifiées de Call CRM. Le modèle sélectionne une procédure, jamais une action à exécuter. */
final class AssistantHelp {
	private const TOPICS = [
		'clients'=>['Retrouver un dossier client', 'view', 'search', ['dossier client', 'fiche client', 'prospect', 'ملف الزبون', 'fiche ta3 client'], [
			'Ouvrez Recherche et saisissez le nom ou le numéro que votre profil est autorisé à rechercher.',
			'Ouvrez la fiche pour consulter son statut, le commercial assigné, les appels et les prochains rappels.',
		]],
		'assign'=>['Attribuer un dossier', 'assign', 'dossiers', ['attribuer', 'assigner', 'reaffecter', 'transferer dossier', 'نوزع الملفات'], [
			'Ouvrez le dossier ou sélectionnez les dossiers dans la liste. Utilisez l’action d’attribution disponible pour votre profil.',
			'Choisissez un commercial et vérifiez le nouveau titulaire sur la fiche.',
		]],
		'agenda'=>['Programmer un rappel ou un rendez-vous', 'view', 'agenda', ['rappel', 'rendez vous', 'agenda', 'موعيد', 'موعد', 'rappel demain'], [
			'Depuis la fiche, renseignez une date si le statut d’appel exige un rappel, ou créez un rendez-vous avec sa date et son heure.',
			'Dans Agenda, consultez les rappels et rendez-vous d’aujourd’hui, de demain ou en retard.',
		]],
		'whatsapp'=>['Envoyer un message WhatsApp', 'view', 'wa', ['whatsapp', 'watsap', 'واتساب', 'message vocal'], [
			'Ouvrez la conversation WhatsApp depuis la boîte ou depuis le dossier autorisé.',
			'Si le client a écrit dans les dernières 24 heures, utilisez la réponse libre. Au-delà, sélectionnez un modèle WhatsApp approuvé.',
			'Le lecteur permet d’écouter les vocaux dans la conversation.',
		]],
		'robot'=>['Comprendre et améliorer le robot WhatsApp', 'bot_learning', 'wa', ['robot whatsapp', 'chatbot', 'ollama', 'apprentissage', 'روبوت', 'الروبوت'], [
			'Dans WhatsApp, ouvrez Améliorer le chatbot. Formulations et Dictionnaire servent à proposer et publier les expressions reconnues.',
			'Dans Bilan, activez la collecte si nécessaire et validez les formulations mal comprises. Ollama aide à classer certaines questions en darija.',
			'Le stock, les mensualités et les liens communiqués au client proviennent du catalogue publié.',
		]],
		'import'=>['Importer des prospects depuis Excel ou CSV', 'import', 'admin', ['importer excel', 'importer', 'import excel', 'import csv', 'importer fichier', 'استيراد ملف'], [
			'Dans Administration, ouvrez Importer des prospects. Le fichier Excel est lu depuis son premier onglet. Pour le CSV, gardez la ligne d’en-tête et l’ordre de colonnes affiché.',
			'Choisissez le mode d’affectation. L’option Ne pas affecter laisse les nouvelles fiches dans Nouveau.',
			'Vérifiez le résultat après l’import. Le droit d’audit donne aussi accès à Gestion → Rapport des imports.',
		]],
		'google'=>['Diagnostiquer un import Google Sheets', 'audit', 'import-report', ['google sheet', 'google sheets', 'importe zero', 'aucun import', 'onglet google', 'جوجل', 'غوغل'], [
			'Dans Gestion → Rapport des imports, choisissez Google Sheets et consultez le dernier passage de la source concernée.',
			'Vérifiez si les lignes sont avant la date de départ, en doublon ou sans numéro valide. Une erreur Google peut demander de corriger la plage ou le partage de la feuille.',
			'Le super administrateur peut agir dans Administration → Import Google Sheets.',
		]],
		'products'=>['Consulter le stock et les liens produit', 'view', 'produits', ['catalogue', 'stock', 'produit', 'disponibilite', 'reference produit', 'كتالوج', 'مخزون'], [
			'Ouvrez Produits puis cherchez la référence, la désignation ou la marque.',
			'La fiche présente la disponibilité publiée et le lien lorsqu’il existe. Le détail du stock dépend du profil.',
		]],
		'catalog_import'=>['Importer ou remplacer le catalogue', 'fields', 'admin', ['importer catalogue', 'import catalogue', 'remplacer le catalogue', 'importer les produits', 'استيراد المنتجات'], [
			'Dans les réglages des produits, choisissez le classeur puis vérifiez son aperçu.',
			'Pour compléter le catalogue, utilisez Ajouter au catalogue. Pour le remplacer, examinez les produits retirés dans le récapitulatif avant de confirmer.',
		]],
		'docs'=>['Demander des documents à un client', 'view', 'dossiers', ['documents', 'pieces', 'pj', 'lien de depot', 'وثائق', 'ملف الوثائق'], [
			'Dans la fiche client, ouvrez Documents et sélectionnez les pièces à demander.',
			'Si votre profil permet l’envoi, utilisez Envoyer le lien de documents au client. Vérifiez ensuite les pièces reçues dans la fiche.',
		]],
		'quality'=>['Écouter ou évaluer un appel', 'quality', 'qualite', ['qualite', 'evaluation', 'noter appel', 'جودة المكالمات'], [
			'Ouvrez Qualité, choisissez un appel dans votre périmètre et écoutez l’enregistrement.',
			'Remplissez la grille et enregistrez l’évaluation. Le commercial peut retrouver le résultat dans Mes évaluations.',
		]],
		'transcript'=>['Voir une transcription d’appel', 'view', 'enregistrements', ['transcription', 'whisper', 'enregistrement', 'تفريغ المكالمة'], [
			'Dans Enregistrements, ouvrez Transcription sous le lecteur de l’appel choisi. Le texte apparaît après le traitement par Whisper.',
			'Une transcription peut aussi apparaître depuis la fiche client pour un appel enregistré et accessible à votre profil.',
		]],
		'duplicates'=>['Traiter des fiches en double', 'duplicates', 'admin', ['doublon', 'doublons', 'fiches en double', 'fiche dupliquee', 'ملفات مكررة'], [
			'Ouvrez Administration → Fiches en double avec un profil autorisé.',
			'Comparez les coordonnées, le titulaire et l’historique des fiches avant de confirmer le traitement.',
		]],
		'statuses'=>['Configurer les réponses d’appel', 'statuses', 'admin', ['statut', 'statuts', 'motif de reponse', 'reglages des appels', 'motif obligatoire', 'إعداد الردود'], [
			'Dans Administration, ouvrez Réglages des appels puis Réponses d’appel / statuts.',
			'Vérifiez les motifs, les informations obligatoires et l’affichage dans les dossiers, puis enregistrez les réglages.',
		]],
		'bank'=>['Calculer ou comparer des mensualités', 'view', 'bank-compare', ['simulateur bancaire', 'comparateur bancaire', 'simulation banque', 'calcul mensualite', 'محاكاة البنك'], [
			'Ouvrez le simulateur ou le comparateur bancaire. Saisissez le montant, l’apport et la durée selon le formulaire.',
			'Comparez les résultats. Le montant calculé reste indicatif et la banque confirme les conditions du dossier.',
		]],
		'kitchen'=>['Faire un devis de cuisine', 'view', 'sim', ['simulateur cuisine', 'devis cuisine', 'simulation cuisine', 'حساب المطبخ'], [
			'Ouvrez Simulateur cuisine puis renseignez les dimensions, le modèle et les équipements.',
			'Vérifiez l’estimation et, si vous êtes parti d’un dossier, enregistrez-la dans la fiche.',
		]],
	];

	public static function key(string $text): string {
		$text = mb_strtolower($text);
		$folded = class_exists(\Normalizer::class) ? (\Normalizer::normalize($text, \Normalizer::FORM_KD) ?: $text) :
			strtr($text, ['à'=>'a','â'=>'a','ä'=>'a','ç'=>'c','é'=>'e','è'=>'e','ê'=>'e','ë'=>'e','î'=>'i','ï'=>'i',
				'ô'=>'o','ö'=>'o','ù'=>'u','û'=>'u','ü'=>'u','œ'=>'oe','أ'=>'ا','إ'=>'ا','آ'=>'ا']);
		$folded = preg_replace('/\p{M}+/u', '', $folded);
		return trim(preg_replace('/[^\p{L}\p{N}]+/u', ' ', $folded) ?? '');
	}

	public static function local(string $question): ?array {
		$key = self::key($question);
		$how = (bool)preg_match('/^(?:comment|ou|ou est|explique|explique moi|c est quoi|kifach|kifech|win|كيف|كيفاش|وين|ما هو|واش معنى)(?: |$)/u', $key);
		$best = ''; $length = 0;
		foreach (self::TOPICS as $topic=>[, , , $aliases]) {
			foreach ($aliases as $alias) {
				$alias = self::key($alias);
				if (($key === $alias || ($how && str_contains(' ' . $key . ' ', ' ' . $alias . ' '))) && mb_strlen($alias) > $length) {
					$best = $topic;
					$length = mb_strlen($alias);
				}
			}
		}
		return $best === '' ? null : ['report'=>'guide', 'period'=>'default', 'query'=>$best];
	}

	public static function keys(): array { return array_keys(self::TOPICS); }

	public static function allowed(Access $access, string $topic): bool {
		if (isset(self::TOPICS[$topic]) && !$access->can(self::TOPICS[$topic][1])) return false;
		return match ($topic) {
			'products'=>Assistant::reportAllowed($access, 'catalog'),
			'catalog_import'=>$access->role() === 'admin',
			'transcript'=>in_array($access->role(), ['admin', 'superviseur'], true),
			'duplicates'=>$access->canManageDuplicates(),
			default=>true,
		};
	}

	public static function answer(Access $access, string $topic): array {
		if ($topic !== '' && isset(self::TOPICS[$topic])) {
			[$title, , $page, , $steps] = self::TOPICS[$topic];
			if (!self::allowed($access, $topic)) throw new \InvalidArgumentException('Cette procédure nécessite un droit que votre profil ne possède pas.');
			return ['title'=>$title, 'guide'=>$steps, 'destination'=>$page];
		}
		$available = [];
		foreach (self::TOPICS as $key=>[$title]) {
			if (self::allowed($access, $key)) $available[] = ['key'=>$key, 'title'=>$title];
		}
		return ['title'=>'Aide Call CRM', 'topics'=>$available];
	}
}
