/* Global search over every field of every word: Italian, Persian, examples, grammar, lesson names.
   Works with Italian (accent-insensitive) and Persian (Arabic/Persian letter variants, ZWNJ, digits). */
(function () {
  'use strict';
  var IVM = (window.IVM = window.IVM || {});
  var index = [];

  /** Normalise text for matching. */
  function norm(s) {
    if (!s) return '';
    s = String(s).toLowerCase();
    s = s.replace(/[\u2019\u2018`´]/g, "'");
    // Persian / Arabic unification
    s = s.replace(/[\u064A\u0649\u06CC]/g, '\u06CC')       // ي ى ی -> ی
         .replace(/[\u0643\u06A9]/g, '\u06A9')              // ك ک -> ک
         .replace(/[\u0629\u06C0\u06C1\u06D5]/g, '\u0647')  // ة ۀ ہ ە -> ه
         .replace(/[\u0623\u0625\u0671\u0622]/g, '\u0627')  // أ إ ٱ آ -> ا
         .replace(/\u0624/g, '\u0648')                      // ؤ -> و
         .replace(/[\u064B-\u065F\u0670\u0640]/g, '')       // harakat, tatweel
         .replace(/[\u06F0-\u06F9]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); })
         .replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
         .replace(/[\u200c\u200d\u200e\u200f]/g, ' ');       // ZWNJ etc -> space
    // Italian: strip accents
    s = s.normalize ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s;
    return s.replace(/[.,;:!?؟،؛"«»()\[\]*]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function compact(s) { return s.replace(/ /g, ''); }

  function gramWords(w) {
    var g = w.grammar, out = [w.pos, w.posEn];
    if (g.kind === 'noun') {
      out.push(g.gender === 'm' ? 'maschile masculine' : 'femminile feminine', 'nome noun');
      [g.singular, g.plural, g.fullSingular, g.fullPlural].forEach(function (x) { if (x) out.push(x); });
    } else if (g.kind === 'adjective') {
      out.push('aggettivo adjective');
      g.forms.forEach(function (f) { out.push(f.form); });
    } else if (g.kind === 'verb') {
      out.push('verbo verb infinito infinitive', g.infinitive, g.group, g.group.replace('-', ''));
      if (g.reflexive) out.push('riflessivo reflexive pronominale');
    }
    return out.join(' ');
  }

  function build(words) {
    index = words.map(function (w) {
      var f = {
        it: norm(w.it),
        fa: norm(w.fa),
        gram: norm(gramWords(w)),
        exIt: norm(w.example.it),
        exFa: norm(w.example.fa),
        lesson: norm(w.lessonTitle + ' lesson lezione ' + w.lessonNumber)
      };
      return { w: w, f: f, c: { it: compact(f.it), fa: compact(f.fa), exFa: compact(f.exFa) } };
    });
  }

  var WEIGHT = { it: 100, fa: 60, gram: 35, exIt: 25, exFa: 25, lesson: 10 };
  var LABEL = { it: 'Italian', fa: 'Persian', gram: 'Grammar', exIt: 'Example', exFa: 'Example (Persian)', lesson: 'Lesson' };

  function matchField(entry, key, term, termC) {
    var v = entry.f[key];
    if (v.indexOf(term) !== -1) return v;
    var c = entry.c[key];
    if (c && termC.length > 2 && c.indexOf(termC) !== -1) return v;
    return null;
  }

  /** Returns up to `limit` results sorted by relevance: [{word, score, fields:[keys]}] and the total count. */
  function query(q, limit) {
    var nq = norm(q);
    if (!nq) return { results: [], total: 0, query: nq };
    var terms = nq.split(' ');
    var out = [];
    for (var i = 0; i < index.length; i++) {
      var e = index[i], total = 0, fields = {}, ok = true;
      for (var t = 0; t < terms.length; t++) {
        var term = terms[t], termC = compact(term), best = 0, bestKey = null;
        for (var key in WEIGHT) {
          var hit = matchField(e, key, term, termC);
          if (hit === null) continue;
          var s = WEIGHT[key];
          if (key === 'it' || key === 'fa') {
            if (hit === term) s += 80;
            else if (hit.indexOf(term) === 0) s += 40;
            else if (hit.indexOf(' ' + term) !== -1) s += 20;
          }
          if (s > best) { best = s; bestKey = key; }
          fields[key] = true;
        }
        if (!bestKey) { ok = false; break; }
        total += best;
      }
      if (ok) out.push({ word: e.w, score: total - (e.w.index / 1000), fields: Object.keys(fields) });
    }
    out.sort(function (a, b) { return b.score - a.score; });
    return { results: out.slice(0, limit || 60), total: out.length, query: nq };
  }

  IVM.Search = { build: build, query: query, norm: norm, labelOf: function (k) { return LABEL[k] || k; } };
})();
