(function (root, factory) {
	if (typeof module === 'object' && module.exports) {
		module.exports = factory();
	} else {
		root.NotesEditor = factory();
	}
})(typeof self !== 'undefined' ? self : this, function () {
	'use strict';

	const blockTags = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'hr']);
	const voidTags = new Set(['br', 'input', 'img', 'hr', 'meta', 'link']);

	function escapeHtml(value) {
		return String(value)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#039;');
	}

	function decodeEntities(value) {
		return String(value)
			.replace(/&#x([0-9a-f]+);/gi, (match, hex) => codePoint(parseInt(hex, 16)))
			.replace(/&#(\d+);/g, (match, number) => codePoint(Number(number)))
			.replace(/&nbsp;/gi, ' ')
			.replace(/&lt;/gi, '<')
			.replace(/&gt;/gi, '>')
			.replace(/&quot;/gi, '"')
			.replace(/&#0*39;/g, "'")
			.replace(/&amp;/gi, '&');
	}

	function codePoint(value) {
		try {
			return String.fromCodePoint(value);
		} catch (error) {
			return '';
		}
	}

	function inlineToHtml(text) {
		let html = escapeHtml(text);
		html = html.replace(/&lt;u&gt;(.*?)&lt;\/u&gt;/gi, '<u>$1</u>');
		html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
		html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
		html = html.replace(/__([^_]+)__/g, '<strong>$1</strong>');
		html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
		html = html.replace(/_([^_]+)_/g, '<em>$1</em>');
		return html;
	}

	function markdownToHtml(markdown) {
		const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
		const blocks = [];
		const paragraph = [];
		let listOpen = false;

		function flushParagraph() {
			if (paragraph.length) {
				blocks.push('<p>' + paragraph.map(inlineToHtml).join('<br>') + '</p>');
				paragraph.length = 0;
			}
		}

		function closeList() {
			if (listOpen) {
				blocks.push('</ul>');
				listOpen = false;
			}
		}

		for (const line of lines) {
			if (!line.trim()) {
				flushParagraph();
				closeList();
				continue;
			}

			const heading = line.match(/^(#{1,6})\s+(.*)$/);
			if (heading) {
				flushParagraph();
				closeList();
				const level = heading[1].length;
				blocks.push('<h' + level + '>' + inlineToHtml(heading[2]) + '</h' + level + '>');
				continue;
			}

			const item = line.match(/^\s*[-+*]\s+(.*)$/);
			if (item) {
				flushParagraph();
				if (!listOpen) {
					blocks.push('<ul>');
					listOpen = true;
				}
				const task = item[1].match(/^\[([ xX])\]\s+(.*)$/);
				if (task) {
					const isChecked = task[1].toLowerCase() === 'x';
					const checked = isChecked ? ' checked="checked"' : '';
					const className = isChecked ? 'wn-task wn-checked' : 'wn-task';
					blocks.push('<li class="' + className + '"><input type="checkbox" class="wn-checkbox" contenteditable="false"' + checked + '> ' + inlineToHtml(task[2]) + '</li>');
				} else {
					blocks.push('<li>' + inlineToHtml(item[1]) + '</li>');
				}
				continue;
			}

			closeList();
			paragraph.push(line);
		}

		flushParagraph();
		closeList();
		return blocks.join('');
	}

	function parseAttributes(source) {
		const attributes = {};
		const pattern = /([a-zA-Z_:][-\w:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
		let match;
		while ((match = pattern.exec(source))) {
			const value = match[2] ?? match[3] ?? match[4] ?? '';
			attributes[match[1].toLowerCase()] = decodeEntities(value);
		}
		return attributes;
	}

	function textNode(text) {
		return { tag: '#text', text: String(text) };
	}

	function parseHtml(html) {
		const root = { tag: 'root', attrs: {}, children: [] };
		const stack = [root];
		const tokens = String(html || '').match(/<[^>]*>|[^<]+/g) || [];

		for (const token of tokens) {
			if (!token.startsWith('<')) {
				stack[stack.length - 1].children.push(textNode(decodeEntities(token)));
				continue;
			}
			if (token.startsWith('<!--')) {
				continue;
			}
			const close = token.match(/^<\s*\/\s*([a-zA-Z0-9]+)\s*>$/);
			if (close) {
				const tag = close[1].toLowerCase();
				for (let index = stack.length - 1; index > 0; index--) {
					if (stack[index].tag === tag) {
						stack.length = index;
						break;
					}
				}
				continue;
			}
			const open = token.match(/^<\s*([a-zA-Z0-9]+)([^>]*)>$/);
			if (!open) {
				continue;
			}
			const tag = open[1].toLowerCase();
			const node = { tag, attrs: parseAttributes(open[2]), children: [] };
			stack[stack.length - 1].children.push(node);
			if (!voidTags.has(tag) && !/\/\s*>$/.test(token)) {
				stack.push(node);
			}
		}

		return root;
	}

	function isBlock(node) {
		return blockTags.has(node.tag);
	}

	function hasBlockChildren(node) {
		return node.children.some(child => child.tag !== 'div' && isBlock(child));
	}

	function nodeText(node) {
		if (node.tag === '#text') {
			return node.text;
		}
		if (node.tag === 'br') {
			return '\n';
		}
		return node.children.map(nodeText).join('');
	}

	function inlineToMarkdown(node) {
		if (node.tag === '#text') {
			return node.text;
		}
		if (node.tag === 'br') {
			return '\n';
		}
		if (node.tag === 'input' || node.tag === 'script' || node.tag === 'style') {
			return '';
		}
		const content = node.children.map(inlineToMarkdown).join('');
		switch (node.tag) {
			case 'strong':
			case 'b':
				return '**' + content + '**';
			case 'em':
			case 'i':
				return '*' + content + '*';
			case 'u':
				return '<u>' + content + '</u>';
			case 'code':
				return '`' + content + '`';
			case 'a':
				return '[' + content + '](' + (node.attrs.href || '') + ')';
			case 'img':
				return node.attrs.alt || '';
			default:
				return content;
		}
	}

	function inlineChildren(node, skipBlocks = false) {
		return node.children.map(child => {
			if (child.tag === 'input' || (skipBlocks && isBlock(child))) {
				return '';
			}
			return inlineToMarkdown(child);
		}).join('');
	}

	function listToMarkdown(list) {
		const ordered = list.tag === 'ol';
		return list.children.filter(child => child.tag === 'li').map((item, index) => {
			const checkbox = item.children.find(child => child.tag === 'input' && child.attrs.type === 'checkbox');
			let prefix = ordered ? (index + 1) + '. ' : '- ';
			if (checkbox) {
				prefix = Object.prototype.hasOwnProperty.call(checkbox.attrs, 'checked') ? '- [x] ' : '- [ ] ';
			}
			const content = inlineChildren(item, true).trim();
			const nested = item.children.filter(child => child.tag === 'ul' || child.tag === 'ol')
				.map(child => listToMarkdown(child).split('\n').map(line => '  ' + line).join('\n'))
				.join('\n');
			return prefix + content + (nested ? '\n' + nested : '');
		}).join('\n');
	}

	function nodeToBlocks(node) {
		if (/^h[1-6]$/.test(node.tag)) {
			return ['#'.repeat(Number(node.tag[1])) + ' ' + inlineChildren(node).trim()];
		}
		if (node.tag === 'p') {
			const text = inlineChildren(node).trim();
			return text ? [text] : [];
		}
		if (node.tag === 'ul' || node.tag === 'ol') {
			const text = listToMarkdown(node);
			return text ? [text] : [];
		}
		if (node.tag === 'pre') {
			return ['```\n' + nodeText(node) + '\n```'];
		}
		if (node.tag === 'hr') {
			return ['---'];
		}
		return containerToBlocks(node);
	}

	function containerToBlocks(container) {
		const blocks = [];
		let inline = [];

		function flushInline() {
			const text = inline.map(inlineToMarkdown).join('').trim();
			if (text) {
				blocks.push(text);
			}
			inline = [];
		}

		for (const child of container.children) {
			if (child.tag === '#text' && !child.text.trim()) {
				continue;
			}
			if (child.tag === 'div' && !hasBlockChildren(child)) {
				if (inline.length) {
					inline.push(textNode('\n'));
				}
				inline.push(...child.children);
				continue;
			}
			if (isBlock(child)) {
				flushInline();
				blocks.push(...nodeToBlocks(child));
			} else {
				inline.push(child);
			}
		}
		flushInline();
		return blocks;
	}

	function htmlToMarkdown(html) {
		const root = parseHtml(html);
		return containerToBlocks(root).join('\n\n').trim();
	}

	function domToNode(domNode) {
		if (domNode.nodeType === 3) {
			return textNode(domNode.textContent);
		}
		if (domNode.nodeType !== 1) {
			return null;
		}
		const node = { tag: domNode.tagName.toLowerCase(), attrs: {}, children: [] };
		for (const attribute of Array.from(domNode.attributes)) {
			node.attrs[attribute.name.toLowerCase()] = attribute.value;
		}
		if (node.tag === 'input' && domNode.type === 'checkbox') {
			if (domNode.checked) {
				node.attrs.checked = 'checked';
			} else {
				delete node.attrs.checked;
			}
		}
		for (const child of Array.from(domNode.childNodes)) {
			const converted = domToNode(child);
			if (converted) {
				node.children.push(converted);
			}
		}
		return node;
	}

	function domToMarkdown(root) {
		const node = domToNode(root);
		return node ? containerToBlocks(node).join('\n\n').trim() : '';
	}

	function parseMobileBlocks(markdown) {
		return String(markdown || '').split('\n').map(line => {
			const task = line.match(/^(\s*)- \[([ xX])\]\s+(.*)$/);
			if (!task) {
				return { type: 'text', text: line };
			}
			return {
				type: 'task',
				indent: task[1],
				checked: task[2].toLowerCase() === 'x',
				text: task[3],
			};
		});
	}

	function serializeMobileBlocks(blocks) {
		return blocks.map(block => {
			if (block.type === 'task') {
				return (block.indent || '') + '- [' + (block.checked ? 'x' : ' ') + '] ' + (block.text || '');
			}
			return block.text || '';
		}).join('\n');
	}

	function nextHeadingLevel(currentLevel, direction) {
		const current = Number.isInteger(currentLevel) && currentLevel >= 1 && currentLevel <= 6 ? currentLevel : 0;
		if (!current) {
			return direction < 0 ? 5 : 6;
		}
		return Math.max(1, Math.min(6, current + direction));
	}

	return { markdownToHtml, htmlToMarkdown, domToMarkdown, nextHeadingLevel, parseMobileBlocks, serializeMobileBlocks };
});
