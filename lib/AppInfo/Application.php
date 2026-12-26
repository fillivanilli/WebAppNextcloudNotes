<?php

declare(strict_types=1);

namespace OCA\WebAppNextcloudNotes\AppInfo;

use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;
use OCP\INavigationManager;
use OCP\IURLGenerator;

class Application extends App implements IBootstrap {
	public const APP_ID = 'webappnextcloudnotes';

	public function __construct(array $urlParams = []) {
		parent::__construct(self::APP_ID, $urlParams);
	}

	public function register(IRegistrationContext $context): void {
	}

	public function boot(IBootContext $context): void {
		$navigationManager = $context->getServerContainer()->get(INavigationManager::class);
		$navigationManager->add(function () use ($context): ?array {
			return [
				'id' => self::APP_ID,
				'name' => 'Notes Web',
				'href' => $context->getServerContainer()->get(IURLGenerator::class)->linkToRoute('webappnextcloudnotes.page.index'),
				'order' => 10,
				'app' => self::APP_ID,
			];
		});
	}
}
