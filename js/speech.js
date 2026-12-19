/* Italian text-to-speech using the browser's Web Speech API (no paid service). */
(function () {
  'use strict';
  var IVM = (window.IVM = window.IVM || {});
  var supported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  var voices = [], italian = [], warnedNoVoice = false, speakingBtn = null;

  function score(v) {
    var n = (v.name || '').toLowerCase(), s = 0;
    if (/(natural|neural|online|premium|enhanced)/.test(n)) s += 6;
    if (/google/.test(n)) s += 3;
    if (/(alice|federica|luca|elsa|isabella|diego|paola|silvia)/.test(n)) s += 2;
    if (v.lang && v.lang.replace('_', '-').toLowerCase() === 'it-it') s += 2;
    if (v.localService) s += 1;
    return s;
  }
  function refresh() {
    if (!supported) return;
    voices = window.speechSynthesis.getVoices() || [];
    italian = voices.filter(function (v) { return v.lang && v.lang.toLowerCase().replace('_', '-').indexOf('it') === 0; })
                    .sort(function (a, b) { return score(b) - score(a); });
  }
  if (supported) {
    refresh();
    if (typeof window.speechSynthesis.addEventListener === 'function') window.speechSynthesis.addEventListener('voiceschanged', refresh);
    else window.speechSynthesis.onvoiceschanged = refresh;
  }

  function pickVoice() {
    var uri = IVM.Progress && IVM.Progress.state().settings.voiceURI;
    if (uri) { var m = italian.filter(function (v) { return v.voiceURI === uri; })[0]; if (m) return m; }
    return italian[0] || null;
  }

  function stop() {
    if (supported) window.speechSynthesis.cancel();
    if (speakingBtn) { speakingBtn.classList.remove('is-speaking'); speakingBtn = null; }
  }

  /** speak(text, buttonElement?) - always uses it-IT, cancels anything already playing. */
  function speak(text, btn) {
    if (!supported) { IVM.ui.toast('Speech is not supported in this browser. Try Chrome, Edge or Safari.', { type: 'warn' }); return; }
    if (!text) return;
    refresh();
    stop();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = 'it-IT';
    var v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; }
    else if (!warnedNoVoice) {
      warnedNoVoice = true;
      IVM.ui.toast('No Italian voice was found on this device. Install one in your system speech settings for natural pronunciation; the default voice is used meanwhile.', { type: 'warn', duration: 7000 });
    }
    var rate = IVM.Progress ? IVM.Progress.state().settings.rate : 0.9;
    u.rate = rate || 0.9;
    if (btn) {
      speakingBtn = btn; btn.classList.add('is-speaking');
      var end = function () { if (speakingBtn === btn) { btn.classList.remove('is-speaking'); speakingBtn = null; } };
      u.onend = end; u.onerror = end;
    }
    window.speechSynthesis.speak(u);
  }

  IVM.Speech = {
    supported: supported,
    speak: speak,
    stop: stop,
    voices: function () { refresh(); return italian.slice(); },
    hasItalianVoice: function () { refresh(); return italian.length > 0; }
  };
})();
