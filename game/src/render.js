// Aurora Ridge — the renderer. A pure 2D-canvas renderer with a real 3D
// perspective projection pipeline (see util.js): sky gradient, sun with
// god-ray shafts, soft-edged cloud puffs (radial gradients only — never a
// rectangular haze quad), layered mountain ridges, a heightfield valley
// floor with procedural texture, a shimmering mirror lake, the lit runway
// with full markings, the town, the pine forest, the glowing rings and the
// jet. HUD, cockpit panel, radio lines and screens are drawn on the same
// canvas with padded boxes and generous text margins.
import { clamp, lerp, smooth, TAU, hash2, noise2, fbm, shade, rgba,
  makeCamera, project, fmtTime, fmtDist } from './util.js';
import { terrainHeight, inLake, RUNWAY, LAKE, RINGS, TOWN, TREES, AIRSTRIP } from './world.js';
import { drawJet } from './jet.js';

const W = 1280, H = 720;
const FOCAL = 660;

// Dawn palette.
const SKY_TOP = [38, 52, 96];
const SKY_MID = [122, 96, 128];
const SKY_LOW = [255, 176, 110];
const SUN = { x: 0.68, y: 0.30 }; // screen-space sun position (fraction)

function skyGradient(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, shade(SKY_TOP, 1));
  g.addColorStop(0.42, shade(SKY_MID, 1));
  g.addColorStop(0.62, shade(SKY_LOW, 1));
  g.addColorStop(0.72, '#ffd9a0');
  g.addColorStop(1, '#8a6a58');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Sun glow (soft radial, never a hard shape) + god-ray shafts.
  const sx = SUN.x * W, sy = SUN.y * H;
  const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 260);
  glow.addColorStop(0, 'rgba(255,236,190,0.95)');
  glow.addColorStop(0.25, 'rgba(255,200,120,0.55)');
  glow.addColorStop(1, 'rgba(255,180,100,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fff3d0';
  ctx.beginPath(); ctx.arc(sx, sy, 26, 0, TAU); ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.10;
  ctx.fillStyle = '#ffe6b0';
  for (let i = -2; i <= 2; i++) {
    ctx.save();
    ctx.translate(sx, sy); ctx.rotate(-0.5 + i * 0.16);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(60, 520); ctx.lineTo(150, 520); ctx.closePath();
    ctx.fill(); ctx.restore();
  }
  ctx.restore();
  // Soft-edged cloud puffs at several depths: each puff is three
  // overlapping radial-gradient circles (never an ellipse with a hard edge).
  const clouds = [
    { x: 0.16, y: 0.13, r: 120, a: 0.30 }, { x: 0.38, y: 0.09, r: 90, a: 0.24 },
    { x: 0.86, y: 0.16, r: 130, a: 0.28 }, { x: 0.55, y: 0.20, r: 70, a: 0.22 },
    { x: 0.08, y: 0.26, r: 80, a: 0.20 }, { x: 0.93, y: 0.28, r: 70, a: 0.18 },
  ];
  for (const c of clouds) {
    const cx = c.x * W + Math.sin(t * 0.05 + c.x * 20) * 8;
    const cy = c.y * H;
    for (const off of [-0.45, 0, 0.45]) {
      const px = cx + off * c.r, pr = c.r * 0.52;
      const cg = ctx.createRadialGradient(px, cy, 1, px, cy, pr);
      cg.addColorStop(0, 'rgba(255,225,205,' + c.a + ')');
      cg.addColorStop(1, 'rgba(255,210,190,0)');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(px, cy, pr, 0, TAU); ctx.fill();
    }
  }
  // Early birds, tiny silhouettes.
  ctx.strokeStyle = 'rgba(40,36,52,0.75)'; ctx.lineWidth = 1.6;
  const birds = [[0.24, 0.10, 0], [0.30, 0.08, 14], [0.76, 0.12, 30]];
  for (const b of birds) {
    const bx = b[0] * W + Math.sin(t * 0.3 + b[2]) * 12, by = b[1] * H;
    ctx.beginPath();
    ctx.moveTo(bx - 7, by); ctx.quadraticCurveTo(bx - 2, by - 5, bx, by);
    ctx.quadraticCurveTo(bx + 2, by - 5, bx + 7, by);
    ctx.stroke();
  }
}

// Far ridge silhouettes, three depth layers fading into gradient haze.
function drawRidges(ctx, cam, t) {
  const layers = [
    { dist: 2600, base: 300, amp: 150, col: [96, 92, 128], a: 0.55 },
    { dist: 2100, base: 340, amp: 120, col: [74, 76, 108], a: 0.75 },
    { dist: 1650, base: 385, amp: 95, col: [52, 58, 84], a: 0.95 },
  ];
  for (const L of layers) {
    ctx.fillStyle = rgba(L.col, L.a);
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let sx = 0; sx <= W; sx += 16) {
      const n = noise2(sx * 0.003 + L.dist * 0.01, L.dist * 0.013);
      const snow = noise2(sx * 0.01, L.dist * 0.05) > 0.72;
      const y = L.base - n * L.amp - (snow ? 14 : 0);
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    // Snow glints on the highest crests.
    ctx.fillStyle = rgba([255, 240, 220], L.a * 0.5);
    for (let sx = 0; sx <= W; sx += 16) {
      const n = noise2(sx * 0.003 + L.dist * 0.01, L.dist * 0.013);
      if (n > 0.86) {
        const y = L.base - n * L.amp;
        ctx.fillRect(sx, y, 16, 3);
      }
    }
  }
}

// Terrain colour by height / type with procedural texture variation.
function groundColor(x, z, h) {
  const n = fbm(x * 0.02, z * 0.02);
  const streak = noise2(x * 0.05, z * 0.008);
  if (inLake(x, z)) return null; // water handled separately
  if (h > 150) return shade([112, 108, 104], 0.8 + streak * 0.4 + n * 0.2);
  if (h > 70) return shade([64, 78, 58], 0.75 + n * 0.5);
  if (h > 26) return shade([52, 84, 48], 0.8 + n * 0.45);
  // Valley floor grass with mowing stripes near the strip.
  const stripe = (Math.abs(x) < 120 && Math.floor(z / 90) % 2 === 0) ? 1.12 : 1.0;
  return shade([74, 108, 58], (0.82 + n * 0.36) * stripe);
}

