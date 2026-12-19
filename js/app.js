/* Italian Vocabulary Master - application controller.
   Modes: flashcards | list | review | bookmarks. All modes read the same vocabulary database
   (data/vocabulary.json) and the same progress object (IVM.Progress). */
(function () {
  'use strict';
  var IVM = window.IVM, ui = IVM.ui, el = ui.el, icon = ui.icon, clear = ui.clear;
  var P, vocab;
  var U = { flipped: false, dir: null, card: null, cardWord: null, listView: null, pendingScroll: null, pp: null, ppKey: null, deckLen: 0, deckIdx: 0, deck: [] };
  var $ = function (s) { return document.querySelector(s); };

  /* ------------------------------------------------------------ data loading */
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.onload = res;
      s.onerror = function () { rej(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }
  function loadVocabulary() {
    var cfg = IVM.config;
    var viaHttp = location.protocol.indexOf('http') === 0;
    var p = viaHttp
      ? fetch(cfg.vocabularyJson, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      : Promise.reject(new Error('file protocol'));
    return p.catch(function () {
      // Opened as a local file (fetch is blocked there) or offline: use the generated script copy.
      if (window.VOCABULARY) return window.VOCABULARY;
      return loadScript(cfg.vocabularyScript).then(function () { return window.VOCABULARY; });
    });
  }
  function prepare(db) {
    var v = { meta: db.meta, lessons: db.lessons, words: [], byId: {}, lessonById: {} };
    db.lessons.forEach(function (L) {
      v.lessonById[L.id] = L;
      L.words.forEach(function (w, i) {
        w.lessonId = L.id; w.lessonNumber = L.number; w.lessonTitle = L.title; w.index = i; w.ordinal = v.words.length;
        v.words.push(w); v.byId[w.id] = w;
      });
    });
    return v;
  }

  /* ------------------------------------------------------------ decks */
  function deckFor(mode, scope, lessonId) {
    if (mode === 'flashcards' || mode === 'list') return vocab.lessonById[lessonId].words;
    var pred = mode === 'review' ? function (w) { return P.statusOf(w.id) === 'review'; } : function (w) { return P.isBookmarked(w.id); };
    return (scope === 'lesson' ? vocab.lessonById[lessonId].words : vocab.words).filter(pred);
  }
  function position() { return P.state().position; }
  function curDeck() {
    var p = position();
    return deckFor(p.mode, p.scope[p.mode], p.lessonId);
  }
  function indexIn(deck, wordId) {
    var i;
    for (i = 0; i < deck.length; i++) if (deck[i].id === wordId) return i;
    var cur = vocab.byId[wordId];
    for (i = 0; i < deck.length; i++) if (deck[i].ordinal >= cur.ordinal) return i;
    return deck.length - 1;
  }
  function isCardMode() { var p = position(); return p.mode === 'flashcards' || ((p.mode === 'review' || p.mode === 'bookmarks') && p.view[p.mode] === 'cards'); }
  function inDeck(w, mode, scope) {
    if (mode === 'review') return P.statusOf(w.id) === 'review';
    if (mode === 'bookmarks') return P.isBookmarked(w.id);
    return true;
  }

  /* ------------------------------------------------------------ focus keeping across re-renders */
  function focusKey() { var a = document.activeElement; return a && a.dataset ? a.dataset.focusKey : null; }
  function restoreFocus(key) {
    if (!key) return;
    var n = document.querySelector('[data-focus-key="' + key + '"]');
    if (n && !n.disabled) n.focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------ navigation */
  function renderAll() {
    var key = focusKey();
    renderSidebar(); renderModebar(); renderProgress(); renderView(); restoreFocus(key); updateTitle();
  }
  function updateTitle() {
    var p = position(), t = 'Italian Vocabulary Master \u00B7 A2';
    if (isCardMode() && U.cardWord) t = U.cardWord.lessonTitle + ' \u00B7 ' + (U.deckIdx + 1) + '/' + U.deckLen + ' \u2014 ' + t;
    document.title = t;
  }
  function touchStudy() {
    if (U.cardWord) P.setLastStudy(U.cardWord.id, position().mode);
  }
  /** Move inside the current deck. dir: 'next' | 'prev' | null (no slide animation). */
  function goIndex(i, dir) {
    var deck = curDeck();
    if (!deck.length) return false;
    i = Math.max(0, Math.min(deck.length - 1, i));
    var cur = indexIn(deck, position().wordId);
    if (i === cur) return false;
    var w = deck[i];
    U.flipped = false; U.dir = dir;
    P.setPosition({ wordId: w.id });
    P.setLastStudy(w.id, position().mode);
    renderAll();
    return true;
  }
  function stepNext() {
    var deck = curDeck(), i = indexIn(deck, position().wordId);
    if (i >= deck.length - 1) { ui.toast(position().mode === 'flashcards' ? 'That was the last word of ' + vocab.lessonById[position().lessonId].title + '.' : 'End of the deck.', { duration: 1800 }); return false; }
    return goIndex(i + 1, 'next');
  }
  function stepPrev() {
    var deck = curDeck(), i = indexIn(deck, position().wordId);
    if (i <= 0) { ui.toast('This is the first word.', { duration: 1500 }); return false; }
    return goIndex(i - 1, 'prev');
  }
  function jumpBy(n) { var deck = curDeck(), i = indexIn(deck, position().wordId); goIndex(i + n, null); }

  function setMode(m) {
    var p = position();
    if (p.mode === m) return;
    U.flipped = false; U.dir = null;
    P.setPosition({ mode: m });
    if (m === 'list') U.pendingScroll = position().wordId;
    renderAll();
  }
  function selectLesson(id) {
    closeDrawer();
    var p = position(), L = vocab.lessonById[id];
    U.flipped = false; U.dir = null;
    if (p.mode === 'list') {
      P.setPosition({ lessonId: id, wordId: L.words[Math.min(P.state().lessonIndex[id] || 0, L.words.length - 1)].id });
      renderSidebar();
      if (U.listView) { U.listView.openLesson(id); var s = document.getElementById('lg-' + id); if (s) s.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
      return;
    }
    if (p.mode === 'flashcards') {
      var idx = Math.min(P.state().lessonIndex[id] || 0, L.words.length - 1);
      P.setPosition({ wordId: L.words[idx].id }); touchStudy(); P.setLastStudy(L.words[idx].id, 'flashcards');
    } else {
      var deck = deckFor(p.mode, 'lesson', id);
      if (p.scope[p.mode] === 'lesson') {
        P.setPosition({ wordId: (deck[0] || L.words[0]).id });
      } else if (deck.length) {
        P.setPosition({ wordId: deck[0].id });
      } else {
        ui.toast('No ' + (p.mode === 'review' ? 'review' : 'bookmarked') + ' words in ' + L.title + '.', { duration: 2200 });
        return;
      }
    }
    renderAll();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  function studyLesson(id) {
    var L = vocab.lessonById[id];
    U.flipped = false; U.dir = null;
    var idx = Math.min(P.state().lessonIndex[id] || 0, L.words.length - 1);
    P.setPosition({ mode: 'flashcards', wordId: L.words[idx].id });
    P.setLastStudy(L.words[idx].id, 'flashcards');
    renderAll(); window.scrollTo({ top: 0, behavior: 'auto' });
  }
  function openCardFor(w) {
    var p = position();
    if (p.mode === 'review' || p.mode === 'bookmarks') P.setView(p.mode, 'cards');
    U.flipped = false; U.dir = null;
    P.setPosition({ wordId: w.id });
    P.setLastStudy(w.id, p.mode === 'list' ? 'flashcards' : p.mode);
    if (p.mode === 'list') P.setPosition({ mode: 'flashcards' });
    renderAll(); window.scrollTo({ top: 0, behavior: 'auto' });
  }
  function goLast() {
    var ls = P.state().lastStudy;
    if (!ls) return;
    var w = vocab.byId[ls.wordId], mode = ls.mode;
    if (!w) return;
    if (mode !== 'flashcards' && !inDeck(w, mode)) mode = 'flashcards';
    U.flipped = false; U.dir = null;
    var p = { mode: mode, wordId: w.id };
    if (mode === 'review' || mode === 'bookmarks') P.setView(mode, 'cards');
    P.setPosition(p);
    renderAll(); window.scrollTo({ top: 0, behavior: 'auto' });
    ui.toast('Back at ' + w.lessonTitle + ' \u00B7 word ' + (w.index + 1) + ': ' + w.it, { duration: 2200 });
  }

  /* ------------------------------------------------------------ actions on words */
  function markWord(w, status, fromCard) {
    var p = position();
    var next = P.toggleStatus(w.id, status);
    if (fromCard) P.setLastStudy(w.id, p.mode);
    if (fromCard && p.mode === 'review' && next !== 'review') { U.flipped = false; U.dir = 'next'; renderAll(); return; }
    refreshLight();
    if (fromCard && next && P.state().settings.autoAdvance) setTimeout(function () { if (U.cardWord && U.cardWord.id === w.id) stepNext(); }, 260);
  }
  function bookmarkWord(w, fromCard) {
    var p = position();
    var on = P.toggleBookmark(w.id);
    ui.toast(on ? 'Bookmarked' : 'Bookmark removed', { duration: 1300 });
    if (fromCard) P.setLastStudy(w.id, p.mode);
    if (fromCard && p.mode === 'bookmarks' && !on) { U.flipped = false; U.dir = 'next'; renderAll(); return; }
    refreshLight();
  }
  function refreshLight() {
    renderSidebar(); renderModebar(); paintProgress();
    if (U.card) { U.card.update(); updateActionStates(); }
    if (U.listView) U.listView.refresh();
  }

  /* ------------------------------------------------------------ sidebar */
  function renderSidebar() {
    var nav = $('#lesson-nav'), cur = position().lessonId;
    clear(nav);
    vocab.lessons.forEach(function (L) {
      var s = P.lessonStats(L.id), pct = function (n) { return (n / s.total * 100) + '%'; };
      var active = L.id === cur;
      nav.appendChild(el('button', {
        class: 'lesson-item' + (active ? ' active' : '') + (s.complete ? ' complete' : ''), type: 'button',
        'aria-current': active ? 'true' : null, 'data-focus-key': 'lesson-' + L.id,
        onclick: function () { selectLesson(L.id); }
      },
        el('span', { class: 'li-num' }, s.complete ? icon('check', { size: 16, stroke: 2.6 }) : String(L.number)),
        el('span', { class: 'li-main' },
          el('span', { class: 'li-title' }, L.title),
          el('span', { class: 'li-sub' }, s.known + '/' + s.total + ' known' + (s.review ? ' \u00B7 ' + s.review + ' review' : '')),
          el('span', { class: 'mini-bar', role: 'presentation' }, el('i', { class: 'k', style: 'width:' + pct(s.known) }), el('i', { class: 'r', style: 'width:' + pct(s.review) }))
        )
      ));
    });
  }

  /* ------------------------------------------------------------ mode bar */
  function renderModebar() {
    var host = $('#modebar'), p = position(), o = P.overall(), st = P.state();
    clear(host);
    var tabs = [
      ['flashcards', 'cards', 'Flashcards', null],
      ['list', 'list', 'Vocabulary list', null],
      ['review', 'refresh', 'Review', o.review],
      ['bookmarks', 'bookmark', 'Bookmarks', o.bookmarks]
    ];
    var tablist = el('div', { class: 'tabs', role: 'group', 'aria-label': 'Study mode' });
    tabs.forEach(function (t) {
      tablist.appendChild(el('button', {
        class: 'tab' + (p.mode === t[0] ? ' active' : ''), type: 'button', 'aria-pressed': String(p.mode === t[0]), 'data-focus-key': 'tab-' + t[0],
        onclick: function () { setMode(t[0]); }
      }, icon(t[1], { size: 18 }), el('span', { class: 'tab-label' }, t[2]), t[3] !== null ? el('span', { class: 'count' }, String(t[3])) : null));
    });
    var ls = st.lastStudy, lw = ls && vocab.byId[ls.wordId];
    var last = el('button', {
      class: 'btn btn-ghost last-btn', type: 'button', disabled: !lw, 'data-focus-key': 'last',
      title: lw ? 'Go to ' + lw.lessonTitle + ', word ' + (lw.index + 1) + ' (' + lw.it + ')' : 'No last position yet', onclick: goLast
    }, icon('history', { size: 18 }),
      el('span', { class: 'last-text' }, el('span', { class: 'last-label' }, 'Last position'),
        lw ? el('span', { class: 'last-sub' }, 'L' + lw.lessonNumber + ' \u00B7 #' + (lw.index + 1)) : null));
    host.appendChild(el('div', { class: 'modebar-row' }, tablist, last));

    // sub controls
    var sub = null;
    if (p.mode === 'review' || p.mode === 'bookmarks') {
      var m = p.mode;
      sub = el('div', { class: 'subbar' },
        segmented('Scope', [['all', 'All lessons'], ['lesson', vocab.lessonById[p.lessonId].title]], p.scope[m], function (v) { P.setScope(m, v); U.flipped = false; renderAll(); }),
        segmented('Layout', [['cards', 'Cards'], ['list', 'List']], p.view[m], function (v) { P.setView(m, v); U.flipped = false; renderAll(); })
      );
    } else if (p.mode === 'list') {
      sub = el('div', { class: 'subbar' },
        el('button', { class: 'btn btn-small', type: 'button', onclick: function () { if (U.listView) U.listView.expandAll(true); } }, 'Expand all'),
        el('button', { class: 'btn btn-small', type: 'button', onclick: function () { if (U.listView) U.listView.expandAll(false); } }, 'Collapse all'));
    }
    if (sub) host.appendChild(sub);
  }
  function segmented(label, options, value, onChange) {
    return el('div', { class: 'seg-ctl', role: 'group', 'aria-label': label },
      options.map(function (o) {
        return el('button', { class: 'seg-opt' + (o[0] === value ? ' on' : ''), type: 'button', 'aria-pressed': String(o[0] === value), onclick: function () { if (o[0] !== value) onChange(o[0]); } }, o[1]);
      }));
  }

  /* ------------------------------------------------------------ progress panel */
  function barNode(cls) { return el('span', { class: 'bar ' + (cls || ''), role: 'presentation' }, el('i', { class: 'k' }), el('i', { class: 'r' })); }

  function renderProgress() {
    var host = $('#progress-panel'), p = position(), card = isCardMode();
    var deck = card ? curDeck() : [];
    var key = [p.mode, card ? p.scope[p.mode] || '' : '', card ? p.lessonId : '', deck.length, card ? 1 : 0].join('|');
    if (U.pp && U.ppKey === key && host.firstChild) { paintProgress(); return; }
    clear(host);
    var pp = { card: card, segs: [] };
    pp.overallBar = barNode('overall'); pp.overallText = el('span', { class: 'pp-num' });
    pp.lessonBar = barNode('lesson'); pp.lessonText = el('span', { class: 'pp-num' });
    host.appendChild(el('div', { class: 'pp-top' },
      el('div', { class: 'pp-item' }, el('span', { class: 'pp-label' }, 'Overall'), pp.overallBar, pp.overallText),
      el('div', { class: 'pp-item' }, pp.lessonLabel = el('span', { class: 'pp-label' }, ''), pp.lessonBar, pp.lessonText)
    ));
    if (card && deck.length) {
      pp.strip = el('div', { class: 'strip', role: 'presentation' });
      deck.forEach(function (w, i) {
        var s = el('span', { class: 'seg', 'data-i': String(i), title: (i + 1) + '. ' + w.it });
        pp.segs.push(s); pp.strip.appendChild(s);
      });
      pp.slider = el('input', { class: 'scrub', type: 'range', min: '1', max: String(deck.length), value: '1', step: '1', 'aria-label': 'Jump to word' });
      pp.slider.addEventListener('input', function () { goIndex(parseInt(pp.slider.value, 10) - 1, null); });
      var jump = function (label, ic, fn, k) { return el('button', { class: 'icon-btn jump-btn', type: 'button', 'aria-label': label, title: label, 'data-focus-key': k, onclick: fn }, icon(ic, { size: 18 })); };
      pp.pos = el('span', { class: 'pp-pos' });
      host.appendChild(el('div', { class: 'pp-nav' },
        el('div', { class: 'pp-navrow' },
          jump('First word', 'first', function () { goIndex(0, null); }, 'j-first'),
          jump('Back 10 words', 'left', function () { jumpBy(-10); }, 'j-back'),
          el('div', { class: 'strip-wrap' }, pp.strip),
          jump('Forward 10 words', 'right', function () { jumpBy(10); }, 'j-fwd'),
          jump('Last word', 'last', function () { goIndex(deck.length - 1, null); }, 'j-last')),
        el('div', { class: 'pp-sliderrow' }, pp.pos, pp.slider, el('span', { class: 'legend', 'aria-hidden': 'true' },
          el('i', { class: 'lg new' }), 'New', el('i', { class: 'lg known' }), 'Known', el('i', { class: 'lg review' }), 'Review', el('i', { class: 'lg cur' }), 'Current'))
      ));
      // click / mouse-drag scrubbing (touch keeps native horizontal scrolling; tap selects)
      var dragging = false, last = -1;
      var pick = function (e) {
        var t = document.elementFromPoint(e.clientX, e.clientY);
        if (t && t.classList && t.classList.contains('seg')) {
          var i = parseInt(t.getAttribute('data-i'), 10);
          if (i !== last) { last = i; goIndex(i, null); }
        }
      };
      pp.strip.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse') { dragging = true; last = -1; pp.strip.setPointerCapture(e.pointerId); pick(e); e.preventDefault(); }
      });
      pp.strip.addEventListener('pointermove', function (e) { if (dragging) pick(e); });
      var stop = function () { dragging = false; };
      pp.strip.addEventListener('pointerup', stop); pp.strip.addEventListener('pointercancel', stop);
      pp.strip.addEventListener('click', function (e) {
        if (e.detail === 0 || (e.pointerType && e.pointerType !== 'mouse') || !dragging) {
          var t = e.target; if (t.classList && t.classList.contains('seg') && U.pp && U.pp.card) { var i = parseInt(t.getAttribute('data-i'), 10); if (i !== last) goIndex(i, null); }
        }
      });
    }
    U.pp = pp; U.ppKey = key;
    paintProgress();
  }

  function paintProgress() {
    var pp = U.pp; if (!pp) return;
    var p = position(), o = P.overall(), L = vocab.lessonById[p.lessonId], s = P.lessonStats(L.id);
    var set = function (bar, known, review, total) {
      bar.querySelector('.k').style.width = (known / total * 100) + '%';
      bar.querySelector('.r').style.width = (review / total * 100) + '%';
    };
    set(pp.overallBar, o.known, o.review, o.total);
    pp.overallText.textContent = o.known + ' / ' + o.total + ' known \u00B7 ' + o.lessonsDone + '/' + o.lessons + ' lessons done';
    set(pp.lessonBar, s.known, s.review, s.total);
    pp.lessonLabel.textContent = L.title;
    pp.lessonText.textContent = s.known + ' / ' + s.total + ' known' + (s.review ? ' \u00B7 ' + s.review + ' review' : '');
    if (pp.card && pp.segs.length) {
      var deck = curDeck();
      var idx = indexIn(deck, p.wordId);
      pp.segs.forEach(function (seg, i) {
        var st = P.statusOf(deck[i].id);
        seg.className = 'seg ' + (st || 'new') + (i === idx ? ' cur' : '');
      });
      pp.slider.value = String(idx + 1);
      pp.pos.textContent = (idx + 1) + ' / ' + deck.length;
      var cur = pp.segs[idx];
      if (cur) {
        var sw = pp.strip, target = cur.offsetLeft - sw.clientWidth / 2 + cur.offsetWidth / 2;
        if (Math.abs(sw.scrollLeft - target) > sw.clientWidth * 0.3 || cur.offsetLeft < sw.scrollLeft || cur.offsetLeft > sw.scrollLeft + sw.clientWidth - 8) sw.scrollLeft = target;
      }
    }
  }

  /* ------------------------------------------------------------ views */
  function renderView() {
    var host = $('#view'), p = position();
    clear(host); U.card = null; U.cardWord = null; U.listView = null;
    if (p.mode === 'list') return renderList(host);
    if ((p.mode === 'review' || p.mode === 'bookmarks') && p.view[p.mode] === 'list') return renderDeckList(host);
    return renderCards(host);
  }

  function emptyState(mode) {
    var p = position(), m = mode, scope = p.scope[m];
    var title = m === 'review' ? 'Nothing to review yet' : 'No bookmarks yet';
    var text = m === 'review'
      ? 'While studying, press \u201CNeeds review\u201D on a card. Those words collect here so you can drill them.'
      : 'Tap the bookmark icon on any card or list row to save a word here.';
    var otherHas = (m === 'review' ? o() .review : o().bookmarks) > 0 && scope === 'lesson';
    function o() { return P.overall(); }
    return el('div', { class: 'empty' },
      el('div', { class: 'empty-ico' }, icon(m === 'review' ? 'refresh' : 'bookmark', { size: 34 })),
      el('h3', null, otherHas ? 'None in ' + vocab.lessonById[p.lessonId].title : title),
      el('p', null, otherHas ? 'You have words in other lessons. Switch the scope to see them.' : text),
      otherHas ? el('button', { class: 'btn btn-primary', type: 'button', onclick: function () { P.setScope(m, 'all'); renderAll(); } }, 'Show all lessons')
               : el('button', { class: 'btn btn-primary', type: 'button', onclick: function () { setMode('flashcards'); } }, 'Go to flashcards'));
  }

  function renderCards(host) {
    var p = position(), deck = curDeck();
    U.deck = deck; U.deckLen = deck.length;
    if (!deck.length) { host.appendChild(emptyState(p.mode)); U.pp = null; U.ppKey = null; return; }
    var idx = indexIn(deck, p.wordId), w = deck[idx];
    if (w.id !== p.wordId) P.setPosition({ wordId: w.id });
    U.deckIdx = idx; U.cardWord = w;

    var card = IVM.Cards.render(w, {
      flipped: U.flipped,
      onFlip: function (f) { U.flipped = f; touchStudy(); },
      onBookmark: function () { bookmarkWord(w, true); }
    });
    U.card = card;
    if (U.dir) { card.root.classList.add('enter-' + U.dir); U.dir = null; }
    IVM.Cards.attachSwipe(card.root, card.card, { next: stepNext, prev: stepPrev });

    var scopeLabel = p.mode === 'flashcards' ? w.lessonTitle : (p.mode === 'review' ? 'Review deck' : 'Bookmarks') + (p.scope[p.mode] === 'lesson' ? ' \u00B7 ' + w.lessonTitle : ' \u00B7 all lessons');
    var meta = el('div', { class: 'stage-meta' },
      el('span', { class: 'stage-count', 'aria-live': 'polite' }, 'Word ', el('strong', null, String(idx + 1)), ' of ' + deck.length),
      el('span', { class: 'stage-scope' }, scopeLabel));

    U.btn = {};
    var mk = function (key, cls, ic, label, fn, extra) {
      var b = el('button', { class: 'btn ' + cls, type: 'button', 'data-focus-key': key, 'data-act': key, onclick: fn }, icon(ic, { size: 19 }), el('span', null, label));
      U.btn[key] = b; return b;
    };
    var actions = el('div', { class: 'actions' },
      mk('prev', 'btn-nav a-prev', 'left', 'Previous', stepPrev),
      mk('review', 'btn-review a-review', 'refresh', 'Needs review', function () { markWord(w, 'review', true); }),
      mk('known', 'btn-known a-known', 'check', 'Known', function () { markWord(w, 'known', true); }),
      mk('next', 'btn-nav a-next', 'right', 'Next', stepNext)
    );
    var extra = el('div', { class: 'actions-extra' },
      el('button', { class: 'btn btn-ghost btn-small', type: 'button', 'data-focus-key': 'flip', onclick: function () { card.setFlipped(!card.isFlipped()); } }, icon('flip', { size: 16 }), 'Flip'),
      el('button', { class: 'btn btn-ghost btn-small', type: 'button', 'data-focus-key': 'bm', 'data-act': 'bm', onclick: function () { bookmarkWord(w, true); } }, icon('bookmark', { size: 16 }), el('span', { class: 'bm-label' }, 'Bookmark')),
      el('span', { class: 'swipe-hint' }, 'Swipe \u2190 \u2192 on the card'));
    U.btn.bm = extra.querySelector('[data-act="bm"]');

    host.appendChild(el('div', { class: 'stage' }, meta, card.root, actions, extra));
    updateActionStates();
    if (U.btn.prev) U.btn.prev.disabled = idx === 0;
    if (U.btn.next) U.btn.next.disabled = idx === deck.length - 1;
  }
  function updateActionStates() {
    var w = U.cardWord; if (!w || !U.btn) return;
    var st = P.statusOf(w.id), bm = P.isBookmarked(w.id);
    if (U.btn.known) { U.btn.known.classList.toggle('on', st === 'known'); U.btn.known.setAttribute('aria-pressed', String(st === 'known')); }
    if (U.btn.review) { U.btn.review.classList.toggle('on', st === 'review'); U.btn.review.setAttribute('aria-pressed', String(st === 'review')); }
    if (U.btn.bm) {
      U.btn.bm.classList.toggle('on', bm); U.btn.bm.setAttribute('aria-pressed', String(bm));
      var svg = U.btn.bm.querySelector('svg'); if (svg) svg.setAttribute('fill', bm ? 'currentColor' : 'none');
      var lab = U.btn.bm.querySelector('.bm-label'); if (lab) lab.textContent = bm ? 'Bookmarked' : 'Bookmark';
    }
  }

  function listCallbacks() {
    return {
      onStatus: function (w, s) { markWord(w, s, false); },
      onBookmark: function (w) { bookmarkWord(w, false); },
      onTouch: function (w) { P.setPosition({ wordId: w.id }); renderSidebar(); }
    };
  }
  function renderList(host) {
    var p = position(), cb = listCallbacks();
    var open = p.openLessons.length ? p.openLessons : [p.lessonId];
    var lv = IVM.ListView.create({
      groups: vocab.lessons.map(function (L) { return { lesson: L, words: L.words }; }),
      initialOpen: open, showStudy: true,
      onToggle: function (ids) { P.setOpenLessons(ids); },
      onStudy: studyLesson, onOpenCard: openCardFor,
      onComplete: function (id) { var on = P.toggleLessonComplete(id); ui.toast(vocab.lessonById[id].title + (on ? ' marked as completed' : ' marked as not completed'), { duration: 1800 }); refreshLight(); },
      onStatus: cb.onStatus, onBookmark: cb.onBookmark, onTouch: cb.onTouch
    });
    U.listView = lv;
    host.appendChild(lv.root);
    if (U.pendingScroll) { var id = U.pendingScroll; U.pendingScroll = null; lv.scrollTo(id.id || id, !!id.expand); }
  }
  function renderDeckList(host) {
    var p = position(), m = p.mode, cb = listCallbacks(), deck = curDeck();
    if (!deck.length) { host.appendChild(emptyState(m)); return; }
    var groups = vocab.lessons.map(function (L) { return { lesson: L, words: deck.filter(function (w) { return w.lessonId === L.id; }) }; })
      .filter(function (g) { return g.words.length; });
    var lv = IVM.ListView.create({
      groups: groups, partial: true, initialOpen: groups.map(function (g) { return g.lesson.id; }), showStudy: false,
      onOpenCard: openCardFor, onStatus: cb.onStatus, onBookmark: cb.onBookmark, onTouch: cb.onTouch
    });
    U.listView = lv;
    host.appendChild(lv.root);
    if (U.pendingScroll) { var id = U.pendingScroll; U.pendingScroll = null; lv.scrollTo(id.id || id, !!id.expand); }
  }

  /* ------------------------------------------------------------ global search UI */
  var S = { results: [], active: -1, q: '' };
  function highlight(text, q) {
    var frag = document.createDocumentFragment(), lower = text.toLowerCase();
    var terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean), at = -1, len = 0;
    for (var i = 0; i < terms.length; i++) { var k = lower.indexOf(terms[i]); if (k >= 0 && (at < 0 || k < at)) { at = k; len = terms[i].length; } }
    if (at < 0) { frag.appendChild(document.createTextNode(text)); return frag; }
    frag.appendChild(document.createTextNode(text.slice(0, at)));
    frag.appendChild(el('mark', null, text.slice(at, at + len)));
    frag.appendChild(document.createTextNode(text.slice(at + len)));
    return frag;
  }
  function initSearch() {
    var input = $('#global-search'), box = $('#search-results'), clearBtn = $('#search-clear');
    function close() { box.hidden = true; input.setAttribute('aria-expanded', 'false'); S.active = -1; input.removeAttribute('aria-activedescendant'); }
    function setActive(i) {
      var items = box.querySelectorAll('.result');
      if (!items.length) return;
      S.active = (i + items.length) % items.length;
      items.forEach(function (n, k) { n.classList.toggle('active', k === S.active); n.setAttribute('aria-selected', String(k === S.active)); });
      var a = items[S.active]; input.setAttribute('aria-activedescendant', a.id);
      a.scrollIntoView({ block: 'nearest' });
    }
    function render() {
      var q = input.value; S.q = q;
      clearBtn.hidden = !q;
      if (!q.trim()) { close(); return; }
      var r = IVM.Search.query(q, 50); S.results = r.results;
      clear(box);
      box.appendChild(el('div', { class: 'results-head' }, r.total ? r.total + (r.total === 1 ? ' result' : ' results') + (r.total > r.results.length ? ' (showing first ' + r.results.length + ')' : '') : 'No results for \u201C' + q.trim() + '\u201D'));
      r.results.forEach(function (res, i) {
        var w = res.word, f = res.fields;
        var chips = [el('span', { class: 'chip chip-small' }, w.lessonTitle), el('span', { class: 'chip chip-small' }, w.pos)];
        ['fa', 'exIt', 'exFa', 'gram', 'lesson'].forEach(function (k) { if (f.indexOf(k) !== -1 && !(k === 'fa' || k === 'it')) chips.push(el('span', { class: 'chip chip-match' }, IVM.Search.labelOf(k))); });
        var showEx = (f.indexOf('exIt') !== -1 || f.indexOf('exFa') !== -1) && f.indexOf('it') === -1 && f.indexOf('fa') === -1;
        var item = el('button', { class: 'result', type: 'button', role: 'option', id: 'sr-' + i, 'aria-selected': 'false', onclick: function () { openFromSearch(w); } },
          el('span', { class: 'r-main' },
            el('b', { class: 'r-it', lang: 'it', dir: 'ltr' }, highlight(w.it, q)),
            el('span', { class: 'r-fa fa', lang: 'fa', dir: 'rtl' }, highlight(w.fa, q))),
          el('span', { class: 'r-meta' }, chips),
          showEx ? el('span', { class: 'r-ex', lang: f.indexOf('exFa') !== -1 && f.indexOf('exIt') === -1 ? 'fa' : 'it' }, highlight(f.indexOf('exFa') !== -1 && f.indexOf('exIt') === -1 ? w.example.fa : w.example.it.replace(/\*/g, ''), q)) : null);
        box.appendChild(item);
      });
      box.hidden = false; input.setAttribute('aria-expanded', 'true'); S.active = -1;
    }
    input.addEventListener('input', render);
    input.addEventListener('focus', function () { if (input.value.trim()) render(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (box.hidden) render(); setActive(S.active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(S.active - 1); }
      else if (e.key === 'Enter') { var i = S.active >= 0 ? S.active : 0; if (S.results[i]) { e.preventDefault(); openFromSearch(S.results[i].word); } }
      else if (e.key === 'Escape') { if (!box.hidden) close(); else { input.value = ''; clearBtn.hidden = true; input.blur(); } }
    });
    clearBtn.addEventListener('click', function () { input.value = ''; clearBtn.hidden = true; close(); input.focus(); });
    document.addEventListener('click', function (e) { if (!e.target.closest('.search')) close(); });
    S.close = close;
  }
  /** Jump to a search result, whatever mode is active. */
  function openFromSearch(w) {
    if (S.close) S.close();
    $('#global-search').blur();
    closeDrawer();
    var p = position(), m = p.mode;
    U.flipped = false; U.dir = null;
    if (m === 'list') {
      P.setPosition({ wordId: w.id }); U.pendingScroll = { id: w.id, expand: true };
      renderAll();
    } else if (m === 'flashcards') {
      P.setPosition({ wordId: w.id }); P.setLastStudy(w.id, 'flashcards');
      renderAll(); window.scrollTo({ top: 0, behavior: 'auto' });
    } else {
      var scope = p.scope[m], okLesson = scope !== 'lesson' || true;
      if (inDeck(w, m)) {
        var asList = p.view[m] === 'list';
        P.setPosition({ wordId: w.id });
        if (asList) U.pendingScroll = { id: w.id, expand: true };
        renderAll(); if (!asList) window.scrollTo({ top: 0, behavior: 'auto' });
      } else {
        P.setPosition({ mode: 'flashcards', wordId: w.id }); P.setLastStudy(w.id, 'flashcards');
        renderAll(); window.scrollTo({ top: 0, behavior: 'auto' });
        ui.toast('\u201C' + w.it + '\u201D is not in your ' + (m === 'review' ? 'review' : 'bookmarks') + ' - opened in Flashcards.', { duration: 3000 });
      }
    }
  }

  /* ------------------------------------------------------------ theme, drawer, settings */
  function systemDark() { return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches; }
  function effectiveTheme() { var t = P.state().settings.theme; return t === 'auto' ? (systemDark() ? 'dark' : 'light') : t; }
  function applyTheme() {
    var t = P.state().settings.theme;
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('ivm.theme', t); } catch (e) {}
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = el('meta', { name: 'theme-color' }); document.head.appendChild(meta); }
    meta.setAttribute('content', effectiveTheme() === 'dark' ? '#121a16' : '#f6f1e8');
    var b = $('#btn-theme'); clear(b); b.appendChild(icon(effectiveTheme() === 'dark' ? 'sun' : 'moon'));
    b.setAttribute('aria-label', effectiveTheme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }
  function toggleDrawer(open) {
    var on = open === undefined ? !document.body.classList.contains('drawer-open') : open;
    document.body.classList.toggle('drawer-open', on);
    $('#scrim').hidden = !on;
    $('#btn-lessons').setAttribute('aria-expanded', String(on));
  }
  function closeDrawer() { toggleDrawer(false); }

  function exportProgress() {
    var d = new Date(), pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var name = 'italian-vocabulary-progress-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.json';
    IVM.Backup.download(name, P.exportDoc());
    ui.toast('Progress exported (' + name + ').');
  }
  function importProgress(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onerror = function () { ui.toast('Could not read that file.', { type: 'warn' }); };
    reader.onload = function () {
      var r = IVM.Backup.parseImport(String(reader.result), vocab);
      if (!r.ok) {
        ui.openDialog(el('div', { class: 'dlg-box' }, el('h2', { class: 'dlg-title' }, 'Import failed'),
          el('div', { class: 'dlg-body' }, el('ul', { class: 'plain-list' }, r.errors.map(function (e) { return el('li', null, e); }))),
          el('div', { class: 'dlg-actions' }, el('button', { class: 'btn btn-primary', type: 'button', onclick: ui.closeDialog }, 'OK'))));
        return;
      }
      var cur = P.overall(), s = r.summary;
      var body = el('div', null,
        el('p', null, 'This will ', el('strong', null, 'replace'), ' your current progress (' + cur.known + ' known, ' + cur.review + ' to review, ' + cur.bookmarks + ' bookmarks) with:'),
        el('ul', { class: 'plain-list' },
          el('li', null, s.known + ' known words'), el('li', null, s.review + ' words to review'),
          el('li', null, s.bookmarks + ' bookmarks'), el('li', null, s.completed + ' completed lessons'),
          s.exportedAt ? el('li', null, 'Exported on ' + new Date(s.exportedAt).toLocaleString()) : null),
        r.warnings.length ? el('div', { class: 'note-warn' }, r.warnings.map(function (w) { return el('p', null, w); })) : null,
        el('p', { class: 'muted' }, 'Tip: export your current progress first if you want to keep it.'));
      ui.confirmDialog({ title: 'Import progress?', body: body, confirmText: 'Replace my progress', danger: true }).then(function (yes) {
        if (!yes) return;
        U.flipped = false;
        P.replaceWith(r.progress);
        ui.toast('Progress imported.');
      });
    };
    reader.readAsText(file);
  }

  function profileLink() {
    var c = IVM.config.profile;
    if (c.linkedin) {
      return el('a', { class: 'icon-btn li-link', href: c.linkedin, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'LinkedIn profile of ' + c.name, title: 'LinkedIn' }, icon('linkedin'));
    }
    return el('button', { class: 'icon-btn li-link li-missing', type: 'button', 'aria-label': 'LinkedIn (URL not configured yet)', title: 'LinkedIn URL not set - edit profile.linkedin in js/config.js',
      onclick: function () { ui.toast('LinkedIn URL not set yet. Add it in js/config.js (profile.linkedin).', { duration: 4500 }); } }, icon('linkedin'));
  }
  function renderFooter() {
    var host = $('#site-footer'), c = IVM.config;
    clear(host);
    host.appendChild(el('div', { class: 'footer-in' },
      el('span', { class: 'footer-text' }, 'Creato da ', c.profile.linkedin
        ? el('a', { href: c.profile.linkedin, target: '_blank', rel: 'noopener noreferrer' }, 'Homayoun Fallahi')
        : el('strong', null, 'Homayoun Fallahi')),
      el('span', { class: 'footer-links' }, profileLink(),
        c.repoUrl ? el('a', { class: 'icon-btn', href: c.repoUrl, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Source code on GitHub', title: 'GitHub' }, icon('github')) : null)));
  }

  function openSettings() {
    var st = P.state().settings, o = P.overall();
    var themeCtl = segmented('Theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], st.theme, function (v) { P.setSetting('theme', v); applyTheme(); openSettings(); });

    var voices = IVM.Speech.voices();
    var sel = el('select', { id: 'voice-select', class: 'select', 'aria-label': 'Italian voice' });
    if (!IVM.Speech.supported) sel.appendChild(el('option', { value: '' }, 'Speech is not supported in this browser'));
    else if (!voices.length) sel.appendChild(el('option', { value: '' }, 'No Italian voice found - using device default'));
    else {
      sel.appendChild(el('option', { value: '' }, 'Best available (automatic)'));
      voices.forEach(function (v) { sel.appendChild(el('option', { value: v.voiceURI }, v.name + ' (' + v.lang + ')')); });
    }
    sel.disabled = !voices.length; sel.value = st.voiceURI || '';
    sel.addEventListener('change', function () { P.setSetting('voiceURI', sel.value); });
    var rate = el('input', { type: 'range', min: '0.5', max: '1.2', step: '0.05', value: String(st.rate), 'aria-label': 'Speech speed', class: 'range' });
    var rateOut = el('output', null, st.rate.toFixed(2) + '\u00D7');
    rate.addEventListener('input', function () { rateOut.textContent = parseFloat(rate.value).toFixed(2) + '\u00D7'; });
    rate.addEventListener('change', function () { P.setSetting('rate', parseFloat(rate.value)); });
    var auto = el('input', { type: 'checkbox', id: 'auto-adv' }); auto.checked = !!st.autoAdvance;
    auto.addEventListener('change', function () { P.setSetting('autoAdvance', auto.checked); });
    var file = el('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', id: 'import-file', 'aria-label': 'Choose progress file' });
    file.addEventListener('change', function () { importProgress(file.files[0]); file.value = ''; });

    var box = el('div', { class: 'dlg-box dlg-settings' },
      el('div', { class: 'dlg-head' }, el('h2', { class: 'dlg-title' }, 'Settings & backup'),
        el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: ui.closeDialog }, icon('close'))),
      el('section', { class: 'set-sec' }, el('h3', null, 'Appearance'), themeCtl),
      el('section', { class: 'set-sec' }, el('h3', null, 'Pronunciation (Italian, it-IT)'),
        el('label', { class: 'field' }, el('span', null, 'Voice'), sel),
        el('label', { class: 'field' }, el('span', null, 'Speed'), el('span', { class: 'field-inline' }, rate, rateOut)),
        el('button', { class: 'btn btn-small', type: 'button', onclick: function (e) { IVM.Speech.speak('Buongiorno! Come stai oggi?', e.currentTarget); } }, icon('speaker', { size: 16 }), 'Play a sample')),
      el('section', { class: 'set-sec' }, el('h3', null, 'Studying'),
        el('label', { class: 'check' }, auto, el('span', null, 'Go to the next card after marking Known / Needs review'))),
      el('section', { class: 'set-sec' }, el('h3', null, 'Your progress'),
        el('p', { class: 'muted' }, o.known + ' known \u00B7 ' + o.review + ' to review \u00B7 ' + o.bookmarks + ' bookmarks \u00B7 ' + o.lessonsDone + ' lessons completed. Saved automatically in this browser' + (IVM.Storage.available ? '.' : ' (storage is unavailable - use export!).')),
        el('div', { class: 'btn-row' },
          el('button', { class: 'btn', type: 'button', onclick: exportProgress }, icon('download', { size: 17 }), 'Export progress'),
          el('label', { class: 'btn', for: 'import-file', tabindex: '0', onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } } }, icon('upload', { size: 17 }), 'Import progress'),
          file,
          el('button', { class: 'btn btn-danger-ghost', type: 'button', onclick: function () {
            ui.confirmDialog({ title: 'Reset all progress?', body: 'This deletes your known / review marks, bookmarks, completed lessons and last position on this device. Export a backup first if you might want them again.', confirmText: 'Reset everything', danger: true })
              .then(function (yes) { if (yes) { U.flipped = false; P.reset(); ui.toast('Progress reset.'); } });
          } }, icon('trash', { size: 17 }), 'Reset'))),
      el('section', { class: 'set-sec' }, el('h3', null, 'Keyboard shortcuts'),
        el('dl', { class: 'keys' },
          kd('\u2190 / \u2192', 'Previous / next word'), kd('Space', 'Flip card'), kd('K', 'Known'), kd('R', 'Needs review'),
          kd('B', 'Bookmark'), kd('S', 'Hear the word'), kd('E', 'Hear the example'), kd('/', 'Search'))),
      el('section', { class: 'set-sec about' }, el('h3', null, 'About'),
        el('p', null, 'Built by ', el('strong', null, IVM.config.profile.name), ' ', profileLink()),
        el('p', { class: 'muted' }, vocab.meta.totalWords + ' words in ' + vocab.meta.totalLessons + ' lessons \u00B7 source: ' + vocab.meta.source + '.'))
    );
    ui.openDialog(box, { wide: true });
  }
  function kd(k, d) { return [el('dt', null, el('kbd', null, k)), el('dd', null, d)]; }

  /* ------------------------------------------------------------ keyboard */
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, tag = t && t.tagName;
    var typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
    if (document.getElementById('dlg').open) return;
    if (e.key === '/' && !typing) { e.preventDefault(); $('#global-search').focus(); return; }
    if (e.key === 'Escape' && document.body.classList.contains('drawer-open')) { closeDrawer(); return; }
    if (typing) return;
    if (!isCardMode() || !U.card) return;
    var w = U.cardWord, k = e.key.toLowerCase();
    if (e.key === 'ArrowRight') { e.preventDefault(); stepNext(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepPrev(); }
    else if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'A') { e.preventDefault(); U.card.setFlipped(!U.card.isFlipped()); }
    else if (k === 'k') markWord(w, 'known', true);
    else if (k === 'r') markWord(w, 'review', true);
    else if (k === 'b') bookmarkWord(w, true);
    else if (k === 's') IVM.Speech.speak(w.tts);
    else if (k === 'e') IVM.Speech.speak(w.example.tts);
  }

  /* ------------------------------------------------------------ boot */
  function initChrome() {
    $('#btn-lessons').appendChild(icon('menu'));
    $('#btn-close-lessons').appendChild(icon('close'));
    $('#search-icon').appendChild(icon('search', { size: 18 }));
    $('#search-clear').appendChild(icon('close', { size: 16 }));
    $('#btn-settings').appendChild(icon('settings'));
    $('#btn-lessons').addEventListener('click', function () { toggleDrawer(); });
    $('#btn-close-lessons').addEventListener('click', closeDrawer);
    $('#scrim').addEventListener('click', closeDrawer);
    $('#btn-theme').addEventListener('click', function () { P.setSetting('theme', effectiveTheme() === 'dark' ? 'light' : 'dark'); applyTheme(); });
    $('#btn-settings').addEventListener('click', openSettings);
    document.addEventListener('keydown', onKey);
    if (window.matchMedia) {
      var mq = matchMedia('(prefers-color-scheme: dark)');
      var h = function () { if (P && P.state().settings.theme === 'auto') applyTheme(); };
      if (mq.addEventListener) mq.addEventListener('change', h); else if (mq.addListener) mq.addListener(h);
    }
    window.addEventListener('pagehide', function () { P.setPosition({}); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') P.setPosition({}); });
  }

  function showFatal(err) {
    var v = $('#view'); clear(v);
    v.appendChild(el('div', { class: 'empty' }, el('h3', null, 'Could not load the vocabulary'),
      el('p', null, String(err && err.message || err)),
      el('p', { class: 'muted' }, 'Make sure data/vocabulary.js (or data/vocabulary.json when served over http) is next to index.html.')));
  }

  function boot() {
    $('#view').appendChild(el('p', { class: 'loading' }, 'Loading vocabulary\u2026'));
    loadVocabulary().then(function (db) {
      vocab = prepare(db); IVM.vocab = vocab;
      P = IVM.Progress; P.init(vocab);
      IVM.Search.build(vocab.words);
      initChrome(); initSearch(); applyTheme(); renderFooter();
      P.on(function (kind) { if (kind === 'replace') { applyTheme(); U.pp = null; renderAll(); } });
      if (position().mode === 'list') U.pendingScroll = position().wordId;
      renderAll();
      if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
    }).catch(showFatal);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
