<?php
namespace OCA\CallCrm\Service;
use OCP\IGroupManager;
use OCP\IUserSession;
class Access {
	// Groupes par catégorie de produit (les commerciaux y sont rattachés)
	// catégorie de produit => groupe de commerciaux
	public const DEF_CATS = ['Motos' => 'callcrm_motos', 'Électroménager' => 'callcrm_electro_media', 'Média' => 'callcrm_electro_media', 'Aménagement' => 'callcrm_amenagement', 'Cuisine équipée' => 'callcrm_amenagement', 'Meuble' => 'callcrm_amenagement'];
	// groupe => nom affiché
	public const DEF_TEAMS = ['callcrm_motos' => 'Motos', 'callcrm_electro_media' => 'Électroménager & Média', 'callcrm_amenagement' => 'Aménagement, Cuisine & Meuble', 'callcrm_reclamation' => 'Réclamation'];
	// Ordre = priorité
	public const DEF_GROUPS = ['admin' => 'callcrm_admin', 'superviseur' => 'callcrm_superviseur', 'commercial' => 'callcrm_commercial', 'lecture' => 'callcrm_lecture'];
	// Les noms de groupes peuvent être remplacés par des groupes de l'AD (occ config:app:set callcrm group_commercial --value="…")
	private static function cfg(string $k, string $def): string {
		static $c = null;
		$c ??= \OCP\Server::get(\OCP\IConfig::class);
		$v = trim((string)$c->getAppValue('callcrm', $k, ''));
		return $v !== '' ? $v : $def;
	}
	public static function groups(): array {
		$o = [];
		foreach (self::DEF_GROUPS as $role => $def) { $o[$role] = self::cfg('group_' . $role, $def); }
		return $o;
	}
	public static function teams(): array {
		$o = [];
		foreach (self::DEF_TEAMS as $def => $name) { $o[self::cfg('team_' . substr($def, 8), $def)] = $name; }
		return $o + self::customTeams();
	}
	/** Groupes d'équipe créés dans l'administration : gid => nom. */
	public static function customTeams(): array {
		$raw = json_decode(self::cfg('custom_teams', '{}'), true); $o = [];
		foreach (is_array($raw) ? $raw : [] as $gid => $name) { if (is_string($name) && preg_match('/^crm_equipe_[a-z0-9_]{1,40}$/', (string)$gid)) { $o[(string)$gid] = $name; } }
		return $o;
	}
	public const BASES = ['superviseur' => 'Superviseur', 'commercial' => 'Commercial', 'lecture' => 'Lecture seule'];
	/** Profils créés dans l'administration : [{id, name, base, group}], par ordre de priorité. */
	public static function customProfiles(): array {
		$raw = json_decode(self::cfg('custom_profiles', '[]'), true); $o = [];
		foreach (is_array($raw) ? $raw : [] as $r) {
			if (!is_array($r) || !preg_match('/^p_[a-z0-9_]{1,40}$/', (string)($r['id'] ?? '')) || !isset(self::BASES[$r['base'] ?? '']) || !is_string($r['name'] ?? null) || !is_string($r['group'] ?? null)) { continue; }
			$o[] = ['id' => $r['id'], 'name' => $r['name'], 'base' => $r['base'], 'group' => $r['group']];
		}
		return $o;
	}
	/** Profils dont les droits se règlent : modèles + profils créés (id => nom). */
	public static function editableProfiles(): array {
		$o = self::BASES;
		foreach (self::customProfiles() as $p) { $o[$p['id']] = $p['name']; }
		return $o;
	}
	public static function cats(): array {
		$o = [];
		foreach (self::DEF_CATS as $cat => $def) { $o[$cat] = self::cfg('team_' . substr($def, 8), $def); }
		return $o;
	}
	private const CAN = [
		'import' => ['admin', 'superviseur'], 'invite' => ['admin'], 'teams' => ['admin'], 'fields' => ['admin'], 'labels' => ['admin'], 'delete' => ['admin'],
		'archive' => ['admin', 'superviseur'],
		'assign' => ['admin', 'superviseur'], 'create' => ['admin', 'superviseur', 'commercial'], 'call' => ['admin', 'commercial'],
		'all' => ['admin', 'superviseur', 'lecture'], 'audit' => ['admin', 'superviseur'],
		'export' => ['admin', 'superviseur', 'commercial', 'lecture'], 'export_phone' => ['admin', 'superviseur'], 'mask' => [],
		'quality' => ['admin', 'superviseur'],
		'pilotage' => ['admin', 'superviseur'],
		'quality_mine' => ['admin', 'commercial'],
		'quality_scope' => ['admin', 'superviseur'],
		'quality_internal' => ['admin', 'superviseur'],
		'quality_export' => ['admin', 'superviseur'],
		'reclassify' => ['admin'],
		'scripts' => ['admin'], 'quality_grid' => ['admin'], 'statuses' => ['admin', 'superviseur'], 'duplicates' => ['admin', 'superviseur'], 'bot_learning' => ['admin', 'superviseur'], 'satisfaction' => ['admin', 'superviseur'], 'report' => ['admin', 'superviseur'], 'analytics' => ['admin', 'superviseur'],
	];
	public function __construct(private IUserSession $us, private IGroupManager $gm) {}
	public function uid(): string { return $this->us->getUser()->getUID(); }
	private ?string $roleMemo = null;
	private ?string $profileMemo = null;
	/** Profil effectif : admin, un profil créé (prioritaire sur les modèles), puis superviseur / commercial / lecture. */
	public function profile(): string {
		if ($this->profileMemo !== null) { return $this->profileMemo; }
		$u = $this->us->getUser();
		if (!$u) { return 'none'; }
		$uid = $u->getUID();
		if ($this->gm->isAdmin($uid) || $this->gm->isInGroup($uid, self::groups()['admin'])) { return $this->profileMemo = 'admin'; }
		foreach (self::customProfiles() as $p) { if ($this->gm->isInGroup($uid, $p['group'])) { return $this->profileMemo = $p['id']; } }
		foreach (self::groups() as $role => $g) {
			if ($this->gm->isInGroup($uid, $g)) { return $this->profileMemo = $role; }
		}
		return $this->profileMemo = 'none';
	}
	/** Rôle de fonctionnement : un profil créé se comporte comme son modèle (écrans, périmètre). */
	public function role(): string {
		if ($this->roleMemo !== null) { return $this->roleMemo; }
		$p = $this->profile();
		foreach (self::customProfiles() as $c) { if ($c['id'] === $p) { return $this->roleMemo = $c['base']; } }
		return $this->roleMemo = $p;
	}
	/** Droits réglables dans Administration → Droits des profils (libellé, explication). */
	public const RIGHTS = [
		'call' => ['Appeler et saisir des résultats', 'Bouton d’appel et qualification des appels.'],
		'create' => ['Créer des prospects', 'Ajouter une fiche à la main.'],
		'all' => ['Voir toutes les fiches', 'Sinon, seulement ses propres fiches (superviseur : limité à ses groupes s’il en a).'],
		'assign' => ['Attribuer et transférer', 'Réattribuer des fiches, transferts et changements de statut en masse.'],
		'import' => ['Importer des prospects', 'Import Excel / CSV.'],
		'export' => ['Exporter en Excel', 'Téléchargement des listes et du journal.'],
		'export_phone' => ['Exporter les numéros', 'Sinon l’export se fait sans numéro de téléphone.'],
		'audit' => ['Consulter le journal d’audit', 'Historique des actions sensibles.'],
		'archive' => ['Archiver et réactiver des fiches', 'Consulter les archives, archiver et réactiver les fiches de son périmètre, individuellement ou par sélection.'],
		'delete' => ['Supprimer des fiches', 'Suppression définitive d’un prospect.'],
		'labels' => ['Modifier les libellés', 'Libellés des champs.'],
		'fields' => ['Configurer le CRM', 'Champs, réglages, simulateur.'],
		'analytics' => ['Construire ses propres statistiques', 'Statistiques → Mes analyses : graphiques par glisser-déposer (barres, courbes, camemberts, tableaux, cartes de chaleur), enregistrés pour soi. Périmètre d’équipe respecté.'],
		'report' => ['Voir et générer le rapport d’activité', 'Menu Rapport : générer le rapport sur une période, l’imprimer ou l’enregistrer en PDF. L’heure d’envoi automatique et les destinataires sont réservés au super administrateur.'],
		'satisfaction' => ['Gérer l’enquête de satisfaction WhatsApp', 'Activer l’enquête envoyée aux clients après un échange WhatsApp, rédiger les questions (français et arabe) et consulter les notes de satisfaction par commercial.'],
		'bot_learning' => ['Valider l’apprentissage du robot WhatsApp', 'Publier ou écarter les formulations, transformer les réponses des conseillers en réponses types du robot, voir le bilan du robot.'],
		'duplicates' => ['Traiter les fiches en double', 'Consulter, fusionner ou écarter les doublons dans son périmètre.'],
		'statuses' => ['Gérer les réponses d’appel (statuts)', 'Ajouter, renommer, modifier et supprimer les statuts proposés après un appel (Administration → Statuts).'],
		'invite' => ['Inviter les commerciaux', 'Envoi des accès par e-mail.'],
		'teams' => ['Gérer les groupes', 'Changer un commercial de groupe, groupes des superviseurs, droits des profils.'],
		'mask' => ['Masquer téléphones et e-mails', 'Restriction : le profil voit les fiches sans coordonnées.'],
		'quality' => ['Évaluer la qualité des appels', 'Onglet Qualité : écouter les enregistrements de tous les commerciaux et les noter avec la grille.'],
		'pilotage' => ['Voir le Pilotage commercial', 'Consulter les indicateurs et les résultats par commercial dans le périmètre autorisé.'],
		'reclassify' => ['Changer la qualification des fiches', 'Corriger le statut et le motif d’une fiche client sans appeler (service qualité). Le changement est tracé dans l’historique et ne compte pas dans les résultats du commercial.'],
		'scripts' => ['Gérer les guides d’appel', 'Ajouter, modifier et supprimer les guides d’appel (étapes, objections) et les remettre à la première rédaction.'],
		'quality_mine' => ['Lire ses évaluations qualité', 'Ouvrir Mes évaluations et répondre à ses propres évaluations.'],
		'quality_scope' => ['Consulter les évaluations qualité', 'Consulter le rapport et les évaluations du périmètre autorisé.'],
		'quality_internal' => ['Lire les commentaires internes qualité', 'Lire et, avec le droit d’évaluer, écrire les commentaires internes dans le périmètre autorisé.'],
		'quality_export' => ['Exporter les évaluations qualité', 'Exporter le rapport Excel avec le droit de consulter les évaluations.'],
		'quality_grid' => ['Gérer la grille qualité', 'Ajouter, modifier et supprimer les critères de la grille d’évaluation des appels.'],
	];

