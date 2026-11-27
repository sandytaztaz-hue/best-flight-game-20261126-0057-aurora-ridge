// render.js — Aurora Ridge renderer: raw WebGL1 valley + 2D fallback.
// Written fresh from the prose brief. Sky is a 2D gradient + soft radial
// cloud puffs ONLY — no rectangular haze quads anywhere. If WebGL (or a
// shader) fails, the game falls back to a full 2D scene: never a throw.
'use strict';

var VERT_SRC = [
  'attribute vec3 aPos; attribute vec3 aCol; attribute float aMode;',
  'uniform mat4 uMVP; uniform mat4 uModel;',
  'varying vec3 vCol; varying vec3 vWorld; varying float vMode; varying float vDist;',
  'void main(){',
  '  vec4 w = uModel * vec4(aPos, 1.0);',
  '  vWorld = w.xyz; vCol = aCol; vMode = aMode;',
  '  vec4 v = uMVP * w;',
  '  vDist = -v.z;',
  '  gl_Position = v;',
  '}'
].join('\n');

var FRAG_SRC = [
  'precision mediump float;',
  'varying vec3 vCol; varying vec3 vWorld; varying float vMode; varying float vDist;',
  'uniform float uTime; uniform vec3 uHaze; uniform vec3 uSunDir;',
  'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float noise(vec2 p){',
  '  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),',
  '             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);',
  '}',
  'void main(){',
  '  vec3 col = vCol;',
  '  if (vMode < 0.5) {',
  // terrain: fine speckle + rock striations (vertical banding on cliffs)
  '    float n = noise(vWorld.xz * 0.35) * 0.6 + noise(vWorld.xz * 1.7) * 0.4;',
  '    col *= 0.9 + 0.2 * n;',
  '    float rock = smoothstep(0.45, 0.75, vCol.r - vCol.g);',
  '    float stri = sin(vWorld.y * 1.6 + noise(vWorld.xz * 0.08) * 9.0);',
  '    col *= 1.0 - 0.16 * rock * smoothstep(0.2, 0.9, stri);',
  '  } else if (vMode < 1.5) {',
  // water: animated ripple shimmer + sun-glitter path toward the dawn sun
  '    float r = noise(vWorld.xz * 0.22 + vec2(uTime * 0.05, uTime * 0.03));',
  '    float r2 = noise(vWorld.xz * 0.9 - vec2(uTime * 0.08, 0.0));',
  '    col *= 0.92 + 0.22 * r + 0.08 * r2;',
  '    float glitter = pow(max(0.0, 1.0 - abs(vWorld.x + 40.0) / 260.0), 2.0);',
  '    col += vec3(1.0, 0.75, 0.45) * glitter * (0.18 + 0.35 * r2);',
  // shore foam: bright noise where the lake meets the sand
  '    float shore = smoothstep(255.0, 282.0, abs(vWorld.x));',
  '    col = mix(col, vec3(0.92, 0.95, 0.95), shore * (0.25 + 0.5 * r));',
  '  }',
  // smooth vertical-gradient haze with distance — never a quad
  '  float fog = 1.0 - exp(-vDist * 0.0011);',
  '  if (vMode > 1.5) fog *= 0.35;',
  '  col = mix(col, uHaze, clamp(fog, 0.0, 1.0));',
  '  gl_FragColor = vec4(col, 1.0);',
  '}'
].join('\n');

function compileShader(gl, type, src) {
  var s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    var log = gl.getShaderInfoLog(s) || 'shader compile failed';
    gl.deleteShader(s);
    throw new Error(log);
  }
  return s;
}

function makeMesh(gl, pos, col, mode, idx) {
  var vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  var n = pos.length / 3;
  var data = new Float32Array(n * 7);
  for (var i = 0; i < n; i++) {
    data[i * 7] = pos[i * 3]; data[i * 7 + 1] = pos[i * 3 + 1]; data[i * 7 + 2] = pos[i * 3 + 2];
    data[i * 7 + 3] = col[i * 3]; data[i * 7 + 4] = col[i * 3 + 1]; data[i * 7 + 5] = col[i * 3 + 2];
    data[i * 7 + 6] = mode;
  }
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  var ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  return { vbo: vbo, ibo: ibo, count: idx.length };
}

