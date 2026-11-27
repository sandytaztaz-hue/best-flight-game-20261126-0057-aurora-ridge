// Aurora Ridge — world.js: the valley, the course, the sky objects.
// All positions in metres. Valley runs north (+y). The lake fills the valley
// floor; the runway sits on the east shore; the town lines the runway.
// The sky is a Zenith nebula: a ringed blue planet, glowing teal asteroids.
'use strict';

AR.WORLD = (function () {
  // Mirror lake: a long north-south sheet of water in the valley floor.
  var lake = { x0: -620, x1: 260, y0: -900, y1: 2600, z: 0 };

  // Runway 09: north-south strip on the east shore of the lake.
  var runway = {
    x: 380, y0: 350, y1: 1750, w: 48, heading: 0, label: '09',
    // threshold / touchdown zone positions along y
    nearY: 350, farY: 1750, tdY: 620
  };

  // Airstrip town: pitched-roof buildings east of the runway, lit windows.
  var town = [];
  (function () {
    var r = AR.rng(20261128);
    for (var i = 0; i < 26; i++) {
      var y = 420 + r() * 1250;
      var x = 470 + r() * 320;
      town.push({
        x: x, y: y, w: 26 + r() * 34, d: 22 + r() * 26,
        h: 14 + r() * 26, roof: r() < 0.7 ? 'pitch' : 'flat',
        warm: 0.55 + r() * 0.45, hue: r()
      });
    }
  })();

  // The 10-ring course, threaded through the valley: low over the lake,
  // between the pine ridges, through the rock gap, over the town, then
  // the final gate high above the far threshold.
  var rings = [
    { x: 0,    y: -260, z: 90,  r: 42 },
    { x: -180, y: 60,   z: 110, r: 42 },
    { x: 120,  y: 380,  z: 80,  r: 42 },
    { x: -260, y: 700,  z: 140, r: 44 },
    { x: 60,   y: 1020, z: 95,  r: 42 },
    { x: -140, y: 1300, z: 150, r: 44 },
    { x: 180,  y: 1560, z: 105, r: 42 },
    { x: -60,  y: 1820, z: 130, r: 42 },
    { x: 220,  y: 2080, z: 170, r: 44 },
    { x: 380,  y: 2280, z: 210, r: 46 } // final gate, high above the far threshold
  ];

  // Glowing teal crystalline asteroids, scattered high in the nebula sky.
  var asteroids = [];
  (function () {
    var r = AR.rng(3609);
    for (var i = 0; i < 26; i++) {
      var a = r() * AR.TAU, d = 900 + r() * 2400;
      asteroids.push({
        x: Math.sin(a) * d, y: Math.cos(a) * d + 800,
        z: 380 + r() * 620, s: 14 + r() * 46, rot: r() * AR.TAU,
        spin: (r() - 0.5) * 0.12, core: r() < 0.35
      });
    }
  })();

  // The big ringed blue planet: fixed bearing/elevation in the sky.
  var planet = { bearing: -26, elev: 30, radius: 150, ringTilt: -14 };

  // Pine forest patches (ridge-side clusters, drawn as layered silhouettes).
  var forest = [];
  (function () {
    var r = AR.rng(9911);
    for (var i = 0; i < 90; i++) {
      var side = r() < 0.5 ? -1 : 1;
      forest.push({
        x: side * (300 + r() * 700), y: -800 + r() * 3300,
        h: 18 + r() * 30, w: 12 + r() * 16, lean: (r() - 0.5) * 0.3
      });
    }
  })();

  // Radio chatter: Tower guides, Pak Idrus tells valley stories.
  var radio = {
    tower: [
      'Tower: Dawn One, wind 250 at six, runway 09 clear for the course.',
      'Tower: Ring one dead ahead, low over the lake. You are looking good.',
      'Tower: Ring four, left over the pines. Ease the bank, nice and smooth.',
      'Tower: Ring seven, right over the town. Watch the rooftops.',
      'Tower: Final gate ahead, high over the far threshold. Then bring her home.',
      'Tower: Dawn One, cleared to land runway 09. Gear down, flaps set.'
    ],
    idrus: [
      'Pak Idrus: This valley wakes up purple, kid. The lake remembers every dawn.',
      'Pak Idrus: I flew these rings when they were just smoke and hope.',
      'Pak Idrus: Smooth hands, Rani. The mountain rewards the patient.',
      'Pak Idrus: See the planet up there? Old pilots say it watches the valley.',
      'Pak Idrus: Bring her down gentle. The runway is your friend, not your enemy.'
    ]
  };

  var modes = [
    { id: 'dawn', key: '1', name: 'DAWN RUN', rings: 10,
      desc: 'The full course — ten glowing rings over the mirror lake, then land on runway 09.' },
    { id: 'lake', key: '2', name: 'LAKE CIRCUIT', rings: 5,
      desc: 'A short low loop — five rings skimming the water, quick and bright.' },
    { id: 'free', key: '3', name: 'FREE FLIGHT', rings: 0,
      desc: 'No timer, no score. Explore the valley, the lake and the nebula sky.' }
  ];

  // Ground details for the title tableau: windsock + fuel truck anchors.
  var groundProps = {
    windsock: { x: 448, y: 420 },
    fuelTruck: { x: 330, y: 560 }
  };

  return {
    lake: lake, runway: runway, town: town, rings: rings,
    asteroids: asteroids, planet: planet, forest: forest,
    radio: radio, modes: modes, groundProps: groundProps,
    wind: { dir: 250, speed: 6 },
    start: { x: 0, y: -620, z: 90, heading: 0, speed: 72 }
  };
})();
