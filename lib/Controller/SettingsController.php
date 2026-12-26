<?php

declare(strict_types=1);

namespace OCA\Fillnotes\Controller;

use OCA\Fillnotes\Exception\ForbiddenException;
use OCA\Fillnotes\Service\NoteService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;

class SettingsController extends Controller {
	public function __construct(IRequest $request, private NoteService $notes) {
		parent::__construct('fillnotes', $request);
	}

	#[NoAdminRequired]
	public function index(): DataResponse|JSONResponse {
		try {
			return new DataResponse([
				'folder' => $this->notes->getNotesFolder(),
				'view' => $this->notes->getViewPreference(),
			]);
		} catch (\Throwable $e) {
			return $this->error($e);
		}
	}

	#[NoAdminRequired]
	public function update(): DataResponse|JSONResponse {
		try {
			$folder = $this->request->getParam('folder');
			if ($folder !== null) {
				$this->notes->setNotesFolder((string)$folder);
			}

			$view = $this->request->getParam('view');
			if ($view !== null) {
				$this->notes->setViewPreference((string)$view);
			}

			return new DataResponse([
				'folder' => $this->notes->getNotesFolder(),
				'view' => $this->notes->getViewPreference(),
			]);
		} catch (\Throwable $e) {
			return $this->error($e);
		}
	}

	#[NoAdminRequired]
	public function users(): DataResponse|JSONResponse {
		try {
			return new DataResponse($this->notes->listUsers());
		} catch (\Throwable $e) {
			return $this->error($e);
		}
	}

	private function error(\Throwable $e): JSONResponse {
		if ($e instanceof \InvalidArgumentException) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		}
		if ($e instanceof ForbiddenException) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_FORBIDDEN);
		}

		return new JSONResponse(['error' => 'Interner Fehler.'], Http::STATUS_INTERNAL_SERVER_ERROR);
	}
}
