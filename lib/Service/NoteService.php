<?php

declare(strict_types=1);

namespace OCA\Fillnotes\Service;

use OCA\Fillnotes\Exception\ConflictException;
use OCA\Fillnotes\Exception\ForbiddenException;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\IConfig;
use OCP\IGroupManager;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Share\IShare;
use OCP\Share\IManager as ShareManager;

class NoteService {
	private const DEFAULT_NOTES_FOLDER = 'Notes';

	public function __construct(
		private IRootFolder $rootFolder,
		private IUserSession $userSession,
		private IUserManager $userManager,
		private IGroupManager $groupManager,
		private IConfig $config,
		private ShareManager $shareManager,
	) {
	}

	public function listNotes(): array {
		$userId = $this->currentUserId();
		$notes = [];

		foreach ($this->ownNotes($userId) as $note) {
			$notes[$note['id']] = $note;
		}

		foreach ($this->sharedSharesForUser($userId) as $share) {
			try {
				$node = $share->getNode();
			} catch (\Throwable) {
				continue;
			}

			if (!$node instanceof File || strtolower($node->getExtension()) !== 'md') {
				continue;
			}

			$permission = $this->canEdit($share->getPermissions()) ? 'edit' : 'read';

			try {
				$note = $this->mapNote($node, $share->getShareOwner(), $permission);
				$note['shared_with'] = [$note['owner']];
			} catch (\Throwable) {
				continue;
			}

			$id = $note['id'];
			if (!isset($notes[$id]) || ($notes[$id]['permission'] === 'read' && $permission === 'edit')) {
				$notes[$id] = $note;
			}
		}

		$notes = array_values($notes);
		usort($notes, static function (array $a, array $b): int {
			$byDate = $b['updated_at'] <=> $a['updated_at'];
			return $byDate !== 0 ? $byDate : $a['title'] <=> $b['title'];
		});

		return $notes;
	}

	public function getNote(string $id): array {
		$userId = $this->currentUserId();
		$file = $this->findFile($id, $userId);
		$owner = $file->getOwner()?->getUID() ?? $userId;
		$permission = $this->permissionForFile($file, $userId, $owner);

		if ($permission === null) {
			throw new NotFoundException('Notiz nicht gefunden.');
		}

		$note = $this->mapNote($file, $owner, $permission);
		if ($permission === 'owner') {
			return $this->withSharedRecipients($note, $file);
		}
		$note['shared_with'] = [$owner];
		return $note;
	}

	public function createNote(string $title, string $content): array {
		$userId = $this->currentUserId();
		$folder = $this->notesFolder($userId, true);
		$filename = $this->uniqueFilename($folder, $this->titleFromContent($content, $title));

		try {
			$file = $folder->newFile($filename, $content);
		} catch (\Throwable $e) {
			throw new \RuntimeException('Die Notiz konnte nicht erstellt werden.', 0, $e);
		}

		return $this->mapNote($file, $userId, 'owner');
	}

	public function updateNote(string $id, string $baseRevision, string $content): array {
		$userId = $this->currentUserId();
		$note = $this->getNote($id);

		if (!in_array($note['permission'], ['owner', 'edit'], true)) {
			throw new ForbiddenException('Keine Bearbeitungsberechtigung.');
		}
		if ($baseRevision !== $note['revision']) {
			throw new ConflictException($note);
		}

		$file = $this->findFile($id, $userId);

		try {
			$file->putContent($content);
		} catch (\Throwable $e) {
			throw new \RuntimeException('Die Notiz konnte nicht gespeichert werden.', 0, $e);
		}

		if ($note['permission'] === 'owner') {
			$parent = $file->getParent();
			if ($parent instanceof Folder) {
				$newTitle = $this->titleFromContent($content, pathinfo($file->getName(), PATHINFO_FILENAME));
				$newFilename = $this->uniqueFilename($parent, $newTitle, $file);
				if ($newFilename !== $file->getName()) {
					try {
						$file->move(dirname($file->getPath()) . '/' . $newFilename);
					} catch (\Throwable $e) {
						throw new \RuntimeException('Der Dateiname konnte nicht angepasst werden.', 0, $e);
					}
				}
			}
		}

		return $this->getNote($id);
	}

