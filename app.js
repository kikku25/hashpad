(function () {
  'use strict';

  var State = window.HashpadState;
  var Markdown = window.HashpadMarkdown;
  var THEME_KEY = 'hashpad-theme';
  var DEBOUNCE_MS = 140;

  var dom = {
    brandLink: document.getElementById('brandLink'),
    modeChecklistBtn: document.getElementById('modeChecklistBtn'),
    modeNoteBtn: document.getElementById('modeNoteBtn'),
    themeBtn: document.getElementById('themeBtn'),
    moreBtn: document.getElementById('moreBtn'),
    moreMenu: document.getElementById('moreMenu'),
    newBtn: document.getElementById('newBtn'),
    sampleBtn: document.getElementById('sampleBtn'),
    copyMdBtn: document.getElementById('copyMdBtn'),
    copyTxtBtn: document.getElementById('copyTxtBtn'),
    downloadBtn: document.getElementById('downloadBtn'),
    copyLinkBtn: document.getElementById('copyLinkBtn'),
    copyLinkLabel: document.getElementById('copyLinkLabel'),
    errorBanner: document.getElementById('errorBanner'),
    errorBannerText: document.getElementById('errorBannerText'),
    dismissErrorBtn: document.getElementById('dismissErrorBtn'),
    titleInput: document.getElementById('titleInput'),
    checklistMeta: document.getElementById('checklistMeta'),
    progressText: document.getElementById('progressText'),
    progressFill: document.getElementById('progressFill'),
    toggleAllBtn: document.getElementById('toggleAllBtn'),
    clearDoneBtn: document.getElementById('clearDoneBtn'),
    noteMeta: document.getElementById('noteMeta'),
    noteStatsText: document.getElementById('noteStatsText'),
    noteWriteBtn: document.getElementById('noteWriteBtn'),
    notePreviewBtn: document.getElementById('notePreviewBtn'),
    checklistPane: document.getElementById('checklistPane'),
    checklistList: document.getElementById('checklistList'),
    addItemBtn: document.getElementById('addItemBtn'),
    notePane: document.getElementById('notePane'),
    noteInput: document.getElementById('noteInput'),
    notePreview: document.getElementById('notePreview'),
    emptyHint: document.getElementById('emptyHint'),
    tryExampleBtn: document.getElementById('tryExampleBtn'),
    urlMeterFill: document.getElementById('urlMeterFill'),
    urlSizeText: document.getElementById('urlSizeText'),
    inspectBtn: document.getElementById('inspectBtn'),
    inspectPanel: document.getElementById('inspectPanel'),
    statRawBytes: document.getElementById('statRawBytes'),
    statHashChars: document.getElementById('statHashChars'),
    statSavings: document.getElementById('statSavings'),
    statHealthNote: document.getElementById('statHealthNote'),
    hashPreview: document.getElementById('hashPreview'),
    toast: document.getElementById('toast'),
    toastText: document.getElementById('toastText'),
    toastUndoBtn: document.getElementById('toastUndoBtn'),
    liveAnnouncer: document.getElementById('liveAnnouncer')
  };

  var state = State.createEmptyState('checklist');
  var notePreviewMode = false;
  var preserveInvalidHash = false;
  var lastWrittenHash = null;
  var syncTimer = null;
  var copyTimer = null;
  var toastTimer = null;
  var undoSnapshot = null;
  var dragItemId = null;

  function cloneState(s) {
    return {
      mode: s.mode,
      title: s.title,
      body: s.body,
      items: s.items.map(function (it) {
        return { id: it.id, done: it.done, text: it.text };
      })
    };
  }

  function getBaseUrl() {
    return window.location.href.split('#')[0];
  }

  function announce(message) {
    dom.liveAnnouncer.textContent = '';
    window.requestAnimationFrame(function () {
      dom.liveAnnouncer.textContent = message;
    });
  }

  function showToast(message, undoState) {
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    undoSnapshot = undoState ? cloneState(undoState) : null;
    dom.toastText.textContent = message;
    dom.toastUndoBtn.hidden = !undoSnapshot;
    dom.toast.hidden = false;
    announce(message);

    toastTimer = window.setTimeout(function () {
      dom.toast.hidden = true;
      undoSnapshot = null;
    }, undoSnapshot ? 5500 : 2400);
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    return (bytes / 1024).toFixed(1) + ' KB';
  }

  function autoSizeTextarea(el) {
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }

  function updateDocumentTitle() {
    var title = state.title.trim();
    document.title = title ? title + ' — Hashpad' : 'Hashpad — Serverless Note & Checklist';
  }

  function updateUrlStats(hash) {
    var stats = State.getCompressionStats(state, hash, getBaseUrl());

    if (stats.empty) {
      dom.urlMeterFill.style.width = '0%';
      dom.urlMeterFill.dataset.level = 'safe';
      dom.urlSizeText.textContent = 'Clean URL · Ready to type';
      dom.statRawBytes.textContent = '0 B';
      dom.statHashChars.textContent = '0 chars';
      dom.statSavings.textContent = '—';
      dom.statHealthNote.textContent =
        'URLs under 2,000 characters work reliably across browsers, messengers, and email clients.';
      dom.hashPreview.textContent = '(empty — URL hash stays clean until you add content)';
      return;
    }

    var pct = Math.min(100, Math.max(4, Math.round((stats.fullUrlChars / State.WARN_URL_CHARS) * 100)));
    if (stats.level === 'long') {
      pct = Math.min(
        100,
        Math.round(
          65 + ((stats.fullUrlChars - State.WARN_URL_CHARS) / (State.DANGER_URL_CHARS - State.WARN_URL_CHARS)) * 35
        )
      );
    } else if (stats.level === 'very_long') {
      pct = 100;
    }

    dom.urlMeterFill.style.width = pct + '%';
    dom.urlMeterFill.dataset.level = stats.level;

    var statusTag =
      stats.level === 'very_long'
        ? 'very long'
        : stats.level === 'long'
          ? 'long URL'
          : 'safe everywhere';

    dom.urlSizeText.textContent = stats.fullUrlChars.toLocaleString() + ' chars · ' + statusTag;
    dom.statRawBytes.textContent = formatBytes(stats.rawBytes);
    dom.statHashChars.textContent = stats.hashChars.toLocaleString() + ' chars';

    if (stats.savedBytes > 0) {
      dom.statSavings.textContent = stats.savedPercent + '% smaller';
    } else if (stats.savedBytes < 0) {
      dom.statSavings.textContent = '+' + Math.abs(stats.savedBytes) + ' B overhead';
    } else {
      dom.statSavings.textContent = '0% (same size)';
    }

    if (stats.level === 'very_long') {
      dom.statHealthNote.textContent =
        'Warning: very long URLs may be truncated by chat apps, SMS, or older proxies. Consider downloading a .md backup.';
    } else if (stats.level === 'long') {
      dom.statHealthNote.textContent =
        'Long URL: works in modern browsers, though some messaging or email apps may cut it off.';
    } else {
      dom.statHealthNote.textContent =
        'Healthy length: URLs under 2,000 characters work reliably across browsers, messengers, and email clients.';
    }

    dom.hashPreview.textContent = '#' + hash;
  }

  function writeHashNow(options) {
    if (syncTimer) {
      window.clearTimeout(syncTimer);
      syncTimer = null;
    }
    var opts = options || {};
    if (preserveInvalidHash && !opts.force) {
      updateUrlStats('');
      return '';
    }

    var encoded = State.encodeState(state);
    var targetHash = encoded ? '#' + encoded : '';
    var currentHash = window.location.hash || '';

    lastWrittenHash = encoded;
    if (currentHash !== targetHash) {
      var nextUrl = getBaseUrl() + targetHash;
      if (opts.push && window.history && typeof window.history.pushState === 'function') {
        window.history.pushState(null, '', nextUrl);
      } else if (window.history && typeof window.history.replaceState === 'function') {
        window.history.replaceState(null, '', nextUrl);
      } else {
        window.location.hash = encoded;
      }
    }

    updateUrlStats(encoded);
    return encoded;
  }

  function scheduleHashSync() {
    preserveInvalidHash = false;
    dom.errorBanner.hidden = true;
    updateDocumentTitle();
    updateEmptyHint();

    if (syncTimer) {
      window.clearTimeout(syncTimer);
    }
    syncTimer = window.setTimeout(function () {
      writeHashNow();
    }, DEBOUNCE_MS);
  }

  function updateEmptyHint() {
    dom.emptyHint.hidden = !State.isStateEmpty(state);
  }

  function updateModeChrome() {
    var isChecklist = state.mode === 'checklist';
    dom.modeChecklistBtn.classList.toggle('is-active', isChecklist);
    dom.modeChecklistBtn.setAttribute('aria-selected', String(isChecklist));
    dom.modeNoteBtn.classList.toggle('is-active', !isChecklist);
    dom.modeNoteBtn.setAttribute('aria-selected', String(!isChecklist));

    dom.checklistPane.hidden = !isChecklist;
    dom.checklistMeta.hidden = !isChecklist;
    dom.notePane.hidden = isChecklist;
    dom.noteMeta.hidden = isChecklist;

    dom.titleInput.placeholder = isChecklist ? 'Untitled checklist' : 'Untitled note';
    dom.titleInput.value = state.title;
    updateDocumentTitle();
    updateEmptyHint();
  }

  function updateChecklistMeta() {
    var stats = State.countChecklistStats(state.items);
    if (stats.total === 0) {
      dom.progressText.textContent = '0 items';
      dom.progressFill.style.width = '0%';
      dom.toggleAllBtn.hidden = true;
      dom.clearDoneBtn.hidden = true;
      return;
    }

    dom.progressText.textContent = stats.completed + ' / ' + stats.total + ' done';
    dom.progressFill.style.width = stats.percent + '%';
    dom.toggleAllBtn.hidden = false;
    dom.toggleAllBtn.textContent = stats.completed === stats.total ? 'Uncheck all' : 'Check all';
    dom.clearDoneBtn.hidden = stats.completed === 0;
    dom.clearDoneBtn.textContent = 'Clear done (' + stats.completed + ')';
  }

  function updateNoteMeta() {
    var stats = State.countNoteStats(state.body);
    var wordLabel = stats.words === 1 ? '1 word' : stats.words.toLocaleString() + ' words';
    var charLabel = stats.chars === 1 ? '1 char' : stats.chars.toLocaleString() + ' chars';
    dom.noteStatsText.textContent = wordLabel + ' · ' + charLabel;
  }

  function updateNoteViewMode() {
    dom.noteWriteBtn.classList.toggle('is-active', !notePreviewMode);
    dom.noteWriteBtn.setAttribute('aria-pressed', String(!notePreviewMode));
    dom.notePreviewBtn.classList.toggle('is-active', notePreviewMode);
    dom.notePreviewBtn.setAttribute('aria-pressed', String(notePreviewMode));

    dom.noteInput.hidden = notePreviewMode;
    dom.notePreview.hidden = !notePreviewMode;

    if (notePreviewMode) {
      dom.notePreview.innerHTML = Markdown.renderMarkdown(state.body);
    } else {
      dom.noteInput.value = state.body;
      autoSizeTextarea(dom.noteInput);
    }
  }

  function clearDropIndicators() {
    var rows = dom.checklistList.querySelectorAll('.check-row');
    for (var i = 0; i < rows.length; i++) {
      rows[i].classList.remove('is-drop-before', 'is-drop-after');
    }
  }

  function focusItem(itemId, caretPos) {
    window.requestAnimationFrame(function () {
      var selector = '.check-row[data-id="' + itemId + '"] .item-input';
      var el = dom.checklistList.querySelector(selector);
      if (!el) return;
      el.focus();
      var pos = typeof caretPos === 'number' ? Math.max(0, Math.min(el.value.length, caretPos)) : el.value.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function findItemIndex(itemId) {
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].id === itemId) return i;
    }
    return -1;
  }

  function reorderItem(sourceId, targetId, insertAfter) {
    var fromIdx = findItemIndex(sourceId);
    var toIdx = findItemIndex(targetId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;

    var moved = state.items.splice(fromIdx, 1)[0];
    var adjustedIdx = fromIdx < toIdx ? toIdx - 1 : toIdx;
    if (insertAfter) adjustedIdx += 1;
    state.items.splice(adjustedIdx, 0, moved);

    renderChecklist();
    writeHashNow();
  }

  function createChecklistRow(item, index) {
    var li = document.createElement('li');
    li.className = 'check-row' + (item.done ? ' is-done' : '');
    li.dataset.id = item.id;
    li.draggable = true;

    var handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'drag-handle';
    handle.title = 'Drag to reorder (or Alt+↑/↓ in text)';
    handle.setAttribute('aria-label', 'Reorder item ' + (index + 1));
    handle.tabIndex = -1;
    handle.innerHTML =
      '<svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true">' +
      '<circle cx="5.5" cy="3.5" r="1.2"></circle><circle cx="10.5" cy="3.5" r="1.2"></circle>' +
      '<circle cx="5.5" cy="8" r="1.2"></circle><circle cx="10.5" cy="8" r="1.2"></circle>' +
      '<circle cx="5.5" cy="12.5" r="1.2"></circle><circle cx="10.5" cy="12.5" r="1.2"></circle>' +
      '</svg>';

    var checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'check-toggle';
    checkbox.checked = item.done;
    checkbox.setAttribute('aria-label', 'Mark item complete');

    var input = document.createElement('textarea');
    input.className = 'item-input';
    input.rows = 1;
    input.value = item.text;
    input.placeholder = index === 0 ? 'Add a task, or paste a list…' : 'New item…';
    input.setAttribute('aria-label', 'Checklist item ' + (index + 1));

    var removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'remove-btn';
    removeBtn.title = 'Delete item';
    removeBtn.setAttribute('aria-label', 'Delete item');
    removeBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M18 6L6 18M6 6l12 12"></path></svg>';

    checkbox.addEventListener('change', function () {
      item.done = checkbox.checked;
      li.classList.toggle('is-done', item.done);
      updateChecklistMeta();
      preserveInvalidHash = false;
      dom.errorBanner.hidden = true;
      writeHashNow();
    });

    input.addEventListener('input', function () {
      item.text = input.value;
      autoSizeTextarea(input);
      updateChecklistMeta();
      scheduleHashSync();
    });

    input.addEventListener('paste', function (event) {
      var text = event.clipboardData ? event.clipboardData.getData('text/plain') : '';
      if (!text || text.indexOf('\n') === -1) return;

      var parsed = State.parseChecklistLines(text);
      if (parsed.length <= 1) return;

      event.preventDefault();
      var idx = findItemIndex(item.id);
      if (idx === -1) return;

      var currentEmpty = input.value.trim() === '';
      var newItems = parsed.map(function (entry) {
        return State.createItem(entry.text, entry.done);
      });

      if (currentEmpty) {
        state.items.splice.apply(state.items, [idx, 1].concat(newItems));
      } else {
        state.items.splice.apply(state.items, [idx + 1, 0].concat(newItems));
      }

      renderChecklist();
      preserveInvalidHash = false;
      dom.errorBanner.hidden = true;
      writeHashNow();
      focusItem(newItems[newItems.length - 1].id);
      showToast('Added ' + newItems.length + ' items from paste');
    });

    input.addEventListener('keydown', function (event) {
      var idx = findItemIndex(item.id);
      if (idx === -1) return;

      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        var caret = input.selectionStart;
        var before = input.value.slice(0, caret);
        var after = input.value.slice(input.selectionEnd);
        item.text = before;
        var nextItem = State.createItem(after, false);
        state.items.splice(idx + 1, 0, nextItem);
        renderChecklist();
        preserveInvalidHash = false;
        dom.errorBanner.hidden = true;
        writeHashNow();
        focusItem(nextItem.id, 0);
        return;
      }

      if (event.key === 'Backspace' && input.value === '' && state.items.length > 1) {
        event.preventDefault();
        var prevIdx = Math.max(0, idx - 1);
        var focusTarget = state.items[idx > 0 ? prevIdx : 1];
        state.items.splice(idx, 1);
        renderChecklist();
        writeHashNow();
        focusItem(focusTarget.id);
        return;
      }

      if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        var swapIdx = event.key === 'ArrowUp' ? idx - 1 : idx + 1;
        if (swapIdx >= 0 && swapIdx < state.items.length) {
          var temp = state.items[idx];
          state.items[idx] = state.items[swapIdx];
          state.items[swapIdx] = temp;
          renderChecklist();
          writeHashNow();
          focusItem(item.id, input.selectionStart);
        }
        return;
      }

      if (event.key === 'ArrowUp' && !event.altKey && input.selectionStart === 0 && idx > 0) {
        event.preventDefault();
        focusItem(state.items[idx - 1].id);
        return;
      }

      if (
        event.key === 'ArrowDown' &&
        !event.altKey &&
        input.selectionStart === input.value.length &&
        idx < state.items.length - 1
      ) {
        event.preventDefault();
        focusItem(state.items[idx + 1].id, 0);
      }
    });

    removeBtn.addEventListener('click', function () {
      var idx = findItemIndex(item.id);
      if (idx === -1) return;
      var hadContent = item.text.trim() !== '';
      var snapshot = hadContent ? cloneState(state) : null;
      state.items.splice(idx, 1);
      if (state.items.length === 0) {
        state.items.push(State.createItem('', false));
      }
      renderChecklist();
      writeHashNow();
      if (hadContent) {
        showToast('Item removed', snapshot);
      }
    });

    li.addEventListener('dragstart', function (event) {
      var activeTag = document.activeElement ? document.activeElement.tagName : '';
      if (activeTag === 'TEXTAREA' && event.target === document.activeElement) {
        event.preventDefault();
        return;
      }
      dragItemId = item.id;
      li.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', item.id);
      }
    });

    li.addEventListener('dragover', function (event) {
      if (!dragItemId || dragItemId === item.id) return;
      event.preventDefault();
      var rect = li.getBoundingClientRect();
      var insertAfter = event.clientY > rect.top + rect.height / 2;
      clearDropIndicators();
      li.classList.add(insertAfter ? 'is-drop-after' : 'is-drop-before');
    });

    li.addEventListener('dragleave', function () {
      li.classList.remove('is-drop-before', 'is-drop-after');
    });

    li.addEventListener('drop', function (event) {
      if (!dragItemId || dragItemId === item.id) return;
      event.preventDefault();
      var rect = li.getBoundingClientRect();
      var insertAfter = event.clientY > rect.top + rect.height / 2;
      clearDropIndicators();
      reorderItem(dragItemId, item.id, insertAfter);
      dragItemId = null;
    });

    li.addEventListener('dragend', function () {
      dragItemId = null;
      li.classList.remove('is-dragging');
      clearDropIndicators();
    });

    li.appendChild(handle);
    li.appendChild(checkbox);
    li.appendChild(input);
    li.appendChild(removeBtn);
    return li;
  }

  function renderChecklist() {
    if (state.items.length === 0) {
      state.items.push(State.createItem('', false));
    }
    dom.checklistList.innerHTML = '';
    var frag = document.createDocumentFragment();
    for (var i = 0; i < state.items.length; i++) {
      frag.appendChild(createChecklistRow(state.items[i], i));
    }
    dom.checklistList.appendChild(frag);

    var textareas = dom.checklistList.querySelectorAll('.item-input');
    for (var j = 0; j < textareas.length; j++) {
      autoSizeTextarea(textareas[j]);
    }
    updateChecklistMeta();
    updateEmptyHint();
  }

  function renderAll() {
    updateModeChrome();
    if (state.mode === 'checklist') {
      renderChecklist();
    } else {
      updateNoteViewMode();
      updateNoteMeta();
    }
  }

  function loadFromHash() {
    var rawHash = window.location.hash || '';
    var decoded = State.decodeHash(rawHash);

    if (decoded.ok) {
      state = decoded.state;
      preserveInvalidHash = false;
      dom.errorBanner.hidden = true;
      lastWrittenHash = rawHash.charAt(0) === '#' ? rawHash.slice(1) : rawHash;
      notePreviewMode = false;
      renderAll();
      updateUrlStats(lastWrittenHash);
      return;
    }

    state = decoded.state;
    preserveInvalidHash = true;
    dom.errorBannerText.textContent = decoded.message;
    dom.errorBanner.hidden = false;
    notePreviewMode = false;
    renderAll();
    updateUrlStats('');
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(function () {
        return legacyCopy(text);
      });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } finally {
      document.body.removeChild(ta);
    }
  }

  function closeMenu() {
    dom.moreMenu.hidden = true;
    dom.moreBtn.setAttribute('aria-expanded', 'false');
  }

  function handleCopyLink() {
    var encoded = writeHashNow({ force: !preserveInvalidHash });
    var url = encoded ? getBaseUrl() + '#' + encoded : getBaseUrl();

    copyText(url).then(function () {
      dom.copyLinkBtn.classList.add('is-copied');
      dom.copyLinkLabel.textContent = 'Copied!';
      announce('Shareable link copied to clipboard');
      if (copyTimer) window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(function () {
        dom.copyLinkBtn.classList.remove('is-copied');
        dom.copyLinkLabel.textContent = 'Copy link';
      }, 1700);
    });
  }

  function handleSwitchMode(nextMode) {
    if (state.mode === nextMode) return;
    state = State.switchMode(state, nextMode);
    notePreviewMode = false;
    preserveInvalidHash = false;
    dom.errorBanner.hidden = true;
    renderAll();
    writeHashNow();
  }

  function handleNewPad() {
    closeMenu();
    var hadContent = !State.isStateEmpty(state);
    var snapshot = hadContent ? cloneState(state) : null;
    state = State.createEmptyState(state.mode);
    notePreviewMode = false;
    preserveInvalidHash = false;
    dom.errorBanner.hidden = true;
    renderAll();
    writeHashNow({ force: true, push: hadContent });
    if (hadContent) {
      showToast('Started a blank pad', snapshot);
    }
    dom.titleInput.focus();
  }

  function handleLoadSample() {
    closeMenu();
    var hadContent = !State.isStateEmpty(state);
    var snapshot = hadContent ? cloneState(state) : null;
    state = State.createSampleState(state.mode);
    notePreviewMode = false;
    preserveInvalidHash = false;
    dom.errorBanner.hidden = true;
    renderAll();
    writeHashNow({ force: true, push: hadContent });
    showToast('Loaded example ' + state.mode, snapshot);
  }

  function handleDownloadMarkdown() {
    closeMenu();
    var content = State.stateToMarkdown(state);
    if (!content) {
      showToast('Nothing to download yet');
      return;
    }
    var safeTitle = (state.title.trim() || 'hashpad')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'hashpad';
    var blob = new Blob([content + '\n'], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = safeTitle + '.md';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    showToast('Downloaded ' + safeTitle + '.md');
  }

  function bindEvents() {
    dom.brandLink.addEventListener('click', function (event) {
      event.preventDefault();
      handleNewPad();
    });

    dom.modeChecklistBtn.addEventListener('click', function () {
      handleSwitchMode('checklist');
    });

    dom.modeNoteBtn.addEventListener('click', function () {
      handleSwitchMode('note');
    });

    dom.themeBtn.addEventListener('click', function () {
      var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (_err) {
        // Ignore storage errors.
      }
    });

    dom.moreBtn.addEventListener('click', function (event) {
      event.stopPropagation();
      var willOpen = dom.moreMenu.hidden;
      dom.moreMenu.hidden = !willOpen;
      dom.moreBtn.setAttribute('aria-expanded', String(willOpen));
    });

    document.addEventListener('click', function (event) {
      if (!dom.moreMenu.hidden && !dom.moreMenu.contains(event.target) && event.target !== dom.moreBtn) {
        closeMenu();
      }
    });

    dom.newBtn.addEventListener('click', handleNewPad);
    dom.sampleBtn.addEventListener('click', handleLoadSample);
    dom.tryExampleBtn.addEventListener('click', handleLoadSample);

    dom.copyMdBtn.addEventListener('click', function () {
      closeMenu();
      var md = State.stateToMarkdown(state);
      if (!md) {
        showToast('Nothing to copy yet');
        return;
      }
      copyText(md).then(function () {
        showToast('Copied as Markdown');
      });
    });

    dom.copyTxtBtn.addEventListener('click', function () {
      closeMenu();
      var txt = State.stateToPlainText(state);
      if (!txt) {
        showToast('Nothing to copy yet');
        return;
      }
      copyText(txt).then(function () {
        showToast('Copied as plain text');
      });
    });

    dom.downloadBtn.addEventListener('click', handleDownloadMarkdown);
    dom.copyLinkBtn.addEventListener('click', handleCopyLink);

    dom.dismissErrorBtn.addEventListener('click', function () {
      preserveInvalidHash = false;
      dom.errorBanner.hidden = true;
      state = State.createEmptyState('checklist');
      renderAll();
      writeHashNow({ force: true });
      dom.titleInput.focus();
    });

    dom.titleInput.addEventListener('input', function () {
      state.title = dom.titleInput.value;
      scheduleHashSync();
    });

    dom.titleInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (state.mode === 'checklist' && state.items.length > 0) {
          focusItem(state.items[0].id);
        } else {
          notePreviewMode = false;
          updateNoteViewMode();
          dom.noteInput.focus();
        }
      }
    });

    dom.addItemBtn.addEventListener('click', function () {
      var item = State.createItem('', false);
      state.items.push(item);
      renderChecklist();
      focusItem(item.id);
    });

    dom.toggleAllBtn.addEventListener('click', function () {
      var stats = State.countChecklistStats(state.items);
      var targetDone = stats.completed !== stats.total;
      for (var i = 0; i < state.items.length; i++) {
        if (state.items[i].text.trim() !== '') {
          state.items[i].done = targetDone;
        }
      }
      renderChecklist();
      writeHashNow();
    });

    dom.clearDoneBtn.addEventListener('click', function () {
      var snapshot = cloneState(state);
      var removedCount = 0;
      state.items = state.items.filter(function (it) {
        if (it.done && it.text.trim() !== '') {
          removedCount += 1;
          return false;
        }
        return true;
      });
      if (state.items.length === 0) {
        state.items.push(State.createItem('', false));
      }
      renderChecklist();
      writeHashNow();
      showToast('Cleared ' + removedCount + ' completed', snapshot);
    });

    dom.noteInput.addEventListener('input', function () {
      state.body = dom.noteInput.value;
      autoSizeTextarea(dom.noteInput);
      updateNoteMeta();
      scheduleHashSync();
    });

    dom.noteWriteBtn.addEventListener('click', function () {
      notePreviewMode = false;
      updateNoteViewMode();
      dom.noteInput.focus();
    });

    dom.notePreviewBtn.addEventListener('click', function () {
      notePreviewMode = true;
      updateNoteViewMode();
    });

    dom.notePreview.addEventListener('change', function (event) {
      var target = event.target;
      if (!target || target.type !== 'checkbox' || !target.dataset.lineIndex) return;
      var lineIndex = Number(target.dataset.lineIndex);
      state.body = Markdown.toggleMarkdownTaskLine(state.body, lineIndex);
      dom.notePreview.innerHTML = Markdown.renderMarkdown(state.body);
      updateNoteMeta();
      preserveInvalidHash = false;
      dom.errorBanner.hidden = true;
      writeHashNow();
    });

    dom.inspectBtn.addEventListener('click', function () {
      var willOpen = dom.inspectPanel.hidden;
      dom.inspectPanel.hidden = !willOpen;
      dom.inspectBtn.setAttribute('aria-expanded', String(willOpen));
    });

    dom.toastUndoBtn.addEventListener('click', function () {
      if (!undoSnapshot) return;
      state = cloneState(undoSnapshot);
      undoSnapshot = null;
      dom.toast.hidden = true;
      preserveInvalidHash = false;
      dom.errorBanner.hidden = true;
      renderAll();
      writeHashNow({ force: true });
      announce('Action undone');
    });

    document.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        handleCopyLink();
      } else if (event.key === 'Escape') {
        if (!dom.moreMenu.hidden) {
          closeMenu();
          dom.moreBtn.focus();
        } else if (!dom.inspectPanel.hidden) {
          dom.inspectPanel.hidden = true;
          dom.inspectBtn.setAttribute('aria-expanded', 'false');
          dom.inspectBtn.focus();
        }
      }
    });

    window.addEventListener('hashchange', function () {
      var currentRaw = (window.location.hash || '').replace(/^#/, '');
      if (currentRaw === lastWrittenHash) return;
      loadFromHash();
    });

    window.addEventListener('beforeunload', function () {
      if (syncTimer) {
        writeHashNow();
      }
    });

    window.addEventListener('resize', function () {
      if (state.mode === 'checklist') {
        var textareas = dom.checklistList.querySelectorAll('.item-input');
        for (var i = 0; i < textareas.length; i++) {
          autoSizeTextarea(textareas[i]);
        }
      } else if (!notePreviewMode) {
        autoSizeTextarea(dom.noteInput);
      }
    });
  }

  bindEvents();
  loadFromHash();
})();
