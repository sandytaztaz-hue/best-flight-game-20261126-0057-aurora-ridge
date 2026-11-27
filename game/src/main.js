// Aurora Ridge — main.js: boot, game loop, input wiring, error guard.
// The game is a pure 2D canvas renderer: it never asks for WebGL, so it
// cannot throw when WebGL is unavailable. Any unexpected error is caught
// and shown on the page instead of killing the game.
'use strict';

(function () {
  var canvas = document.getElementById('game');
  var statusEl = document.getElementById('status');

  function showStatus(msg) {
    if (statusEl) statusEl.textContent = msg;
  }

  // Global error guard: record the error visibly, never let it kill the page.
  window.addEventListener('error', function (e) {
    showStatus('Recovered from an error: ' + (e.message || 'unknown') + ' — the game keeps running.');
    if (window.__AR && window.__AR.errors) window.__AR.errors.push(String(e.message || e.error));
    return true;
  });

  var game = null;
  try {
    game = new AR.Game(canvas);
  } catch (err) {
    showStatus('The game could not start: ' + err.message);
    window.__AR = { started: false, errors: [String(err && err.message)] };
    return;
  }

  // Staged screenshot scenes: ?shot=1..4 freezes the simulation.
  var params = new URLSearchParams(window.location.search);
  var shot = parseInt(params.get('shot') || '0', 10);
  if (shot >= 1 && shot <= 4) {
    try {
      AR.applyShot(game, shot);
      showStatus('Staged scene ' + shot + ' — Aurora Ridge');
    } catch (err) {
      showStatus('Staging failed: ' + err.message);
    }
  } else {
    game.toTitle();
  }

  // Expose a small probe surface for automated playtests (read-only state).
  window.__AR = {
    started: true,
    errors: [],
    game: game,
    shot: shot,
    state: function () {
      return {
        screen: game.screen, view: game.view,
        score: game.jet.score, ringsPassed: game.jet.ringsPassed,
        ringIndex: game.jet.ringIndex, fuel: game.jet.fuel,
        grade: game.grade, log: game.jet.log.slice(),
        x: game.jet.x, y: game.jet.y, z: game.jet.z,
        heading: game.jet.heading, speed: game.jet.speed
      };
    }
  };

  // Input wiring.
  window.addEventListener('keydown', function (e) {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].indexOf(e.code) >= 0) {
      e.preventDefault();
    }
    try { game.keyDown(e.code); } catch (err) { showStatus('Input error: ' + err.message); }
  });
  window.addEventListener('keyup', function (e) {
    try { game.keyUp(e.code); } catch (err) { /* ignore */ }
  });
  canvas.addEventListener('click', function () {
    try { game.audio.ensure(); } catch (err) { /* ignore */ }
  });

  // Main loop: fixed clamp on dt, draw every frame.
  var last = performance.now();
  function frame(now) {
    var dt = (now - last) / 1000;
    last = now;
    try {
      if (game.staged) game.radioTimer = 999; // keep the staged radio line up
      game.update(dt);
      game.draw();
    } catch (err) {
      showStatus('Frame error (recovered): ' + err.message);
      if (window.__AR && window.__AR.errors) window.__AR.errors.push(String(err.message));
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  showStatus('Aurora Ridge — Dawn Valley Ring Run');
})();