	public function deleteNote(string $id): void {
		$userId = $this->currentUserId();
		$note = $this->getNote($id);

		if ($note['permission'] !== 'owner') {
			throw new ForbiddenException('Nur der Besitzer kann die Notiz löschen.');
		}

		$file = $this->findFile($id, $userId);

		foreach ($this->getSharesForFile($file, $note['owner']) as $share) {
			try {
				$this->shareManager->deleteShare($share);
			} catch (\Throwable) {
			}
		}

		try {
			$file->delete();
		} catch (\Throwable $e) {
			throw new \RuntimeException('Die Notiz konnte nicht gelöscht werden.', 0, $e);
		}
	}

	public function listShares(string $id): array {
		$userId = $this->currentUserId();
		$note = $this->getNote($id);
		$this->assertOwner($note);
		$file = $this->findFile($id, $userId);

		return array_map(fn (IShare $share): array => $this->mapShare($share), $this->getSharesForFile($file, $note['owner']));
	}

	public function createShare(string $id, string $recipient, string $type, string $permission): array {
		$userId = $this->currentUserId();
		$note = $this->getNote($id);
		$this->assertOwner($note);
		$recipient = trim($recipient);

		if ($recipient === '') {
			throw new \InvalidArgumentException('Empfänger fehlt.');
		}
		if (!in_array($type, ['user', 'group'], true)) {
			throw new \InvalidArgumentException('Ungültiger Empfängertyp.');
		}
		if (!in_array($permission, ['read', 'edit'], true)) {
			throw new \InvalidArgumentException('Ungültige Berechtigung.');
		}
		if ($type === 'user' && $recipient === $userId) {
			throw new \InvalidArgumentException('Die Notiz ist bereits mit dir geteilt.');
		}
		if ($type === 'user' && $this->userManager->get($recipient) === null) {
			throw new \InvalidArgumentException('Nextcloud-Benutzer nicht gefunden.');
		}
		if ($type === 'group' && $this->groupManager->get($recipient) === null) {
			throw new \InvalidArgumentException('Nextcloud-Gruppe nicht gefunden.');
		}

		$file = $this->findFile($id, $userId);
		$shareType = $type === 'user' ? IShare::TYPE_USER : IShare::TYPE_GROUP;
		$permissions = $permission === 'edit' ? Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE : Constants::PERMISSION_READ;
		$targetOwner = $type === 'user' ? $recipient : $userId;
		$targetFolder = $this->notesFolderPath($targetOwner);
		$target = '/' . trim($targetFolder, '/') . '/freigaben/' . $file->getName();

		foreach ($this->getSharesForFile($file, $note['owner']) as $share) {
			if ($share->getShareType() === $shareType && $share->getSharedWith() === $recipient) {
				if ($type === 'user' && $share->getTarget() !== $target) {
					$share->setTarget($target);
					$share = $this->shareManager->moveShare($share, $recipient);
				}
				$share->setPermissions($permissions);
				$this->shareManager->updateShare($share);
				return $this->mapShare($share);
			}
		}

		$share = $this->shareManager->newShare();
		$share->setNode($file);
		$share->setShareType($shareType);
		$share->setSharedWith($recipient);
		$share->setPermissions($permissions);
		$share->setSharedBy($userId);
		$share->setShareOwner($note['owner']);
		$share->setTarget($target);
		$share = $this->shareManager->createShare($share);

		return $this->mapShare($share);
	}

	public function removeShare(string $id, string $shareId): void {
		$userId = $this->currentUserId();
		$note = $this->getNote($id);
		$this->assertOwner($note);
		$file = $this->findFile($id, $userId);

		foreach ($this->getSharesForFile($file, $note['owner']) as $share) {
			if ($share->getId() === $shareId) {
				$this->shareManager->deleteShare($share);
				return;
			}
		}

		throw new NotFoundException('Freigabe nicht gefunden.');
	}

	private function ownNotes(string $userId): array {
		try {
			$folder = $this->notesFolder($userId, false);
		} catch (NotFoundException) {
			return [];
		}

		$notes = [];
		foreach ($folder->getDirectoryListing() as $node) {
			if (!$node instanceof File || strtolower($node->getExtension()) !== 'md') {
				continue;
			}

			try {
				$notes[] = $this->withSharedRecipients($this->mapNote($node, $userId, 'owner'), $node);
			} catch (\Throwable) {
			}
		}

		return $notes;
	}

