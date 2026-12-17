<?php
namespace OCA\CallCrm\Service;

/** Temporary worksheet rows, with an optional sort that spills sorted runs to disk. */
final class ProspectJourneyRows implements \IteratorAggregate {
	private array $buffer = [];
	private array $runs = [];

	public function __construct(private ?\Closure $compare = null) {}

	public function add(array $row): void {
		if ($this->compare === null) {
			$this->runs[0] ??= new \SplTempFileObject(262144);
			$this->write($this->runs[0], $row);
			return;
		}
		$this->buffer[] = $row;
		if (count($this->buffer) >= 4096) { $this->flush(); }
	}

	private function write(\SplTempFileObject $file, array $row): void {
		$line = json_encode($row, JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE) . "\n";
		if ($file->fwrite($line) !== strlen($line)) { throw new \RuntimeException('Écriture temporaire incomplète.'); }
	}

	private function flush(): void {
		if (!$this->buffer) { return; }
		usort($this->buffer, $this->compare);
		$file = new \SplTempFileObject(-1);
		foreach ($this->buffer as $row) { $this->write($file, $row); }
		$this->runs[] = $file;
		$this->buffer = [];
	}

	private static function read(\SplTempFileObject $file): ?array {
		if ($file->eof()) { return null; }
		$line = $file->fgets();
		return $line === '' ? null : json_decode($line, true, 512, JSON_THROW_ON_ERROR);
	}

	public function getIterator(): \Traversable {
		if ($this->compare === null) {
			if (!$this->runs) { return; }
			$file = $this->runs[0];
			$file->rewind();
			while (($row = self::read($file)) !== null) { yield $row; }
			return;
		}

		$this->flush();
		$heap = new class($this->compare) extends \SplHeap {
			public function __construct(private \Closure $order) {}
			protected function compare(mixed $a, mixed $b): int {
				return -($this->order)($a[0], $b[0]);
			}
		};
		foreach ($this->runs as $index => $file) {
			$file->rewind();
			if (($row = self::read($file)) !== null) { $heap->insert([$row, $index]); }
		}
		while (!$heap->isEmpty()) {
			[$row, $index] = $heap->extract();
			yield $row;
			if (($next = self::read($this->runs[$index])) !== null) { $heap->insert([$next, $index]); }
		}
	}
}
