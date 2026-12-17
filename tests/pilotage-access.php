<?php
namespace OCP {
    interface IGroupManager {}
    interface IUserSession {}
    interface IConfig {}
    class Server {
        public static object $config;
        public static function get(string $type): object { return self::$config; }
    }
}
namespace {
    require __DIR__ . '/../callcrm/lib/Service/Access.php';
    use OCA\CallCrm\Service\Access;
    use OCP\{IConfig, IGroupManager, IUserSession, Server};

    Server::$config = new class implements IConfig {
        public array $values = [];
        public function getAppValue(string $app, string $key, string $default): string { return $this->values[$key] ?? $default; }
    };
    $session = new class implements IUserSession {
        public function getUser(): object {
            return new class { public function getUID(): string { return 'agent'; } };
        }
    };
    $groups = new class implements IGroupManager {
        public string $group = 'qualite';
        public function isAdmin(string $uid): bool { return false; }
        public function isInGroup(string $uid, string $group): bool { return $group === $this->group; }
    };
    Server::$config->values['custom_profiles'] = json_encode([
        ['id'=>'p_controle', 'name'=>'Qualiticienne', 'base'=>'lecture', 'group'=>'qualite'],
    ]);
    function checkPilotage(bool $condition, string $description): void {
        if (!$condition) throw new \RuntimeException($description);
    }
    $quality = new Access($session, $groups);
    checkPilotage($quality->can('pilotage') && !$quality->canReadPilotageDetails() && !$quality->can('teams'),
        'Le profil qualité consulte les indicateurs sans gérer les groupes ni accéder au détail.');
    checkPilotage($quality->isQuality(), 'Le profil qualité suit tous les commerciaux sans équipe attribuée.');
    checkPilotage($quality->canExportProspectJourney(), 'Le profil qualité peut exporter les parcours.');
    checkPilotage($quality->can('reclassify') && !$quality->can('call'), 'Le profil qualité change la qualification sans pouvoir appeler.');
    Server::$config->values['role_rights'] = json_encode(['_profiles'=>['p_controle'], 'reclassify'=>[]]);
    checkPilotage(!$quality->can('reclassify'), 'Le droit de qualification se retire dans Droits des profils.');
    Server::$config->values['role_rights'] = json_encode(['_profiles'=>['p_controle'], 'mask'=>['p_controle'], 'quality'=>['p_controle'], 'all'=>['p_controle']]);
    checkPilotage($quality->can('mask') && $quality->canReadCallHistory(), 'Le profil qualité lit l’historique des appels, numéros masqués.');
    Server::$config->values['role_rights'] = json_encode(['_profiles'=>['p_controle'], 'quality'=>[]]);
    checkPilotage(!$quality->canReadCallHistory(), 'Une simple consultation n’ouvre pas l’historique.');
    checkPilotage(Access::hidePhone('0550123456') === '0550****56', 'Numéro masqué.');
    Server::$config->values['role_rights'] = json_encode(['_profiles'=>['p_controle'], 'pilotage'=>[]]);
    checkPilotage(!$quality->can('pilotage'), 'Le retrait explicite du droit est respecté.');
    Server::$config->values['role_rights'] = json_encode(['_profiles'=>['p_controle'], 'export'=>[]]);
    checkPilotage(!$quality->canExportProspectJourney(), 'Le retrait du droit d’export bloque le rapport.');
    Server::$config->values['role_rights'] = '';
    foreach (['admin'=>true, 'superviseur'=>true, 'commercial'=>false, 'lecture'=>false] as $profile => $allowed) {
        $groups->group = 'callcrm_' . $profile;
        checkPilotage((new Access($session, $groups))->canExportProspectJourney() === $allowed, 'Export des parcours pour ' . $profile);
    }
    unset(Server::$config->values['role_rights']);
    $groups->group = 'callcrm_commercial';
    checkPilotage(!(new Access($session, $groups))->can('pilotage'), 'Un commercial ordinaire reste exclu.');
    checkPilotage(!(new Access($session, $groups))->can('reclassify'), 'Un commercial ne change pas la qualification sans appel.');
    checkPilotage((new Access($session, $groups))->canReadCallHistory(), 'Le commercial garde son historique.');
    $groups->group = 'callcrm_superviseur';
    checkPilotage(!(new Access($session, $groups))->isQuality(), 'Un superviseur garde son périmètre d’équipe.');
    checkPilotage((new Access($session, $groups))->canReadPilotageDetails(), 'Le superviseur conserve les détails.');
    echo "Pilotage commercial : droits vérifiés\n";
}
