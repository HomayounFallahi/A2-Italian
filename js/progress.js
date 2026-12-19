/* Learning-progress state: known / needs-review status, bookmarks, completed lessons,
   position, settings. Saved to localStorage after every change. */
(function () {
  'use strict';
  var IVM = (window.IVM = window.IVM || {});
  var S = null, vocab = null, listeners = [], warned = false;

  function defaults() {
    return {
      version: 1,
      status: {},            // wordId -> 'known' | 'review'
      bookmarks: {},         // wordId -> timestamp
      completedLessons: {},  // lessonId -> 'auto' | 'manual'
      lessonIndex: {},       // lessonId -> last card index seen (0-based)
      position: {
        mode: 'flashcards',  // flashcards | list | review | bookmarks
        lessonId: null,
        wordId: null,
        scope: { review: 'all', bookmarks: 'all' },
        view: { review: 'cards', bookmarks: 'cards' },
        openLessons: []
      },
      lastStudy: null,       // { wordId, mode, at }
      settings: { theme: 'auto', rate: 0.9, voiceURI: '', autoAdvance: false },
      updatedAt: 0
    };
  }

  function merge(base, saved) {
    if (!saved || typeof saved !== 'object') return base;
    ['status', 'bookmarks', 'completedLessons', 'lessonIndex'].forEach(function (k) { if (saved[k] && typeof saved[k] === 'object') base[k] = saved[k]; });
    if (saved.position && typeof saved.position === 'object') {
      var sp = saved.position, bp = base.position;
      if (sp.mode) bp.mode = sp.mode;
      if (sp.lessonId) bp.lessonId = sp.lessonId;
      if (sp.wordId) bp.wordId = sp.wordId;
      if (sp.scope) bp.scope = Object.assign(bp.scope, sp.scope);
      if (sp.view) bp.view = Object.assign(bp.view, sp.view);
      if (Array.isArray(sp.openLessons)) bp.openLessons = sp.openLessons;
    }
    if (saved.lastStudy) base.lastStudy = saved.lastStudy;
    if (saved.settings) base.settings = Object.assign(base.settings, saved.settings);
    return base;
  }

  /** Drop references to words/lessons that no longer exist and repair the position. */
  function sanitize() {
    Object.keys(S.status).forEach(function (id) { if (!vocab.byId[id] || (S.status[id] !== 'known' && S.status[id] !== 'review')) delete S.status[id]; });
    Object.keys(S.bookmarks).forEach(function (id) { if (!vocab.byId[id]) delete S.bookmarks[id]; });
    Object.keys(S.completedLessons).forEach(function (l) { if (!vocab.lessonById[l]) delete S.completedLessons[l]; });
    Object.keys(S.lessonIndex).forEach(function (l) { if (!vocab.lessonById[l]) delete S.lessonIndex[l]; });
    var p = S.position;
    if (['flashcards', 'list', 'review', 'bookmarks'].indexOf(p.mode) === -1) p.mode = 'flashcards';
    if (p.wordId && !vocab.byId[p.wordId]) p.wordId = null;
    if (p.wordId) p.lessonId = vocab.byId[p.wordId].lessonId;
    if (!p.lessonId || !vocab.lessonById[p.lessonId]) p.lessonId = vocab.lessons[0].id;
    if (!p.wordId) p.wordId = vocab.lessonById[p.lessonId].words[0].id;
    p.openLessons = (p.openLessons || []).filter(function (l) { return vocab.lessonById[l]; });
    if (S.lastStudy && !vocab.byId[S.lastStudy.wordId]) S.lastStudy = null;
    // keep the auto-completed flag consistent with the data
    vocab.lessons.forEach(function (L) { refreshAutoComplete(L.id, true); });
  }

  function refreshAutoComplete(lessonId, silent) {
    var L = vocab.lessonById[lessonId], known = 0;
    L.words.forEach(function (w) { if (S.status[w.id] === 'known') known++; });
    var cur = S.completedLessons[lessonId];
    if (known === L.words.length) { if (!cur) S.completedLessons[lessonId] = 'auto'; }
    else if (cur === 'auto') delete S.completedLessons[lessonId];
  }

  function save() {
    S.updatedAt = Date.now();
    var ok = IVM.Storage.write(IVM.config.storageKey, S);
    if (!ok && !warned) {
      warned = true;
      IVM.ui.toast('Browser storage is unavailable - progress will be lost when you close this tab. Use Export to keep a backup.', { type: 'warn', duration: 6500 });
    }
  }
  function emit(kind) { listeners.forEach(function (fn) { fn(kind); }); }
  function mutate(fn, kind) { fn(); save(); emit(kind || 'change'); }

  var Progress = {
    init: function (v) {
      vocab = v;
      S = merge(defaults(), IVM.Storage.read(IVM.config.storageKey));
      sanitize();
      save();
      IVM.Storage.setRaw('ivm.theme', S.settings.theme);
    },
    on: function (fn) { listeners.push(fn); },
    state: function () { return S; },

    statusOf: function (id) { return S.status[id] || null; },
    isBookmarked: function (id) { return !!S.bookmarks[id]; },

    /** Set (or clear with null) a word's status. */
    setStatus: function (id, status) {
      mutate(function () {
        if (status) S.status[id] = status; else delete S.status[id];
        refreshAutoComplete(vocab.byId[id].lessonId);
      }, 'status');
    },
    toggleStatus: function (id, status) {
      var next = S.status[id] === status ? null : status;
      Progress.setStatus(id, next);
      return next;
    },
    toggleBookmark: function (id) {
      var on;
      mutate(function () { if (S.bookmarks[id]) { delete S.bookmarks[id]; on = false; } else { S.bookmarks[id] = Date.now(); on = true; } }, 'bookmark');
      return on;
    },
    toggleLessonComplete: function (lessonId) {
      var on;
      mutate(function () {
        if (S.completedLessons[lessonId]) { delete S.completedLessons[lessonId]; on = false; } else { S.completedLessons[lessonId] = 'manual'; on = true; }
      }, 'lesson');
      return on;
    },
    isLessonComplete: function (lessonId) { return !!S.completedLessons[lessonId]; },

    /** Merge a partial position and persist (does not notify - callers re-render themselves). */
    setPosition: function (partial) {
      Object.assign(S.position, partial);
      if (S.position.wordId) {
        S.position.lessonId = vocab.byId[S.position.wordId].lessonId;
        var w = vocab.byId[S.position.wordId];
        S.lessonIndex[w.lessonId] = w.index;
      }
      save();
    },
    setScope: function (key, value) { S.position.scope[key] = value; save(); },
    setView: function (key, value) { S.position.view[key] = value; save(); },
    setOpenLessons: function (list) { S.position.openLessons = list.slice(); save(); },
    setLastStudy: function (wordId, mode) {
      S.lastStudy = { wordId: wordId, mode: mode === 'list' ? 'flashcards' : mode, at: Date.now() };
      save();
    },
    setSetting: function (key, value) {
      S.settings[key] = value;
      if (key === 'theme') IVM.Storage.setRaw('ivm.theme', value);
      save(); emit('settings');
    },

    lessonStats: function (lessonId) {
      var L = vocab.lessonById[lessonId], known = 0, review = 0;
      L.words.forEach(function (w) { var s = S.status[w.id]; if (s === 'known') known++; else if (s === 'review') review++; });
      return { total: L.words.length, known: known, review: review, fresh: L.words.length - known - review, complete: !!S.completedLessons[lessonId] };
    },
    overall: function () {
      var known = 0, review = 0, bookmarks = Object.keys(S.bookmarks).length, done = 0;
      Object.keys(S.status).forEach(function (id) { if (S.status[id] === 'known') known++; else review++; });
      Object.keys(S.completedLessons).forEach(function () { done++; });
      return { total: vocab.words.length, known: known, review: review, bookmarks: bookmarks, lessonsDone: done, lessons: vocab.lessons.length };
    },

    exportDoc: function () { return IVM.Backup.buildExport(S); },

    /** Replace progress with a validated import (see IVM.Backup.parseImport). */
    replaceWith: function (cleaned) {
      mutate(function () {
        var fresh = defaults();
        fresh.status = cleaned.status; fresh.bookmarks = cleaned.bookmarks;
        fresh.completedLessons = cleaned.completedLessons; fresh.lessonIndex = cleaned.lessonIndex;
        fresh.lastStudy = cleaned.lastStudy;
        Object.assign(fresh.position, cleaned.position);
        if (cleaned.position.scope) fresh.position.scope = Object.assign({ review: 'all', bookmarks: 'all' }, cleaned.position.scope);
        if (cleaned.position.view) fresh.position.view = Object.assign({ review: 'cards', bookmarks: 'cards' }, cleaned.position.view);
        fresh.settings = Object.assign(fresh.settings, cleaned.settings);
        S = fresh;
        sanitize();
        IVM.Storage.setRaw('ivm.theme', S.settings.theme);
      }, 'replace');
    },
    reset: function () {
      mutate(function () {
        var keep = S.settings;
        S = defaults(); S.settings = keep;
        sanitize();
      }, 'replace');
    }
  };

  IVM.Progress = Progress;
})();