function drawTerrain(ctx, cam, t) {
  const zStart = Math.max(-500, cam.pz - 260);
  const zEnd = cam.pz + 2700;
  const stepZ = 90, stepX = 90;
  // Painter's order: far rows first.
  for (let z = zEnd; z > zStart; z -= stepZ) {
    for (let x = -1250; x < 1250; x += stepX) {
      const x1 = x, x2 = x + stepX, z1 = z, z2 = z - stepZ;
      const h11 = terrainHeight(x1, z1), h21 = terrainHeight(x2, z1);
      const h12 = terrainHeight(x1, z2), h22 = terrainHeight(x2, z2);
      const p11 = project(cam, x1, h11, z1, W, H, FOCAL);
      const p21 = project(cam, x2, h21, z1, W, H, FOCAL);
      const p12 = project(cam, x1, h12, z2, W, H, FOCAL);
      const p22 = project(cam, x2, h22, z2, W, H, FOCAL);
      if (!p11 || !p21 || !p12 || !p22) continue;
      const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
      const ch = (h11 + h21 + h12 + h22) / 4;
      if (inLake(cx, cz)) {
        // Mirror lake: one flat sky-reflection tone per quad (a per-quad
        // gradient reads as a checkerboard), varied by noise, with a sun
        // glitter fleck where the light catches it.
        const glit = 0.5 + 0.5 * Math.sin(t * 1.4 + cz * 0.02 + cx * 0.01);
        const tone = 0.85 + fbm(cx * 0.02, cz * 0.02) * 0.3;
        ctx.fillStyle = shade([70, 104, 148], tone);
        ctx.beginPath();
        ctx.moveTo(p11.x, p11.y); ctx.lineTo(p21.x, p21.y);
        ctx.lineTo(p22.x, p22.y); ctx.lineTo(p12.x, p12.y);
        ctx.closePath(); ctx.fill();
        if (glit > 0.86 && Math.abs(cx + 430) < 320) {
          ctx.fillStyle = 'rgba(255,230,170,' + (glit - 0.86) * 4 + ')';
          ctx.beginPath();
          ctx.moveTo(p11.x, p11.y); ctx.lineTo(p21.x, p21.y);
          ctx.lineTo(p22.x, p22.y); ctx.lineTo(p12.x, p12.y);
          ctx.closePath(); ctx.fill();
        }
        continue;
      }
      const col = groundColor(cx, cz, ch);
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(p11.x, p11.y); ctx.lineTo(p21.x, p21.y);
      ctx.lineTo(p22.x, p22.y); ctx.lineTo(p12.x, p12.y);
      ctx.closePath(); ctx.fill();
    }
  }
}

// Project a point on the runway surface (y = terrain ~0) for markings.
function rwyPoint(cam, x, z) {
  return project(cam, x, 0.4, z, W, H, FOCAL);
}

