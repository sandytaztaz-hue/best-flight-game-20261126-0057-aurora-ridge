// audio.js — WebAudio only: engine hum, wind, ring chime, radio blips.
// Written fresh from the prose brief. Everything is guarded: no audio
// context, no sound, no error — the game never depends on audio working.
'use strict';

function AudioSys() {
  this.ctx = null; this.muted = false;
  this.engineOsc = null; this.engineGain = null; this.windGain = null;
  this.menuTimer = null;
}
AudioSys.prototype.ensure = function () {
  if (this.ctx) { if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} } return; }
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // Engine: low sawtooth hum through a low-pass filter.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    var filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass'; filt.frequency.value = 320;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engineOsc.connect(filt); filt.connect(this.engineGain); this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();
    // Wind: looped filtered noise.
    var len = this.ctx.sampleRate * 2;
    var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    var noise = this.ctx.createBufferSource();
    noise.buffer = buf; noise.loop = true;
    var wf = this.ctx.createBiquadFilter();
    wf.type = 'bandpass'; wf.frequency.value = 500; wf.Q.value = 0.6;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0.0;
    noise.connect(wf); wf.connect(this.windGain); this.windGain.connect(this.ctx.destination);
    noise.start();
  } catch (e) { this.ctx = null; }
};
AudioSys.prototype.setEngine = function (throttle, speed, flying) {
  if (!this.ctx || this.muted) return;
  try {
    var t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(48 + throttle * 70 + speed * 0.12, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.05 : 0.02, t, 0.2);
    this.windGain.gain.setTargetAtTime(flying ? 0.015 + speed * 0.00012 : 0, t, 0.3);
  } catch (e) {}
};
AudioSys.prototype.blip = function (freq, dur, vol, type) {
  if (!this.ctx || this.muted) return;
  try {
    var o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.12, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + (dur || 0.15));
    o.connect(g); g.connect(this.ctx.destination);
    o.start(); o.stop(this.ctx.currentTime + (dur || 0.15));
  } catch (e) {}
};
AudioSys.prototype.chime = function () {
  var self = this;
  [880, 1174, 1568].forEach(function (f, i) {
    setTimeout(function () { self.blip(f, 0.35, 0.14, 'sine'); }, i * 90);
  });
};
AudioSys.prototype.rumble = function () {
  if (!this.ctx || this.muted) return;
  try {
    var o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'triangle'; o.frequency.value = 38;
    g.gain.setValueAtTime(0.2, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.9);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(); o.stop(this.ctx.currentTime + 0.9);
  } catch (e) {}
};
// Two-note radio squelch before a Tower / Pak Idrus line.
AudioSys.prototype.radioSquelch = function () {
  var self = this;
  self.blip(1200, 0.06, 0.06, 'square');
  setTimeout(function () { self.blip(900, 0.06, 0.06, 'square'); }, 90);
};
AudioSys.prototype.toggleMute = function () {
  this.muted = !this.muted;
  if (this.ctx && this.engineGain) {
    try { this.engineGain.gain.value = this.muted ? 0 : 0.05; this.windGain.gain.value = this.muted ? 0 : 0.01; } catch (e) {}
  }
  return this.muted;
};
