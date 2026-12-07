<?php
namespace OCA\CallCrm\Service;

use OCP\IConfig;

class WaChatbot {
	private const FINANCE_TERMS = [12, 24, 36, 48, 60];
	private const PRICE_FIELDS = ['purchase_ht', 'sale_ttc'];
	private const HIDDEN_PRODUCT_PREFIX = 'product_hidden_';
	private const TEXTS = [
		'welcome' => "Bonjour et bienvenue chez CSM Taksit 👋 Achetez facilement grâce au financement bancaire. Choisissez votre langue.\n\nمرحباً بكم في CSM Taksit 👋 اشتروا بالتقسيط بفضل التمويل البنكي. اختاروا اللغة.",
		'fr' => ['product'=>"Comment pouvons-nous vous aider ?", 'moto'=>'Motocycles / Quad', 'appliance'=>"Électroménager / Informatique, téléphonie",'furniture'=>"Meubles et cuisine / Aménagement, cuisine équipée",
			'agent'=>'Parler à un conseiller', 'model'=>'Quel modèle recherchez-vous ?', 'wilaya'=>'Dans quelle wilaya êtes-vous ?',
			'handoff'=>'Un commercial reprendra votre demande ici. Merci !'],
		'ar' => ['product'=>"كيف يمكننا مساعدتكم؟", 'moto'=>'دراجات نارية / كواد', 'appliance'=>"أجهزة كهرومنزلية / إعلام آلي، هواتف",'furniture'=>"أثاث ومطابخ / تهيئة، مطابخ مجهزة",
			'agent'=>'التحدث إلى مستشار', 'model'=>'ما هو الموديل المطلوب؟', 'wilaya'=>'في أي ولاية تقيمون؟',
			'handoff'=>'سيتابع أحد مستشارينا طلبكم هنا. شكراً لكم.'],
	];
	private const COLUMNS = [
		'listing'=>['supplier'=>150,'brand'=>120,'family'=>120,'reference'=>120,'designation'=>500,
			'availability'=>16,'stock_quantity'=>10,'stock_location'=>300,'product_url'=>1024,'purchase_ht'=>24,'sale_ttc'=>24,'m12'=>24,'m24'=>24,'m36'=>24,'m48'=>24,'m60'=>24],
		'catalog'=>['model'=>120,'aliases'=>300,'price'=>24,'availability'=>100,'updated'=>10],
		'faq'=>['question_fr'=>300,'question_ar'=>300,'answer_fr'=>1200,'answer_ar'=>1200],
	];

	public function __construct(private IConfig $config) {}

	private function defaultReplies(): array {
		return json_decode(file_get_contents(__DIR__.'/../../resources/whatsapp-replies.json'),true,512,JSON_THROW_ON_ERROR);
	}

	public function get(): array {
		$raw = json_decode($this->config->getAppValue('callcrm','wa_chatbot',''),true);
		if (is_array($raw)) unset($raw['resume_minutes']);
		if (($raw['texts']['fr']['agent'] ?? null)==='Un commercial') unset($raw['texts']['fr']['agent']);
		if (!empty($raw['listing_zip'])) {
			$bytes = base64_decode($raw['listing_zip'],true);
			$decoded = $bytes===false ? false : gzdecode($bytes,2000000);
			if ($decoded===false) throw new \RuntimeException('Listing Excel illisible.');
			$raw['listing'] = json_decode($decoded,true,512,JSON_THROW_ON_ERROR);
			foreach ($raw['listing'] as &$row) {
				if (!empty($row['derived_payments'])) {
					self::fillPayments($row);
					unset($row['derived_payments']);
				}
			}
			unset($row, $raw['listing_zip']);
		}
		return array_replace_recursive(['texts'=>self::TEXTS,'catalog'=>[],'listing'=>[],'faq'=>[],'replies'=>$this->defaultReplies()],is_array($raw) ? $raw : []);
	}