// Mesh builder: collects triangles with per-vertex colour + mode.
function MeshBuilder() { this.P = []; this.C = []; this.I = []; }
MeshBuilder.prototype.quad = function (a, b, c, d, col, mode) {
  var base = this.P.length / 3, self = this;
  [a, b, c, d].forEach(function (p) { self.P.push(p[0], p[1], p[2]); self.C.push(col[0], col[1], col[2]); });
  this.I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  return this;
};
MeshBuilder.prototype.tri = function (a, b, c, col, mode) {
  var base = this.P.length / 3, self = this;
  [a, b, c].forEach(function (p) { self.P.push(p[0], p[1], p[2]); self.C.push(col[0], col[1], col[2]); });
  this.I.push(base, base + 1, base + 2);
  return this;
};
MeshBuilder.prototype.build = function (gl, mode) {
  var m = makeMesh(gl, this.P, this.C, mode, new Uint16Array(this.I));
  return m;
};

function terrainColor(x, z, h, sl) {
  // Sand shore at the waterline, grass low, forest floor, rock high, snow
  // with a wind-blown (noisy) edge on the peaks.
  var n = fbm2(x * 0.05, z * 0.05, 3);
  var n2 = fbm2(x * 0.15 + 9, z * 0.15, 2);
  var snowLine = 150 + (n - 0.5) * 55;
  if (h > snowLine) {
    var s = 0.88 + n2 * 0.1;
    return [s, s * 0.97, s * 0.99];
  }
  if (sl > 0.55 || h > 110) {
    // Craggy rock: warm grey-brown, striated in the shader.
    var r = 0.42 + n2 * 0.16;
    return [r, r * 0.88, r * 0.78];
  }
  if (h < 3.5) return [0.78, 0.72, 0.55]; // sand shore
  if (h < 14) return [0.42 + n * 0.1, 0.5 + n * 0.1, 0.28]; // meadow grass
  // Forest floor: darker, textured green under the canopy.
  var forest = fbm2(x * 0.03 + 4, z * 0.03, 3);
  if (forest > 0.45) return [0.13 + n * 0.05, 0.24 + n * 0.06, 0.12];
  return [0.3 + n * 0.12, 0.42 + n * 0.1, 0.2];
}

function Renderer(skyCanvas, glCanvas) {
  this.sky = skyCanvas;
  this.glCanvas = glCanvas;
  this.glOK = false;
  this.gl = null;
  this.time = 0;
  try { this.initGL(); } catch (e) { this.glOK = false; this.gl = null; }
}

Renderer.prototype.initGL = function () {
  var gl = null;
  try {
    gl = this.glCanvas.getContext('webgl', { alpha: true, antialias: true, preserveDrawingBuffer: true }) ||
         this.glCanvas.getContext('experimental-webgl', { alpha: true, antialias: true, preserveDrawingBuffer: true });
  } catch (e) { gl = null; }
  if (!gl) throw new Error('no webgl context');
  var vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  var fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  var prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('program link failed');
  gl.useProgram(prog);
  this.gl = gl; this.prog = prog;
  this.aPos = gl.getAttribLocation(prog, 'aPos');
  this.aCol = gl.getAttribLocation(prog, 'aCol');
  this.aMode = gl.getAttribLocation(prog, 'aMode');
  this.uMVP = gl.getUniformLocation(prog, 'uMVP');
  this.uModel = gl.getUniformLocation(prog, 'uModel');
  this.uTime = gl.getUniformLocation(prog, 'uTime');
  this.uHaze = gl.getUniformLocation(prog, 'uHaze');
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);
  this.buildStaticMeshes();
  this.jetMesh = (function () {
    var m = buildJetMesh();
    return makeMesh(gl, Array.prototype.slice.call(m.positions), Array.prototype.slice.call(m.colors), 0, m.indices);
  })();
  this.ringMeshes = this.buildRings();
  this.glowTex = this.makeGlowTexture();
  this.glOK = true;
};

