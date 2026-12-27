'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const LZString = require('../vendor/lz-string.min.js');
const State = require('../state.js');

test('empty checklist and note encode to empty hash', () => {
  assert.equal(State.encodeState(State.createEmptyState('checklist')), '');
  assert.equal(State.encodeState(State.createEmptyState('note')), '');
  assert.equal(
    State.encodeState({
      mode: 'checklist',
      title: '   ',
      items: [{ id: '1', done: true, text: '   ' }],
      body: ''
    }),
    ''
  );
});

test('checklist round-trips losslessly including order, done flags, and empty row pruning', () => {
  const original = {
    mode: 'checklist',
    title: 'Groceries & Errands',
    items: [
      State.createItem('Oat milk', true),
      State.createItem('', false),
      State.createItem('Coffee beans (whole)', false),
      State.createItem('Pick up parcel #42', true)
    ],
    body: ''
  };

  const hash = State.encodeState(original);
  assert.ok(hash.startsWith('v1.'));
  assert.ok(!hash.includes(' '));

  const decoded = State.decodeHash('#' + hash);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.empty, false);
  assert.equal(decoded.state.mode, 'checklist');
  assert.equal(decoded.state.title, 'Groceries & Errands');
  assert.deepEqual(
    decoded.state.items.map((it) => ({ done: it.done, text: it.text })),
    [
      { done: true, text: 'Oat milk' },
      { done: false, text: 'Coffee beans (whole)' },
      { done: true, text: 'Pick up parcel #42' }
    ]
  );
});

test('note round-trips losslessly with unicode, emoji, CJK, RTL, and URL-special chars', () => {
  const body = [
    'Line 1 with #hash ?query=1&b=2 %20 +plus $dollar =eq /slash',
    'Emoji: ✅ 🚀 📝 Café — naïve',
    '日本語メモ / 한국어 / مرحبا بالعالم',
    '    preserved indentation'
  ].join('\n');

  const hash = State.encodeState({
    mode: 'note',
    title: 'Unicode Test ✨',
    items: [],
    body
  });

  const decoded = State.decodeHash(hash);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.state.mode, 'note');
  assert.equal(decoded.state.title, 'Unicode Test ✨');
  assert.equal(decoded.state.body, body);
});

test('hash decoding accepts plus-as-space mangling from chat apps', () => {
  const hash = State.encodeState(State.createSampleState('checklist'));
  const mangled = hash.replace(/\+/g, ' ');
  const decoded = State.decodeHash('#' + mangled);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.state.title, 'Weekend Trip Checklist');
});

test('empty hash decodes cleanly as empty state', () => {
  for (const input of ['', '#', '   ', ' # ']) {
    const res = State.decodeHash(input);
    assert.equal(res.ok, true);
    assert.equal(res.empty, true);
    assert.equal(res.state.mode, 'checklist');
    assert.equal(res.state.items.length, 1);
  }
});

test('corrupted, unsupported, and oversized hashes fail gracefully without throwing', () => {
  const badPrefix = State.decodeHash('#abc123');
  assert.equal(badPrefix.ok, false);
  assert.equal(badPrefix.error, 'corrupted');

  const futureVersion = State.decodeHash('#v2.N4IgLgngDgpiBcIYA');
  assert.equal(futureVersion.ok, false);
  assert.equal(futureVersion.error, 'unsupported_version');

  const truncated = State.decodeHash('#' + State.encodeState(State.createSampleState('note')).slice(0, 18));
  assert.equal(truncated.ok, false);
  assert.ok(['corrupted', 'invalid_payload'].includes(truncated.error));

  const badChars = State.decodeHash('#v1.abc!@#');
  assert.equal(badChars.ok, false);
  assert.equal(badChars.error, 'corrupted');

  const oversized = State.decodeHash('#v1.' + 'A'.repeat(State.MAX_HASH_CHARS + 1));
  assert.equal(oversized.ok, false);
  assert.equal(oversized.error, 'too_large');
});

