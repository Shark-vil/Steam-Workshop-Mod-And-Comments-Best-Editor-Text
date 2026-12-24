// ==UserScript==
// @name         Steam Workshop Editor Tools
// @namespace    steam-workshop-editor-tools
// @version      1.9.3
// @homepageURL  https://github.com/Shark-vil/Steam-Workshop-Mod-And-Comments-Best-Editor-Text
// @updateURL    https://raw.githubusercontent.com/Shark-vil/Steam-Workshop-Mod-And-Comments-Best-Editor-Text/master/steam-workshop-editor.user.js
// @downloadURL  https://raw.githubusercontent.com/Shark-vil/Steam-Workshop-Mod-And-Comments-Best-Editor-Text/master/steam-workshop-editor.user.js
// @description  BBCode tools and preview for Workshop descriptions, comments, discussions, and profile comments.
// @match        https://steamcommunity.com/*
// @exclude      https://steamcommunity.com/sharedfiles/editguide*
// @exclude      https://steamcommunity.com/groups/*/announcements/create*
// @run-at       document-idle
// @grant        none
// @noframes
// ==/UserScript==

(() => {
    'use strict';

    const inline = { b: 'strong', i: 'em', u: 'u', strike: 's', spoiler: 'span', url: 'a' };
    const blocks = { h1: 'h1', h2: 'h2', h3: 'h3', list: 'ul', olist: 'ol', quote: 'blockquote',
        table: 'table', tr: 'tr', th: 'th', td: 'td' };
    const newTopicField = '.forum_newtopic_area form textarea.forumtopic_reply_textarea[name="text"]';
    const discussionThread = '[id^="commentthread_ForumTopic_"]';
    const commentFields = [
        'textarea[id^="commentthread_"][id$="_textarea"]',
        '[id^="commentthread_"][id$="_area"] textarea[id^="comment_edit_text_"]',
        newTopicField,
    ].join(', ');
    const attached = new WeakSet();
    const bbcodeTokens = /\[(noparse|code|img|url)\]([\s\S]*?)\[\/\1\]|\[(\/?)(\*|[a-z][a-z0-9]*)(?:[= ]([^\]\n]*))?\]/gi;
    let previewCount = 0;

    function webURL(value) {
        const text = value.trim();
        if (!text || /[\s\u0000-\u001f\\]/.test(text)) return null;
        const candidate = text.startsWith('//') ? `https:${text}`
            : /^[\w.-]+\.\w+(?::\d+)?(?:[/?#]|$)/u.test(text) ? `https://${text}` : text;
        if (!/^https?:\/\//i.test(candidate)) return null;
        const url = URL.parse(candidate);
        return url && !url.username && !url.password ? url : null;
    }

    function makeLink(url) {
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        return link;
    }

    function appendText(node, text, autoLink) {
        if (autoLink) {
            let end = 0;
            for (const match of text.matchAll(/\bhttps?:\/\/[^\s<>"\[\]]+/gi)) {
                const label = match[0].replace(/[.,!?;:)]+$/, '');
                const url = webURL(label);
                if (!url) continue;
                node.append(text.slice(end, match.index));
                const link = makeLink(url);
                link.textContent = label;
                node.append(link);
                end = match.index + label.length;
            }
            text = text.slice(end);
        }
        if (text) node.append(text);
    }

    function renderPreview(value, kind) {
        const output = document.createDocumentFragment();
        const stack = [{ tag: '', node: output }];
        const isComment = kind === 'comment';
        const tags = isComment ? inline : { ...inline, ...blocks };
        // shortcut: Steam widgets are shown as links, add a renderer if a public preview API becomes available.
        let end = 0;
        let afterBlock = false;

        for (const match of value.matchAll(bbcodeTokens)) {
            const [token, rawTag, rawText, closing, name, argument] = match;
            const tag = (rawTag || name).toLowerCase();
            const { node, tag: parent } = stack.at(-1);
            const inLink = stack.some(entry => entry.tag === 'url');
            let text = value.slice(end, match.index);
            if (afterBlock) text = text.replace(/^\n/, '');
            afterBlock = false;
            if (['list', 'olist', 'table', 'tr'].includes(parent) && !text.trim()) text = '';
            if (parent === '*' && (tag === '*' || (closing && ['list', 'olist'].includes(tag)))) {
                text = text.trimEnd();
            }
            appendText(node, text, !inLink);
            end = match.index + token.length;

            if (rawTag) {
                const url = ['img', 'url'].includes(tag) ? webURL(rawText) : null;
                if (tag === 'noparse') node.append(rawText);
                else if (tag === 'code' && !isComment) {
                    const pre = document.createElement('pre');
                    pre.textContent = rawText;
                    node.append(pre);
                    afterBlock = true;
                } else if (tag === 'img' && kind === 'description' && url) {
                    const img = document.createElement('img');
                    img.alt = 'Workshop image';
                    img.referrerPolicy = 'no-referrer';
                    img.loading = 'lazy';
                    img.src = url;
                    node.append(img);
                } else if (tag === 'url' && !inLink && url) {
                    const link = makeLink(url);
                    link.textContent = rawText.trim();
                    node.append(link);
                } else node.append(token);
                continue;
            }

            if (tag === 'hr' && argument === undefined) {
                if (!closing) {
                    node.append(document.createElement('hr'));
                    afterBlock = true;
                } else if (value.slice(match.index - 4, match.index).toLowerCase() === '[hr]') afterBlock = true;
                else node.append(token);
                continue;
            }

            if (closing) {
                const open = stack.findLastIndex(entry => entry.tag === tag);
                if (open > 0) {
                    stack.length = open;
                    afterBlock = Object.hasOwn(blocks, tag);
                } else node.append(token);
                continue;
            }

            if (tag === '*' && !isComment) {
                const list = stack.findLastIndex(entry => entry.tag === 'list' || entry.tag === 'olist');
                if (list > 0) {
                    stack.length = list + 1;
                    const item = document.createElement('li');
                    stack[list].node.append(item);
                    stack.push({ tag, node: item });
                    continue;
                }
            }

            const url = tag === 'url' && argument && !inLink ? webURL(argument) : null;
            if (!Object.hasOwn(tags, tag) || (tag === 'url' && !url)
                || (kind === 'discussion' && ['table', 'tr', 'th', 'td'].includes(tag))
                || (tag === 'tr' && parent !== 'table') || (['th', 'td'].includes(tag) && parent !== 'tr')) {
                node.append(token);
                continue;
            }

            const element = url ? makeLink(url) : document.createElement(tags[tag]);
            let content = element;
            if (tag === 'spoiler') {
                element.className = 'swe-spoiler';
                element.tabIndex = 0;
                element.setAttribute('role', 'group');
                element.setAttribute('aria-label', 'Spoiler');
                content = document.createElement('span');
                element.append(content);
            }
            if (tag === 'quote' && argument) {
                const author = document.createElement('cite');
                author.textContent = `Originally posted by ${argument}:`;
                element.append(author);
            }
            if (tag === 'table' && /(?:^|\s)noborder=1(?:\s|$)/i.test(argument ?? '')) element.classList.add('swe-borderless');
            if (tag === 'table' && /(?:^|\s)equalcells=1(?:\s|$)/i.test(argument ?? '')) element.classList.add('swe-equal-cells');
            node.append(element);
            stack.push({ tag, node: content });
        }

        const tail = value.slice(end);
        appendText(stack.at(-1).node, afterBlock ? tail.replace(/^\n/, '') : tail, !stack.some(entry => entry.tag === 'url'));
        return output;
    }

    function selection(field) {
        const { selectionStart: start, selectionEnd: end, selectionDirection: direction, value } = field;
        return { start, end, direction, text: value.slice(start, end) };
    }

    function formatBlocks(value, kind) {
        const found = [];
        const stack = [];
        for (const match of value.matchAll(bbcodeTokens)) {
            const [token, rawTag, rawText, closing, name, argument] = match;
            const tag = (rawTag || name).toLowerCase();
            const start = match.index;
            const end = start + token.length;
            const parent = stack.at(-1);
            if (rawTag) {
                if ((tag === 'img' && (kind !== 'description' || !webURL(rawText)))
                    || (tag === 'code' && kind === 'comment')
                    || (tag === 'url' && (!webURL(rawText) || stack.some(block => block.tag === 'url')))) continue;
                found.push({ tag, start, end, from: start + tag.length + 2, to: end - tag.length - 3, parent });
            } else if (tag === 'hr' && !closing && argument === undefined) {
                const ruleEnd = value.slice(end, end + 5).toLowerCase() === '[/hr]' ? end + 5 : end;
                found.push({ tag, start, end: ruleEnd, from: end, to: end, parent });
            } else if (closing) {
                const index = stack.findLastIndex(block => block.tag === tag);
                if (index < 0) continue;
                const block = stack[index];
                stack.length = index;
                Object.assign(block, { to: start, end });
                found.push(block);
            } else if (tag === '*' && kind !== 'comment') {
                const list = stack.findLastIndex(block => block.tag === 'list' || block.tag === 'olist');
                if (list >= 0) {
                    stack.length = list + 1;
                    stack.push({ tag });
                }
            } else if (Object.hasOwn(inline, tag) || (kind !== 'comment' && Object.hasOwn(blocks, tag))) {
                if ((['table', 'tr', 'th', 'td'].includes(tag) && kind !== 'description')
                    || (tag === 'tr' && parent?.tag !== 'table')
                    || (['th', 'td'].includes(tag) && parent?.tag !== 'tr')
                    || (tag === 'url' && (!argument || !webURL(argument) || stack.some(block => block.tag === 'url')))) continue;
                stack.push({ tag, start, from: end, argument, parent });
            }
        }
        return found;
    }

    function blockAt(found, start, end, tag) {
        return found.find(block => (tag ? block.tag === tag : !['tr', 'th', 'td'].includes(block.tag))
            && block.start <= start && start < block.end && end <= block.end);
    }

    function tableRows(value, found, table) {
        function children(parent, tags) {
            const result = found.filter(block => block.parent === parent && tags.includes(block.tag));
            let end = parent.from;
            for (const block of result) {
                if (value.slice(end, block.start).trim()) return null;
                end = block.end;
            }
            return result.length && !value.slice(end, parent.to).trim() ? result : null;
        }
        const rows = children(table, ['tr'])?.map(row => children(row, ['th', 'td']));
        return rows?.every(Boolean) ? rows : null;
    }

    function addBlockSelection(field, kind, enabled) {
        const overlay = document.createElement('div');
        overlay.className = 'swe-block-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        const mirror = document.createElement('div');
        mirror.className = 'swe-block-mirror';
        const source = document.createTextNode('');
        mirror.append(source);
        const paint = document.createElement('div');
        overlay.append(mirror, paint);
        const range = document.createRange();
        let value;
        let blocks;
        let pressed;
        let listening;
        let highlighted;

        function clear() {
            overlay.remove();
            listening?.abort();
            listening = null;
            highlighted = null;
            paint.replaceChildren();
        }

        function atPointer({ clientX, clientY }) {
            if (!enabled.checked || field.matches(':disabled, [readonly]')) return null;
            if (value !== field.value) {
                value = field.value;
                blocks = formatBlocks(value, kind);
                source.data = `${value}\u200b`;
            }
            if (!blocks.length) return null;
            const box = field.getBoundingClientRect();
            Object.assign(overlay.style, {
                left: `${box.left + field.clientLeft}px`,
                top: `${box.top + field.clientTop}px`,
                width: `${field.clientWidth}px`,
                height: `${field.clientHeight}px`,
            });
            if (!overlay.isConnected) {
                const css = getComputedStyle(field);
                for (const property of ['padding', 'font', 'lineHeight', 'letterSpacing', 'wordSpacing',
                    'textIndent', 'textTransform', 'textAlign', 'direction', 'tabSize',
                    'whiteSpace', 'overflowWrap', 'wordBreak', 'textOrientation', 'writingMode']) {
                    mirror.style[property] = css[property];
                }
                field.after(overlay);
                listening = new AbortController();
                const options = { capture: true, signal: listening.signal };
                window.addEventListener('scroll', event => {
                    if (event.target !== mirror) clear();
                }, options);
                window.addEventListener('resize', clear, options);
            }
            mirror.scrollTop = field.scrollTop;
            mirror.scrollLeft = field.scrollLeft;
            mirror.style.pointerEvents = 'auto';
            const caret = document.caretPositionFromPoint?.(clientX, clientY);
            const fallback = caret ? null : document.caretRangeFromPoint?.(clientX, clientY);
            mirror.style.pointerEvents = '';
            if ((caret?.offsetNode ?? fallback?.startContainer) !== source) return null;
            const offset = caret?.offset ?? fallback.startOffset;
            for (const position of [offset, offset - 1]) {
                if (position < 0 || position >= value.length) continue;
                range.setStart(source, position);
                range.setEnd(source, position + 1);
                if (Array.from(range.getClientRects()).some(rect => clientX >= rect.left && clientX < rect.right
                    && clientY >= rect.top && clientY < rect.bottom)) return blockAt(blocks, position, position);
            }
            return null;
        }

        field.addEventListener('pointermove', event => {
            if (pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 4) pressed = null;
            const block = event.buttons || event.pointerType === 'touch' ? null : atPointer(event);
            if (block === highlighted) return;
            highlighted = block;
            if (!block) {
                paint.replaceChildren();
                return;
            }
            range.setStart(source, block.start);
            range.setEnd(source, block.end);
            const box = overlay.getBoundingClientRect();
            paint.replaceChildren(...Array.from(range.getClientRects(), rect => {
                const highlight = document.createElement('span');
                Object.assign(highlight.style, {
                    left: `${rect.left - box.left}px`, top: `${rect.top - box.top}px`,
                    width: `${rect.width}px`, height: `${rect.height}px`,
                });
                return highlight;
            }));
        });
        field.addEventListener('pointerdown', event => {
            pressed = enabled.checked && event.button === 0 && event.pointerType !== 'touch'
                && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey
                ? { x: event.clientX, y: event.clientY } : null;
            clear();
        });
        field.addEventListener('click', event => {
            const block = pressed && event.detail === 1 && field.selectionStart === field.selectionEnd
                ? atPointer(event) : null;
            pressed = null;
            clear();
            if (block) field.setSelectionRange(block.start, block.end);
        });
        for (const event of ['pointerleave', 'pointercancel']) {
            field.addEventListener(event, () => {
                pressed = null;
                clear();
            });
        }
        field.addEventListener('input', clear);
        enabled.addEventListener('input', clear);
    }

    function attach(field, kind) {
        if (attached.has(field)) return;
        attached.add(field);
        if (!style.isConnected) document.head.append(style);

        const isComment = kind === 'comment';
        const isDescription = kind === 'description';
        const status = document.createElement('div');
        status.className = 'swe-status';
        status.setAttribute('role', 'status');

        function lengthError(range, replacement, target) {
            const length = target.value.length - (range.end - range.start) + replacement.length;
            return target.maxLength >= 0 && length > target.maxLength && length > target.value.length
                ? `This edit would exceed Steam’s ${target.maxLength}-character limit.` : '';
        }

        function edit(range, replacement, selectFrom, selectTo = selectFrom, target = field) {
            if (target.matches(':disabled, [readonly]')) return false;
            status.textContent = lengthError(range, replacement, target);
            if (status.textContent) {
                status.scrollIntoView({ block: 'nearest' });
                return false;
            }

            const scroll = target.scrollTop;
            target.focus({ preventScroll: true });
            target.setSelectionRange(range.start, range.end);
            // insertText uses the textarea’s native undo history where supported.
            if (!document.execCommand(replacement ? 'insertText' : 'delete', false, replacement)) {
                target.setRangeText(replacement, range.start, range.end);
                target.dispatchEvent(new Event('input', { bubbles: true }));
            }
            target.setSelectionRange(range.start + selectFrom, range.start + selectTo, range.direction);
            target.scrollTop = scroll;
            if (target === field && !isDescription) field.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
            return true;
        }

        function wrap(tag, target) {
            const range = selection(target);
            const open = `[${tag}]`;
            const close = `[/${tag}]`;
            const lower = range.text.toLowerCase();
            const isList = tag === 'list' || tag === 'olist';
            const stripItems = text => isList ? text.replace(/^\n|\n$/g, '').replace(/^[ \t]*\[\*\][ \t]?/gim, '') : text;
            let content;
            if (lower.startsWith(open) && lower.endsWith(close)
                && (lower.indexOf(close) === lower.length - close.length
                    || blockAt(formatBlocks(range.text, kind), 0, range.text.length, tag))) {
                content = stripItems(range.text.slice(open.length, -close.length));
            } else if (range.start >= open.length && !lower.includes(close)
                && target.value.slice(range.start - open.length, range.start).toLowerCase() === open
                && target.value.slice(range.end, range.end + close.length).toLowerCase() === close) {
                content = stripItems(range.text);
                range.start -= open.length;
                range.end += close.length;
            }
            if (content !== undefined) {
                edit(range, content, 0, content.length, target);
                return;
            }

            if (isList) {
                const before = range.start && target.value[range.start - 1] !== '\n' ? '\n' : '';
                const after = range.end < target.value.length && target.value[range.end] !== '\n' ? '\n' : '';
                const lines = range.text.split('\n').map(line => line.replace(/^\s*(?:\[\*\][ \t]*|[-*•]\s+|\d+[.)]\s+)/, ''));
                const items = `\n${lines.map(line => `[*] ${line}`).join('\n')}\n`;
                const replacement = `${before}${open}${items}${close}${after}`;
                const caret = before.length + open.length + '\n[*] '.length;
                edit(range, replacement, range.text ? before.length : caret,
                    range.text ? replacement.length - after.length : caret, target);
                return;
            }

            edit(range, open + range.text + close, open.length, open.length + range.text.length, target);
        }

        function editDialog(target, range, title, content, existing) {
            const original = target.value;
            const dialog = document.createElement('dialog');
            dialog.className = 'swe-dialog';
            dialog.setAttribute('aria-label', title);
            dialog.innerHTML = `<form method="dialog"><h2></h2>${content}
                <p class="swe-status" role="status"></p>
                <footer><button type="button" data-cancel>Cancel</button>
                    <button type="submit"></button></footer></form>`;
            const form = dialog.querySelector('form');
            form.querySelector('h2').textContent = title;
            form.querySelector('[type=submit]').textContent = existing ? 'Save' : 'Insert';
            function cancel() {
                dialog.close();
                if (target.isConnected) target.focus({ preventScroll: true });
            }
            form.querySelector('[data-cancel]').onclick = cancel;
            dialog.addEventListener('cancel', event => {
                event.preventDefault();
                cancel();
            });
            dialog.addEventListener('close', () => dialog.remove(), { once: true });
            const error = form.querySelector('.swe-status');
            function apply(replacement, from = 0, to = replacement.length) {
                error.textContent = target.value !== original || !target.isConnected || target.matches(':disabled, [readonly]')
                    ? 'The editor changed while this dialog was open.' : lengthError(range, replacement, target);
                if (error.textContent) return;
                dialog.close();
                edit(range, replacement, from, to, target);
            }
            function open() {
                (target.closest('dialog') || document.body).append(dialog);
                dialog.showModal();
            }
            return { form, dialog, error, open, apply };
        }

        function removeFormatting(form, apply, text) {
            const remove = button('Remove formatting', 'Remove formatting', () => apply(text));
            form.querySelector('footer').prepend(remove);
        }

        function insertLink(target, image = false) {
            const range = selection(target);
            const found = formatBlocks(target.value, kind);
            const existing = blockAt(found, range.start, range.end, image ? 'img' : 'url');
            const original = existing && target.value.slice(existing.from, existing.to);
            const { form, open, apply } = editDialog(target, existing || range,
                image ? 'Insert image' : 'Insert link', `
                    <label>URL <input name="url" type="text" inputmode="url" required autofocus></label>
                    <label>Link text <input name="label" type="text"></label>`, existing);
            const urlInput = form.elements.url;
            const labelInput = form.elements.label;
            const selectedURL = webURL(range.text);
            urlInput.value = existing ? existing.argument || original.trim() : selectedURL ? range.text.trim() : '';
            urlInput.oninput = () => urlInput.setCustomValidity('');
            labelInput.value = existing ? original : image || selectedURL ? '' : range.text;
            labelInput.parentElement.hidden = image;
            if (existing) removeFormatting(form, apply, original);
            form.onsubmit = event => {
                event.preventDefault();
                const url = webURL(urlInput.value);
                if (!url || /[\[\]]/.test(url.host)) {
                    urlInput.setCustomValidity('Enter a website address using HTTP or HTTPS.');
                    urlInput.reportValidity();
                    return;
                }
                const address = url.href.replace(/\[/g, '%5B').replace(/\]/g, '%5D');
                const label = labelInput.value.trim() ? labelInput.value : address;
                const tag = `[url=${address}]`;
                if (image) apply(`[img]${address}[/img]`);
                else apply(`${tag}${label}[/url]`, tag.length, tag.length + label.length);
            };
            open();
            urlInput.select();
        }

        function insertQuote(target) {
            const range = selection(target);
            const existing = blockAt(formatBlocks(target.value, kind), range.start, range.end, 'quote');
            const original = existing ? target.value.slice(existing.from, existing.to) : range.text;
            const { form, open, apply } = editDialog(target, existing || range, 'Quote', `
                <label>Author (optional) <input name="author" type="text" autofocus></label>
                <label>Quote <textarea name="quote" rows="4"></textarea></label>`, existing);
            const { author, quote } = form.elements;
            author.value = existing?.argument ?? '';
            quote.value = original;
            author.oninput = () => author.setCustomValidity('');
            quote.oninput = () => quote.setCustomValidity('');
            if (existing) removeFormatting(form, apply, original);
            form.onsubmit = event => {
                event.preventDefault();
                const name = author.value.trim();
                if (/[\[\]]/.test(name)) {
                    author.setCustomValidity('The author name cannot contain square brackets.');
                    author.reportValidity();
                    return;
                }
                const tag = name ? `[quote=${name}]` : '[quote]';
                const value = `${tag}${quote.value}[/quote]`;
                if (!blockAt(formatBlocks(value, kind), 0, value.length, 'quote')) {
                    quote.setCustomValidity('Check the opening and closing quote tags.');
                    quote.reportValidity();
                    return;
                }
                apply(value, tag.length, tag.length + quote.value.length);
            };
            open();
        }

        function insertTable() {
            const range = selection(field);
            const value = field.value;
            const found = formatBlocks(value, kind);
            const existing = blockAt(found, range.start, range.end, 'table');
            const rows = existing ? tableRows(value, found, existing) : null;
            if (existing && !rows) {
                status.textContent = 'Check the table, row, and cell tags before opening the table editor.';
                return;
            }
            const { form, dialog, error, open, apply } = editDialog(field, existing || range, 'Table', `
                <div class="swe-table-options">
                    <label><input type="checkbox" name="headers"> First row is a header</label>
                    <label><input type="checkbox" name="noborder"> Hide borders</label>
                    <label><input type="checkbox" name="equalcells"> Equal column widths</label>
                </div>
                <div class="swe-toolbar swe-cell-tools" role="group" aria-label="Format table cell"></div>
                <div class="swe-grid"><table aria-label="Table cells"><thead><tr></tr></thead><tbody></tbody></table></div>
                <div class="swe-toolbar swe-grid-actions">
                    <button type="button" data-add-row>+ Add row</button>
                    <button type="button" data-add-column>+ Add column</button>
                </div>`, existing);
            dialog.classList.add('swe-table-dialog');
            const { headers } = form.elements;
            const options = ['noborder', 'equalcells'];
            const argumentsText = existing?.argument ?? '';
            const firstRowHasHeaders = rows ? rows[0].every(cell => cell.tag === 'th') : true;
            const hadOption = name => new RegExp(`(?:^|\\s)${name}=1(?:\\s|$)`, 'i').test(argumentsText);
            headers.checked = firstRowHasHeaders;
            headers.indeterminate = !firstRowHasHeaders && rows[0].some(cell => cell.tag === 'th');
            for (const name of options) form.elements[name].checked = hadOption(name);
            const columnControls = form.querySelector('thead tr');
            const body = form.querySelector('tbody');
            let activeCell;

            function addCell(row, text = '', tag = 'td') {
                const cell = row.insertCell(row.cells.length - 1);
                const input = document.createElement('textarea');
                input.rows = 2;
                input.value = text;
                input.dataset.tag = tag;
                input.addEventListener('focus', () => {
                    activeCell = input;
                    form.querySelector('.swe-cell-tools').setAttribute('aria-label', `Format ${input.getAttribute('aria-label').toLowerCase()}`);
                });
                cell.append(input);
                return input;
            }

            function addRow(cells) {
                const row = body.insertRow();
                const remove = button('×', 'Remove row', () => {
                    const index = row.sectionRowIndex;
                    row.remove();
                    refreshGrid();
                    body.rows[Math.min(index, body.rows.length - 1)].querySelector('textarea').focus();
                });
                row.insertCell().append(document.createElement('span'), remove);
                for (const cell of cells) addCell(row, cell.text, cell.tag);
                return row.querySelector('textarea');
            }

            function refreshGrid() {
                const width = Math.max(...Array.from(body.rows, row => row.cells.length - 1));
                body.parentElement.style.minWidth = `${width * 128 + 64}px`;
                for (const row of body.rows) {
                    const index = row.sectionRowIndex;
                    row.classList.toggle('swe-grid-header', index === 0 && headers.checked);
                    row.cells[row.cells.length - 1].colSpan = width - row.cells.length + 2;
                    row.querySelectorAll('textarea').forEach((input, column) => {
                        input.setAttribute('aria-label', `Row ${index + 1}, column ${column + 1}`);
                    });
                    const remove = row.querySelector('button');
                    remove.previousElementSibling.textContent = index + 1;
                    remove.title = `Remove row ${index + 1}`;
                    remove.setAttribute('aria-label', remove.title);
                    remove.disabled = body.rows.length === 1;
                }
                columnControls.replaceChildren();
                for (let column = 0; column < width; column++) {
                    const heading = document.createElement('th');
                    heading.scope = 'col';
                    const remove = button('×', `Remove column ${column + 1}`, () => {
                        for (const row of body.rows) {
                            if (column >= row.cells.length - 1) continue;
                            row.deleteCell(column);
                            if (row.cells.length === 1) addCell(row);
                        }
                        refreshGrid();
                        body.rows[0].cells[Math.min(column, body.rows[0].cells.length - 2)].firstElementChild.focus();
                    });
                    remove.disabled = width === 1;
                    heading.append(`Column ${column + 1}`, remove);
                    columnControls.append(heading);
                }
                const rowActions = document.createElement('th');
                rowActions.scope = 'col';
                rowActions.textContent = 'Row';
                columnControls.append(rowActions);
            }

            const cells = rows?.map(row => row.map(cell => ({
                text: value.slice(cell.from, cell.to), tag: cell.tag,
            }))) ?? [[{ text: range.text }, {}], [{}, {}]];
            for (const row of cells) addRow(row);
            refreshGrid();
            activeCell = body.querySelector('textarea');
            addFormattingButtons(form.querySelector('.swe-cell-tools'), tag => run(tag, activeCell), false, true);
            headers.addEventListener('change', () => {
                body.rows[0].classList.toggle('swe-grid-header', headers.checked);
            });
            form.querySelector('[data-add-row]').onclick = () => {
                const input = addRow(Array.from({ length: columnControls.cells.length - 1 }, () => ({})));
                refreshGrid();
                input.focus();
            };
            form.querySelector('[data-add-column]').onclick = () => {
                const width = columnControls.cells.length - 1;
                for (const row of body.rows) {
                    while (row.cells.length <= width + 1) addCell(row);
                }
                refreshGrid();
                body.rows[0].cells[width].firstElementChild.focus();
            };

            form.onsubmit = event => {
                event.preventDefault();
                let attributes = argumentsText;
                for (const name of options) {
                    const checked = form.elements[name].checked;
                    if (checked === hadOption(name)) continue;
                    attributes = attributes.replace(new RegExp(`(^|\\s)${name}=[^\\s]*`, 'gi'), '$1').trim();
                    if (checked) attributes = `${attributes} ${name}=1`.trim();
                }
                const contents = Array.from(body.rows, (row, index) => Array.from(row.querySelectorAll('textarea'), input => ({
                    text: input.value,
                    tag: index === 0 && !headers.indeterminate ? (headers.checked ? 'th' : 'td') : input.dataset.tag,
                })));
                const markup = contents.map(row => `[tr]${row.map(({ tag, text }) => `[${tag}]${text}[/${tag}]`).join('')}[/tr]`);
                const replacement = `[table${attributes ? ' ' + attributes : ''}]\n${markup.join('\n')}\n[/table]`;
                const parsed = formatBlocks(replacement, kind);
                const table = blockAt(parsed, 0, replacement.length, 'table');
                const check = table && tableRows(replacement, parsed, table);
                if (!check || check.length !== contents.length || check.some((row, i) =>
                    row.length !== contents[i].length || row.some((cell, j) =>
                        replacement.slice(cell.from, cell.to) !== contents[i][j].text))) {
                    error.textContent = 'Check the table tags inside the cells.';
                    return;
                }
                apply(replacement);
            };
            open();
            activeCell.focus();
        }

        function keepSelection(control) {
            control.addEventListener('mousedown', event => {
                if (event.button === 0) event.preventDefault();
            });
        }

        function button(label, title, action) {
            const control = document.createElement('button');
            control.type = 'button';
            control.textContent = label;
            control.title = title;
            control.setAttribute('aria-label', title);
            keepSelection(control);
            control.addEventListener('click', action);
            return control;
        }

        const commonTools = [
            ['b', 'B', 'Bold'], ['u', 'U', 'Underline'],
            ['i', 'i', 'Italic'], ['strike', 'ab', 'Strikethrough'],
            ['spoiler', '◩', 'Spoiler'], ['url', '↗', 'Insert link'],
        ];
        const lists = [['list', '☷', 'Bulleted list'], ['olist', '≡', 'Numbered list']];
        const headings = [['h1', 'H1', 'Heading 1'], ['h2', 'H2', 'Heading 2'], ['h3', 'H3', 'Heading 3']];
        const moreTools = [['hr', '―', 'Horizontal rule'], ['noparse', '[]', 'Literal text']];
        if (isDescription) moreTools.unshift(['table', '▦', 'Table'], ['img', '▧', 'Image']);
        if (!isComment) moreTools.unshift(['quote', '❝', 'Quote'], ['code', '</>', 'Code block']);
        const actions = {
            url: target => insertLink(target), img: target => insertLink(target, true),
            quote: insertQuote, table: insertTable,
            hr: target => {
                const range = selection(target);
                const existing = blockAt(formatBlocks(target.value, kind), range.start, range.end, 'hr');
                const rule = '[hr][/hr]';
                if (existing && range.start === existing.start && range.end === existing.end) edit(range, '', 0, 0, target);
                else {
                    range.start = range.end;
                    edit(range, rule, rule.length, rule.length, target);
                }
            },
        };
        function run(tag, target = field) {
            if (target.matches(':disabled, [readonly]')) return;
            if (Object.hasOwn(actions, tag)) actions[tag](target);
            else wrap(tag, target);
        }

        function formatButton([tag, icon, title], label = icon, action = () => run(tag)) {
            const control = button(label, title, action);
            control.classList.add(`swe-${tag}`);
            return control;
        }

        function menu(label, title, hover) {
            const group = document.createElement('div');
            group.className = 'swe-dropdown';
            const options = document.createElement('div');
            options.className = 'swe-options';
            options.hidden = true;
            const trigger = button(label, title, event => {
                if (!hover) trigger.focus({ preventScroll: true });
                show((hover && event.pointerType === 'mouse') || options.hidden);
            });
            function show(open) {
                options.hidden = !open;
                trigger.setAttribute('aria-expanded', String(open));
                if (open) {
                    const left = group.getBoundingClientRect().left;
                    const right = document.documentElement.clientWidth - options.offsetWidth - 4;
                    const { left: anchorLeft, top } = options.offsetParent.getBoundingClientRect();
                    options.style.left = `${Math.max(4, Math.min(left, right)) - anchorLeft}px`;
                    if (options.offsetParent !== group) {
                        options.style.top = `${trigger.getBoundingClientRect().bottom - top}px`;
                    }
                }
            }
            show(false);
            group.addEventListener('swe-close', () => show(false));
            group.append(trigger, options);
            if (hover) {
                group.addEventListener('pointerenter', event => {
                    if (event.pointerType === 'mouse') show(true);
                });
                group.addEventListener('pointerleave', () => {
                    if (!group.contains(document.activeElement)) show(false);
                });
            }
            group.addEventListener('focusout', event => {
                if (!group.contains(event.relatedTarget)) show(false);
            });
            group.addEventListener('keydown', event => {
                if (event.key === 'Escape' && !options.hidden) {
                    show(false);
                    trigger.focus();
                    event.stopPropagation();
                }
            });
            return { group, options, close: () => show(false) };
        }

        function dropdown(label, title, entries, apply) {
            const { group, options, close } = menu(label, title, true);
            for (const entry of entries) {
                options.append(formatButton(entry, entry[1], () => {
                    close();
                    apply(entry[0]);
                }));
            }
            return group;
        }

        function addFormattingButtons(toolbar, apply, inlineMore = false, inCell = false) {
            for (const entry of commonTools) {
                toolbar.append(formatButton(entry, entry[1], () => apply(entry[0])));
            }
            if (!isComment) {
                toolbar.append(dropdown('☷', 'Lists', lists, apply), dropdown('H', 'Headings', headings, apply));
            }
            const extras = inCell ? moreTools.filter(([tag]) => tag !== 'table') : moreTools;
            if (inlineMore) toolbar.append(...extras.map(entry => formatButton(entry, entry[1], () => apply(entry[0]))));
            else toolbar.append(dropdown('⋯', 'More formatting options', extras, apply));
        }

        function addSelectionToolbar(enabled) {
            if (!HTMLElement.prototype.showPopover) return;
            const popup = document.createElement('div');
            popup.className = 'swe-toolbar swe-selection';
            popup.setAttribute('popover', 'manual');
            popup.setAttribute('role', 'group');
            popup.setAttribute('aria-label', 'Format selected text');
            function apply(tag) {
                popup.hidePopover();
                run(tag);
            }
            addFormattingButtons(popup, apply);
            popup.addEventListener('beforetoggle', event => {
                if (event.newState === 'closed') {
                    for (const group of popup.querySelectorAll('.swe-dropdown')) {
                        group.dispatchEvent(new Event('swe-close'));
                    }
                }
            });
            field.after(popup);
            enabled.addEventListener('change', () => {
                if (!enabled.checked) popup.hidePopover();
            });

            function show(x, y) {
                if (!enabled.checked || document.activeElement !== field || field.selectionStart === field.selectionEnd
                    || field.matches(':disabled, [readonly]')) {
                    popup.hidePopover();
                    return;
                }
                popup.showPopover();
                const left = x - popup.offsetWidth / 2;
                popup.style.left = `${Math.max(4, Math.min(left, document.documentElement.clientWidth - popup.offsetWidth - 4))}px`;
                const above = y - popup.offsetHeight - 8;
                popup.style.top = `${Math.max(4, Math.min(above >= 4 ? above : y + 24, window.innerHeight - popup.offsetHeight - 4))}px`;
            }

            field.addEventListener('pointerdown', start => {
                popup.hidePopover();
                window.addEventListener('pointerup', end => {
                    if (start.pointerId !== end.pointerId) return;
                    requestAnimationFrame(() => {
                        const rect = field.getBoundingClientRect();
                        const x = Math.max(rect.left, Math.min((start.clientX + end.clientX) / 2, rect.right));
                        const y = Math.max(rect.top, Math.min(start.clientY, end.clientY));
                        show(x, y);
                    });
                }, { once: true });
            });
            field.addEventListener('keyup', event => {
                if (event.shiftKey || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a')) {
                    const rect = field.getBoundingClientRect();
                    show(rect.left + rect.width / 2, rect.top);
                } else if (field.selectionStart === field.selectionEnd) popup.hidePopover();
            });
            field.addEventListener('input', () => popup.hidePopover());
            for (const element of [field, popup]) {
                element.addEventListener('focusout', event => {
                    if (event.relatedTarget !== field && !popup.contains(event.relatedTarget)) popup.hidePopover();
                });
                element.addEventListener('keydown', event => {
                    if (event.key === 'Escape' && popup.matches(':popover-open')) {
                        popup.hidePopover();
                        field.focus();
                    }
                });
            }
            function hideOnScroll(event) {
                // The selection mirror and synced preview scroll independently of the field.
                if (event.target.contains(field)) popup.hidePopover();
            }
            popup.addEventListener('toggle', event => {
                if (event.newState === 'open') document.addEventListener('scroll', hideOnScroll, true);
                else document.removeEventListener('scroll', hideOnScroll, true);
            });
        }

        field.addEventListener('keydown', event => {
            if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.shiftKey || event.isComposing
                || field.matches(':disabled, [readonly]')) return;
            const tag = { b: 'b', i: 'i', u: 'u', k: 'url' }[event.key.toLowerCase()];
            if (!tag) return;
            event.preventDefault();
            if (!event.repeat) run(tag);
        });

        const toolbar = document.createElement('div');
        toolbar.className = 'swe-toolbar';
        toolbar.setAttribute('role', 'group');
        toolbar.setAttribute('aria-label', 'Text formatting');
        addFormattingButtons(toolbar, run, isDescription);

        const preview = document.createElement('div');
        preview.id = `swe-preview-${++previewCount}`;
        preview.className = 'swe-preview';
        preview.setAttribute('role', 'region');
        preview.setAttribute('aria-label', 'Local preview');
        preview.tabIndex = 0;
        preview.hidden = true;
        let rendered;
        let syncCheckbox;
        const synchronizedScroll = new WeakMap();

        function syncScroll(source, target) {
            if (preview.hidden || !syncCheckbox?.checked) return;
            const range = source.scrollHeight - source.clientHeight;
            const progress = range > 0 ? Math.max(0, Math.min(1, source.scrollTop / range)) : 0;
            target.scrollTo({ top: progress * (target.scrollHeight - target.clientHeight), behavior: 'instant' });
            // Scroll events arrive later, after the browser has rounded the assigned position.
            synchronizedScroll.set(source, source.scrollTop);
            synchronizedScroll.set(target, target.scrollTop);
        }

        function updatePreview() {
            if (preview.hidden) return;
            if (rendered !== field.value) {
                rendered = field.value;
                preview.replaceChildren(rendered.trim() ? renderPreview(rendered, kind) : 'Nothing to preview yet.');
            }
            syncScroll(field, preview);
        }

        function togglePreview(show) {
            preview.hidden = !show;
            previewButton.setAttribute('aria-expanded', String(show));
            if (show) updatePreview();
        }

        const previewButton = button('◉', 'Toggle local preview', () => togglePreview(preview.hidden));
        previewButton.setAttribute('aria-controls', preview.id);
        previewButton.setAttribute('aria-expanded', 'false');
        toolbar.append(previewButton);

        function setting(text, key, defaultValue = true) {
            const label = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = defaultValue;
            try {
                const saved = localStorage.getItem(key);
                if (saved !== null) input.checked = saved === 'true';
            } catch {
                // Keep the option available when browser storage is blocked.
            }
            input.addEventListener('change', () => {
                try {
                    localStorage.setItem(key, String(input.checked));
                } catch {
                    // The checkbox still controls the current page.
                }
            });
            label.append(input, text);
            return label;
        }

        const settings = menu('⚙', 'Editor settings', false);
        settings.options.classList.add('swe-settings');
        toolbar.append(settings.group);
        const auto = setting('Auto-select formatted blocks', 'swe-auto-select-blocks');
        const autoCheckbox = auto.firstElementChild;
        autoCheckbox.className = 'swe-auto-select';
        autoCheckbox.addEventListener('change', () => {
            for (const checkbox of document.querySelectorAll('.swe-auto-select')) {
                if (checkbox === autoCheckbox) continue;
                checkbox.checked = autoCheckbox.checked;
                checkbox.dispatchEvent(new Event('input'));
            }
        });
        addBlockSelection(field, kind, autoCheckbox);

        if (isDescription) {
            const sync = setting('Sync scroll', 'swe-description-sync-scroll');
            const floating = setting('Floating toolbar', 'swe-description-floating-toolbar');
            syncCheckbox = sync.firstElementChild;
            syncCheckbox.addEventListener('change', () => syncScroll(field, preview));
            settings.options.append(sync, floating);
            const help = makeLink('https://steamcommunity.com/comment/Recommendation/formattinghelp');
            help.textContent = '?';
            help.title = 'Formatting help';
            help.setAttribute('aria-label', 'Formatting help');
            toolbar.append(help);
            toolbar.addEventListener('scroll', () => {
                for (const group of toolbar.querySelectorAll('.swe-dropdown')) {
                    group.dispatchEvent(new Event('swe-close'));
                }
            });
            // Steam gives the description a single cell in its form grid.
            const editor = document.createElement('div');
            editor.className = 'swe-description';
            field.before(editor);
            editor.append(toolbar, field, status, preview);
            addSelectionToolbar(floating.firstElementChild);
            for (const [source, target] of [[field, preview], [preview, field]]) {
                source.addEventListener('scroll', () => {
                    if (source.scrollTop !== synchronizedScroll.get(source)) syncScroll(source, target);
                });
            }
        } else {
            field.before(toolbar);
            field.after(status, preview);
        }
        settings.options.append(auto);
        field.addEventListener('input', () => {
            status.textContent = '';
            updatePreview();
        });
        field.addEventListener('focus', updatePreview);
        field.form?.addEventListener('submit', () => togglePreview(false), true);
        field.form?.addEventListener('reset', () => togglePreview(false), true);
        if (!isDescription) {
            const submit = document.getElementById(field.id.replace(/_textarea$/, '_submit'));
            if (submit && submit !== field) submit.addEventListener('click', () => togglePreview(false));
        }
    }

    const style = document.createElement('style');
    style.textContent = `
        .swe-description { position: relative; min-width: 0; }
        .swe-description > textarea { display: block; box-sizing: border-box; width: 100%; resize: vertical; }
        .swe-description > .swe-toolbar { flex-wrap: nowrap; overflow-x: auto; margin-top: 0; }
        .swe-description > .swe-toolbar > * { flex-shrink: 0; }
        /* Anchor the menus outside the toolbar's horizontal scroll area. */
        .swe-description > .swe-toolbar > .swe-dropdown { position: static; }
        .swe-description > .swe-toolbar :focus-visible { outline-offset: -2px; }
        .swe-options.swe-settings:not([hidden]) { flex-direction: column; }
        .swe-settings > label { display: flex; align-items: center; gap: 6px; padding: 0 8px;
            min-height: 30px; border-radius: 2px; background: #101923; color: #c6d4df; font-size: 13px; cursor: pointer; }
        .swe-settings > label:hover, .swe-settings > label:has(input:checked) { background: #294155; color: #fff; }
        .swe-settings input { margin: 0; accent-color: #9bd6fb; cursor: pointer; }
        .swe-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 3px; margin: 4px 0 6px; }
        .swe-toolbar button, .swe-toolbar > a, .swe-dialog button {
            box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center;
            background: #101923; color: #c6d4df; border: 0; border-radius: 2px;
            padding: 0 5px; min-width: 24px; min-height: 30px; font: inherit; font-size: 13px;
            line-height: 1; cursor: pointer; text-decoration: none;
        }
        .swe-options:not([hidden]) { display: flex; flex-wrap: wrap; gap: 2px; }
        .swe-dropdown { position: relative; }
        .swe-options { position: absolute; z-index: 20; top: 100%; left: 0; padding: 3px;
            box-sizing: border-box; width: max-content; max-width: calc(100vw - 8px);
            border: 1px solid #536a7d; border-radius: 3px; background: #182331; }
        /* Keep the space between the trigger and the second row in the menu's hover area. */
        .swe-options:not(.swe-settings)::before { content: ''; position: absolute; inset-inline: -1px; bottom: 100%; height: 6px; }
        .swe-selection:not(:popover-open) { display: none; }
        .swe-selection:popover-open { position: fixed; inset: auto; margin: 0; padding: 4px;
            max-width: calc(100vw - 8px); box-sizing: border-box; border: 1px solid #536a7d;
            border-radius: 4px; background: #182331; gap: 2px; overflow: visible; }
        .swe-selection button { min-width: 24px; min-height: 26px; padding-inline: 4px; }
        .swe-toolbar > :is(a, button[aria-controls]) { color: #9bd6fb; }
        .swe-toolbar :is(button, a):hover, .swe-dialog button:hover,
        .swe-toolbar button[aria-expanded=true] { background: #294155; color: #fff; }
        @media (pointer: coarse) {
            .swe-toolbar :is(button, a) { min-width: 44px; min-height: 44px; }
        }
        .swe-toolbar :focus-visible, .swe-preview :focus-visible, .swe-dialog :focus-visible {
            outline: 2px solid #66c0f4; outline-offset: 2px;
        }
        .swe-preview a { color: #9bd6fb; }
        .swe-toolbar :is(.swe-b, .swe-i, .swe-u) { font-family: Georgia, serif; font-size: 17px; }
        .swe-toolbar .swe-b, .swe-toolbar .swe-h1 { font-weight: bold; }
        .swe-toolbar .swe-i { font-style: italic; }
        .swe-toolbar .swe-u { text-decoration: underline; }
        .swe-toolbar .swe-strike { text-decoration: line-through; }
        .swe-status:not(:empty) { margin: 5px 0; color: #ffce89; }
        .swe-preview {
            margin: 6px 0; padding: 9px 12px; background: #182331; border: 1px solid #536a7d;
            border-radius: 3px; color: #e4eef6; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5;
        }
        .swe-description > .swe-preview { max-height: 42vh; overflow: auto; }
        .swe-preview :is(h1, h2, h3) { color: #9bd6fb; margin: 4px 0; font-weight: 600; }
        .swe-preview h1 { font-size: 1.4em; }
        .swe-preview h2 { font-size: 1.25em; }
        .swe-preview h3 { font-size: 1.1em; }
        .swe-preview :is(ul, ol) { margin: 4px 0; padding-inline-start: 28px; }
        .swe-preview blockquote { margin: 6px 0; padding: 5px 10px; border-inline-start: 3px solid #536a7d; }
        .swe-preview cite { display: block; color: #a7bdd0; }
        .swe-preview pre { white-space: pre-wrap; background: #101923; padding: 8px; }
        .swe-preview img { max-width: 100%; height: auto; }
        .swe-preview table { border-collapse: collapse; }
        .swe-preview .swe-equal-cells { table-layout: fixed; width: 100%; }
        .swe-preview :is(th, td) { border: 1px solid #536a7d; padding: 4px 8px; }
        .swe-preview .swe-borderless :is(th, td) { border: 0; }
        .swe-preview .swe-spoiler { background: #000; color: #fff; cursor: text; }
        .swe-preview .swe-spoiler:not(:hover, :focus-within) > span { visibility: hidden; }
        .swe-block-overlay { position: fixed; z-index: 30; pointer-events: none; overflow: hidden; }
        .swe-block-mirror { position: absolute; inset: 0; box-sizing: border-box; overflow: hidden; color: transparent; }
        .swe-block-overlay span { position: absolute; background: #66c0f450; }
        .swe-dialog { box-sizing: border-box; width: min(390px, 94vw); color: #e4eef6; background: #182331;
            border: 1px solid #536a7d; border-radius: 5px; padding: 16px; }
        .swe-dialog::backdrop { background: #000a; }
        .swe-dialog h2 { color: inherit; font-size: 1.2em; margin: 0 0 10px; }
        .swe-dialog label:not([hidden]) { display: block; margin: 8px 0; }
        .swe-dialog :is(input:not([type=checkbox]), textarea) { box-sizing: border-box; display: block; width: 100%; margin-top: 4px;
            padding: 6px; border: 1px solid #536a7d; background: #101923; color: #e4eef6; }
        .swe-dialog textarea { resize: vertical; font: inherit; }
        .swe-dialog footer { display: flex; justify-content: flex-end; gap: 6px; }
        .swe-table-dialog { width: min(760px, 94vw); }
        .swe-table-dialog h2 { text-align: left; margin-bottom: 4px; }
        .swe-table-options { display: flex; flex-wrap: wrap; gap: 0 16px; font-size: 13px; }
        .swe-table-options input { vertical-align: middle; accent-color: #66c0f4; }
        .swe-cell-tools { margin: 4px 0 8px; }
        .swe-grid { max-height: 45vh; overflow: auto; border: 1px solid #405467; border-radius: 4px;
            scroll-padding: 36px 64px 0 0; }
        .swe-grid table { width: 100%; table-layout: fixed; border-spacing: 0; border-collapse: separate; }
        .swe-grid :is(th, td) { padding: 0; vertical-align: middle; }
        .swe-grid th, .swe-grid td:last-child { position: sticky; background: #223346; color: #b9d3e8;
            font-size: 12px; font-weight: normal; text-align: center; }
        .swe-grid th { top: 0; z-index: 1; height: 34px; }
        .swe-grid th:not(:last-child) { text-align: left; padding-left: 10px; line-height: 26px; }
        .swe-grid th:last-child { width: 64px; right: 0; z-index: 2; }
        .swe-grid td:last-child { right: 0; }
        .swe-grid td:not(:last-child) { background: #101923; border-right: 1px solid #405467; border-top: 1px solid #405467; }
        .swe-table-dialog .swe-grid textarea { height: auto; min-height: 0 !important; width: 100%;
            margin: 0; padding: 8px 10px; border: 0; border-radius: 0; font-size: 14px; line-height: 1.4;
            background: transparent; outline-offset: -2px; }
        .swe-grid .swe-grid-header td:not(:last-child) { background: #192c3e; }
        .swe-grid .swe-grid-header textarea { font-weight: bold; color: #c4e6ff; }
        .swe-grid button { min-height: 26px; background: transparent; margin-left: 4px; font-size: 16px; vertical-align: middle; }
        .swe-grid th button { float: right; margin-right: 4px; }
        .swe-grid button:enabled:hover { background: #67373c; color: #fff; }
        .swe-grid button:disabled { opacity: .35; cursor: default; }
        .swe-grid-actions { margin-top: 8px; gap: 6px; }
        .swe-table-dialog footer button, .swe-grid-actions button { padding-inline: 12px; }
        .swe-table-dialog footer button[type=submit] { background: #176aa3; color: white; }
        .swe-table-dialog footer button[type=submit]:hover { background: #2086c8; }
    `;
    document.addEventListener('pointerdown', event => {
        for (const options of document.querySelectorAll('.swe-options:not([hidden])')) {
            const group = options.parentElement;
            if (!group.contains(event.target)) group.dispatchEvent(new Event('swe-close'));
        }
    });
    const description = document.querySelector('#ItemEditText textarea[name="description"]');
    if (description) attach(description, 'description');

    const attachComment = field => {
        const isDiscussion = field.matches(newTopicField) || field.closest(discussionThread);
        attach(field, isDiscussion ? 'discussion' : 'comment');
    };
    document.querySelectorAll(commentFields).forEach(attachComment);
    new MutationObserver(records => {
        for (const record of records) {
            for (const node of record.addedNodes) {
                if (!(node instanceof Element)) continue;
                if (node.matches(commentFields)) attachComment(node);
                node.querySelectorAll(commentFields).forEach(attachComment);
            }
        }
    }).observe(document.body, { childList: true, subtree: true });
})();