Renderer.prototype.makeGlowTexture = function () {
  var gl = this.gl;
  var c = document.createElement('canvas'); c.width = 64; c.height = 64;
  var x = c.getContext('2d');
  var g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  var tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return tex;
};

Renderer.prototype.buildStaticMeshes = function () {
  var gl = this.gl;
  // ---- Terrain grid ----
  var tb = new MeshBuilder();
  var NX = 100, NZ = 100, x0 = -1200, x1 = 1200, z0 = -1250, z1 = 1350;
  var grid = [];
  for (var j = 0; j <= NZ; j++) {
    grid[j] = [];
    for (var i = 0; i <= NX; i++) {
      var x = x0 + (x1 - x0) * i / NX, z = z0 + (z1 - z0) * j / NZ;
      grid[j][i] = { x: x, z: z, y: WORLD.terrainHeight(x, z) };
    }
  }
  for (var jj = 0; jj < NZ; jj++) for (var ii = 0; ii < NX; ii++) {
    var a = grid[jj][ii], b = grid[jj][ii + 1], c = grid[jj + 1][ii + 1], d = grid[jj + 1][ii];
    var ca = terrainColor(a.x, a.z, a.y, WORLD.slope(a.x, a.z));
    var cb = terrainColor(b.x, b.z, b.y, WORLD.slope(b.x, b.z));
    var cc = terrainColor(c.x, c.z, c.y, WORLD.slope(c.x, c.z));
    var cd = terrainColor(d.x, d.z, d.y, WORLD.slope(d.x, d.z));
    tb.quad([a.x, a.y, a.z], [b.x, b.y, b.z], [c.x, c.y, c.z], [d.x, d.y, d.z], [0, 0, 0], 0);
    // Per-vertex colours: rewrite the last 4 colour entries.
    var n4 = tb.C.length / 3;
    [ca, cb, cc, cd].forEach(function (col, k) {
      tb.C[(n4 - 4 + k) * 3] = col[0]; tb.C[(n4 - 4 + k) * 3 + 1] = col[1]; tb.C[(n4 - 4 + k) * 3 + 2] = col[2];
    });
  }
  this.terrain = tb.build(gl, 0);

  // ---- Lake plane ----
  var lb = new MeshBuilder();
  var lakeCol = [0.16, 0.32, 0.5];
  lb.quad([-285, 0.15, -380], [285, 0.15, -380], [285, 0.15, 780], [-285, 0.15, 780], lakeCol, 1);
  this.lake = lb.build(gl, 1);

  // ---- Runway + lights (mode 2 = flat emissive for markings/lights) ----
  var rb = new MeshBuilder();
  var R = WORLD.RUNWAY;
  rb.quad([R.x - 13, 0.4, R.z0], [R.x + 13, 0.4, R.z0], [R.x + 13, 0.4, R.z1], [R.x - 13, 0.4, R.z1], [0.16, 0.16, 0.18], 0);
  this.runwayBase = rb.build(gl, 0);
  var mb = new MeshBuilder();
  var white = [0.95, 0.95, 0.9];
  for (var dz = R.z0 + 20; dz < R.z1 - 10; dz += 28) {
    mb.quad([R.x - 1, 0.55, dz], [R.x + 1, 0.55, dz], [R.x + 1, 0.55, dz + 14], [R.x - 1, 0.55, dz + 14], white, 2);
  }
  // Threshold bars at both ends.
  for (var k = -2; k <= 2; k++) {
    mb.quad([R.x + k * 5 - 1.5, 0.55, R.z0 + 6], [R.x + k * 5 + 1.5, 0.55, R.z0 + 6], [R.x + k * 5 + 1.5, 0.55, R.z0 + 12], [R.x + k * 5 - 1.5, 0.55, R.z0 + 12], white, 2);
    mb.quad([R.x + k * 5 - 1.5, 0.55, R.z1 - 12], [R.x + k * 5 + 1.5, 0.55, R.z1 - 12], [R.x + k * 5 + 1.5, 0.55, R.z1 - 6], [R.x + k * 5 - 1.5, 0.55, R.z1 - 6], white, 2);
  }
  // Edge lights: warm amber dots down both sides.
  var amber = [1.0, 0.72, 0.25];
  for (var ez = R.z0 + 8; ez <= R.z1; ez += 26) {
    mb.quad([R.x - 14.5, 0.9, ez - 0.8], [R.x - 13.5, 0.9, ez - 0.8], [R.x - 13.5, 0.9, ez + 0.8], [R.x - 14.5, 0.9, ez + 0.8], amber, 2);
    mb.quad([R.x + 13.5, 0.9, ez - 0.8], [R.x + 14.5, 0.9, ez - 0.8], [R.x + 14.5, 0.9, ez + 0.8], [R.x + 13.5, 0.9, ez + 0.8], amber, 2);
  }
  // Approach lights: a row of white lights before the threshold.
  for (var az = R.z0 - 12; az >= R.z0 - 72; az -= 15) {
    mb.quad([R.x - 1, 0.9, az], [R.x + 1, 0.9, az], [R.x + 1, 0.9, az + 2], [R.x - 1, 0.9, az + 2], [1, 1, 1], 2);
  }
  this.runwayMarks = mb.build(gl, 2);

  // ---- Town: pitched-roof buildings, varied heights, lit windows ----
  var bb = new MeshBuilder();
  WORLD.TOWN.forEach(function (b) {
    var hw = b.w / 2, hd = b.d / 2, y0 = b.y - 0.5, y1 = b.y + b.h;
    var wall = b.wall, roof = b.roofC;
    var cos = Math.cos(b.rot), sin = Math.sin(b.rot);
    function T(px, pz, py) {
      var rx = px * cos - pz * sin, rz = px * sin + pz * cos;
      return [b.x + rx, py, b.z + rz];
    }
    // Walls (4 faces).
    bb.quad(T(-hw, -hd, y0), T(hw, -hd, y0), T(hw, -hd, y1), T(-hw, -hd, y1), wall, 0);
    bb.quad(T(hw, -hd, y0), T(hw, hd, y0), T(hw, hd, y1), T(hw, -hd, y1), wall, 0);
    bb.quad(T(hw, hd, y0), T(-hw, hd, y0), T(-hw, hd, y1), T(hw, hd, y1), wall, 0);
    bb.quad(T(-hw, hd, y0), T(-hw, -hd, y0), T(-hw, -hd, y1), T(-hw, hd, y1), wall, 0);
    // Roof: gable prism (two slopes + gable ends) or flat cap.
    if (b.roof === 'gable') {
      var rh = b.h * 0.45 + 2;
      bb.quad(T(-hw, -hd, y1), T(0, 0, y1 + rh), T(0, hd, y1 + rh), T(-hw, hd, y1), roof, 0);
      bb.quad(T(hw, -hd, y1), T(hw, hd, y1), T(0, hd, y1 + rh), T(0, -hd, y1 + rh), roof, 0);
      bb.tri(T(-hw, -hd, y1), T(hw, -hd, y1), T(0, -hd, y1 + rh), roof, 0);
      bb.tri(T(hw, hd, y1), T(-hw, hd, y1), T(0, hd, y1 + rh), roof, 0);
    } else {
      bb.quad(T(-hw, -hd, y1), T(hw, -hd, y1), T(hw, hd, y1), T(-hw, hd, y1), roof, 0);
    }
    // Lit windows on the two long faces, varied warmth per building.
    var warm = b.warm;
    var winCol = [1.0 * warm + 0.25, 0.72 * warm + 0.12, 0.3 * warm + 0.08];
    var cols = Math.max(2, Math.floor(b.w / 6));
    for (var f = 0; f < b.floors; f++) {
      var wy = y0 + 2.2 + f * 3.4;
      if (wy > y1 - 1.2) break;
      for (var ci = 0; ci < cols; ci++) {
        var wx = -hw + 2 + (b.w - 4) * (ci + 0.5) / cols;
        var vary = 0.7 + ((ci * 7 + f * 3 + Math.floor(b.x)) % 5) * 0.08;
        var wc = [winCol[0] * vary, winCol[1] * vary, winCol[2] * vary];
        bb.quad(T(wx - 0.9, -hd - 0.15, wy), T(wx + 0.9, -hd - 0.15, wy), T(wx + 0.9, -hd - 0.15, wy + 1.5), T(wx - 0.9, -hd - 0.15, wy + 1.5), wc, 2);
        bb.quad(T(wx + 0.9, hd + 0.15, wy), T(wx - 0.9, hd + 0.15, wy), T(wx - 0.9, hd + 0.15, wy + 1.5), T(wx + 0.9, hd + 0.15, wy + 1.5), wc, 2);
      }
    }
  });
  // Windsock by the strip: pole + orange cone.
  var wx0 = WORLD.RUNWAY.x - 24, wz0 = 120, wy0 = WORLD.terrainHeight(wx0, wz0);
  bb.quad([wx0 - 0.3, wy0, wz0], [wx0 + 0.3, wy0, wz0], [wx0 + 0.3, wy0 + 9, wz0], [wx0 - 0.3, wy0 + 9, wz0], [0.8, 0.8, 0.8], 0);
  bb.tri([wx0, wy0 + 9, wz0], [wx0 + 4.5, wy0 + 8.2, wz0], [wx0, wy0 + 7.6, wz0], [1.0, 0.5, 0.15], 2);
  this.town = bb.build(gl, 0);

  // ---- Forest: layered pines with trunks, lean and tint variation ----
  var fb = new MeshBuilder();
  WORLD.TREES.forEach(function (t) {
    var s = t.s, lean = t.lean, y = t.y;
    var g1 = [0.1 * t.tint, 0.26 * t.tint, 0.12 * t.tint];
    var g2 = [0.13 * t.tint, 0.32 * t.tint, 0.15 * t.tint];
    var g3 = [0.16 * t.tint, 0.38 * t.tint, 0.18 * t.tint];
    var trunk = [0.23, 0.15, 0.1];
    var c = Math.cos(t.rot), sn = Math.sin(t.rot);
    function P(dx, dy, dz) {
      var rx = dx * c - dz * sn, rz = dx * sn + dz * c;
      return [t.x + rx + lean * dy, y + dy, t.z + rz];
    }
    // Trunk (thin box, 4 sides).
    fb.quad(P(-0.5 * s, 0, -0.5 * s), P(0.5 * s, 0, -0.5 * s), P(0.5 * s, 2.4 * s, -0.5 * s), P(-0.5 * s, 2.4 * s, -0.5 * s), trunk, 0);
    fb.quad(P(0.5 * s, 0, -0.5 * s), P(0.5 * s, 0, 0.5 * s), P(0.5 * s, 2.4 * s, 0.5 * s), P(0.5 * s, 2.4 * s, -0.5 * s), trunk, 0);
    // Three layered cones (6-sided pyramids), widest at the bottom.
    var radii = [3.4, 2.5, 1.6];
    for (var li = 0; li < 3; li++) {
      var baseY = (1.6 + li * 3.4) * s, topY = baseY + 4.6 * s, rad = radii[li] * s;
      var col = [g1, g2, g3][li];
      var apex = P(0, topY, 0);
      for (var k = 0; k < 6; k++) {
        var a1 = k * Math.PI / 3, a2 = (k + 1) * Math.PI / 3;
        fb.tri(P(Math.cos(a1) * rad, baseY, Math.sin(a1) * rad),
               P(Math.cos(a2) * rad, baseY, Math.sin(a2) * rad), apex, col, 0);
      }
    }
  });
  this.forest = fb.build(gl, 0);
};

