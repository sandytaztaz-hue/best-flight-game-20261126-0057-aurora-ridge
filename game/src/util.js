// Aurora Ridge — util.js: small math + deterministic randomness helpers.
// Pure functions, no DOM, no network. Shared by every other game module.
'use strict';

var AR = AR || {};

AR.TAU = Math.PI * 2;

AR.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
AR.lerp = function (a, b, t) { return a + (b - a) * t; };
AR.deg2rad = function (d) { return d * Math.PI / 180; };
AR.rad2deg = function (r) { return r * 180 / Math.PI; };

// Shortest signed difference between two headings in degrees (-180..180).
AR.angDiff = function (a, b) {
  var d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
};

// Deterministic hash of an integer -> [0,1).
AR.hash = function (n) {
  var h = (n * 374761393 + 668265263) ^ (n * 974634211);
  h = (h ^ (h >> 13)) * 1274126177;
  return (((h ^ (h >> 16)) >>> 0) % 100000) / 100000;
};

// Mulberry32 seeded RNG (deterministic per seed).
AR.rng = function (seed) {
  var s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    var t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Smooth 1-D value noise in [-1,1] from a seeded hash ladder.
AR.noise1 = function (x, seed) {
  var i = Math.floor(x), f = x - i;
  var a = AR.hash(i * 31 + (seed || 7) * 101);
  var b = AR.hash((i + 1) * 31 + (seed || 7) * 101);
  var u = f * f * (3 - 2 * f);
  return (a + (b - a) * u) * 2 - 1;
};

// Wrap a heading into the 0..360 range.
AR.wrapDeg = function (d) {
  var w = d % 360;
  return w < 0 ? w + 360 : w;
};

AR.pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
AR.fmtTime = function (s) {
  if (!isFinite(s) || s < 0) s = 0;
  var m = Math.floor(s / 60), r = Math.floor(s % 60);
  return AR.pad2(m) + ':' + AR.pad2(r);
};
AR.fmtInt = function (n) { return String(Math.round(n)); };

// Distance in 3-D between two points {x,y,z}.
AR.dist3 = function (a, b) {
  var dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
};
