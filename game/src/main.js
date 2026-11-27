/* main.js — boot for AURORA RIDGE. Sets up the renderer (WebGL with a 2D
   fallback), the game, and the frame loop. Nothing here throws: a failed
   subsystem degrades instead of breaking the page. */
'use strict';

(function () {
  window.__gameErrors = [];
  window.addEventListener('error', function (e) {
    try { window.__gameErrors.push(String(e.message || e.type)); } catch (err) { /* ignore */ }
  });
  window.addEventListener('unhandledrejection', function (e) {
    try { window.__gameErrors.push('rejection: ' + String(e.reason)); } catch (err) { /* ignore */ }
  });

  var renderer = new Renderer();
  window.__renderer = renderer;
  var glOk = false;
  try {
    glOk = renderer.init(document.getElementById('gl'), document.getElementById('fb'));
    if (glOk) renderer.buildAll();
  } catch (e) {
    glOk = false;
  }
  window.__rendererMode = renderer.mode;
  if (!glOk) {
    var note = document.getElementById('fallback-note');
    if (note) note.hidden = false;
  }

  Game.init();

  /* audio unlock on first gesture */
  function unlock() {
    try {
      AudioSys.ensure();
      AudioSys.resume();
      if (Game.state.screen === 'title') AudioSys.startTheme();
    } catch (e) { /* silent */ }
  }
  document.addEventListener('pointerdown', unlock);
  document.addEventListener('keydown', unlock);

  /* shot mode: ?shot=1..4 stages a frozen scene for screenshots */
  var shot = 0;
  try {
    var m = /[?&]shot=(\d)/.exec(window.location.search);
    if (m) shot = parseInt(m[1], 10) || 0;
  } catch (e) { shot = 0; }
  var frozenTime = 0;
  if (shot >= 1 && shot <= 4) {
    try { frozenTime = Shots.stage(shot) || 0; } catch (e) { shot = 0; }
  }
  window.__shot = shot;

  var last = performance.now();
  var time = 0;
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    try {
      if (shot) {
        time = frozenTime;
      } else {
        time += dt;
        Game.update(dt);
        if (Game.state.screen === 'fly') Game.updateHUD();
      }
      renderer.render(Game.renderState(time));
    } catch (e) {
      try { window.__gameErrors.push('frame: ' + String(e && e.message)); } catch (err) { /* ignore */ }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
