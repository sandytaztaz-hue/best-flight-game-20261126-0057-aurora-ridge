// world.js — Aurora Ridge valley: terrain, lake, rings, runway, town, forest.
// Written fresh from the prose brief. All data is seeded and deterministic.
'use strict';

// The valley runs along Z (north = -Z). The mirror lake sits in the valley
// floor; the airstrip town hugs the lake's east shore; ridges climb both sides.
var WORLD = (function () {
  var SEED = 20261128;
  var rng = mulberry32(SEED);

  function rawHeight(x, z) {
    var ax = Math.abs(x);
    // Valley walls: flat floor inside |x|<300, steep ridges beyond.
    var wall = smoothstep(300, 950, ax);
    var h = wall * wall * 250;
    // Broad ridge undulation + medium detail, stronger on the walls.
    h += (fbm2(x * 0.0035, z * 0.0035, 3) - 0.5) * 130 * (0.25 + wall);
    h += (fbm2(x * 0.011 + 7.3, z * 0.011 + 2.1, 3) - 0.5) * 34;
    // Peaks closing the valley ends.
    var north = Math.exp(-Math.pow((z + 1050) / 420, 2));
    var south = Math.exp(-Math.pow((z - 1150) / 420, 2));
    h += (north + south) * 150;
    // Gentle floor undulation only.
    h += (fbm2(x * 0.02, z * 0.02, 2) - 0.5) * 4 * (1 - wall);
    return h;
  }

  // Lake basin: the floor dips just below water level in the lake rectangle.
  function terrainHeight(x, z) {
    var h = rawHeight(x, z);
    var lx = 1 - smoothstep(240, 300, Math.abs(x));
    var lz1 = smoothstep(-420, -300, z);
    var lz2 = 1 - smoothstep(700, 820, z);
    var inLake = lx * lz1 * lz2;
    if (inLake > 0) h = lerp(h, -6, inLake);
    return h;
  }
  var WATER_Y = 0.0;

  function slope(x, z) {
    var e = 6;
    var dx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
    var dz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
    return Math.sqrt(dx * dx + dz * dz);
  }

  // ---- Ring course: 10 glowing rings threaded through the valley ----
  var RING_DEFS = [
    { x: -40, z: -260, y: 42 },   // 1 low over the north lake
    { x: 120, z: -120, y: 55 },   // 2 swing right over the water
    { x: -130, z: 30, y: 48 },    // 3 back left between the pines
    { x: 60, z: 170, y: 62 },     // 4 climb over the ridge shoulder
    { x: -90, z: 300, y: 38 },    // 5 dive low past the shore
    { x: 150, z: 430, y: 58 },    // 6 over the airstrip town edge
    { x: -60, z: 540, y: 46 },    // 7 through the narrow rock gap
    { x: 110, z: 640, y: 66 },    // 8 high over the south lake
    { x: -120, z: 740, y: 50 },   // 9 sweep back across the water
    { x: 30, z: 830, y: 40 }      // 10 final, lined up on the runway
  ];
  var RINGS = RING_DEFS.map(function (d, i) {
    return { id: i + 1, x: d.x, y: d.y, z: d.z, r: 15, passed: false, missed: false };
  });
  // Lake Circuit uses rings 1, 2, 3, 5, 9 — a short low loop over the water.
  var CIRCUIT_IDS = [1, 2, 3, 5, 9];

  // ---- Runway: east shore, heading north (-Z), lit ----
  var RUNWAY = {
    x: 305, z0: -40, z1: 380, width: 26, heading: 0,
    // centre of the strip, and the touchdown aiming point.
    cx: 305, cz: 170
  };

  // ---- Town: real buildings with pitched roofs, varied footprints ----
  var TOWN = (function () {
    var list = [];
    var r = mulberry32(SEED + 11);
    // Rows east of the runway and a cluster by the shore.
    var spots = [];
    for (var i = 0; i < 30; i++) {
      var bx = 345 + r() * 130;
      var bz = -30 + r() * 420;
      spots.push({ x: bx, z: bz });
    }
    for (var j = 0; j < 8; j++) {
      spots.push({ x: 250 + r() * 40, z: -20 + r() * 380 });
    }
    spots.forEach(function (s, k) {
      var w = 12 + r() * 14, d = 10 + r() * 12, h = 7 + r() * 11;
      var warm = 0.55 + r() * 0.45; // window warmth varies
      var roof = r() < 0.7 ? 'gable' : 'flat';
      var wall = [[0.72, 0.66, 0.55], [0.62, 0.58, 0.52], [0.78, 0.72, 0.6], [0.55, 0.5, 0.46]][k % 4];
      var roofC = [[0.42, 0.2, 0.14], [0.25, 0.28, 0.3], [0.5, 0.32, 0.2], [0.3, 0.22, 0.18]][(k + 1) % 4];
      list.push({
        x: s.x, z: s.z, w: w, d: d, h: h, y: terrainHeight(s.x, s.z),
        rot: (r() - 0.5) * 0.3, warm: warm, roof: roof, wall: wall, roofC: roofC,
        floors: Math.max(1, Math.round(h / 4.5))
      });
    });
    // Two hangars by the strip, big gabled sheds.
    list.push({ x: 348, z: 60, w: 34, d: 26, h: 12, y: terrainHeight(348, 60), rot: 0, warm: 0.8, roof: 'gable', wall: [0.6, 0.62, 0.6], roofC: [0.32, 0.36, 0.38], hangar: true, floors: 1 });
    list.push({ x: 348, z: 300, w: 30, d: 24, h: 11, y: terrainHeight(348, 300), rot: 0, warm: 0.7, roof: 'gable', wall: [0.58, 0.6, 0.58], roofC: [0.3, 0.34, 0.36], hangar: true, floors: 1 });
    return list;
  })();

  // ---- Forest: layered pines on the slopes, never on lake/runway/town ----
  var TREES = (function () {
    var list = [];
    var r = mulberry32(SEED + 23);
    var tries = 0;
    while (list.length < 620 && tries < 9000) {
      tries++;
      var x = (r() * 2 - 1) * 1050;
      var z = -1000 + r() * 2100;
      var h = terrainHeight(x, z);
      if (h < 5 || h > 110) continue;
      if (Math.abs(x) < 285 && z > -380 && z < 780) continue; // lake
      if (Math.abs(x - RUNWAY.x) < 55 && z > -80 && z < 420) continue; // strip
      if (x > 330 && x < 500 && z > -60 && z < 430) continue; // town
      if (slope(x, z) > 0.9) continue;
      var s = 0.7 + r() * 0.9;
      list.push({
        x: x, z: z, y: h, s: s,
        lean: (r() - 0.5) * 0.12,
        tint: 0.75 + r() * 0.5,
        rot: r() * Math.PI * 2
      });
    }
    return list;
  })();

  // ---- Soft cloud puffs (2D sky only — radial gradients, never rectangles) ----
  var CLOUDS = (function () {
    var list = [];
    var r = mulberry32(SEED + 41);
    for (var i = 0; i < 14; i++) {
      list.push({
        u: r(), v: 0.08 + r() * 0.3, w: 0.12 + r() * 0.22, h: 0.05 + r() * 0.07,
        drift: 0.002 + r() * 0.005, alpha: 0.35 + r() * 0.35
      });
    }
    return list;
  })();

  // ---- Radio lines ----
  var RADIO = {
    tower: [
      'Tower: Dawn One, runway clear, wind calm off the lake.',
      'Tower: Ring one, low over the water — you are looking good.',
      'Tower: Ring four, left over the pines, hold her steady.',
      'Tower: Ring seven, through the gap — nice and easy now.',
      'Tower: Final ring ahead, then bring her home to the strip.',
      'Tower: Dawn One, cleared to land, runway two-seven, centreline.'
    ],
    idrus: [
      'Pak Idrus: This valley wakes up slow, Rani. Fly it gentle.',
      'Pak Idrus: My grandfather fished this lake before the strip.',
      'Pak Idrus: The pines remember every pilot who rushed. Do not rush.',
      'Pak Idrus: See the sun on the snow? That is the valley saying good morning.',
      'Pak Idrus: Land soft, like setting a cup down. The lake is watching.'
    ]
  };

  return {
    terrainHeight: terrainHeight, slope: slope, WATER_Y: WATER_Y,
    RINGS: RINGS, CIRCUIT_IDS: CIRCUIT_IDS, RUNWAY: RUNWAY,
    TOWN: TOWN, TREES: TREES, CLOUDS: CLOUDS, RADIO: RADIO,
    BOUNDS: { x: 1150, zMin: -1150, zMax: 1250 }
  };
})();
