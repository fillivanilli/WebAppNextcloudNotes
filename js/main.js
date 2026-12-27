(function () {
	'use strict';

	const utils = window.NotesWebUtils;
	const apiBase = window.OC && typeof window.OC.generateUrl === 'function'
		? window.OC.generateUrl('/apps/fillnotes/api/notes')
		: '/apps/fillnotes/api/notes';
	const settingsApiBase = window.OC && typeof window.OC.generateUrl === 'function'
		? window.OC.generateUrl('/apps/fillnotes/api/settings')
		: '/apps/fillnotes/api/settings';
	const usersApiBase = window.OC && typeof window.OC.generateUrl === 'function'
		? window.OC.generateUrl('/apps/fillnotes/api/users')
		: '/apps/fillnotes/api/users';
	const state = {
		notes: [],
		current: null,
		baseRevision: '',
		dirty: false,
		saving: false,
		conflict: null,
		view: 'grid',
		search: '',
		saveTimer: null,
	};
	const elements = {};

	async function api(path, options = {}) {
		const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
		const requestToken = (window.OC && window.OC.requestToken)
			|| document.querySelector('head[data-requesttoken]')?.getAttribute('data-requesttoken')
			|| document.querySelector('meta[name="requesttoken"]')?.getAttribute('content')
			|| document.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
		if (requestToken) {
			headers.requesttoken = requestToken;
		}
		const response = await fetch((options.base || apiBase) + path, {
			method: options.method || 'GET',
			headers,
			body: options.body ? JSON.stringify(options.body) : undefined,
			credentials: 'same-origin',
		});
		let data = null;
		let raw = '';
		try {
			raw = await response.text();
			data = raw ? JSON.parse(raw) : null;
		} catch (error) {
			data = null;
		}
		if (!response.ok) {
			const detail = (data && data.error) || raw.slice(0, 300) || `HTTP ${response.status}`;
			const requestError = new Error(`HTTP ${response.status}: ${detail}`);
			requestError.status = response.status;
			requestError.data = data;
			throw requestError;
		}
		return data;
	}

	function init() {
		const root = document.getElementById('wn-app');
		root.innerHTML = `
			<div class="wn-layout">
				<aside class="wn-sidebar">
					<div class="wn-sidebar-header">
						<h1>FillNotes</h1>
						<div class="wn-actions">
							<button id="wn-settings" class="button" type="button">Ordner</button>
							<button id="wn-new" class="button primary" type="button">+ Notiz</button>
						</div>
					</div>
					<div class="wn-view-toggle">
						<button id="wn-grid-view" class="button" type="button">Kacheln</button>
						<button id="wn-list-view" class="button" type="button">Liste</button>
					</div>
					<div class="wn-search-container">
						<input id="wn-search" class="wn-search" type="search" placeholder="Notizen filtern …">
					</div>
					<div id="wn-note-list" class="wn-note-list wn-grid"></div>
				</aside>
				<section class="wn-editor">
					<div id="wn-empty" class="wn-empty">Notiz auswählen oder neue Notiz erstellen.</div>
					<div id="wn-note" hidden>
						<header class="wn-editor-header">
							<div class="wn-editor-meta">
								<span id="wn-permission" class="wn-badge"></span>
								<span id="wn-save-state" class="wn-save-state" aria-live="polite"></span>
							</div>
							<div class="wn-actions">
								<button id="wn-delete" class="button danger" type="button">Löschen</button>
								<button id="wn-share" class="button" type="button">Teilen</button>
								<button id="wn-close-editor" class="button wn-close-editor" type="button">zur Übersicht</button>
							</div>
						</header>
						<div class="wn-editor-toolbar" role="toolbar" aria-label="Markdown formatieren">
							<button class="button" type="button" data-wn-format="larger" title="Größer: Überschrift eine Ebene höher">Größer</button>
							<button class="button" type="button" data-wn-format="smaller" title="Kleiner: Überschrift eine Ebene tiefer">Kleiner</button>
							<button class="button" type="button" data-wn-format="bold" title="Fett">Fett</button>
							<button class="button" type="button" data-wn-format="italic" title="Kursiv">Kursiv</button>
							<button class="button" type="button" data-wn-format="underline" title="Unterstrichen">Unterstrichen</button>
							<button class="button" type="button" data-wn-format="checklist" title="Checkliste einfügen oder Haken umschalten">Checkliste</button>
						</div>
						<textarea id="wn-content" placeholder="Notiz…"></textarea>
						<div id="wn-status" class="wn-status"></div>
						<div id="wn-conflict" class="wn-conflict" hidden></div>
					</div>
				</section>
			</div>
			<div id="wn-dialog-backdrop" class="wn-dialog-backdrop" hidden>
				<div class="wn-dialog" role="dialog" aria-modal="true" aria-label="Notiz teilen">
					<header class="wn-dialog-header">
						<h2>Notiz teilen</h2>
						<button id="wn-dialog-close" class="button" type="button">×</button>
					</header>
					<div id="wn-share-list"></div>
					<form id="wn-share-form" class="wn-share-form">
						<select id="wn-recipient" required></select>
						<input id="wn-recipient-manual" placeholder="Gruppen-ID (optional)" hidden>
						<select id="wn-recipient-type">
							<option value="user">Benutzer</option>
							<option value="group">Gruppe</option>
						</select>
						<select id="wn-share-permission">
							<option value="read">Lesen</option>
							<option value="edit">Bearbeiten</option>
						</select>
						<button class="button primary" type="submit">Teilen</button>
					</form>
					<div id="wn-share-status" class="wn-status"></div>
				</div>
			</div>
			<div id="wn-settings-backdrop" class="wn-dialog-backdrop" hidden>
				<div class="wn-dialog" role="dialog" aria-modal="true" aria-label="Notiz-Ordner einstellen">
					<header class="wn-dialog-header">
						<h2>Notiz-Ordner</h2>
						<button id="wn-settings-close" class="button" type="button">×</button>
					</header>
					<p>Pfad relativ zum Nextcloud-Dateibereich, zum Beispiel Notes oder Curio/Notizen.</p>
					<form id="wn-settings-form" class="wn-settings-form">
						<input id="wn-folder-input" placeholder="Notes" required>
						<button class="button primary" type="submit">Speichern</button>
					</form>
					<div id="wn-settings-status" class="wn-status"></div>
				</div>
			</div>
		`;

		elements.newButton = document.getElementById('wn-new');
		elements.layout = document.querySelector('.wn-layout');
		elements.editor = document.querySelector('.wn-editor');
		elements.search = document.getElementById('wn-search');
		elements.saveState = document.getElementById('wn-save-state');
		elements.closeEditor = document.getElementById('wn-close-editor');
		elements.gridView = document.getElementById('wn-grid-view');
		elements.listView = document.getElementById('wn-list-view');
		elements.noteList = document.getElementById('wn-note-list');
		elements.empty = document.getElementById('wn-empty');
		elements.note = document.getElementById('wn-note');
		elements.permission = document.getElementById('wn-permission');
		elements.shareButton = document.getElementById('wn-share');
		elements.deleteButton = document.getElementById('wn-delete');
		elements.content = document.getElementById('wn-content');
		elements.formatButtons = Array.from(document.querySelectorAll('[data-wn-format]'));
		elements.status = document.getElementById('wn-status');
		elements.conflict = document.getElementById('wn-conflict');
		elements.dialogBackdrop = document.getElementById('wn-dialog-backdrop');
		elements.dialogClose = document.getElementById('wn-dialog-close');
		elements.shareList = document.getElementById('wn-share-list');
		elements.shareForm = document.getElementById('wn-share-form');
		elements.recipient = document.getElementById('wn-recipient');
		elements.recipientManual = document.getElementById('wn-recipient-manual');
		elements.recipientType = document.getElementById('wn-recipient-type');
		elements.sharePermission = document.getElementById('wn-share-permission');
		elements.shareStatus = document.getElementById('wn-share-status');
		elements.settingsButton = document.getElementById('wn-settings');
		elements.settingsBackdrop = document.getElementById('wn-settings-backdrop');
		elements.settingsClose = document.getElementById('wn-settings-close');
		elements.settingsForm = document.getElementById('wn-settings-form');
		elements.folderInput = document.getElementById('wn-folder-input');
		elements.settingsStatus = document.getElementById('wn-settings-status');

		elements.newButton.addEventListener('click', createNote);
		elements.search.addEventListener('input', () => {
			state.search = elements.search.value;
			renderNoteList();
		});
		elements.closeEditor.addEventListener('click', closeEditor);
		elements.gridView.addEventListener('click', () => setView('grid'));
		elements.listView.addEventListener('click', () => setView('list'));
		elements.content.addEventListener('input', onInput);
		elements.content.addEventListener('keydown', onEditorKeyDown);
		for (const button of elements.formatButtons) {
			button.addEventListener('mousedown', event => event.preventDefault());
			button.addEventListener('click', () => applyFormat(button.dataset.wnFormat));
		}
		elements.shareButton.addEventListener('click', openShareDialog);
		elements.deleteButton.addEventListener('click', deleteNote);
		elements.dialogClose.addEventListener('click', closeShareDialog);
		elements.dialogBackdrop.addEventListener('click', event => {
			if (event.target === elements.dialogBackdrop) {
				closeShareDialog();
			}
		});
		elements.shareForm.addEventListener('submit', createShare);
		elements.recipientType.addEventListener('change', updateRecipientInput);
		updateRecipientInput();
		elements.settingsButton.addEventListener('click', openSettingsDialog);
		elements.settingsClose.addEventListener('click', closeSettingsDialog);
		elements.settingsBackdrop.addEventListener('click', event => {
			if (event.target === elements.settingsBackdrop) {
				closeSettingsDialog();
			}
		});
		elements.settingsForm.addEventListener('submit', saveSettings);

		loadPreferences();
		loadNotes();
		window.setInterval(pollNote, 2000);
		window.setInterval(loadNotes, 5000);
	}

	function setView(view, persist = true) {
		state.view = view;
		elements.layout.classList.toggle('wn-grid-mode', view === 'grid');
		elements.editor.classList.remove('wn-editor-open');
		elements.noteList.className = 'wn-note-list ' + (view === 'grid' ? 'wn-grid' : 'wn-list');
		elements.gridView.classList.toggle('active', view === 'grid');
		elements.listView.classList.toggle('active', view === 'list');
		renderNoteList();
		if (persist) {
			api('', { method: 'POST', base: settingsApiBase, body: { view } }).catch(() => {});
		}
	}

	async function loadPreferences() {
		try {
			const data = await api('', { base: settingsApiBase });
			setView(data.view === 'list' ? 'list' : 'grid', false);
		} catch (error) {
			setView('grid', false);
		}
	}

	async function loadNotes() {
		try {
			state.notes = await api('');
			if (state.current) {
				const updated = state.notes.find(note => note.id === state.current.id);
				if (updated) {
					state.current.permission = updated.permission;
					renderEditorHeader();
				}
			}
			renderNoteList();
		} catch (error) {
			setStatus(error.message);
		}
	}

	function sharedText(note) {
		if (note.permission !== 'owner') {
			return note.owner ? 'geteilt von: ' + note.owner : '';
		}
		const shared = Array.isArray(note.shared_with) ? note.shared_with.filter(Boolean) : [];
		return shared.length ? 'geteilt mit: ' + shared.join(', ') : '';
	}

	function renderNoteList() {
		elements.noteList.replaceChildren();
		const query = state.search.trim().toLowerCase();
		const notes = state.notes.filter(note => {
			if (!query) {
				return true;
			}
			return `${note.title} ${note.content} ${note.owner}`.toLowerCase().includes(query);
		});

		if (notes.length === 0) {
			const empty = document.createElement('div');
			empty.className = 'wn-list-empty';
			empty.textContent = query ? 'Keine Notizen gefunden' : 'Keine Notizen';
			elements.noteList.appendChild(empty);
			return;
		}

		for (const note of notes) {
			const card = document.createElement('button');
			card.type = 'button';
			card.className = 'wn-note-card' + (state.current && state.current.id === note.id ? ' active' : '');
			const title = document.createElement('span');
			title.className = 'wn-card-title';
			title.textContent = utils.noteTitle(note);
			const preview = document.createElement('span');
			preview.className = 'wn-card-preview';
			preview.textContent = utils.notePreview(note.content);
			const meta = document.createElement('small');
			meta.textContent = sharedText(note);
			meta.hidden = !meta.textContent;
			card.append(title, preview, meta);
			card.addEventListener('click', () => selectNote(note.id));
			elements.noteList.appendChild(card);
		}
	}

	async function selectNote(id) {
		if (state.dirty && !(await saveNote())) {
			return;
		}
		try {
			const note = await api('/' + id);
			state.current = note;
			state.baseRevision = note.revision;
			state.dirty = false;
			state.conflict = null;
			elements.content.value = note.content;
			elements.conflict.hidden = true;
			setStatus('');
			setSaveState('');
			renderEditor();
			renderNoteList();
		} catch (error) {
			setStatus(error.message);
		}
	}

	async function createNote() {
		if (state.dirty && !(await saveNote())) {
			return;
		}
		try {
			const note = await api('', {
				method: 'POST',
				body: { title: 'Neue Notiz', content: '# Neue Notiz\n\n' },
			});
			state.notes.unshift(note);
			await selectNote(note.id);
			elements.content.focus();
		} catch (error) {
			setStatus(error.message);
		}
	}

	function onInput() {
		if (!state.current) {
			return;
		}
		state.current.content = elements.content.value;
		state.dirty = true;
		setStatus('Änderungen werden gespeichert …');
		setSaveState('…');
		window.clearTimeout(state.saveTimer);
		state.saveTimer = window.setTimeout(saveNote, 600);
	}

	function onEditorKeyDown(event) {
		if (event.key !== 'Enter' || event.shiftKey) {
			return;
		}
		const start = elements.content.selectionStart;
		const end = elements.content.selectionEnd;
		if (start !== end) {
			return;
		}
		const lineStart = start === 0 ? 0 : elements.content.value.lastIndexOf('\n', start - 1) + 1;
		const prefix = utils.checklistPrefix(elements.content.value.slice(lineStart, start));
		if (prefix === null) {
			return;
		}
		event.preventDefault();
		elements.content.setRangeText('\n' + prefix, start, end, 'end');
		onInput();
	}

	function applyFormat(format) {
		if (!state.current || !utils.canEdit(state.current.permission)) {
			return;
		}
		const start = elements.content.selectionStart;
		const end = elements.content.selectionEnd;
		const inline = {
			bold: ['**', '**'],
			italic: ['*', '*'],
			underline: ['<u>', '</u>'],
		};
		let result = null;
		if (inline[format]) {
			result = utils.wrapText(elements.content.value, start, end, inline[format][0], inline[format][1]);
		} else if (format === 'larger' || format === 'smaller') {
			const direction = format === 'larger' ? -1 : 1;
			result = utils.formatLines(elements.content.value, start, end, line => utils.headingLine(line, direction));
		} else if (format === 'checklist') {
			result = utils.formatLines(elements.content.value, start, end, utils.checklistLine);
		}
		if (!result) {
			return;
		}
		elements.content.value = result.value;
		elements.content.selectionStart = result.start;
		elements.content.selectionEnd = result.end;
		elements.content.focus();
		onInput();
	}

	async function saveNote() {
		window.clearTimeout(state.saveTimer);
		if (!state.current || !state.dirty || state.saving) {
			return !state.dirty;
		}
		if (!utils.canEdit(state.current.permission)) {
			setStatus('Diese Notiz ist nur zum Lesen freigegeben.');
			return false;
		}

		state.saving = true;
		const content = elements.content.value;
		try {
			const note = await api('/' + state.current.id, {
				method: 'PUT',
				body: { base_revision: state.baseRevision, content },
			});
			state.current = note;
			state.baseRevision = note.revision;
			if (elements.content.value === content) {
				state.dirty = false;
				setStatus('Gespeichert');
				setSaveState('✓', true);
			} else {
				state.dirty = true;
				setStatus('Weitere Änderungen …');
				setSaveState('…');
				window.clearTimeout(state.saveTimer);
				state.saveTimer = window.setTimeout(saveNote, 600);
			}
			renderNoteList();
			return true;
		} catch (error) {
			setSaveState('!');
			if (error.status === 409 && error.data && error.data.note) {
				showConflict(error.data.note);
			} else {
				setStatus(error.message);
			}
			return false;
		} finally {
			state.saving = false;
		}
	}

	async function pollNote() {
		if (!state.current || state.dirty || state.saving || state.conflict) {
			return;
		}
		try {
			const note = await api('/' + state.current.id);
			if (note.revision !== state.baseRevision) {
				state.current = note;
				state.baseRevision = note.revision;
				elements.content.value = note.content;
				setStatus('Aktualisiert');
				renderNoteList();
			}
		} catch (error) {
			return;
		}
	}

	function showConflict(serverNote) {
		state.conflict = serverNote;
		elements.conflict.replaceChildren();
		elements.conflict.hidden = false;
		const message = document.createElement('div');
		message.textContent = 'Die Notiz wurde zwischenzeitlich verändert. Bitte eine Version wählen.';
		const useServer = document.createElement('button');
		useServer.type = 'button';
		useServer.className = 'button';
		useServer.textContent = 'Neuere Version verwenden';
		useServer.addEventListener('click', () => {
			state.current = serverNote;
			state.baseRevision = serverNote.revision;
			state.dirty = false;
			state.conflict = null;
			elements.content.value = serverNote.content;
			elements.conflict.hidden = true;
			setStatus('Neuere Version übernommen');
		});
		const overwrite = document.createElement('button');
		overwrite.type = 'button';
		overwrite.className = 'button danger';
		overwrite.textContent = 'Meine Version überschreiben';
		overwrite.addEventListener('click', async () => {
			state.current = serverNote;
			state.baseRevision = serverNote.revision;
			state.conflict = null;
			elements.conflict.hidden = true;
			state.dirty = true;
			await saveNote();
		});
		elements.conflict.append(message, useServer, overwrite);
		setStatus('Konflikt bei der Bearbeitung.');
	}

	function setSaveState(text, saved = false) {
		elements.saveState.textContent = text;
		elements.saveState.classList.toggle('saved', saved);
	}

	async function closeEditor() {
		if (state.dirty && !(await saveNote())) {
			return;
		}
		state.current = null;
		state.dirty = false;
		state.conflict = null;
		elements.content.value = '';
		elements.conflict.hidden = true;
		setStatus('');
		setSaveState('');
		renderEditor();
		renderNoteList();
	}

	function renderEditor() {
		const openInGrid = state.view === 'grid' && state.current;
		elements.editor.classList.toggle('wn-editor-open', openInGrid);
		if (!state.current) {
			elements.empty.hidden = false;
			elements.note.hidden = true;
			return;
		}
		elements.empty.hidden = true;
		elements.note.hidden = false;
		renderEditorHeader();
	}

	function renderEditorHeader() {
		if (!state.current) {
			return;
		}
		const shared = sharedText(state.current);
		elements.permission.textContent = shared;
		elements.permission.hidden = !shared;
		elements.shareButton.hidden = state.current.permission !== 'owner';
		elements.deleteButton.hidden = state.current.permission !== 'owner';
		const editable = utils.canEdit(state.current.permission);
		elements.content.readOnly = !editable;
		for (const button of elements.formatButtons) {
			button.disabled = !editable;
		}
	}

	async function deleteNote() {
		if (!state.current || state.current.permission !== 'owner') {
			return;
		}
		if (!window.confirm('Diese Notiz und alle Freigaben löschen?')) {
			return;
		}
		try {
			await api('/' + state.current.id, { method: 'DELETE' });
			state.current = null;
			state.dirty = false;
			state.conflict = null;
			elements.content.value = '';
			renderEditor();
			await loadNotes();
		} catch (error) {
			setStatus(error.message);
		}
	}

	function updateRecipientInput() {
		const group = elements.recipientType.value === 'group';
		elements.recipient.hidden = group;
		elements.recipientManual.hidden = !group;
		elements.recipient.required = !group;
		elements.recipientManual.required = group;
	}

	async function openShareDialog() {
		if (!state.current || state.current.permission !== 'owner') {
			return;
		}
		updateRecipientInput();
		elements.dialogBackdrop.hidden = false;
		await Promise.all([loadShares(), loadUsers()]);
	}

	function closeShareDialog() {
		elements.dialogBackdrop.hidden = true;
	}

	async function openSettingsDialog() {
		elements.settingsBackdrop.hidden = false;
		elements.settingsStatus.textContent = '';
		try {
			const data = await api('', { base: settingsApiBase });
			elements.folderInput.value = data.folder;
		} catch (error) {
			elements.settingsStatus.textContent = error.message;
		}
	}

	function closeSettingsDialog() {
		elements.settingsBackdrop.hidden = true;
	}

	async function saveSettings(event) {
		event.preventDefault();
		try {
			const data = await api('', {
				method: 'POST',
				base: settingsApiBase,
				body: { folder: elements.folderInput.value },
			});
			elements.folderInput.value = data.folder;
			closeSettingsDialog();
			await loadNotes();
		} catch (error) {
			elements.settingsStatus.textContent = error.message;
		}
	}

	async function loadUsers() {
		try {
			const users = await api('', { base: usersApiBase });
			elements.recipient.replaceChildren();
			const placeholder = document.createElement('option');
			placeholder.value = '';
			placeholder.textContent = users.length ? 'Benutzer auswählen' : 'Keine Benutzer gefunden';
			elements.recipient.appendChild(placeholder);
			for (const user of users) {
				const option = document.createElement('option');
				option.value = user.uid;
				option.textContent = `${user.name} (${user.uid})`;
				elements.recipient.appendChild(option);
			}
		} catch (error) {
			elements.shareStatus.textContent = error.message;
		}
	}

	async function loadShares() {
		try {
			const shares = await api('/' + state.current.id + '/shares');
			renderShares(shares);
		} catch (error) {
			elements.shareStatus.textContent = error.message;
		}
	}

	function renderShares(shares) {
		elements.shareList.replaceChildren();
		for (const share of shares) {
			const row = document.createElement('div');
			row.className = 'wn-share-row';
			const label = document.createElement('span');
			label.textContent = share.recipient + ' · ' + (share.type === 'user' ? 'Benutzer' : 'Gruppe') + ' · ' + (share.permission === 'edit' ? 'Bearbeiten' : 'Lesen');
			const remove = document.createElement('button');
			remove.type = 'button';
			remove.className = 'button danger';
			remove.textContent = 'Entfernen';
			remove.addEventListener('click', () => removeShare(share.id));
			row.append(label, remove);
			elements.shareList.appendChild(row);
		}
	}

	async function createShare(event) {
		event.preventDefault();
		try {
			await api('/' + state.current.id + '/shares', {
				method: 'POST',
				body: {
					recipient: elements.recipientType.value === 'group' ? elements.recipientManual.value : elements.recipient.value,
					type: elements.recipientType.value,
					permission: elements.sharePermission.value,
				},
			});
			elements.recipient.value = '';
			elements.shareStatus.textContent = 'Freigabe gespeichert.';
			await loadShares();
			await loadNotes();
		} catch (error) {
			elements.shareStatus.textContent = error.message;
		}
	}

	async function removeShare(shareId) {
		try {
			await api('/' + state.current.id + '/shares/' + shareId, { method: 'DELETE' });
			await loadShares();
			await loadNotes();
		} catch (error) {
			elements.shareStatus.textContent = error.message;
		}
	}

	function setStatus(text) {
		elements.status.textContent = text;
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', init);
	} else {
		init();
	}
})();
