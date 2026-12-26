<?php

declare(strict_types=1);

namespace OCA\WebAppNextcloudNotes\Exception;

class ConflictException extends \RuntimeException {
	public function __construct(private array $note) {
		parent::__construct('Die Notiz wurde zwischenzeitlich geändert.');
	}

	public function getNote(): array {
		return $this->note;
	}
}
