const assert = require('node:assert/strict');
const editor = require('../js/editor.js');

const markdown = '# Titel\n\nText **fett** *kursiv* <u>unterstrichen</u>\n\n- [ ] offen\n- [x] erledigt\n- normal';
const html = editor.markdownToHtml(markdown);
assert.match(html, /<h1>Titel<\/h1>/);
assert.match(html, /<strong>fett<\/strong>/);
assert.match(html, /<em>kursiv<\/em>/);
assert.match(html, /<u>unterstrichen<\/u>/);
assert.match(html, /type="checkbox"/);
assert.match(editor.markdownToHtml('- [x] erledigt'), /class="wn-task wn-checked"/);
assert.equal(editor.htmlToMarkdown(html), markdown);

assert.equal(
	editor.htmlToMarkdown('<div>Erste</div><div>Zweite <b>fett</b></div>'),
	'Erste\nZweite **fett**',
);
assert.equal(
	editor.htmlToMarkdown('<ul><li><input type="checkbox" checked="checked"> erledigt</li></ul>'),
	'- [x] erledigt',
);
assert.equal(editor.htmlToMarkdown('<p><br></p>'), '');
assert.equal(
	editor.markdownToHtml('<script>alert(1)</script>'),
	'<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>',
);

for (const example of [
	'Erste Zeile\nZweite Zeile',
	'Erster Absatz\n\nZweiter Absatz',
	'## Untertitel\n\n- eins\n- zwei',
]) {
	assert.equal(editor.htmlToMarkdown(editor.markdownToHtml(example)), example);
}

const checkbox = {
	nodeType: 1,
	tagName: 'INPUT',
	attributes: [{ name: 'type', value: 'checkbox' }],
	childNodes: [],
	type: 'checkbox',
	checked: true,
};
const listItem = {
	nodeType: 1,
	tagName: 'LI',
	attributes: [],
	childNodes: [checkbox, { nodeType: 3, textContent: ' erledigt' }],
};
const list = { nodeType: 1, tagName: 'UL', attributes: [], childNodes: [listItem] };
const editorRoot = { nodeType: 1, tagName: 'DIV', attributes: [], childNodes: [list] };
assert.equal(editor.domToMarkdown(editorRoot), '- [x] erledigt');

assert.equal(editor.nextHeadingLevel(0, -1), 5);
assert.equal(editor.nextHeadingLevel(0, 1), 6);
assert.equal(editor.nextHeadingLevel(2, -1), 1);
assert.equal(editor.nextHeadingLevel(2, 1), 3);
assert.equal(editor.nextHeadingLevel(1, -1), 1);
assert.equal(editor.nextHeadingLevel(6, 1), 6);

const mobileBlocks = editor.parseMobileBlocks(markdown);
assert.equal(mobileBlocks.filter(block => block.type === 'task').length, 2);
assert.equal(editor.serializeMobileBlocks(mobileBlocks), markdown);
assert.equal(editor.serializeMobileBlocks(editor.parseMobileBlocks('')), '');
mobileBlocks.find(block => block.type === 'task').checked = true;
assert.match(editor.serializeMobileBlocks(mobileBlocks), /- \[x\] offen/);

console.log('Editor tests passed.');