	private function findFile(string $id, string $userId): File {
		try {
			$node = $this->userFolder($userId)->getById($id);
		} catch (NotFoundException) {
			$node = $this->findSharedFile($id, $userId);
		}

		if (is_array($node)) {
			$node = reset($node);
		}
		if (!$node instanceof File || strtolower($node->getExtension()) !== 'md') {
			throw new NotFoundException('Notiz nicht gefunden.');
		}

		return $node;
	}

	private function findSharedFile(string $id, string $userId): ?File {
		foreach ($this->sharedSharesForUser($userId) as $share) {
			try {
				$node = $share->getNode();
			} catch (\Throwable) {
				continue;
			}

			if ($node instanceof File && (string)$node->getId() === (string)$id) {
				return $node;
			}
		}

		return null;
	}

	private function sharedSharesForUser(string $userId): array {
		$shares = $this->shareManager->getSharedWith($userId, IShare::TYPE_USER, null, -1);
		$shares = array_merge($shares, $this->shareManager->getSharedWith($userId, IShare::TYPE_GROUP, null, -1));

		return $shares;
	}

	private function permissionForFile(File $file, string $userId, string $owner): ?string {
		if ($owner === $userId) {
			return 'owner';
		}

		$permission = null;
		foreach ($this->sharedSharesForUser($userId) as $share) {
			try {
				if ((string)$share->getNodeId() !== (string)$file->getId()) {
					continue;
				}
			} catch (\Throwable) {
				continue;
			}

			if ($this->canEdit($share->getPermissions())) {
				return 'edit';
			}
			$permission = 'read';
		}

		return $permission;
	}

	private function getSharesForFile(File $file, string $owner): array {
		return array_merge(
			$this->shareManager->getSharesBy($owner, IShare::TYPE_USER, $file),
			$this->shareManager->getSharesBy($owner, IShare::TYPE_GROUP, $file),
		);
	}

	public function getViewPreference(): string {
		$view = $this->config->getUserValue($this->currentUserId(), 'fillnotes', 'view', 'grid');
		return in_array($view, ['grid', 'list'], true) ? $view : 'grid';
	}

	public function setViewPreference(string $view): void {
		if (!in_array($view, ['grid', 'list'], true)) {
			throw new \InvalidArgumentException('Ungültige Ansicht.');
		}
		$this->config->setUserValue($this->currentUserId(), 'fillnotes', 'view', $view);
	}

	public function listUsers(): array {
		$userId = $this->currentUserId();
		$users = $this->userManager->searchDisplayName('', 200);
		if ($users === []) {
			$users = $this->userManager->search('', 200);
		}
		$users = array_filter($users, static fn ($user): bool => $user->getUID() !== $userId);
		$users = array_map(static fn ($user): array => [
			'uid' => $user->getUID(),
			'name' => $user->getDisplayName() ?: $user->getUID(),
		], $users);
		usort($users, static fn (array $a, array $b): int => $a['name'] <=> $b['name']);
		return array_values($users);
	}

	public function getNotesFolder(): string {
		return $this->notesFolderPath($this->currentUserId());
	}

	public function setNotesFolder(string $path): void {
		$userId = $this->currentUserId();
		$path = $this->validateNotesFolderPath($path);
		$this->config->setUserValue($userId, 'fillnotes', 'notes_folder', $path);
	}

	private function notesFolderPath(string $userId): string {
		$path = $this->config->getUserValue($userId, 'fillnotes', 'notes_folder', self::DEFAULT_NOTES_FOLDER);
		return $this->validateNotesFolderPath($path);
	}

	private function validateNotesFolderPath(string $path): string {
		$path = trim($path);
		$path = trim($path, "/ \t\n\r\0\x0B");

		if ($path === '') {
			return self::DEFAULT_NOTES_FOLDER;
		}

		$parts = [];
		foreach (explode('/', $path) as $part) {
			if ($part === '' || $part === '.' || $part === '..') {
				throw new \InvalidArgumentException('Ungültiger Ordnerpfad.');
			}
			if ($parts === [] || end($parts) !== $part) {
				$parts[] = $part;
			}
		}

		return implode('/', $parts);
	}