	public static function productAvailability(array $row): string {
		$quantity = (string)($row['stock_quantity'] ?? '');
		$availability = (string)($row['availability'] ?? '');
		if ($quantity !== '' && preg_match('/^[0-9]{1,9}$/D', $quantity)) {
			if ((int)$quantity > 0) return 'in_stock';
			return $availability === 'supplier' ? 'supplier' : 'out_of_stock';
		}
		return self::validateAvailability($availability);
	}

	public static function publicProduct(array $row, bool $includeImportedPayments = false): array {
		$fields = ['reference','designation','brand','family','m12','m24','m36','m48','m60'];
		$product = [];
		foreach ($fields as $key) $product[$key] = (string)($row[$key] ?? '');
		if (!array_filter(array_slice($product,4))) return [];
		$key = hash('sha256',json_encode($product,JSON_THROW_ON_ERROR));
		if (!$includeImportedPayments) $product = array_slice($product,0,4);
		return ['key'=>$key] + $product + ['product_url'=>(string)($row['product_url'] ?? ''), 'availability'=>self::productAvailability($row)];
	}

	public static function productId(array $row): string {
		return substr(hash('sha256',json_encode([
			mb_strtolower(trim((string)($row['reference'] ?? ''))),
			mb_strtolower(trim((string)($row['designation'] ?? ''))),
		],JSON_THROW_ON_ERROR)),0,48);
	}

	public function hiddenProducts(): array {
		$hidden = [];
		foreach ($this->config->getAppKeys('callcrm') as $key) {
			if (str_starts_with($key,self::HIDDEN_PRODUCT_PREFIX)) {
				$hidden[substr($key,strlen(self::HIDDEN_PRODUCT_PREFIX))] = true;
			}
		}
		return $hidden;
	}

	public function setProductPublished(string $id, bool $published): ?array {
		foreach ($this->get()['listing'] as $row) {
			$product = self::publicProduct($row);
			if (!$product || self::productId($product)!==$id) continue;
			$key = self::HIDDEN_PRODUCT_PREFIX.$id;
			if ($published) $this->config->deleteAppValue('callcrm',$key);
			else $this->config->setAppValue('callcrm',$key,'1');
			return $product;
		}
		return null;
	}

	public function publishedConfig(bool $forWhatsApp = false): array {
		$config = $this->get();
		$hidden = $this->hiddenProducts();
		$listing = [];
		// Robot WhatsApp : mensualité de la banque Al Baraka (BAB) réglée dans Administration → Banques du simulateur bancaire
		// (taux × TVA + assurance + tenue de compte), comme le simulateur bancaire ; à défaut, l'ancien calcul à 8,5 %.
		$bab = $forWhatsApp ? self::babBank() : null;
		foreach ($config['listing'] as $row) {
			if (isset($hidden[self::productId($row)])) continue;
			if ($forWhatsApp) {
				$price = (float)($row['sale_ttc'] ?? 0);
				foreach (self::FINANCE_TERMS as $term) {
					$amount = $price <= 0 ? null : ($bab ? BankLoan::monthly($bab, $price, $term) : self::payment($price, $term, 8.5));
					$row['m'.$term] = $amount === null ? '' : number_format($amount, 2, '.', '');
				}
			}
			$row['availability'] = self::productAvailability($row);
			$listing[] = array_diff_key($row, array_flip([...self::PRICE_FIELDS,'stock_quantity','stock_location']));
		}
		$config['listing'] = $listing;
		if ($forWhatsApp) unset($config['catalog']);
		return $config;
	}

	/** Banque Al Baraka du simulateur bancaire (identifiant « albaraka » ou nom contenant « Baraka »), null si absente. */
	public static function babBank(): ?array {
		try { $banks = BankLoan::all(); } catch (\Throwable $e) { return null; }
		foreach ($banks as $b) { if ($b['id'] === 'albaraka') return $b; }
		foreach ($banks as $b) { if (stripos($b['name'], 'baraka') !== false) return $b; }
		return null;
	}