Renderer.prototype.buildRings = function () {
  var gl = this.gl;
  var out = [];
  WORLD.RINGS.forEach(function (ring) {
    var b = new MeshBuilder();
    var R = ring.r, tube = 1.1;
    var col = [0.35, 0.95, 1.0];
    var colHot = [0.9, 1.0, 1.0];
    var SEG = 28;
    for (var i = 0; i < SEG; i++) {
      var a1 = i * Math.PI * 2 / SEG, a2 = (i + 1) * Math.PI * 2 / SEG;
      var p1 = [Math.cos(a1) * R, Math.sin(a1) * R, 0];
      var p2 = [Math.cos(a2) * R, Math.sin(a2) * R, 0];
      var q1 = [Math.cos(a1) * (R - tube * 2.4), Math.sin(a1) * (R - tube * 2.4), 0];
      var q2 = [Math.cos(a2) * (R - tube * 2.4), Math.sin(a2) * (R - tube * 2.4), 0];
      b.quad(p1, p2, q2, q1, col, 2);
      // Bright inner edge.
      b.quad(q1, q2, [Math.cos(a2) * (R - tube * 3.4), Math.sin(a2) * (R - tube * 3.4), 0],
             [Math.cos(a1) * (R - tube * 3.4), Math.sin(a1) * (R - tube * 3.4), 0], colHot, 2);
    }
    // Small chevron markers around the ring.
    for (var m = 0; m < 4; m++) {
      var am = m * Math.PI / 2 + Math.PI / 4;
      var cx = Math.cos(am) * (R + 4), cy = Math.sin(am) * (R + 4);
      b.tri([cx - 1.6, cy, 0], [cx + 1.6, cy, 0], [cx, cy - 2.6, 0], [1.0, 0.85, 0.3], 2);
    }
    out.push({ mesh: b.build(gl, 2), ring: ring });
  });
  return out;
};

