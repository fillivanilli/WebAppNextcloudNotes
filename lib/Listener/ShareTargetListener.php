<?php

declare(strict_types=1);

namespace OCA\Fillnotes\Listener;

use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\Share\Events\VerifyMountPointEvent;

class ShareTargetListener implements IEventListener {
	public function handle(Event $event): void {
		if (!$event instanceof VerifyMountPointEvent) {
			return;
		}

		$target = $event->getShare()->getTarget();
		if (is_string($target) && str_contains($target, '/freigaben/')) {
			$event->setParent($this->normalizedParent($target));
			$event->setCreateParent(true);
		}
	}

	private function normalizedParent(string $target): string {
		$parts = [];
		foreach (explode('/', trim(dirname($target), '/')) as $part) {
			if ($part !== '' && ($parts === [] || end($parts) !== $part)) {
				$parts[] = $part;
			}
		}

		return '/' . implode('/', $parts);
	}
}
