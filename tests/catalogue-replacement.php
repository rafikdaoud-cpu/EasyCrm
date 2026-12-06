<?php
namespace OCP { interface IConfig {} }

namespace {
	require __DIR__.'/../callcrm/lib/Service/WaChatbot.php';
	use OCA\CallCrm\Service\WaChatbot;

	function check(bool $condition, string $reason): void {
		if (!$condition) throw new \RuntimeException($reason);
	}

	$config = new class implements \OCP\IConfig {
		public array $values = [];
		public function getAppValue($app, $key, $default) { return $this->values[$key] ?? $default; }
		public function setAppValue($app, $key, $value) { $this->values[$key] = $value; }
		public function getAppKeys($app) { return array_keys($this->values); }
	};
	$catalogue = new WaChatbot($config);
	$catalogue->mergeListing([
		['reference'=>'A','designation'=>'Produit A','sale_ttc'=>'40000','product_url'=>'https://csmtaksit.dz/a'],
		['reference'=>'B','designation'=>'Produit B','sale_ttc'=>'55000'],
	]);
	$id = WaChatbot::productId($catalogue->get()['listing'][0]);
	$catalogue->setProductPublished($id,false);
	$before = $config->values;
	$rows = [
		['reference'=>'a','designation'=>'Libellé fournisseur','sale_ttc'=>'45000','product_url'=>'','stock_quantity'=>'0'],
		['reference'=>'C','designation'=>'Produit C','sale_ttc'=>'60000'],
		['reference'=>'D','designation'=>'Produit sans prix'],
	];
	$preview = $catalogue->replaceListing($rows);
	check($preview['removed_rows'] === [['reference'=>'B','designation'=>'Produit B']], 'Aperçu des retraits');
	check($preview['count'] === 2 && $preview['added'] === 1 && $preview['skipped_rows'] === ['D'], 'Comptage');
	check($config->values === $before, 'Aperçu sans écriture');
	try {
		$catalogue->replaceListing(array_reverse($rows), $preview['confirmation']);
		throw new \RuntimeException('Jeton lié au fichier attendu');
	} catch (\DomainException) {}
	$result = $catalogue->replaceListing($rows, $preview['confirmation']);
	check($result['backup_saved'] && $catalogue->listingBackup() === $before['wa_chatbot'], 'Sauvegarde exacte du catalogue et des réglages');
	$after = $catalogue->get()['listing'];
	check(array_column($after, 'reference') === ['A','C'], 'Remplacement des références');
	check(WaChatbot::productId($after[0]) === $id && isset($catalogue->hiddenProducts()[$id]), 'Identité et publication conservées');
	check($after[0]['sale_ttc'] === '45000.00' && $after[0]['stock_quantity'] === '0' && $after[0]['product_url'] === 'https://csmtaksit.dz/a', 'Prix, stock et lien');
	try {
		$catalogue->replaceListing($rows, $preview['confirmation']);
		throw new \RuntimeException('Le jeton périmé doit être refusé');
	} catch (\DomainException) {}
	try {
		$catalogue->replaceListing([['reference'=>'Z','designation'=>'Sans prix']]);
		throw new \RuntimeException('Le résultat vide doit être refusé');
	} catch (\InvalidArgumentException) {}
	check($catalogue->get()['listing'] === $after, 'État préservé après refus');
	echo "Remplacement du catalogue : OK\n";
}
