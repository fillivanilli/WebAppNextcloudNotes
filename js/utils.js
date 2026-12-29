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
			.replace(/<\/?u>/g, '')
			.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, '')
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

	function wrapText(value, start, end, before, after) {
		const selected = value.slice(start, end);
		const markerStart = start - before.length;
		const markerEnd = end + after.length;
		const surrounded = markerStart >= 0 && markerEnd <= value.length
			&& value.slice(markerStart, start) === before
			&& value.slice(end, markerEnd) === after;
		if (surrounded) {
			return {
				value: value.slice(0, markerStart) + selected + value.slice(markerEnd),
				start: markerStart,
				end: markerStart + selected.length,
			};
		}
		const wrapped = selected.length >= before.length + after.length
			&& selected.startsWith(before) && selected.endsWith(after);
		const replacement = wrapped
			? selected.slice(before.length, selected.length - after.length)
			: before + selected + after;
		const contentStart = wrapped ? start : start + before.length;
		const contentEnd = wrapped ? contentStart + replacement.length : contentStart + selected.length;

		return {
			value: value.slice(0, start) + replacement + value.slice(end),
			start: contentStart,
			end: contentEnd,
		};
	}

	function formatLines(value, start, end, formatter) {
		const lineStart = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1;
		let lineEnd = value.indexOf('\n', end);
		if (lineEnd === -1) {
			lineEnd = value.length;
		}
		if (end > start && value[end - 1] === '\n') {
			lineEnd = end - 1;
		}
		const formatted = value.slice(lineStart, lineEnd).split('\n').map(formatter).join('\n');

		return {
			value: value.slice(0, lineStart) + formatted + value.slice(lineEnd),
			start: lineStart,
			end: lineStart + formatted.length,
		};
	}

	function headingLine(line, direction) {
		const match = line.match(/^(#{1,6})(?:[ \t]+|$)(.*)$/);
		if (!match) {
			return (direction < 0 ? '#' : '##') + ' ' + line;
		}
		const level = Math.max(1, Math.min(6, match[1].length + direction));
		return '#'.repeat(level) + ' ' + match[2];
	}

	function checklistPrefix(line) {
		const match = line.match(/^(\s*)[-*+]\s+\[[ xX]\]\s+/);
		return match ? match[0].replace(/\[x\]/i, '[ ]') : null;
	}

	function checklistLine(line) {
		const checklist = line.match(/^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/);
		if (checklist) {
			const checked = checklist[2].toLowerCase() === 'x' ? ' ' : 'x';
			return checklist[1] + '- [' + checked + '] ' + checklist[3];
		}
		const bullet = line.match(/^(\s*)[-*+]\s+(.*)$/);
		if (bullet) {
			return bullet[1] + '- [ ] ' + bullet[2];
		}
		return '- [ ] ' + line;
	}

	return { noteTitle, notePreview, permissionLabel, canEdit, wrapText, formatLines, headingLine, checklistPrefix, checklistLine };
});
