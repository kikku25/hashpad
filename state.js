(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./vendor/lz-string.min.js'));
  } else {
    root.HashpadState = factory(root.LZString);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (LZString) {
  'use strict';

  var HASH_PREFIX = 'v1.';
  var MAX_HASH_CHARS = 100000;
  var MAX_DECODED_CHARS = 500000;
  var MAX_ITEMS = 5000;
  var WARN_URL_CHARS = 2000;
  var DANGER_URL_CHARS = 8000;
  var URI_SAFE_RE = /^[A-Za-z0-9+\-$ ]+$/;
  var VERSION_PREFIX_RE = /^v(\d+)\./;
  var TASK_LINE_RE = /^[-*+]\s+\[([ xX])\](?:\s+(.*))?$/;
  var BULLET_LINE_RE = /^[-*+]\s+(.*)$/;
  var ORDERED_LINE_RE = /^\d+[.)]\s+(.*)$/;

  var idCounter = 0;

  function createId() {
    idCounter += 1;
    return 'i' + idCounter.toString(36) + '-' + Date.now().toString(36);
  }

  function createItem(text, done) {
    return {
      id: createId(),
      done: Boolean(done),
      text: typeof text === 'string' ? text : ''
    };
  }

  function createEmptyState(mode) {
    var safeMode = mode === 'note' ? 'note' : 'checklist';
    return {
      mode: safeMode,
      title: '',
      items: safeMode === 'checklist' ? [createItem('', false)] : [],
      body: ''
    };
  }

  function createSampleState(mode) {
    if (mode === 'note') {
      return {
        mode: 'note',
        title: 'Weekend Cabin Plan',
        items: [],
        body: [
          'Arrive Friday around **6:00 PM**. Keybox code is in the invite email.',
          '',
          '## Bring',
          '- [ ] Coffee beans + hand grinder',
          '- [ ] Headlamp and spare batteries',
          '- [x] Book the trail permit',
          '',
          '> This entire note lives inside the URL hash — edit anything and share the new link.'
        ].join('\n')
      };
    }

    return {
      mode: 'checklist',
      title: 'Weekend Trip Checklist',
      items: [
        createItem('Pack rain jacket and trail shoes', true),
        createItem('Download offline maps', true),
        createItem('Charge power bank', false),
        createItem('Pick up coffee beans and snacks', false),
        createItem('Share this link with Alex', false)
      ],
      body: ''
    };
  }

  function normalizeState(state) {
    var mode = state && state.mode === 'note' ? 'note' : 'checklist';
    var title = state && typeof state.title === 'string' ? state.title : '';
    var body = state && typeof state.body === 'string' ? state.body : '';
    var items = [];

    if (state && Array.isArray(state.items)) {
      for (var i = 0; i < state.items.length && i < MAX_ITEMS; i++) {
        var entry = state.items[i];
        if (entry && typeof entry === 'object') {
          items.push({
            id: typeof entry.id === 'string' && entry.id ? entry.id : createId(),
            done: Boolean(entry.done),
            text: typeof entry.text === 'string' ? entry.text : ''
          });
        }
      }
    }

    return { mode: mode, title: title, items: items, body: body };
  }

  function isStateEmpty(state) {
    var s = normalizeState(state);
    if (s.title.trim() !== '') {
      return false;
    }
    if (s.mode === 'note') {
      return s.body.trim() === '';
    }
    return s.items.every(function (item) {
      return item.text.trim() === '';
    });
  }

  function toCompactPayload(state) {
    var s = normalizeState(state);
    if (s.mode === 'note') {
      var notePayload = { m: 'n' };
      if (s.title !== '') notePayload.t = s.title;
      if (s.body !== '') notePayload.b = s.body;
      return notePayload;
    }

    var compactItems = [];
    for (var i = 0; i < s.items.length; i++) {
      var item = s.items[i];
      if (item.text.trim() !== '') {
        compactItems.push([item.done ? 1 : 0, item.text]);
      }
    }

    var checklistPayload = { m: 'c' };
    if (s.title !== '') checklistPayload.t = s.title;
    if (compactItems.length > 0) checklistPayload.i = compactItems;
    return checklistPayload;
  }

  function utf8ByteLength(str) {
    if (typeof TextEncoder === 'function') {
      return new TextEncoder().encode(str).length;
    }
    return unescape(encodeURIComponent(str)).length;
  }

  function encodeState(state) {
    if (!LZString || typeof LZString.compressToEncodedURIComponent !== 'function') {
      throw new Error('LZString library is not loaded.');
    }
    if (isStateEmpty(state)) {
      return '';
    }
    var json = JSON.stringify(toCompactPayload(state));
    var compressed = LZString.compressToEncodedURIComponent(json);
    return HASH_PREFIX + compressed;
  }

  function fail(error, message, rawHash) {
    return {
      ok: false,
      empty: false,
      error: error,
      message: message,
      state: createEmptyState('checklist'),
      rawHash: rawHash
    };
  }

  function decodeHash(rawHash) {
    if (!LZString || typeof LZString.decompressFromEncodedURIComponent !== 'function') {
      throw new Error('LZString library is not loaded.');
    }

    var raw = typeof rawHash === 'string' ? rawHash.trim() : '';
    if (raw.charAt(0) === '#') {
      raw = raw.slice(1);
    }
    if (raw === '') {
      return { ok: true, empty: true, state: createEmptyState('checklist') };
    }
    if (raw.length > MAX_HASH_CHARS) {
      return fail(
        'too_large',
        'This link is too large to decode safely. Showing a blank pad without overwriting your URL.',
        raw
      );
    }

    var versionMatch = VERSION_PREFIX_RE.exec(raw);
    if (!raw.startsWith(HASH_PREFIX)) {
      if (versionMatch) {
        return fail(
          'unsupported_version',
          'This link uses format v' + versionMatch[1] + ', which this version cannot read.',
          raw
        );
      }
      return fail(
        'corrupted',
        'This link is missing a valid Hashpad prefix or was cut off. Your URL was left unchanged.',
        raw
      );
    }

    var compressed = raw.slice(HASH_PREFIX.length);
    if (!compressed || !URI_SAFE_RE.test(compressed)) {
      return fail(
        'corrupted',
        'This link contains invalid characters or appears truncated. Your URL was left unchanged.',
        raw
      );
    }

    var json;
    try {
      json = LZString.decompressFromEncodedURIComponent(compressed);
    } catch (_err) {
      return fail(
        'corrupted',
        'Could not decompress this link. It may have been truncated while sharing.',
        raw
      );
    }

    if (typeof json !== 'string' || json === '' || json.length > MAX_DECODED_CHARS) {
      return fail(
        'corrupted',
        'This link appears incomplete or corrupted. Your URL was left unchanged.',
        raw
      );
    }

    var parsed;
    try {
      parsed = JSON.parse(json);
    } catch (_err) {
      return fail(
        'invalid_payload',
        'This link decoded to unreadable data. It may have been truncated while sharing.',
        raw
      );
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fail(
        'invalid_payload',
        'This link does not contain a valid note or checklist.',
        raw
      );
    }

    if (parsed.m !== 'c' && parsed.m !== 'n') {
      return fail(
        'invalid_payload',
        'This link specifies an unknown document mode.',
        raw
      );
    }

    var title = typeof parsed.t === 'string' ? parsed.t : '';
    if (parsed.m === 'n') {
      return {
        ok: true,
        empty: false,
        state: {
          mode: 'note',
          title: title,
          items: [],
          body: typeof parsed.b === 'string' ? parsed.b : ''
        }
      };
    }

    var items = [];
    if (Array.isArray(parsed.i)) {
      for (var i = 0; i < parsed.i.length && i < MAX_ITEMS; i++) {
        var tuple = parsed.i[i];
        if (Array.isArray(tuple) && tuple.length >= 2 && typeof tuple[1] === 'string') {
          items.push(createItem(tuple[1], Boolean(tuple[0])));
        } else if (tuple && typeof tuple === 'object' && typeof tuple.text === 'string') {
          items.push(createItem(tuple.text, Boolean(tuple.done)));
        }
      }
    }
    if (items.length === 0) {
      items.push(createItem('', false));
    }

    return {
      ok: true,
      empty: false,
      state: {
        mode: 'checklist',
        title: title,
        items: items,
        body: ''
      }
    };
  }

  function getCompressionStats(state, hash, baseUrl) {
    var safeHash = typeof hash === 'string' ? hash : '';
    var safeBase = typeof baseUrl === 'string' ? baseUrl : '';
    var fullUrlChars = safeHash ? safeBase.length + 1 + safeHash.length : safeBase.length;

    if (!safeHash) {
      return {
        empty: true,
        rawBytes: 0,
        hashChars: 0,
        fullUrlChars: fullUrlChars,
        savedBytes: 0,
        savedPercent: 0,
        level: 'safe'
      };
    }

    var rawJson = JSON.stringify(toCompactPayload(state));
    var rawBytes = utf8ByteLength(rawJson);
    var hashChars = safeHash.length;
    var savedBytes = rawBytes - hashChars;
    var savedPercent = rawBytes > 0 ? Math.round((savedBytes / rawBytes) * 100) : 0;

    var level = 'safe';
    if (fullUrlChars >= DANGER_URL_CHARS) {
      level = 'very_long';
    } else if (fullUrlChars >= WARN_URL_CHARS) {
      level = 'long';
    }

    return {
      empty: false,
      rawBytes: rawBytes,
      hashChars: hashChars,
      fullUrlChars: fullUrlChars,
      savedBytes: savedBytes,
      savedPercent: savedPercent,
      level: level
    };
  }

  function checklistToNoteText(items) {
    if (!Array.isArray(items)) return '';
    var lines = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item && typeof item.text === 'string' && item.text.trim() !== '') {
        lines.push((item.done ? '- [x] ' : '- [ ] ') + item.text);
      }
    }
    return lines.join('\n');
  }

  function parseChecklistLines(text) {
    if (typeof text !== 'string') return [];
    var rawLines = text.split(/\r?\n/);
    var parsed = [];

    for (var i = 0; i < rawLines.length && parsed.length < MAX_ITEMS; i++) {
      var line = rawLines[i].trim();
      if (!line) continue;

      var taskMatch = TASK_LINE_RE.exec(line);
      if (taskMatch) {
        var taskText = (taskMatch[2] || '').trim();
        if (taskText) {
          parsed.push({
            done: taskMatch[1].toLowerCase() === 'x',
            text: taskText
          });
        }
        continue;
      }

      var bulletMatch = BULLET_LINE_RE.exec(line);
      if (bulletMatch) {
        var bulletText = bulletMatch[1].trim();
        if (bulletText) parsed.push({ done: false, text: bulletText });
        continue;
      }

      var orderedMatch = ORDERED_LINE_RE.exec(line);
      if (orderedMatch) {
        var orderedText = orderedMatch[1].trim();
        if (orderedText) parsed.push({ done: false, text: orderedText });
        continue;
      }

      parsed.push({ done: false, text: line });
    }

    return parsed;
  }

  function noteTextToChecklist(text) {
    var parsed = parseChecklistLines(text);
    if (parsed.length === 0) {
      return [createItem('', false)];
    }
    return parsed.map(function (entry) {
      return createItem(entry.text, entry.done);
    });
  }

  function switchMode(state, nextMode) {
    var s = normalizeState(state);
    var target = nextMode === 'note' ? 'note' : 'checklist';
    if (s.mode === target) {
      return s;
    }
    if (target === 'note') {
      return {
        mode: 'note',
        title: s.title,
        items: [],
        body: checklistToNoteText(s.items)
      };
    }
    return {
      mode: 'checklist',
      title: s.title,
      items: noteTextToChecklist(s.body),
      body: ''
    };
  }

  function stateToMarkdown(state) {
    var s = normalizeState(state);
    var parts = [];
    if (s.title.trim() !== '') {
      parts.push('# ' + s.title.trim());
    }
    if (s.mode === 'note') {
      if (s.body.trim() !== '') {
        parts.push(s.body);
      }
    } else {
      var listText = checklistToNoteText(s.items);
      if (listText) {
        parts.push(listText);
      }
    }
    return parts.join('\n\n');
  }

  function stateToPlainText(state) {
    var s = normalizeState(state);
    var parts = [];
    if (s.title.trim() !== '') {
      parts.push(s.title.trim());
    }
    if (s.mode === 'note') {
      if (s.body.trim() !== '') {
        parts.push(s.body);
      }
    } else {
      var lines = [];
      for (var i = 0; i < s.items.length; i++) {
        var item = s.items[i];
        if (item.text.trim() !== '') {
          lines.push((item.done ? '[x] ' : '[ ] ') + item.text);
        }
      }
      if (lines.length > 0) {
        parts.push(lines.join('\n'));
      }
    }
    return parts.join('\n\n');
  }

  function countChecklistStats(items) {
    var total = 0;
    var completed = 0;
    if (Array.isArray(items)) {
      for (var i = 0; i < items.length; i++) {
        if (items[i] && typeof items[i].text === 'string' && items[i].text.trim() !== '') {
          total += 1;
          if (items[i].done) completed += 1;
        }
      }
    }
    return {
      total: total,
      completed: completed,
      remaining: total - completed,
      percent: total > 0 ? Math.round((completed / total) * 100) : 0
    };
  }

  function countNoteStats(text) {
    var s = typeof text === 'string' ? text : '';
    var trimmed = s.trim();
    return {
      words: trimmed ? trimmed.split(/\s+/).length : 0,
      chars: s.length,
      lines: s ? s.split(/\r?\n/).length : 0
    };
  }

  return {
    HASH_PREFIX: HASH_PREFIX,
    MAX_HASH_CHARS: MAX_HASH_CHARS,
    MAX_DECODED_CHARS: MAX_DECODED_CHARS,
    MAX_ITEMS: MAX_ITEMS,
    WARN_URL_CHARS: WARN_URL_CHARS,
    DANGER_URL_CHARS: DANGER_URL_CHARS,
    createId: createId,
    createItem: createItem,
    createEmptyState: createEmptyState,
    createSampleState: createSampleState,
    normalizeState: normalizeState,
    isStateEmpty: isStateEmpty,
    toCompactPayload: toCompactPayload,
    encodeState: encodeState,
    decodeHash: decodeHash,
    getCompressionStats: getCompressionStats,
    checklistToNoteText: checklistToNoteText,
    parseChecklistLines: parseChecklistLines,
    noteTextToChecklist: noteTextToChecklist,
    switchMode: switchMode,
    stateToMarkdown: stateToMarkdown,
    stateToPlainText: stateToPlainText,
    countChecklistStats: countChecklistStats,
    countNoteStats: countNoteStats
  };
});