	public function findProduct(string $key): ?array {
		foreach ($this->publishedConfig()['listing'] as $row) {
			$product = self::publicProduct($row, true);
			if (($product['key'] ?? null)===$key) return $product;
		}
		return null;
	}

	private static function number(mixed $value, float $min, float $max): float {
		if (!is_numeric($value) || !is_finite((float)$value) || (float)$value < $min || (float)$value > $max) {
			throw new \InvalidArgumentException('Montant ou taux invalide.');
		}
		return (float)$value;
	}

	private static function payment(float $capital, int $months, float $annualRate): float {
		$rate = $annualRate / 1200;
		return $capital / ($rate > 0 ? -expm1(-$months * log1p($rate)) / $rate : $months);
	}

	public function productPayment(string $key, int $months, mixed $rate, mixed $down): float {
		if (!in_array($months,self::FINANCE_TERMS,true)) throw new \InvalidArgumentException('Durée invalide.');
		$annualRate = self::number($rate,0,100);
		$deposit = self::number($down,0,999999999999.99);
		$hidden = $this->hiddenProducts();
		foreach ($this->get()['listing'] as $row) {
			$item = self::publicProduct($row);
			if (($item['key'] ?? null) !== $key || isset($hidden[self::productId($row)])) continue;
			$price = (float)($row['sale_ttc'] ?? 0);
			if ($price <= 0) throw new \InvalidArgumentException('Prix TTC absent. Demandez à un administrateur de renseigner ce produit.');
			if ($deposit >= $price) throw new \InvalidArgumentException('L’apport doit être inférieur au prix du bien.');
			return self::payment($price-$deposit,$months,$annualRate);
		}
		throw new \InvalidArgumentException('Produit indisponible. Actualisez le catalogue.');
	}

	private static function importReference(string $reference): string {
		return mb_strtolower(trim(preg_replace('/\s+/u', ' ', $reference)));
	}

	private static function fillPayments(array &$row): void {
		foreach (self::FINANCE_TERMS as $term) {
			$row['m'.$term] = number_format(self::payment((float)$row['sale_ttc'], $term, 8.5), 2, '.', '');
		}
	}

	private static function validateProductUrl(string $url): string {
		if ($url === '') return '';
		$parts = parse_url($url);
		if (strlen($url)>1024 || !filter_var($url,FILTER_VALIDATE_URL) || ($parts['scheme'] ?? '') !== 'https'
			|| !in_array(strtolower($parts['host'] ?? ''), ['csmtaksit.dz','www.csmtaksit.dz','eshop.csmtaksit.dz','multibanks.csmtaksit.dz'], true)
			|| isset($parts['user']) || isset($parts['pass']) || isset($parts['port'])) {
			throw new \InvalidArgumentException('Utilisez un lien HTTPS de CSM Taksit, de sa boutique ou de Multibanks.');
		}
		return $url;
	}

	private static function validateAvailability(string $value): string {
		if (!in_array($value,['','in_stock','out_of_stock','supplier'],true)) throw new \InvalidArgumentException('Disponibilité invalide.');
		return $value;
	}

	public function updateProductUrl(string $id, string $url, ?string $availability = null): void {
		$url = self::validateProductUrl(trim($url));
		$config = $this->get();
		foreach ($config['listing'] as &$row) {
			if (self::productId($row) !== $id) continue;
			$row['product_url'] = $url;
			if ($availability !== null) $row['availability'] = self::validateAvailability($availability);
			unset($row);
			$this->save($config);
			return;
		}
		throw new \InvalidArgumentException('Produit introuvable.');
	}