	/** Droits par défaut, éventuellement remplacés par le réglage « role_rights » (l'administrateur garde toujours tout). */
	public static function rights(): array {
		$map = self::CAN;
		// Un profil créé hérite des droits de son modèle tant qu'aucun réglage ne le précise.
		foreach (self::customProfiles() as $p) { foreach ($map as $k => $roles) { if (in_array($p['base'], $roles, true)) { $map[$k][] = $p['id']; } } }
		// Profil « Qualiticien » (ou tout profil dont l'identifiant contient « qualit ») : évaluation qualité par défaut.
		foreach (self::customProfiles() as $p) { if (str_contains($p['id'], 'qualit')) {
			foreach (['quality','quality_scope','quality_internal','quality_export'] as $right) $map[$right][] = $p['id'];
		} }
		foreach (self::customProfiles() as $p) { if (self::qualityProfile($p)) { $map['pilotage'][] = $p['id']; $map['reclassify'][] = $p['id']; } }
		try { $raw = json_decode((string)\OCP\Server::get(\OCP\IConfig::class)->getAppValue('callcrm', 'role_rights', ''), true); } catch (\Throwable $e) { $raw = null; }
		if (is_array($raw)) {
			$editable = array_keys(self::editableProfiles());
			$covered = array_map('strval', (array)($raw['_profiles'] ?? array_keys(self::BASES)));
			foreach (self::RIGHTS as $k => $_) {
				if (!isset($raw[$k]) || !is_array($raw[$k])) { continue; }
				$set = array_values(array_intersect($raw[$k], $editable));
				// Profils absents du réglage enregistré (créés depuis) : on garde leur héritage.
				$keep = array_values(array_filter($map[$k] ?? [], fn($r) => $r !== 'admin' && !in_array($r, $covered, true)));
				$roles = array_values(array_unique(array_merge($set, $keep)));
				$map[$k] = $k === 'mask' ? $roles : array_merge(['admin'], $roles);
			}
		}
		$map['teams'] = ['admin'];
		return $map;
	}
	/** Super administrateur : administrateur du serveur Nextcloud (pas seulement du Call CRM). */
	public function isSuperAdmin(): bool {
		$u = $this->us->getUser();
		return $u !== null && $this->gm->isAdmin($u->getUID());
	}
	public function canManageDuplicates(): bool {
		return $this->can('view') && !$this->can('mask') && ($this->isSuperAdmin() || $this->can('duplicates'));
	}

