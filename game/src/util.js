// Aurora Ridge — shared math + projection helpers (pure 2D canvas renderer).
// No WebGL anywhere in this game: the 3D look comes from a real perspective
// projection pipeline drawn onto a 2D canvas, so a missing WebGL context
// can never throw. Every helper here is deterministic and side-effect free.
export const TAU = Math.PI * 2;

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function clamp01(v) { return clamp(v, 0, 1); }
export function headingDeg(rad) { return ((rad * 180 / Math.PI) % 360 + 360) % 360; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

// Deterministic 32-bit hash of two integers -> [0,1). Same input, same output,
// so terrain, trees and town never flicker between frames.
export function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >> 16)) >>> 0;
  return h / 4294967295;
}

// Smooth value noise in 2D, deterministic.
export function noise2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  const u = smooth(fx), v = smooth(fz);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

// Layered noise for texture variation (rock streaks, grass mottling).
export function fbm(x, z) {
  return noise2(x, z) * 0.55 + noise2(x * 2.7 + 31, z * 2.7 + 17) * 0.3
    + noise2(x * 6.1 + 7, z * 6.1 + 3) * 0.15;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Shade an [r,g,b] colour by a factor and return an rgb() string.
export function shade(rgb, f) {
  const r = clamp(Math.round(rgb[0] * f), 0, 255);
  const g = clamp(Math.round(rgb[1] * f), 0, 255);
  const b = clamp(Math.round(rgb[2] * f), 0, 255);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
export function rgba(rgb, a) {
  return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')';
}

// Perspective camera. yaw=0 faces +z (north, up the runway), pitch>0 looks up.
export function makeCamera(px, py, pz, yaw, pitch) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  return {
    px, py, pz,
    fx: sy * cp, fy: sp, fz: cy * cp,
    rx: cy, ry: 0, rz: -sy,
    ux: -sy * sp, uy: cp, uz: -cy * sp,
  };
}

// Project a world point to screen space. Returns null when behind the camera.
// W,H = canvas size, F = focal length in pixels.
export function project(cam, x, y, z, W, H, F) {
  const dx = x - cam.px, dy = y - cam.py, dz = z - cam.pz;
  const zc = dx * cam.fx + dy * cam.fy + dz * cam.fz;
  if (zc < 2) return null;
  const xc = dx * cam.rx + dy * cam.ry + dz * cam.rz;
  const yc = dx * cam.ux + dy * cam.uy + dz * cam.uz;
  return { x: W / 2 + (xc / zc) * F, y: H / 2 - (yc / zc) * F, d: zc, s: F / zc };
}

export function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
}
export function fmtDist(m) { return m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m'; }
