// main.js — boot for Aurora Ridge. Written fresh from the prose brief.
// WebGL failure must NEVER throw: any error during renderer setup drops the
// game into the 2D fallback with zero console errors.
'use strict';

(function () {
  var fallbackNote = null;
  function showFallbackNote(on) {
    var el = document.getElementById('fallback-note');
    if (el) el.style.display = on ? 'block' : 'none';
  }

  // Swallow uncaught errors into the fallback path instead of a blank page.
  // The message is kept on window for diagnostics (never thrown, never logged).
  window.addEventListener('error', function (e) {
    try {
      window.__lastWindowError = String((e && e.message) || e);
      if (window.__game && window.__renderer) {
        window.__renderer.glOK = false;
        showFallbackNote(true);
      }
    } catch (err) {}
    if (e && e.preventDefault) e.preventDefault();
    return true;
  });

  function boot() {
    var sky = document.getElementById('sky');
    var glc = document.getElementById('gl');
    sky.width = 1280; sky.height = 720;
    glc.width = 1280; glc.height = 720;

    var game = new Game();
    window.__game = game;
    game.bindUI();

    var renderer = null;
    try {
      renderer = new Renderer(sky, glc);
    } catch (e) {
      renderer = null;
    }
    if (!renderer) {
      // Renderer constructor itself failed: build a bare 2D-only stand-in.
      renderer = {
        glOK: false, time: 0,
        render: function (state, t) {
          this.time = t;
          Renderer.prototype.drawSky.call({ sky: sky }, 1280, 720, t, 0);
          Renderer.prototype.render2D.call({ sky: sky, time: t }, state);
        }
      };
    }
    window.__renderer = renderer;
    // In fallback the WebGL canvas must not cover the 2D sky scene.
    if (!renderer.glOK) glc.style.display = 'none';
    showFallbackNote(!renderer.glOK);

    // ?shot=N stages a deterministic screenshot scene.
    var params = new URLSearchParams(window.location.search || '');
    var shot = params.get('shot');
    if (shot) {
      try { applyShot(game, parseInt(shot, 10)); } catch (e) {}
    }

    var last = performance.now();
    var frameCount = 0;
    function frame(now) {
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      var t = now / 1000;
      try {
        // Staged screenshots (?shot=N) are frozen tableaus: the scene is
        // posed by applyShot and must not simulate forward while the slow
        // software renderer paints it, or the jet flies on and crashes.
        if (!game.shotMode) game.update(dt);
        renderer.render(game.renderState(), t);
      } catch (e) {
        try {
          window.__lastFrameError = String((e && e.message) || e) + ' | ' + ((e && e.stack) || '').split('\n').slice(1, 3).join(' / ');
          renderer.glOK = false;
          showFallbackNote(true);
          renderer.render(game.renderState(), t);
        } catch (e2) { window.__lastFrameError2 = String((e2 && e2.message) || e2); }
      }
      frameCount++;
      if (frameCount === 30) window.__framesReady = true;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