Renderer.prototype.drawMesh = function (mesh, model) {
  var gl = this.gl;
  gl.uniformMatrix4fv(this.uModel, false, new Float32Array(model));
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ibo);
  var stride = 7 * 4;
  gl.enableVertexAttribArray(this.aPos);
  gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(this.aCol);
  gl.vertexAttribPointer(this.aCol, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(this.aMode);
  gl.vertexAttribPointer(this.aMode, 1, gl.FLOAT, false, stride, 24);
  gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
};

// ---- Sky (2D): dawn gradient + sun glow + soft radial cloud puffs ----
Renderer.prototype.drawSky = function (w, h, time, heading) {
  var ctx = this.sky.getContext('2d');
  if (this.sky.width !== w) { this.sky.width = w; this.sky.height = h; }
  var g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2c3a6e');
  g.addColorStop(0.35, '#7d6a9e');
  g.addColorStop(0.55, '#e8a06a');
  g.addColorStop(0.72, '#f7c98a');
  g.addColorStop(1, '#f2d9a8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Sun glow, low on the horizon ahead-left.
  var sx = w * 0.3, sy = h * 0.62;
  var sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 260);
  sg.addColorStop(0, 'rgba(255,236,180,0.95)');
  sg.addColorStop(0.25, 'rgba(255,200,120,0.55)');
  sg.addColorStop(1, 'rgba(255,190,110,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff3cf';
  ctx.beginPath(); ctx.arc(sx, sy, 26, 0, Math.PI * 2); ctx.fill();
  // Soft-edged drifting cloud puffs (radial gradients only — no rectangles).
  WORLD.CLOUDS.forEach(function (cl) {
    var u = (cl.u + time * cl.drift * 0.02) % 1.2 - 0.1;
    var cx = u * w, cy = cl.v * h, cw = cl.w * w, ch = cl.h * h;
    var cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, cw);
    cg.addColorStop(0, 'rgba(255,235,215,' + (cl.alpha * 0.85).toFixed(2) + ')');
    cg.addColorStop(0.6, 'rgba(255,225,200,' + (cl.alpha * 0.4).toFixed(2) + ')');
    cg.addColorStop(1, 'rgba(255,225,200,0)');
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(1, ch / cw); ctx.translate(-cx, -cy);
    ctx.fillStyle = cg;
    ctx.fillRect(cx - cw, cy - cw, cw * 2, cw * 2);
    ctx.restore();
  });
  // Smooth horizon haze: a vertical gradient wash, feathered, no edges.
  var hz = ctx.createLinearGradient(0, h * 0.55, 0, h * 0.85);
  hz.addColorStop(0, 'rgba(244,214,170,0)');
  hz.addColorStop(0.6, 'rgba(244,214,170,0.35)');
  hz.addColorStop(1, 'rgba(244,214,170,0)');
  ctx.fillStyle = hz;
  ctx.fillRect(0, h * 0.55, w, h * 0.3);
};