function drawRunway(ctx, cam, t) {
  const R = RUNWAY;
  // Asphalt strip in 50 m segments (perspective-correct, textured).
  for (let z = R.z0; z < R.z1; z += 50) {
    const z2 = Math.min(R.z1, z + 50);
    const a = rwyPoint(cam, -R.half, z), b = rwyPoint(cam, R.half, z);
    const c = rwyPoint(cam, R.half, z2), d = rwyPoint(cam, -R.half, z2);
    if (!a || !b || !c || !d) continue;
    const n = fbm(z * 0.05, 3);
    // Rubber darkening in the touchdown zone (first 300 m).
    const rubber = z < 320 ? 0.82 : 1.0;
    ctx.fillStyle = shade([58, 58, 62], (0.9 + n * 0.25) * rubber);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
    ctx.closePath(); ctx.fill();
    // Centreline dash (one per 50 m segment, middle 30 m).
    const m1 = rwyPoint(cam, 0, z + 10), m2 = rwyPoint(cam, 0, z + 40);
    if (m1 && m2) {
      const w = Math.max(1.2, 1.6 * (m1.s + m2.s) / 2);
      ctx.strokeStyle = 'rgba(240,240,235,0.95)';
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(m1.x, m1.y); ctx.lineTo(m2.x, m2.y); ctx.stroke();
    }
  }
  // Side stripes.
  for (const side of [-1, 1]) {
    const a = rwyPoint(cam, side * (R.half - 1.5), R.z0);
    const b = rwyPoint(cam, side * (R.half - 1.5), R.z1);
    if (a && b) {
      ctx.strokeStyle = 'rgba(240,240,235,0.9)';
      ctx.lineWidth = Math.max(1, 2.2 * a.s);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // Piano-key threshold bars at BOTH ends.
  for (const zend of [R.z0, R.z1]) {
    const dir = zend === R.z0 ? 1 : -1;
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const bx = i * 5.4;
      const p1 = rwyPoint(cam, bx - 2.0, zend + dir * 6);
      const p2 = rwyPoint(cam, bx + 2.0, zend + dir * 6);
      const p3 = rwyPoint(cam, bx + 2.0, zend + dir * 26);
      const p4 = rwyPoint(cam, bx - 2.0, zend + dir * 26);
      if (!p1 || !p2 || !p3 || !p4) continue;
      ctx.fillStyle = 'rgba(245,245,240,0.95)';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
      ctx.closePath(); ctx.fill();
    }
  }
  // Runway designation "09" at the near threshold — big, painted on the
  // asphalt, sized by projection so it reads at full size when close but
  // never wider than the strip itself.
  const n09 = rwyPoint(cam, 0, 78);
  if (n09) {
    const fs = clamp(16 * n09.s, 8, 64);
    ctx.save();
    ctx.font = 'bold ' + Math.round(fs) + 'px Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(245,245,240,0.96)';
    ctx.fillText('09', n09.x, n09.y);
    ctx.restore();
  }
  // Touchdown-zone paired bars (two pairs) + aiming-point markers.
  for (const zd of [180, 260]) {
    for (const side of [-1, 1]) {
      const p1 = rwyPoint(cam, side * 14, zd), p2 = rwyPoint(cam, side * 7, zd);
      const p3 = rwyPoint(cam, side * 7, zd + 22), p4 = rwyPoint(cam, side * 14, zd + 22);
      if (!p1 || !p2 || !p3 || !p4) continue;
      ctx.fillStyle = 'rgba(245,245,240,0.92)';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
      ctx.closePath(); ctx.fill();
    }
  }
  // Blast pad beyond the far end, then grass.
  const bp1 = rwyPoint(cam, -R.half, R.z1), bp2 = rwyPoint(cam, R.half, R.z1);
  const bp3 = rwyPoint(cam, R.half, R.z1 + 70), bp4 = rwyPoint(cam, -R.half, R.z1 + 70);
  if (bp1 && bp2 && bp3 && bp4) {
    ctx.fillStyle = '#4c4c50';
    ctx.beginPath();
    ctx.moveTo(bp1.x, bp1.y); ctx.lineTo(bp2.x, bp2.y);
    ctx.lineTo(bp3.x, bp3.y); ctx.lineTo(bp4.x, bp4.y);
    ctx.closePath(); ctx.fill();
  }
  // Edge lights (white, both sides, full length), threshold green near,
  // red end lights far, approach-light sequenced whites before the near
  // end, PAPI boxes beside the threshold, blue taxiway lights.
  const glow = (p, col, r) => {
    if (!p) return;
    const g = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, r);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1, r * 0.28), 0, TAU); ctx.fill();
  };
  for (let z = R.z0; z <= R.z1; z += 100) {
    glow(rwyPoint(cam, -R.half - 2, z), 'rgba(255,255,240,0.9)', 7);
    glow(rwyPoint(cam, R.half + 2, z), 'rgba(255,255,240,0.9)', 7);
  }
  for (let x = -R.half; x <= R.half; x += 7) {
    glow(rwyPoint(cam, x, R.z0 + 2), 'rgba(80,255,140,0.95)', 6);
    glow(rwyPoint(cam, x, R.z1 - 2), 'rgba(255,70,70,0.95)', 6);
  }
  // Sequenced approach lights leading into the threshold, plus a crossbar
  // row at the far end of the light line.
  for (let z = -160; z < 0; z += 32) {
    const seq = (Math.floor(t * 3) % 5) === Math.floor((-z) / 32);
    glow(rwyPoint(cam, 0, z), seq ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0.55)', seq ? 10 : 6);
    glow(rwyPoint(cam, -8, z), 'rgba(255,255,255,0.5)', 5);
    glow(rwyPoint(cam, 8, z), 'rgba(255,255,255,0.5)', 5);
  }
  for (const cx of [-16, -8, 0, 8, 16]) {
    glow(rwyPoint(cam, cx, -160), 'rgba(255,255,255,0.6)', 5);
  }
  // PAPI: four boxes beside the threshold.
  for (let i = 0; i < 4; i++) {
    const p = rwyPoint(cam, R.half + 8 + i * 5, 90);
    if (!p) continue;
    ctx.fillStyle = i < 2 ? '#ff5a4a' : '#ffffff';
    ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
  }
  // Parallel taxiway + blue edge lights + hold-short bars.
  const tx1 = rwyPoint(cam, 58, -40), tx2 = rwyPoint(cam, 58, R.z1 - 60);
  const tx3 = rwyPoint(cam, 78, R.z1 - 60), tx4 = rwyPoint(cam, 78, -40);
  if (tx1 && tx2 && tx3 && tx4) {
    ctx.fillStyle = '#3f3f46';
    ctx.beginPath();
    ctx.moveTo(tx1.x, tx1.y); ctx.lineTo(tx2.x, tx2.y);
    ctx.lineTo(tx3.x, tx3.y); ctx.lineTo(tx4.x, tx4.y);
    ctx.closePath(); ctx.fill();
  }
  for (let z = -20; z < R.z1; z += 90) {
    glow(rwyPoint(cam, 58, z), 'rgba(70,140,255,0.9)', 5);
    glow(rwyPoint(cam, 78, z), 'rgba(70,140,255,0.9)', 5);
  }
  // Hold-short bars where the taxiway meets the strip.
  for (const side of [0, 1]) {
    const hp = rwyPoint(cam, 58 + side * 6, 120);
    if (hp) { ctx.fillStyle = '#f5d020'; ctx.fillRect(hp.x - 4, hp.y - 2, 8, 4); }
  }
  // Windsock beside the threshold (a real windsock is ~8 m tall with a
  // ~5 m sock — drawn to scale, never a billboard).
  const wsBase = terrainHeight(AIRSTRIP.windsock.x, AIRSTRIP.windsock.z);
  const ws = project(cam, AIRSTRIP.windsock.x, wsBase, AIRSTRIP.windsock.z, W, H, FOCAL);
  if (ws) {
    const s = ws.s;
    ctx.strokeStyle = '#8a8f98'; ctx.lineWidth = Math.max(1, 1.2 * s);
    ctx.beginPath(); ctx.moveTo(ws.x, ws.y); ctx.lineTo(ws.x, ws.y - 8 * s); ctx.stroke();
    ctx.fillStyle = '#e8722a';
    ctx.beginPath();
    ctx.moveTo(ws.x, ws.y - 8 * s);
    ctx.lineTo(ws.x + 5 * s, ws.y - 7.2 * s + Math.sin(t * 2) * 0.8 * s);
    ctx.lineTo(ws.x + 5 * s, ws.y - 5.6 * s);
    ctx.lineTo(ws.x, ws.y - 6.2 * s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ws.x + 1.8 * s, ws.y - 7.7 * s, 0.9 * s, 1.4 * s);
  }
}