	public function mergeListing(array $rows, bool $updatePrices = false): array {
		if (!array_is_list($rows) || !$rows || count($rows)>1500) {
			throw new \InvalidArgumentException('Importez de 1 à 1 500 lignes.');
		}
		$config = $this->get();
		$refs = [];
		foreach ($config['listing'] as $index=>$row) $refs[self::importReference($row['reference'])][] = $index;
		$added = $updated = $duplicates = $unmatched = 0;
		foreach ($rows as $row) {
			if (!is_array($row)) throw new \InvalidArgumentException('Ligne de listing invalide.');
			$ref = self::importReference((string)($row['reference'] ?? ''));
			if ($ref === '' || in_array($ref, ['/', '-', '—'], true)) throw new \InvalidArgumentException('Référence article manquante.');
			$quantity = (string)($row['stock_quantity'] ?? '');
			if ($quantity !== '' && !preg_match('/^[0-9]{1,9}$/D', $quantity)) {
				throw new \InvalidArgumentException('Quantité de stock invalide.');
			}
			if (isset($refs[$ref])) {
				$matches = $refs[$ref];
				if (count($matches) > 1) {
					$matches = array_values(array_filter($matches, fn($index) =>
						self::productId($config['listing'][$index]) === self::productId($row)));
				}
				if (count($matches) === 1) {
					$current = &$config['listing'][$matches[0]];
					$changed = false;
					foreach (['supplier','brand','family','stock_quantity'] as $field) {
						$value = (string)($row[$field] ?? '');
						if ($value !== '' && ($current[$field] ?? '') !== $value) {
							$current[$field] = $value;
							$changed = true;
						}
					}
					if (!empty($row['availability']) && ($current['availability'] ?? '') !== $row['availability']) {
						$current['availability'] = self::validateAvailability((string)$row['availability']);
						$changed = true;
					}
					$location = $row['stock_location'] ?? '';
					if ($location === '' && in_array($row['availability'] ?? '', ['out_of_stock','supplier'], true)) {
						if (!empty($current['stock_location'])) {
							$current['stock_location'] = '';
							$changed = true;
						}
					} elseif ($location !== '' && ($current['stock_location'] ?? '') !== $location) {
						$current['stock_location'] = $location;
						$changed = true;
					}
					if (empty($current['product_url']) && !empty($row['product_url'])) {
						$current['product_url'] = self::validateProductUrl((string)$row['product_url']);
						$changed = true;
					}
					foreach (self::PRICE_FIELDS as $field) {
						if (empty($row[$field]) || (!$updatePrices && !empty($current[$field]))) continue;
						$value = number_format(self::number($row[$field], 0.01, 999999999999.99), 2, '.', '');
						if (($current[$field] ?? '') === $value) continue;
						$current[$field] = $value;
						if ($field === 'sale_ttc') self::fillPayments($current);
						$changed = true;
					}
					unset($current);
					if ($changed) { $updated++; continue; }
				}
				$duplicates++;
				continue;
			}
			if (empty($row['designation']) || (empty($row['sale_ttc']) && !array_filter(array_intersect_key($row, array_flip(['m12','m24','m36','m48','m60']))))) { $unmatched++; continue; }
			if (!empty($row['sale_ttc'])) {
				$row['sale_ttc'] = number_format(self::number($row['sale_ttc'], 0.01, 999999999999.99), 2, '.', '');
				self::fillPayments($row);
			}
			$refs[$ref] = [count($config['listing'])];
			$config['listing'][] = $row;
			$added++;
		}
		if ($added || $updated) $this->save($config);
		return ['count'=>count($config['listing']), 'added'=>$added, 'updated'=>$updated, 'duplicates'=>$duplicates, 'unmatched'=>$unmatched];
	}