// ---- Full 3D frame ----
Renderer.prototype.renderGL = function (state) {
  var gl = this.gl;
  var w = this.glCanvas.width, h = this.glCanvas.height;
  gl.viewport(0, 0, w, h);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  var jet = state.jet;
  var fx = Math.sin(jet.heading), fz = -Math.cos(jet.heading);
  var eye, center;
  if (state.camMode === 'cockpit') {
    eye = [jet.x + fx * 1.5, jet.y + 1.1, jet.z + fz * 1.5];
    center = [jet.x + fx * 120, jet.y + Math.sin(jet.pitch) * 120 + 2, jet.z + fz * 120];
  } else if (state.camMode === 'title') {
    // Title camera: close behind the parked jet, aimed UP over the valley
    // so the jet drops into the clear strip BELOW the centred title card,
    // big and detailed, with lake and peaks beyond it.
    eye = [jet.x + 8, jet.y + 4.5, jet.z + 20];
    center = [jet.x - 2, jet.y + 18, jet.z - 40];
  } else {
    // Chase: behind and above the jet, smoothed by the caller.
    var bx = state.camPos.x, by = state.camPos.y, bz = state.camPos.z;
    eye = [bx, by, bz];
    center = [jet.x + fx * 60, jet.y + 2, jet.z + fz * 60];
  }
  var view = mat4LookAt(eye, center, [0, 1, 0]);
  var proj = mat4Perspective(deg2rad(62), w / h, 0.5, 4200);
  var mvp = mat4Multiply(proj, view);
  gl.uniformMatrix4fv(this.uMVP, false, new Float32Array(mvp));
  gl.uniform1f(this.uTime, this.time);
  gl.uniform3f(this.uHaze, 0.93, 0.82, 0.68);
  var ident = mat4Identity();
  this.drawMesh(this.terrain, ident);
  this.drawMesh(this.lake, ident);
  this.drawMesh(this.runwayBase, ident);
  this.drawMesh(this.runwayMarks, ident);
  this.drawMesh(this.town, ident);
  this.drawMesh(this.forest, ident);
  // Rings: vertical annuli facing along the valley; passed rings dim to gold.
  var self = this;
  this.ringMeshes.forEach(function (rm) {
    var ring = rm.ring;
    if (state.ringVisible && !state.ringVisible(ring)) return;
    var model = mat4Translate(ident, ring.x, ring.y, ring.z);
    // Face the ring toward the jet (yaw so its plane is square to the jet).
    var dx = state.jet.x - ring.x, dz = state.jet.z - ring.z;
    var yaw = Math.atan2(dx, dz);
    model = mat4RotateY(model, yaw);
    self.drawMesh(rm.mesh, model);
  });
  // The hero jet (skip in cockpit view — the canopy frame is DOM).
  if (state.camMode !== 'cockpit') {
    var jm = mat4Translate(ident, jet.x, jet.y, jet.z);
    jm = mat4RotateY(jm, jet.heading);
    jm = mat4RotateX(jm, -jet.pitch);
    jm = mat4RotateZ(jm, jet.roll);
    jm = mat4Scale(jm, 4.2, 4.2, 4.2);
    this.drawMesh(this.jetMesh, jm);
  }
};

