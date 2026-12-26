const assert = require('node:assert/strict');
const utils = require('../js/utils.js');

assert.equal(utils.noteTitle({ title: 'Einkauf' }), 'Einkauf');
assert.equal(utils.noteTitle({}), 'Ohne Titel');
assert.equal(utils.notePreview('# Einkauf\n- Milch\n- Brot', 17), 'Einkauf - Milch -…');
assert.equal(utils.notePreview(''), 'Keine Vorschau');
assert.equal(utils.permissionLabel('owner'), 'Besitzer');
assert.equal(utils.permissionLabel('edit'), 'Kann bearbeiten');
assert.equal(utils.permissionLabel('read'), 'Nur lesen');
assert.equal(utils.canEdit('owner'), true);
assert.equal(utils.canEdit('edit'), true);
assert.equal(utils.canEdit('read'), false);

console.log('Utility tests passed.');
