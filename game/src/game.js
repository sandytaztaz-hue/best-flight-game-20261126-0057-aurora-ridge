/* AURORA RIDGE — game.js. Screens, input, the main loop, radio dialogue,
   best grades, and the test hook (window.__aurora). Every draw is wrapped so
   a rendering fault can never kill the page: it falls back to the 2D view. */
'use strict';
(function (global) {
  var U = global.AuroraUtil;
  var W = global.AuroraWorld;
  var Jet = global.AuroraJet;
  var R3 = global.AuroraRender3D;
  var UI = global.AuroraRenderUI;
  var SCR = global.AuroraRenderScreens;
  var Audio = global.AuroraAudio;

  var MODES = {
    dawn: { name: 'DAWN RUN', rings: W.DAWN_RINGS, timer: true },
    lake: { name: 'LAKE CIRCUIT', rings: W.LAKE_RINGS, timer: true },
    free: { name: 'FREE FLIGHT', rings: [], timer: false }
  };
  var state = {
    screen: 'title', mode: 'dawn', modeName: 'DAWN RUN', rings: W.DAWN_RINGS,
    jet: Jet.makeJet(), camMode: 'chase', selected: 0, nextIdx: 0,
    radio: '', radioT: 0, phase: 'cruise', result: null, ringTimes: [],
    best: { dawn: null, lake: null, free: null }, frozen: false, time: 0,
    prevScreen: 'title', errors: []
  };
  try {
    var saved = JSON.parse(global.localStorage.getItem('aurora-ridge-best') || '{}');
    if (saved && typeof saved === 'object') {
      if (saved.dawn) state.best.dawn = saved.dawn;
      if (saved.lake) state.best.lake = saved.lake;
      if (saved.free) state.best.free = saved.free;
    }
  } catch (e) { /* storage unavailable: grades simply do not persist */ }
  function saveBest() {
    try { global.localStorage.setItem('aurora-ridge-best', JSON.stringify(state.best)); } catch (e) {}
  }
  function nextDist() { return Jet.ringDistance(state.jet, state.rings); }
  function startRun(mode) {
    state.mode = mode;
    state.modeName = MODES[mode].name;
    state.rings = MODES[mode].rings;
    state.jet = Jet.makeJet();
    state.nextIdx = 0;
    state.ringTimes = [];
    state.radio = mode === 'free'
      ? 'PAK IDRUS: "No timer, no rings. Just you and the valley, Rani."'
      : W.RADIO.tower[0];
    state.radioT = 6;
    state.phase = 'cruise';
    state.result = null;
    state.screen = 'briefing';
    Audio.stopTheme();
    Audio.blip();
  }
  function beginFlight() {
    state.screen = 'flight';
    state.jet.gearDown = false;
    Audio.ensure();
  }
  function endRun(landed) {
    var jet = state.jet;
    var grade = Jet.gradeFor({
      ringsPassed: jet.ringsPassed, ringsTotal: state.rings.length,
      time: jet.time, landed: landed, landOffset: jet.landOffset, style: jet.style, points: jet.points
    });
    state.result = {
      grade: grade, ringsPassed: jet.ringsPassed, ringsTotal: state.rings.length,
      time: jet.time, points: jet.points, style: jet.style,
      landOffset: jet.landOffset, landed: landed, ringTimes: state.ringTimes.slice()
    };
    var order = { S: 4, A: 3, B: 2, C: 1 };
    var cur = state.best[state.mode];
    if (!cur || order[grade] > order[cur]) { state.best[state.mode] = grade; saveBest(); }
    state.screen = 'results';
    if (landed) Audio.thud(); else Audio.thud();
  }
  function setRadio(line, secs) { state.radio = line; state.radioT = secs || 5; }
  function keys() { return input; }
  var input = { left: false, right: false, up: false, down: false, thrUp: false, thrDown: false, afterburner: false };
  function keyDown(code) {
    if (code === 'ArrowLeft' || code === 'KeyA') input.left = true;
    if (code === 'ArrowRight' || code === 'KeyD') input.right = true;
    if (code === 'ArrowUp') input.up = true;
    if (code === 'ArrowDown') input.down = true;
    if (code === 'KeyW') input.thrUp = true;
    if (code === 'KeyS') input.thrDown = true;
    if (code === 'ShiftLeft' || code === 'ShiftRight') input.afterburner = true;
    handlePress(code);
  }
  function keyUp(code) {
    if (code === 'ArrowLeft' || code === 'KeyA') input.left = false;
    if (code === 'ArrowRight' || code === 'KeyD') input.right = false;
    if (code === 'ArrowUp') input.up = false;
    if (code === 'ArrowDown') input.down = false;
    if (code === 'KeyW') input.thrUp = false;
    if (code === 'KeyS') input.thrDown = false;
    if (code === 'ShiftLeft' || code === 'ShiftRight') input.afterburner = false;
  }
  function handlePress(code) {
    var s = state.screen;
    if (code === 'KeyM') { Audio.setMuted(!Audio.isMuted()); return; }
    if (s === 'title') {
      if (code === 'Digit1') { state.selected = 0; startRun('dawn'); }
      else if (code === 'Digit2') { state.selected = 1; startRun('lake'); }
      else if (code === 'Digit3') { state.selected = 2; startRun('free'); }
      else if (code === 'Enter') startRun(state.selected === 0 ? 'dawn' : state.selected === 1 ? 'lake' : 'free');
      else if (code === 'ArrowLeft' || code === 'ArrowUp') state.selected = (state.selected + 2) % 3;
      else if (code === 'ArrowRight' || code === 'ArrowDown') state.selected = (state.selected + 1) % 3;
      else if (code === 'KeyH') { state.prevScreen = 'title'; state.screen = 'help'; }
      return;
    }
    if (s === 'briefing') {
      if (code === 'Enter' || code === 'Space') beginFlight();
      else if (code === 'KeyH') { state.prevScreen = 'briefing'; state.screen = 'help'; }
      else if (code === 'Escape') state.screen = 'title';
      return;
    }
    if (s === 'flight') {
      if (code === 'KeyV') { state.camMode = state.camMode === 'chase' ? 'cockpit' : 'chase'; Audio.blip(); }
      else if (code === 'KeyP' || code === 'Escape') state.screen = 'pause';
      else if (code === 'KeyR') startRun(state.mode);
      else if (code === 'KeyG') state.jet.gearDown = !state.jet.gearDown;
      else if (code === 'KeyH') { state.prevScreen = 'flight'; state.screen = 'help'; }
      return;
    }
    if (s === 'pause') {
      if (code === 'KeyP' || code === 'Escape' || code === 'Enter') state.screen = 'flight';
      else if (code === 'KeyR') startRun(state.mode);
      else if (code === 'KeyH') { state.prevScreen = 'pause'; state.screen = 'help'; }
      return;
    }
    if (s === 'results' || s === 'crash') {
      if (code === 'KeyR') startRun(state.mode);
      else if (code === 'Enter' || code === 'Escape') { state.screen = 'title'; Audio.startTheme(); }
      return;
    }
    if (s === 'help') {
      if (code === 'KeyH' || code === 'Escape' || code === 'Enter') state.screen = state.prevScreen;
      return;
    }
  }
  function update(dt) {
    state.time += dt;
    if (state.screen !== 'flight' || state.frozen) return;
    var jet = state.jet;
    var before = jet.time;
    Jet.step(jet, input, dt, state.mode);
    if (jet.crashed) { state.screen = 'crash'; Audio.thud(); return; }
    if (jet.landed) { endRun(true); return; }
    var res = Jet.checkRings(jet, state.rings);
    if (res === 'pass') {
      state.ringTimes.push(Math.round(jet.time));
      state.nextIdx = jet.ringsPassed + jet.ringsMissed;
      Audio.chime();
      var idx = state.nextIdx;
      if (state.mode !== 'free' && idx < W.RADIO.tower.length) setRadio(W.RADIO.tower[idx], 6);
      else if (state.mode !== 'free') setRadio(W.RADIO.idrus[state.ringTimes.length % W.RADIO.idrus.length], 6);
      if (state.mode !== 'free' && state.nextIdx >= state.rings.length) {
        setRadio('TOWER: "All rings done. Bring her home to runway 09, Dawn One."', 8);
        state.phase = 'landing';
      }
    } else if (res === 'miss') {
      state.nextIdx = jet.ringsPassed + jet.ringsMissed;
      setRadio('TOWER: "Ring missed — no harm, keep flying the valley."', 5);
    }
    if (state.radioT > 0) state.radioT -= dt;
    if (state.radioT <= 0) state.radio = '';
    /* Pak Idrus chimes in between rings, unhurried. */
    if (!state.radio && state.mode !== 'free' && Math.floor(jet.time) % 47 === 0 && jet.time > 5) {
      setRadio(W.RADIO.idrus[Math.floor(jet.time / 47) % W.RADIO.idrus.length], 6);
    }
    Audio.setEngine(jet.throttle, jet.speed, true);
  }
  function chaseCam(jet) {
    var back = 26, up = 7;
    var bx = jet.x - Math.sin(jet.hdg) * back;
    var bz = jet.z - Math.cos(jet.hdg) * back;
    var cam = R3.makeCamera(bx, jet.y + up, bz, jet.hdg, jet.pitch * 0.55 - 0.02, 0);
    return cam;
  }
  function cockpitCam(jet) {
    return R3.makeCamera(jet.x, jet.y + 1.2, jet.z, jet.hdg, jet.pitch * 0.7, jet.bank * 0.12);
  }
  function draw(ctx) {
    var st = {
      jet: state.jet, rings: state.rings, nextIdx: state.nextIdx,
      nextDist: nextDist(), modeName: state.modeName, mode: state.mode,
      best: state.best, selected: state.selected, result: state.result, phase: state.phase
    };
    try {
      if (state.screen === 'title') { SCR.drawTitle(ctx, st, state.time); return; }
      if (state.screen === 'briefing') { SCR.drawBriefing(ctx, st); return; }
      if (state.screen === 'help') { SCR.drawHelp(ctx); return; }
      if (state.screen === 'pause') {
        drawFlightFrame(ctx, st);
        SCR.drawPause(ctx);
        return;
      }
      if (state.screen === 'results') { drawFlightFrame(ctx, st); SCR.drawResults(ctx, st); return; }
      if (state.screen === 'crash') { drawFlightFrame(ctx, st); SCR.drawCrash(ctx, st); return; }
      drawFlightFrame(ctx, st);
    } catch (e) {
      state.errors.push(String(e && e.message || e));
      try { SCR.drawFallback(ctx, 'Compatibility view — the valley is still here.'); } catch (e2) { /* page stays alive */ }
    }
  }
  function drawFlightFrame(ctx, st) {
    var jet = state.jet;
    var cam = state.camMode === 'cockpit' ? cockpitCam(jet) : chaseCam(jet);
    var opts = { time: state.time, rings: state.rings, nextRing: state.nextIdx, jetPos: { x: jet.x, y: jet.y, z: jet.z } };
    if (state.camMode === 'chase') opts.jet = jet;
    R3.drawWorld(ctx, cam, opts);
    if (state.camMode === 'cockpit') {
      /* Cockpit first, HUD on top: no canopy frame ever covers a readout. */
      UI.drawCockpit(ctx, st);
      UI.drawHudTop(ctx, st);
      UI.drawRadio(ctx, state.radio, 392);
    } else {
      UI.drawHudTop(ctx, st);
      UI.drawRadio(ctx, state.radio, 648);
      /* Lower-left stack, both panels padded: minimap above the gauge block. */
      UI.drawMinimap(ctx, 16, 296, 208, 160, jet, state.rings, state.nextIdx);
      UI.drawGaugeRows(ctx, 16, 470, 208, st);
    }
  }
  global.AuroraGame = {
    state: state, startRun: startRun, beginFlight: beginFlight, keyDown: keyDown, keyUp: keyUp,
    update: update, draw: draw, MODES: MODES
  };
  /* Test hook: live state for the playtest driver, and a collected error list. */
  global.__aurora = {
    get screen() { return state.screen; },
    get mode() { return state.mode; },
    get ringsPassed() { return state.jet.ringsPassed; },
    get ringsTotal() { return state.rings.length; },
    get nextIdx() { return state.nextIdx; },
    get dist() { return nextDist(); },
    get alt() { return state.jet.y; },
    get spd() { return state.jet.speed; },
    get hdgDeg() { return ((U.deg(state.jet.hdg) % 360) + 360) % 360; },
    get x() { return state.jet.x; },
    get y() { return state.jet.y; },
    get z() { return state.jet.z; },
    get camMode() { return state.camMode; },
    get grade() { return state.result ? state.result.grade : null; },
    get errors() { return state.errors.slice(); },
    get frozen() { return state.frozen; },
    get landed() { return state.jet.landed; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
