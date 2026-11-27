// Aurora Ridge — shots.js: deterministic staged screenshot scenes (?shot=1..4).
// Each staging freezes the simulation (staged=true) so the tableau never
// flies on, crashes, or fires ring-miss logic while parked.
'use strict';

AR.applyShot = function (game, n) {
  var W = AR.WORLD;
  game.staged = true;
  game.audio.muted = true;
  // Clear any per-shot overrides from a previous staging first.
  game.jetScreen = null;
  game.lightPools = false;
  if (n === 1) {
    // Shot 1 — dawn chase: banking through ring 3 over the mirror lake,
    // afterburners streaking, planet + asteroids + nebula above.
    game.jet = AR.createJet('dawn');
    var j = game.jet;
    j.x = 120 - 0.68 * 130; j.y = 380 - 0.73 * 130; j.z = 82;
    j.heading = 43; j.roll = -30; j.pitch = 2;
    j.speed = 86; j.throttle = 0.9; j.afterburner = true;
    j.ringIndex = 2; j.ringsPassed = 2; j.score = 248; j.time = 62;
    j.smooth = 88; j.style = 1.44; j.fuel = 74;
    game.screen = 'flight';
    game.view = 'chase';
    game.modeName = 'DAWN RUN';
    game.setRadio('Tower: Ring three, right over the lake. Afterburners look beautiful.');
    game.radioTimer = 999;
  } else if (n === 2) {
    // Shot 2 — cockpit: full dense panel, two whole rings ahead over the
    // valley, lake and far runway through the canopy. The jet sits between
    // rings 3 and 4, heading -10 so ring 4 is centred and ring 5 sits
    // right-of-centre, both whole with margin.
    game.jet = AR.createJet('dawn');
    var k = game.jet;
    k.x = -180; k.y = 300; k.z = 140;
    k.heading = -10; k.roll = -4; k.pitch = -1;
    k.speed = 78; k.throttle = 0.72; k.afterburner = false;
    k.ringIndex = 3; k.ringsPassed = 3; k.score = 372; k.time = 96;
    k.smooth = 91; k.style = 1.45; k.fuel = 68;
    game.screen = 'flight';
    game.view = 'cockpit';
    game.modeName = 'DAWN RUN';
    game.setRadio('Pak Idrus: Two rings ahead, Rani. Smooth hands — the mountain rewards the patient.');
    game.radioTimer = 999;
  } else if (n === 3) {
    // Shot 3 — lake landing (fix-3 restage, nebula sky): low and close on
    // final, runway big in the lower-centre, near threshold readable,
    // far ending with red lights, FINAL GATE small and high, clear of the strip.
    game.jet = AR.createJet('dawn');
    var m = game.jet;
    m.x = 380; m.y = 218; m.z = 30;
    m.heading = 0; m.roll = 0; m.pitch = -6;
    m.speed = 56; m.throttle = 0.34; m.afterburner = false;
    m.ringIndex = 9; m.ringsPassed = 9; m.score = 1180; m.time = 214;
    m.smooth = 86; m.style = 1.43; m.fuel = 41;
    game.screen = 'flight';
    game.view = 'chase';
    game.modeName = 'DAWN RUN';
    game.lightPools = true;
    // Jet smaller and higher in frame so the near threshold stays clear
    // and the small FINAL GATE stays visible above it.
    game.jetScreen = { x: 640, y: 230, scale: 0.5 };
    game.setRadio('Tower: Dawn One, cleared to land runway 09. Gear down, flaps set.');
    game.radioTimer = 999;
  } else {
    // Shot 4 — title: dense layered title, big parked jet with its nose
    // ALONG the runway/flight-path direction, fuel truck + marshaller.
    game.jet = AR.createJet('dawn');
    game.screen = 'title';
    game.view = 'chase';
    game.modeName = 'DAWN RUN';
    game.best = { dawn: 'A', lake: 'B', free: 'S' };
    game.radioLine = '';
  }
  return game;
};
