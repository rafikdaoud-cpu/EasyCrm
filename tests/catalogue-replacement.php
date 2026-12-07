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
		public function deleteAppValue($app, $key) { unset($this->values[$key]); }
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
	$positive = ['stock_quantity'=>'12','stock_location'=>'Dépôt (12)','availability'=>'supplier'] + $after[0];
	$public = WaChatbot::publicProduct($positive);
	check($public['availability'] === 'in_stock', 'Stock positif disponible');
	check(!array_key_exists('stock_quantity',$public) && !array_key_exists('stock_location',$public), 'Aucune ventilation indirecte');
	check(WaChatbot::productAvailability(['stock_quantity'=>'0','availability'=>'supplier']) === 'supplier', 'Stock nul chez le fournisseur');
	check(WaChatbot::productAvailability(['stock_quantity'=>'0','availability'=>'in_stock']) === 'out_of_stock', 'Stock nul indisponible');
	check(WaChatbot::productAvailability(['availability'=>'in_stock']) === 'in_stock', 'Statut conservé en absence de quantité');
	foreach (['purchase_ht','sale_ttc','m12','m24','m36','m48','m60'] as $field) {
		check(!array_key_exists($field,$public), 'Tarification importée absente de la vue commerciale : '.$field);
	}
	$adminProduct = WaChatbot::publicProduct($positive, true);
	check(isset($adminProduct['m60']) && $public['key'] === $adminProduct['key'], 'Mensualités brutes réservées à la gestion, clé produit inchangée');
	$catalogue->setProductPublished($id,true);
	$published = $catalogue->publishedConfig()['listing'][0];
	check(!array_key_exists('stock_quantity',$published) && !array_key_exists('stock_location',$published), 'Quantité absente de la configuration publiée');
	$beforeClear = $config->values;
	$clear = $catalogue->clearListing();
	check($clear['removed'] === 2 && $config->values === $beforeClear, 'Aperçu du vidage sans écriture');
	$catalogue->mergeListing([['reference'=>'E','designation'=>'Produit E','sale_ttc'=>'60000']]);
	try {
		$catalogue->clearListing($clear['confirmation']);
		throw new \RuntimeException('La confirmation périmée doit être refusée');
	} catch (\DomainException) {}
	$previewClear = $catalogue->clearListing();
	$beforeClear = $config->values['wa_chatbot'];
	$beforeSettings = $catalogue->get();
	$cleared = $catalogue->clearListing($previewClear['confirmation']);
	check($cleared['removed'] === 3 && $cleared['backup_saved'], 'Vidage confirmé');
	check($catalogue->listingBackup() === $beforeClear, 'Sauvegarde exacte avant vidage');
	$beforeSettings['listing'] = [];
	check($catalogue->get() === $beforeSettings, 'Seul le listing a été vidé');
	$empty = $catalogue->clearListing();
	$catalogue->clearListing($empty['confirmation']);
	check($catalogue->listingBackup() === $beforeClear, 'Le vidage à vide conserve la sauvegarde');
	$catalogue->mergeListing([['reference'=>'A','designation'=>'Produit A','sale_ttc'=>'50000']]);
	check(array_column($catalogue->get()['listing'], 'reference') === ['A'], 'Nouvel import après vidage');
	echo "Remplacement du catalogue : OK\n";
}
