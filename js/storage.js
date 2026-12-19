/* Persistent storage (localStorage with in-memory fallback) and backup import/export.
   The vocabulary database is never stored here - only learning progress. */
(function () {
  'use strict';
  var IVM = (window.IVM = window.IVM || {});
  var memory = {};
  var available = (function () {
    try { var k = '__ivm_test__'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; } catch (e) { return false; }
  })();

  var Storage = {
    available: available,
    read: function (key) {
      try {
        var raw = available ? localStorage.getItem(key) : memory[key];
        return raw ? JSON.parse(raw) : null;
      } catch (e) { return null; }
    },
    write: function (key, obj) {
      var raw = JSON.stringify(obj);
      if (!available) { memory[key] = raw; return false; }
      try { localStorage.setItem(key, raw); return true; } catch (e) { memory[key] = raw; return false; }
    },
    remove: function (key) { try { if (available) localStorage.removeItem(key); } catch (e) {} delete memory[key]; },
    setRaw: function (key, value) { try { if (available) localStorage.setItem(key, value); } catch (e) {} }
  };

  var APP_ID = 'italian-vocabulary-master-a2';
  var SCHEMA = 1;

  /** Build the JSON document that is downloaded as a backup. */
  function buildExport(progressState) {
    return {
      app: APP_ID,
      schema: SCHEMA,
      exportedAt: new Date().toISOString(),
      progress: progressState
    };
  }

  /** Download a JSON file in the browser. */
  function download(filename, obj) {
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 0);
  }

  var MODES = ['flashcards', 'list', 'review', 'bookmarks'];

  /**
   * Validate and clean an imported backup against the current vocabulary.
   * Returns {ok:boolean, errors:[], warnings:[], progress:{...cleaned}, summary:{known,review,bookmarks,completed}}
   */
  function parseImport(text, vocab) {
    var errors = [], warnings = [], doc;
    try { doc = JSON.parse(text); } catch (e) { return { ok: false, errors: ['The file is not valid JSON.'], warnings: [] }; }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, errors: ['The file does not look like a progress backup.'], warnings: [] };
    if (doc.app !== APP_ID) errors.push('This file was not exported by Italian Vocabulary Master (A2).');
    if (typeof doc.schema !== 'number' || doc.schema > SCHEMA) errors.push('Unsupported backup version (' + doc.schema + ').');
    var p = doc.progress;
    if (!p || typeof p !== 'object') errors.push('The backup contains no progress data.');
    if (errors.length) return { ok: false, errors: errors, warnings: warnings };

    var unknown = 0;
    var clean = { status: {}, bookmarks: {}, completedLessons: {}, position: {}, lastStudy: null, lessonIndex: {}, settings: {} };

    Object.keys(p.status || {}).forEach(function (id) {
      var v = p.status[id];
      if (!vocab.byId[id]) { unknown++; return; }
      if (v === 'known' || v === 'review') clean.status[id] = v;
      else warnings.push('Ignored invalid status for ' + id + '.');
    });
    Object.keys(p.bookmarks || {}).forEach(function (id) {
      if (!vocab.byId[id]) { unknown++; return; }
      clean.bookmarks[id] = typeof p.bookmarks[id] === 'number' ? p.bookmarks[id] : Date.now();
    });
    Object.keys(p.completedLessons || {}).forEach(function (lid) {
      if (vocab.lessonById[lid]) clean.completedLessons[lid] = p.completedLessons[lid] === 'auto' ? 'auto' : 'manual';
    });
    Object.keys(p.lessonIndex || {}).forEach(function (lid) {
      var n = p.lessonIndex[lid];
      if (vocab.lessonById[lid] && typeof n === 'number' && n >= 0) clean.lessonIndex[lid] = Math.floor(n);
    });
    var pos = p.position || {};
    if (MODES.indexOf(pos.mode) !== -1) clean.position.mode = pos.mode;
    if (vocab.lessonById[pos.lessonId]) clean.position.lessonId = pos.lessonId;
    if (vocab.byId[pos.wordId]) clean.position.wordId = pos.wordId;
    if (pos.scope && typeof pos.scope === 'object') {
      clean.position.scope = {};
      ['review', 'bookmarks'].forEach(function (k) { if (pos.scope[k] === 'lesson' || pos.scope[k] === 'all') clean.position.scope[k] = pos.scope[k]; });
    }
    if (pos.view && typeof pos.view === 'object') {
      clean.position.view = {};
      ['review', 'bookmarks'].forEach(function (k) { if (pos.view[k] === 'cards' || pos.view[k] === 'list') clean.position.view[k] = pos.view[k]; });
    }
    if (Array.isArray(pos.openLessons)) clean.position.openLessons = pos.openLessons.filter(function (l) { return vocab.lessonById[l]; });
    var ls = p.lastStudy;
    if (ls && vocab.byId[ls.wordId]) clean.lastStudy = { wordId: ls.wordId, mode: MODES.indexOf(ls.mode) !== -1 && ls.mode !== 'list' ? ls.mode : 'flashcards', at: typeof ls.at === 'number' ? ls.at : Date.now() };
    var st = p.settings || {};
    if (st.theme === 'auto' || st.theme === 'light' || st.theme === 'dark') clean.settings.theme = st.theme;
    if (typeof st.rate === 'number' && st.rate >= 0.5 && st.rate <= 1.5) clean.settings.rate = st.rate;
    if (typeof st.autoAdvance === 'boolean') clean.settings.autoAdvance = st.autoAdvance;
    if (typeof st.voiceURI === 'string') clean.settings.voiceURI = st.voiceURI;

    if (unknown) warnings.push(unknown + ' entr' + (unknown === 1 ? 'y' : 'ies') + ' refer to words that are not in the current vocabulary and were skipped.');
    var summary = {
      known: Object.keys(clean.status).filter(function (k) { return clean.status[k] === 'known'; }).length,
      review: Object.keys(clean.status).filter(function (k) { return clean.status[k] === 'review'; }).length,
      bookmarks: Object.keys(clean.bookmarks).length,
      completed: Object.keys(clean.completedLessons).length,
      exportedAt: doc.exportedAt || null
    };
    return { ok: true, errors: [], warnings: warnings, progress: clean, summary: summary };
  }

  IVM.Storage = Storage;
  IVM.Backup = { buildExport: buildExport, download: download, parseImport: parseImport };
})();