	private static function qualityProfile(array $p): bool {
		return str_contains($p['id'], 'qualit') || preg_match('/\bqualit(?:icien(?:ne)?|é)\b/iu', $p['name']) === 1;
	}

	/** Profil Qualité (qualiticien, responsable qualité) : suit tous les commerciaux si aucune équipe ne lui est attribuée. */
	public function isQuality(): bool {
		foreach (self::customProfiles() as $p) { if ($p['id'] === $this->profile()) return self::qualityProfile($p); }
		return false;
	}

	/** Historique des appels : responsables et commerciaux (les siens) ; service qualité sur tous les appels, numéros masqués si le profil l'exige. */
	public function canReadCallHistory(): bool {
		return $this->can('view') && (($this->can('quality') && $this->can('all'))
			|| (!$this->can('mask') && in_array($this->role(), ['admin', 'superviseur', 'commercial'], true)));
	}

	public static function hidePhone(string $p): string {
		$n = mb_strlen($p);
		return $n <= 6 ? str_repeat('*', $n) : mb_substr($p, 0, 4) . str_repeat('*', $n - 6) . mb_substr($p, -2);
	}

	public function canReadPilotageDetails(): bool {
		return $this->can('pilotage') && !$this->can('mask')
			&& in_array($this->role(), ['admin', 'superviseur'], true);
	}

	public function canExportProspectJourney(): bool {
		return $this->can('view') && $this->can('export')
			&& (in_array($this->role(), ['admin', 'superviseur'], true) || $this->isQuality());
	}

	public function can(string $a): bool {
		$r = $this->profile();
		if ($a === 'view') { return $r !== 'none'; }
		return in_array($r, self::rights()[$a] ?? [], true);
	}
}