	public function replaceListing(array $rows, string $confirmation = ''): array {
		if (!array_is_list($rows) || !$rows || count($rows)>1500) {
			throw new \InvalidArgumentException('Importez de 1 à 1 500 lignes.');
		}
		$before = $this->config->getAppValue('callcrm','wa_chatbot','');
		$token = hash('sha256', json_encode([$before, $rows], JSON_THROW_ON_ERROR));
		if ($confirmation !== '' && !hash_equals($token, $confirmation)) {
			throw new \DomainException('Le catalogue ou le fichier a changé. Relancez l’aperçu.');
		}
		$config = $this->get();
		$existing = [];
		foreach ($config['listing'] as $index => $product) {
			$existing[self::importReference($product['reference'])][$index] = $product;
		}
		$seen = $kept = $missingPrice = $next = [];
		$added = 0;
		foreach ($rows as $product) {
			if (!is_array($product)) throw new \InvalidArgumentException('Ligne de listing invalide.');
			$reference = self::importReference(self::text($product['reference'] ?? null, 120, 'Référence'));
			if (in_array($reference, ['/', '-', '—'], true) || isset($seen[$reference])) {
				throw new \InvalidArgumentException('Référence invalide ou en double : '.$reference);
			}
			$seen[$reference] = true;
			$matches = $existing[$reference] ?? [];
			if (count($matches) > 1) {
				$id = self::productId($product);
				$matches = array_filter($matches, static fn($item) => self::productId($item) === $id);
				if (count($matches) !== 1) {
					throw new \InvalidArgumentException('Référence ambiguë dans le catalogue : '.$reference);
				}
			}
			$oldIndex = array_key_first($matches);
			$old = $oldIndex !== null ? $matches[$oldIndex] : [];
			$provided = array_filter($product, static fn($value) => $value !== '');
			$merged = array_replace($old, $provided);
			if ($old) {
				// La référence et la désignation portent l’identité utilisée par les fiches et la publication.
				$merged['reference'] = $old['reference'];
				$merged['designation'] = $old['designation'];
				if (empty($product['stock_location']) && in_array($product['availability'] ?? '', ['supplier','out_of_stock'], true)) {
					$merged['stock_location'] = '';
				}
			}
			if (!empty($product['sale_ttc'])) {
				$merged['sale_ttc'] = number_format(self::number($product['sale_ttc'], 0.01, 999999999999.99), 2, '.', '');
				self::fillPayments($merged);
			}
			$payments = array_intersect_key($merged, array_flip(array_map(static fn($term) => 'm'.$term, self::FINANCE_TERMS)));
			if (!$old && (empty($merged['designation']) || (empty($merged['sale_ttc']) && !array_filter($payments)))) {
				$missingPrice[] = $product['reference'];
				continue;
			}
			if ($oldIndex === null) $added++;
			else $kept[$oldIndex] = true;
			$next[] = $merged;
		}
		if (!$next) throw new \InvalidArgumentException('Le remplacement doit laisser au moins un produit importable.');
		$removed = [];
		foreach ($config['listing'] as $index => $product) {
			if (!isset($kept[$index])) $removed[] = array_intersect_key($product, ['reference'=>true, 'designation'=>true]);
		}
		$config['listing'] = $next;
		$encoded = $this->encodeConfig($config);
		$result = ['count'=>count($next), 'added'=>$added, 'kept'=>count($kept), 'removed'=>count($removed),
			'removed_rows'=>$removed, 'skipped_rows'=>$missingPrice, 'confirmation'=>$token, 'backup_saved'=>false];
		if ($confirmation !== '') {
			if ($this->config->getAppValue('callcrm','wa_chatbot','') !== $before) {
				throw new \DomainException('Le catalogue a changé. Relancez l’aperçu.');
			}
			if ($before !== '') {
				$this->config->setAppValue('callcrm','wa_listing_backup',$before);
				$result['backup_saved'] = true;
			}
			$this->config->setAppValue('callcrm','wa_chatbot',$encoded);
		}
		return $result;
	}