	private function notesFolder(string $userId, bool $create): Folder {
		$userFolder = $this->userFolder($userId);
		$path = $this->notesFolderPath($userId);

		try {
			$folder = $userFolder->get($path);
		} catch (NotFoundException $e) {
			if (!$create) {
				throw $e;
			}
			$folder = $this->ensureFolder($userFolder, $path);
		}

		if (!$folder instanceof Folder) {
			throw new \RuntimeException('Der Notes-Ordner ist nicht verfügbar.');
		}

		return $folder;
	}

	private function ensureFolder(Folder $userFolder, string $path): Folder {
		$current = $userFolder;

		foreach (explode('/', $path) as $part) {
			try {
				$next = $current->get($part);
			} catch (NotFoundException) {
				$next = $current->newFolder($part);
			}

			if (!$next instanceof Folder) {
				throw new \RuntimeException('Der Notes-Ordner ist nicht verfügbar.');
			}
			$current = $next;
		}

		return $current;
	}

	private function uniqueFilename(Folder $folder, string $title, ?File $currentFile = null): string {
		$base = $this->sanitizeFilename($title);
		$candidate = $base . '.md';
		$counter = 2;

		while (true) {
			try {
				$existing = $folder->get($candidate);
				if ($currentFile !== null && (string)$existing->getId() === (string)$currentFile->getId()) {
					return $candidate;
				}
				$candidate = $base . '-' . $counter . '.md';
				$counter++;
			} catch (NotFoundException) {
				return $candidate;
			}
		}
	}

	private function sanitizeFilename(string $title): string {
		$title = str_replace(['/', '\\', "\0"], '_', trim($title));
		$title = preg_replace('/[\s\p{Z}]+/u', '-', $title) ?? $title;
		$title = preg_replace('/[\x00-\x1F\x7F]/u', '', $title) ?? $title;
		$title = trim($title, "-");

		return $title === '' || $title === '.' || $title === '..' ? 'Notiz' : $title;
	}

	private function withSharedRecipients(array $note, File $file): array {
		$note['shared_with'] = [];

		if ($note['permission'] === 'owner') {
			try {
				$note['shared_with'] = array_values(array_unique(array_map(
					static fn (IShare $share): string => $share->getSharedWith(),
					$this->getSharesForFile($file, $note['owner']),
				)));
			} catch (\Throwable) {
			}
		}

		return $note;
	}

	private function mapNote(File $file, string $owner, string $permission): array {
		$content = $file->getContent();
		$fallback = pathinfo($file->getName(), PATHINFO_FILENAME);
		$mtime = $file->getMtime();

		return [
			'id' => (string)$file->getId(),
			'owner' => $owner,
			'title' => $this->titleFromContent($content, $fallback),
			'content' => $content,
			'revision' => sha1($content),
			'created_at' => $mtime,
			'updated_at' => $mtime,
			'permission' => $permission,
			'shared_with' => [],
		];
	}

	private function titleFromContent(string $content, string $fallback): string {
		$firstLine = trim(explode("\n", $content)[0]);
		$firstLine = preg_replace('/^#{1,6}\s+/', '', $firstLine) ?? $firstLine;

		return $firstLine === '' ? $fallback : $firstLine;
	}

	private function mapShare(IShare $share): array {
		return [
			'id' => $share->getId(),
			'note_id' => (string)$share->getNodeId(),
			'recipient' => $share->getSharedWith(),
			'type' => $share->getShareType() === IShare::TYPE_USER ? 'user' : 'group',
			'permission' => $this->canEdit($share->getPermissions()) ? 'edit' : 'read',
		];
	}

	private function assertOwner(array $note): void {
		if ($note['permission'] !== 'owner') {
			throw new ForbiddenException('Nur der Besitzer kann Freigaben verwalten.');
		}
	}

	private function canEdit(int $permissions): bool {
		return ($permissions & Constants::PERMISSION_UPDATE) !== 0;
	}

	private function userFolder(string $userId): Folder {
		return $this->rootFolder->getUserFolder($userId);
	}

	private function currentUserId(): string {
		$user = $this->userSession->getUser();
		if ($user === null) {
			throw new ForbiddenException('Nicht angemeldet.');
		}

		return $user->getUID();
	}
}
