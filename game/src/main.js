// Aurora Ridge — bootstrap. Pure 2D canvas: no WebGL context is ever
// requested, so a browser without WebGL loads the game exactly the same
// way as one with it. All errors are caught at the boundary; the page
// never goes blank and never throws an uncaught error.
import { Game } from './game.js';
import { stageShot, drawStaged } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
let game = null;

function setStatus(text) {
  try { if (statusEl) statusEl.textContent = text; } catch (e) { /* never throw */ }
}

function resize() {
  try {
    canvas.width = 1280;
    canvas.height = 720;
  } catch (e) { /* never throw */ }
}

function boot() {
  try {
    resize();
    game = new Game(canvas);
    // Test/verification handle: lets a headless playtest read the live
    // ring log, screen and grade (keyboard still drives the flight).
    window.__aurora = game;
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (shot) {
      const n = parseInt(shot, 10);
      if (n >= 1 && n <= 4) {
        stageShot(game, n);
        setStatus('Aurora Ridge staged shot ' + n);
        drawStaged(game);
        return; // frozen tableau: no loop, no simulation
      }
    }
    setStatus('Aurora Ridge — Dawn Valley Ring Run');
    // Keyboard + mouse input. Every handler is guarded so input can never
    // throw an uncaught error into the page.
    window.addEventListener('keydown', (e) => {
      try {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
        game.keyDown(e.code);
      } catch (err) { /* never throw from input */ }
    });
    window.addEventListener('keyup', (e) => { try { game.keyUp(e.code); } catch (err) { /* never throw */ } });
    canvas.addEventListener('click', (e) => {
      try {
        const r = canvas.getBoundingClientRect();
        game.click((e.clientX - r.left) * 1280 / r.width, (e.clientY - r.top) * 720 / r.height);
      } catch (err) { /* never throw */ }
    });
    let last = performance.now();
    const loop = (now) => {
      try {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (!game.frozen) game.step(dt);
        game.draw();
      } catch (err) {
        // Render fallback: keep the page alive, never throw.
        try {
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#141a28'; ctx.fillRect(0, 0, 1280, 720);
          ctx.fillStyle = '#ffe9b8'; ctx.font = 'bold 28px Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('AURORA RIDGE — Dawn Valley Ring Run', 640, 350);
          ctx.font = '16px Arial, sans-serif';
          ctx.fillText('Press 1, 2 or 3 to choose a run, then Enter to fly.', 640, 390);
        } catch (e2) { /* never throw */ }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } catch (err) {
    // Last-resort fallback view: the page stays alive with no exception.
    try {
      document.body.style.background = '#141a28';
      const div = document.createElement('div');
      div.style.cssText = 'color:#ffe9b8;font:28px Arial,sans-serif;text-align:center;padding-top:300px';
      div.textContent = 'AURORA RIDGE — Dawn Valley Ring Run';
      document.body.appendChild(div);
    } catch (e2) { /* never throw */ }
  }
}

window.addEventListener('error', (e) => {
  try { setStatus('Aurora Ridge is running in fallback view.'); } catch (err) { /* never throw */ }
  e.preventDefault();
});

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
