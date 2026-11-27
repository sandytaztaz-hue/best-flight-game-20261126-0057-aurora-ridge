/* AURORA RIDGE — world.js. The dawn valley: heightmap, mirror lake, airstrip,
   town, pine forest, ring courses, wind and radio life. All procedural, seeded,
   written fresh from the design brief. */
'use strict';
(function (global) {
  var U = global.AuroraUtil;
  var rng = U.mulberry32(20261128);

  /* The valley runs north along +Z. The lake lies west, the airstrip east. */
  var LAKE = { x0: -190, x1: 150, z0: -120, z1: 700 };
  var RUNWAY = { x: 210, z0: 100, z1: 700, w: 30, hdg: 0 }; /* heading north, designation 09/27 side */
  var WINDSOCK = { x: 238, z: 128 }; /* beside the threshold, sock shows the wind */
  var WIND = { fromDeg: 285, speed: 6, label: 'W 06 kt' };

  function ridgeFactor(x, z) {
    var ax = Math.abs(x);
    var side = U.smooth((ax - 215) / 320);           /* valley walls rise past the shore */
    var far = U.smooth((z - 760) / 420);             /* the valley head closes in the far north */
    var south = U.smooth((-z - 160) / 260);          /* hills close behind the start */
    return Math.max(side, Math.max(far * 0.85, south * 0.7));
  }
  function height(x, z) {
    var r = ridgeFactor(x, z);
    var n = U.fbm(x * 0.012 + 3.7, z * 0.012 + 9.1);
    var crag = U.fbm(x * 0.05 + 11.0, z * 0.05 + 2.0) * 0.5 + 0.5;
    var h = r * (150 + n * 55 + crag * 46);
    if (r > 0.55) h += (r - 0.55) * 130;              /* high craggy peaks */
    /* Flatten the airstrip shelf and the town bench so the runway sits level. */
    var strip = U.smooth((Math.abs(x - RUNWAY.x) - 24) / 26) ;
    var bench = U.smooth((Math.abs(x - 330) - 90) / 60);
    var flat = Math.min(strip, bench);
    h *= (0.04 + 0.96 * flat);
    if (inLake(x, z)) h = Math.min(h, -1.5);
    return h;
  }
  function inLake(x, z) {
    if (x < LAKE.x0 || x > LAKE.x1 || z < LAKE.z0 || z > LAKE.z1) return false;
    /* Wavy shoreline: the water's edge wanders, never a straight line. */
    var wob = U.fbm(x * 0.02 + 4.4, z * 0.02 + 1.2) * 22;
    var edge = U.smooth((Math.min(x + wob - LAKE.x0, LAKE.x1 - x - wob)) / 26) * U.smooth((Math.min(z - LAKE.z0, LAKE.z1 - z)) / 40);
    return edge > 0.25;
  }
  function groundType(x, z) {
    if (inLake(x, z)) return 'water';
    var h = height(x, z);
    if (h > 165) return 'snow';
    if (h > 95) return 'rock';
    if (h > 34) return 'pine';
    var dStrip = Math.abs(x - RUNWAY.x);
    if (dStrip < 26 && z > RUNWAY.z0 - 60 && z < RUNWAY.z1 + 60) return 'grass';
    if (Math.abs(x - 330) < 95 && z > 120 && z < 680) return 'town';
    return (U.fbm(x * 0.03, z * 0.03) > 0.12) ? 'meadow' : 'grass';
  }
  /* Terrain colour with procedural texture: rock striations, pine litter, shore sand. */
  function terrainColor(x, z) {
    var t = groundType(x, z);
    var n = U.fbm(x * 0.11, z * 0.11);
    var n2 = U.fbm(x * 0.31 + 5, z * 0.31 + 8);
    var base;
    if (t === 'water') base = [52, 96, 128];
    else if (t === 'snow') base = [228, 232, 238];
    else if (t === 'rock') base = [96, 88, 82];
    else if (t === 'pine') base = [34, 62, 40];
    else if (t === 'meadow') base = [96, 122, 62];
    else if (t === 'town') base = [104, 100, 84];
    else base = [88, 116, 60];
    var v = 1 + n * 0.16 + n2 * 0.10;
    if (t === 'rock') { /* vertical striations on cliff faces */
      var st = U.vnoise(x * 0.9, z * 0.06);
      v += st * 0.22;
      base = U.mix(base, [128, 112, 96], Math.max(0, st) * 0.5);
    }
    if (t === 'snow') v += Math.max(0, U.vnoise(x * 0.2, z * 0.2)) * 0.06;
    if (t === 'pine') v += n2 * 0.14;
    return [base[0] * v, base[1] * v, base[2] * v];
  }

  /* Ring courses. Rings sit in the air; the jet passes through their centres. */
  var DAWN_RINGS = [
    { x: 0, y: 55, z: 150, r: 30 }, { x: 70, y: 70, z: 330, r: 30 },
    { x: -80, y: 62, z: 500, r: 30 }, { x: 30, y: 95, z: 660, r: 28 },
    { x: -45, y: 125, z: 830, r: 26 }, { x: 95, y: 85, z: 990, r: 28 },
    { x: -10, y: 60, z: 1150, r: 30 }, { x: 150, y: 55, z: 1290, r: 28 },
    { x: 205, y: 48, z: 1420, r: 26 }, { x: 210, y: 42, z: 60, r: 30 }
  ];
  /* Note: ring 10 is the final-approach gate just south of the threshold; the
     course flies north, loops around the valley head, and comes back south to land. */
  var LAKE_RINGS = [
    { x: 0, y: 32, z: 120, r: 28 }, { x: 85, y: 26, z: 320, r: 28 },
    { x: -85, y: 26, z: 500, r: 28 }, { x: 40, y: 30, z: 620, r: 26 },
    { x: -20, y: 34, z: 260, r: 28 }
  ];

  /* Airstrip town: pitched-roof buildings with lit windows, varied heights. */
  var TOWN = [];
  (function () {
    var r2 = U.mulberry32(7711);
    for (var i = 0; i < 16; i++) {
      var bx = 268 + r2() * 130;
      var bz = 140 + r2() * 520;
      var bw = 16 + r2() * 18, bd = 14 + r2() * 16;
      var bh = 10 + r2() * 16;
      var warm = 0.45 + r2() * 0.5;
      TOWN.push({ x: bx, z: bz, w: bw, d: bd, h: bh, roof: r2() > 0.25 ? 'pitched' : 'flat',
        roofCol: [[122, 62, 48], [96, 74, 60], [140, 84, 52]][Math.floor(r2() * 3)],
        wallCol: [[196, 178, 150], [176, 160, 138], [206, 188, 162], [168, 150, 132]][Math.floor(r2() * 4)],
        lit: warm, seed: r2() * 100 });
    }
    /* Hangars near the threshold, a fuel truck and the windsock. */
    TOWN.push({ x: 258, z: 130, w: 34, d: 24, h: 13, roof: 'pitched', roofCol: [90, 96, 104], wallCol: [150, 158, 164], lit: 0.7, hangar: true, seed: 4 });
    TOWN.push({ x: 258, z: 168, w: 30, d: 22, h: 12, roof: 'pitched', roofCol: [110, 88, 66], wallCol: [158, 150, 138], lit: 0.6, hangar: true, seed: 9 });
  })();

  /* Pine forest: positions on the slopes, kept off the lake, runway and town. */
  var TREES = [];
  (function () {
    var r3 = U.mulberry32(4242);
    var tries = 0;
    while (TREES.length < 240 && tries < 3000) {
      tries++;
      var x = (r3() * 2 - 1) * 560;
      var z = -220 + r3() * 1650;
      if (inLake(x, z)) continue;
      if (Math.abs(x - RUNWAY.x) < 42 && z > 60 && z < 740) continue;
      if (Math.abs(x - 330) < 105 && z > 110 && z < 690) continue;
      var h = height(x, z);
      if (h < 4 || h > 150) continue;
      TREES.push({ x: x, z: z, y: h, s: 0.7 + r3() * 0.9, lean: (r3() - 0.5) * 0.14, seed: r3() * 10 });
    }
  })();

  var RADIO = {
    tower: [
      'TOWER: "Dawn One, wind west six knots, runway two-seven clear. Ring one dead ahead."',
      'TOWER: "Ring two, right over the pines. You are looking good, Dawn One."',
      'TOWER: "Ring three, left across the lake. Watch the ridge on your right."',
      'TOWER: "Ring four, climbing. The gap is narrow — steady hands."',
      'TOWER: "Ring five, through the rock gap. Beautiful line."',
      'TOWER: "Ring six, down the valley. The town is lit below you."',
      'TOWER: "Ring seven, low over the water. Glitter path is yours."',
      'TOWER: "Ring eight, turn her home. The strip is waiting."',
      'TOWER: "Ring nine, final turn. Gear down when ready."',
      'TOWER: "Final gate. Runway two-seven is yours — bring her home, Dawn."'
    ],
    idrus: [
      'PAK IDRUS: "This valley at dawn, Rani — I flew it forty years and it still surprises me."',
      'PAK IDRUS: "The lake lies flat as glass this morning. Good omens."',
      'PAK IDRUS: "Mind the wind off the ridge, child. It likes to push."',
      'PAK IDRUS: "Your grandmother watched these same rings from the shore, you know."',
      'PAK IDRUS: "Smooth hands, smooth flight. The valley rewards patience."'
    ]
  };

  global.AuroraWorld = {
    LAKE: LAKE, RUNWAY: RUNWAY, WINDSOCK: WINDSOCK, WIND: WIND, height: height, inLake: inLake,
    groundType: groundType, terrainColor: terrainColor,
    DAWN_RINGS: DAWN_RINGS, LAKE_RINGS: LAKE_RINGS, TOWN: TOWN, TREES: TREES, RADIO: RADIO
  };
})(typeof window !== 'undefined' ? window : globalThis);
