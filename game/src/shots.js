// shots.js — deterministic staged screenshots (?shot=1..4).
// Written fresh from the prose brief. Each shot stages the game state, then
// renders one frame; the driver waits for window.__shotReady.
'use strict';

function applyShot(game, n) {
  game.shotMode = n;
  var jet = game.jet;
  if (n === 1) {
    // Chase view: jet banking through a glowing ring low over the mirror lake.
    game.startRun('dawn');
    game.beginFlight();
    jet.x = -95; jet.z = -60; jet.y = 52;
    jet.heading = Math.PI; jet.pitch = 0.02; jet.roll = -0.55;
    jet.speed = 95; jet.throttle = 0.8; jet.ab = true; jet.onGround = false;
    game.ringIndex = 1; // next ring is ring 2, ahead over the water
    game.rings.forEach(function (r, i) { if (i < 1) r.passed = true; });
    game.score = 210; game.elapsed = 42; game.timeLeft = 266;
    game.snapCamera();
    game.setRadio(2);
    game.updateHUD();
  } else if (n === 2) {
    // Cockpit view: lit panel, two rings ahead over the valley, runway far off.
    game.startRun('dawn');
    game.beginFlight();
    game.camMode = 'cockpit';
    jet.x = 40; jet.z = 90; jet.y = 58;
    jet.heading = Math.PI; jet.pitch = 0.03; jet.roll = 0.12;
    jet.speed = 102; jet.throttle = 0.75; jet.onGround = false;
    game.ringIndex = 3; // rings 4 and 5 ahead
    game.rings.forEach(function (r, i) { if (i < 3) r.passed = true; });
    game.score = 640; game.elapsed = 96; game.timeLeft = 228;
    game.setRadio(4);
    game.updateHUD();
    game.showScreen('flight');
  } else if (n === 3) {
    // Final approach: chase view low over the lake, lit runway filling the
    // lower-centre frame, landing lights on, next ring fully inside frame.
    // The jet sits just 90 m short of the threshold so the strip looms large.
    game.startRun('dawn');
    game.beginFlight();
    jet.x = WORLD.RUNWAY.x - 6; jet.z = WORLD.RUNWAY.z0 - 90; jet.y = 20;
    jet.heading = Math.PI; jet.pitch = -0.08; jet.roll = 0.02;
    jet.speed = 78; jet.throttle = 0.45; jet.onGround = false;
    game.ringIndex = 9; // final ring 10 sits ahead, fully in frame
    game.rings.forEach(function (r, i) { if (i < 9) r.passed = true; });
    game.score = 1840; game.elapsed = 218; game.timeLeft = 96;
    game.snapCamera();
    game.setRadio(9);
    game.updateHUD();
  } else if (n === 4) {
    // Title screen: jet parked BIG on the airstrip at dawn, town + lake + peaks.
    game.jet.reset('dawn');
    game.jet.x = WORLD.RUNWAY.x; game.jet.z = WORLD.RUNWAY.cz + 10;
    game.jet.y = WORLD.terrainHeight(game.jet.x, game.jet.z) + 2.2;
    // Parked at a three-quarter angle so the title camera sees the silver
    // fuselage side, canopy and wings — not just the tail.
    game.jet.heading = Math.PI - 0.6; game.jet.onGround = true;
    game.camMode = 'title';
    game.camPos = { x: game.jet.x + 14, y: game.jet.y + 4.5, z: game.jet.z + 20 };
    game.showScreen('title');
  }
  window.__shotReady = true;
}
