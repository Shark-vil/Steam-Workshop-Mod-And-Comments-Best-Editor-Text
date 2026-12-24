const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'steam-workshop-editor.user.js'), 'utf8');
const { blockAt, formatBlocks, tableRows } = runInNewContext(
    source.replace("    const style = document.createElement('style');",
        '    return { blockAt, formatBlocks, tableRows };\n$&'),
    { URL },
);

test('selects the innermost supported BBCode block and skips literal markup', () => {
    const value = '[quote=Steam][i]inner[/i] [noparse][b]literal[/b][/noparse][/quote]';
    const blocks = formatBlocks(value, 'discussion');
    for (const [text, tag] of [['inner', 'i'], ['literal', 'noparse'], ['Steam', 'quote']]) {
        const start = value.indexOf(text);
        assert.equal(blockAt(blocks, start, start + text.length).tag, tag);
    }
    assert.equal(formatBlocks(value, 'comment').map(block => block.tag).join(), 'i,noparse');
});

test('reads table cells with nested formatting and detects text outside cells', () => {
    const table = '[table] [tr] [th][b]Header[/b][/th] [th]Two[/th] [/tr]\n[tr][td]Data[/td][/tr] [/table]';
    const blocks = formatBlocks(table, 'description');
    const outer = blockAt(blocks, 0, table.length, 'table');
    const rows = tableRows(table, blocks, outer);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].length, 2);
    assert.equal(table.slice(rows[0][0].from, rows[0][0].to), '[b]Header[/b]');
    assert.equal(blockAt(blocks, table.indexOf('Data'), table.indexOf('Data')).tag, 'table');

    const invalid = table.replace(' [/tr]', ' outside [/tr]');
    const badBlocks = formatBlocks(invalid, 'description');
    assert.equal(tableRows(invalid, badBlocks, blockAt(badBlocks, 0, invalid.length, 'table')), null);
});
