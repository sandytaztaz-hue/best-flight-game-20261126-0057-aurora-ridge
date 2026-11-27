/* AURORA RIDGE — shots.js. Deterministic staged scenes for the four screenshots.
   Every staged scene FREEZES the simulation: the jet never flies on, never
   crashes, and ring-miss logic never fires while parked. */
'use strict';
(function (global) {
  var U = global.AuroraUtil;
  var W = global.AuroraWorld;
  var Jet = global.AuroraJet;
  var R3 = global.AuroraRender3D;
  var UI = global.AuroraRenderUI;
  var SCR = global.AuroraRenderScreens;
  var Game = global.AuroraGame;

  function params() {
    var q = {};
    var s = (global.location && global.location.search || '').replace(/^\?/, '');
    s.split('&').forEach(function (kv) {
      var p = kv.split('=');
      if (p[0]) q[p[0]] = decodeURIComponent(p[1] || '');
    });
    return q;
  }
  function stFor(jet, rings, nextIdx, extra) {
    var st = {
      jet: jet, rings: rings, nextIdx: nextIdx, nextDist: Jet.ringDistance(jet, rings),
      modeName: 'DAWN RUN', mode: 'dawn', best: { dawn: 'A', lake: 'B', free: null },
      selected: 0, result: null, phase: 'cruise'
    };
    if (extra) for (var k in extra) st[k] = extra[k];
    return st;
  }
  /* Shot 1 — dawn chase: jet banking through a glowing ring low over the lake. */
  function shot1(ctx, time) {
    var jet = Jet.makeJet();
    jet.x = 0; jet.y = 55; jet.z = 40; jet.hdg = 0; jet.pitch = 0.04; jet.bank = -0.42;
    jet.speed = 150; jet.throttle = 0.7; jet.points = 240; jet.style = 1.4; jet.time = 42;
    var rings = W.DAWN_RINGS;
    var cam = R3.makeCamera(jet.x - Math.sin(jet.hdg) * 26, jet.y + 7, jet.z - Math.cos(jet.hdg) * 26, jet.hdg, 0.0, 0);
    /* Only the near rings are drawn: the far ones would cluster as bubbles. */
    R3.drawWorld(ctx, cam, { time: time, rings: rings.slice(0, 3), nextRing: 0, jet: jet, jetPos: { x: jet.x, y: jet.y, z: jet.z } });
    var st = stFor(jet, rings, 0);
    UI.drawHudTop(ctx, st);
    UI.drawRadio(ctx, W.RADIO.tower[0], 648);
    UI.drawMinimap(ctx, 16, 296, 208, 160, jet, rings, 0);
    UI.drawGaugeRows(ctx, 16, 470, 208, st);
  }
  /* Shot 2 — cockpit: full dense panel, yoke, consoles, canopy; two rings ahead. */
  function shot2(ctx, time) {
    var jet = Jet.makeJet();
    jet.x = 0; jet.y = 58; jet.z = -40; jet.hdg = 0.02; jet.pitch = 0.02; jet.bank = 0.06;
    jet.speed = 132; jet.throttle = 0.62; jet.points = 180; jet.style = 1.3; jet.time = 28;
    jet.fuel = 82; jet.gearDown = false;
    var rings = W.DAWN_RINGS;
    var cam = R3.makeCamera(jet.x, jet.y + 1.2, jet.z, jet.hdg, -0.10, 0.01);
    /* Staged rings sit high enough to stay whole above the glareshield, with margin. */
    var stagedRings = [{ x: -30, y: 85, z: 150, r: 30 }, { x: 75, y: 95, z: 330, r: 30 }];
    R3.drawWorld(ctx, cam, { time: time, rings: stagedRings, nextRing: 0, jetPos: { x: jet.x, y: jet.y, z: jet.z } });
    var st = stFor(jet, rings, 0);
    UI.drawCockpit(ctx, st);
    UI.drawHudTop(ctx, st);
    UI.drawRadio(ctx, W.RADIO.tower[1], 392);
  }
  /* Shot 3 — landing: the full runway from threshold to far end, jet on final. */
  function shot3(ctx, time) {
    var jet = Jet.makeJet();
    jet.x = 210; jet.y = 34; jet.z = -40; jet.hdg = 0; jet.pitch = -0.06; jet.bank = 0.02;
    jet.speed = 118; jet.throttle = 0.42; jet.points = 940; jet.style = 1.8; jet.time = 238;
    jet.fuel = 46; jet.gearDown = true; jet.flaps = 1; jet.ringsPassed = 9;
    var rings = W.DAWN_RINGS;
    var cam = R3.makeCamera(jet.x - Math.sin(jet.hdg) * 30, jet.y + 9, jet.z - Math.cos(jet.hdg) * 30, jet.hdg, -0.10, 0);
    /* Only the final gate is drawn: the runway is the star of this shot. */
    R3.drawWorld(ctx, cam, { time: time, rings: [{ x: 210, y: 42, z: 60, r: 30, label: 'FINAL GATE' }], nextRing: 0, jet: jet, jetPos: { x: jet.x, y: jet.y, z: jet.z } });
    var st = stFor(jet, rings, 9, { phase: 'landing' });
    UI.drawHudTop(ctx, st);
    UI.drawRadio(ctx, 'TOWER: "Final gate. Runway two-seven is yours — bring her home, Dawn."', 648);
    UI.drawMinimap(ctx, 16, 296, 208, 160, jet, rings, 9);
    UI.drawGaugeRows(ctx, 16, 470, 208, st);
  }
  /* Shot 4 — title: dense layered dawn title screen. */
  function shot4(ctx, time) {
    var st = {
      jet: Jet.makeJet(), rings: W.DAWN_RINGS, nextIdx: 0, nextDist: 0,
      modeName: 'DAWN RUN', mode: 'dawn', best: { dawn: 'A', lake: 'B', free: null },
      selected: 0, result: null, phase: 'cruise'
    };
    SCR.drawTitle(ctx, st, time);
  }
  function runShot(ctx, num, time) {
    if (num === 1) shot1(ctx, time);
    else if (num === 2) shot2(ctx, time);
    else if (num === 3) shot3(ctx, time);
    else if (num === 4) shot4(ctx, time);
    else return false;
    return true;
  }
  function setup() {
    var q = params();
    var n = parseInt(q.shot || '0', 10);
    if (!n || n < 1 || n > 4) return 0;
    Game.state.frozen = true;
    Game.state.screen = 'shot';
    try {
      var canvas = global.document.getElementById('game');
      var ctx = canvas.getContext('2d');
      runShot(ctx, n, 12.5);
    } catch (e) {
      global.__shotError = (e && e.stack) || String(e);
      try {
        var c2 = global.document.getElementById('game');
        var x2 = c2.getContext('2d');
        SCR.drawFallback(x2, 'AURORA RIDGE — compatibility view.');
      } catch (e2) {}
    }
    global.__shotReady = true;
    global.document.title = 'AURORA RIDGE shot ' + n;
    return n;
  }
  global.AuroraShots = { setup: setup, runShot: runShot };
})(typeof window !== 'undefined' ? window : globalThis);
