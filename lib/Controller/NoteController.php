<?php

declare(strict_types=1);

namespace OCA\WebAppNextcloudNotes\Controller;

use OCA\WebAppNextcloudNotes\Exception\ConflictException;
use OCA\WebAppNextcloudNotes\Exception\ForbiddenException;
use OCA\WebAppNextcloudNotes\Service\NoteService;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Controller;
use OCP\AppFramework\Http\DataResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\Files\NotFoundException;
use OCP\IRequest;

class NoteController extends Controller {
	public function __construct(private IRequest $request, private NoteService $notes) {
		parent::__construct('webappnextcloudnotes', $request);
	}

	#[NoAdminRequired]
	public function index(): DataResponse|JSONResponse {
		try {
			return new DataResponse($this->notes->listNotes());
		} catch (\Throwable $e) {
			return $this->error($e);
		}
	}

	#[NoAdminRequired]
	public function create(): DataResponse|JSONResponse {
		try {
			$title = (string)$this->request->getParam('title', 'Neue Notiz');
			$content = (string)$this->request->getParam('content', '');
			return new DataResponse($this->notes->createNote($title, $content), Http::STATUS_CREATED);
		} catch (\Throwable $e) {
			return $this->error($e);
		}
	}

	#[NoAdminRequired]
	public function show(string $id): DataResponse|JSONResponse {
		try {
			return new DataResponse($this->notes->getNote($id));
		} catch (\Throwable $e) {
			return $this->error($e);
		}
	}

	#[NoAdminRequired]
	public function update(string $id): DataResponse|JSONResponse {
		try {
			$baseRevision = (string)$this->request->getParam('base_revision', '');
			$content = (string)$this->request->getParam('content', '');
			return new DataResponse($this->notes->updateNote($id, $baseRevision, $content));
		} catch (\Throwable $e) {
			return $this->error($e);
		}
	}

	#[NoAdminRequired]
	public function destroy(string $id): DataResponse|JSONResponse {
		try {
			$this->notes->deleteNote($id);
			return new DataResponse(['success' => true]);
		} catch (\Throwable $e) {
			return $this->error($e);
		}
	}

	private function error(\Throwable $e): JSONResponse {
		if ($e instanceof ConflictException) {
			return new JSONResponse(['error' => $e->getMessage(), 'note' => $e->getNote()], Http::STATUS_CONFLICT);
		}
		if ($e instanceof \InvalidArgumentException) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		}
		if ($e instanceof NotFoundException) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_NOT_FOUND);
		}
		if ($e instanceof ForbiddenException) {
			return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_FORBIDDEN);
		}

		return new JSONResponse(['error' => 'Interner Fehler.'], Http::STATUS_INTERNAL_SERVER_ERROR);
	}
}