// ---- 2D fallback: the whole valley drawn flat, still readable ----
Renderer.prototype.render2D = function (state) {
  var ctx = this.sky.getContext('2d');
  var w = this.sky.width, h = this.sky.height;
  var jet = state.jet;
  // Distant ridges, layered with atmospheric perspective.
  function ridge(baseY, amp, col, seed) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (var x = 0; x <= w; x += 16) {
      var y = baseY - fbm2(x * 0.008 + seed, seed, 3) * amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath(); ctx.fill();
  }
  ridge(h * 0.52, 90, '#8d7fa8', 3.1);
  ridge(h * 0.6, 70, '#6d5f8a', 7.7);
  // Snow-capped near peaks with noisy edges.
  ridge(h * 0.66, 110, '#5c6b7a', 11.2);
  ctx.fillStyle = 'rgba(245,244,248,0.85)';
  for (var px = 0; px < w; px += 90) {
    var py = h * 0.66 - fbm2(px * 0.008 + 11.2, 11.2, 3) * 110;
    ctx.beginPath();
    ctx.moveTo(px - 34, py + 26); ctx.lineTo(px, py - 6); ctx.lineTo(px + 34, py + 26);
    ctx.closePath(); ctx.fill();
  }
  // Forest band.
  ridge(h * 0.72, 40, '#2e4a2c', 15.5);
  // Lake with shimmer strokes + sun glitter path.
  var lg = ctx.createLinearGradient(0, h * 0.68, 0, h);
  lg.addColorStop(0, '#7fa8c8'); lg.addColorStop(1, '#2e5a86');
  ctx.fillStyle = lg;
  ctx.fillRect(0, h * 0.68, w, h * 0.32);
  ctx.strokeStyle = 'rgba(255,220,150,0.5)';
  ctx.lineWidth = 2;
  for (var i = 0; i < 26; i++) {
    var gy = h * 0.7 + i * 7;
    var gw = 30 + (i % 5) * 22;
    ctx.beginPath();
    ctx.moveTo(w * 0.3 - gw / 2 + Math.sin(this.time * 0.7 + i) * 6, gy);
    ctx.lineTo(w * 0.3 + gw / 2 + Math.sin(this.time * 0.7 + i) * 6, gy);
    ctx.stroke();
  }
  // Runway strip (bright, centreline dashes) on the east shore.
  ctx.fillStyle = '#26262a';
  ctx.beginPath();
  ctx.moveTo(w * 0.78, h * 0.72); ctx.lineTo(w * 0.86, h * 0.72);
  ctx.lineTo(w * 0.94, h); ctx.lineTo(w * 0.7, h);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f5f5ee';
  for (var d = 0; d < 8; d++) {
    var ry = h * 0.74 + d * (h * 0.03);
    ctx.fillRect(w * (0.8 + d * 0.006) - 2, ry, 4, 12);
  }
  // Town: small pitched-roof houses with lit windows.
  for (var t = 0; t < 12; t++) {
    var tx = w * (0.62 + (t % 6) * 0.055), ty = h * (0.7 + Math.floor(t / 6) * 0.06);
    ctx.fillStyle = ['#b09a7a', '#9a8a72', '#c0a888'][t % 3];
    ctx.fillRect(tx, ty, 26, 16);
    ctx.fillStyle = ['#7a3a28', '#4a4f55', '#8a5a30'][t % 3];
    ctx.beginPath();
    ctx.moveTo(tx - 2, ty); ctx.lineTo(tx + 13, ty - 9); ctx.lineTo(tx + 28, ty); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,200,110,0.9)';
    ctx.fillRect(tx + 5, ty + 5, 4, 5); ctx.fillRect(tx + 16, ty + 5, 4, 5);
  }
  // Next ring, fully in frame, glowing.
  if (state.nextRing) {
    var rg = state.nextRing;
    var rx = w * 0.62, ry = h * 0.42;
    ctx.strokeStyle = 'rgba(80,230,255,0.95)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(rx, ry, 46, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(rx, ry, 40, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#eafcff';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RING ' + rg.id, rx, ry + 62);
  }
  // Hero jet, chase view.
  if (state.camMode !== 'cockpit') drawJet2D(ctx, w * 0.5, h * 0.62, 1.15, jet.roll, jet.ab);
};

Renderer.prototype.render = function (state, time) {
  this.time = time;
  var w = 1280, h = 720;
  this.drawSky(w, h, time, state.jet.heading);
  if (this.glOK) {
    try { this.renderGL(state); return; }
    catch (e) { this.glOK = false; }
  }
  this.render2D(state);
};
