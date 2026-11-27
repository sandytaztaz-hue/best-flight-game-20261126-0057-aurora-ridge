/* util.js — small math + seeded random helpers for AURORA RIDGE. */
'use strict';

/* Deterministic PRNG (mulberry32). */
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smooth(t) { return t * t * (3 - 2 * t); }

/* 2D value noise with smooth interpolation, seeded by hashing grid coords. */
function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634239) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296);
}
function valueNoise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  const u = smooth(fx), v = smooth(fz);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, z, seed, oct) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * valueNoise(x * f, z * f, seed + i * 101);
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return sum / norm;
}

/* ---- mat4 (column-major, like WebGL) ---- */
function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
function mat4Multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function mat4Perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  const o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f; o[10] = (far + near) * nf; o[11] = -1;
  o[14] = 2 * far * near * nf;
  return o;
}
function mat4LookAt(eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const o = new Float32Array(16);
  o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
  o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
  o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
  o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  o[15] = 1;
  return o;
}
function mat4Translate(x, y, z) {
  const o = mat4Identity(); o[12] = x; o[13] = y; o[14] = z; return o;
}
function mat4Scale(x, y, z) {
  const o = mat4Identity(); o[0] = x; o[5] = y; o[10] = z; return o;
}
function mat4RotateX(a) {
  const c = Math.cos(a), s = Math.sin(a);
  const o = mat4Identity(); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o;
}
function mat4RotateY(a) {
  const c = Math.cos(a), s = Math.sin(a);
  const o = mat4Identity(); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o;
}
function mat4RotateZ(a) {
  const c = Math.cos(a), s = Math.sin(a);
  const o = mat4Identity(); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o;
}
/* Euler YXZ: yaw (Y), pitch (X), roll (Z) — aircraft convention. */
function mat4FromEuler(yaw, pitch, roll) {
  return mat4Multiply(mat4Multiply(mat4RotateY(yaw), mat4RotateX(pitch)), mat4RotateZ(roll));
}
function mat3FromMat4(m) {
  return new Float32Array([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
}
/* Apply rotation part of a mat4 to a direction vector. */
function mat4RotVec(m, v) {
  return [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2],
  ];
}
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
}
function fmtDist(m) {
  return m >= 1000 ? (m / 1000).toFixed(2) + ' KM' : Math.round(m) + ' M';
}

/* ---- Mesh: a triangle-soup builder with positions, normals, colours ---- */
function Mesh() {
  this.pos = []; this.nor = []; this.col = []; this.idx = [];
}
Mesh.prototype.vert = function (x, y, z, nx, ny, nz, r, g, b) {
  this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.col.push(r, g, b);
  return this.pos.length / 3 - 1;
};
Mesh.prototype.tri = function (a, b, c) { this.idx.push(a, b, c); };
Mesh.prototype.quad = function (a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); };
Mesh.prototype.toArrays = function () {
  return {
    positions: new Float32Array(this.pos),
    normals: new Float32Array(this.nor),
    colors: new Float32Array(this.col),
    indices: new Uint32Array(this.idx),
  };
};
/* axis-aligned box with per-face flat normals; face shading factor per face. */
Mesh.prototype.box = function (cx, cy, cz, sx, sy, sz, r, g, b) {
  var x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
  var faces = [
    [[x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1], [0, 1, 0], 1.0],
    [[x0, y0, z1, x1, y0, z1, x1, y0, z0, x0, y0, z0], [0, -1, 0], 0.45],
    [[x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], [0, 0, 1], 0.8],
    [[x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0], [0, 0, -1], 0.7],
    [[x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1], [1, 0, 0], 0.85],
    [[x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0], [-1, 0, 0], 0.6],
  ];
  for (var i = 0; i < faces.length; i++) {
    var f = faces[i], q = f[0], n = f[1], s = f[2];
    var a = this.vert(q[0], q[1], q[2], n[0], n[1], n[2], r * s, g * s, b * s);
    var b2 = this.vert(q[3], q[4], q[5], n[0], n[1], n[2], r * s, g * s, b * s);
    var c = this.vert(q[6], q[7], q[8], n[0], n[1], n[2], r * s, g * s, b * s);
    var d = this.vert(q[9], q[10], q[11], n[0], n[1], n[2], r * s, g * s, b * s);
    this.quad(a, b2, c, d);
  }
};
/* vertical cone (6 segments), apex up. */
Mesh.prototype.cone = function (cx, cy, cz, rad, h, r, g, b) {
  var seg = 6, apex = this.vert(cx, cy + h, cz, 0, 1, 0, r * 1.15, g * 1.15, b * 1.15);
  var base = [];
  for (var i = 0; i < seg; i++) {
    var a = (i / seg) * Math.PI * 2;
    base.push(this.vert(cx + Math.cos(a) * rad, cy, cz + Math.sin(a) * rad, Math.cos(a), 0.25, Math.sin(a), r, g, b));
  }
  for (var j = 0; j < seg; j++) this.tri(apex, base[j], base[(j + 1) % seg]);
};
/* flat quad in the XY plane at z, facing +Z (used for glow discs / lights). */
Mesh.prototype.zquad = function (cx, cy, z, w, h, r, g, b) {
  var a = this.vert(cx - w / 2, cy - h / 2, z, 0, 0, 1, r, g, b);
  var b = this.vert(cx + w / 2, cy - h / 2, z, 0, 0, 1, r, g, b);
  var c = this.vert(cx + w / 2, cy + h / 2, z, 0, 0, 1, r, g, b);
  var d = this.vert(cx - w / 2, cy + h / 2, z, 0, 0, 1, r, g, b);
  this.quad(a, b, c, d);
};
