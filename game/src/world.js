// Aurora Ridge — the valley world: terrain height, the lake, the airstrip,
// the town, the pine forest and the 10-ring course. All data is procedural
// and deterministic (seeded hashes), so every run and every screenshot
// staging sees the same valley.
import { hash2, noise2, fbm, mulberry32, clamp } from './util.js';

export const RUNWAY = {
  x: 0, z0: 0, z1: 1400, half: 22,
  // Near threshold is runway 09 (heading 090 is east in the real world;
  // here the strip runs north, the painted number is the pilot's landmark).
  designator: '09',
};

// Valley floor height. Ridges climb on both flanks, the floor stays gentle
// near the lake and the strip so the runway sits on flat ground.
export function terrainHeight(x, z) {
  // The mirror lake is flat water, never draped over the hillside.
  if (inLake(x, z)) return 2;
  const ax = Math.abs(x);
  let h = 0;
  // Valley walls: gentle at |x|<260, steep ridges beyond.
  const wall = clamp((ax - 260) / 520, 0, 1);
  h += wall * wall * 210;
  // Rolling floor undulation, kept flat near the runway corridor.
  const corridor = clamp((ax - 60) / 140, 0, 1);
  h += (noise2(x * 0.004 + 9, z * 0.004) - 0.5) * 26 * corridor;
  h += (fbm(x * 0.01, z * 0.01) - 0.5) * 60 * wall;
  // Peaks far north and far south close the valley.
  h += clamp((z - 1900) / 500, 0, 1) * 120 + clamp((-z - 500) / 400, 0, 1) * 90;
  return h;
}

// The mirror lake: west of the strip, a long still sheet of water.
export const LAKE = { x0: -760, x1: -130, z0: 120, z1: 1850 };
export function inLake(x, z) {
  return x > LAKE.x0 && x < LAKE.x1 && z > LAKE.z0 && z < LAKE.z1;
}
// River feeding the lake from the north ridge.
export const RIVER = { x: -430, z0: 1850, z1: 2350 };

// The 10-ring Dawn Run course, threaded down the valley and back to the
// strip. Ring 10 (FINAL GATE) hangs high above the far threshold.
export const RINGS = [
  { x: -60, y: 62, z: 260, r: 18 },
  { x: -210, y: 55, z: 520, r: 18 },
  { x: -330, y: 70, z: 780, r: 18 },
  { x: -180, y: 58, z: 1020, r: 18 },
  { x: 40, y: 66, z: 1230, r: 18 },
  { x: 210, y: 60, z: 1380, r: 18 },
  { x: 240, y: 74, z: 1120, r: 18 },
  { x: 120, y: 52, z: 860, r: 18 },
  { x: -40, y: 58, z: 620, r: 18 },
  { x: 120, y: 140, z: 1290, r: 20, final: true },
];
export const LAKE_RINGS = [0, 1, 2, 3, 4]; // Lake Circuit uses the first five.

// Airstrip town beside the strip: pitched-roof buildings with lit windows.
export const TOWN = (() => {
  const rnd = mulberry32(20261128);
  const list = [];
  for (let i = 0; i < 26; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const bx = side * (150 + rnd() * 190);
    const bz = 120 + rnd() * 820;
    const w = 16 + rnd() * 22, d = 14 + rnd() * 18, h = 9 + rnd() * 12;
    const warm = 0.55 + rnd() * 0.45;
    list.push({ x: bx, z: bz, w, d, h, warm, roof: rnd() > 0.35 ? 'pitched' : 'flat' });
  }
  // Two hangars right by the taxiway.
  list.push({ x: 96, z: 240, w: 46, d: 34, h: 15, warm: 0.8, roof: 'hangar' });
  list.push({ x: 100, z: 330, w: 40, d: 30, h: 13, warm: 0.7, roof: 'hangar' });
  return list;
})();

// Pine forest: layered pines on the valley flanks, never on the runway,
// the lake, the town plots or the taxiway corridor.
export const TREES = (() => {
  const rnd = mulberry32(77);
  const list = [];
  for (let i = 0; i < 620; i++) {
    const x = (rnd() * 2 - 1) * 1150;
    const z = -420 + rnd() * 2600;
    const ax = Math.abs(x);
    if (ax < 130) continue; // keep the strip, lake shore and town clear
    if (inLake(x, z)) continue;
    if (ax > 200 && ax < 420 && z > 80 && z < 1000) continue; // town plots
    const h = 10 + rnd() * 16;
    list.push({ x, z, h, lean: (rnd() - 0.5) * 0.14, tone: rnd() });
  }
  return list;
})();

// Windsock position beside the threshold, windsock + tower + fuel truck.
export const AIRSTRIP = {
  windsock: { x: -46, z: 60 },
  tower: { x: 74, z: 90, h: 26 },
  fuelTruck: { x: 58, z: 150 },
};

// Gentle valley wind, mostly a headwind on final.
export const WIND = { speed: 6, fromDeg: 350 };

// Jet start: south of the threshold, lined up on runway 09.
export const START_POS = { x: 0, y: 58, z: -420, heading: 0 };
