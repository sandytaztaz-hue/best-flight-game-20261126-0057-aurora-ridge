// Aurora Ridge — game.js: state machine, input, radio dialogue, scoring,
// best-grade persistence. Screens: title, briefing, flight, pause,
// results, help. No DOM UI beyond the canvas; all drawing in render.js.
'use strict';

AR.Game = function (canvas) {
  var self = this;
  this.canvas = canvas;
  this.ctx = canvas.getContext('2d');
  this.audio = new AR.Audio();
  this.screen = 'title';
  this.view = 'chase';
  this.jet = AR.createJet('dawn');
  this.modeName = 'DAWN RUN';
  this.radioLine = '';
  this.radioTimer = 0;
  this.radioIdx = 0;
  this.grade = 'C';
  this.resultTitle = '';
  this.landedClean = false;
  this.ringTimes = [];
  this.lastRingAt = 0;
  this.best = {};
  this.staged = false; // staged screenshots freeze the simulation
  this.time = 0;
  this.input = { left: false, right: false, up: false, down: false, ab: false };
  this.helpReturn = 'title';
  this.keysDown = {};

  try {
    var saved = window.localStorage.getItem('aurora-ridge-best');
    if (saved) this.best = JSON.parse(saved) || {};
  } catch (e) { this.best = {}; }

  this.saveBest = function () {
    try {
      window.localStorage.setItem('aurora-ridge-best', JSON.stringify(self.best));
    } catch (e) { /* storage may be unavailable; the game still plays */ }
  };

  this.setRadio = function (line) {
    self.radioLine = line;
    self.radioTimer = 6;
  };

  this.startRun = function (modeId) {
    var mode = null;
    for (var i = 0; i < AR.WORLD.modes.length; i++) {
      if (AR.WORLD.modes[i].id === modeId) mode = AR.WORLD.modes[i];
    }
    if (!mode) mode = AR.WORLD.modes[0];
    self.jet = AR.createJet(mode.id);
    self.modeName = mode.name;
    self.screen = 'briefing';
    self.radioLine = '';
    self.ringTimes = [];
    self.lastRingAt = 0;
    self.audio.ensure();
    self.audio.stopTheme();
    self.setRadio(AR.WORLD.radio.tower[0]);
  };

  this.beginFlight = function () {
    self.screen = 'flight';
    self.lastRingAt = 0;
    self.audio.ensure();
    self.setRadio(AR.WORLD.radio.tower[1]);
  };

  this.endRun = function (reason) {
    var jet = self.jet;
    var clean = reason === 'landed' && jet.ringsPassed > 0;
    self.landedClean = clean;
    self.grade = AR.gradeRun(jet, clean);
    var prev = self.best[jet.mode];
    var order = { S: 4, A: 3, B: 2, C: 1 };
    if (!prev || order[self.grade] > order[prev]) {
      self.best[jet.mode] = self.grade;
      self.saveBest();
    }
    self.resultTitle = reason === 'landed'
      ? (clean ? 'LANDED — RUNWAY 09, WELL FLOWN' : 'DOWN — AWAY FROM THE RUNWAY')
      : 'RUN ENDED';
    self.screen = 'results';
    self.audio.setFlight(0, 0, false, false);
    if (reason === 'landed') self.audio.rumble();
  };

  this.toTitle = function () {
    self.screen = 'title';
    self.jet = AR.createJet('dawn');
    self.audio.ensure();
    self.audio.startTheme();
  };

  this.onEvent = function (ev) {
    var jet = self.jet;
    if (ev === 'ring') {
      self.audio.chime();
      var now = jet.time;
      self.ringTimes.push(now - self.lastRingAt);
      self.lastRingAt = now;
      var total = jet.mode === 'lake' ? 5 : 10;
      if (jet.ringIndex < total) {
        self.setRadio(AR.WORLD.radio.tower[Math.min(2 + jet.ringIndex, 5)]);
      } else {
        self.setRadio(AR.WORLD.radio.tower[5]);
      }
      if (jet.ringIndex % 2 === 0) {
        var idrus = AR.WORLD.radio.idrus[jet.ringIndex % AR.WORLD.radio.idrus.length];
        var self2 = self;
        setTimeout(function () { if (self2.screen === 'flight') self2.setRadio(idrus); }, 3200);
      }
      if (jet.mode === 'dawn' && jet.ringIndex >= 10) self.setRadio(AR.WORLD.radio.tower[5]);
      if (jet.mode === 'lake' && jet.ringIndex >= 5) self.setRadio(AR.WORLD.radio.tower[5]);
    } else if (ev === 'miss') {
      self.audio.blip(220, 0.3, 0.14);
      self.setRadio('Tower: Ring missed — plus ten seconds. Keep flying the course.');
    } else if (ev === 'landed') {
      self.endRun('landed');
    }
  };

  this.update = function (dt) {
    self.time += dt;
    if (self.radioTimer > 0) {
      self.radioTimer -= dt;
      if (self.radioTimer <= 0) self.radioLine = '';
    }
    if (self.screen !== 'flight' || self.staged) return;
    var ev = AR.stepJet(self.jet, self.input, dt);
    if (ev) self.onEvent(ev);
    var flying = self.screen === 'flight' && !self.jet.landed;
    self.audio.setFlight(self.jet.throttle, self.jet.speed, self.jet.afterburner, flying);
    // Free flight: no rings, no timer pressure; rings still glow for fun.
    if (self.jet.mode === 'free') self.jet.time = Math.min(self.jet.time, 599);
  };

  this.draw = function () {
    var state = {
      screen: self.screen, view: self.view, jet: self.jet,
      modeName: self.modeName, radioLine: self.radioLine,
      grade: self.grade, resultTitle: self.resultTitle,
      landedClean: self.landedClean, ringTimes: self.ringTimes,
      best: self.best, jetScreen: self.jetScreen, lightPools: self.lightPools
    };
    AR.drawScene(self.ctx, state, self.time);
  };

  this.keyDown = function (code) {
    if (self.keysDown[code]) return;
    self.keysDown[code] = true;
    self.audio.ensure();
    if (code === 'KeyM') {
      var muted = self.audio.toggleMute();
      self.setRadio(muted ? 'Sound muted.' : 'Sound on.');
      return;
    }
    if (code === 'KeyH') {
      if (self.screen === 'help') self.screen = self.helpReturn;
      else { self.helpReturn = self.screen; self.screen = 'help'; }
      return;
    }
    if (self.screen === 'title') {
      if (code === 'Digit1') self.startRun('dawn');
      else if (code === 'Digit2') self.startRun('lake');
      else if (code === 'Digit3') self.startRun('free');
      else if (code === 'Enter') self.startRun('dawn');
      return;
    }
    if (self.screen === 'briefing') {
      if (code === 'Enter') self.beginFlight();
      else if (code === 'Escape') self.toTitle();
      return;
    }
    if (self.screen === 'help') {
      if (code === 'Escape') self.screen = self.helpReturn;
      return;
    }
    if (self.screen === 'results') {
      if (code === 'KeyR') self.startRun(self.jet.mode);
      else if (code === 'KeyT') self.toTitle();
      return;
    }
    if (self.screen === 'flight') {
      if (code === 'KeyV') { self.view = self.view === 'chase' ? 'cockpit' : 'chase'; self.audio.blip(660, 0.08, 0.1); return; }
      if (code === 'KeyP') { self.screen = 'pause'; return; }
      if (code === 'KeyL') { self.endRun('ended'); return; }
      if (code === 'KeyR') { self.startRun(self.jet.mode); return; }
      if (code === 'ArrowLeft' || code === 'KeyA') self.input.left = true;
      if (code === 'ArrowRight' || code === 'KeyD') self.input.right = true;
      if (code === 'ArrowUp' || code === 'KeyW') self.input.up = true;
      if (code === 'ArrowDown' || code === 'KeyS') self.input.down = true;
      if (code === 'ShiftLeft' || code === 'ShiftRight') self.input.ab = true;
      return;
    }
    if (self.screen === 'pause') {
      if (code === 'KeyP' || code === 'Enter') { self.screen = 'flight'; return; }
      if (code === 'KeyR') { self.startRun(self.jet.mode); return; }
      if (code === 'KeyL') { self.endRun('ended'); return; }
      if (code === 'Escape') self.toTitle();
    }
  };

  this.keyUp = function (code) {
    self.keysDown[code] = false;
    if (code === 'ArrowLeft' || code === 'KeyA') self.input.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') self.input.right = false;
    if (code === 'ArrowUp' || code === 'KeyW') self.input.up = false;
    if (code === 'ArrowDown' || code === 'KeyS') self.input.down = false;
    if (code === 'ShiftLeft' || code === 'ShiftRight') self.input.ab = false;
  };
};
