const assert = require('node:assert/strict');
const utils = require('../js/utils.js');

assert.equal(utils.noteTitle({ title: 'Einkauf' }), 'Einkauf');
assert.equal(utils.noteTitle({}), 'Ohne Titel');
assert.equal(utils.notePreview('# Einkauf\n- Milch\n- Brot', 17), 'Einkauf - Milch -…');
assert.equal(utils.notePreview(''), 'Keine Vorschau');
assert.equal(utils.notePreview('<u>Hallo</u>\n- [ ] Welt'), 'Hallo Welt');
assert.equal(utils.permissionLabel('owner'), 'Besitzer');
assert.equal(utils.permissionLabel('edit'), 'Kann bearbeiten');
assert.equal(utils.permissionLabel('read'), 'Nur lesen');
assert.equal(utils.canEdit('owner'), true);
assert.equal(utils.canEdit('edit'), true);
assert.equal(utils.canEdit('read'), false);

const wrapped = utils.wrapText('Hallo', 0, 5, '**', '**');
assert.equal(wrapped.value, '**Hallo**');
assert.equal(wrapped.start, 2);
assert.equal(wrapped.end, 7);
assert.equal(utils.wrapText(wrapped.value, wrapped.start, wrapped.end, '**', '**').value, 'Hallo');

const heading = utils.formatLines('Text', 0, 4, line => utils.headingLine(line, -1));
assert.equal(heading.value, '# Text');
assert.equal(utils.headingLine('## Text', 1), '### Text');
assert.equal(utils.headingLine('# Text', -1), '# Text');

assert.equal(utils.checklistLine('Milch'), '- [ ] Milch');
assert.equal(utils.checklistLine('- [ ] Milch'), '- [x] Milch');
assert.equal(utils.checklistLine('- [x] Milch'), '- [ ] Milch');
assert.equal(utils.checklistPrefix('- [ ] Milch'), '- [ ] ');
assert.equal(utils.checklistPrefix('- [x] Milch'), '- [ ] ');
assert.equal(utils.checklistPrefix('Milch'), null);
assert.equal(utils.formatLines('Eins\nZwei', 0, 9, utils.checklistLine).value, '- [ ] Eins\n- [ ] Zwei');

console.log('Utility tests passed.');
