<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;

/** Photos des produits du listing (une par produit, clé = WaChatbot::productId), dans les données de l'application. */
final class ProductPhotos {
	private const FOLDER = 'product-photos';
	private const MAX_BYTES = 400000;

	public function __construct(private IAppData $data) {}

	private function folder(): ISimpleFolder {
		try { return $this->data->getFolder(self::FOLDER); } catch (NotFoundException) { return $this->data->newFolder(self::FOLDER); }
	}

	/** Identifiants des produits qui ont une photo (une seule lecture du dossier). */
	public function ids(): array {
		$ids = [];
		foreach ($this->folder()->getDirectoryListing() as $file) $ids[substr($file->getName(), 0, -4)] = true;
		return $ids;
	}

	public function get(string $id): ?ISimpleFile {
		if (!preg_match('/^[a-f0-9]{48}$/D', $id)) return null;
		try { return $this->folder()->getFile($id . '.jpg'); } catch (NotFoundException) { return null; }
	}

	/** Enregistre une photo JPEG (contrôle de la signature et de la taille). */
	public function put(string $id, string $jpeg): void {
		if (!preg_match('/^[a-f0-9]{48}$/D', $id)) throw new \InvalidArgumentException('Produit invalide.');
		if (strlen($jpeg) > self::MAX_BYTES || !str_starts_with($jpeg, "\xFF\xD8\xFF")) throw new \InvalidArgumentException('Photo JPEG de 400 Ko au plus.');
		$folder = $this->folder();
		try { $folder->getFile($id . '.jpg')->putContent($jpeg); } catch (NotFoundException) { $folder->newFile($id . '.jpg', $jpeg); }
	}
}
