/* audio.js — WebAudio only: engine hum, wind rush, ring chime, landing rumble,
   radio blips and a calm dawn menu theme. Everything is guarded: if the
   AudioContext cannot start, the game stays silent and keeps working. */
'use strict';

var AudioSys = (function () {
  var ctx = null, master = null, engineOsc = null, engineGain = null, windSrc = null, windGain = null;
  var muted = false, themeTimer = null, started = false;

  function ensure() {
    if (ctx) return true;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      /* engine: two detuned saws through a lowpass */
      engineOsc = ctx.createOscillator();
      var osc2 = ctx.createOscillator();
      engineOsc.type = 'sawtooth'; osc2.type = 'sawtooth';
      engineOsc.frequency.value = 52; osc2.frequency.value = 55;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 320; lp.Q.value = 2;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engineOsc.connect(lp); osc2.connect(lp);
      lp.connect(engineGain); engineGain.connect(master);
      engineOsc.start(); osc2.start();
      /* wind: looped noise buffer */
      var len = ctx.sampleRate * 2;
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      windSrc = ctx.createBufferSource();
      windSrc.buffer = buf; windSrc.loop = true;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 480; bp.Q.value = 0.6;
      windGain = ctx.createGain(); windGain.gain.value = 0;
      windSrc.connect(bp); bp.connect(windGain); windGain.connect(master);
      windSrc.start();
      return true;
    } catch (e) { ctx = null; return false; }
  }

  function resume() {
    if (!ctx) return;
    try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* stay silent */ }
  }

  function tone(freq, dur, type, vol, when) {
    if (!ctx || muted) return;
    try {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      var t0 = ctx.currentTime + (when || 0);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol || 0.2, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.05);
    } catch (e) { /* silent */ }
  }

  function chime() {
    tone(880, 0.5, 'sine', 0.22, 0);
    tone(1318, 0.7, 'sine', 0.16, 0.07);
    tone(1760, 0.9, 'sine', 0.1, 0.14);
  }
  function blip() { tone(1200, 0.09, 'square', 0.07, 0); tone(900, 0.09, 'square', 0.05, 0.1); }
  function thud() { tone(70, 0.35, 'sine', 0.35, 0); tone(45, 0.5, 'sine', 0.3, 0.05); }
  function rumble() {
    if (!ctx || muted) return;
    try {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 38;
      var t0 = ctx.currentTime;
      g.gain.setValueAtTime(0.22, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + 1.5);
    } catch (e) { /* silent */ }
  }

  /* Calm dawn theme: slow pentatonic plucks, C major, 8 bars. */
  var THEME = [261.6, 329.6, 392, 493.9, 587.3, 493.9, 392, 329.6, 261.6, 392, 440, 523.3, 587.3, 523.3, 440, 392];
  function themeStep(step) {
    if (muted || !ctx) return;
    var n = THEME[step % THEME.length];
    tone(n, 1.6, 'triangle', 0.09, 0);
    if (step % 4 === 0) tone(n / 2, 2.2, 'sine', 0.06, 0);
  }
  function startTheme() {
    if (!ensure() || started) return;
    started = true;
    var step = 0;
    try {
      themeTimer = window.setInterval(function () {
        if (!muted && ctx) themeStep(step);
        step++;
      }, 900);
    } catch (e) { /* no theme */ }
  }
  function stopTheme() {
    started = false;
    try { if (themeTimer) window.clearInterval(themeTimer); } catch (e) { /* ignore */ }
    themeTimer = null;
  }

  function setEngine(throttle, afterburner, speed) {
    if (!ctx || muted) return;
    try {
      var f = 46 + throttle * 55 + (afterburner ? 30 : 0) + speed * 0.06;
      engineOsc.frequency.setTargetAtTime(f, ctx.currentTime, 0.1);
      engineGain.gain.setTargetAtTime(0.05 + throttle * 0.1 + (afterburner ? 0.06 : 0), ctx.currentTime, 0.15);
      windGain.gain.setTargetAtTime(clamp(speed / 900, 0, 0.16), ctx.currentTime, 0.2);
    } catch (e) { /* silent */ }
  }

  function setMuted(m) {
    muted = m;
    try { if (master) master.gain.value = m ? 0 : 0.5; } catch (e) { /* ignore */ }
  }
  function isMuted() { return muted; }

  return {
    ensure: ensure, resume: resume, startTheme: startTheme, stopTheme: stopTheme,
    chime: chime, blip: blip, thud: thud, rumble: rumble,
    setEngine: setEngine, setMuted: setMuted, isMuted: isMuted,
  };
})();
