<?php

declare(strict_types=1);

namespace OCA\Fillnotes\AppInfo;

use OCA\Fillnotes\Listener\ShareTargetListener;
use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;
use OCP\INavigationManager;
use OCP\IURLGenerator;
use OCP\Share\Events\VerifyMountPointEvent;

class Application extends App implements IBootstrap {
	public const APP_ID = 'fillnotes';

	public function __construct(array $urlParams = []) {
		parent::__construct(self::APP_ID, $urlParams);
	}

	public function register(IRegistrationContext $context): void {
		$context->registerEventListener(VerifyMountPointEvent::class, ShareTargetListener::class);
	}

	public function boot(IBootContext $context): void {
		$navigationManager = $context->getServerContainer()->get(INavigationManager::class);
		$urlGenerator = $context->getServerContainer()->get(IURLGenerator::class);
		$navigationManager->add(function () use ($urlGenerator): ?array {
			return [
				'id' => self::APP_ID,
				'name' => 'FillNotes',
				'href' => $urlGenerator->linkToRoute('fillnotes.page.index'),
				'icon' => $urlGenerator->imagePath(self::APP_ID, 'fillnotes.png'),
				'order' => 10,
				'app' => self::APP_ID,
			];
		});
	}
}
