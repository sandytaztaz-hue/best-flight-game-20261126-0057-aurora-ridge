// Aurora Ridge — deterministic staged screenshots (?shot=1..4).
// Every staging FREEZES the simulation: the jet never flies on, never
// crashes, and ring-miss logic never fires while parked.
import { makeCamera } from './util.js';
import { Jet } from './jet.js';
import { RINGS } from './world.js';
import { renderScene } from './render.js';

// Shot 3 restage (FIX-3): low CLOSE final-approach camera. The camera
// sits ~95 m short of the threshold, low, looking almost level down the
// runway centreline. The near threshold lands in the bottom third with
// the "09" and piano keys big and readable; the strip runs the full frame
// to the far threshold with its red end lights; the FINAL GATE ring is
// small, high and offset right of the centreline, never covering the strip.
export function stageShot(game, n) {
  const jet = game.jet;
  game.frozen = true;
  game.screen = 'flight';
  game.elapsed = 0;
  if (n === 1) {
    // Dawn chase: jet banking through ring 1 low over the mirror lake.
    jet.x = -60; jet.y = 62; jet.z = 230; jet.heading = 0.15; jet.bank = 0.42;
    jet.pitch = 0.02; jet.speed = 118; jet.throttle = 0.8; jet.afterburner = true;
    jet.ringIndex = 0; jet.passed = 0; jet.lights = true;
    game.camera = 'chase';
    game.radioText = 'TOWER — Dawn One, ring one dead ahead over the lake — looking good.';
    game.radioUntil = 9999;
    game.view = { camera: 'chase', hud: true };
  } else if (n === 2) {
    // Cockpit: full dense panel, two whole rings ahead over the valley.
    // The jet sits further back than the ring so both rings read whole
    // with margin, neither one filling the windshield.
    jet.x = -40; jet.y = 58; jet.z = 100; jet.heading = 0; jet.bank = 0.05;
    jet.pitch = 0.01; jet.speed = 104; jet.throttle = 0.66; jet.afterburner = false;
    jet.ringIndex = 0; jet.passed = 0; jet.lights = true;
    game.camera = 'cockpit';
    game.radioText = 'PAK IDRUS — The lake is glass this morning. Fly it like you mean it.';
    game.radioUntil = 9999;
    game.view = { camera: 'cockpit', hud: true };
  } else if (n === 3) {
    // Lake landing, restaged: LOW and CLOSE on final. The camera sits just
    // 95 m short of the threshold, low, looking almost level down the
    // centreline, so the near threshold lands in the bottom third with the
    // "09" and piano keys big and readable, and the strip runs the full
    // frame to the far threshold and its red end lights. The jet is on
    // final above the runway's near third (z=250), small, gear down,
    // landing lights on — clear of the threshold markings. Only the FINAL
    // GATE ring is drawn: small, high, right of the centreline, never
    // covering the strip.
    jet.x = 0; jet.y = 38; jet.z = 250; jet.heading = 0; jet.bank = 0.02;
    jet.pitch = -0.03; jet.speed = 72; jet.throttle = 0.42; jet.afterburner = false;
    jet.gear = true; jet.flaps = 0.5; jet.lights = true;
    jet.ringIndex = 9; jet.passed = 9; jet.missed = 0;
    game.camera = 'chase';
    game.radioText = 'TOWER — Dawn One, runway 09 clear — gear down, steady on the glide path.';
    game.radioUntil = 9999;
    game.view = {
      camera: 'chase', hud: true, onlyFinal: true, jetScaleMax: 1.0,
      cameraOverride: makeCamera(0, 26, -95, 0, -0.06),
    };
  } else {
    // Title screen (shot 4): the dense dawn title tableau.
    game.screen = 'title';
    game.mode = 0;
    game.view = null;
  }
  // Ring states follow ringIndex so the next ring glows gold.
  game.ringState = RINGS.map((r, i) => i < jet.ringIndex ? 'passed' : i === jet.ringIndex ? 'next' : 'todo');
}

export function drawStaged(game) {
  if (game.screen === 'title') { game.drawTitle(game.ctx); return; }
  renderScene(game.ctx, game, game.view || { camera: game.camera });
}
