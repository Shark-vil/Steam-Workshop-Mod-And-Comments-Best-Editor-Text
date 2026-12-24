// ==UserScript==
// @name         Steam Workshop Editor Tools
// @namespace    steam-workshop-editor-tools
// @version      1.8.0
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

    const inline = { b: 'strong', i: 'em', u: 'u', strike: 's', spoiler: 'details', url: 'a' };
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
    let previewCount = 0;
    let linkDialog;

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
        const tokens = /\[(noparse|code|img|url)\]([\s\S]*?)\[\/\1\]|\[(\/?)(\*|[a-z][a-z0-9]*)(?:[= ]([^\]\n]*))?\]/gi;
        let end = 0;
        let afterBlock = false;

        for (const match of value.matchAll(tokens)) {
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
            if (tag === 'spoiler') {
                element.className = 'swe-spoiler';
                const summary = document.createElement('summary');
                summary.textContent = 'Spoiler';
                element.append(summary);
            }
            if (tag === 'quote' && argument) {
                const author = document.createElement('cite');
                author.textContent = `Originally posted by ${argument}`;
                element.append(author);
            }
            if (tag === 'table' && /(?:^|\s)noborder=1(?:\s|$)/i.test(argument ?? '')) element.classList.add('swe-borderless');
            if (tag === 'table' && /(?:^|\s)equalcells=1(?:\s|$)/i.test(argument ?? '')) element.classList.add('swe-equal-cells');
            node.append(element);
            stack.push({ tag, node: element });
        }

        const tail = value.slice(end);
        appendText(stack.at(-1).node, afterBlock ? tail.replace(/^\n/, '') : tail, !stack.some(entry => entry.tag === 'url'));
        return output;
    }

    function selection(field) {
        const { selectionStart: start, selectionEnd: end, selectionDirection: direction, value } = field;
        return { start, end, direction, text: value.slice(start, end) };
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

        function edit(range, replacement, selectFrom, selectTo = selectFrom) {
            if (field.matches(':disabled, [readonly]')) return false;
            const length = field.value.length - (range.end - range.start) + replacement.length;
            if (field.maxLength >= 0 && length > field.maxLength && length > field.value.length) {
                status.textContent = `This edit would exceed Steam’s ${field.maxLength}-character limit.`;
                status.scrollIntoView({ block: 'nearest' });
                return false;
            }

            status.textContent = '';
            const scroll = field.scrollTop;
            field.focus({ preventScroll: true });
            field.setSelectionRange(range.start, range.end);
            // insertText uses the textarea’s native undo history where supported.
            if (!document.execCommand(replacement ? 'insertText' : 'delete', false, replacement)) {
                field.setRangeText(replacement, range.start, range.end);
                field.dispatchEvent(new Event('input', { bubbles: true }));
            }
            field.setSelectionRange(range.start + selectFrom, range.start + selectTo, range.direction);
            field.scrollTop = scroll;
            if (!isDescription) field.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
            return true;
        }

        function wrap(tag) {
            const range = selection(field);
            const open = `[${tag}]`;
            const close = `[/${tag}]`;
            const lower = range.text.toLowerCase();
            const isList = tag === 'list' || tag === 'olist';
            const stripItems = text => isList ? text.replace(/^\n|\n$/g, '').replace(/^[ \t]*\[\*\][ \t]?/gim, '') : text;
            let content;
            if (lower.startsWith(open) && lower.endsWith(close) && lower.indexOf(close) === lower.length - close.length) {
                content = stripItems(range.text.slice(open.length, -close.length));
            } else if (range.start >= open.length && !lower.includes(close)
                && field.value.slice(range.start - open.length, range.start).toLowerCase() === open
                && field.value.slice(range.end, range.end + close.length).toLowerCase() === close) {
                content = stripItems(range.text);
                range.start -= open.length;
                range.end += close.length;
            }
            if (content !== undefined) {
                edit(range, content, 0, content.length);
                return;
            }

            if (isList) {
                const before = range.start && field.value[range.start - 1] !== '\n' ? '\n' : '';
                const after = range.end < field.value.length && field.value[range.end] !== '\n' ? '\n' : '';
                const lines = range.text.split('\n').map(line => line.replace(/^\s*(?:\[\*\][ \t]*|[-*•]\s+|\d+[.)]\s+)/, ''));
                const items = `\n${lines.map(line => `[*] ${line}`).join('\n')}\n`;
                const replacement = `${before}${open}${items}${close}${after}`;
                const caret = before.length + open.length + '\n[*] '.length;
                edit(range, replacement, range.text ? before.length : caret,
                    range.text ? replacement.length - after.length : caret);
                return;
            }

            edit(range, open + range.text + close, open.length, open.length + range.text.length);
        }

        function insertLink(image = false) {
            if (field.matches(':disabled, [readonly]')) return;
            const range = selection(field);
            if (!linkDialog) {
                linkDialog = document.createElement('dialog');
                linkDialog.className = 'swe-dialog';
                linkDialog.setAttribute('aria-labelledby', 'swe-link-title');
                linkDialog.innerHTML = `
                    <form method="dialog">
                        <h2 id="swe-link-title"></h2>
                        <label>URL <input name="url" type="text" inputmode="url" required autofocus></label>
                        <label>Link text <input name="label" type="text"></label>
                        <div><button type="button">Cancel</button><button type="submit">Insert</button></div>
                    </form>`;
                document.body.append(linkDialog);
            }

            const form = linkDialog.querySelector('form');
            const urlInput = form.elements.url;
            const labelInput = form.elements.label;
            const selectedURL = webURL(range.text);
            linkDialog.querySelector('h2').textContent = image ? 'Insert image' : 'Insert link';
            urlInput.value = selectedURL ? range.text.trim() : '';
            urlInput.setCustomValidity('');
            urlInput.oninput = () => urlInput.setCustomValidity('');
            labelInput.value = image || selectedURL ? '' : range.text;
            labelInput.parentElement.hidden = image;
            form.querySelector('[type=button]').onclick = () => linkDialog.close();
            linkDialog.onclose = () => field.focus({ preventScroll: true });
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
                const open = `[url=${address}]`;
                const replacement = image ? `[img]${address}[/img]` : `${open}${label}[/url]`;
                linkDialog.close();
                edit(range, replacement, image ? 0 : open.length, image ? replacement.length : open.length + label.length);
            };
            linkDialog.showModal();
            urlInput.select();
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
            url: () => insertLink(), img: () => insertLink(true),
            hr: () => {
                const range = selection(field);
                range.start = range.end;
                const rule = '[hr][/hr]';
                edit(range, rule, rule.length);
            },
            table: () => {
                const range = selection(field);
                const open = '[table]\n[tr][th]';
                edit(range, `${open}${range.text}[/th][th][/th][/tr]\n[tr][td][/td][td][/td][/tr]\n[/table]`,
                    open.length, open.length + range.text.length);
            },
        };
        const run = tag => Object.hasOwn(actions, tag) ? actions[tag]() : wrap(tag);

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
            document.addEventListener('pointerdown', event => {
                if (!options.hidden && !group.contains(event.target)) show(false);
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

        function addFormattingButtons(toolbar, apply, inlineMore = false) {
            for (const entry of commonTools) {
                toolbar.append(formatButton(entry, entry[1], () => apply(entry[0])));
            }
            if (!isComment) {
                toolbar.append(dropdown('☷', 'Lists', lists, apply), dropdown('H', 'Headings', headings, apply));
            }
            if (inlineMore) toolbar.append(...moreTools.map(entry => formatButton(entry, entry[1], () => apply(entry[0]))));
            else toolbar.append(dropdown('⋯', 'More formatting options', moreTools, apply));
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
            const hide = () => popup.hidePopover();
            popup.addEventListener('toggle', event => {
                if (event.newState === 'open') document.addEventListener('scroll', hide, { capture: true, once: true });
                else document.removeEventListener('scroll', hide, true);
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

        if (isDescription) {
            function setting(text, key) {
                const label = document.createElement('label');
                const input = document.createElement('input');
                input.type = 'checkbox';
                input.checked = true;
                try {
                    input.checked = localStorage.getItem(key) !== 'false';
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
            const sync = setting('Sync scroll', 'swe-description-sync-scroll');
            const floating = setting('Floating toolbar', 'swe-description-floating-toolbar');
            syncCheckbox = sync.firstElementChild;
            syncCheckbox.addEventListener('change', () => syncScroll(field, preview));
            settings.options.append(sync, floating);
            const help = makeLink('https://steamcommunity.com/comment/Recommendation/formattinghelp');
            help.textContent = '?';
            help.title = 'Formatting help';
            help.setAttribute('aria-label', 'Formatting help');
            toolbar.append(help, settings.group);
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
        .swe-spoiler { display: inline-block; background: #0e1620; padding: 0 5px; }
        .swe-spoiler summary { cursor: pointer; }
        .swe-dialog { box-sizing: border-box; width: min(390px, 94vw); color: #e4eef6; background: #182331;
            border: 1px solid #536a7d; border-radius: 5px; padding: 16px; }
        .swe-dialog::backdrop { background: #000a; }
        .swe-dialog h2 { color: inherit; font-size: 1.2em; margin: 0 0 10px; }
        .swe-dialog label:not([hidden]) { display: block; margin: 8px 0; }
        .swe-dialog input { box-sizing: border-box; display: block; width: 100%; margin-top: 4px;
            padding: 6px; border: 1px solid #536a7d; background: #101923; color: #e4eef6; }
        .swe-dialog form > div { display: flex; justify-content: flex-end; gap: 6px; }
    `;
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
