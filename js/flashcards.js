/* Flashcard rendering: front/back faces, grammar tables, example sentence, flip, swipe. */
(function () {
  'use strict';
  var IVM = (window.IVM = window.IVM || {});
  var el = IVM.ui.el, icon = IVM.ui.icon;

  var GROUP_LABEL = { '-ARE': '-ARE (1st conjugation)', '-ERE': '-ERE (2nd conjugation)', '-IRE': '-IRE (3rd conjugation)' };

  function italic(text, cls) { return el('span', { class: cls || '', lang: 'it', dir: 'ltr' }, text); }

  /** Render an example with *target* parts highlighted. */
  function markedText(text) {
    var parts = text.split('*'), frag = document.createDocumentFragment();
    parts.forEach(function (p, i) {
      if (!p) return;
      if (i % 2 === 1) frag.appendChild(el('mark', { class: 'target' }, p));
      else frag.appendChild(document.createTextNode(p));
    });
    return frag;
  }

  function speakBtn(text, label, cls) {
    return el('button', {
      class: 'icon-btn speak-btn ' + (cls || ''), type: 'button', 'aria-label': label,
      onclick: function (e) { e.stopPropagation(); IVM.Speech.speak(text, e.currentTarget); }
    }, icon('speaker'));
  }

  function cell(text) { return text ? el('td', null, italic(text)) : el('td', { class: 'muted' }, '\u2014'); }

  function grammarBlock(w) {
    var g = w.grammar;
    if (g.kind === 'noun') {
      var gender = g.gender === 'm' ? 'Maschile \u00B7 Masculine' : 'Femminile \u00B7 Feminine';
      return el('div', { class: 'gblock' },
        el('div', { class: 'gblock-head' },
          el('span', { class: 'chip chip-' + g.gender }, gender),
          g.pluralNote ? el('span', { class: 'gnote' }, g.pluralNote) : null),
        el('table', { class: 'gtable' },
          el('thead', null, el('tr', null, el('th', { scope: 'col' }, ''), el('th', { scope: 'col' }, 'Singular'), el('th', { scope: 'col' }, 'Plural'))),
          el('tbody', null,
            el('tr', null, el('th', { scope: 'row' }, 'Word'), cell(g.singular), cell(g.plural)),
            el('tr', null, el('th', { scope: 'row' }, 'Article'), cell(g.articleSingular), cell(g.articlePlural)),
            el('tr', { class: 'strong' }, el('th', { scope: 'row' }, 'Complete form'), cell(g.fullSingular), cell(g.fullPlural))
          )
        ),
        el('div', { class: 'gcap' }, 'Articoli determinativi')
      );
    }
    if (g.kind === 'adjective') {
      var n = g.forms.length, label = g.pattern === 'invariable' ? 'Invariable' : (n + (n === 1 ? ' form' : ' forms'));
      return el('div', { class: 'gblock' },
        el('div', { class: 'gblock-head' }, el('span', { class: 'chip' }, 'Aggettivo \u00B7 ' + label)),
        el('table', { class: 'gtable gtable-adj' },
          el('tbody', null, g.forms.map(function (f) {
            return el('tr', null, el('th', { scope: 'row' }, f.label), el('td', null, italic(f.form)));
          }))
        ));
    }
    if (g.kind === 'verb') {
      var rows = [
        el('tr', null, el('th', { scope: 'row' }, 'Infinitive'), el('td', null, italic(g.infinitive.toLowerCase()))),
        el('tr', null, el('th', { scope: 'row' }, 'Group'), el('td', null, GROUP_LABEL[g.group] || g.group))
      ];
      if (g.reflexive) rows.push(el('tr', null, el('th', { scope: 'row' }, 'Reflexive'), el('td', null, g.reflexive)));
      return el('div', { class: 'gblock' },
        el('div', { class: 'gblock-head' }, el('span', { class: 'chip' }, 'Verbo \u00B7 Verb')),
        el('table', { class: 'gtable gtable-adj' }, el('tbody', null, rows)));
    }
    return null; // adverbs, prepositions, phrases... : no extra fields
  }

  function exampleBlock(w) {
    return el('div', { class: 'example' },
      el('div', { class: 'example-row' },
        el('p', { class: 'ex-it', lang: 'it', dir: 'ltr' }, markedText(w.example.it)),
        speakBtn(w.example.tts, 'Play example sentence', 'ex-speak')),
      el('p', { class: 'ex-fa fa', lang: 'fa', dir: 'rtl' }, w.example.fa));
  }

  /** Grammar + example: used on card backs and in expanded list rows. */
  function details(w) {
    return el('div', { class: 'details' }, grammarBlock(w), exampleBlock(w));
  }

  function posChip(w) { return el('span', { class: 'chip chip-pos' }, w.pos + ' \u00B7 ' + w.posEn); }

  function statusPill(status) {
    if (status === 'known') return el('span', { class: 'pill pill-known' }, icon('check', { size: 14, stroke: 2.4 }), 'Known');
    if (status === 'review') return el('span', { class: 'pill pill-review' }, icon('refresh', { size: 14, stroke: 2.2 }), 'Review');
    return null;
  }

  /**
   * Build a flashcard. opts: {flipped, total, position, onFlip(isFlipped), onBookmark()}
   * Returns {root, card, setFlipped, update}
   */
  function render(w, opts) {
    opts = opts || {};
    var P = IVM.Progress;
    var flipped = !!opts.flipped;
    var tag = 'Lezione ' + w.lessonNumber + ' \u00B7 #' + (w.index + 1);

    var bm = function () {
      return el('button', {
        class: 'icon-btn bm-btn', type: 'button', 'aria-label': 'Bookmark this word', 'aria-pressed': 'false',
        onclick: function (e) { e.stopPropagation(); if (opts.onBookmark) opts.onBookmark(); }
      }, icon('bookmark'));
    };
    var frontTop = el('div', { class: 'face-top' }, el('span', { class: 'tag' }, tag), el('span', { class: 'pill-slot' }), bm());
    var backTop = el('div', { class: 'face-top' }, el('span', { class: 'tag' }, tag), el('span', { class: 'pill-slot' }), bm());

    var front = el('div', { class: 'face front' },
      frontTop,
      el('div', { class: 'word-block' },
        el('h2', { class: 'word', lang: 'it', dir: 'ltr' }, w.it),
        speakBtn(w.tts, 'Play pronunciation of ' + w.it, 'word-speak')),
      el('p', { class: 'hint' }, icon('flip', { size: 16 }), 'Tap the card to see the meaning')
    );
    var back = el('div', { class: 'face back' },
      backTop,
      el('div', { class: 'back-word' },
        el('span', { class: 'back-it', lang: 'it', dir: 'ltr' }, w.it),
        speakBtn(w.tts, 'Play pronunciation of ' + w.it, 'word-speak small')),
      el('p', { class: 'meaning fa', lang: 'fa', dir: 'rtl' }, w.fa),
      el('div', { class: 'chip-row' }, posChip(w)),
      details(w)
    );
    var card = el('article', { class: 'card', tabindex: '0', role: 'group', 'aria-roledescription': 'flashcard', 'aria-label': 'Flashcard ' + w.it }, front, back);
    var root = el('div', { class: 'card-wrap' }, card);

    function setFlipped(v, silent) {
      flipped = !!v;
      card.classList.toggle('is-flipped', flipped);
      front.setAttribute('aria-hidden', flipped ? 'true' : 'false');
      back.setAttribute('aria-hidden', flipped ? 'false' : 'true');
      if (flipped) { front.setAttribute('inert', ''); back.removeAttribute('inert'); }
      else { back.setAttribute('inert', ''); front.removeAttribute('inert'); }
      card.setAttribute('aria-label', 'Flashcard ' + w.it + (flipped ? ', showing meaning' : ', showing word'));
      if (!silent && opts.onFlip) opts.onFlip(flipped);
    }
    function update() {
      var on = P.isBookmarked(w.id), st = P.statusOf(w.id);
      root.querySelectorAll('.bm-btn').forEach(function (b) {
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.setAttribute('aria-label', on ? 'Remove bookmark' : 'Bookmark this word');
        var svg = b.querySelector('svg'); if (svg) svg.setAttribute('fill', on ? 'currentColor' : 'none');
      });
      root.querySelectorAll('.pill-slot').forEach(function (slot) {
        IVM.ui.clear(slot);
        var p = statusPill(st); if (p) slot.appendChild(p);
      });
      card.dataset.status = st || 'new';
    }

    card.addEventListener('click', function (e) {
      if (root._suppressClick) { root._suppressClick = false; return; }
      if (e.target.closest('button, a, input, select')) return;
      setFlipped(!flipped);
    });
    card.addEventListener('keydown', function (e) {
      if ((e.key === ' ' || e.key === 'Enter') && e.target === card) { e.preventDefault(); setFlipped(!flipped); }
    });

    setFlipped(flipped, true);
    update();
    return { root: root, card: card, setFlipped: setFlipped, isFlipped: function () { return flipped; }, update: update };
  }

  /**
   * Swipe left = next, right = previous. Vertical scrolling stays native (touch-action: pan-y).
   * handlers: {next(): boolean, prev(): boolean}; return false when there is nowhere to go.
   */
  function attachSwipe(root, card, handlers) {
    var sx = 0, sy = 0, st = 0, id = null, mode = null, dx = 0;
    function reset(animate) {
      card.style.transition = animate ? 'transform .25s ease' : '';
      card.classList.remove('dragging');
      card.style.setProperty('--drag-x', '0px');
      card.style.setProperty('--drag-r', '0deg');
      mode = null; id = null;
    }
    root.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest('button, a, input, select')) return;
      sx = e.clientX; sy = e.clientY; st = Date.now(); id = e.pointerId; mode = 'pending'; dx = 0;
    });
    root.addEventListener('pointermove', function (e) {
      if (id !== e.pointerId || !mode || mode === 'scroll') return;
      var mx = e.clientX - sx, my = e.clientY - sy;
      if (mode === 'pending') {
        if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.4) {
          mode = 'swipe';
          try { root.setPointerCapture(id); } catch (err) {}
          card.classList.add('dragging');
        } else if (Math.abs(my) > 12) { mode = 'scroll'; return; }
        else return;
      }
      dx = mx;
      card.style.setProperty('--drag-x', (dx * 0.55) + 'px');
      card.style.setProperty('--drag-r', (dx / 40) + 'deg');
    });
    function end(e) {
      if (id !== e.pointerId) return;
      if (mode === 'swipe') {
        root._suppressClick = true;
        setTimeout(function () { root._suppressClick = false; }, 350);
        var dt = Math.max(1, Date.now() - st), v = Math.abs(dx) / dt;
        var go = Math.abs(dx) > 64 || (Math.abs(dx) > 28 && v > 0.45);
        if (go) {
          var moved = dx < 0 ? handlers.next() : handlers.prev();
          if (moved === false) reset(true); else reset(false);
        } else reset(true);
      } else reset(false);
    }
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', function (e) { if (id === e.pointerId) reset(true); });
  }

  IVM.Cards = { render: render, details: details, attachSwipe: attachSwipe, posChip: posChip, statusPill: statusPill, markedText: markedText, speakBtn: speakBtn };
})();