function drawTown(ctx, cam, t) {
  // Far-to-near so nearer roofs overlap farther ones.
  const sorted = TOWN.slice().sort((a, b) => b.z - a.z);
  for (const b of sorted) {
    const ground = terrainHeight(b.x, b.z);
    const p = project(cam, b.x, ground, b.z, W, H, FOCAL);
    if (!p) continue;
    const s = p.s;
    const bw = b.w * s, bh = b.h * s, bd = b.d * s;
    if (bw < 1.5) continue;
    // Walls.
    ctx.fillStyle = shade([168, 148, 122], 0.85 + b.warm * 0.2);
    ctx.fillRect(p.x - bw / 2, p.y - bh, bw, bh);
    // Pitched roof with texture variation.
    if (b.roof === 'pitched') {
      ctx.fillStyle = shade([122, 62, 48], 0.9 + hash2(b.x | 0, b.z | 0) * 0.2);
      ctx.beginPath();
      ctx.moveTo(p.x - bw / 2 - 2, p.y - bh);
      ctx.lineTo(p.x, p.y - bh - bd * 0.55);
      ctx.lineTo(p.x + bw / 2 + 2, p.y - bh);
      ctx.closePath(); ctx.fill();
    } else if (b.roof === 'hangar') {
      ctx.fillStyle = '#7d838d';
      ctx.beginPath();
      ctx.moveTo(p.x - bw / 2, p.y - bh);
      ctx.quadraticCurveTo(p.x, p.y - bh - bd * 0.7, p.x + bw / 2, p.y - bh);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#3c4148';
      ctx.fillRect(p.x - bw * 0.3, p.y - bh * 0.55, bw * 0.6, bh * 0.55);
    }
    // Lit windows with varied warmth + frames.
    const cols = Math.max(1, Math.floor(bw / 12));
    for (let i = 0; i < cols; i++) {
      const wx = p.x - bw / 2 + 4 + i * ((bw - 8) / cols);
      const wy = p.y - bh + 5;
      const warm = 0.5 + hash2((b.x + i * 7) | 0, (b.z + i) | 0) * 0.5;
      ctx.fillStyle = warm > 0.7 ? 'rgba(255,214,130,0.95)' : 'rgba(255,190,110,0.75)';
      ctx.fillRect(wx, wy, 5, 6);
      ctx.strokeStyle = 'rgba(60,50,40,0.6)'; ctx.lineWidth = 0.6;
      ctx.strokeRect(wx, wy, 5, 6);
    }
  }
  // Control tower beside the strip.
  const tw = AIRSTRIP.tower;
  const p = project(cam, tw.x, terrainHeight(tw.x, tw.z), tw.z, W, H, FOCAL);
  if (p) {
    const s = p.s, th = tw.h * s, twd = 10 * s;
    ctx.fillStyle = '#9aa0a8';
    ctx.fillRect(p.x - twd / 2, p.y - th, twd, th);
    ctx.fillStyle = '#2c4a63';
    ctx.fillRect(p.x - twd, p.y - th - 8 * s, twd * 2, 8 * s);
    ctx.fillStyle = 'rgba(255,220,140,0.9)';
    ctx.fillRect(p.x - twd + 2, p.y - th - 6 * s, 3, 4);
    ctx.fillRect(p.x + twd - 5, p.y - th - 6 * s, 3, 4);
    // Red beacon blinking.
    if (Math.floor(t * 1.5) % 2 === 0) {
      ctx.fillStyle = '#ff4040';
      ctx.beginPath(); ctx.arc(p.x, p.y - th - 10 * s, 2.5, 0, TAU); ctx.fill();
    }
  }
  // Fuel truck by the parked jet area.
  const ft = AIRSTRIP.fuelTruck;
  const fp = project(cam, ft.x, terrainHeight(ft.x, ft.z), ft.z, W, H, FOCAL);
  if (fp) {
    const s = fp.s;
    ctx.fillStyle = '#d8d3c8';
    ctx.fillRect(fp.x - 8 * s, fp.y - 6 * s, 16 * s, 6 * s);
    ctx.fillStyle = '#c8452c';
    ctx.fillRect(fp.x + 6 * s, fp.y - 5 * s, 5 * s, 5 * s);
    ctx.fillStyle = '#22262c';
    ctx.beginPath(); ctx.arc(fp.x - 4 * s, fp.y, 2.2 * s, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(fp.x + 4 * s, fp.y, 2.2 * s, 0, TAU); ctx.fill();
  }
}

function drawTrees(ctx, cam) {
  const visible = [];
  for (const tr of TREES) {
    const ground = terrainHeight(tr.x, tr.z);
    const p = project(cam, tr.x, ground, tr.z, W, H, FOCAL);
    if (!p || p.x < -40 || p.x > W + 40 || p.y < -40 || p.y > H + 40) continue;
    visible.push({ tr, p, ground });
  }
  visible.sort((a, b) => b.p.d - a.p.d);
  for (const v of visible) {
    const { tr, p } = v;
    const s = p.s;
    const h = tr.h * s;
    if (h < 2) continue;
    const w = h * 0.42;
    const lean = tr.lean * h;
    const tone = 0.8 + tr.tone * 0.4;
    // Trunk.
    ctx.strokeStyle = shade([74, 52, 36], tone);
    ctx.lineWidth = Math.max(1, 1.6 * s);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + lean * 0.3, p.y - h * 0.18); ctx.stroke();
    // Layered pine: three branch tiers with texture notches.
    for (let tier = 0; tier < 3; tier++) {
      const ty = p.y - h * (0.15 + tier * 0.28);
      const tw = w * (1 - tier * 0.26);
      const green = shade(tier === 0 ? [34, 62, 34] : tier === 1 ? [40, 74, 38] : [48, 88, 44], tone);
      ctx.fillStyle = green;
      ctx.beginPath();
      ctx.moveTo(p.x + lean * (tier * 0.2), ty - h * 0.30);
      ctx.lineTo(p.x - tw + lean * 0.2, ty);
      ctx.lineTo(p.x + tw + lean * 0.2, ty);
      ctx.closePath(); ctx.fill();
      // Dawn rim on the sun side.
      ctx.strokeStyle = 'rgba(255,190,110,0.5)';
      ctx.lineWidth = Math.max(0.6, 0.8 * s);
      ctx.beginPath();
      ctx.moveTo(p.x + lean * (tier * 0.2), ty - h * 0.30);
      ctx.lineTo(p.x + tw + lean * 0.2, ty);
      ctx.stroke();
    }
  }
}

