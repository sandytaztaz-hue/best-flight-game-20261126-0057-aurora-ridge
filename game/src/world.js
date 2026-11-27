/* world.js — Aurora Ridge valley: heightfield terrain, mirror lake, river,
   airstrip town, lit runway, pine forest, rock spires, the 10-ring course.
   All geometry is generated from a seeded analytic height function. */
'use strict';

var WORLD = (function () {
  var SEED = 20261128;

  /* ---- layout constants ---- */
  var LAKE = { cx: 0, cz: -170, rx: 175, rz: 360, y: 2 };
  var RUNWAY = { cx: 140, cz: 430, len: 260, wid: 26, y: 10, heading: 0 };
  var SUN_DIR = [0.72, 0.38, -0.42]; /* dawn sun, low from the east-north */
  var SPIRES = [{ x: -168, z: -100 }, { x: -32, z: -100 }];

  /* 10-ring Dawn Run course: [x, y, z, name] — north end of the lake to the runway. */
  var RINGS = [
    [0, 55, -620, 'Lake Gate'],
    [-75, 52, -440, 'Pine Bend'],
    [85, 64, -270, 'Mirror Turn'],
    [-100, 74, -100, 'Rock Gap'],
    [35, 54, 70, 'Centre Lake'],
    [-55, 66, 230, 'Town Edge'],
    [110, 70, 340, 'Valley Bend'],
    [60, 100, 520, 'South Climb'],
    [-40, 88, 620, 'Ridge Top'],
    [140, 46, 260, 'Final Gate'],
  ];
  /* Lake Circuit: 5 rings low over the water. */
  var LAKE_RINGS = [
    [0, 55, -620, 'Lake Gate'],
    [85, 64, -270, 'Mirror Turn'],
    [35, 54, 70, 'Centre Lake'],
    [-55, 66, 230, 'Town Edge'],
    [-40, 52, -380, 'North Return'],
  ];
  var RADIO = {
    tower: [
      'Tower: Aurora Ridge, winds six knots from the east, runway clear. Have a beautiful dawn, Rani.',
      'Tower: Ring four, left over the pines — you are looking good. Keep it smooth.',
      'Tower: Final gate ahead. Slow her down, centreline, lights are on for you.',
      'Tower: Ground crew is waving you in. Nice flying, Dawn.',
    ],
    idrus: [
      'Pak Idrus: This valley, girl — my grandfather fished this lake before there was a runway.',
      'Pak Idrus: The pines on the west ridge are older than the airstrip. Fly gentle past them.',
      'Pak Idrus: Dawn light on the snow, that is the valley saying good morning.',
    ],
  };

  function lakeT(x, z) {
    var dx = (x - LAKE.cx) / LAKE.rx, dz = (z - LAKE.cz) / LAKE.rz;
    return dx * dx + dz * dz;
  }

  function terrainHeight(x, z) {
    var ax = Math.abs(x);
    var ridge = Math.pow(clamp((ax - 150) / 500, 0, 1), 1.7) * 195;
    var endRise = 0;
    if (z > 650) endRise = Math.pow((z - 650) / 300, 2) * 95;
    if (z < -800) endRise = Math.pow((-800 - z) / 150, 2) * 34;
    var h = 8 + ridge + endRise;
    var n = fbm(x * 0.004, z * 0.004, SEED, 4);
    h += (n - 0.5) * (30 + ridge * 0.38);
    /* extra drama peaks */
    h += 55 * Math.exp(-((x + 520) * (x + 520) + (z + 600) * (z + 600)) / (2 * 170 * 170));
    h += 60 * Math.exp(-((x - 500) * (x - 500) + (z - 300) * (z - 300)) / (2 * 180 * 180));
    /* rock-gap spires */
    for (var i = 0; i < SPIRES.length; i++) {
      var dx = x - SPIRES[i].x, dz = z - SPIRES[i].z;
      h += 78 * Math.exp(-(dx * dx + dz * dz) / (2 * 62 * 62));
    }
    /* lake basin */
    var le = lakeT(x, z);
    if (le < 1) h = lerp(-7, h, smooth(le));
    /* river carve, north end into the lake */
    if (z < -520) {
      var rx = 55 * Math.sin(z * 0.0045) + 20;
      var rd = Math.abs(x - rx);
      if (rd < 16) h = Math.min(h, lerp(1.5, h, smooth(rd / 16)));
    }
    /* runway pad flatten */
    var rdx = x - RUNWAY.cx, rdz = z - RUNWAY.cz;
    var dd = Math.sqrt(rdx * rdx + rdz * rdz);
    if (dd < 230) h = lerp(RUNWAY.y, h, smooth(clamp((dd - 70) / 160, 0, 1)));
    /* town shelf */
    var tx = clamp(x, 180, 330), tz = clamp(z, 320, 580);
    var td = Math.hypot(x - tx, z - tz);
    if (td < 40) h = lerp(11, h, smooth(td / 40));
    return h;
  }

  /* ---- terrain ---- */
  function terrainColor(h, slope, x, z, rng) {
    var v = (rng() - 0.5) * 0.07;
    var r, g, b;
    if (h < 1.5) { r = 0.23; g = 0.26; b = 0.16; }                    /* lake bed */
    else if (h < 5.5) { r = 0.76; g = 0.66; b = 0.47; }               /* sand shore */
    else if (h < 16) { r = 0.38; g = 0.5; b = 0.24; }                 /* grass */
    else if (h < 58 && slope < 0.55) { r = 0.16; g = 0.32; b = 0.17; }/* pine forest floor */
    else if (h < 88) { r = 0.42; g = 0.39; b = 0.35; }                /* rock */
    else { r = 0.93; g = 0.95; b = 0.98; }                            /* snow */
    if (h >= 80 && h < 95 && slope < 0.5) {                            /* snow line blend */
      var t = smooth((h - 80) / 15);
      r = lerp(r, 0.93, t); g = lerp(g, 0.95, t); b = lerp(b, 0.98, t);
    }
    if (slope > 0.75 && h < 88) { r = 0.4; g = 0.37; b = 0.33; }      /* steep = bare rock */
    return [clamp(r + v, 0, 1), clamp(g + v, 0, 1), clamp(b + v, 0, 1)];
  }

  function buildTerrain() {
    var NX = 120, NZ = 170, X0 = -650, X1 = 650, Z0 = -950, Z1 = 950;
    var dx = (X1 - X0) / NX, dz = (Z1 - Z0) / NZ;
    var rng = makeRng(SEED + 3);
    var H = [];
    for (var j = 0; j <= NZ; j++) {
      H.push([]);
      for (var i = 0; i <= NX; i++) H[j].push(terrainHeight(X0 + i * dx, Z0 + j * dz));
    }
    var m = new Mesh();
    for (var jj = 0; jj <= NZ; jj++) {
      for (var ii = 0; ii <= NX; ii++) {
        var x = X0 + ii * dx, z = Z0 + jj * dz, h = H[jj][ii];
        var hx = H[jj][Math.min(ii + 1, NX)] - H[jj][Math.max(ii - 1, 0)];
        var hz = H[Math.min(jj + 1, NZ)][ii] - H[Math.max(jj - 1, 0)][ii];
        var sx = hx / (2 * dx), sz = hz / (2 * dz);
        var nl = Math.hypot(sx, 1, sz);
        var c = terrainColor(h, Math.hypot(sx, sz), x, z, rng);
        m.vert(x, h, z, -sx / nl, 1 / nl, -sz / nl, c[0], c[1], c[2]);
      }
    }
    var W = NX + 1;
    for (var qj = 0; qj < NZ; qj++) for (var qi = 0; qi < NX; qi++) {
      var a = qj * W + qi, b = a + 1, c2 = a + W, d = c2 + 1;
      m.tri(a, c2, b); m.tri(b, c2, d);
    }
    return m.toArrays();
  }

  function buildWater() {
    var m = new Mesh();
    var NX = 26, NZ = 40, X0 = -280, X1 = 280, Z0 = -580, Z1 = 240;
    for (var j = 0; j <= NZ; j++) for (var i = 0; i <= NX; i++) {
      var x = X0 + (X1 - X0) * (i / NX), z = Z0 + (Z1 - Z0) * (j / NZ);
      var t = clamp(1 - lakeT(x, z), 0, 1);
      var r = lerp(0.24, 0.16, t), g = lerp(0.44, 0.3, t), b = lerp(0.56, 0.42, t);
      m.vert(x, LAKE.y, z, 0, 1, 0, r, g, b);
    }
    var W = NX + 1;
    for (var qj = 0; qj < NZ; qj++) for (var qi = 0; qi < NX; qi++) {
      var a = qj * W + qi, b = a + 1, c2 = a + W, d = c2 + 1;
      m.tri(a, c2, b); m.tri(b, c2, d);
    }
    return m.toArrays();
  }

  function buildRiver() {
    var m = new Mesh();
    var seg = 40, half = 7;
    var prev = null;
    for (var i = 0; i <= seg; i++) {
      var z = -950 + (i / seg) * 400;
      var cx = 55 * Math.sin(z * 0.0045) + 20;
      var y = terrainHeight(cx, z) + 0.5;
      var a = m.vert(cx - half, y, z, 0, 1, 0, 0.2, 0.42, 0.55);
      var b = m.vert(cx + half, y, z, 0, 1, 0, 0.2, 0.42, 0.55);
      if (prev) m.quad(prev[0], prev[1], b, a);
      prev = [a, b];
    }
    return m.toArrays();
  }

  function buildTrees() {
    var rng = makeRng(SEED + 11);
    var m = new Mesh();
    var placed = 0, tries = 0;
    while (placed < 720 && tries < 9000) {
      tries++;
      var x = (rng() * 2 - 1) * 620, z = (rng() * 2 - 1) * 920;
      var h = terrainHeight(x, z);
      if (h < 12 || h > 68) continue;
      if (lakeT(x, z) < 1.15) continue;
      var dx = x - RUNWAY.cx, dz = z - RUNWAY.cz;
      if (Math.hypot(dx, dz) < 260) continue;
      if (x > 150 && x < 360 && z > 300 && z < 600) continue; /* town */
      var s = 0.8 + rng() * 0.9;
      var shade = 0.75 + rng() * 0.45;
      var g = 0.3 * shade, r = 0.1 * shade, b = 0.14 * shade;
      m.box(x, h + 1.6 * s, z, 0.9 * s, 3.2 * s, 0.9 * s, 0.23, 0.16, 0.1);
      m.cone(x, h + 2.6 * s, z, 3.4 * s, 7.5 * s, r, g, b);
      m.cone(x, h + 6.5 * s, z, 2.3 * s, 6 * s, r * 1.15, g * 1.15, b * 1.15);
      placed++;
    }
    return m.toArrays();
  }

  function buildTown() {
    var rng = makeRng(SEED + 23);
    var solid = new Mesh(), glow = new Mesh();
    var palette = [[0.62, 0.55, 0.45], [0.5, 0.48, 0.44], [0.42, 0.5, 0.52], [0.58, 0.42, 0.36], [0.46, 0.44, 0.5]];
    for (var i = 0; i < 42; i++) {
      var bx = 185 + rng() * 140, bz = 325 + rng() * 240;
      var w = 9 + rng() * 12, d = 9 + rng() * 12, hh = 7 + rng() * 13;
      var gy = terrainHeight(bx, bz);
      var c = palette[Math.floor(rng() * palette.length)];
      solid.box(bx, gy + hh / 2, bz, w, hh, d, c[0], c[1], c[2]);
      solid.box(bx, gy + hh + 1, bz, w * 0.7, 2, d * 0.7, c[0] * 0.7, c[1] * 0.7, c[2] * 0.7);
      /* lit windows on the west face */
      var rows = Math.max(1, Math.floor(hh / 4));
      for (var k = 0; k < rows * 2; k++) {
        if (rng() < 0.35) continue;
        var wy = gy + 2.5 + Math.floor(k / 2) * 3.6;
        var wz = bz - d / 2 + 2 + (k % 2) * (d - 4);
        var a = glow.vert(bx - w / 2 - 0.15, wy, wz - 1.1, -1, 0, 0, 1, 0.78, 0.4);
        var b = glow.vert(bx - w / 2 - 0.15, wy, wz + 1.1, -1, 0, 0, 1, 0.78, 0.4);
        var cc = glow.vert(bx - w / 2 - 0.15, wy + 1.8, wz + 1.1, -1, 0, 0, 1, 0.78, 0.4);
        var d2 = glow.vert(bx - w / 2 - 0.15, wy + 1.8, wz - 1.1, -1, 0, 0, 1, 0.78, 0.4);
        glow.quad(a, b, cc, d2);
      }
    }
    /* airstrip hangars */
    solid.box(96, terrainHeight(96, 470) + 5, 470, 26, 10, 18, 0.5, 0.52, 0.55);
    solid.box(96, terrainHeight(96, 505) + 4.5, 505, 22, 9, 16, 0.46, 0.48, 0.52);
    return { solid: solid.toArrays(), glow: glow.toArrays() };
  }

  function buildRunway() {
    var m = new Mesh();
    var y = RUNWAY.y + 0.25, hw = RUNWAY.wid / 2, hl = RUNWAY.len / 2;
    var cx = RUNWAY.cx, cz = RUNWAY.cz;
    /* asphalt */
    var a = m.vert(cx - hw, y, cz - hl, 0, 1, 0, 0.13, 0.13, 0.15);
    var b = m.vert(cx + hw, y, cz - hl, 0, 1, 0, 0.13, 0.13, 0.15);
    var c = m.vert(cx + hw, y, cz + hl, 0, 1, 0, 0.13, 0.13, 0.15);
    var d = m.vert(cx - hw, y, cz + hl, 0, 1, 0, 0.13, 0.13, 0.15);
    m.quad(a, b, c, d);
    /* centreline dashes */
    for (var i = 0; i < 9; i++) {
      var z0 = cz - hl + 14 + i * 26, z1 = z0 + 13;
      var p = m.vert(cx - 1.1, y + 0.06, z0, 0, 1, 0, 0.95, 0.95, 0.9);
      var q = m.vert(cx + 1.1, y + 0.06, z0, 0, 1, 0, 0.95, 0.95, 0.9);
      var r2 = m.vert(cx + 1.1, y + 0.06, z1, 0, 1, 0, 0.95, 0.95, 0.9);
      var s = m.vert(cx - 1.1, y + 0.06, z1, 0, 1, 0, 0.95, 0.95, 0.9);
      m.quad(p, q, r2, s);
    }
    /* threshold bars */
    for (var k = -2; k <= 2; k++) {
      var zz = cz - hl + 6;
      var p2 = m.vert(cx + k * 4.4 - 1.4, y + 0.06, zz, 0, 1, 0, 0.95, 0.95, 0.9);
      var q2 = m.vert(cx + k * 4.4 + 1.4, y + 0.06, zz, 0, 1, 0, 0.95, 0.95, 0.9);
      var r3 = m.vert(cx + k * 4.4 + 1.4, y + 0.06, zz + 8, 0, 1, 0, 0.95, 0.95, 0.9);
      var s3 = m.vert(cx + k * 4.4 - 1.4, y + 0.06, zz + 8, 0, 1, 0, 0.95, 0.95, 0.9);
      m.quad(p2, q2, r3, s3);
    }
    return m.toArrays();
  }

  function buildRunwayLights() {
    var m = new Mesh();
    var hw = RUNWAY.wid / 2 + 2, hl = RUNWAY.len / 2;
    for (var i = 0; i <= 13; i++) {
      var z = RUNWAY.cz - hl + (i / 13) * RUNWAY.len;
      for (var s = -1; s <= 1; s += 2) {
        var x = RUNWAY.cx + s * hw, y = RUNWAY.y + 0.8;
        var a = m.vert(x - 0.7, y, z - 0.7, 0, 1, 0, 1, 0.85, 0.45);
        var b = m.vert(x + 0.7, y, z - 0.7, 0, 1, 0, 1, 0.85, 0.45);
        var c = m.vert(x + 0.7, y, z + 0.7, 0, 1, 0, 1, 0.85, 0.45);
        var d = m.vert(x - 0.7, y, z + 0.7, 0, 1, 0, 1, 0.85, 0.45);
        m.quad(a, b, c, d);
      }
    }
    return m.toArrays();
  }

  /* Torus ring, radius R, tube r — shared geometry, drawn per ring with a model matrix. */
  function buildRingMesh(R, tube) {
    var m = new Mesh();
    var seg = 28, tub = 8;
    for (var i = 0; i <= seg; i++) {
      var u = (i / seg) * Math.PI * 2;
      var cu = Math.cos(u), su = Math.sin(u);
      for (var j = 0; j <= tub; j++) {
        var v = (j / tub) * Math.PI * 2;
        var cv = Math.cos(v), sv = Math.sin(v);
        var px = (R + tube * cv) * cu, py = (R + tube * cv) * su, pz = tube * sv;
        m.vert(px, py, pz, cv * cu, cv * su, sv, 1, 0.62, 0.15);
      }
    }
    var W = tub + 1;
    for (var qi = 0; qi < seg; qi++) for (var qj = 0; qj < tub; qj++) {
      var a = qi * W + qj, b = a + W, c2 = a + 1, d = b + 1;
      m.tri(a, b, c2); m.tri(c2, b, d);
    }
    return m.toArrays();
  }

  /* Sky dome: hemisphere with dawn gradient vertex colours. */
  function buildSky() {
    var m = new Mesh();
    var seg = 24, rings = 8, R = 1750;
    var top = [0.08, 0.11, 0.3], mid = [0.38, 0.26, 0.46], hor = [1, 0.66, 0.38];
    for (var j = 0; j <= rings; j++) {
      var phi = (j / rings) * (Math.PI / 2);
      var y = Math.sin(phi) * R, rr = Math.cos(phi) * R;
      for (var i = 0; i <= seg; i++) {
        var th = (i / seg) * Math.PI * 2;
        var x = Math.cos(th) * rr, z = Math.sin(th) * rr;
        var t = j / rings;
        /* fast climb out of the orange horizon band, slow settle to indigo */
        var tm = smooth(clamp(t * 2.2, 0, 1));
        var tt = smooth(clamp((t - 0.3) / 0.7, 0, 1));
        var cr = lerp(lerp(hor[0], mid[0], tm), top[0], tt);
        var cg = lerp(lerp(hor[1], mid[1], tm), top[1], tt);
        var cb = lerp(lerp(hor[2], mid[2], tm), top[2], tt);
        var east = clamp(Math.cos(th) * 0.5 + 0.5, 0, 1); /* sun side */
        cr = lerp(cr, hor[0], (1 - t) * 0.3 * east);
        cg = lerp(cg, hor[1], (1 - t) * 0.3 * east);
        cb = lerp(cb, hor[2], (1 - t) * 0.3 * east);
        m.vert(x, y - 20, z, 0, 0, 0, cr, cg, cb);
      }
    }
    var W2 = seg + 1;
    for (var qj = 0; qj < rings; qj++) for (var qi = 0; qi < seg; qi++) {
      var a = qj * W2 + qi, b = a + 1, c2 = a + W2, d = c2 + 1;
      m.tri(a, c2, b); m.tri(b, c2, d);
    }
    return m.toArrays();
  }

  /* Soft translucent billboards: haze, sun shafts, clouds. Returned as lists
     of camera-facing quads (the renderer billboards each one) so they never
     read as flat cards from the side. */
  function buildBillboards() {
    var rng = makeRng(SEED + 41);
    var haze = [], shafts = [], clouds = [];
    for (var i = 0; i < 16; i++) {
      var hx = (rng() * 2 - 1) * 260, hz = -700 + rng() * 1300;
      haze.push({ pos: [hx, 18 + rng() * 26, hz], w: 90 + rng() * 90, h: 15 + rng() * 16, col: [0.9, 0.85, 0.88] });
    }
    for (var j = 0; j < 5; j++) {
      var sx = 260 + j * 60, sz = -500 + j * 240;
      shafts.push({ pos: [sx, 110, sz], w: 22, h: 220, col: [1, 0.78, 0.45] });
    }
    for (var k = 0; k < 9; k++) {
      var cx2 = (rng() * 2 - 1) * 700, cz2 = (rng() * 2 - 1) * 850;
      clouds.push({ pos: [cx2, 210 + rng() * 90, cz2], w: 160 + rng() * 160, h: 24 + rng() * 20, col: [0.98, 0.9, 0.85] });
    }
    return { haze: haze, shafts: shafts, clouds: clouds };
  }

  /* Rock spire cones at the gap + sun disc. */
  function buildSpires() {
    var m = new Mesh();
    for (var i = 0; i < SPIRES.length; i++) {
      var s = SPIRES[i];
      var gy = terrainHeight(s.x, s.z);
      m.cone(s.x, gy - 6, s.z, 42, 118, 0.42, 0.39, 0.35);
      m.cone(s.x, gy + 92, s.z, 24, 46, 0.55, 0.52, 0.48);
    }
    return m.toArrays();
  }

  return {
    SEED: SEED, LAKE: LAKE, RUNWAY: RUNWAY, SUN_DIR: SUN_DIR,
    RINGS: RINGS, LAKE_RINGS: LAKE_RINGS, RADIO: RADIO,
    terrainHeight: terrainHeight, lakeT: lakeT,
    buildTerrain: buildTerrain, buildWater: buildWater, buildRiver: buildRiver,
    buildTrees: buildTrees, buildTown: buildTown, buildRunway: buildRunway,
    buildRunwayLights: buildRunwayLights, buildRingMesh: buildRingMesh,
    buildSky: buildSky, buildBillboards: buildBillboards, buildSpires: buildSpires,
  };
})();
