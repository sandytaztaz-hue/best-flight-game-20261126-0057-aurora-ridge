// Aurora Ridge — audio.js: WebAudio-only sound. Engine hum, wind rush,
// ring chime, landing rumble, radio blips, a short calm menu theme.
// Everything is synthesized; no audio files, no network.
'use strict';

AR.Audio = function () {
  var self = this;
  this.ctx = null;
  this.muted = false;
  this.engineOsc = null;
  this.engineGain = null;
  this.windGain = null;
  this.themeTimer = null;
  this.themeStep = 0;

  this.ensure = function () {
    if (self.ctx) {
      if (self.ctx.state === 'suspended') self.ctx.resume();
      return true;
    }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      self.ctx = new AC();
      // Engine: two detuned sawtooth oscillators through a low-pass filter.
      self.engineOsc = self.ctx.createOscillator();
      self.engineOsc.type = 'sawtooth';
      self.engineOsc.frequency.value = 62;
      var osc2 = self.ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = 93;
      var filt = self.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 420;
      self.engineGain = self.ctx.createGain();
      self.engineGain.gain.value = 0;
      self.engineOsc.connect(filt);
      osc2.connect(filt);
      filt.connect(self.engineGain);
      self.engineGain.connect(self.ctx.destination);
      self.engineOsc.start();
      osc2.start();
      self.engineOsc2 = osc2;
      // Wind: filtered noise buffer, looped.
      var len = self.ctx.sampleRate * 2;
      var buf = self.ctx.createBuffer(1, len, self.ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      var noise = self.ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      var bf = self.ctx.createBiquadFilter();
      bf.type = 'bandpass';
      bf.frequency.value = 700;
      bf.Q.value = 0.6;
      self.windGain = self.ctx.createGain();
      self.windGain.gain.value = 0;
      noise.connect(bf);
      bf.connect(self.windGain);
      self.windGain.connect(self.ctx.destination);
      noise.start();
      return true;
    } catch (e) {
      self.ctx = null;
      return false;
    }
  };

  // Continuous engine + wind levels from the jet state.
  this.setFlight = function (throttle, speed, ab, flying) {
    if (!self.ctx || self.muted) return;
    var t = self.ctx.currentTime;
    var vol = flying ? 0.05 + throttle * 0.06 + (ab ? 0.05 : 0) : 0;
    self.engineGain.gain.setTargetAtTime(vol, t, 0.15);
    self.engineOsc.frequency.setTargetAtTime(58 + throttle * 46 + speed * 0.25, t, 0.2);
    if (self.engineOsc2) self.engineOsc2.frequency.setTargetAtTime(87 + throttle * 60 + speed * 0.3, t, 0.2);
    self.windGain.gain.setTargetAtTime(flying ? Math.min(0.09, speed * 0.0009) : 0, t, 0.2);
  };

  this.blip = function (freq, dur, vol) {
    if (!self.ctx || self.muted) return;
    try {
      var o = self.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq || 880;
      var g = self.ctx.createGain();
      g.gain.setValueAtTime(vol || 0.12, self.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, self.ctx.currentTime + (dur || 0.12));
      o.connect(g);
      g.connect(self.ctx.destination);
      o.start();
      o.stop(self.ctx.currentTime + (dur || 0.12));
    } catch (e) { /* never throw from audio */ }
  };

  // Two-note ring chime.
  this.chime = function () {
    self.blip(1046, 0.25, 0.16);
    var self2 = self;
    setTimeout(function () { self2.blip(1568, 0.35, 0.14); }, 90);
  };

  this.rumble = function () {
    if (!self.ctx || self.muted) return;
    try {
      var o = self.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 48;
      var g = self.ctx.createGain();
      g.gain.setValueAtTime(0.2, self.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, self.ctx.currentTime + 0.9);
      o.connect(g);
      g.connect(self.ctx.destination);
      o.start();
      o.stop(self.ctx.currentTime + 0.9);
    } catch (e) { /* never throw from audio */ }
  };

  // Low-fuel warning: two short beeps.
  this.fuelWarning = function () {
    self.blip(440, 0.15, 0.14);
    var self2 = self;
    setTimeout(function () { self2.blip(440, 0.15, 0.14); }, 180);
  };

  // Short calm dawn menu theme: a slow pentatonic arpeggio, looped softly.
  this.startTheme = function () {
    if (!self.ctx || self.themeTimer) return;
    var notes = [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33];
    self.themeTimer = setInterval(function () {
      if (self.muted) return;
      var n = notes[self.themeStep % notes.length];
      self.themeStep++;
      self.blip(n, 0.9, 0.05);
      if (self.themeStep % 4 === 0) self.blip(n / 2, 1.4, 0.04);
    }, 520);
  };
  this.stopTheme = function () {
    if (self.themeTimer) { clearInterval(self.themeTimer); self.themeTimer = null; }
  };

  this.toggleMute = function () {
    self.muted = !self.muted;
    if (self.ctx) {
      var t = self.ctx.currentTime;
      if (self.engineGain) self.engineGain.gain.setTargetAtTime(self.muted ? 0 : 0.08, t, 0.1);
      if (self.windGain) self.windGain.gain.setTargetAtTime(0, t, 0.1);
    }
    return self.muted;
  };
};