test('valid LZString payload with invalid JSON or schema fails safely', () => {
  const notJson = 'v1.' + LZString.compressToEncodedURIComponent('{broken');
  assert.equal(State.decodeHash(notJson).error, 'invalid_payload');

  const arrayPayload = 'v1.' + LZString.compressToEncodedURIComponent('[1,2,3]');
  assert.equal(State.decodeHash(arrayPayload).error, 'invalid_payload');

  const unknownMode = 'v1.' + LZString.compressToEncodedURIComponent(JSON.stringify({ m: 'x' }));
  assert.equal(State.decodeHash(unknownMode).error, 'invalid_payload');

  const protoPayload =
    'v1.' +
    LZString.compressToEncodedURIComponent('{"m":"n","t":"safe","__proto__":{"polluted":true}}');
  const res = State.decodeHash(protoPayload);
  assert.equal(res.ok, true);
  assert.equal(({}).polluted, undefined);
  assert.equal(res.state.title, 'safe');
});

test('compact payload omits empty fields and stores active mode only', () => {
  const payload = State.toCompactPayload({
    mode: 'note',
    title: '',
    items: [State.createItem('ignored', true)],
    body: 'hello'
  });
  assert.deepEqual(payload, { m: 'n', b: 'hello' });

  const listPayload = State.toCompactPayload({
    mode: 'checklist',
    title: 'List',
    items: [State.createItem('One', false), State.createItem('Two', true)],
    body: 'ignored'
  });
  assert.deepEqual(listPayload, {
    m: 'c',
    t: 'List',
    i: [
      [0, 'One'],
      [1, 'Two']
    ]
  });
});

test('mode conversion round-trips checklist <-> note and parses bullets/numbers/tasks', () => {
  const checklist = {
    mode: 'checklist',
    title: 'Tasks',
    items: [State.createItem('Buy milk', true), State.createItem('Walk dog', false)],
    body: ''
  };

  const asNote = State.switchMode(checklist, 'note');
  assert.equal(asNote.mode, 'note');
  assert.equal(asNote.body, '- [x] Buy milk\n- [ ] Walk dog');

  const back = State.switchMode(asNote, 'checklist');
  assert.equal(back.mode, 'checklist');
  assert.deepEqual(
    back.items.map((it) => ({ done: it.done, text: it.text })),
    [
      { done: true, text: 'Buy milk' },
      { done: false, text: 'Walk dog' }
    ]
  );

  const pasted = State.parseChecklistLines(
    '1. First item\n* Second item\n- [X] Done item\n\nPlain fourth item'
  );
  assert.deepEqual(pasted, [
    { done: false, text: 'First item' },
    { done: false, text: 'Second item' },
    { done: true, text: 'Done item' },
    { done: false, text: 'Plain fourth item' }
  ]);
});

test('compression stats report thresholds and real savings on repetitive notes', () => {
  const emptyStats = State.getCompressionStats(State.createEmptyState('checklist'), '', 'https://example.com/');
  assert.equal(emptyStats.empty, true);
  assert.equal(emptyStats.level, 'safe');

  const bigNote = {
    mode: 'note',
    title: 'Repeated log',
    items: [],
    body: 'Deploy checklist item verified on staging environment.\n'.repeat(80)
  };
  const hash = State.encodeState(bigNote);
  const stats = State.getCompressionStats(bigNote, hash, 'https://example.com/');
  assert.ok(stats.rawBytes > stats.hashChars);
  assert.ok(stats.savedPercent > 50);

  const longStats = State.getCompressionStats(bigNote, 'v1.' + 'a'.repeat(2100), 'https://example.com/');
  assert.equal(longStats.level, 'long');

  const veryLongStats = State.getCompressionStats(bigNote, 'v1.' + 'a'.repeat(8100), 'https://example.com/');
  assert.equal(veryLongStats.level, 'very_long');
});

test('exports and counters match document state', () => {
  const list = State.createSampleState('checklist');
  assert.deepEqual(State.countChecklistStats(list.items), {
    total: 5,
    completed: 2,
    remaining: 3,
    percent: 40
  });
  assert.ok(State.stateToMarkdown(list).startsWith('# Weekend Trip Checklist\n\n- [x] '));
  assert.ok(State.stateToPlainText(list).startsWith('Weekend Trip Checklist\n\n[x] '));

  assert.deepEqual(State.countNoteStats('One two\nthree four'), {
    words: 4,
    chars: 18,
    lines: 2
  });
  assert.deepEqual(State.countNoteStats(''), { words: 0, chars: 0, lines: 0 });
});
