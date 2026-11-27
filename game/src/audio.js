/* AURORA RIDGE — audio.js. WebAudio only: engine hum, wind, ring chime,
   landing rumble, radio blips, a calm dawn menu theme. Everything guarded —
   audio must never throw, and mute must always work. */
'use strict';
(function (global) {
  var ctx = null, master = null, engineOsc = null, engineGain = null, windGain = null, muted = false;
  var themeTimer = null;
  function ensure() {
    if (ctx) return true;
    try {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 52;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;
      engineOsc.connect(lp); lp.connect(engineGain); engineGain.connect(master);
      engineOsc.start();
      var wind = ctx.createBufferSource();
      var len = ctx.sampleRate * 2;
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      wind.buffer = buf; wind.loop = true;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
      windGain = ctx.createGain(); windGain.gain.value = 0.0;
      wind.connect(bp); bp.connect(windGain); windGain.connect(master);
      wind.start();
    } catch (e) { ctx = null; return false; }
    return true;
  }
  function tone(freq, dur, type, vol, when) {
    if (!ensure() || muted) return;
    try {
      var t0 = ctx.currentTime + (when || 0);
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol || 0.2, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.05);
    } catch (e) { /* never throw */ }
  }
  function setEngine(throttle, speed, airborne) {
    if (!ensure()) return;
    try {
      if (ctx.state === 'suspended') ctx.resume();
      var target = airborne ? 0.05 + throttle * 0.10 + speed * 0.00012 : 0.02;
      engineGain.gain.setTargetAtTime(muted ? 0 : target, ctx.currentTime, 0.2);
      engineOsc.frequency.setTargetAtTime(46 + throttle * 55 + speed * 0.12, ctx.currentTime, 0.2);
      windGain.gain.setTargetAtTime(muted ? 0 : Math.min(0.09, speed * 0.00035), ctx.currentTime, 0.3);
    } catch (e) { /* never throw */ }
  }
  function chime() { tone(880, 0.5, 'sine', 0.22); tone(1318, 0.6, 'sine', 0.16, 0.09); }
  function blip() { tone(1200, 0.08, 'square', 0.08); }
  function thud() { tone(70, 0.5, 'sine', 0.3); tone(48, 0.7, 'sine', 0.25, 0.05); }
  function rumble(on) {
    if (!ensure()) return;
    try { windGain.gain.setTargetAtTime(on && !muted ? 0.12 : 0.0, ctx.currentTime, 0.4); } catch (e) {}
  }
  function startTheme() {
    if (themeTimer !== null || !ensure()) return;
    var notes = [262, 330, 392, 494, 392, 330, 262, 196];
    var i = 0;
    themeTimer = setInterval(function () {
      if (muted) return;
      tone(notes[i % notes.length], 1.6, 'triangle', 0.05);
      if (i % 4 === 0) tone(notes[i % notes.length] / 2, 2.2, 'sine', 0.04);
      i++;
    }, 620);
  }
  function stopTheme() { if (themeTimer !== null) { clearInterval(themeTimer); themeTimer = null; } }
  function stopAll() {
    stopTheme();
    try { if (engineGain) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1); } catch (e) {}
    try { if (windGain) windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1); } catch (e) {}
  }
  function setMuted(m) {
    muted = !!m;
    try { if (master) master.gain.value = muted ? 0 : 0.5; } catch (e) {}
  }
  function isMuted() { return muted; }
  global.AuroraAudio = { ensure: ensure, setEngine: setEngine, chime: chime, blip: blip, thud: thud, rumble: rumble, startTheme: startTheme, stopTheme: stopTheme, stopAll: stopAll, setMuted: setMuted, isMuted: isMuted };
})(typeof window !== 'undefined' ? window : globalThis);