function drawRings(ctx, cam, t, ringState, onlyFinal) {
  const rings = RINGS;
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i];
    if (onlyFinal && !r.final) continue; // shot 3: the runway is the star
    const st = ringState ? ringState[i] : 'next';
    const p = project(cam, r.x, r.y, r.z, W, H, FOCAL);
    if (!p) continue;
    const pr = r.r * p.s;
    if (pr < 2 || pr > 900) continue;
    const passed = st === 'passed';
    const isNext = st === 'next';
    const col = passed ? [120, 220, 150] : isNext ? [255, 196, 90] : [120, 200, 255];
    // Glow halo (radial gradient, soft edge).
    const g = ctx.createRadialGradient(p.x, p.y, pr * 0.7, p.x, p.y, pr * 1.35);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.75, rgba(col, isNext ? 0.28 + 0.1 * Math.sin(t * 3) : 0.16));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, pr * 1.35, 0, TAU); ctx.fill();
    // Ring band.
    ctx.strokeStyle = rgba(col, isNext ? 0.95 : 0.75);
    ctx.lineWidth = Math.max(2, pr * 0.10);
    ctx.beginPath(); ctx.arc(p.x, p.y, pr, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, pr * 0.03);
    ctx.beginPath(); ctx.arc(p.x, p.y, pr, 0, TAU); ctx.stroke();
    // Number tag, clear of the ring edge.
    if (isNext || r.final) {
      ctx.font = 'bold ' + Math.max(13, Math.round(pr * 0.34)) + 'px Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,240,200,0.95)';
      ctx.fillText(r.final ? 'FINAL GATE' : 'RING ' + (i + 1), p.x, p.y - pr - 16);
    }
  }
}

