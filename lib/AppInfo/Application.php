<?php

declare(strict_types=1);

namespace OCA\WebAppNextcloudNotes\AppInfo;

use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;

class Application extends App implements IBootstrap {
	public const APP_ID = 'webappnextcloudnotes';

	public function __construct(array $urlParams = []) {
		parent::__construct(self::APP_ID, $urlParams);
	}

	public function register(IRegistrationContext $context): void {
		$context->registerNavigationEntry([
			'id' => self::APP_ID,
			'name' => 'Notes Web',
			'route' => 'webappnextcloudnotes.page.index',
			'order' => 10,
		]);
	}

	public function boot(IBootContext $context): void {
	}
}
