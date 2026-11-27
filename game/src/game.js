// Aurora Ridge — game state machine: title, briefing, flight, pause,
// results, help. Ring logic, landing, grades, localStorage best grades,
// radio dialogue (Tower + Pak Idrus). Staged screenshots freeze the sim.
import { clamp, fmtTime, noise2 } from './util.js';
import { Jet } from './jet.js';
import { RINGS, LAKE_RINGS, RUNWAY } from './world.js';
import { renderScene } from './render.js';
import { AudioSys } from './audio.js';

export const MODES = [
  { key: '1', name: 'Dawn Run', desc: 'The full 10-ring course down the valley, then land on runway 09.', rings: 10 },
  { key: '2', name: 'Lake Circuit', desc: 'A short 5-ring loop low over the mirror lake at first light.', rings: 5 },
  { key: '3', name: 'Free Flight', desc: 'No timer, no rings — explore the valley, the lake and the ridges.', rings: 0 },
];

const RADIO = [
  { at: 0, who: 'TOWER', text: 'Tower: Dawn One, wind 350 at 6, runway 09 clear — good morning, Rani.' },
  { at: 1, who: 'PAK IDRUS', text: 'Pak Idrus: Ah, the lake is glass this morning. Fly it like you mean it.' },
  { at: 3, who: 'TOWER', text: 'Tower: Ring four, left over the pines — you are looking good.' },
  { at: 5, who: 'PAK IDRUS', text: 'Pak Idrus: I landed here in ’89 with a crosswind and a prayer. You have neither.' },
  { at: 7, who: 'TOWER', text: 'Tower: Two rings left, then bring her home to 09. Gear down early.' },
  { at: 9, who: 'TOWER', text: 'Tower: Final gate ahead — steady hands, Dawn One.' },
];

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.jet = new Jet();
    this.audio = new AudioSys();
    this.screen = 'title'; // title | briefing | flight | pause | results | help
    this.mode = 0;
    this.camera = 'chase';
    this.time = 0;
    this.elapsed = 0;
    this.score = 0;
    this.radioText = '';
    this.radioUntil = 0;
    this.frozen = false; // staged screenshots freeze the sim
    this.keys = {};
    this.ringLog = [];
    this.grade = '';
    this.resultNote = '';
    this.best = this.loadBest();
    this.mouse = { x: 0, y: 0, clicked: false };
    this.helpFrom = 'title';
  }
  loadBest() {
    try {
      const raw = localStorage.getItem('aurora-ridge-best');
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }
  saveBest() {
    try { localStorage.setItem('aurora-ridge-best', JSON.stringify(this.best)); } catch (e) { /* storage may be off */ }
  }
  ringList() {
    if (this.mode === 1) return LAKE_RINGS.map(i => RINGS[i]);
    if (this.mode === 2) return [];
    return RINGS;
  }
  startRun(modeIdx) {
    this.mode = modeIdx;
    this.jet.reset();
    this.screen = 'flight';
    this.elapsed = 0;
    this.score = 0;
    this.ringLog = [];
    this.camera = 'chase';
    this.radioText = '';
    this.radioUntil = 0;
    this.audio.ensure();
    this.sayRadio(0);
  }
  sayRadio(idx) {
    const line = RADIO[idx];
    if (!line) return;
    this.radioText = line.who + ' — ' + line.text;
    this.radioUntil = this.time + 5;
    this.audio.radio();
  }
  // One simulation step (not called while frozen or paused).
  step(dt) {
    this.time += dt;
    if (this.screen !== 'flight') return;
    this.elapsed += dt;
    const k = this.keys;
    const input = {
      pitch: (k['ArrowUp'] || k['KeyW'] ? -1 : 0) + (k['ArrowDown'] || k['KeyS'] ? 1 : 0),
      roll: (k['ArrowLeft'] || k['KeyA'] ? -1 : 0) + (k['ArrowRight'] || k['KeyD'] ? 1 : 0),
      throttleUp: !!k['ShiftLeft'] || !!k['ShiftRight'],
      throttleDown: !!k['ControlLeft'],
      afterburner: !!(k['ShiftLeft'] || k['ShiftRight']),
    };
    const windX = Math.sin(350 * Math.PI / 180) * 0; // headwind component only
    this.jet.update(dt, input, windX);
    this.audio.setFlight(this.jet.throttle, this.jet.speed, this.jet.afterburner);
    // Ring pass / miss. Missed rings only count once airborne (never staged).
    const rings = this.ringList();
    const idx = this.jet.ringIndex;
    if (idx < rings.length) {
      const r = rings[idx];
      const d = Math.hypot(r.x - this.jet.x, r.y - this.jet.y, r.z - this.jet.z);
      if (d < r.r + 6) {
        this.jet.ringIndex++;
        this.jet.passed++;
        const pts = Math.round(100 * this.jet.smooth);
        this.score += pts;
        this.jet.ringTimes.push(this.elapsed);
        this.ringLog.push('ring ' + (idx + 1) + ' passed at ' + fmtTime(this.elapsed) + ' +' + pts);
        this.audio.chime();
        this.sayRadio(Math.min(idx + 1, RADIO.length - 1));
      } else if (this.jet.z > r.z + 60 && this.jet.y > 10) {
        // Flew past the ring plane without passing through it.
        this.jet.ringIndex++;
        this.jet.missed++;
        this.ringLog.push('ring ' + (idx + 1) + ' missed at ' + fmtTime(this.elapsed));
      }
    }
    if (this.time > this.radioUntil) this.radioText = '';
    if (!this.jet.alive) this.endRun();
  }
  endRun() {
    const rings = this.ringList();
    const total = rings.length;
    const passed = this.jet.passed;
    let grade = 'C';
    if (this.jet.landed && passed === total && total > 0) grade = 'S';
    else if (this.jet.landed && passed >= total * 0.7) grade = 'A';
    else if (this.jet.landed || passed >= total * 0.5) grade = 'B';
    if (this.jet.crashed) grade = 'C';
    this.grade = grade;
    this.resultNote = this.jet.landed
      ? 'Clean landing on runway 09 — centreline held.'
      : this.jet.crashed ? 'Off the strip — the valley keeps its secrets.' : 'Run ended.';
    const key = MODES[this.mode].name;
    const prev = this.best[key];
    // Grade rank: S beats A beats B beats C (string order would rank S worst).
    const rank = { S: 0, A: 1, B: 2, C: 3 };
    if (!prev || this.score > prev.score || rank[grade] < rank[prev.grade]) {
      this.best[key] = { score: this.score, grade, time: fmtTime(this.elapsed) };
      this.saveBest();
    }
    this.screen = 'results';
    if (this.jet.landed) this.audio.rumble();
  }
  forceEnd() { // for playtests: end the run and show results
    if (this.screen === 'flight') { this.jet.landed = true; this.jet.alive = false; this.endRun(); }
  }
  // ---- Input ----
  keyDown(code) {
    this.keys[code] = true;
    this.audio.ensure();
    if (code === 'KeyM') { const m = this.audio.toggleMute(); this.radioText = m ? 'Sound muted.' : 'Sound on.'; this.radioUntil = this.time + 2; return; }
    if (this.screen === 'title') {
      if (code === 'Digit1') { this.mode = 0; this.screen = 'briefing'; }
      else if (code === 'Digit2') { this.mode = 1; this.screen = 'briefing'; }
      else if (code === 'Digit3') { this.mode = 2; this.screen = 'briefing'; }
      else if (code === 'KeyH') { this.helpFrom = 'title'; this.screen = 'help'; }
      else if (code === 'Enter') { this.screen = 'briefing'; }
    } else if (this.screen === 'briefing') {
      if (code === 'Enter' || code === 'Space') this.startRun(this.mode);
      else if (code === 'Escape') this.screen = 'title';
    } else if (this.screen === 'flight') {
      if (code === 'KeyV') this.camera = this.camera === 'chase' ? 'cockpit' : 'chase';
      else if (code === 'KeyP' || code === 'Escape') this.screen = 'pause';
      else if (code === 'KeyG') this.jet.gear = !this.jet.gear;
      else if (code === 'KeyF') this.jet.flaps = this.jet.flaps > 0.2 ? 0 : 0.5;
      else if (code === 'KeyR') this.startRun(this.mode);
      else if (code === 'KeyH') { this.helpFrom = 'flight'; this.screen = 'help'; }
    } else if (this.screen === 'pause') {
      if (code === 'KeyP' || code === 'Escape' || code === 'Enter') this.screen = 'flight';
      else if (code === 'KeyR') this.startRun(this.mode);
      else if (code === 'KeyQ') this.screen = 'title';
    } else if (this.screen === 'results') {
      if (code === 'KeyR' || code === 'Enter') this.startRun(this.mode);
      else if (code === 'KeyT' || code === 'Escape') this.screen = 'title';
    } else if (this.screen === 'help') {
      if (code === 'Escape' || code === 'KeyH' || code === 'Enter') this.screen = this.helpFrom;
    }
  }
  keyUp(code) { this.keys[code] = false; }
  click(x, y) {
    this.mouse = { x, y, clicked: true };
    this.audio.ensure();
    if (this.screen === 'title') {
      for (let i = 0; i < 3; i++) {
        const cx = 190 + i * 320, cy = 470;
        if (x > cx - 140 && x < cx + 140 && y > cy - 70 && y < cy + 70) {
          this.mode = i; this.screen = 'briefing'; return;
        }
      }
    } else if (this.screen === 'briefing') {
      if (x > 540 && x < 740 && y > 600 && y < 648) this.startRun(this.mode);
    } else if (this.screen === 'results') {
      if (x > 490 && x < 640 && y > 600 && y < 648) this.startRun(this.mode);
      if (x > 650 && x < 800 && y > 600 && y < 648) this.screen = 'title';
    }
  }
  // ---- Drawing ----
  draw() {
    const ctx = this.ctx;
    if (this.screen === 'flight' || this.screen === 'pause') {
      renderScene(ctx, this, { camera: this.camera });
      if (this.screen === 'pause') this.drawPause(ctx);
      return;
    }
    if (this.screen === 'title') { this.drawTitle(ctx); return; }
    if (this.screen === 'briefing') { this.drawBriefing(ctx); return; }
    if (this.screen === 'results') { this.drawResults(ctx); return; }
    if (this.screen === 'help') { this.drawHelp(ctx); return; }
  }
  // Title: dense dawn scene — layered sky, ridges, lake glitter, town,
  // big parked jet with crew, three mode cards, controls strip.
  drawTitle(ctx) {
    const t = this.time;
    // Sky + sun + clouds (same dawn language as the 3D scene).
    const g = ctx.createLinearGradient(0, 0, 0, 720);
    g.addColorStop(0, '#263460'); g.addColorStop(0.42, '#7a6080');
    g.addColorStop(0.62, '#ffb06e'); g.addColorStop(0.75, '#ffd9a0');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1280, 720);
    const sx = 870, sy = 216;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 280);
    glow.addColorStop(0, 'rgba(255,236,190,0.95)');
    glow.addColorStop(0.3, 'rgba(255,200,120,0.5)');
    glow.addColorStop(1, 'rgba(255,180,100,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#fff3d0';
    ctx.beginPath(); ctx.arc(sx, sy, 26, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.globalAlpha = 0.10; ctx.fillStyle = '#ffe6b0';
    for (let i = -2; i <= 2; i++) {
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(-0.5 + i * 0.16);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(60, 520); ctx.lineTo(150, 520); ctx.closePath();
      ctx.fill(); ctx.restore();
    }
    ctx.restore();
    for (const c of [{ x: 200, y: 90, r: 110 }, { x: 480, y: 60, r: 80 }, { x: 1120, y: 120, r: 120 }]) {
      for (const off of [-0.45, 0, 0.45]) {
        const px = c.x + off * c.r, pr = c.r * 0.52;
        const cg = ctx.createRadialGradient(px, c.y, 1, px, c.y, pr);
        cg.addColorStop(0, 'rgba(255,225,205,0.30)');
        cg.addColorStop(1, 'rgba(255,210,190,0)');
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.arc(px, c.y, pr, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Three mountain layers, noise-shaped so the crests read as craggy
    // peaks, not smooth sine hills.
    const ridge = (base, amp, col, seed) => {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(0, 720);
      for (let x = 0; x <= 1280; x += 16) {
        const n = noise2(x * 0.008, seed * 1.7) * 0.65 + noise2(x * 0.021, seed) * 0.35;
        ctx.lineTo(x, base - (0.25 + n * 0.75) * amp);
      }
      ctx.lineTo(1280, 720); ctx.closePath(); ctx.fill();
    };
    ridge(430, 130, 'rgba(96,92,128,0.6)', 3);
    ridge(470, 110, 'rgba(74,76,108,0.85)', 7);
    ridge(510, 90, 'rgba(52,58,84,1)', 11);
    // Mirror lake between the far shore and the airfield, with a soft
    // sun-glitter path and shore foam along its far edge.
    ctx.fillStyle = '#46648c';
    ctx.fillRect(0, 470, 1280, 90);
    const lg = ctx.createLinearGradient(870, 470, 870, 560);
    lg.addColorStop(0, 'rgba(255,220,150,0.28)');
    lg.addColorStop(1, 'rgba(255,220,150,0.03)');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.moveTo(820, 470); ctx.lineTo(920, 470); ctx.lineTo(1000, 560); ctx.lineTo(740, 560); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 472);
    for (let x = 0; x <= 1280; x += 40) ctx.lineTo(x, 472 + Math.sin(x * 0.02 + t) * 2);
    ctx.stroke();
    // Pine ridge band along the far shore.
    ctx.fillStyle = '#2c4a30';
    for (let x = 20; x < 1280; x += 26) {
      const h = 18 + (Math.sin(x * 0.7) * 0.5 + 0.5) * 16;
      ctx.beginPath(); ctx.moveTo(x, 472); ctx.lineTo(x + 8, 472 - h); ctx.lineTo(x + 16, 472); ctx.closePath(); ctx.fill();
    }
    // Town with pitched roofs + lit windows on the far shore.
    for (let i = 0; i < 12; i++) {
      const bx = 60 + i * 100, bw = 46, bh = 22 + (i % 3) * 8;
      ctx.fillStyle = i % 2 ? '#a8947a' : '#8a7a66';
      ctx.fillRect(bx, 470 - bh, bw, bh);
      ctx.fillStyle = '#7a3e30';
      ctx.beginPath(); ctx.moveTo(bx - 3, 470 - bh); ctx.lineTo(bx + bw / 2, 470 - bh - 16); ctx.lineTo(bx + bw + 3, 470 - bh); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,214,130,0.95)';
      ctx.fillRect(bx + 8, 470 - bh + 8, 6, 7);
      ctx.fillRect(bx + 28, 470 - bh + 8, 6, 7);
    }
    // Airfield grass below the lake, with mowing stripes.
    const ag = ctx.createLinearGradient(0, 560, 0, 720);
    ag.addColorStop(0, '#5d7a44'); ag.addColorStop(1, '#42592f');
    ctx.fillStyle = ag;
    ctx.fillRect(0, 560, 1280, 160);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let x = 0; x < 1280; x += 160) ctx.fillRect(x, 560, 80, 160);
    // Runway strip across the airfield + the parked jet, big.
    ctx.fillStyle = '#3a3a3e';
    ctx.beginPath(); ctx.moveTo(60, 652); ctx.lineTo(1220, 642); ctx.lineTo(1220, 676); ctx.lineTo(60, 686); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(240,240,235,0.9)'; ctx.lineWidth = 2;
    ctx.setLineDash([18, 16]);
    ctx.beginPath(); ctx.moveTo(90, 668); ctx.lineTo(1190, 660); ctx.stroke();
    ctx.setLineDash([]);
    for (let x = 120; x < 1200; x += 90) {
      ctx.fillStyle = 'rgba(255,255,240,0.9)';
      ctx.beginPath(); ctx.arc(x, 648, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, 682, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    // Parked jet, three-quarter view, large, on the runway at the right —
    // clear of the mode cards and the controls strip.
    this.drawParkedJet(ctx, 1120, 622, 2.0, t);
    // Ground crew: marshaller with lit batons + fuel truck.
    ctx.fillStyle = '#2c4a63';
    ctx.fillRect(960, 622, 10, 26);
    ctx.fillStyle = '#ff5a3c';
    ctx.beginPath(); ctx.arc(965, 618, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(960, 626); ctx.lineTo(948, 612 + Math.sin(t * 4) * 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(970, 626); ctx.lineTo(982, 612 - Math.sin(t * 4) * 4); ctx.stroke();
    ctx.fillStyle = '#d8d3c8'; ctx.fillRect(860, 632, 52, 18);
    ctx.fillStyle = '#c8452c'; ctx.fillRect(908, 634, 14, 16);
    ctx.fillStyle = '#22262c';
    ctx.beginPath(); ctx.arc(872, 652, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(900, 652, 5, 0, Math.PI * 2); ctx.fill();
    // Windsock at the far left of the airfield.
    ctx.strokeStyle = '#8a8f98'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(150, 668); ctx.lineTo(150, 624); ctx.stroke();
    ctx.fillStyle = '#e8722a';
    ctx.beginPath(); ctx.moveTo(150, 624); ctx.lineTo(182, 628); ctx.lineTo(182, 636); ctx.lineTo(150, 634); ctx.closePath(); ctx.fill();
    // Title block (top-left, clear of the sun).
    ctx.fillStyle = 'rgba(12,16,26,0.55)';
    ctx.beginPath(); ctx.roundRect(36, 28, 560, 150, 10); ctx.fill();
    ctx.font = 'bold 54px Georgia, serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffe9b8';
    ctx.fillText('AURORA RIDGE', 56, 92);
    ctx.font = 'bold 20px Arial, sans-serif'; ctx.fillStyle = '#ffd98a';
    ctx.fillText('Dawn Valley Ring Run — Ten Rings Over the Mirror Lake', 56, 124);
    ctx.font = '15px Arial, sans-serif'; ctx.fillStyle = '#f5e8d0';
    ctx.fillText('Pilot Rani “Dawn” Kusuma threads ten glowing rings through a', 56, 152);
    ctx.fillText('waking alpine valley — then brings her home to runway 09.', 56, 172);
    // Three mode cards.
    MODES.forEach((m, i) => {
      const cx = 190 + i * 320, cy = 470;
      const best = this.best[m.name];
      ctx.fillStyle = i === this.mode ? 'rgba(30,38,58,0.94)' : 'rgba(14,19,32,0.88)';
      ctx.beginPath(); ctx.roundRect(cx - 140, cy - 70, 280, 140, 10); ctx.fill();
      ctx.strokeStyle = i === this.mode ? '#ffd98a' : 'rgba(255,210,140,0.35)';
      ctx.lineWidth = i === this.mode ? 2.5 : 1;
      ctx.beginPath(); ctx.roundRect(cx - 140, cy - 70, 280, 140, 10); ctx.stroke();
      ctx.font = 'bold 22px Arial, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe9b8';
      ctx.fillText(m.name, cx, cy - 40);
      ctx.font = '13px Arial, sans-serif'; ctx.fillStyle = '#d8e4f0';
      const words = m.desc.split(' ');
      let line = '', ly = cy - 14;
      for (const w of words) {
        if ((line + ' ' + w).length > 30) { ctx.fillText(line.trim(), cx, ly); line = w; ly += 17; }
        else line += ' ' + w;
      }
      ctx.fillText(line.trim(), cx, ly);
      ctx.font = 'bold 13px Arial, sans-serif';
      ctx.fillStyle = '#ffd98a';
      ctx.fillText(best ? 'BEST  ' + best.grade + '  ·  ' + best.score + ' pts' : 'NOT FLOWN YET', cx, cy + 40);
      ctx.fillStyle = '#9fc4e8';
      ctx.fillText('Press ' + m.key, cx, cy + 60);
    });
    // Controls strip + footer (shortened so the parked jet stays clear).
    ctx.fillStyle = 'rgba(12,16,26,0.72)';
    ctx.beginPath(); ctx.roundRect(190, 560, 710, 34, 8); ctx.fill();
    ctx.font = '13px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#e8eef5';
    ctx.fillText('Steer  ← → ↑ ↓ / WASD      Afterburner  SHIFT      Camera  V      Pause  P      Mute  M      Help  H', 545, 582);
    ctx.font = '12px Arial, sans-serif'; ctx.fillStyle = 'rgba(240,235,220,0.85)';
    ctx.fillText('A calm dawn ring-run — no combat, just sky, water and ten rings.  Click a card or press 1 / 2 / 3.', 545, 614);
  }
  drawParkedJet(ctx, x, y, s, t) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    // Wings.
    ctx.fillStyle = '#c8ccd4';
    ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(-64, 12); ctx.lineTo(-56, 18); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, -4); ctx.lineTo(64, 12); ctx.lineTo(56, 18); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8722a';
    ctx.fillRect(-66, 6, 5, 12); ctx.fillRect(61, 6, 5, 12);
    // Fuselage.
    const fg = ctx.createLinearGradient(0, -14, 0, 12);
    fg.addColorStop(0, '#e8ebf0'); fg.addColorStop(0.55, '#b9bec8'); fg.addColorStop(1, '#7e8592');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.moveTo(0, -22);
    ctx.quadraticCurveTo(8, -14, 7, 0); ctx.lineTo(6, 14); ctx.lineTo(-6, 14); ctx.lineTo(-7, 0);
    ctx.quadraticCurveTo(-8, -14, 0, -22); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,66,78,0.55)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(6, -6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-6, 5); ctx.lineTo(6, 5); ctx.stroke();
    // Canopy.
    const cg = ctx.createLinearGradient(-4, -20, 4, -8);
    cg.addColorStop(0, '#ffe9b8'); cg.addColorStop(0.5, '#7fb4d8'); cg.addColorStop(1, '#274b66');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.moveTo(0, -21);
    ctx.quadraticCurveTo(5, -16, 4.5, -9); ctx.lineTo(-4.5, -9);
    ctx.quadraticCurveTo(-5, -16, 0, -21); ctx.closePath(); ctx.fill();
    // Tail fin + engine glow.
    ctx.fillStyle = '#e8722a';
    ctx.beginPath(); ctx.moveTo(-2, -14); ctx.lineTo(0, -28); ctx.lineTo(3, -14); ctx.closePath(); ctx.fill();
    const eg = ctx.createRadialGradient(0, 15, 1, 0, 15, 12);
    eg.addColorStop(0, 'rgba(255,170,80,0.8)'); eg.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = eg;
    ctx.beginPath(); ctx.ellipse(0, 15, 7, 10, 0, 0, Math.PI * 2); ctx.fill();
    // Landing lights on.
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(-4, 10, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4, 10, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  drawBriefing(ctx) {
    const m = MODES[this.mode];
    ctx.fillStyle = '#141a28'; ctx.fillRect(0, 0, 1280, 720);
    ctx.font = 'bold 34px Georgia, serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#ffe9b8';
    ctx.fillText('Briefing — ' + m.name, 80, 80);
    ctx.font = '16px Arial, sans-serif'; ctx.fillStyle = '#e8eef5';
    ctx.fillText(m.desc, 80, 112);
    ctx.fillText('Pilot: Rani “Dawn” Kusuma  ·  Wind 350° at 6 kt  ·  Fuel 100%  ·  Runway 09, 1400 m', 80, 140);
    // Route map: valley outline, lake, runway, ring course.
    ctx.fillStyle = 'rgba(20,28,44,0.9)';
    ctx.beginPath(); ctx.roundRect(80, 170, 760, 400, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,140,0.4)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(80, 170, 760, 400, 10); ctx.stroke();
    const mx = (x) => 100 + ((x + 900) / 1800) * 720;
    const mz = (z) => 190 + (1 - (z + 500) / 2800) * 360;
    ctx.fillStyle = 'rgba(70,110,80,0.5)';
    ctx.fillRect(100, 190, 720, 360);
    ctx.fillStyle = 'rgba(90,130,170,0.85)';
    ctx.fillRect(mx(-760), mz(1850), mx(-130) - mx(-760), mz(120) - mz(1850));
    ctx.strokeStyle = 'rgba(230,230,220,0.9)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(mx(0), mz(0)); ctx.lineTo(mx(0), mz(1400)); ctx.stroke();
    ctx.fillStyle = '#ffe9b8'; ctx.font = 'bold 13px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('RUNWAY 09', mx(0), mz(700) - 8);
    const rings = this.ringList();
    ctx.strokeStyle = '#ffc65a'; ctx.lineWidth = 2;
    ctx.beginPath();
    rings.forEach((r, i) => { if (i === 0) ctx.moveTo(mx(r.x), mz(r.z)); else ctx.lineTo(mx(r.x), mz(r.z)); });
    ctx.stroke();
    rings.forEach((r, i) => {
      ctx.fillStyle = '#ffc65a';
      ctx.beginPath(); ctx.arc(mx(r.x), mz(r.z), 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#10141c'; ctx.font = 'bold 10px Arial, sans-serif';
      ctx.fillText(String(i + 1), mx(r.x), mz(r.z) + 3.5);
    });
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(mx(0), mz(-420) - 10); ctx.lineTo(mx(0) + 7, mz(-420) + 6); ctx.lineTo(mx(0) - 7, mz(-420) + 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#cfe4f5'; ctx.font = '13px Arial, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('START', mx(0) + 14, mz(-420) + 4);
    // Notes column.
    ctx.fillStyle = 'rgba(20,28,44,0.9)';
    ctx.beginPath(); ctx.roundRect(880, 170, 320, 400, 10); ctx.fill();
    ctx.fillStyle = '#ffe9b8'; ctx.font = 'bold 18px Arial, sans-serif';
    ctx.fillText('Flight notes', 904, 206);
    ctx.fillStyle = '#d8e4f0'; ctx.font = '14px Arial, sans-serif';
    const notes = [
      'Fly through each glowing ring',
      'to bank points and time.',
      'Missing a ring costs time.',
      'Gentle banks build your',
      'style multiplier (up to ×2.5).',
      '',
      'Afterburner burns fuel fast.',
      'Land on the centreline of',
      'runway 09 to finish.',
      '',
      'Tower and Pak Idrus will',
      'talk you down the valley.',
    ];
    notes.forEach((n, i) => ctx.fillText(n, 904, 234 + i * 24));
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath(); ctx.roundRect(540, 600, 200, 48, 8); ctx.fill();
    ctx.fillStyle = '#10141c'; ctx.font = 'bold 18px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('FLY  (Enter)', 640, 630);
    ctx.fillStyle = '#9fc4e8'; ctx.font = '13px Arial, sans-serif';
    ctx.fillText('Esc — back to title', 640, 668);
  }
  drawPause(ctx) {
    ctx.fillStyle = 'rgba(8,12,20,0.6)';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = 'rgba(14,19,32,0.94)';
    ctx.beginPath(); ctx.roundRect(440, 250, 400, 200, 12); ctx.fill();
    ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(440, 250, 400, 200, 12); ctx.stroke();
    ctx.font = 'bold 34px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9b8';
    ctx.fillText('PAUSED', 640, 310);
    ctx.font = '15px Arial, sans-serif'; ctx.fillStyle = '#d8e4f0';
    ctx.fillText('P / Enter — resume      R — restart run', 640, 352);
    ctx.fillText('Q — quit to title      H — help', 640, 380);
    ctx.fillText('Ring ' + Math.min(this.jet.passed, 10) + ' / 10   ·   ' + fmtTime(this.elapsed), 640, 414);
  }
  drawResults(ctx) {
    ctx.fillStyle = '#141a28'; ctx.fillRect(0, 0, 1280, 720);
    ctx.font = 'bold 40px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9b8';
    ctx.fillText('Run complete — ' + MODES[this.mode].name, 640, 90);
    ctx.font = 'bold 110px Georgia, serif';
    ctx.fillStyle = this.grade === 'S' ? '#ffd27a' : this.grade === 'A' ? '#7ad07a' : '#cfe4f5';
    ctx.fillText(this.grade, 640, 220);
    ctx.font = '17px Arial, sans-serif'; ctx.fillStyle = '#e8eef5';
    ctx.fillText(this.resultNote, 640, 262);
    ctx.fillStyle = 'rgba(20,28,44,0.9)';
    ctx.beginPath(); ctx.roundRect(390, 300, 500, 220, 10); ctx.fill();
    const rows = [
      ['Score', String(this.score) + ' pts'],
      ['Rings', this.jet.passed + ' / ' + this.ringList().length + '  (' + this.jet.missed + ' missed)'],
      ['Time', fmtTime(this.elapsed)],
      ['Style multiplier', '×' + this.jet.smooth.toFixed(1)],
      ['Best for this mode', this.best[MODES[this.mode].name] ? this.best[MODES[this.mode].name].grade + ' · ' + this.best[MODES[this.mode].name].score + ' pts' : '—'],
    ];
    rows.forEach((r, i) => {
      ctx.font = '15px Arial, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#9fc4e8';
      ctx.fillText(r[0], 420, 336 + i * 36);
      ctx.textAlign = 'right'; ctx.fillStyle = '#fff2d8';
      ctx.fillText(r[1], 860, 336 + i * 36);
    });
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath(); ctx.roundRect(490, 600, 150, 48, 8); ctx.fill();
    ctx.beginPath(); ctx.roundRect(650, 600, 150, 48, 8); ctx.fill();
    ctx.fillStyle = '#10141c'; ctx.font = 'bold 16px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('FLY AGAIN (R)', 565, 630);
    ctx.fillText('TITLE (T)', 725, 630);
    ctx.fillStyle = '#9fc4e8'; ctx.font = '13px Arial, sans-serif';
    ctx.fillText('Ring log: ' + (this.ringLog.join('  ·  ') || 'no rings this run'), 640, 680);
  }
  drawHelp(ctx) {
    ctx.fillStyle = '#141a28'; ctx.fillRect(0, 0, 1280, 720);
    ctx.font = 'bold 34px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9b8';
    ctx.fillText('How to fly', 640, 90);
    const rows = [
      ['← → / A D', 'Bank left and right'],
      ['↑ ↓ / W S', 'Pitch down and up'],
      ['SHIFT', 'Afterburner (burns fuel)'],
      ['V', 'Toggle cockpit / chase camera'],
      ['G', 'Landing gear up / down'],
      ['F', 'Flaps'],
      ['P / Esc', 'Pause'],
      ['M', 'Mute / unmute'],
      ['R', 'Restart the run'],
      ['1 / 2 / 3', 'Pick a run mode on the title screen'],
      ['Enter', 'Confirm'],
    ];
    ctx.font = '16px Arial, sans-serif';
    rows.forEach((r, i) => {
      ctx.textAlign = 'left'; ctx.fillStyle = '#ffd98a';
      ctx.fillText(r[0], 460, 140 + i * 40);
      ctx.fillStyle = '#e8eef5';
      ctx.fillText(r[1], 640, 140 + i * 40);
    });
    ctx.fillStyle = '#9fc4e8'; ctx.font = '14px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Esc / H — back', 640, 600);
  }
}
