(function () {
	'use strict';

	const utils = window.NotesWebUtils;
	const editor = window.NotesEditor;
	const apiBase = (window.OC && typeof window.OC.generateUrl === 'function'
		? window.OC.generateUrl('/apps/fillnotes/api/notes')
		: '/apps/fillnotes/api/notes').replace(/\/+$/, '');
	const settingsApiBase = (window.OC && typeof window.OC.generateUrl === 'function'
		? window.OC.generateUrl('/apps/fillnotes/api/settings')
		: '/apps/fillnotes/api/settings').replace(/\/+$/, '');
	const usersApiBase = (window.OC && typeof window.OC.generateUrl === 'function'
		? window.OC.generateUrl('/apps/fillnotes/api/users')
		: '/apps/fillnotes/api/users').replace(/\/+$/, '');
	const mobileEditor = Boolean(
		(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
		|| /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
	);
	const state = {
		notes: [],
		notesSignature: null,
		notesLoading: false,
		noteLoading: false,
		current: null,
		baseRevision: '',
		dirty: false,
		saving: false,
		conflict: null,
		view: 'grid',
		search: '',
		saveTimer: null,
		contextNoteId: null,
		contextTimer: null,
		contextStart: null,
		suppressContextClick: false,
		lastEnterAt: 0,
		mobileBlocks: [],
		mobileBlockSequence: 0,
		mobileActiveBlockId: null,
		lastMobileBackspaceAt: 0,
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
		const method = options.method || 'GET';
		const requestUrl = (options.base || apiBase) + path;
		const response = await fetch(requestUrl, {
			method,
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
			const fallback = response.status === 404 ? 'Ressource nicht gefunden.' : `HTTP ${response.status}`;
			const detail = (data && data.error) || fallback;
			const requestError = new Error(`${detail} (${method} ${path})`);
			requestError.status = response.status;
			requestError.data = data;
			requestError.url = requestUrl;
			throw requestError;
		}
		return data;
	}

	function formatIcon(name) {
		const icons = {
			larger: '<text x="2" y="17" font-size="14" font-weight="700" fill="currentColor">A</text><path d="M17 14V4m-4 4 4-4 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
			smaller: '<text x="2" y="17" font-size="14" font-weight="700" fill="currentColor">A</text><path d="M17 4v10m-4-4 4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
			bold: '<text x="5" y="18" font-size="18" font-weight="700" fill="currentColor">B</text>',
			italic: '<text x="7" y="18" font-size="18" font-style="italic" fill="currentColor">I</text>',
			underline: '<text x="6" y="17" font-size="17" fill="currentColor">U</text><path d="M5 21h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
			checklist: '<path d="M3 5l2 2 4-4M3 12l2 2 4-4M3 19l2 2 4-4M13 6h8M13 13h8M13 20h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
			reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
			delete: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
			share: '<circle cx="18" cy="5" r="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="6" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="19" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
			overview: '<rect x="3" y="3" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><rect x="14" y="3" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3" y="14" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="2"/><rect x="14" y="14" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="2"/>',
			folder: '<path d="M3 6h7l2 2h9v11H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
			plus: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
			list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
			format: '<path d="M4 6h16M4 12h16M4 18h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="18" cy="18" r="2" fill="none" stroke="currentColor" stroke-width="2"/>',
			more: '<circle cx="12" cy="5" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="19" r="2" fill="currentColor"/>',
			close: '<path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
		};
		return '<svg class="wn-format-icon" viewBox="0 0 24 24" font-family="Arial, sans-serif" aria-hidden="true">' + (icons[name] || '') + '</svg>';
	}

	function closeMobileDrawers() {
		if (!mobileEditor) {
			return;
		}
		elements.formatDrawer.hidden = true;
		elements.formatMenuToggle.setAttribute('aria-expanded', 'false');
	}

	function preventMobileFocusLoss(event) {
		if (mobileEditor) {
			event.preventDefault();
		}
	}

	function toggleMobileDrawer(drawer, toggle) {
		if (!mobileEditor) {
			return;
		}
		const open = drawer.hidden;
		closeMobileDrawers();
		if (open) {
			drawer.hidden = false;
			toggle.setAttribute('aria-expanded', 'true');
		}
	}

	function initMobileViewport() {
		if (!mobileEditor) {
			return;
		}
		let baseline = window.innerHeight;
		const root = document.documentElement;
		const update = () => {
			const viewport = window.visualViewport;
			const height = viewport ? viewport.height : window.innerHeight;
			const offsetTop = viewport ? viewport.offsetTop : 0;
			if (height >= baseline * 0.9) {
				baseline = height;
			}
			const keyboardOpen = baseline - height > 150;
			const keyboardHeight = keyboardOpen
				? Math.max(0, window.innerHeight - offsetTop - height)
				: 0;
			document.body.classList.toggle('wn-keyboard-open', keyboardOpen);
			root.style.setProperty('--wn-editor-height', Math.max(200, height - 48) + 'px');
			if (keyboardOpen) {
				root.style.setProperty('--wn-keyboard-height', keyboardHeight + 'px');
			} else {
				root.style.removeProperty('--wn-keyboard-height');
			}
		};
		if (window.visualViewport) {
			window.visualViewport.addEventListener('resize', update);
			window.visualViewport.addEventListener('scroll', update);
		} else {
			window.addEventListener('resize', update);
		}
		update();
	}

	function init() {
		const root = document.getElementById('wn-app');
		if (mobileEditor) {
			document.body.classList.add('wn-mobile-editor');
		}
		root.innerHTML = `
			<div class="wn-layout">
				<aside class="wn-sidebar">
					<div class="wn-sidebar-header">
						<h1>FillNotes</h1>
						<div class="wn-sidebar-header-tools">
							<div class="wn-view-toggle">
								<button id="wn-grid-view" class="button icon-button" type="button" aria-label="Kacheln" title="Kacheln">${formatIcon('overview')}</button>
								<button id="wn-list-view" class="button icon-button" type="button" aria-label="Liste" title="Liste">${formatIcon('list')}</button>
							</div>
							<div class="wn-actions">
								<button id="wn-settings" class="button icon-button subtle" type="button" aria-label="Ordner einstellen" title="Ordner einstellen">${formatIcon('folder')}</button>
								<button id="wn-new" class="button primary icon-button new-note-button" type="button" aria-label="Notiz erstellen" title="Notiz erstellen">${formatIcon('plus')}</button>
							</div>
						</div>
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
								<button id="wn-delete" class="button danger icon-button" type="button" aria-label="Löschen" title="Löschen">${formatIcon('delete')}</button>
								<button id="wn-share" class="button icon-button" type="button" aria-label="Teilen" title="Teilen">${formatIcon('share')}</button>
								<button id="wn-close-editor" class="button icon-button wn-close-editor" type="button" aria-label="zur Übersicht" title="zur Übersicht">${formatIcon('overview')}</button>
							</div>
						</header>
						<div class="wn-mobile-menu-bar">
							<button id="wn-format-menu-toggle" class="button icon-button" type="button" aria-label="Formatierung öffnen" title="Formatierung" aria-expanded="false">${formatIcon('format')}</button>
							<div id="wn-format-drawer" class="wn-mobile-drawer wn-mobile-inline-drawer wn-format-dropdown" hidden></div>
							<div id="wn-mobile-actions" class="wn-mobile-actions"></div>
						</div>
						<div class="wn-editor-toolbar" role="toolbar" aria-label="Text formatieren">
							<button class="button icon-button" type="button" data-wn-format="larger" aria-label="Größer" title="Größer">${formatIcon('larger')}</button>
							<button class="button icon-button" type="button" data-wn-format="smaller" aria-label="Kleiner" title="Kleiner">${formatIcon('smaller')}</button>
							<button class="button icon-button" type="button" data-wn-format="bold" aria-label="Fett" title="Fett">${formatIcon('bold')}</button>
							<button class="button icon-button" type="button" data-wn-format="italic" aria-label="Kursiv" title="Kursiv">${formatIcon('italic')}</button>
							<button class="button icon-button" type="button" data-wn-format="underline" aria-label="Unterstrichen" title="Unterstrichen">${formatIcon('underline')}</button>
							<button class="button icon-button" type="button" data-wn-format="checklist" aria-label="Checkliste" title="Checkliste">${formatIcon('checklist')}</button>
							<button class="button icon-button" type="button" data-wn-format="reset" aria-label="Formatierung zurücksetzen" title="Formatierung zurücksetzen">${formatIcon('reset')}</button>
							<button class="button icon-button wn-format-close" type="button" aria-label="Formatierung schließen" title="Formatierung schließen">${formatIcon('close')}</button>
						</div>
						${mobileEditor
							? '<div id="wn-content" class="wn-mobile-blocks" aria-label="Notiz"></div>'
							: '<div id="wn-content" class="wn-content-editor" contenteditable="true" role="textbox" aria-multiline="true" data-placeholder="Notiz…"></div>'}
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
						<select id="wn-share-permission">
							<option value="edit">Bearbeiten</option>
							<option value="read">Lesen</option>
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
			<div id="wn-context-menu" class="wn-context-menu" role="menu" hidden>
				<button id="wn-context-share" class="button" type="button" role="menuitem">Teilen</button>
				<button id="wn-context-delete" class="button danger" type="button" role="menuitem">Löschen</button>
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
		elements.formatDrawer = document.getElementById('wn-format-drawer');
		elements.mobileActions = document.getElementById('wn-mobile-actions');
		elements.formatMenuToggle = document.getElementById('wn-format-menu-toggle');
		elements.formatClose = document.querySelector('.wn-format-close');
		const editorToolbar = document.querySelector('.wn-editor-toolbar');
		const editorHeader = document.querySelector('.wn-editor-header');
		const editorHeaderActions = editorHeader.querySelector('.wn-actions');
		if (mobileEditor) {
			elements.formatDrawer.appendChild(editorToolbar);
			elements.mobileActions.appendChild(editorHeaderActions);
		} else {
			editorHeader.insertBefore(editorToolbar, editorHeader.firstChild);
		}
		if (mobileEditor) {
			const checklistButton = elements.formatButtons.find(button => button.dataset.wnFormat === 'checklist');
			if (checklistButton) {
				checklistButton.title = 'Checkliste einfügen oder Haken umschalten';
				checklistButton.setAttribute('aria-label', 'Checkliste oder Haken umschalten');
			}
		}
		elements.status = document.getElementById('wn-status');
		elements.conflict = document.getElementById('wn-conflict');
		elements.dialogBackdrop = document.getElementById('wn-dialog-backdrop');
		elements.dialogClose = document.getElementById('wn-dialog-close');
		elements.shareList = document.getElementById('wn-share-list');
		elements.shareForm = document.getElementById('wn-share-form');
		elements.recipient = document.getElementById('wn-recipient');
		elements.sharePermission = document.getElementById('wn-share-permission');
		elements.shareStatus = document.getElementById('wn-share-status');
		elements.settingsButton = document.getElementById('wn-settings');
		elements.settingsBackdrop = document.getElementById('wn-settings-backdrop');
		elements.settingsClose = document.getElementById('wn-settings-close');
		elements.settingsForm = document.getElementById('wn-settings-form');
		elements.folderInput = document.getElementById('wn-folder-input');
		elements.settingsStatus = document.getElementById('wn-settings-status');
		elements.contextMenu = document.getElementById('wn-context-menu');
		elements.contextShare = document.getElementById('wn-context-share');
		elements.contextDelete = document.getElementById('wn-context-delete');
		elements.contextMenu.addEventListener('selectstart', event => event.preventDefault());
		elements.formatMenuToggle.addEventListener('pointerdown', preventMobileFocusLoss);
		elements.formatMenuToggle.addEventListener('click', () => toggleMobileDrawer(elements.formatDrawer, elements.formatMenuToggle));
		elements.formatClose.addEventListener('pointerdown', preventMobileFocusLoss);
		elements.formatClose.addEventListener('click', closeMobileDrawers);
		elements.mobileActions.addEventListener('click', event => {
			if (event.target.closest('button')) {
				closeMobileDrawers();
			}
		});

		elements.contextShare.addEventListener('click', () => {
			const id = state.contextNoteId;
			closeContextMenu();
			shareNoteById(id);
		});
		elements.contextDelete.addEventListener('click', () => {
			const id = state.contextNoteId;
			closeContextMenu();
			deleteNoteById(id);
		});
		document.addEventListener('click', event => {
			if (!elements.contextMenu.hidden && !elements.contextMenu.contains(event.target)) {
				closeContextMenu();
			}
			if (mobileEditor && !event.target.closest?.('.wn-mobile-menu-bar')) {
				closeMobileDrawers();
			}
		});
		document.addEventListener('keydown', event => {
			if (event.key === 'Escape') {
				closeContextMenu();
				closeMobileDrawers();
			}
		});
		document.addEventListener('scroll', closeContextMenu, true);
		window.addEventListener('resize', closeContextMenu);

		elements.newButton.addEventListener('click', createNote);
		elements.search.addEventListener('input', () => {
			state.search = elements.search.value;
			renderNoteList();
		});
		elements.closeEditor.addEventListener('click', closeEditor);
		elements.gridView.addEventListener('click', () => setView('grid'));
		elements.listView.addEventListener('click', () => setView('list'));
		if (mobileEditor) {
			elements.content.addEventListener('input', onMobileBlockInput);
			elements.content.addEventListener('change', onMobileBlockChange);
			elements.content.addEventListener('focusin', onMobileBlockFocus);
			elements.content.addEventListener('keydown', onMobileBlockKeyDown);
			elements.content.addEventListener('beforeinput', onMobileBlockBeforeInput);
		} else {
			elements.content.addEventListener('input', onInput);
			document.addEventListener('keydown', onEditorKeyDown, true);
			document.addEventListener('keyup', onEditorKeyUp, true);
			document.addEventListener('beforeinput', onEditorBeforeInput, true);
			elements.content.addEventListener('click', onEditorClick);
			elements.content.addEventListener('change', onEditorChange);
			elements.content.addEventListener('paste', onEditorPaste);
		}
		for (const button of elements.formatButtons) {
			button.addEventListener('pointerdown', preventMobileFocusLoss);
			button.addEventListener('mousedown', event => event.preventDefault());
			button.addEventListener('click', () => {
				applyFormat(button.dataset.wnFormat);
			});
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
		elements.settingsButton.addEventListener('click', openSettingsDialog);
		elements.settingsClose.addEventListener('click', closeSettingsDialog);
		elements.settingsBackdrop.addEventListener('click', event => {
			if (event.target === elements.settingsBackdrop) {
				closeSettingsDialog();
			}
		});
		elements.settingsForm.addEventListener('submit', saveSettings);

		initMobileViewport();
		loadPreferences();
		loadNotes();
		window.setInterval(pollNote, 5000);
		window.setInterval(loadNotes, 15000);
		document.addEventListener('visibilitychange', () => {
			if (!document.hidden) {
				loadNotes();
				pollNote();
			}
		});
	}

	function setView(view, persist = true) {
		state.view = view;
		elements.layout.classList.toggle('wn-grid-mode', view === 'grid');
		elements.editor.classList.remove('wn-editor-open');
		elements.noteList.className = 'wn-note-list ' + (view === 'grid' ? 'wn-grid' : 'wn-list');
		elements.gridView.classList.toggle('active', view === 'grid');
		elements.listView.classList.toggle('active', view === 'list');
		elements.gridView.setAttribute('aria-pressed', String(view === 'grid'));
		elements.listView.setAttribute('aria-pressed', String(view === 'list'));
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

	function notesSignature(notes) {
		return JSON.stringify(notes.map(note => [
			note.id,
			note.revision,
			note.title,
			note.permission,
			note.updated_at,
			Array.isArray(note.shared_with) ? note.shared_with : [],
		]));
	}

	function updateNoteListEntry(note) {
		const index = state.notes.findIndex(item => item.id === note.id);
		if (index >= 0) {
			state.notes[index] = note;
		} else {
			state.notes.unshift(note);
		}
		state.notesSignature = notesSignature(state.notes);
	}

	async function loadNotes() {
		if (state.notesLoading || document.hidden || state.dirty || state.saving) {
			return;
		}
		state.notesLoading = true;
		try {
			const notes = await api('');
			const signature = notesSignature(notes);
			const changed = signature !== state.notesSignature;
			state.notes = notes;
			state.notesSignature = signature;
			if (state.current) {
				const updated = state.notes.find(note => note.id === state.current.id);
				if (updated && updated.permission !== state.current.permission) {
					state.current.permission = updated.permission;
					renderEditorHeader();
				}
			}
			if (changed && (!mobileEditor || !state.current)) {
				renderNoteList();
			}
		} catch (error) {
			setStatus(error.message);
		} finally {
			state.notesLoading = false;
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
			card.addEventListener('selectstart', event => event.preventDefault());
			card.addEventListener('contextmenu', event => {
				event.preventDefault();
				openContextMenu(note.id, event.clientX, event.clientY);
			});
			card.addEventListener('pointerdown', event => startContextTimer(event, note.id));
			card.addEventListener('pointermove', cancelContextTimerIfMoved);
			card.addEventListener('pointerup', cancelContextTimer);
			card.addEventListener('pointercancel', cancelContextTimer);
			card.addEventListener('click', event => {
				if (state.suppressContextClick) {
					state.suppressContextClick = false;
					event.preventDefault();
					event.stopPropagation();
					return;
				}
				selectNote(note.id);
			});
			elements.noteList.appendChild(card);
		}
	}

	function cancelContextTimer() {
		if (state.contextTimer) {
			window.clearTimeout(state.contextTimer);
			state.contextTimer = null;
		}
		state.contextStart = null;
	}

	function cancelContextTimerIfMoved(event) {
		if (!state.contextStart) {
			return;
		}
		const distance = Math.hypot(event.clientX - state.contextStart.x, event.clientY - state.contextStart.y);
		if (distance > 10) {
			cancelContextTimer();
		}
	}

	function startContextTimer(event, noteId) {
		if (event.pointerType === 'mouse') {
			return;
		}
		const note = state.notes.find(item => item.id === noteId);
		if (!note || note.permission !== 'owner') {
			return;
		}
		cancelContextTimer();
		state.contextStart = { x: event.clientX, y: event.clientY };
		state.contextTimer = window.setTimeout(() => {
			state.contextTimer = null;
			state.contextStart = null;
			state.suppressContextClick = true;
			openContextMenu(noteId, event.clientX, event.clientY);
		}, 500);
	}

	function openContextMenu(noteId, x, y) {
		const note = state.notes.find(item => item.id === noteId);
		if (!note || note.permission !== 'owner') {
			return;
		}
		state.contextNoteId = noteId;
		elements.contextMenu.hidden = false;
		const rect = elements.contextMenu.getBoundingClientRect();
		const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
		const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
		elements.contextMenu.style.left = left + 'px';
		elements.contextMenu.style.top = top + 'px';
	}

	function closeContextMenu() {
		elements.contextMenu.hidden = true;
		state.contextNoteId = null;
		cancelContextTimer();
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
			setEditorContent(note.content);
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
				body: { title: 'Neue Notiz', content: '' },
			});
			state.notes.unshift(note);
			await selectNote(note.id);
			if (mobileEditor) {
				const firstBlock = state.mobileBlocks[0];
				if (firstBlock) {
					focusMobileBlock(firstBlock.id, 'start');
				}
			} else {
				elements.content.focus();
			}
		} catch (error) {
			setStatus(error.message);
		}
	}

	function nextMobileBlockId() {
		state.mobileBlockSequence += 1;
		return String(state.mobileBlockSequence);
	}

	function autoSizeMobileInput(field) {
		field.style.setProperty('height', 'auto', 'important');
		field.style.setProperty('height', Math.max(field.scrollHeight, 24) + 'px', 'important');
	}

	function autoSizeMobileInputs(fields) {
		for (const field of fields) {
			field.style.setProperty('height', 'auto', 'important');
		}
		const heights = fields.map(field => Math.max(field.scrollHeight, 24));
		fields.forEach((field, index) => {
			field.style.setProperty('height', heights[index] + 'px', 'important');
		});
	}

	function focusMobileBlock(id, position = 'end') {
		const field = elements.content.querySelector('.wn-mobile-input[data-block-id="' + id + '"]');
		if (!field) {
			return;
		}
		field.focus();
		const offset = typeof position === 'number'
			? position
			: position === 'start' ? 0 : field.value.length;
		field.setSelectionRange(offset, offset);
		autoSizeMobileInput(field);
	}

	function renderMobileBlocks(focusId = null, focusPosition = 'end') {
		const editable = state.current && utils.canEdit(state.current.permission);
		const fields = [];
		elements.content.replaceChildren();
		state.mobileBlocks.forEach((block, index) => {
			if (block.type === 'task') {
				const row = document.createElement('div');
				row.className = 'wn-mobile-task-row' + (block.checked ? ' wn-checked' : '');
				const checkbox = document.createElement('input');
				checkbox.type = 'checkbox';
				checkbox.className = 'wn-checkbox';
				checkbox.checked = block.checked;
				checkbox.dataset.blockId = block.id;
				checkbox.disabled = !editable;
				const field = document.createElement('textarea');
				field.className = 'wn-mobile-input wn-mobile-task-input';
				field.dataset.blockId = block.id;
				field.rows = 1;
				field.value = block.text;
				field.placeholder = index === 0 ? 'Notiz…' : '';
				field.disabled = !editable;
				row.append(checkbox, field);
				elements.content.appendChild(row);
				fields.push(field);
			} else {
				const field = document.createElement('textarea');
				field.className = 'wn-mobile-input wn-mobile-text-input';
				field.dataset.blockId = block.id;
				field.rows = 1;
				field.value = block.text;
				field.placeholder = index === 0 ? 'Notiz…' : '';
				field.disabled = !editable;
				elements.content.appendChild(field);
				fields.push(field);
			}
		});
		autoSizeMobileInputs(fields);
		if (focusId) {
			focusMobileBlock(focusId, focusPosition);
		}
	}

	function onMobileBlockFocus(event) {
		if (event.target.dataset.blockId) {
			state.mobileActiveBlockId = event.target.dataset.blockId;
		}
	}

	function mergeMobileBlock(index) {
		const current = state.mobileBlocks[index];
		const previous = state.mobileBlocks[index - 1];
		if (!current.text) {
			state.mobileBlocks.splice(index, 1);
			renderMobileBlocks(previous.id, 'end');
			onInput();
			return;
		}
		if (current.type !== previous.type) {
			focusMobileBlock(previous.id, 'end');
			return;
		}
		const offset = previous.text.length;
		previous.text += current.text;
		state.mobileBlocks.splice(index, 1);
		renderMobileBlocks(previous.id, offset);
		onInput();
	}

	function handleMobileBackspace(event) {
		const field = event.target.closest('.wn-mobile-input');
		if (!field || field.selectionStart !== 0 || field.selectionEnd !== 0) {
			return;
		}
		const index = state.mobileBlocks.findIndex(block => block.id === field.dataset.blockId);
		if (index <= 0) {
			return;
		}
		event.preventDefault();
		const now = Date.now();
		if (now - state.lastMobileBackspaceAt < 300) {
			return;
		}
		state.lastMobileBackspaceAt = now;
		mergeMobileBlock(index);
	}

	function onMobileBlockKeyDown(event) {
		if (event.key === 'Backspace' || event.keyCode === 8) {
			handleMobileBackspace(event);
		}
	}

	function onMobileBlockBeforeInput(event) {
		if (event.inputType === 'deleteContentBackward') {
			handleMobileBackspace(event);
		}
	}

	function onMobileBlockChange(event) {
		const checkbox = event.target.closest('input.wn-checkbox');
		if (!checkbox) {
			return;
		}
		const block = state.mobileBlocks.find(item => item.id === checkbox.dataset.blockId);
		if (!block) {
			return;
		}
		if (!state.current || !utils.canEdit(state.current.permission)) {
			checkbox.checked = !checkbox.checked;
			return;
		}
		block.checked = checkbox.checked;
		const row = checkbox.closest('.wn-mobile-task-row');
		if (row) {
			row.classList.toggle('wn-checked', block.checked);
		}
		onInput();
	}

	function onMobileBlockInput(event) {
		const field = event.target.closest('.wn-mobile-input');
		if (!field) {
			return;
		}
		const index = state.mobileBlocks.findIndex(item => item.id === field.dataset.blockId);
		if (index < 0) {
			return;
		}
		const block = state.mobileBlocks[index];
		const value = field.value;
		if (!value.includes('\n')) {
			block.text = value;
			autoSizeMobileInput(field);
			onInput();
			return;
		}
		const parts = value.split('\n');
		if (block.type === 'task' && !parts[0] && parts.length === 2 && !parts[1]) {
			state.mobileBlocks[index] = { type: 'text', text: '', id: block.id };
			renderMobileBlocks(block.id, 'start');
			onInput();
			return;
		}
		block.text = parts[0];
		const newBlocks = parts.slice(1).map(text => ({
			type: block.type,
			text,
			indent: block.indent,
			checked: false,
			id: nextMobileBlockId(),
		}));
		state.mobileBlocks.splice(index + 1, 0, ...newBlocks);
		const focusBlock = newBlocks[newBlocks.length - 1] || block;
		renderMobileBlocks(focusBlock.id, 'end');
		onInput();
	}

	function setEditorContent(markdown) {
		if (mobileEditor) {
			state.mobileBlocks = editor.parseMobileBlocks(markdown).map(block => ({
				...block,
				id: nextMobileBlockId(),
			}));
			renderMobileBlocks();
			return;
		}
		elements.content.innerHTML = editor.markdownToHtml(markdown);
		normalizeChecklistDom();
	}

	function getEditorContent() {
		if (mobileEditor) {
			return editor.serializeMobileBlocks(state.mobileBlocks);
		}
		return editor.domToMarkdown
			? editor.domToMarkdown(elements.content)
			: editor.htmlToMarkdown(elements.content.innerHTML);
	}

	function clearEditorContent() {
		if (mobileEditor) {
			state.mobileBlocks = [{ type: 'text', text: '', id: nextMobileBlockId() }];
			renderMobileBlocks();
		} else {
			elements.content.innerHTML = '';
		}
	}

	function onInput() {
		if (!state.current) {
			return;
		}
		state.current.content = getEditorContent();
		state.dirty = true;
		setStatus('Änderungen werden gespeichert …');
		setSaveState('…');
		window.clearTimeout(state.saveTimer);
		state.saveTimer = window.setTimeout(saveNote, 600);
	}

	function closestElement(node, tagName) {
		let element = node && (node.nodeType === 1 ? node : node.parentElement);
		while (element && element !== elements.content) {
			if (element.tagName === tagName) {
				return element;
			}
			element = element.parentElement;
		}
		return null;
	}

	function closestBlock(node) {
		let element = node && (node.nodeType === 1 ? node : node.parentElement);
		while (element && element !== elements.content) {
			if (/^(H[1-6]|P|DIV)$/.test(element.tagName)) {
				return element;
			}
			element = element.parentElement;
		}
		return null;
	}

	function placeCaret(element) {
		const range = document.createRange();
		range.selectNodeContents(element);
		range.collapse(false);
		const selection = window.getSelection();
		selection.removeAllRanges();
		selection.addRange(range);
		elements.content.focus();
	}

	function createCheckbox() {
		const checkbox = document.createElement('input');
		checkbox.type = 'checkbox';
		checkbox.className = 'wn-checkbox';
		checkbox.setAttribute('contenteditable', 'false');
		return checkbox;
	}

	function directCheckbox(item) {
		return Array.from(item.children).find(child => child.matches('input.wn-checkbox')) || null;
	}

	function addTask(item) {
		item.classList.add('wn-task');
		if (!directCheckbox(item)) {
			const checkbox = createCheckbox();
			item.insertBefore(checkbox, item.firstChild);
			item.insertBefore(document.createTextNode(' '), checkbox.nextSibling);
		}
	}

	function removeTask(item) {
		item.classList.remove('wn-task');
		const checkbox = directCheckbox(item);
		if (checkbox) {
			checkbox.remove();
		}
	}

	function toggleChecklist() {
		const selection = window.getSelection();
		if (!selection.rangeCount) {
			return;
		}
		const item = closestElement(selection.anchorNode, 'LI');
		if (item && item.parentElement && item.parentElement.tagName === 'UL') {
			if (item.classList.contains('wn-task')) {
				removeTask(item);
			} else {
				addTask(item);
			}
			placeCaret(item);
			return;
		}
		document.execCommand('insertUnorderedList');
		const updated = window.getSelection();
		const range = updated.rangeCount ? updated.getRangeAt(0) : null;
		const newItem = updated.rangeCount
			? closestElement(updated.anchorNode, 'LI') || closestElement(range.commonAncestorContainer, 'LI')
			: null;
		if (newItem) {
			addTask(newItem);
			placeCaret(newItem);
		}
	}

	function setBlockHeading(block, level) {
		const tagName = level === 0 ? 'p' : 'h' + level;
		if (block.tagName.toLowerCase() === tagName) {
			return;
		}
		const replacement = document.createElement(tagName);
		while (block.firstChild) {
			replacement.appendChild(block.firstChild);
		}
		block.parentNode.replaceChild(replacement, block);
		placeCaret(replacement);
	}

	function normalizeChecklistDom() {
		for (const div of Array.from(elements.content.children)) {
			const onlyList = div.tagName === 'DIV' && div.children.length === 1 && div.firstElementChild.tagName === 'UL';
			const hasText = Array.from(div.childNodes).some(node => node.nodeType === 3 && node.textContent.trim());
			if (onlyList && !hasText) {
				while (div.firstChild) {
					elements.content.insertBefore(div.firstChild, div);
				}
				div.remove();
			}
		}
		for (const list of elements.content.querySelectorAll('ul')) {
			for (const child of Array.from(list.childNodes)) {
				if (child.tagName === 'LI') {
					continue;
				}
				if ((child.nodeType === 3 && !child.textContent.trim())
					|| (child.nodeType === 1 && !child.textContent.trim() && !child.querySelector('input, img'))) {
					child.remove();
				}
			}
		}
		for (const item of Array.from(elements.content.querySelectorAll('li:not(.wn-task)'))) {
			if (!item.textContent.trim() && !item.querySelector('input, img')) {
				item.remove();
			}
		}
		for (const list of Array.from(elements.content.querySelectorAll('ul, ol'))) {
			if (!list.children.length) {
				list.remove();
			}
		}
		for (const item of elements.content.querySelectorAll('li.wn-task')) {
			for (const child of Array.from(item.children)) {
				if (child.tagName === 'DIV' || child.tagName === 'P') {
					while (child.firstChild) {
						item.insertBefore(child.firstChild, child);
					}
					child.remove();
				} else if (child.tagName === 'BR' && !child.nextSibling) {
					child.remove();
				}
			}
		}
	}

	function ensureBlockForSelection() {
		const selection = window.getSelection();
		if (!selection.rangeCount) {
			return null;
		}
		const range = selection.getRangeAt(0);
		let container = range.startContainer;
		if (container === elements.content) {
			container = container.childNodes[range.startOffset] || container.childNodes[range.startOffset - 1] || container;
		}
		if (container.nodeType === 1 && container.childNodes.length) {
			const child = container.childNodes[range.startOffset] || container.childNodes[range.startOffset - 1];
			if (child && /^(P|DIV|H[1-6]|UL|OL)$/.test(child.tagName)) {
				container = child;
			}
		}
		if (container === elements.content && !container.childNodes.length) {
			const paragraph = document.createElement('p');
			paragraph.appendChild(document.createElement('br'));
			elements.content.appendChild(paragraph);
			placeCaret(paragraph);
			return paragraph;
		}
		const tagName = container.tagName || '';
		if (container.parentElement === elements.content && !/^(P|DIV|H[1-6]|UL|OL|LI)$/.test(tagName)) {
			const paragraph = document.createElement('p');
			container.parentNode.insertBefore(paragraph, container);
			paragraph.appendChild(container);
			placeCaret(paragraph);
			return paragraph;
		}
		return closestBlock(container) || closestBlock(range.commonAncestorContainer);
	}

	function adjustHeading(direction) {
		const selection = window.getSelection();
		if (!selection.rangeCount) {
			return;
		}
		const block = ensureBlockForSelection();
		if (!block) {
			return;
		}
		const currentLevel = /^H[1-6]$/.test(block.tagName) ? Number(block.tagName[1]) : 0;
		const nextLevel = editor.nextHeadingLevel(currentLevel, direction);
		const hasNestedBlock = block.querySelector('ul, ol, p, div, h1, h2, h3, h4, h5, h6');
		if (!hasNestedBlock) {
			setBlockHeading(block, nextLevel);
			return;
		}
		const changed = document.execCommand('formatBlock', false, 'H' + nextLevel);
		if (!changed) {
			document.execCommand('formatBlock', false, '<h' + nextLevel + '>');
		}
	}

	function ensureEditorSelection() {
		const selection = window.getSelection();
		if (!selection.rangeCount || !elements.content.contains(selection.anchorNode)) {
			elements.content.focus();
			const range = document.createRange();
			range.selectNodeContents(elements.content);
			range.collapse(false);
			selection.removeAllRanges();
			selection.addRange(range);
		}
		return selection;
	}

	function handleEditorEnter(event) {
		if (event.shiftKey) {
			return;
		}
		const now = Date.now();
		if (now - state.lastEnterAt < 300) {
			return;
		}
		state.lastEnterAt = now;
		const selection = ensureEditorSelection();
		if (!selection.isCollapsed) {
			selection.deleteFromDocument();
		}
		const item = closestElement(selection.anchorNode, 'LI');
		if (item) {
			event.preventDefault();
			const list = item.parentElement;
			if (!item.textContent.trim()) {
				const paragraph = document.createElement('p');
				paragraph.appendChild(document.createElement('br'));
				if (list && (list.tagName === 'UL' || list.tagName === 'OL')) {
					item.remove();
					if (list.children.length) {
						list.after(paragraph);
					} else {
						list.replaceWith(paragraph);
					}
				} else {
					item.replaceWith(paragraph);
				}
				placeCaret(paragraph);
			} else {
				const newItem = document.createElement('li');
				if (item.classList.contains('wn-task')) {
					newItem.className = 'wn-task';
					newItem.append(createCheckbox(), document.createTextNode(' '));
				}
				item.after(newItem);
				placeCaret(newItem);
			}
			onInput();
			return;
		}
		const block = ensureBlockForSelection();
		if (!block) {
			return;
		}
		event.preventDefault();
		if (block.querySelector('ul, ol, p, div, h1, h2, h3, h4, h5, h6')) {
			document.execCommand('insertParagraph');
			onInput();
			return;
		}
		const range = window.getSelection().getRangeAt(0);
		const afterRange = range.cloneRange();
		afterRange.selectNodeContents(block);
		afterRange.setStart(range.endContainer, range.endOffset);
		const paragraph = document.createElement('p');
		paragraph.appendChild(afterRange.extractContents());
		if (!paragraph.textContent && !paragraph.querySelector('br')) {
			paragraph.appendChild(document.createElement('br'));
		}
		block.after(paragraph);
		placeCaret(paragraph);
		onInput();
	}

	function isEditorEvent(event) {
		return event.target === elements.content
			|| elements.content.contains(event.target)
			|| document.activeElement === elements.content;
	}

	function onEditorKeyDown(event) {
		if (isEditorEvent(event) && (event.key === 'Enter' || event.keyCode === 13)) {
			handleEditorEnter(event);
		}
	}

	function onEditorKeyUp(event) {
		if (isEditorEvent(event) && (event.key === 'Enter' || event.keyCode === 13)) {
			handleEditorEnter(event);
		}
	}

	function onEditorBeforeInput(event) {
		if (isEditorEvent(event) && event.inputType === 'insertParagraph') {
			handleEditorEnter(event);
		}
	}

	function syncCheckbox(checkbox) {
		if (checkbox.checked) {
			checkbox.setAttribute('checked', 'checked');
		} else {
			checkbox.removeAttribute('checked');
		}
		const item = checkbox.closest('li.wn-task');
		if (item) {
			item.classList.toggle('wn-checked', checkbox.checked);
		}
	}

	function onEditorClick(event) {
		const target = event.target;
		const checkbox = target && target.closest ? target.closest('input.wn-checkbox') : null;
		if (!checkbox) {
			return;
		}
		if (!state.current || !utils.canEdit(state.current.permission)) {
			event.preventDefault();
			return;
		}
		window.setTimeout(() => {
			if (!checkbox.isConnected || !state.current || !utils.canEdit(state.current.permission)) {
				return;
			}
			syncCheckbox(checkbox);
			onInput();
		}, 0);
	}

	function onEditorChange(event) {
		const target = event.target;
		const checkbox = target && target.closest ? target.closest('input.wn-checkbox') : null;
		if (!checkbox) {
			return;
		}
		if (!state.current || !utils.canEdit(state.current.permission)) {
			checkbox.checked = !checkbox.checked;
			syncCheckbox(checkbox);
			return;
		}
		syncCheckbox(checkbox);
		onInput();
	}

	function onEditorPaste(event) {
		event.preventDefault();
		const text = event.clipboardData ? event.clipboardData.getData('text/plain') : '';
		if (text) {
			document.execCommand('insertText', false, text);
		}
		onInput();
	}

	function resetFormat() {
		const selection = window.getSelection();
		if (!selection.rangeCount) {
			return;
		}
		const block = closestBlock(selection.anchorNode);
		const item = closestElement(selection.anchorNode, 'LI');
		document.execCommand('removeFormat');
		if (item && item.classList.contains('wn-task')) {
			removeTask(item);
		}
		if (block && /^H[1-6]$/.test(block.tagName)) {
			document.execCommand('formatBlock', false, '<p>');
		}
	}

	function activeMobileBlock() {
		const active = document.activeElement;
		const id = active && active.dataset && active.dataset.blockId
			? active.dataset.blockId
			: state.mobileActiveBlockId;
		const index = state.mobileBlocks.findIndex(block => block.id === id);
		return {
			block: index >= 0 ? state.mobileBlocks[index] : null,
			index,
			field: active && active.classList.contains('wn-mobile-input')
				? active
				: elements.content.querySelector('.wn-mobile-input[data-block-id="' + id + '"]'),
		};
	}

	function applyMobileFormat(format) {
		const active = activeMobileBlock();
		const block = active.block;
		if (!block) {
			return;
		}
		const markers = {
			bold: ['**', '**'],
			italic: ['*', '*'],
			underline: ['<u>', '</u>'],
		};
		if (markers[format]) {
			const field = active.field;
			if (!field) {
				return;
			}
			const start = field.selectionStart;
			const end = field.selectionEnd;
			const selected = field.value.slice(start, end);
			const [before, after] = markers[format];
			field.value = field.value.slice(0, start) + before + selected + after + field.value.slice(end);
			block.text = field.value;
			field.setSelectionRange(start + before.length, start + before.length + selected.length);
			autoSizeMobileInput(field);
			onInput();
			return;
		}
		if (format === 'larger' || format === 'smaller') {
			if (block.type !== 'text') {
				return;
			}
			const match = block.text.match(/^(#{1,6})\s+/);
			const current = match ? match[1].length : 0;
			const next = editor.nextHeadingLevel(current, format === 'larger' ? -1 : 1);
			block.text = '#'.repeat(next) + ' ' + block.text.replace(/^(#{1,6})\s+/, '');
			renderMobileBlocks(block.id, 'end');
			onInput();
			return;
		}
		if (format === 'checklist') {
			if (block.type === 'task') {
				block.checked = !block.checked;
			} else {
				const bullet = block.text.match(/^(\s*)- (.*)$/);
				state.mobileBlocks[active.index] = {
					type: 'task',
					indent: bullet ? bullet[1] : '',
					checked: false,
					text: bullet ? bullet[2] : block.text,
					id: block.id,
				};
			}
			renderMobileBlocks(block.id, 'end');
			onInput();
			return;
		}
		if (format === 'reset') {
			const source = block.text;
			const cleaned = source
				.replace(/^(#{1,6})\s+/, '')
				.replace(/^(\s*)- \[([ xX])\]\s+/, '$1- ')
				.replace(/\*\*|__|<\/?u>|`/g, '');
			state.mobileBlocks[active.index] = { type: 'text', text: cleaned, id: block.id };
			renderMobileBlocks(block.id, 'end');
			onInput();
		}
	}

	function applyFormat(format) {
		if (!state.current || !utils.canEdit(state.current.permission)) {
			return;
		}
		if (mobileEditor) {
			applyMobileFormat(format);
			return;
		}
		elements.content.focus();
		document.execCommand('styleWithCSS', false, false);
		if (format === 'bold' || format === 'italic' || format === 'underline') {
			document.execCommand(format, false, null);
		} else if (format === 'larger' || format === 'smaller') {
			adjustHeading(format === 'larger' ? -1 : 1);
		} else if (format === 'checklist') {
			toggleChecklist();
		} else if (format === 'reset') {
			resetFormat();
		}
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
		const content = getEditorContent();
		try {
			const note = await api('/' + state.current.id, {
				method: 'PUT',
				body: { base_revision: state.baseRevision, content },
			});
			state.current = note;
			state.baseRevision = note.revision;
			if (getEditorContent() === content) {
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
			updateNoteListEntry(note);
			if (!mobileEditor) {
				renderNoteList();
			}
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
		if (!state.current || state.dirty || state.saving || state.conflict || state.noteLoading || document.hidden) {
			return;
		}
		state.noteLoading = true;
		try {
			const note = await api('/' + state.current.id);
			if (note.revision !== state.baseRevision) {
				state.current = note;
				state.baseRevision = note.revision;
				updateNoteListEntry(note);
				setEditorContent(note.content);
				setStatus('Aktualisiert');
				if (!mobileEditor) {
					renderNoteList();
				}
			}
		} catch (error) {
			return;
		} finally {
			state.noteLoading = false;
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
			setEditorContent(serverNote.content);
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
		clearEditorContent();
		elements.conflict.hidden = true;
		setStatus('');
		setSaveState('');
		renderEditor();
		renderNoteList();
	}

	function renderEditor() {
		elements.layout.classList.toggle('wn-note-open', Boolean(state.current));
		if (mobileEditor) {
			closeMobileDrawers();
		}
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
		if (mobileEditor) {
			elements.content.querySelectorAll('.wn-mobile-input, input.wn-checkbox').forEach(field => {
				field.disabled = !editable;
			});
		} else {
			elements.content.contentEditable = editable ? 'true' : 'false';
		}
		elements.content.setAttribute('aria-readonly', String(!editable));
		for (const button of elements.formatButtons) {
			button.disabled = !editable;
		}
	}

	async function deleteNoteById(id) {
		if (!id) {
			return;
		}
		const note = state.notes.find(item => item.id === id) || (state.current && state.current.id === id ? state.current : null);
		if (!note || note.permission !== 'owner') {
			return;
		}
		if (!window.confirm('Diese Notiz und alle Freigaben löschen?')) {
			return;
		}
		try {
			await api('/' + id, { method: 'DELETE' });
			state.notes = state.notes.filter(item => item.id !== id);
			if (state.current && state.current.id === id) {
				state.current = null;
				state.dirty = false;
				state.conflict = null;
				clearEditorContent();
				renderEditor();
			}
			await loadNotes();
		} catch (error) {
			setStatus(error.message);
		}
	}

	async function deleteNote() {
		if (state.current) {
			await deleteNoteById(state.current.id);
		}
	}

	async function shareNoteById(id) {
		if (!id) {
			return;
		}
		const note = state.notes.find(item => item.id === id);
		if (!note || note.permission !== 'owner') {
			return;
		}
		if (!state.current || state.current.id !== id) {
			await selectNote(id);
		}
		if (state.current && state.current.id === id) {
			openShareDialog();
		}
	}

	async function openShareDialog() {
		if (!state.current || state.current.permission !== 'owner') {
			return;
		}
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
					recipient: elements.recipient.value,
					type: 'user',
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