// Horizon haze: a smooth vertical gradient fog band near the horizon.
// (Gradient only — no rectangular quads, no straight-edged shapes.)
function drawHaze(ctx) {
  const g = ctx.createLinearGradient(0, 300, 0, 470);
  g.addColorStop(0, 'rgba(255,200,150,0)');
  g.addColorStop(0.55, 'rgba(255,200,150,0.20)');
  g.addColorStop(1, 'rgba(255,200,150,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 300, W, 170);
}

// ---- HUD helpers: padded boxes, text never touches a box edge ----
function panel(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill || 'rgba(12,16,26,0.72)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,0.35)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.stroke();
}
function hudText(ctx, txt, x, y, size, col, align) {
  ctx.font = 'bold ' + size + 'px Arial, sans-serif';
  ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = col || '#fff2d8';
  ctx.fillText(txt, x, y);
}

function drawCompass(ctx, headingDeg) {
  panel(ctx, 340, 12, 600, 40, 'rgba(12,16,26,0.66)');
  ctx.save();
  ctx.beginPath(); ctx.rect(344, 14, 592, 36); ctx.clip();
  // Tick every 5 deg, label every 30 deg by absolute degree so labels
  // always appear whatever the heading is.
  for (let d = -90; d <= 90; d += 5) {
    const deg = Math.round((headingDeg + d + 360) % 360);
    const x = 640 + d * 3.2;
    const major = ((deg % 30) + 30) % 30 < 3 || ((deg % 30) + 30) % 30 > 27;
    ctx.strokeStyle = major ? '#ffd98a' : 'rgba(255,240,210,0.5)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(x, 44); ctx.lineTo(x, major ? 28 : 36); ctx.stroke();
  }
  for (let base = Math.floor((headingDeg - 90) / 30) * 30; base <= headingDeg + 90; base += 30) {
    const d = base - headingDeg;
    const x = 640 + d * 3.2;
    const deg = ((base % 360) + 360) % 360;
    hudText(ctx, String(deg).padStart(3, '0'), x, 22, 11, '#ffe9b8', 'center');
  }
  ctx.restore();
  ctx.fillStyle = '#ffcf7a';
  ctx.beginPath(); ctx.moveTo(640, 12); ctx.lineTo(632, 4); ctx.lineTo(648, 4); ctx.closePath(); ctx.fill();
  // (Heading also shows in the bottom-left HDG row; no second readout here,
  // so nothing can collide with the top-right panel.)
}

function drawHud(ctx, game, t, isCockpit) {
  const jet = game.jet;
  const hdg = ((jet.heading * 180 / Math.PI) % 360 + 360) % 360;
  drawCompass(ctx, hdg);
  if (isCockpit) {
    // In cockpit view the panel already carries ALT/SPD/V/S/HDG/THR/FUEL,
    // so the bottom HUD panels are skipped — they would overlap the side
    // consoles and the throttle quadrant.
    panel(ctx, 996, 12, 268, 96, 'rgba(12,16,26,0.72)');
    hudText(ctx, 'RING ' + Math.min(jet.passed, 10) + ' / 10', 1010, 30, 17, '#ffd98a');
    hudText(ctx, fmtTime(game.elapsed), 1250, 30, 17, '#fff2d8', 'right');
    const next = RINGS[jet.ringIndex];
    hudText(ctx, next ? 'NEXT ' + fmtDist(Math.hypot(next.x - jet.x, next.y - jet.y, next.z - jet.z)) : 'LAND ON 09', 1010, 56, 13, '#cfe4f5');
    hudText(ctx, 'STYLE ×' + jet.smooth.toFixed(1), 1010, 80, 13, '#cfe4f5');
    hudText(ctx, 'WIND 350° 6 kt', 1250, 80, 13, '#cfe4f5', 'right');
    if (game.radioText) {
      const tw = ctx.measureText(game.radioText).width;
      const bw = Math.min(760, tw + 48);
      panel(ctx, (W - bw) / 2, 66, bw, 34, 'rgba(20,26,40,0.78)');
      hudText(ctx, game.radioText, W / 2, 84, 14, '#ffe9b8', 'center');
    }
    return;
  }
  // Bottom-left flight data panel — padded, every row inside the box.
  panel(ctx, 16, 560, 268, 144, 'rgba(12,16,26,0.74)');
  hudText(ctx, 'ALT', 30, 578, 12, '#9fc4e8');
  hudText(ctx, Math.round(jet.y * 3.3) + ' ft', 120, 578, 15, '#fff2d8');
  hudText(ctx, 'SPD', 30, 600, 12, '#9fc4e8');
  hudText(ctx, Math.round(jet.speed * 1.9) + ' kt', 120, 600, 15, '#fff2d8');
  hudText(ctx, 'V/S', 30, 622, 12, '#9fc4e8');
  hudText(ctx, (jet.pitch >= 0 ? '+' : '') + Math.round(Math.sin(jet.pitch) * jet.speed * 196) + ' fpm', 120, 622, 15, '#fff2d8');
  hudText(ctx, 'HDG', 30, 644, 12, '#9fc4e8');
  hudText(ctx, String(Math.round(hdg)).padStart(3, '0') + '°', 120, 644, 15, '#fff2d8');
  hudText(ctx, 'THR', 30, 666, 12, '#9fc4e8');
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(120, 659, 140, 10);
  ctx.fillStyle = jet.afterburner ? '#ff9a3c' : '#ffd27a';
  ctx.fillRect(120, 659, 140 * jet.throttle, 10);
  hudText(ctx, jet.afterburner ? 'AB' : Math.round(jet.throttle * 100) + '%', 266, 666, 12, '#ffe9b8', 'right');
  hudText(ctx, 'FUEL', 30, 688, 12, '#9fc4e8');
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(120, 681, 140, 10);
  ctx.fillStyle = jet.fuel < 20 ? '#ff6a5a' : '#7ad07a';
  ctx.fillRect(120, 681, 140 * jet.fuel / 100, 10);
  hudText(ctx, Math.round(jet.fuel) + '%', 266, 688, 12, '#ffe9b8', 'right');
  // Radar / minimap bottom-right.
  panel(ctx, 996, 560, 268, 144, 'rgba(12,16,26,0.74)');
  hudText(ctx, 'VALLEY RADAR', 1010, 578, 12, '#9fc4e8');
  ctx.save();
  ctx.beginPath(); ctx.rect(1004, 590, 252, 104); ctx.clip();
  const mapX = (x) => 1004 + ((x + 900) / 1800) * 252;
  const mapZ = (z) => 590 + (1 - (z + 500) / 2800) * 104;
  ctx.fillStyle = 'rgba(70,110,80,0.55)';
  ctx.fillRect(1004, 590, 252, 104);
  ctx.fillStyle = 'rgba(90,130,170,0.8)';
  ctx.fillRect(mapX(-760), mapZ(1850), mapX(-130) - mapX(-760), mapZ(120) - mapZ(1850));
  ctx.strokeStyle = 'rgba(230,230,220,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(mapX(0), mapZ(0)); ctx.lineTo(mapX(0), mapZ(1400)); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,196,90,0.9)'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  RINGS.forEach((r, i) => {
    if (i === 0) ctx.moveTo(mapX(r.x), mapZ(r.z));
    else ctx.lineTo(mapX(r.x), mapZ(r.z));
  });
  ctx.stroke();
  for (let i = 0; i < RINGS.length; i++) {
    const r = RINGS[i];
    ctx.fillStyle = i < jet.ringIndex ? '#7ad07a' : i === jet.ringIndex ? '#ffc65a' : '#9fc4e8';
    ctx.beginPath(); ctx.arc(mapX(r.x), mapZ(r.z), i === jet.ringIndex ? 5 : 3.5, 0, TAU); ctx.fill();
  }
  const jx = mapX(jet.x), jz = mapZ(jet.z);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(jx, jz - 7); ctx.lineTo(jx + 5, jz + 5); ctx.lineTo(jx - 5, jz + 5);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // Top-right: ring counter, timer, next-ring distance, style, wind.
  panel(ctx, 996, 12, 268, 96, 'rgba(12,16,26,0.72)');
  hudText(ctx, 'RING ' + Math.min(jet.passed, 10) + ' / 10', 1010, 30, 17, '#ffd98a');
  hudText(ctx, fmtTime(game.elapsed), 1250, 30, 17, '#fff2d8', 'right');
  const next = RINGS[jet.ringIndex];
  hudText(ctx, next ? 'NEXT ' + fmtDist(Math.hypot(next.x - jet.x, next.y - jet.y, next.z - jet.z)) : 'LAND ON 09', 1010, 56, 13, '#cfe4f5');
  hudText(ctx, 'STYLE ×' + jet.smooth.toFixed(1), 1010, 80, 13, '#cfe4f5');
  hudText(ctx, 'WIND 350° 6 kt', 1250, 80, 13, '#cfe4f5', 'right');
  // Radio line, lifted clear of every panel.
  if (game.radioText) {
    const tw = ctx.measureText(game.radioText).width;
    const bw = Math.min(760, tw + 48);
    panel(ctx, (W - bw) / 2, 66, bw, 34, 'rgba(20,26,40,0.78)');
    hudText(ctx, game.radioText, W / 2, 84, 14, '#ffe9b8', 'center');
  }
}

// ---- Cockpit: full dense panel, yoke, side consoles, canopy frame ----
function drawCockpit(ctx, game, t) {
  const jet = game.jet;
  const hdg = ((jet.heading * 180 / Math.PI) % 360 + 360) % 360;
  // Canopy frame: pillars + centre post + glareshield, rivet dots.
  ctx.fillStyle = '#1c2027';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(70, 0); ctx.lineTo(150, 200); ctx.lineTo(0, 240); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W - 70, 0); ctx.lineTo(W - 150, 200); ctx.lineTo(W, 240); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#232830';
  ctx.fillRect(0, 0, W, 14);
  ctx.fillStyle = 'rgba(255,220,160,0.25)';
  ctx.fillRect(636, 14, 8, 130);
  // Rivets along the pillars.
  ctx.fillStyle = 'rgba(200,205,215,0.5)';
  for (let y = 20; y < 220; y += 22) {
    ctx.beginPath(); ctx.arc(52 - y * 0.12, y, 2, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(W - 52 + y * 0.12, y, 2, 0, TAU); ctx.fill();
  }
  // Canopy glass tint + faint reflection sweep.
  const tint = ctx.createLinearGradient(0, 0, W, 0);
  tint.addColorStop(0, 'rgba(140,180,220,0.10)');
  tint.addColorStop(0.5, 'rgba(140,180,220,0.02)');
  tint.addColorStop(1, 'rgba(140,180,220,0.10)');
  ctx.fillStyle = tint;
  ctx.fillRect(70, 14, W - 140, 260);
  // Instrument panel: full width, deep, layered, with real padding.
  const px = 60, py = 452, pw = W - 120, ph = 268;
  panel(ctx, px, py, pw, ph, 'rgba(16,20,30,0.96)');
  // Glareshield.
  ctx.fillStyle = '#262b34';
  ctx.fillRect(px + 6, py + 4, pw - 12, 16);
  // --- Primary flight display (centre) ---
  const cx = 640, cy = py + 108, pr = 74;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, pr, 0, TAU); ctx.clip();
  // Artificial horizon: sky above, ground below, rolled by bank.
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(-jet.bank);
  ctx.translate(0, clamp(jet.pitch * 300, -60, 60));
  ctx.fillStyle = '#5a8ec2'; ctx.fillRect(-pr, -pr, pr * 2, pr);
  ctx.fillStyle = '#7a5a38'; ctx.fillRect(-pr, 0, pr * 2, pr);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5;
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    ctx.beginPath(); ctx.moveTo(-26, i * 14); ctx.lineTo(26, i * 14); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(-pr, 0); ctx.lineTo(pr, 0); ctx.stroke();
  ctx.restore();
  // Flight-path marker + bank pointer.
  ctx.fillStyle = '#ffd27a';
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, pr - 4, -Math.PI / 2 - 0.2, -Math.PI / 2 + 0.2); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#c8ccd4'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, pr, 0, TAU); ctx.stroke();
  hudText(ctx, 'PFD', cx, cy + pr + 14, 11, '#9fc4e8', 'center');
  // --- Airspeed tape (left of PFD) / altitude tape (right) ---
  const tape = (x, label, val, unit) => {
    panel(ctx, x - 46, py + 44, 92, 128, 'rgba(8,12,20,0.9)');
    hudText(ctx, label, x, py + 60, 11, '#9fc4e8', 'center');
    for (let i = -2; i <= 2; i++) {
      const v = Math.round(val + i * 10);
      hudText(ctx, String(v), x, py + 108 + i * 18, i === 0 ? 15 : 11,
        i === 0 ? '#ffd98a' : '#cfe4f5', 'center');
    }
    hudText(ctx, unit, x, py + 160, 10, '#9fc4e8', 'center');
  };
  tape(500, 'AIRSPEED', jet.speed * 1.9, 'kt');
  tape(780, 'ALTITUDE', jet.y * 3.3, 'ft');
  // --- VSI, heading rose, turn coordinator (left cluster) ---
  const dial = (x, y, r, label, needleAngle, marks) => {
    ctx.fillStyle = '#0a0e16';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#c8ccd4'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * (r - 5), y + Math.sin(a) * (r - 5));
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      ctx.stroke();
    }
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(needleAngle) * (r - 6), y + Math.sin(needleAngle) * (r - 6));
    ctx.stroke();
    hudText(ctx, label, x, y + r + 13, 10, '#9fc4e8', 'center');
  };
  dial(300, py + 100, 34, 'VSI', -Math.PI / 2 + clamp(jet.pitch * 4, -1.2, 1.2), 8);
  dial(400, py + 100, 34, 'HDG', -Math.PI / 2 + (hdg * Math.PI / 180), 8);
  // Turn coordinator with slip ball.
  ctx.fillStyle = '#0a0e16';
  ctx.beginPath(); ctx.arc(350, py + 190, 26, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#c8ccd4'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(350, py + 190, 26, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(350, py + 190);
  ctx.lineTo(350 + Math.sin(jet.bank) * 18, py + 190 - Math.cos(jet.bank) * 18); ctx.stroke();
  ctx.fillStyle = '#e8e8e8';
  ctx.beginPath(); ctx.arc(350 + Math.sin(jet.bank) * 8, py + 206, 4, 0, TAU); ctx.fill();
  hudText(ctx, 'TURN', 350, py + 232, 10, '#9fc4e8', 'center');
  // --- Engine dials (right cluster): RPM, EGT, fuel flow, fuel ---
  dial(880, py + 100, 34, 'RPM', -Math.PI / 2 + (jet.throttle - 0.5) * 2.4, 8);
  dial(970, py + 100, 34, 'EGT', -Math.PI / 2 + (jet.throttle - 0.4) * 2.0, 8);
  dial(1060, py + 100, 34, 'FLOW', -Math.PI / 2 + (jet.afterburner ? 1.2 : jet.throttle * 1.2 - 0.6), 8);
  // Fuel gauge (vertical bar with numerals) — left of the VSI dial, clear
  // of the left side console.
  panel(ctx, 196, py + 44, 60, 128, 'rgba(8,12,20,0.9)');
  hudText(ctx, 'FUEL', 226, py + 60, 11, '#9fc4e8', 'center');
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(206, py + 72, 40, 84);
  ctx.fillStyle = jet.fuel < 20 ? '#ff6a5a' : '#7ad07a';
  ctx.fillRect(206, py + 72 + 84 * (1 - jet.fuel / 100), 40, 84 * jet.fuel / 100);
  hudText(ctx, Math.round(jet.fuel) + '%', 226, py + 166, 11, '#ffe9b8', 'center');
  // --- Annunciator row, tucked under the glareshield above the dials,
  // so it never overlaps the turn coordinator below ---
  const ann = [
    ['GEAR', jet.gear ? '#7ad07a' : '#ff6a5a'],
    ['FLAPS', jet.flaps > 0.2 ? '#7ad07a' : '#8a8f98'],
    ['AB', jet.afterburner ? '#ff9a3c' : '#8a8f98'],
    ['LIGHTS', jet.lights ? '#ffd27a' : '#8a8f98'],
    ['FUEL LOW', jet.fuel < 20 ? '#ff6a5a' : '#2c3442'],
  ];
  ann.forEach((a, i) => {
    const ax = 210 + i * 74;
    ctx.fillStyle = a[1];
    ctx.beginPath(); ctx.roundRect(ax, py + 24, 62, 18, 4); ctx.fill();
    hudText(ctx, a[0], ax + 31, py + 34, 10, '#10141c', 'center');
  });
  // --- Throttle quadrant (below the FLOW dial, clear of the right
  // console): two levers + detents ---
  panel(ctx, 1030, py + 180, 60, 76, 'rgba(8,12,20,0.9)');
  hudText(ctx, 'THR', 1060, py + 194, 10, '#9fc4e8', 'center');
  for (let i = 0; i < 2; i++) {
    const lx = 1046 + i * 28;
    ctx.strokeStyle = '#8a8f98'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(lx, py + 202); ctx.lineTo(lx, py + 244); ctx.stroke();
    const ly = py + 244 - jet.throttle * 40;
    ctx.fillStyle = '#e8722a';
    ctx.beginPath(); ctx.arc(lx, ly, 5, 0, TAU); ctx.fill();
  }
  // --- Yoke rising from the lower centre ---
  ctx.save();
  ctx.translate(640, py + 256);
  ctx.rotate(jet.bank * 0.4);
  ctx.fillStyle = '#2a2f38';
  ctx.fillRect(-7, -34, 14, 40);
  ctx.fillStyle = '#3a404c';
  ctx.beginPath(); ctx.roundRect(-52, -52, 104, 26, 10); ctx.fill();
  ctx.fillStyle = '#e8722a';
  ctx.beginPath(); ctx.arc(-38, -39, 4, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(38, -39, 4, 0, TAU); ctx.fill();
  ctx.fillStyle = '#ffd27a';
  ctx.font = 'bold 9px Arial, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('TRIM', 0, -32);
  ctx.restore();
  // --- Side consoles: labelled switches + knobs + breakers ---
  const consoleSide = (x0) => {
    panel(ctx, x0, py + 44, 110, 200, 'rgba(10,14,22,0.92)');
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const sx = x0 + 18 + c * 34, sy = py + 66 + r * 34;
        ctx.fillStyle = '#3a404c';
        ctx.fillRect(sx - 5, sy - 7, 10, 14);
        ctx.fillStyle = (r + c) % 2 ? '#ffd27a' : '#7ad07a';
        ctx.fillRect(sx - 4, sy - 6 + ((r + c) % 2 ? 6 : 0), 8, 6);
        hudText(ctx, 'SW' + (r * 3 + c + 1), sx, sy + 16, 8, '#9fc4e8', 'center');
      }
    }
    for (let i = 0; i < 3; i++) {
      const kx = x0 + 22 + i * 34, ky = py + 212;
      ctx.fillStyle = '#20242c';
      ctx.beginPath(); ctx.arc(kx, ky, 9, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(kx, ky);
      ctx.lineTo(kx + Math.cos(-1 + i * 0.9) * 8, ky + Math.sin(-1 + i * 0.9) * 8); ctx.stroke();
    }
  };
  consoleSide(72);
  consoleSide(W - 182);
}

