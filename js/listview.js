/* Vocabulary list view: collapsible lesson groups with compact, expandable word rows.
   Used by List mode and by the "list" layout of Review / Bookmarks. */
(function () {
  'use strict';
  var IVM = (window.IVM = window.IVM || {});
  var el = IVM.ui.el, icon = IVM.ui.icon;

  /**
   * create({groups:[{lesson, words}], collapsible, initialOpen:[ids], showStudy, callbacks})
   * callbacks: onToggle(openIds[]), onStudy(lessonId), onOpenCard(word), onStatus(word,s), onBookmark(word),
   *            onComplete(lessonId), onTouch(word)
   */
  function create(o) {
    var P = IVM.Progress;
    var root = el('div', { class: 'listview' });
    var open = {}; (o.initialOpen || []).forEach(function (id) { open[id] = true; });
    var groups = {}, rows = {};

    function openIds() { return Object.keys(open).filter(function (k) { return open[k]; }); }

    function rowActions(w, row) {
      function toggleBtn(kind, ic, label, handler) {
        return el('button', { class: 'icon-btn row-btn row-' + kind, type: 'button', 'aria-label': label, 'data-kind': kind, onclick: function (e) { e.stopPropagation(); handler(); } }, icon(ic, { size: 18 }));
      }
      return el('div', { class: 'row-actions' },
        IVM.Cards.speakBtn(w.tts, 'Play ' + w.it, 'row-btn'),
        toggleBtn('review', 'refresh', 'Mark needs review', function () { o.onStatus(w, 'review'); }),
        toggleBtn('known', 'check', 'Mark known', function () { o.onStatus(w, 'known'); }),
        toggleBtn('bm', 'bookmark', 'Bookmark', function () { o.onBookmark(w); }),
        o.onOpenCard ? toggleBtn('card', 'cards', 'Open as flashcard', function () { o.onOpenCard(w); }) : null
      );
    }

    function buildRow(w) {
      var detailsHost = el('div', { class: 'row-details', hidden: true });
      var main = el('button', { class: 'row-main', type: 'button', 'aria-expanded': 'false' },
        el('span', { class: 'row-n' }, String(w.index + 1)),
        el('span', { class: 'row-it', lang: 'it', dir: 'ltr' }, w.it),
        el('span', { class: 'row-fa fa', lang: 'fa', dir: 'rtl' }, w.fa),
        el('span', { class: 'chip chip-small' }, w.pos)
      );
      var row = el('div', { class: 'row', id: 'row-' + w.id, 'data-id': w.id }, main, rowActions(w), detailsHost);
      main.addEventListener('click', function () {
        var isOpen = !detailsHost.hidden;
        if (!isOpen && !detailsHost.firstChild) detailsHost.appendChild(IVM.Cards.details(w));
        detailsHost.hidden = isOpen;
        main.setAttribute('aria-expanded', String(!isOpen));
        row.classList.toggle('expanded', !isOpen);
        if (o.onTouch) o.onTouch(w);
      });
      rows[w.id] = { row: row, w: w };
      refreshRow(w.id);
      return row;
    }

    function refreshRow(id) {
      var r = rows[id]; if (!r) return;
      var st = P.statusOf(id), bm = P.isBookmarked(id);
      r.row.dataset.status = st || 'new';
      var k = r.row.querySelector('.row-known'), rv = r.row.querySelector('.row-review'), b = r.row.querySelector('.row-bm');
      k.classList.toggle('on', st === 'known'); k.setAttribute('aria-pressed', String(st === 'known'));
      rv.classList.toggle('on', st === 'review'); rv.setAttribute('aria-pressed', String(st === 'review'));
      b.classList.toggle('on', bm); b.setAttribute('aria-pressed', String(bm));
      var svg = b.querySelector('svg'); if (svg) svg.setAttribute('fill', bm ? 'currentColor' : 'none');
    }

    function fillBody(g) {
      if (g.built) return;
      g.built = true;
      var frag = document.createDocumentFragment();
      g.words.forEach(function (w) { frag.appendChild(buildRow(w)); });
      g.body.appendChild(frag);
    }

    function setOpen(id, value) {
      var g = groups[id]; if (!g) return;
      open[id] = value;
      if (value) fillBody(g);
      g.body.hidden = !value;
      g.toggle.setAttribute('aria-expanded', String(value));
      g.section.classList.toggle('is-open', value);
    }

    function refreshHeader(g) {
      var s = P.lessonStats(g.lesson.id), L = g.lesson;
      var pct = function (n) { return (n / s.total * 100) + '%'; };
      g.bar.querySelector('.k').style.width = pct(s.known);
      g.bar.querySelector('.r').style.width = pct(s.review);
      g.stat.textContent = s.known + '/' + s.total + ' known' + (s.review ? ' \u00B7 ' + s.review + ' to review' : '');
      if (g.done) { g.done.classList.toggle('on', s.complete); g.done.setAttribute('aria-pressed', String(s.complete)); }
    }

    o.groups.forEach(function (grp) {
      var L = grp.lesson, g = { lesson: L, words: grp.words };
      var shown = grp.words.length;
      g.toggle = el('button', { class: 'lhead-toggle', type: 'button', 'aria-expanded': 'false', onclick: function () {
        setOpen(L.id, !open[L.id]); if (o.onToggle) o.onToggle(openIds());
      } },
        icon('chevron', { size: 18 }),
        el('span', { class: 'ltitle' }, L.title),
        el('span', { class: 'lcount' }, (o.partial ? shown + ' of ' + L.words.length : L.words.length) + ' words')
      );
      g.bar = el('span', { class: 'mini-bar', role: 'presentation' }, el('i', { class: 'k' }), el('i', { class: 'r' }));
      g.stat = el('span', { class: 'lstat' });
      if (o.showStudy) {
        g.study = el('button', { class: 'btn btn-small', type: 'button', onclick: function () { o.onStudy(L.id); } }, icon('cards', { size: 16 }), 'Study');
        g.done = el('button', { class: 'icon-btn done-btn', type: 'button', 'aria-label': 'Mark lesson as completed', 'aria-pressed': 'false', title: 'Mark lesson as completed', onclick: function () { o.onComplete(L.id); } }, icon('check', { size: 18, stroke: 2.2 }));
      }
      var head = el('header', { class: 'lhead' }, g.toggle, el('div', { class: 'lprog' }, g.bar, g.stat), g.study, g.done);
      g.body = el('div', { class: 'lbody', hidden: true });
      g.section = el('section', { class: 'lgroup', id: 'lg-' + L.id }, head, g.body);
      groups[L.id] = g;
      root.appendChild(g.section);
      refreshHeader(g);
      if (open[L.id]) setOpen(L.id, true);
    });

    return {
      root: root,
      refresh: function () {
        Object.keys(rows).forEach(refreshRow);
        Object.keys(groups).forEach(function (id) { refreshHeader(groups[id]); });
      },
      openLesson: function (id) { setOpen(id, true); if (o.onToggle) o.onToggle(openIds()); },
      expandAll: function (value) { Object.keys(groups).forEach(function (id) { setOpen(id, value); }); if (o.onToggle) o.onToggle(openIds()); },
      scrollTo: function (wordId, expandRow) {
        var w = IVM.vocab.byId[wordId]; if (!w || !groups[w.lessonId]) return false;
        setOpen(w.lessonId, true);
        if (o.onToggle) o.onToggle(openIds());
        var r = rows[wordId]; if (!r) return false;
        if (expandRow) { var m = r.row.querySelector('.row-main'); if (r.row.querySelector('.row-details').hidden) m.click(); }
        requestAnimationFrame(function () {
          r.row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
          r.row.classList.add('flash'); setTimeout(function () { r.row.classList.remove('flash'); }, 1800);
        });
        return true;
      }
    };
  }

  IVM.ListView = { create: create };
})();
