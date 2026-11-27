/* AURORA RIDGE — main.js. Boot: no WebGL, no network, no exceptions.
   Any failure anywhere degrades to the graceful 2D fallback view. */
'use strict';
(function () {
  var errors = [];
  function reportError(msg) {
    errors.push(String(msg));
    try { window.__auroraErrors = errors.slice(); } catch (e) {}
  }
  window.addEventListener('error', function (ev) {
    reportError(ev.message || 'unknown error');
    if (window.__aurora) { /* keep the page alive; never rethrow */ }
    ev.preventDefault();
    return true;
  });
  function boot() {
    var canvas = document.getElementById('game');
    var ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (e) { reportError(e); }
    if (!ctx) {
      document.body.innerHTML = '<div style="color:#fff2d8;font:600 20px system-ui,sans-serif;padding:40px">AURORA RIDGE — Dawn Valley Ring Run<br><br>Your browser could not open a drawing surface. Please try desktop Chrome.</div>';
      return;
    }
    var Game = window.AuroraGame;
    var Shots = window.AuroraShots;
    var SCR = window.AuroraRenderScreens;
    /* Staged screenshot mode: ?shot=1..4 renders one frozen tableau. */
    var shotNum = 0;
    try { shotNum = Shots.setup(); } catch (e) { reportError(e); }
    if (shotNum) return;
    /* Live game. */
    var last = performance.now();
    function frame(now) {
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      try {
        Game.update(dt);
        Game.draw(ctx);
      } catch (e) {
        reportError(e);
        try { SCR.drawFallback(ctx, 'Compatibility view — the valley is still here.'); } catch (e2) {}
      }
      requestAnimationFrame(frame);
    }
    document.addEventListener('keydown', function (ev) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].indexOf(ev.code) >= 0) ev.preventDefault();
      try { Game.keyDown(ev.code); } catch (e) { reportError(e); }
    });
    document.addEventListener('keyup', function (ev) {
      try { Game.keyUp(ev.code); } catch (e) { reportError(e); }
    });
    try { window.AuroraAudio.startTheme(); } catch (e) { reportError(e); }
    requestAnimationFrame(frame);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
