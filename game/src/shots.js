/* shots.js — deterministic staged scenes for the 4 screenshots (?shot=1..4).
   Each stage sets an exact jet pose, camera, ring state and frozen time, so a
   render is the same every run. Shot mode never advances the simulation. */
'use strict';

var Shots = (function () {
  function yawToward(from, to) {
    var dx = to[0] - from[0], dz = to[2] - from[2];
    return Math.atan2(-dx, -dz);
  }
  function setRings(G, nextIdx, doneBefore) {
    var rings = G.state.rings;
    for (var i = 0; i < rings.length; i++) {
      rings[i].state = i < nextIdx ? 'done' : (i === nextIdx ? 'next' : 'todo');
    }
    G.state.ringIdx = nextIdx;
    G.state.ringTimes = [];
    for (var j = 0; j < nextIdx; j++) G.state.ringTimes.push(18 + j * 14);
  }
  function pose(G, x, y, z, yaw, pitch, roll, speed) {
    var j = G.state.jet;
    j.x = x; j.y = y; j.z = z; j.yaw = yaw; j.pitch = pitch; j.roll = roll;
    j.speed = speed || 58; j.fuel = 78;
  }
  function radio(G, speaker, text) {
    document.getElementById('radio-speaker').textContent = speaker;
    document.getElementById('radio-text').textContent = text;
    document.getElementById('radio-line').hidden = false;
    G.state.radioUntil = 999;
  }

  function stage(n) {
    var G = Game;
    var S = G.state;
    S.shotMode = n;
    if (n === 1) {
      /* chase: banking through Pine Bend low over the mirror lake */
      G.startRun('dawn');
      setRings(G, 1, true);
      var ring = WORLD.RINGS[1];
      pose(G, -38, 58, -520, yawToward([-38, 58, -520], ring), -0.04, 0.62, 62);
      S.camera = 'chase';
      S.frozenTime = 8.4;
      S.time = 32.5; S.score = 265; S.style = 1.6;
      document.getElementById('cockpit').hidden = true;
      radio(G, 'TOWER', 'Ring two, left over the pines — you are looking good. Keep it smooth.');
    } else if (n === 2) {
      /* cockpit: lit panel, two rings ahead down the valley axis, runway lights far off.
         Jet high over the lake centre, due south, so the rings sit in open sky. */
      G.startRun('dawn');
      setRings(G, 2, true);
      pose(G, 0, 95, -420, yawToward([0, 95, -420], WORLD.RINGS[2]), 0.02, 0.08, 58);
      S.camera = 'cockpit';
      S.frozenTime = 12.6;
      S.time = 44.6; S.score = 390; S.style = 1.4;
      document.getElementById('cockpit').hidden = false;
      radio(G, 'PAK IDRUS', 'The pines on the west ridge are older than the airstrip. Fly gentle past them.');
    } else if (n === 3) {
      /* chase low over the lake on final: lit runway + town ahead */
      G.startRun('dawn');
      setRings(G, 10, true); /* all rings done */
      S.ringIdx = 10;
      pose(G, 140, 34, -80, Math.PI, -0.08, 0.05, 52);
      S.camera = 'chase';
      S.frozenTime = 21.2;
      S.time = 198.4; S.score = 1480; S.style = 1.7;
      document.getElementById('cockpit').hidden = true;
      radio(G, 'TOWER', 'Final gate behind you. Slow her down, centreline, lights are on for you.');
    } else if (n === 4) {
      /* title: jet parked on the airstrip at dawn */
      S.frozenTime = 4.8;
      S.time = 0;
      G.showScreen('title');
      document.getElementById('cockpit').hidden = true;
    }
    if (n === 1 || n === 2 || n === 3) {
      G.updateHUD();
      G.showScreen('fly');
      document.getElementById('cockpit').hidden = S.camera !== 'cockpit';
    }
    return S.frozenTime;
  }

  return { stage: stage };
})();
