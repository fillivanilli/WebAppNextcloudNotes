(function (root, factory) {
	if (typeof module === 'object' && module.exports) {
		module.exports = factory();
	} else {
		root.NotesWebUtils = factory();
	}
})(typeof self !== 'undefined' ? self : this, function () {
	'use strict';

	function noteTitle(note) {
		return note && note.title ? note.title : 'Ohne Titel';
	}

	function notePreview(content, maxLength = 120) {
		const text = String(content || '')
			.replace(/[#*_>`\[\]()]/g, '')
			.replace(/\s+/g, ' ')
			.trim();

		if (!text) {
			return 'Keine Vorschau';
		}
		return text.length > maxLength ? text.slice(0, maxLength) + '…' : text;
	}

	function permissionLabel(permission) {
		const labels = { owner: 'Besitzer', edit: 'Kann bearbeiten', read: 'Nur lesen' };
		return labels[permission] || permission;
	}

	function canEdit(permission) {
		return permission === 'owner' || permission === 'edit';
	}

	return { noteTitle, notePreview, permissionLabel, canEdit };
});