	public function clearListing(string $confirmation = ''): array {
		$before = $this->config->getAppValue('callcrm','wa_chatbot','');
		$token = hash('sha256', "clear-listing\n".$before);
		$removed = count($this->get()['listing']);
		$result = ['removed'=>$removed, 'confirmation'=>$token, 'backup_saved'=>false];
		if ($confirmation === '') return $result;
		if (!hash_equals($token, $confirmation) || $this->config->getAppValue('callcrm','wa_chatbot','') !== $before) {
			throw new \DomainException('Le catalogue a changé. Relancez la confirmation.');
		}
		if ($removed === 0) return $result;
		$config = json_decode($before, true, 512, JSON_THROW_ON_ERROR);
		unset($config['listing_zip']);
		$config['listing'] = [];
		$encoded = json_encode($config, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
		$this->config->setAppValue('callcrm','wa_listing_backup',$before);
		$this->config->setAppValue('callcrm','wa_chatbot',$encoded);
		$result['backup_saved'] = true;
		return $result;
	}

	public function listingBackup(): string {
		return $this->config->getAppValue('callcrm','wa_listing_backup','');
	}

	public function updatePrices(array $ids, mixed $purchase, mixed $sale, mixed $margin): int {
		if (!$ids || count($ids)>1500 || ($margin === null && count($ids)!==1)) {
			throw new \InvalidArgumentException('Sélection de produits invalide.');
		}
		foreach ($ids as $id) {
			if (!is_string($id) || !preg_match('/^[a-f0-9]{48}$/D',$id)) throw new \InvalidArgumentException('Référence de produit invalide.');
		}
		$selected = array_fill_keys($ids,true);
		$marginRate = $margin === null ? null : self::number($margin,0,10000);
		$config = $this->get();
		foreach ($config['listing'] as &$row) {
			$id = self::productId($row);
			if (!isset($selected[$id])) continue;
			$cost = $purchase === null
				? (float)($row['purchase_ht'] ?? 0)
				: self::number($purchase,0.01,999999999999.99);
			if ($marginRate !== null && $cost <= 0) {
				throw new \InvalidArgumentException('Prix d’achat HT manquant pour '.$row['designation'].'.');
			}
			// Comme le classeur : marge sur achat HT, puis TVA de 19 %.
			$price = round($marginRate !== null ? $cost * (1 + $marginRate / 100) * 1.19
				: self::number($sale,0.01,999999999999.99), 2);
			if ($cost > 0) $row['purchase_ht'] = number_format($cost,2,'.','');
			$row['sale_ttc'] = number_format($price,2,'.','');
			self::fillPayments($row);
			$updated[$id] = true;
		}
		unset($row);
		if (count($updated ?? []) !== count($selected)) throw new \InvalidArgumentException('Un produit sélectionné a disparu. Actualisez le catalogue.');
		$this->save($config);
		return count($selected);
	}

	public function save(array $draft): array {
		$this->config->setAppValue('callcrm','wa_chatbot',$this->encodeConfig($draft));
		return $this->get();
	}

	private function encodeConfig(array $draft): string {
		$texts = $draft['texts'] ?? [];
		$clean = ['texts'=>['welcome'=>self::text($texts['welcome'] ?? null,900,'Accueil')]];
		foreach (['fr','ar'] as $lang) {
			foreach (array_keys(self::TEXTS[$lang]) as $key) {
				$limit = $key==='agent' ? 24 : (in_array($key,['moto','appliance','furniture'],true) ? 96 : 900);
				$clean['texts'][$lang][$key] = self::text($texts[$lang][$key] ?? null,$limit,$lang.' / '.$key);
			}
		}
		foreach (self::COLUMNS as $sheet=>$columns) {
			$rows = $draft[$sheet] ?? ($sheet==='listing' ? $this->get()['listing'] : null);
			$max = $sheet==='listing' ? 1500 : 500;
			if (!is_array($rows) || !array_is_list($rows) || count($rows)>$max) {
				throw new \InvalidArgumentException('Maximum '.$max.' lignes dans l’onglet '.$sheet.'.');
			}
			$clean[$sheet] = [];
			foreach ($rows as $index=>$row) {
				if (!is_array($row)) throw new \InvalidArgumentException('Ligne Excel invalide.');
				$values = [];
				foreach ($columns as $key=>$limit) {
					$optional = $sheet==='listing' ? !in_array($key,['reference','designation'],true)
						: in_array($key,['aliases','availability','price'],true);
					$values[$key] = self::text($row[$key] ?? '',$limit,$sheet.' · ligne '.($index+2).' · '.$key,$optional);
				}
				if ($sheet==='listing') {
					$values['product_url'] = self::validateProductUrl($values['product_url']);
					$values['availability'] = self::validateAvailability($values['availability']);
					if ($values['stock_quantity'] !== '' && !preg_match('/^[0-9]{1,9}$/D', $values['stock_quantity'])) {
						throw new \InvalidArgumentException('Quantité de stock invalide.');
					}
					foreach (array_merge(self::PRICE_FIELDS, ['m12','m24','m36','m48','m60']) as $month) {
						$amount = str_replace(',','.',preg_replace('/\s+/u','',$values[$month]));
						if ($amount!=='' && (!preg_match('/^\d{1,12}(?:\.\d{1,2})?$/D',$amount) || (float)$amount<=0)) {
							throw new \InvalidArgumentException('Listing · ligne '.($index+2).' · prix ou mensualité invalide.');
						}
						$values[$month] = $amount;
					}
				}
				if ($sheet==='catalog') {
					$date = \DateTimeImmutable::createFromFormat('!Y-m-d',$values['updated']);
					if (!$date || $date->format('Y-m-d') !== $values['updated']) {
						throw new \InvalidArgumentException('Catalogue · ligne '.($index+2).' · date attendue au format AAAA-MM-JJ.');
					}
					$price = str_replace(',','.',preg_replace('/\s+/u','',$values['price']));
					if ($price!=='' && !preg_match('/^\d{1,12}(?:\.\d{1,2})?$/D',$price)) {
						throw new \InvalidArgumentException('Catalogue · ligne '.($index+2).' · prix en DA invalide.');
					}
					$values['price'] = $price;
				}
				$clean[$sheet][] = $values;
			}
		}
		$replies = $draft['replies'] ?? $this->get()['replies'];
		foreach ($this->defaultReplies() as $key=>$defaults) {
			foreach (['fr','ar'] as $lang) {
				$text = self::text($replies[$key][$lang] ?? $defaults[$lang],900,$defaults['label'].' · '.$lang);
				if (!in_array($key,['website','prices'],true) && preg_match('~https?://|www\.|eshop\.csmtaksit\.dz~i',$text)) {
					throw new \InvalidArgumentException($defaults['label'].' · les réponses doivent rester dans WhatsApp.');
				}
				if ($text !== $defaults[$lang]) $clean['replies'][$key][$lang] = $text;
			}
		}
		// Store calculated payments only when they differ from the reference formula.
		$packed = $clean['listing'];
		$paymentKeys = array_map(static fn(int $term): string => 'm'.$term, self::FINANCE_TERMS);
		$paymentFields = array_flip($paymentKeys);
		foreach ($packed as &$row) {
			if (empty($row['sale_ttc'])) continue;
			$calculated = [];
			$calculated['sale_ttc'] = $row['sale_ttc'];
			self::fillPayments($calculated);
			if (array_intersect_key($row, $paymentFields) === array_intersect_key($calculated, $paymentFields)) {
				$row = array_diff_key($row, $paymentFields) + ['derived_payments'=>true];
			}
		}
		unset($row);
		$listing = gzencode(json_encode($packed,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),9);
		if ($listing===false) throw new \RuntimeException('Compression du listing impossible.');
		$clean['listing_zip'] = base64_encode($listing);
		unset($clean['listing']);
		$json = json_encode($clean,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
		if (strlen($json)>60000) throw new \InvalidArgumentException('Les réglages du chatbot dépassent 60 Ko de texte.');
		return $json;
	}

	private static function text(mixed $value, int $limit, string $field, bool $optional=false): string {
		$value = is_string($value) ? trim($value) : null;
		if ($value===null || (!$optional && $value==='') || mb_strlen($value)>$limit) {
			throw new \InvalidArgumentException($field.' · '.($optional?'':'texte obligatoire, ').$limit.' caractères maximum.');
		}
		return $value;
	}
}