// ---- Main scene render ----
export function renderScene(ctx, game, view) {
  const t = game.time;
  const jet = game.jet;
  // Camera: chase sits behind+above the jet; cockpit sits at the nose.
  let cam;
  if (view.camera === 'cockpit') {
    cam = makeCamera(jet.x - Math.sin(jet.heading) * 2, jet.y + 1.2, jet.z - Math.cos(jet.heading) * 2,
      jet.heading, jet.pitch - 0.04);
  } else {
    const back = 26, up = 7;
    cam = makeCamera(
      jet.x - Math.sin(jet.heading) * back, jet.y + up, jet.z - Math.cos(jet.heading) * back,
      jet.heading, jet.pitch - 0.10);
  }
  if (view.cameraOverride) cam = view.cameraOverride;
  skyGradient(ctx, t);
  drawRidges(ctx, cam, t);
  // Foreground apron: the ground immediately around and below the camera.
  // Terrain rows behind the camera cannot project, so without this the
  // ridge fill shows through as a dark band at the bottom of the frame.
  const hp = project(cam, 0, 0, cam.pz + 2000, W, H, FOCAL);
  const apronTop = hp ? hp.y : H * 0.5;
  const ag = ctx.createLinearGradient(0, Math.max(0, apronTop), 0, H);
  ag.addColorStop(0, '#5d7a44');
  ag.addColorStop(1, '#42592f');
  ctx.fillStyle = ag;
  ctx.fillRect(0, Math.max(0, apronTop), W, H - Math.max(0, apronTop));
  drawTerrain(ctx, cam, t);
  drawRunway(ctx, cam, t);
  drawTown(ctx, cam, t);
  drawTrees(ctx, cam);
  drawHaze(ctx);
  const ringState = RINGS.map((r, i) => i < jet.ringIndex ? 'passed' : i === jet.ringIndex ? 'next' : 'todo');
  drawRings(ctx, cam, t, ringState, view.onlyFinal);
  // Landing-light pools on the runway surface ahead of the jet, projected
  // in world space so they land on the asphalt, never in the sky.
  if (view.camera !== 'cockpit' && jet.lights && jet.y < 60) {
    const pool = project(cam, jet.x, 0.6, jet.z + 90, W, H, FOCAL);
    if (pool) {
      const pr = clamp(46 * pool.s, 6, 90);
      const pg = ctx.createRadialGradient(pool.x, pool.y, 2, pool.x, pool.y, pr);
      pg.addColorStop(0, 'rgba(255,244,200,0.5)');
      pg.addColorStop(1, 'rgba(255,244,200,0)');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.ellipse(pool.x, pool.y, pr, pr * 0.45, 0, 0, TAU); ctx.fill();
    }
  }
  // Jet in chase view (cockpit view shows the panel instead).
  if (view.camera !== 'cockpit' && view.showJet !== false) {
    const jp = project(cam, jet.x, jet.y, jet.z, W, H, FOCAL);
    if (jp) {
      const ground = terrainHeight(jet.x, jet.z);
      const gp = project(cam, jet.x, ground + 1, jet.z, W, H, FOCAL);
      drawJet(ctx, jp.x, jp.y, clamp(jp.s * 1.15, 0.4, view.jetScaleMax || 2.6), jet.bank,
        { afterburner: jet.afterburner, shadowY: gp ? gp.y : null });
    }
  }
  if (view.camera === 'cockpit') drawCockpit(ctx, game, t);
  if (view.hud !== false) drawHud(ctx, game, t, view.camera === 'cockpit');
}
