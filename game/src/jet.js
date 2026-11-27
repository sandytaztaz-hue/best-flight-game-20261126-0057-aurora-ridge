/* jet.js — the Aurora Ridge light jet, built from lofted sections and flat prisms.
   Model space: nose points -Z, up is +Y, wingspan along X. Length ~11 m. */
'use strict';

var JET = (function () {
  /* Fuselage stations: [z, radius, centreY]. Nose at z=-5.5, tail at z=+5.5. */
  var STATIONS = [
    [-5.5, 0.02, 0.0], [-5.1, 0.34, 0.02], [-4.4, 0.62, 0.05], [-3.2, 0.82, 0.08],
    [-1.6, 0.95, 0.10], [0.0, 0.98, 0.10], [1.6, 0.92, 0.08], [3.2, 0.78, 0.05],
    [4.6, 0.6, 0.0], [5.5, 0.5, -0.05],
  ];
  var SEG = 10;

  function buildJet() {
    var solid = new Mesh();
    var glow = new Mesh();
    var metal = [0.62, 0.66, 0.72], metalDark = [0.42, 0.46, 0.52];
    var accent = [0.85, 0.32, 0.18]; /* dawn-orange cheatline */

    /* --- lofted fuselage --- */
    var rings = [];
    for (var s = 0; s < STATIONS.length; s++) {
      var st = STATIONS[s], ring = [];
      for (var i = 0; i < SEG; i++) {
        var a = (i / SEG) * Math.PI * 2;
        var px = Math.cos(a) * st[1], py = st[2] + Math.sin(a) * st[1] * 0.92;
        var shade = 0.72 + 0.28 * Math.max(0, Math.sin(a)); /* lit top */
        var r = metal[0] * shade, g = metal[1] * shade, b = metal[2] * shade;
        if (Math.sin(a) < -0.55) { r = metalDark[0]; g = metalDark[1]; b = metalDark[2]; }
        ring.push(solid.vert(px, py, st[0], Math.cos(a), Math.sin(a), 0, r, g, b));
      }
      rings.push(ring);
    }
    for (var q = 0; q < STATIONS.length - 1; q++) {
      for (var j = 0; j < SEG; j++) {
        var a0 = rings[q][j], b0 = rings[q][(j + 1) % SEG];
        var c0 = rings[q + 1][(j + 1) % SEG], d0 = rings[q + 1][j];
        solid.tri(a0, d0, b0); solid.tri(b0, d0, c0);
      }
    }
    /* nose cap */
    var nose = solid.vert(0, 0, -5.55, 0, 0, -1, 0.5, 0.53, 0.58);
    for (var n = 0; n < SEG; n++) solid.tri(nose, rings[0][(n + 1) % SEG], rings[0][n]);

    /* --- cheatline stripe along both flanks --- */
    for (var side = -1; side <= 1; side += 2) {
      var y0 = 0.02, y1 = 0.22;
      var p0 = solid.vert(side * 0.86, y0, -3.4, side, 0, 0, accent[0], accent[1], accent[2]);
      var p1 = solid.vert(side * 0.98, y0, 0.4, side, 0, 0, accent[0], accent[1], accent[2]);
      var p2 = solid.vert(side * 0.98, y1, 0.4, side, 0, 0, accent[0], accent[1], accent[2]);
      var p3 = solid.vert(side * 0.86, y1, -3.4, side, 0, 0, accent[0], accent[1], accent[2]);
      solid.quad(p0, p1, p2, p3);
    }
    /* --- panel lines: thin dark strips on the fuselage flanks --- */
    var panelZ = [-2.6, -1.2, 0.4, 2.0, 3.4];
    for (var pz = 0; pz < panelZ.length; pz++) {
      for (var sd = -1; sd <= 1; sd += 2) {
        var z = panelZ[pz];
        var rr = radiusAt(z);
        var q0 = solid.vert(sd * (rr + 0.012), -0.75, z - 0.03, sd, 0, 0, 0.16, 0.17, 0.19);
        var q1 = solid.vert(sd * (rr + 0.012), -0.75, z + 0.03, sd, 0, 0, 0.16, 0.17, 0.19);
        var q2 = solid.vert(sd * (rr + 0.012), 0.75, z + 0.03, sd, 0, 0, 0.16, 0.17, 0.19);
        var q3 = solid.vert(sd * (rr + 0.012), 0.75, z - 0.03, sd, 0, 0, 0.16, 0.17, 0.19);
        solid.quad(q0, q1, q2, q3);
      }
    }
    function radiusAt(z) {
      for (var i = 0; i < STATIONS.length - 1; i++) {
        if (z >= STATIONS[i][0] && z <= STATIONS[i + 1][0]) {
          var t = (z - STATIONS[i][0]) / (STATIONS[i + 1][0] - STATIONS[i][0]);
          return lerp(STATIONS[i][1], STATIONS[i + 1][1], t);
        }
      }
      return 0.9;
    }

    /* --- canopy: dark glossy bubble --- */
    solid.box(0, 0.78, -2.6, 1.15, 0.72, 3.1, 0.1, 0.14, 0.22);
    solid.box(0, 0.62, -2.6, 1.28, 0.16, 3.2, 0.3, 0.33, 0.38); /* canopy frame base */

    /* --- wings: swept flat prisms --- */
    wing(solid, 1); wing(solid, -1);
    function wing(m, side) {
      /* top surface verts: root leading, root trailing, tip leading, tip trailing */
      var y = -0.12, th = 0.14;
      var rl = -0.6, rt = 1.6, tl = 1.9, tt = 2.9, span = 4.6;
      var x0 = 0.55 * side, x1 = span * side;
      var t0 = m.vert(x0, y + th / 2, rl, 0, 1, 0, metal[0], metal[1], metal[2]);
      var t1 = m.vert(x0, y + th / 2, rt, 0, 1, 0, metal[0], metal[1], metal[2]);
      var t2 = m.vert(x1, y + th / 2, tt, 0, 1, 0, metal[0] * 0.9, metal[1] * 0.9, metal[2] * 0.9);
      var t3 = m.vert(x1, y + th / 2, tl, 0, 1, 0, metal[0] * 0.9, metal[1] * 0.9, metal[2] * 0.9);
      m.quad(t0, t1, t2, t3);
      var b0 = m.vert(x0, y - th / 2, rl, 0, -1, 0, metalDark[0], metalDark[1], metalDark[2]);
      var b1 = m.vert(x0, y - th / 2, rt, 0, -1, 0, metalDark[0], metalDark[1], metalDark[2]);
      var b2 = m.vert(x1, y - th / 2, tt, 0, -1, 0, metalDark[0], metalDark[1], metalDark[2]);
      var b3 = m.vert(x1, y - th / 2, tl, 0, -1, 0, metalDark[0], metalDark[1], metalDark[2]);
      m.quad(b0, b3, b2, b1);
      /* wingtip */
      m.quad(t3, t2, b2, b3);
      /* leading edge */
      m.quad(t0, t3, b3, b0);
      /* trailing edge */
      m.quad(t1, b1, b2, t2);
      /* orange wingtip stripe */
      var s0 = m.vert(x1 - 0.55 * side, y + th / 2 + 0.012, tl + 0.15, 0, 1, 0, accent[0], accent[1], accent[2]);
      var s1 = m.vert(x1 - 0.55 * side, y + th / 2 + 0.012, tt - 0.15, 0, 1, 0, accent[0], accent[1], accent[2]);
      var s2 = m.vert(x1, y + th / 2 + 0.012, tt - 0.05, 0, 1, 0, accent[0], accent[1], accent[2]);
      var s3 = m.vert(x1, y + th / 2 + 0.012, tl + 0.05, 0, 1, 0, accent[0], accent[1], accent[2]);
      m.quad(s0, s1, s2, s3);
    }

    /* --- tail: horizontal stabilizers + vertical fin --- */
    stab(solid, 1); stab(solid, -1);
    function stab(m, side) {
      var y = 0.15, th = 0.1, x0 = 0.4 * side, x1 = 2.1 * side;
      var t0 = m.vert(x0, y + th / 2, 3.6, 0, 1, 0, metal[0], metal[1], metal[2]);
      var t1 = m.vert(x0, y + th / 2, 4.9, 0, 1, 0, metal[0], metal[1], metal[2]);
      var t2 = m.vert(x1, y + th / 2, 5.3, 0, 1, 0, metal[0], metal[1], metal[2]);
      var t3 = m.vert(x1, y + th / 2, 4.6, 0, 1, 0, metal[0], metal[1], metal[2]);
      m.quad(t0, t1, t2, t3);
      var b0 = m.vert(x0, y - th / 2, 3.6, 0, -1, 0, metalDark[0], metalDark[1], metalDark[2]);
      var b1 = m.vert(x0, y - th / 2, 4.9, 0, -1, 0, metalDark[0], metalDark[1], metalDark[2]);
      var b2 = m.vert(x1, y - th / 2, 5.3, 0, -1, 0, metalDark[0], metalDark[1], metalDark[2]);
      var b3 = m.vert(x1, y - th / 2, 4.6, 0, -1, 0, metalDark[0], metalDark[1], metalDark[2]);
      m.quad(b0, b3, b2, b1);
    }
    /* vertical fin */
    var f0 = solid.vert(-0.07, 0.4, 3.4, -1, 0, 0, metal[0], metal[1], metal[2]);
    var f1 = solid.vert(-0.07, 0.4, 5.2, -1, 0, 0, metal[0], metal[1], metal[2]);
    var f2 = solid.vert(-0.07, 2.1, 5.0, -1, 0, 0, metal[0], metal[1], metal[2]);
    var f3 = solid.vert(-0.07, 2.1, 4.2, -1, 0, 0, metal[0], metal[1], metal[2]);
    solid.quad(f0, f1, f2, f3);
    var g0 = solid.vert(0.07, 0.4, 3.4, 1, 0, 0, metal[0] * 0.9, metal[1] * 0.9, metal[2] * 0.9);
    var g1 = solid.vert(0.07, 0.4, 5.2, 1, 0, 0, metal[0] * 0.9, metal[1] * 0.9, metal[2] * 0.9);
    var g2 = solid.vert(0.07, 2.1, 5.0, 1, 0, 0, metal[0] * 0.9, metal[1] * 0.9, metal[2] * 0.9);
    var g3 = solid.vert(0.07, 2.1, 4.2, 1, 0, 0, metal[0] * 0.9, metal[1] * 0.9, metal[2] * 0.9);
    solid.quad(g0, g3, g2, g1);
    var h0 = solid.vert(-0.07, 1.75, 4.35, -1, 0, 0, accent[0], accent[1], accent[2]);
    var h1 = solid.vert(-0.07, 1.75, 5.02, -1, 0, 0, accent[0], accent[1], accent[2]);
    var h2 = solid.vert(-0.07, 2.1, 5.0, -1, 0, 0, accent[0], accent[1], accent[2]);
    var h3 = solid.vert(-0.07, 2.1, 4.2, -1, 0, 0, accent[0], accent[1], accent[2]);
    solid.quad(h0, h1, h2, h3);

    /* --- twin engines: short cylinders at the tail --- */
    for (var e = -1; e <= 1; e += 2) {
      var ex = e * 0.62;
      var ering = [];
      for (var k = 0; k < 8; k++) {
        var a = (k / 8) * Math.PI * 2;
        ering.push([ex + Math.cos(a) * 0.42, 0.05 + Math.sin(a) * 0.42]);
      }
      for (var zst = 0; zst < 2; zst++) {
        var zA = 3.9 + zst * 0.8, zB = zA + 0.8;
        for (var kk = 0; kk < 8; kk++) {
          var vA0 = solid.vert(ering[kk][0], ering[kk][1], zA, ering[kk][0] - ex, ering[kk][1] - 0.05, 0, metalDark[0], metalDark[1], metalDark[2]);
          var vA1 = solid.vert(ering[(kk + 1) % 8][0], ering[(kk + 1) % 8][1], zA, ering[(kk + 1) % 8][0] - ex, ering[(kk + 1) % 8][1] - 0.05, 0, metalDark[0], metalDark[1], metalDark[2]);
          var vB1 = solid.vert(ering[(kk + 1) % 8][0], ering[(kk + 1) % 8][1], zB, ering[(kk + 1) % 8][0] - ex, ering[(kk + 1) % 8][1] - 0.05, 0, metalDark[0], metalDark[1], metalDark[2]);
          var vB0 = solid.vert(ering[kk][0], ering[kk][1], zB, ering[kk][0] - ex, ering[kk][1] - 0.05, 0, metalDark[0], metalDark[1], metalDark[2]);
          solid.quad(vA0, vA1, vB1, vB0);
        }
      }
      /* glowing exhaust discs (round fans, facing the tail) */
      disc(glow, ex, 0.05, 5.52, 0.3, 1, 0.55, 0.18);
      disc(glow, ex, 0.05, 5.58, 0.17, 1, 0.88, 0.5);
    }

    /* --- nav lights + landing lights (glow pass) --- */
    glow.zquad(-4.62, -0.12, 2.2, 0.22, 0.22, 1, 0.15, 0.15); /* left red */
    glow.zquad(4.62, -0.12, 2.2, 0.22, 0.22, 0.15, 1, 0.3);   /* right green */
    glow.zquad(0, 0.05, 5.56, 0.18, 0.18, 1, 1, 1);           /* tail white */
    glow.zquad(-2.2, -0.2, -0.55, 0.7, 0.3, 1, 0.95, 0.75);   /* landing light L */
    glow.zquad(2.2, -0.2, -0.55, 0.7, 0.3, 1, 0.95, 0.75);    /* landing light R */

    return { solid: solid.toArrays(), glow: glow.toArrays() };
  }

  /* round disc fan facing +Z, for exhaust glow */
  function disc(m, cx, cy, z, rad, r, g, b) {
    var c = m.vert(cx, cy, z, 0, 0, 1, r, g, b);
    var ring = [];
    for (var i = 0; i < 10; i++) {
      var a = (i / 10) * Math.PI * 2;
      ring.push(m.vert(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, z, 0, 0, 1, r, g, b));
    }
    for (var j = 0; j < 10; j++) m.tri(c, ring[j], ring[(j + 1) % 10]);
  }

  return { buildJet: buildJet };
})();
