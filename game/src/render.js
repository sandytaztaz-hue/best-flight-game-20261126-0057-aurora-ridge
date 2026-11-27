/* AURORA RIDGE — render.js (part 1). A hand-written 3D projection pipeline on a
   plain 2D canvas: camera, perspective divide, depth-sorted polygons, procedural
   texture. NO WebGL is used anywhere, so the game cannot throw for a missing
   WebGL context — the R3E killer is impossible by construction. Haze is gradient
   fog + soft radial puffs only: no rectangular quads anywhere in the sky. */
'use strict';
(function (global) {
  var U = global.AuroraUtil;
  var W = global.AuroraWorld;
  var VW = 1280, VH = 720, F = 640;
  var HAZE = [214, 178, 148];

  function makeCamera(x, y, z, hdg, pitch, roll) {
    return { x: x, y: y, z: z, hdg: hdg, pitch: pitch, roll: roll || 0 };
  }
  /* Project a world point into screen space. Null when behind the camera. */
  function project(cam, x, y, z) {
    var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    var ch = Math.cos(cam.hdg), sh = Math.sin(cam.hdg);
    /* Forward is +Z rotated by heading: rx = right, ry = up, rz = forward. */
    var rx = dx * ch - dz * sh;
    var rz = dx * sh + dz * ch;
    var ry = dy;
    var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    var ry2 = ry * cp - rz * sp;
    var rz2 = ry * sp + rz * cp;
    if (rz2 < 4) return null;
    var s = F / rz2;
    return { x: VW / 2 + rx * s, y: VH / 2 - ry2 * s, d: rz2, s: s };
  }
  function horizonY(cam) { return VH / 2 + Math.tan(cam.pitch) * F; }
  function fogBlend(col, d) {
    var t = U.smooth((d - 260) / 900);
    return U.mix(col, HAZE, t * 0.75);
  }
  function poly(ctx, pts, fill) {
    if (pts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function quad3(ctx, cam, a, b, c, d, fill) {
    var p = [project(cam, a[0], a[1], a[2]), project(cam, b[0], b[1], b[2]),
             project(cam, c[0], c[1], c[2]), project(cam, d[0], d[1], d[2])];
    if (p[0] === null || p[1] === null || p[2] === null || p[3] === null) return;
    poly(ctx, p, fill);
  }
  function softDisc(ctx, x, y, r, color, alpha) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, U.css(color, alpha));
    g.addColorStop(1, U.css(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  /* ---- sky: gradient dawn, low sun with glow, soft-edged cloud puffs ---- */
  var CLOUDS = [];
  (function () {
    var r = U.mulberry32(99);
    for (var i = 0; i < 14; i++) CLOUDS.push({ hdg: r() * Math.PI * 2, el: 0.06 + r() * 0.5, w: 90 + r() * 190, a: 0.10 + r() * 0.16 });
  })();
  function drawSky(ctx, cam, time) {
    var hy = horizonY(cam);
    var g = ctx.createLinearGradient(0, 0, 0, Math.max(hy + 40, VH));
    g.addColorStop(0, '#2b3560');
    g.addColorStop(0.42, '#7d6a94');
    g.addColorStop(0.68, '#d98a6a');
    g.addColorStop(0.85, '#f2b877');
    g.addColorStop(1, '#f7cf96');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VW, Math.max(hy + 60, VH * 0.62));
    /* Low sun in the east (heading ~ +X). Its screen position follows the camera. */
    var sunHdg = Math.PI / 2 - 0.35;
    var rel = U.angDiff(sunHdg, cam.hdg);
    var sunX = VW / 2 + Math.tan(rel) * F * 0.9;
    var sunY = hy - 46;
    if (sunX > -260 && sunX < VW + 260) {
      softDisc(ctx, sunX, sunY, 210, [255, 196, 120], 0.55);
      softDisc(ctx, sunX, sunY, 90, [255, 224, 160], 0.8);
      ctx.fillStyle = '#fff3cf';
      ctx.beginPath(); ctx.arc(sunX, sunY, 26, 0, Math.PI * 2); ctx.fill();
      /* God-ray shafts: soft wedges from the sun, feathered by gradient alpha. */
      ctx.save();
      ctx.globalAlpha = 0.10;
      ctx.fillStyle = '#ffe9b0';
      for (var i = 0; i < 4; i++) {
        var a = -0.5 + i * 0.34 + Math.sin(time * 0.05 + i) * 0.03;
        ctx.beginPath();
        ctx.moveTo(sunX, sunY);
        ctx.lineTo(sunX + Math.sin(a) * 700, sunY + Math.cos(a) * 700);
        ctx.lineTo(sunX + Math.sin(a + 0.10) * 700, sunY + Math.cos(a + 0.10) * 700);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    /* Cloud puffs: overlapping soft radial blobs, never a straight edge. */
    for (var c = 0; c < CLOUDS.length; c++) {
      var cl = CLOUDS[c];
      var crel = U.angDiff(cl.hdg, cam.hdg);
      if (Math.abs(crel) > 1.1) continue;
      var cx = VW / 2 + Math.tan(crel) * F;
      var cy = hy - Math.tan(cl.el) * F * 0.9 + Math.sin(time * 0.07 + c) * 3;
      var w = cl.w;
      softDisc(ctx, cx - w * 0.4, cy, w * 0.55, [255, 214, 190], cl.a);
      softDisc(ctx, cx + w * 0.3, cy - w * 0.08, w * 0.6, [255, 222, 200], cl.a);
      softDisc(ctx, cx, cy + w * 0.05, w * 0.5, [238, 190, 178], cl.a * 0.9);
    }
    /* Early birds: tiny silhouettes. */
    ctx.strokeStyle = 'rgba(40,32,52,0.75)';
    ctx.lineWidth = 1.6;
    for (var b = 0; b < 5; b++) {
      var bx = 180 + b * 210 + Math.sin(time * 0.11 + b * 2) * 14;
      var by = 92 + (b % 3) * 26 + Math.cos(time * 0.09 + b) * 5;
      ctx.beginPath();
      ctx.moveTo(bx - 7, by); ctx.quadraticCurveTo(bx - 2, by - 5, bx, by);
      ctx.quadraticCurveTo(bx + 2, by - 5, bx + 7, by);
      ctx.stroke();
    }
  }
  /* ---- far ridge silhouettes: three depth layers fading into gradient haze ---- */
  function ridgeLine(ctx, cam, baseY, amp, col, seed, jag) {
    var hy = horizonY(cam);
    ctx.beginPath();
    ctx.moveTo(-4, VH);
    ctx.lineTo(-4, baseY);
    for (var x = 0; x <= VW; x += 16) {
      var wx = (x / VW - 0.5) * 3.2 + seed;
      var y = baseY - (U.fbm(wx * 1.4, seed * 3.1) * 0.5 + 0.5) * amp - U.vnoise(wx * jag, seed) * amp * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(VW + 4, baseY);
    ctx.lineTo(VW + 4, VH);
    ctx.closePath();
    ctx.fillStyle = U.css(col, 1);
    ctx.fill();
    void hy;
  }
  function drawRidges(ctx, cam) {
    var hy = horizonY(cam);
    ridgeLine(ctx, cam, hy + 26, 150, [148, 138, 168], 2.2, 6);
    ridgeLine(ctx, cam, hy + 52, 120, [112, 106, 140], 5.7, 8);
    ridgeLine(ctx, cam, hy + 84, 92, [74, 78, 104], 9.3, 11);
  }
  /* ---- terrain grid: perspective quads with procedural texture colours ---- */
  function drawTerrain(ctx, cam, time) {
    var step = 45;
    var zStart = Math.max(-260, Math.floor((cam.z - 140) / step) * step);
    var zEnd = cam.z + 850;
    for (var z = zEnd; z >= zStart; z -= step) {
      for (var x = -660; x < 660; x += step) {
        var cx = x + step / 2, cz = z + step / 2;
        var dx = cx - cam.x, dz = cz - cam.z;
        if (dx * dx + dz * dz > 1000 * 1000) continue;
        var p00 = project(cam, x, W.height(x, z), z);
        if (p00 === null) continue;
        var p10 = project(cam, x + step, W.height(x + step, z), z);
        var p11 = project(cam, x + step, W.height(x + step, z + step), z + step);
        var p01 = project(cam, x, W.height(x, z + step), z + step);
        if (p10 === null || p11 === null || p01 === null) continue;
        var col = W.terrainColor(cx, cz);
        if (W.groundType(cx, cz) === 'water') {
          /* Shimmer + sun-glitter path on the mirror lake. */
          var shim = 0.5 + 0.5 * Math.sin(cx * 0.09 + time * 0.9) * Math.sin(cz * 0.07 - time * 0.6);
          var glit = Math.max(0, 1 - Math.abs(cx - 20) / 120) * (0.5 + 0.5 * Math.sin(cz * 0.11 + time * 1.4));
          col = [52 + shim * 26 + glit * 130, 102 + shim * 22 + glit * 96, 132 + shim * 18 + glit * 40];
        }
        col = fogBlend(col, p00.d);
        poly(ctx, [p00, p10, p11, p01], U.css(col, 1));
        /* Shore foam where water meets sand: a pale soft edge. */
        if (W.groundType(cx, cz) === 'water') {
          var near = W.groundType(cx + 30, cz) !== 'water' || W.groundType(cx - 30, cz) !== 'water';
          if (near) poly(ctx, [p00, p10, p11, p01], 'rgba(235,242,238,0.28)');
        }
      }
    }
  }
  /* ---- runway: full length, every marking, every light system ---- */
  function drawRunway(ctx, cam, time, jetPos) {
    var rw = W.RUNWAY;
    var x0 = rw.x - rw.w / 2, x1 = rw.x + rw.w / 2, y = 0.4;
    var p00 = project(cam, x0, y, rw.z0), p10 = project(cam, x1, y, rw.z0);
    var p11 = project(cam, x1, y, rw.z1), p01 = project(cam, x0, y, rw.z1);
    if (p00 && p10 && p11 && p01) {
      /* Asphalt with subtle texture variation: two tone bands along its length. */
      poly(ctx, [p00, p10, p11, p01], '#3d3f45');
      var midA = project(cam, x0, y, 400), midB = project(cam, x1, y, 400);
      if (midA && midB) poly(ctx, [p00, p10, midB, midA], 'rgba(255,255,255,0.045)');
      /* Rubber darkening in the touchdown zone. */
      var tzA = project(cam, x0, y + 0.05, 150), tzB = project(cam, x1, y + 0.05, 150);
      var tzC = project(cam, x1, y + 0.05, 250), tzD = project(cam, x0, y + 0.05, 250);
      if (tzA && tzB && tzC && tzD) poly(ctx, [tzA, tzB, tzC, tzD], 'rgba(10,10,12,0.30)');
    }
    function strip(a, b, w, col) {
      var pa = project(cam, a[0], y + 0.08, a[1]), pb = project(cam, b[0], y + 0.08, b[1]);
      if (!pa || !pb) return;
      var dx = pb.x - pa.x, dy = pb.y - pa.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = -dy / len * w, ny = dx / len * w;
      poly(ctx, [{ x: pa.x - nx, y: pa.y - ny }, { x: pa.x + nx, y: pa.y + ny },
                 { x: pb.x + nx, y: pb.y + ny }, { x: pb.x - nx, y: pb.y - ny }], col);
    }
    function bar(z, xa, xb, col) {
      var pa = project(cam, xa, y + 0.1, z), pb = project(cam, xb, y + 0.1, z);
      if (!pa || !pb) return;
      var w = Math.max(1.5, 3.2 * pa.s / 10);
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'butt';
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    }
    /* Side stripes the whole length. */
    strip([x0 + 1.2, rw.z0], [x0 + 1.2, rw.z1], 1.6, '#e8e8e0');
    strip([x1 - 1.2, rw.z0], [x1 - 1.2, rw.z1], 1.6, '#e8e8e0');
    /* Centreline dashes the entire length, shrinking with distance. */
    for (var z = rw.z0 + 12; z < rw.z1 - 6; z += 34) {
      strip([rw.x, z], [rw.x, z + 18], 1.7, '#f2f2e8');
    }
    /* Threshold bars ("piano keys") at BOTH ends. */
    for (var k = 0; k < 6; k++) {
      var bx = x0 + 2.5 + k * 4.6;
      bar(rw.z0 + 7, bx, bx + 2.6, '#f4f4ec');
      bar(rw.z1 - 7, bx, bx + 2.6, '#f4f4ec');
    }
    /* Touchdown-zone paired bars + aiming-point markers. */
    for (var tz = 0; tz < 3; tz++) {
      var zz = 165 + tz * 42;
      bar(zz, x0 + 5, x0 + 11, '#f4f4ec'); bar(zz, x1 - 11, x1 - 5, '#f4f4ec');
    }
    bar(185, x0 + 5.5, x0 + 12.5, '#f4f4ec'); bar(185, x1 - 12.5, x1 - 5.5, '#f4f4ec');
    /* Displaced-threshold chevrons just past the near fence. */
    for (var cv = 0; cv < 3; cv++) {
      var cz = rw.z0 + 22 + cv * 12;
      strip([rw.x - 9, cz], [rw.x, cz + 8], 1.1, '#f4f4ec');
      strip([rw.x + 9, cz], [rw.x, cz + 8], 1.1, '#f4f4ec');
    }
    /* Runway designation numbers "09" at the near threshold. */
    var numP = project(cam, rw.x, y + 0.2, rw.z0 + 52);
    if (numP) {
      var fs = Math.max(9, Math.min(64, numP.s * 2.1));
      ctx.save();
      ctx.translate(numP.x, numP.y);
      ctx.font = '700 ' + Math.round(fs) + 'px system-ui, sans-serif';
      ctx.fillStyle = '#f4f4ec';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('09', 0, 0);
      ctx.restore();
    }
    /* Lights: white edge lights both sides, green threshold, red far end,
       approach lights leading in, PAPI boxes, blue taxiway lights. */
    function light(x, z, yy, col, r) {
      var p = project(cam, x, yy, z);
      if (!p) return;
      var rr = Math.max(1.6, Math.min(7, p.s * 0.55));
      softDisc(ctx, p.x, p.y, rr * 3.2, col, 0.5);
      ctx.fillStyle = U.css(col, 1);
      ctx.beginPath(); ctx.arc(p.x, p.y, rr * (r || 1), 0, Math.PI * 2); ctx.fill();
    }
    var seq = 0.5 + 0.5 * Math.sin(time * 3.2);
    for (var lz = rw.z0; lz <= rw.z1; lz += 40) {
      light(x0 - 2, lz, 1.2, [255, 244, 214], 1);
      light(x1 + 2, lz, 1.2, [255, 244, 214], 1);
    }
    for (var g = 0; g < 5; g++) light(x0 + 3 + g * 6, rw.z0 + 1, 1.2, [80, 255, 140], 1.15);
    for (var e = 0; e < 5; e++) light(x0 + 3 + e * 6, rw.z1 - 1, 1.2, [255, 70, 60], 1.15);
    /* Approach light system: sequenced white bars south of the threshold. */
    for (var az = rw.z0 - 14; az >= rw.z0 - 110; az -= 24) {
      var a = 0.55 + 0.45 * ((az % 48 === 0) ? seq : 1);
      var ap = project(cam, rw.x, 1.0, az);
      if (ap) { softDisc(ctx, ap.x, ap.y, 9, [255, 255, 240], 0.45 * a); }
      light(rw.x - 6, az, 1.0, [255, 255, 240], 0.9);
      light(rw.x + 6, az, 1.0, [255, 255, 240], 0.9);
    }
    /* PAPI: four boxes beside the threshold. */
    for (var pi = 0; pi < 4; pi++) light(x1 + 9 + pi * 4.5, rw.z0 + 42, 1.6, pi < 2 ? [255, 60, 50] : [255, 255, 255], 1.1);
    /* Parallel taxiway with blue edge lights + hold-short marking. */
    var tx0 = 252, tx1 = 262;
    var tp00 = project(cam, tx0, y, rw.z0 + 30), tp10 = project(cam, tx1, y, rw.z0 + 30);
    var tp11 = project(cam, tx1, y, rw.z1 - 20), tp01 = project(cam, tx0, y, rw.z1 - 20);
    if (tp00 && tp10 && tp11 && tp01) poly(ctx, [tp00, tp10, tp11, tp01], '#33353b');
    for (var bz = rw.z0 + 40; bz < rw.z1 - 20; bz += 44) { light(tx0, bz, 1.0, [70, 140, 255], 0.9); light(tx1, bz, 1.0, [70, 140, 255], 0.9); }
    bar(rw.z0 + 96, 232, 250, '#f2c14e');
    bar(rw.z0 + 100, 232, 250, '#f2c14e');
    /* Landing-light pools on the surface ahead of the jet. */
    if (jetPos) {
      var lp = project(cam, jetPos.x, 0.6, jetPos.z + 60);
      if (lp) softDisc(ctx, lp.x, lp.y, Math.max(26, lp.s * 3.2), [255, 240, 190], 0.30);
      var lp2 = project(cam, jetPos.x, 0.6, jetPos.z + 130);
      if (lp2) softDisc(ctx, lp2.x, lp2.y, Math.max(18, lp2.s * 2.2), [255, 240, 190], 0.18);
    }
    /* Blast pad + grass beyond the far end: the ending is finished, not cut. */
    var bpA = project(cam, x0 - 4, y, rw.z1), bpB = project(cam, x1 + 4, y, rw.z1);
    var bpC = project(cam, x1 + 4, y, rw.z1 + 26), bpD = project(cam, x0 - 4, y, rw.z1 + 26);
    if (bpA && bpB && bpC && bpD) poly(ctx, [bpA, bpB, bpC, bpD], '#4a4a44');
  }
  /* ---- town: pitched-roof buildings with lit windows, hangars, windsock ---- */
  function drawTown(ctx, cam, time) {
    var list = W.TOWN.slice().sort(function (a, b) {
      var da = (a.x - cam.x) * (a.x - cam.x) + (a.z - cam.z) * (a.z - cam.z);
      var db = (b.x - cam.x) * (b.x - cam.x) + (b.z - cam.z) * (b.z - cam.z);
      return db - da;
    });
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var hw = b.w / 2, hd = b.d / 2;
      var base = [
        project(cam, b.x - hw, 0, b.z - hd), project(cam, b.x + hw, 0, b.z - hd),
        project(cam, b.x + hw, 0, b.z + hd), project(cam, b.x - hw, 0, b.z + hd)
      ];
      if (!base[0] || !base[1] || !base[2] || !base[3]) continue;
      var topY = project(cam, b.x, b.h, b.z);
      if (!topY) continue;
      var wall = fogBlend(b.wallCol, topY.d);
      /* South face + east face, then the pitched roof. */
      var s0 = project(cam, b.x - hw, 0, b.z - hd), s1 = project(cam, b.x + hw, 0, b.z - hd);
      var s2 = project(cam, b.x + hw, b.h, b.z - hd), s3 = project(cam, b.x - hw, b.h, b.z - hd);
      if (s0 && s1 && s2 && s3) poly(ctx, [s0, s1, s2, s3], U.css(wall, 1));
      var e0 = project(cam, b.x + hw, 0, b.z - hd), e1 = project(cam, b.x + hw, 0, b.z + hd);
      var e2 = project(cam, b.x + hw, b.h, b.z + hd), e3 = project(cam, b.x + hw, b.h, b.z - hd);
      if (e0 && e1 && e2 && e3) poly(ctx, [e0, e1, e2, e3], U.css(U.mix(wall, [0, 0, 0], 0.25), 1));
      if (b.roof === 'pitched' && s2 && s3) {
        var ridge = project(cam, b.x, b.h + b.w * 0.32, b.z);
        var rL = project(cam, b.x - hw, b.h, b.z + hd), rR = project(cam, b.x + hw, b.h, b.z + hd);
        var roof = fogBlend(b.roofCol, topY.d);
        if (ridge && rL && rR) poly(ctx, [s2, s3, ridge], U.css(U.mix(roof, [255, 255, 255], 0.08), 1));
        if (ridge && rL && rR && s2) poly(ctx, [s2, ridge, rR], U.css(U.mix(roof, [0, 0, 0], 0.22), 1));
      } else if (s2 && s3) {
        var f0 = project(cam, b.x - hw, b.h, b.z + hd), f1 = project(cam, b.x + hw, b.h, b.z + hd);
        if (f0 && f1) poly(ctx, [s3, s2, f1, f0], U.css(U.mix(wall, [0, 0, 0], 0.3), 1));
      }
      /* Lit windows with varied warmth, in frames, on the south face. */
      if (s0 && s1 && s2 && s3) {
        var cols = Math.max(1, Math.floor(b.w / 7)), rows = Math.max(1, Math.floor(b.h / 7));
        for (var r = 0; r < rows; r++) {
          for (var c = 0; c < cols; c++) {
            var lit = U.hash2(Math.floor(b.seed * 10) + c * 3, r * 5 + 1) > (0.4 - b.lit * 0.5);
            if (!lit) continue;
            var fx = (c + 0.5) / cols, fy = 0.28 + (r + 0.5) / rows * 0.6;
            var wx = s0.x + (s1.x - s0.x) * fx, wy = s0.y + (s3.y - s0.y) * fy;
            var ww = Math.max(2, Math.abs(s1.x - s0.x) / cols * 0.42);
            var wh = Math.max(2.5, Math.abs(s3.y - s0.y) / rows * 0.42);
            ctx.fillStyle = (c + r) % 3 === 0 ? 'rgba(255,196,110,0.95)' : 'rgba(255,224,150,0.95)';
            ctx.fillRect(wx - ww / 2, wy - wh / 2, ww, wh);
          }
        }
      }
    }
    /* Windsock beside the threshold: pole + flying sock. */
    var wp = project(cam, 238, 0, 128);
    if (wp) {
      var top = project(cam, 238, 11, 128);
      if (top) {
        ctx.strokeStyle = '#d8d8d0'; ctx.lineWidth = Math.max(1.5, wp.s * 0.28);
        ctx.beginPath(); ctx.moveTo(wp.x, wp.y); ctx.lineTo(top.x, top.y); ctx.stroke();
        var fl = Math.sin(time * 1.3) * 1.5;
        ctx.strokeStyle = '#ff7a3c'; ctx.lineWidth = Math.max(2, wp.s * 0.5);
        ctx.beginPath(); ctx.moveTo(top.x, top.y);
        ctx.quadraticCurveTo(top.x + 12, top.y + 2 + fl, top.x + 22, top.y + 6 + fl);
        ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, wp.s * 0.28);
        ctx.beginPath(); ctx.moveTo(top.x + 8, top.y + 1); ctx.lineTo(top.x + 8, top.y + 5); ctx.stroke();
      }
    }
  }
  /* ---- pines: layered silhouettes with trunks, varied height and lean ---- */
  function drawTrees(ctx, cam) {
    var list = [];
    for (var i = 0; i < W.TREES.length; i++) {
      var t = W.TREES[i];
      var dx = t.x - cam.x, dz = t.z - cam.z;
      var d2 = dx * dx + dz * dz;
      if (d2 > 760 * 760) continue;
      list.push({ t: t, d2: d2 });
    }
    list.sort(function (a, b) { return b.d2 - a.d2; });
    for (var j = 0; j < list.length; j++) {
      var tr = list[j].t;
      var p = project(cam, tr.x, tr.y, tr.z);
      if (!p) continue;
      var h = 16 * tr.s * p.s;
      if (h < 2) continue;
      var w = h * 0.42;
      var lean = tr.lean * h * 0.4;
      var col = fogBlend([26 + tr.seed * 2, 52 + tr.seed, 30], p.d);
      ctx.fillStyle = U.css(col, 1);
      ctx.beginPath(); ctx.moveTo(p.x + lean * 0.4, p.y - h); ctx.lineTo(p.x - w * 0.55 + lean * 0.7, p.y - h * 0.42); ctx.lineTo(p.x + w * 0.55 + lean * 0.7, p.y - h * 0.42); ctx.closePath(); ctx.fill();
      ctx.fillStyle = U.css(U.mix(col, [0, 0, 0], 0.18), 1);
      ctx.beginPath(); ctx.moveTo(p.x + lean * 0.7, p.y - h * 0.62); ctx.lineTo(p.x - w * 0.72 + lean, p.y - h * 0.08); ctx.lineTo(p.x + w * 0.72 + lean, p.y - h * 0.08); ctx.closePath(); ctx.fill();
      ctx.fillStyle = U.css(U.mix(col, [0, 0, 0], 0.35), 1);
      ctx.beginPath(); ctx.moveTo(p.x + lean, p.y - h * 0.3); ctx.lineTo(p.x - w * 0.85 + lean * 1.2, p.y + 1); ctx.lineTo(p.x + w * 0.85 + lean * 1.2, p.y + 1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(60,42,28,0.9)'; ctx.lineWidth = Math.max(1, p.s * 0.3);
      ctx.beginPath(); ctx.moveTo(p.x + lean * 1.2, p.y); ctx.lineTo(p.x + lean * 1.2, p.y + h * 0.12); ctx.stroke();
    }
  }
  /* ---- rings: glowing billboard hoops, next ring gold, others cyan ---- */
  function drawRings(ctx, cam, rings, nextIdx, time) {
    for (var i = 0; i < rings.length; i++) {
      var r = rings[i];
      var p = project(cam, r.x, r.y, r.z);
      if (!p) continue;
      var rp = F * r.r / p.d;
      if (rp < 2 || rp > 900) continue;
      var passed = i < nextIdx;
      var isNext = i === nextIdx;
      var col = passed ? [110, 220, 140] : (isNext ? [255, 196, 90] : [110, 220, 255]);
      var pulse = isNext ? 0.75 + 0.25 * Math.sin(time * 3) : 0.8;
      ctx.save();
      ctx.globalAlpha = passed ? 0.45 : 0.95;
      ctx.shadowColor = U.css(col, 0.9);
      ctx.shadowBlur = 26 * pulse;
      ctx.strokeStyle = U.css(col, 1);
      ctx.lineWidth = Math.max(2, rp * 0.10);
      ctx.beginPath(); ctx.arc(p.x, p.y, rp, 0, Math.PI * 2); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = Math.max(1, rp * 0.035);
      ctx.beginPath(); ctx.arc(p.x, p.y, rp * 0.86, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      if (isNext) {
        ctx.save();
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(20,16,10,0.72)';
        var label = r.label || ('RING ' + (i + 1));
        var tw = ctx.measureText(label).width + 18;
        ctx.fillRect(p.x - tw / 2, p.y - rp - 30, tw, 22);
        ctx.fillStyle = '#ffe1a0';
        ctx.fillText(label, p.x, p.y - rp - 15);
        ctx.restore();
      }
    }
  }
  /* ---- the hero jet: detailed 3/4 rear view, drawn in screen space ---- */
  function drawJet(ctx, cam, jet, time) {
    var p = project(cam, jet.x, jet.y, jet.z);
    if (!p) return;
    var scale = U.clamp(F * 5.5 / p.d, 30, 320);
    var cx = p.x, cy = p.y;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-jet.bank * 0.85);
    var s = scale / 100;
    ctx.scale(s, s);
    /* Engine glow + rim light. */
    softDisc(ctx, -34, 26, 26, [255, 150, 60], 0.75);
    softDisc(ctx, 34, 26, 26, [255, 150, 60], 0.75);
    softDisc(ctx, -34, 26, 12, [255, 220, 140], 0.9);
    softDisc(ctx, 34, 26, 12, [255, 220, 140], 0.9);
    /* Wings: swept, with orange winglets. */
    ctx.fillStyle = '#8b98a8';
    ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(-108, 34); ctx.lineTo(-96, 46); ctx.lineTo(0, 12); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(108, 34); ctx.lineTo(96, 46); ctx.lineTo(0, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8823c';
    ctx.beginPath(); ctx.moveTo(-108, 34); ctx.lineTo(-96, 46); ctx.lineTo(-92, 30); ctx.lineTo(-104, 20); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(108, 34); ctx.lineTo(96, 46); ctx.lineTo(92, 30); ctx.lineTo(104, 20); ctx.closePath(); ctx.fill();
    /* Tail fins. */
    ctx.fillStyle = '#7c8898';
    ctx.beginPath(); ctx.moveTo(-26, 22); ctx.lineTo(-52, -16); ctx.lineTo(-40, -20); ctx.lineTo(-14, 18); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(26, 22); ctx.lineTo(52, -16); ctx.lineTo(40, -20); ctx.lineTo(14, 18); ctx.closePath(); ctx.fill();
    /* Fuselage with panel lines and dawn rim light. */
    var fg = ctx.createLinearGradient(0, -34, 0, 40);
    fg.addColorStop(0, '#aeb9c6');
    fg.addColorStop(0.55, '#7f8b9a');
    fg.addColorStop(1, '#5d6878');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(0, -52);
    ctx.quadraticCurveTo(14, -30, 15, 0);
    ctx.quadraticCurveTo(15, 26, 8, 40);
    ctx.lineTo(-8, 40);
    ctx.quadraticCurveTo(-15, 26, -15, 0);
    ctx.quadraticCurveTo(-14, -30, 0, -52);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,36,46,0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-13, -18); ctx.quadraticCurveTo(0, -14, 13, -18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-14, 4); ctx.quadraticCurveTo(0, 8, 14, 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-12, 22); ctx.quadraticCurveTo(0, 26, 12, 22); ctx.stroke();
    /* Canopy with reflection. */
    ctx.fillStyle = '#1d2f45';
    ctx.beginPath(); ctx.ellipse(0, -26, 8.5, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(190,225,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-2.5, -31, 3, 8, -0.25, 0, Math.PI * 2); ctx.fill();
    /* Nose light + landing lights. */
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(0, -50, 2.4, 0, Math.PI * 2); ctx.fill();
    softDisc(ctx, -34, 26, 8, [255, 244, 200], 0.9);
    softDisc(ctx, 34, 26, 8, [255, 244, 200], 0.9);
    /* Warm rim light along the dawn side. */
    ctx.strokeStyle = 'rgba(255,190,120,0.85)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-14, -28); ctx.quadraticCurveTo(-15, 0, -9, 38); ctx.stroke();
    ctx.restore();
  }
  /* ---- haze veil: a soft vertical gradient only, never a rectangle edge ---- */
  function drawHazeVeil(ctx, cam) {
    var hy = horizonY(cam);
    var g = ctx.createLinearGradient(0, Math.max(0, hy - 60), 0, Math.min(VH, hy + 190));
    g.addColorStop(0, 'rgba(226,196,164,0)');
    g.addColorStop(0.55, 'rgba(226,196,164,0.20)');
    g.addColorStop(1, 'rgba(226,196,164,0.05)');
    ctx.fillStyle = g;
    ctx.fillRect(0, Math.max(0, hy - 60), VW, 260);
  }
  /* ---- one full world frame from a camera ---- */
  function drawWorld(ctx, cam, opts) {
    opts = opts || {};
    var time = opts.time || 0;
    drawSky(ctx, cam, time);
    drawRidges(ctx, cam);
    drawTerrain(ctx, cam, time);
    drawRunway(ctx, cam, time, opts.jetPos || null);
    drawTown(ctx, cam, time);
    drawTrees(ctx, cam);
    if (opts.rings) drawRings(ctx, cam, opts.rings, opts.nextRing || 0, time);
    if (opts.jet) drawJet(ctx, cam, opts.jet, time);
    drawHazeVeil(ctx, cam);
  }
  global.AuroraRender3D = {
    VW: VW, VH: VH, makeCamera: makeCamera, project: project, horizonY: horizonY,
    drawWorld: drawWorld, drawJet: drawJet, drawRings: drawRings, softDisc: softDisc, poly: poly
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* ================= part 2: HUD + the full dense cockpit ================= */
(function (global) {
  var U = global.AuroraUtil;
  var W = global.AuroraWorld;
  var R3 = global.AuroraRender3D;
  var VW = R3.VW, VH = R3.VH;

  function panel(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  function text(ctx, s, x, y, font, color, align, baseline) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = baseline || 'alphabetic';
    ctx.fillText(s, x, y);
  }
  function dial(ctx, cx, cy, r, label, value01, ticks, unit) {
    /* Round gauge: bezel, tick marks, numerals, needle, digital readout. */
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    var g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#2c3138'); g.addColorStop(1, '#101216');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#4a5058'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
    ctx.lineWidth = 1; ctx.strokeStyle = '#6a7078'; ctx.stroke();
    var a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    for (var i = 0; i <= ticks; i++) {
      var a = a0 + (a1 - a0) * i / ticks;
      var major = i % Math.max(1, Math.floor(ticks / 4)) === 0;
      var r1 = r - 5, r2 = r - (major ? 13 : 9);
      ctx.strokeStyle = '#cfd6de'; ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    var na = a0 + (a1 - a0) * U.clamp(value01, 0, 1);
    ctx.strokeStyle = '#ff5a3c'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * (r - 12), cy + Math.sin(na) * (r - 12)); ctx.stroke();
    ctx.fillStyle = '#e8ecf0';
    ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, Math.PI * 2); ctx.fill();
    text(ctx, label, cx, cy + r + 13, '700 10px system-ui, sans-serif', '#9fb2c8', 'center');
    if (unit) text(ctx, unit, cx, cy + r * 0.42, '600 9px system-ui, sans-serif', '#7e8b9c', 'center');
    ctx.restore();
  }
  function tape(ctx, x, y, w, h, value, step, unit, label, color) {
    /* Vertical tape with moving numerals. */
    ctx.save();
    panel(ctx, x, y, w, h, 6); ctx.fillStyle = '#14171c'; ctx.fill();
    ctx.strokeStyle = '#3a4048'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    var per = h / 5;
    var base = Math.floor(value / step) * step;
    for (var v = base - step * 3; v <= base + step * 3; v += step) {
      var dy = (value - v) / step * per;
      var yy = y + h / 2 - dy;
      if (yy < y + 8 || yy > y + h - 8) continue;
      ctx.strokeStyle = 'rgba(207,214,222,0.7)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + w - 12, yy); ctx.lineTo(x + w, yy); ctx.stroke();
      text(ctx, String(v), x + w - 16, yy + 3, '600 10px system-ui, sans-serif', '#cfd6de', 'right');
    }
    ctx.restore();
    ctx.fillStyle = color || '#0e2a4a';
    ctx.fillRect(x - 2, y + h / 2 - 13, w + 4, 26);
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1.5; ctx.strokeRect(x - 2, y + h / 2 - 13, w + 4, 26);
    text(ctx, String(Math.round(value)), x + w / 2, y + h / 2 + 5, '700 14px system-ui, sans-serif', '#ffffff', 'center');
    text(ctx, label + ' ' + unit, x + w / 2, y + h + 14, '700 10px system-ui, sans-serif', '#9fb2c8', 'center');
  }
  function drawCompassTape(ctx, hdgDeg) {
    var y = 12, h = 30;
    ctx.save();
    panel(ctx, 330, y, 620, h, 8);
    ctx.fillStyle = 'rgba(10,14,20,0.78)'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,170,195,0.55)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.rect(330, y, 620, h); ctx.clip();
    var cx = 640;
    var pxPerDeg = 4.2;
    for (var d = -90; d <= 90; d += 5) {
      var hd = ((Math.round(hdgDeg) + d) % 360 + 360) % 360;
      var xx = cx + d * pxPerDeg;
      var major = hd % 30 === 0;
      ctx.strokeStyle = major ? '#e8ecf0' : 'rgba(180,195,210,0.6)';
      ctx.lineWidth = major ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(xx, y + h - 6); ctx.lineTo(xx, y + h - (major ? 16 : 10)); ctx.stroke();
      if (major) {
        var lbl = hd === 0 ? 'N' : hd === 90 ? 'E' : hd === 180 ? 'S' : hd === 270 ? 'W' : String(hd / 10);
        text(ctx, lbl, xx, y + 11, '700 11px system-ui, sans-serif', '#e8ecf0', 'center');
      }
    }
    ctx.restore();
    /* Lubber line + current heading readout. */
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath(); ctx.moveTo(cx - 7, y); ctx.lineTo(cx + 7, y); ctx.lineTo(cx, y + 9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(10,14,20,0.85)';
    ctx.fillRect(cx - 26, y + h + 3, 52, 18);
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1; ctx.strokeRect(cx - 26, y + h + 3, 52, 18);
    text(ctx, String(Math.round(hdgDeg)).padStart(3, '0') + '°', cx, y + h + 16, '700 12px system-ui, sans-serif', '#ffffff', 'center');
  }
  function drawMinimap(ctx, x, y, w, h, jet, rings, nextIdx) {
    panel(ctx, x, y, w, h, 10);
    ctx.fillStyle = 'rgba(10,16,22,0.82)'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,170,195,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, 'VALLEY MAP', x + 10, y + 16, '700 10px system-ui, sans-serif', '#9fb2c8', 'left');
    var sx = function (wx) { return x + 14 + (wx + 260) / 620 * (w - 28); };
    var sz = function (wz) { return y + h - 12 - (wz + 220) / 1700 * (h - 30); };
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    /* Lake. */
    ctx.fillStyle = 'rgba(70,130,170,0.55)';
    ctx.beginPath(); ctx.ellipse(sx(-20), sz(290), (170 / 620) * (w - 28), (820 / 1700) * (h - 30) / 2, 0, 0, Math.PI * 2); ctx.fill();
    /* Runway. */
    ctx.fillStyle = '#e8e8e0';
    ctx.fillRect(sx(210) - 2, sz(700), 4, sz(100) - sz(700));
    /* Course line + rings. */
    ctx.strokeStyle = 'rgba(255,210,122,0.8)'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (var i = 0; i < rings.length; i++) {
      if (i === 0) ctx.moveTo(sx(rings[i].x), sz(rings[i].z));
      else ctx.lineTo(sx(rings[i].x), sz(rings[i].z));
    }
    ctx.stroke();
    for (var j = 0; j < rings.length; j++) {
      ctx.fillStyle = j < nextIdx ? '#6fdc8c' : (j === nextIdx ? '#ffd27a' : 'rgba(120,200,255,0.8)');
      ctx.beginPath(); ctx.arc(sx(rings[j].x), sz(rings[j].z), j === nextIdx ? 4.5 : 3, 0, Math.PI * 2); ctx.fill();
    }
    /* Jet dot + heading tick. */
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(sx(jet.x), sz(jet.z), 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sx(jet.x), sz(jet.z));
    ctx.lineTo(sx(jet.x) + Math.sin(jet.hdg) * 12, sz(jet.z) - Math.cos(jet.hdg) * 12); ctx.stroke();
    ctx.restore();
    text(ctx, 'N ↑', x + w - 22, y + 16, '700 10px system-ui, sans-serif', '#9fb2c8', 'left');
  }
  function drawHudTop(ctx, st) {
    drawCompassTape(ctx, ((U.deg(st.jet.hdg) % 360) + 360) % 360);
    /* Left cluster: mode + timer + style. */
    panel(ctx, 16, 12, 250, 62, 8);
    ctx.fillStyle = 'rgba(10,14,20,0.78)'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,170,195,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, st.modeName, 28, 32, '700 14px system-ui, sans-serif', '#ffe1a0', 'left');
    text(ctx, 'TIME ' + fmtTime(st.jet.time), 28, 52, '600 12px system-ui, sans-serif', '#dfe6ee', 'left');
    text(ctx, 'STYLE ×' + st.jet.style.toFixed(1), 28, 68, '600 12px system-ui, sans-serif', '#9fe8b0', 'left');
    /* Right cluster: ring counter + next-ring distance + points. */
    panel(ctx, 1014, 12, 250, 62, 8);
    ctx.fillStyle = 'rgba(10,14,20,0.78)'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,170,195,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    var nr = st.rings.length - st.nextIdx;
    text(ctx, 'RING ' + st.nextIdx + '/' + st.rings.length, 1252, 32, '700 14px system-ui, sans-serif', '#ffe1a0', 'right');
    text(ctx, 'NEXT ' + Math.round(st.nextDist) + ' m', 1252, 52, '600 12px system-ui, sans-serif', '#dfe6ee', 'right');
    text(ctx, 'PTS ' + st.jet.points, 1252, 68, '600 12px system-ui, sans-serif', '#9fd0ff', 'right');
    void nr;
  }
  function fmtTime(t) {
    var m = Math.floor(t / 60), s = Math.floor(t % 60);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  function drawGaugeRows(ctx, x, y, w, st) {
    /* Chase-view bottom-left gauge block: every row padded inside its panel. */
    var rows = [
      ['ALT', Math.round(st.jet.y * 3.28) + ' ft', '#dfe6ee'],
      ['SPD', Math.round(st.jet.speed * 1.94) + ' kt', '#dfe6ee'],
      ['V/S', Math.round(Math.sin(st.jet.pitch) * st.jet.speed * 197) + ' fpm', '#dfe6ee'],
      ['HDG', String(Math.round(((U.deg(st.jet.hdg) % 360) + 360) % 360)).padStart(3, '0') + '°', '#dfe6ee'],
      ['THR', Math.round(st.jet.throttle * 100) + '%', '#ffd27a'],
      ['AB', st.jet.afterburner ? 'ON' : 'OFF', st.jet.afterburner ? '#ff9a5c' : '#8b98a8'],
      ['FUEL', Math.round(st.jet.fuel) + '%', st.jet.fuel < 25 ? '#ff7a6a' : '#9fe8b0'],
      ['WIND', 'W 06 kt', '#9fd0ff']
    ];
    var h = 30 + rows.length * 24 + 14;
    panel(ctx, x, y, w, h, 10);
    ctx.fillStyle = 'rgba(10,14,20,0.82)'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,170,195,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, 'FLIGHT DATA', x + 14, y + 20, '700 10px system-ui, sans-serif', '#9fb2c8', 'left');
    for (var i = 0; i < rows.length; i++) {
      var yy = y + 30 + i * 24;
      text(ctx, rows[i][0], x + 14, yy + 12, '700 12px system-ui, sans-serif', '#9fb2c8', 'left');
      text(ctx, rows[i][1], x + w - 14, yy + 12, '700 12px system-ui, sans-serif', rows[i][2], 'right');
      if (i < rows.length - 1) {
        ctx.strokeStyle = 'rgba(150,170,195,0.16)';
        ctx.beginPath(); ctx.moveTo(x + 12, yy + 19); ctx.lineTo(x + w - 12, yy + 19); ctx.stroke();
      }
    }
    return h;
  }
  function drawRadio(ctx, line, y) {
    if (!line) return;
    ctx.font = '600 14px system-ui, sans-serif';
    var tw = ctx.measureText(line).width + 28;
    var x = (VW - tw) / 2;
    panel(ctx, x, y, tw, 30, 15);
    ctx.fillStyle = 'rgba(10,16,22,0.80)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,122,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, line, VW / 2, y + 20, '600 14px system-ui, sans-serif', '#ffe9c4', 'center');
  }
  /* ---- the cockpit: full-width dense panel, yoke, consoles, canopy ---- */
  function drawCockpit(ctx, st) {
    var jet = st.jet;
    /* Canopy tint + faint reflections over the windshield (soft, no hard edges). */
    var tint = ctx.createLinearGradient(0, 0, 0, 430);
    tint.addColorStop(0, 'rgba(140,180,220,0.05)');
    tint.addColorStop(1, 'rgba(140,180,220,0.10)');
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, VW, 432);
    ctx.save();
    ctx.globalAlpha = 0.05;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(180, 0); ctx.lineTo(330, 0); ctx.lineTo(120, 430); ctx.lineTo(30, 430); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(980, 0); ctx.lineTo(1060, 0); ctx.lineTo(900, 430); ctx.lineTo(830, 430); ctx.closePath(); ctx.fill();
    ctx.restore();
    /* Glareshield along the top of the panel. */
    var gs = ctx.createLinearGradient(0, 420, 0, 452);
    gs.addColorStop(0, '#1a1d22'); gs.addColorStop(1, '#2e333b');
    ctx.fillStyle = gs;
    ctx.fillRect(0, 420, VW, 32);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, 420, VW, 3);
    /* Main panel: full width, deep, layered. */
    var pg = ctx.createLinearGradient(0, 452, 0, 712);
    pg.addColorStop(0, '#23272e'); pg.addColorStop(0.5, '#1b1e24'); pg.addColorStop(1, '#14161a');
    ctx.fillStyle = pg;
    ctx.fillRect(0, 452, VW, 260);
    ctx.strokeStyle = '#3d434c'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, 452); ctx.lineTo(VW, 452); ctx.stroke();
    /* Rivets along the panel top edge. */
    ctx.fillStyle = '#565e68';
    for (var rv = 20; rv < VW; rv += 46) { ctx.beginPath(); ctx.arc(rv, 460, 2, 0, Math.PI * 2); ctx.fill(); }
    /* Annunciator row: small warning lights with labels. */
    var ann = [['MASTER', '#ff5a3c', true], ['OIL', '#ffb03c', false], ['GEN', '#ffb03c', false],
               ['FUEL LOW', '#ff5a3c', jet.fuel < 25], ['GEAR', '#6fdc8c', jet.gearDown || st.phase === 'landing'],
               ['STALL', '#ff5a3c', false], ['AP', '#6fdc8c', true], ['RADIO', '#6fdc8c', true]];
    for (var a = 0; a < ann.length; a++) {
      var ax = 330 + a * 76;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(ax, 470, 66, 20);
      ctx.strokeStyle = '#3d434c'; ctx.lineWidth = 1; ctx.strokeRect(ax, 470, 66, 20);
      ctx.fillStyle = ann[a][2] ? ann[a][1] : 'rgba(120,128,136,0.5)';
      ctx.beginPath(); ctx.arc(ax + 10, 480, 4, 0, Math.PI * 2); ctx.fill();
      text(ctx, ann[a][0], ax + 19, 484, '700 9px system-ui, sans-serif', '#c8d0da', 'left');
    }
    /* ---- PFD: artificial horizon + pitch ladder + bank pointer ---- */
    var px = 500, py = 500, pw = 280, ph = 138;
    panel(ctx, px, py, pw, ph, 8);
    ctx.fillStyle = '#0d1116'; ctx.fill();
    ctx.strokeStyle = '#4a5058'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.rect(px + 2, py + 2, pw - 4, ph - 4); ctx.clip();
    ctx.translate(px + pw / 2, py + ph / 2);
    ctx.rotate(-jet.bank * 0.6);
    var pitchPx = U.clamp(jet.pitch, -0.4, 0.4) * 220;
    ctx.fillStyle = '#3f7ec2';
    ctx.fillRect(-pw, -ph - pitchPx, pw * 2, ph + pitchPx);
    ctx.fillStyle = '#8a5a34';
    ctx.fillRect(-pw, -pitchPx, pw * 2, ph + pitchPx);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1;
    for (var pl = -3; pl <= 3; pl++) {
      if (pl === 0) continue;
      var ly = -pitchPx + pl * 18;
      ctx.beginPath(); ctx.moveTo(-26, ly); ctx.lineTo(26, ly); ctx.stroke();
      text(ctx, String(Math.abs(pl) * 10), -34, ly + 3, '600 9px system-ui, sans-serif', '#fff', 'right');
      text(ctx, String(Math.abs(pl) * 10), 34, ly + 3, '600 9px system-ui, sans-serif', '#fff', 'left');
    }
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-pw, -pitchPx); ctx.lineTo(pw, -pitchPx); ctx.stroke();
    ctx.restore();
    /* Bank-angle pointer + fixed wings symbol + flight-path marker. */
    ctx.save();
    ctx.translate(px + pw / 2, py + ph / 2);
    ctx.rotate(-jet.bank * 0.6);
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath(); ctx.moveTo(0, -ph / 2 + 8); ctx.lineTo(-7, -ph / 2 + 20); ctx.lineTo(7, -ph / 2 + 20); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(px + pw / 2 - 34, py + ph / 2); ctx.lineTo(px + pw / 2 - 10, py + ph / 2);
    ctx.moveTo(px + pw / 2 + 10, py + ph / 2); ctx.lineTo(px + pw / 2 + 34, py + ph / 2); ctx.stroke();
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath(); ctx.arc(px + pw / 2, py + ph / 2, 3, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6fe8a0'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(px + pw / 2 + jet.bank * 26, py + ph / 2 - jet.pitch * 60, 7, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px + pw / 2 + jet.bank * 26 - 11, py + ph / 2 - jet.pitch * 60);
    ctx.lineTo(px + pw / 2 + jet.bank * 26 + 11, py + ph / 2 - jet.pitch * 60);
    ctx.moveTo(px + pw / 2 + jet.bank * 26, py + ph / 2 - jet.pitch * 60 - 11);
    ctx.lineTo(px + pw / 2 + jet.bank * 26, py + ph / 2 - jet.pitch * 60 + 11);
    ctx.stroke();
    text(ctx, 'PFD', px + 10, py + 16, '700 9px system-ui, sans-serif', '#9fb2c8', 'left');
    /* Airspeed tape (left of PFD) + altitude tape (right). */
    tape(ctx, 436, 500, 52, 138, jet.speed * 1.94, 20, 'kt', 'IAS', '#0e2a4a');
    tape(ctx, 792, 500, 52, 138, jet.y * 3.28, 100, 'ft', 'ALT', '#0e2a4a');
    /* VSI dial + heading compass rose. */
    dial(ctx, 902, 548, 40, 'V/S', U.clamp(0.5 + Math.sin(jet.pitch) * 1.2, 0, 1), 8, Math.round(Math.sin(jet.pitch) * jet.speed * 197) + '');
    (function () {
      var cx = 902, cy = 616, r = 34;
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#14171c'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = '#4a5058'; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
      ctx.lineWidth = 1; ctx.strokeStyle = '#6a7078'; ctx.stroke();
      var hdg = ((U.deg(jet.hdg) % 360) + 360) % 360;
      for (var d = 0; d < 360; d += 10) {
        var a = U.rad(d - hdg - 90);
        var major = d % 90 === 0;
        ctx.strokeStyle = major ? '#e8ecf0' : 'rgba(180,195,210,0.6)';
        ctx.lineWidth = major ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
        ctx.lineTo(cx + Math.cos(a) * (r - (major ? 12 : 8)), cy + Math.sin(a) * (r - (major ? 12 : 8)));
        ctx.stroke();
        if (major) {
          var lbl = d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : 'W';
          text(ctx, lbl, cx + Math.cos(a) * (r - 20), cy + Math.sin(a) * (r - 20) + 3, '700 9px system-ui, sans-serif', '#e8ecf0', 'center');
        }
      }
      ctx.fillStyle = '#ffd27a';
      ctx.beginPath(); ctx.moveTo(cx - 5, cy - r - 2); ctx.lineTo(cx + 5, cy - r - 2); ctx.lineTo(cx, cy - r + 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8ecf0';
      ctx.beginPath(); ctx.moveTo(cx, cy - 8); ctx.lineTo(cx + 5, cy + 6); ctx.lineTo(cx - 5, cy + 6); ctx.closePath(); ctx.fill();
      text(ctx, 'HDG', cx, cy + r + 12, '700 10px system-ui, sans-serif', '#9fb2c8', 'center');
      ctx.restore();
    })();
    /* Turn coordinator with slip ball. */
    (function () {
      var cx = 240, cy = 540;
      panel(ctx, cx - 62, cy - 42, 124, 84, 8);
      ctx.fillStyle = '#14171c'; ctx.fill();
      ctx.strokeStyle = '#4a5058'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.save();
      ctx.translate(cx, cy - 6);
      ctx.rotate(-jet.bank * 0.5);
      ctx.fillStyle = '#e8ecf0';
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(4, 2); ctx.lineTo(-4, 2); ctx.closePath(); ctx.fill();
      ctx.fillRect(-22, -2, 44, 3);
      ctx.restore();
      ctx.strokeStyle = '#6a7078'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx - 26, cy + 22); ctx.lineTo(cx + 26, cy + 22); ctx.stroke();
      ctx.fillStyle = '#1a1d22';
      ctx.beginPath(); ctx.arc(cx, cy + 22, 9, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#4a5058'; ctx.stroke();
      ctx.fillStyle = '#ffd27a';
      ctx.beginPath(); ctx.arc(cx + U.clamp(jet.bank, -1, 1) * 14, cy + 22, 5, 0, Math.PI * 2); ctx.fill();
      text(ctx, 'TURN', cx, cy + 40, '700 10px system-ui, sans-serif', '#9fb2c8', 'center');
    })();
    /* Engine dials: RPM, EGT, fuel flow. */
    dial(ctx, 350, 606, 30, 'RPM', 0.35 + jet.throttle * 0.6, 8, Math.round(62 + jet.throttle * 34) + '%');
    dial(ctx, 420, 606, 30, 'EGT', 0.4 + jet.throttle * 0.45, 8, Math.round(540 + jet.throttle * 210) + '°');
    dial(ctx, 350, 660, 26, 'FF', 0.25 + jet.throttle * 0.55, 8, Math.round(180 + jet.throttle * 320) + '');
    dial(ctx, 420, 660, 26, 'OIL', 0.62, 8, '58 psi');
    /* Fuel gauge + throttle quadrant. */
    (function () {
      var x = 980, y = 500, w = 120, h = 62;
      panel(ctx, x, y, w, h, 8);
      ctx.fillStyle = '#14171c'; ctx.fill();
      ctx.strokeStyle = '#4a5058'; ctx.lineWidth = 1.5; ctx.stroke();
      text(ctx, 'FUEL', x + 10, y + 16, '700 10px system-ui, sans-serif', '#9fb2c8', 'left');
      text(ctx, Math.round(jet.fuel) + '%', x + w - 10, y + 16, '700 12px system-ui, sans-serif', jet.fuel < 25 ? '#ff7a6a' : '#9fe8b0', 'right');
      ctx.fillStyle = '#22262c';
      ctx.fillRect(x + 10, y + 26, w - 20, 12);
      ctx.fillStyle = jet.fuel < 25 ? '#ff5a3c' : '#6fdc8c';
      ctx.fillRect(x + 10, y + 26, (w - 20) * jet.fuel / 100, 12);
      ctx.strokeStyle = '#4a5058'; ctx.strokeRect(x + 10, y + 26, w - 20, 12);
      text(ctx, 'RANGE ' + Math.round(jet.fuel * 2.4) + ' nm', x + 10, y + 54, '600 10px system-ui, sans-serif', '#7e8b9c', 'left');
    })();
    (function () {
      var x = 980, y = 574, w = 120, h = 76;
      panel(ctx, x, y, w, h, 8);
      ctx.fillStyle = '#1a1d22'; ctx.fill();
      ctx.strokeStyle = '#4a5058'; ctx.lineWidth = 1.5; ctx.stroke();
      text(ctx, 'THROTTLE', x + 10, y + 15, '700 10px system-ui, sans-serif', '#9fb2c8', 'left');
      for (var l = 0; l < 2; l++) {
        var lx = x + 34 + l * 44;
        ctx.strokeStyle = '#565e68'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(lx, y + 22); ctx.lineTo(lx, y + 62); ctx.stroke();
        for (var dd = 0; dd < 4; dd++) {
          ctx.strokeStyle = '#3d434c'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(lx - 6, y + 24 + dd * 12); ctx.lineTo(lx + 6, y + 24 + dd * 12); ctx.stroke();
        }
        var ly = y + 60 - jet.throttle * 36 - l * 4;
        ctx.fillStyle = l === 0 ? '#c8a24a' : '#8b98a8';
        ctx.fillRect(lx - 8, ly - 4, 16, 9);
        ctx.strokeStyle = '#22262c'; ctx.lineWidth = 1; ctx.strokeRect(lx - 8, ly - 4, 16, 9);
      }
      text(ctx, 'FLAP', x + w - 8, y + 34, '700 9px system-ui, sans-serif', '#7e8b9c', 'right');
    })();
    /* Flap + gear indicator lights, padded inside the panel. */
    (function () {
      var x = 180, y = 606, w = 130, h = 44;
      panel(ctx, x, y, w, h, 8);
      ctx.fillStyle = '#14171c'; ctx.fill();
      ctx.strokeStyle = '#4a5058'; ctx.lineWidth = 1.5; ctx.stroke();
      var items = [['GEAR', jet.gearDown || st.phase === 'landing', '#6fdc8c'], ['FLAP', true, '#ffb03c'], ['LDG LT', true, '#ffd27a']];
      for (var i = 0; i < items.length; i++) {
        var ix = x + 14 + i * 40;
        ctx.fillStyle = items[i][1] ? items[i][2] : 'rgba(120,128,136,0.4)';
        ctx.beginPath(); ctx.arc(ix, y + 14, 5, 0, Math.PI * 2); ctx.fill();
        text(ctx, items[i][0], ix, y + 34, '700 8px system-ui, sans-serif', '#c8d0da', 'center');
      }
    })();
    /* Yoke: column + grip with buttons and trim switch, soft shadow on panel. */
    (function () {
      var cx = 640, top = 640;
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(cx + 8, 712, 52, 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      var yg = ctx.createLinearGradient(cx - 14, top, cx + 14, top);
      yg.addColorStop(0, '#3a3f46'); yg.addColorStop(0.5, '#565e68'); yg.addColorStop(1, '#2c3138');
      ctx.fillStyle = yg;
      ctx.beginPath();
      ctx.moveTo(cx - 13, top + 4); ctx.lineTo(cx - 9, 700); ctx.lineTo(cx + 9, 700); ctx.lineTo(cx + 13, top + 4);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#22262c'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#23272e';
      ctx.beginPath(); ctx.roundRect(cx - 46, top - 16, 92, 26, 10); ctx.fill();
      ctx.strokeStyle = '#4a5058'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#ff5a3c';
      ctx.beginPath(); ctx.arc(cx - 26, top - 3, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6fdc8c';
      ctx.beginPath(); ctx.arc(cx + 26, top - 3, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c8d0da';
      ctx.fillRect(cx - 3, top - 12, 6, 12);
      text(ctx, 'TRIM', cx, top + 24, '700 8px system-ui, sans-serif', '#7e8b9c', 'center');
    })();
    /* Side consoles: dense rows of labelled toggles, knobs, breakers. */
    function consolePanel(x, w, labels) {
      var y = 470, h = 232;
      var cg = ctx.createLinearGradient(x, y, x + w, y);
      cg.addColorStop(0, '#1e2126'); cg.addColorStop(1, '#17191d');
      ctx.fillStyle = cg;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#3d434c'; ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      for (var r = 0; r < 4; r++) {
        var ry = y + 18 + r * 42;
        for (var c = 0; c < 3; c++) {
          var sx = x + 16 + c * ((w - 32) / 3);
          ctx.fillStyle = '#0e1013';
          ctx.fillRect(sx, ry, 12, 20);
          ctx.strokeStyle = '#565e68'; ctx.lineWidth = 1; ctx.strokeRect(sx, ry, 12, 20);
          ctx.fillStyle = (r + c) % 2 === 0 ? '#c8d0da' : '#8b98a8';
          ctx.fillRect(sx + 2, ry + (r % 2 === 0 ? 2 : 10), 8, 8);
          text(ctx, labels[r * 3 + c], sx + 6, ry + 32, '600 8px system-ui, sans-serif', '#7e8b9c', 'center');
        }
      }
      /* Rotary knobs row. */
      for (var k = 0; k < 3; k++) {
        var kx = x + 22 + k * ((w - 44) / 2);
        ctx.fillStyle = '#2c3138';
        ctx.beginPath(); ctx.arc(kx, y + 196, 9, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#565e68'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(kx, y + 196);
        ctx.lineTo(kx + Math.cos(-0.9 + k * 0.9) * 7, y + 196 + Math.sin(-0.9 + k * 0.9) * 7); ctx.stroke();
      }
      /* Circuit-breaker row. */
      for (var b = 0; b < 8; b++) {
        ctx.fillStyle = b % 3 === 0 ? '#ff5a3c' : '#c8d0da';
        ctx.beginPath(); ctx.arc(x + 14 + b * ((w - 28) / 7), y + 220, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    consolePanel(0, 168, ['NAV', 'BCN', 'LDG', 'PITOT', 'FUEL P', 'IGN', 'RADIO', 'XPNDR', 'APU', 'HYD', 'ELEC', 'OXY']);
    consolePanel(1112, 168, ['COM1', 'COM2', 'NAV1', 'NAV2', 'DME', 'ADF', 'GPS', 'MKR', 'ELT', 'TCAS', 'WX', 'AUX']);
    /* Canopy frame: side pillars with rivets, centre post, top rail. */
    ctx.fillStyle = '#22262c';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(66, 0); ctx.lineTo(150, 432); ctx.lineTo(96, 432); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(VW, 0); ctx.lineTo(VW - 66, 0); ctx.lineTo(VW - 150, 432); ctx.lineTo(VW - 96, 432); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2c3138';
    ctx.fillRect(636, 70, 8, 354);
    ctx.fillStyle = '#1a1d22';
    ctx.fillRect(0, 0, VW, 10);
    ctx.fillStyle = '#565e68';
    for (var pr = 0; pr < 7; pr++) {
      var py2 = 30 + pr * 58;
      ctx.beginPath(); ctx.arc(52 - pr * 3, py2, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(VW - 52 + pr * 3, py2, 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(640, 70, 2, 354);
  }
  global.AuroraRenderUI = {
    drawHudTop: drawHudTop, drawGaugeRows: drawGaugeRows, drawMinimap: drawMinimap,
    drawRadio: drawRadio, drawCockpit: drawCockpit, fmtTime: fmtTime, text: text, panel: panel
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* ================= part 3: title, briefing, pause, results, help ================= */
(function (global) {
  var U = global.AuroraUtil;
  var W = global.AuroraWorld;
  var R3 = global.AuroraRender3D;
  var UI = global.AuroraRenderUI;
  var VW = R3.VW, VH = R3.VH;

  function text(ctx, s, x, y, font, color, align, baseline) { UI.text(ctx, s, x, y, font, color, align, baseline); }
  function panel(ctx, x, y, w, h, r) { UI.panel(ctx, x, y, w, h, r); }

  /* ---- dense title screen: layered sky, mountains, lake, town, big jet, crew, full menu ---- */
  function drawTitle(ctx, st, time) {
    /* Layered dawn sky. */
    var g = ctx.createLinearGradient(0, 0, 0, VH);
    g.addColorStop(0, '#232c52'); g.addColorStop(0.38, '#6d5a86');
    g.addColorStop(0.62, '#c97a63'); g.addColorStop(0.78, '#f0ac72'); g.addColorStop(1, '#f7cf96');
    ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
    /* Low sun + glow + soft god-ray shafts. */
    var sunX = 930, sunY = 268;
    R3.softDisc(ctx, sunX, sunY, 220, [255, 196, 120], 0.5);
    R3.softDisc(ctx, sunX, sunY, 95, [255, 226, 165], 0.8);
    ctx.fillStyle = '#fff3cf';
    ctx.beginPath(); ctx.arc(sunX, sunY, 27, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.globalAlpha = 0.09; ctx.fillStyle = '#ffe9b0';
    for (var i = 0; i < 5; i++) {
      var a = -0.7 + i * 0.36;
      ctx.beginPath(); ctx.moveTo(sunX, sunY);
      ctx.lineTo(sunX + Math.sin(a) * 800, sunY + Math.cos(a) * 800);
      ctx.lineTo(sunX + Math.sin(a + 0.09) * 800, sunY + Math.cos(a + 0.09) * 800);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    /* Cloud puffs at different depths. */
    var clouds = [[210, 120, 150, 0.35], [480, 84, 110, 0.28], [760, 130, 170, 0.32], [1120, 96, 130, 0.3], [330, 190, 90, 0.22], [1050, 200, 100, 0.24]];
    for (var c = 0; c < clouds.length; c++) {
      var cl = clouds[c];
      R3.softDisc(ctx, cl[0], cl[1], cl[2] * 0.55, [255, 216, 192], cl[3]);
      R3.softDisc(ctx, cl[0] + cl[2] * 0.35, cl[1] - 6, cl[2] * 0.6, [255, 224, 204], cl[3]);
      R3.softDisc(ctx, cl[0] - cl[2] * 0.3, cl[1] + 8, cl[2] * 0.45, [240, 192, 180], cl[3] * 0.9);
    }
    /* Birds. */
    ctx.strokeStyle = 'rgba(40,32,52,0.8)'; ctx.lineWidth = 1.6;
    for (var b = 0; b < 6; b++) {
      var bx = 150 + b * 150 + Math.sin(time * 0.1 + b) * 10, by = 70 + (b % 3) * 24;
      ctx.beginPath(); ctx.moveTo(bx - 6, by); ctx.quadraticCurveTo(bx - 2, by - 4, bx, by);
      ctx.quadraticCurveTo(bx + 2, by - 4, bx + 6, by); ctx.stroke();
    }
    /* Three mountain depth layers: far peaks in haze, mid blue ridge, near dark pine ridge. */
    function ridge(baseY, amp, col, seed, jag) {
      ctx.beginPath(); ctx.moveTo(-4, VH); ctx.lineTo(-4, baseY);
      for (var x = 0; x <= VW; x += 14) {
        var wx = (x / VW - 0.5) * 3.0 + seed;
        var y = baseY - (U.fbm(wx * 1.3, seed * 3.3) * 0.5 + 0.5) * amp - U.vnoise(wx * jag, seed) * amp * 0.3;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(VW + 4, baseY); ctx.lineTo(VW + 4, VH); ctx.closePath();
      ctx.fillStyle = U.css(col, 1); ctx.fill();
    }
    ridge(330, 150, [168, 156, 184], 2.2, 6);
    ridge(360, 120, [118, 112, 146], 5.7, 8);
    ridge(392, 92, [52, 58, 74], 9.3, 11);
    /* Snow edges sitting ON the far peaks, computed from the same ridge line. */
    ctx.fillStyle = 'rgba(238,240,246,0.9)';
    for (var s = 0; s < 7; s++) {
      var sx = 90 + s * 180;
      var wx = (sx / VW - 0.5) * 3.0 + 2.2;
      var sy = 330 - (U.fbm(wx * 1.3, 2.2 * 3.3) * 0.5 + 0.5) * 150 - U.vnoise(wx * 6, 2.2) * 150 * 0.3;
      ctx.beginPath(); ctx.moveTo(sx - 24, sy + 16); ctx.lineTo(sx, sy - 8); ctx.lineTo(sx + 24, sy + 16);
      ctx.lineTo(sx + 11, sy + 9); ctx.lineTo(sx, sy + 18); ctx.lineTo(sx - 11, sy + 9); ctx.closePath(); ctx.fill();
    }
    /* Mirror lake with sun-glitter path + shore foam. */
    var lg = ctx.createLinearGradient(0, 400, 0, 510);
    lg.addColorStop(0, '#7d9db8'); lg.addColorStop(0.5, '#5b84a8'); lg.addColorStop(1, '#41688a');
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.ellipse(300, 452, 380, 52, 0, 0, Math.PI * 2); ctx.fill();
    /* Sun-glitter path: a soft radial glow, no hard edges. */
    var gg = ctx.createRadialGradient(430, 460, 4, 430, 460, 150);
    gg.addColorStop(0, 'rgba(255,222,150,0.75)');
    gg.addColorStop(0.6, 'rgba(255,222,150,0.28)');
    gg.addColorStop(1, 'rgba(255,222,150,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.ellipse(430, 460, 150, 42, -0.12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.5;
    for (var rip = 0; rip < 5; rip++) {
      var rx = 150 + rip * 110 + Math.sin(time * 0.8 + rip * 2) * 8;
      ctx.beginPath(); ctx.ellipse(rx, 440 + (rip % 3) * 16, 30, 3, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(240,246,240,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(300, 452, 380, 52, 0, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    /* River glinting into the lake. */
    ctx.strokeStyle = 'rgba(150,190,220,0.9)'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(1180, 400); ctx.quadraticCurveTo(1060, 430, 980, 470); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,230,170,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(1180, 400); ctx.quadraticCurveTo(1060, 430, 980, 470); ctx.stroke();
    /* Pine forest climbing the ridges. */
    for (var t = 0; t < 90; t++) {
      var tx = (t * 97) % 1280, ty = 372 + ((t * 53) % 46);
      var th = 12 + ((t * 29) % 14);
      ctx.fillStyle = t % 3 === 0 ? '#22392a' : '#2c4a34';
      ctx.beginPath(); ctx.moveTo(tx, ty - th); ctx.lineTo(tx - th * 0.32, ty); ctx.lineTo(tx + th * 0.32, ty); ctx.closePath(); ctx.fill();
    }
    /* Airstrip town: pitched roofs, varied heights, lit windows. */
    var town = [[1120, 430, 46, 30, 20], [1170, 438, 38, 26, 15], [1075, 440, 34, 24, 26], [1215, 442, 30, 22, 12], [1100, 452, 28, 20, 18]];
    for (var bi = 0; bi < town.length; bi++) {
      var bd = town[bi];
      ctx.fillStyle = ['#c4b49a', '#b09a80', '#cbb89e'][bi % 3];
      ctx.fillRect(bd[0], bd[1] - bd[3], bd[2], bd[3]);
      ctx.fillStyle = ['#7a3c2c', '#5e4a38', '#8c5230'][bi % 3];
      ctx.beginPath(); ctx.moveTo(bd[0] - 2, bd[1] - bd[3]); ctx.lineTo(bd[0] + bd[2] / 2, bd[1] - bd[3] - 12); ctx.lineTo(bd[0] + bd[2] + 2, bd[1] - bd[3]); ctx.closePath(); ctx.fill();
      for (var wn = 0; wn < 3; wn++) {
        ctx.fillStyle = (bi + wn) % 2 === 0 ? 'rgba(255,205,120,0.95)' : 'rgba(255,230,160,0.9)';
        ctx.fillRect(bd[0] + 6 + wn * (bd[2] - 12) / 2, bd[1] - bd[3] + 8, 5, 7);
      }
    }
    /* Runway strip with glowing edge lights + windsock. */
    ctx.fillStyle = '#3d3f45';
    ctx.beginPath(); ctx.moveTo(480, 528); ctx.lineTo(1280, 482); ctx.lineTo(1280, 510); ctx.lineTo(480, 556); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e8e8e0'; ctx.lineWidth = 2;
    ctx.setLineDash([14, 12]);
    ctx.beginPath(); ctx.moveTo(480, 542); ctx.lineTo(1280, 496); ctx.stroke();
    ctx.setLineDash([]);
    for (var el = 0; el < 12; el++) {
      var ex = 500 + el * 62, ey = 524 - el * 3.2;
      R3.softDisc(ctx, ex, ey, 7, [255, 244, 214], 0.6);
      ctx.fillStyle = '#fff2cf'; ctx.beginPath(); ctx.arc(ex, ey, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#d8d8d0'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(540, 505); ctx.lineTo(540, 472); ctx.stroke();
    ctx.strokeStyle = '#ff7a3c'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(540, 472); ctx.quadraticCurveTo(552, 474 + Math.sin(time * 1.2) * 2, 564, 478); ctx.stroke();
    /* ---- the big parked jet, side profile parked on the runway ---- */
    (function () {
      var jx = 800, jy = 512;
      ctx.save(); ctx.translate(jx, jy); ctx.rotate(-0.06);
      ctx.fillStyle = 'rgba(10,12,16,0.35)';
      ctx.beginPath(); ctx.ellipse(0, 26, 130, 8, 0, 0, Math.PI * 2); ctx.fill();
      R3.softDisc(ctx, -104, 2, 22, [255, 150, 60], 0.7);
      R3.softDisc(ctx, -104, 2, 10, [255, 220, 140], 0.9);
      ctx.fillStyle = '#8b98a8';
      ctx.beginPath(); ctx.moveTo(-30, 4); ctx.lineTo(28, 2); ctx.lineTo(52, 30); ctx.lineTo(30, 32); ctx.lineTo(-8, 12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8823c';
      ctx.beginPath(); ctx.moveTo(52, 30); ctx.lineTo(30, 32); ctx.lineTo(36, 22); ctx.lineTo(54, 20); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7c8898';
      ctx.beginPath(); ctx.moveTo(-96, -2); ctx.lineTo(-118, -34); ctx.lineTo(-104, -36); ctx.lineTo(-82, -4); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-100, 2); ctx.lineTo(-128, 12); ctx.lineTo(-118, 18); ctx.lineTo(-96, 8); ctx.closePath(); ctx.fill();
      var fg = ctx.createLinearGradient(0, -16, 0, 14);
      fg.addColorStop(0, '#b3becb'); fg.addColorStop(0.55, '#828e9d'); fg.addColorStop(1, '#5d6878');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-112, -2);
      ctx.quadraticCurveTo(-100, -14, -40, -15);
      ctx.quadraticCurveTo(40, -16, 96, -8);
      ctx.quadraticCurveTo(118, -4, 116, 2);
      ctx.quadraticCurveTo(100, 10, 40, 12);
      ctx.quadraticCurveTo(-60, 13, -104, 8);
      ctx.quadraticCurveTo(-114, 5, -112, -2);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(30,36,46,0.55)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-58, -14); ctx.quadraticCurveTo(-56, -2, -58, 11); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, -15); ctx.quadraticCurveTo(10, -2, 8, 12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(62, -13); ctx.quadraticCurveTo(64, -2, 62, 10); ctx.stroke();
      ctx.fillStyle = '#1d2f45';
      ctx.beginPath(); ctx.ellipse(52, -14, 20, 9, -0.12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(190,225,255,0.8)';
      ctx.beginPath(); ctx.ellipse(46, -17, 8, 4, -0.12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff6d8';
      ctx.beginPath(); ctx.arc(114, -2, 2.4, 0, Math.PI * 2); ctx.fill();
      R3.softDisc(ctx, 150, 14, 30, [255, 240, 190], 0.28);
      ctx.strokeStyle = 'rgba(255,190,120,0.9)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-100, -13); ctx.quadraticCurveTo(0, -16, 96, -8); ctx.stroke();
      ctx.strokeStyle = '#2c3138'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(72, 11); ctx.lineTo(72, 22); ctx.moveTo(-72, 11); ctx.lineTo(-72, 22); ctx.stroke();
      ctx.fillStyle = '#1a1d22';
      ctx.beginPath(); ctx.arc(72, 24, 4.5, 0, Math.PI * 2); ctx.arc(-72, 24, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    })();
    /* Ground crew: marshaller with lit batons ahead of the nose + fuel truck. */
    (function () {
      var mx = 968, my = 516;
      ctx.strokeStyle = '#2c3138'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(mx, my - 30); ctx.lineTo(mx, my); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mx, my - 30); ctx.lineTo(mx - 12, my - 14); ctx.moveTo(mx, my - 30); ctx.lineTo(mx + 12, my - 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx - 9, my + 24); ctx.moveTo(mx, my); ctx.lineTo(mx + 9, my + 24); ctx.stroke();
      ctx.fillStyle = '#ff8c2e';
      ctx.beginPath(); ctx.arc(mx, my - 37, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8e8e0';
      ctx.fillRect(mx - 14, my - 26, 28, 14);
      R3.softDisc(ctx, mx - 17, my - 16, 9, [255, 120, 60], 0.9);
      R3.softDisc(ctx, mx + 17, my - 16, 9, [255, 120, 60], 0.9);
      /* Fuel truck by the tail. */
      ctx.fillStyle = '#c8ccd2';
      ctx.fillRect(560, 512, 84, 24);
      ctx.fillStyle = '#e8823c';
      ctx.fillRect(644, 516, 22, 20);
      ctx.fillStyle = '#22262c';
      ctx.beginPath(); ctx.arc(578, 538, 8, 0, Math.PI * 2); ctx.arc(626, 538, 8, 0, Math.PI * 2); ctx.arc(656, 538, 7, 0, Math.PI * 2); ctx.fill();
      text(ctx, 'FUEL', 602, 528, '700 11px system-ui, sans-serif', '#7a3c2c', 'center');
    })();
    /* ---- title treatment ---- */
    ctx.save();
    ctx.shadowColor = 'rgba(20,16,40,0.65)'; ctx.shadowBlur = 18;
    text(ctx, 'AURORA RIDGE', 640, 96, '800 64px system-ui, sans-serif', '#fff2d8', 'center');
    ctx.restore();
    text(ctx, 'Dawn Valley Ring Run — Ten Rings Over the Mirror Lake', 640, 128, '600 17px system-ui, sans-serif', '#ffe9c4', 'center');
    text(ctx, 'First light over the valley. Ten rings, one runway, and a sky that remembers every smooth turn.', 640, 152, 'italic 600 14px system-ui, sans-serif', '#f4e6d2', 'center');
    /* Pilot line. */
    text(ctx, 'PILOT RANI “DAWN” KUSUMA  ·  TOWER ON THE RADIO  ·  PAK IDRUS RIDING ALONG', 640, 178, '700 11px system-ui, sans-serif', '#cfe0ee', 'center');
    /* ---- three run-mode cards ---- */
    var cards = [
      { k: '1', name: 'DAWN RUN', desc: 'The full course — 10 glowing rings through the valley, then land on runway 09.', best: st.best.dawn, tag: '10 RINGS · LANDING' },
      { k: '2', name: 'LAKE CIRCUIT', desc: 'A short low loop — 5 rings skimming the mirror lake at first light.', best: st.best.lake, tag: '5 RINGS · LOW & FAST' },
      { k: '3', name: 'FREE FLIGHT', desc: 'No timer, no rings. Explore the valley, the lake and the ridges at dawn.', best: st.best.free, tag: 'NO TIMER · EXPLORE' }
    ];
    for (var ci = 0; ci < 3; ci++) {
      var cx = 96 + ci * 376, cy = 560, cw = 352, ch = 108;
      panel(ctx, cx, cy, cw, ch, 12);
      ctx.fillStyle = ci === st.selected ? 'rgba(38,44,58,0.94)' : 'rgba(14,18,26,0.88)';
      ctx.fill();
      ctx.strokeStyle = ci === st.selected ? '#ffd27a' : 'rgba(150,170,195,0.5)';
      ctx.lineWidth = ci === st.selected ? 2.5 : 1.2;
      ctx.stroke();
      ctx.fillStyle = ci === st.selected ? '#ffd27a' : '#3a4048';
      ctx.beginPath(); ctx.arc(cx + 24, cy + 24, 13, 0, Math.PI * 2); ctx.fill();
      text(ctx, cards[ci].k, cx + 24, cy + 29, '800 14px system-ui, sans-serif', ci === st.selected ? '#1a1d22' : '#c8d0da', 'center');
      text(ctx, cards[ci].name, cx + 46, cy + 29, '800 17px system-ui, sans-serif', '#ffe1a0', 'left');
      text(ctx, cards[ci].tag, cx + cw - 14, cy + 29, '700 10px system-ui, sans-serif', '#9fd0ff', 'right');
      /* Description wrapped on two lines, padded inside the card. */
      var words = cards[ci].desc.split(' ');
      var line1 = '', line2 = '', li = 0;
      ctx.font = '600 12px system-ui, sans-serif';
      while (li < words.length) {
        var trial = (line1 ? line1 + ' ' : '') + words[li];
        if (ctx.measureText(trial).width > cw - 30 && line1) break;
        line1 = trial; li++;
      }
      while (li < words.length) { line2 += (line2 ? ' ' : '') + words[li]; li++; }
      text(ctx, line1, cx + 14, cy + 56, '600 12px system-ui, sans-serif', '#dfe6ee', 'left');
      text(ctx, line2, cx + 14, cy + 74, '600 12px system-ui, sans-serif', '#dfe6ee', 'left');
      var badge = cards[ci].best ? 'BEST GRADE ' + cards[ci].best : 'NOT FLOWN YET';
      ctx.fillStyle = cards[ci].best ? 'rgba(111,220,140,0.18)' : 'rgba(150,170,195,0.14)';
      ctx.fillRect(cx + 14, cy + 84, ctx.measureText(badge).width + 16, 16);
      text(ctx, badge, cx + 22, cy + 96, '700 10px system-ui, sans-serif', cards[ci].best ? '#9fe8b0' : '#9fb2c8', 'left');
      text(ctx, 'PRESS ' + cards[ci].k, cx + cw - 14, cy + 96, '700 10px system-ui, sans-serif', '#ffd27a', 'right');
    }
    /* Controls strip + footer. */
    panel(ctx, 96, 682, 1088, 26, 8);
    ctx.fillStyle = 'rgba(10,14,20,0.8)'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,170,195,0.4)'; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, 'ARROWS / WASD steer   ·   W/S throttle   ·   SHIFT afterburner   ·   V camera   ·   P pause   ·   M mute   ·   H help', 640, 700, '600 12px system-ui, sans-serif', '#dfe6ee', 'center');
  }
  /* ---- briefing: route map of the valley with the ring course ---- */
  function drawBriefing(ctx, st) {
    ctx.fillStyle = 'rgba(8,10,16,0.72)'; ctx.fillRect(0, 0, VW, VH);
    panel(ctx, 240, 60, 800, 600, 14);
    ctx.fillStyle = '#12161e'; ctx.fill();
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, 'BRIEFING — ' + st.modeName, 640, 104, '800 26px system-ui, sans-serif', '#ffe1a0', 'center');
    text(ctx, 'Pilot Rani “Dawn” Kusuma · Aurora Ridge airstrip · first light', 640, 130, '600 13px system-ui, sans-serif', '#cfe0ee', 'center');
    /* Route map. */
    var mx = 300, my = 160, mw = 680, mh = 300;
    panel(ctx, mx, my, mw, mh, 10);
    ctx.fillStyle = '#1a2430'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,170,195,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    var sx = function (wx) { return mx + 20 + (wx + 260) / 620 * (mw - 40); };
    var sz = function (wz) { return my + mh - 16 - (wz + 220) / 1700 * (mh - 32); };
    ctx.fillStyle = 'rgba(70,130,170,0.6)';
    ctx.beginPath(); ctx.ellipse(sx(-20), sz(290), 70, 110, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8e8e0';
    ctx.fillRect(sx(210) - 2, sz(700), 4, sz(100) - sz(700));
    text(ctx, 'RUNWAY 09', sx(210) + 10, sz(400), '700 10px system-ui, sans-serif', '#e8e8e0', 'left');
    text(ctx, 'MIRROR LAKE', sx(-20), sz(290), '700 10px system-ui, sans-serif', '#bcd8ea', 'center');
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (var i = 0; i < st.rings.length; i++) {
      if (i === 0) ctx.moveTo(sx(st.rings[i].x), sz(st.rings[i].z));
      else ctx.lineTo(sx(st.rings[i].x), sz(st.rings[i].z));
    }
    ctx.stroke();
    for (var j = 0; j < st.rings.length; j++) {
      ctx.fillStyle = '#ffd27a';
      ctx.beginPath(); ctx.arc(sx(st.rings[j].x), sz(st.rings[j].z), 9, 0, Math.PI * 2); ctx.fill();
      text(ctx, String(j + 1), sx(st.rings[j].x), sz(st.rings[j].z) + 3, '800 10px system-ui, sans-serif', '#1a1d22', 'center');
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(sx(0), sz(-140), 5, 0, Math.PI * 2); ctx.fill();
    text(ctx, 'START', sx(0) + 10, sz(-140) + 3, '700 10px system-ui, sans-serif', '#ffffff', 'left');
    /* Notes. */
    text(ctx, 'WIND  ' + W.WIND.label + '  ·  FUEL 100%  ·  Afterburner burns fuel fast — save it for the climbs.', 640, 500, '600 13px system-ui, sans-serif', '#dfe6ee', 'center');
    text(ctx, 'Fly through every glowing ring, then land on the centreline. Smooth flying builds your style multiplier.', 640, 524, '600 13px system-ui, sans-serif', '#dfe6ee', 'center');
    text(ctx, 'TOWER: “Ring one dead ahead, Dawn One. The valley is yours.”', 640, 556, 'italic 600 13px system-ui, sans-serif', '#ffe9c4', 'center');
    text(ctx, 'PRESS ENTER TO FLY  ·  H FOR HELP', 640, 612, '800 14px system-ui, sans-serif', '#ffd27a', 'center');
  }
  /* ---- pause / results / help / crash overlays ---- */
  function overlay(ctx, title, lines, accent) {
    ctx.fillStyle = 'rgba(8,10,16,0.66)'; ctx.fillRect(0, 0, VW, VH);
    var w = 640, h = 120 + lines.length * 30;
    var x = (VW - w) / 2, y = (VH - h) / 2;
    panel(ctx, x, y, w, h, 14);
    ctx.fillStyle = '#12161e'; ctx.fill();
    ctx.strokeStyle = accent || '#ffd27a'; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, title, VW / 2, y + 52, '800 28px system-ui, sans-serif', '#ffe1a0', 'center');
    for (var i = 0; i < lines.length; i++) {
      text(ctx, lines[i].s, VW / 2, y + 92 + i * 30, lines[i].f || '600 15px system-ui, sans-serif', lines[i].c || '#dfe6ee', 'center');
    }
  }
  function drawPause(ctx) {
    overlay(ctx, 'PAUSED', [
      { s: 'The valley waits. Dawn is patient.', f: 'italic 600 15px system-ui, sans-serif', c: '#ffe9c4' },
      { s: 'P — resume    ·    R — restart run    ·    M — mute' },
      { s: 'H — help    ·    ESC — back to title' }
    ]);
  }
  function drawResults(ctx, st) {
    var r = st.result;
    var lines = [
      { s: 'RINGS  ' + r.ringsPassed + ' / ' + r.ringsTotal + '    ·    TIME  ' + UI.fmtTime(r.time) + '    ·    POINTS  ' + r.points, f: '700 16px system-ui, sans-serif' },
      { s: 'SMOOTH FLYING  ×' + r.style.toFixed(1) + '    ·    LANDING OFFSET  ' + (r.landOffset === null ? '—' : r.landOffset.toFixed(1) + ' m') + '    ·    LANDED  ' + (r.landed ? 'YES' : 'NO') },
      { s: 'BEST GRADE FOR THIS MODE: ' + (st.best[st.mode] || '—'), c: '#9fe8b0' },
      { s: 'R — fly again    ·    ENTER — back to title', f: '800 14px system-ui, sans-serif', c: '#ffd27a' }
    ];
    ctx.fillStyle = 'rgba(8,10,16,0.66)'; ctx.fillRect(0, 0, VW, VH);
    var w = 680, h = 300, x = (VW - w) / 2, y = (VH - h) / 2 - 20;
    panel(ctx, x, y, w, h, 14);
    ctx.fillStyle = '#12161e'; ctx.fill();
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, 'RUN COMPLETE', VW / 2, y + 48, '800 26px system-ui, sans-serif', '#ffe1a0', 'center');
    text(ctx, r.grade, VW / 2, y + 138, '800 84px system-ui, sans-serif', r.grade === 'S' ? '#ffd27a' : '#9fe8b0', 'center');
    text(ctx, r.grade === 'S' ? 'A dawn to remember.' : r.grade === 'A' ? 'Beautiful flying, Dawn.' : r.grade === 'B' ? 'Solid run — the valley noticed.' : 'The valley is patient. Fly it again.', VW / 2, y + 168, 'italic 600 14px system-ui, sans-serif', '#ffe9c4', 'center');
    for (var i = 0; i < lines.length; i++) {
      text(ctx, lines[i].s, VW / 2, y + 200 + i * 26, lines[i].f || '600 14px system-ui, sans-serif', lines[i].c || '#dfe6ee', 'center');
    }
    /* Per-ring time chart: simple bars. */
    var bx = x + 40, bw = w - 80;
    var n = Math.max(1, r.ringTimes.length);
    for (var b = 0; b < n; b++) {
      var bh = U.clamp(r.ringTimes[b] / 40, 0.08, 1) * 34;
      ctx.fillStyle = '#ffd27a';
      ctx.fillRect(bx + b * (bw / n) + 3, y + h - 52 - bh, bw / n - 6, bh);
    }
    text(ctx, 'TIME PER RING', VW / 2, y + h - 14, '700 10px system-ui, sans-serif', '#9fb2c8', 'center');
  }
  function drawHelp(ctx) {
    overlay(ctx, 'HOW TO FLY', [
      { s: 'ARROWS / WASD — steer and climb / descend' },
      { s: 'W / S — throttle up / down      SHIFT — afterburner' },
      { s: 'V — cockpit / chase camera      P — pause      M — mute' },
      { s: 'R — restart run      1 / 2 / 3 — pick a run on the title screen' },
      { s: 'Fly through the glowing rings, then land on runway 09. Smooth flying pays.', c: '#ffe9c4' },
      { s: 'PRESS H OR ESC TO GO BACK', f: '800 13px system-ui, sans-serif', c: '#ffd27a' }
    ], '#9fd0ff');
  }
  function drawCrash(ctx, st) {
    overlay(ctx, 'DOWN IN THE VALLEY', [
      { s: 'The jet came down short of the strip. Rani walks away — the valley forgives.', f: 'italic 600 15px system-ui, sans-serif', c: '#ffe9c4' },
      { s: 'RINGS  ' + st.jet.ringsPassed + ' / ' + st.rings.length + '    ·    TIME  ' + UI.fmtTime(st.jet.time) },
      { s: 'R — fly again    ·    ENTER — back to title', f: '800 14px system-ui, sans-serif', c: '#ffd27a' }
    ], '#ff7a6a');
  }
  /* ---- graceful 2D fallback view (used when anything in the 3D path fails) ---- */
  function drawFallback(ctx, msg) {
    var g = ctx.createLinearGradient(0, 0, 0, VH);
    g.addColorStop(0, '#232c52'); g.addColorStop(1, '#c97a63');
    ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
    R3.softDisc(ctx, 900, 240, 180, [255, 196, 120], 0.5);
    ctx.fillStyle = '#5b84a8';
    ctx.beginPath(); ctx.ellipse(330, 480, 420, 60, 0, 0, Math.PI * 2); ctx.fill();
    text(ctx, 'AURORA RIDGE', VW / 2, 300, '800 52px system-ui, sans-serif', '#fff2d8', 'center');
    text(ctx, msg || 'Dawn Valley Ring Run — running in compatibility view.', VW / 2, 340, '600 16px system-ui, sans-serif', '#ffe9c4', 'center');
    text(ctx, 'PRESS ENTER TO FLY  ·  1 / 2 / 3 — PICK A RUN', VW / 2, 380, '700 14px system-ui, sans-serif', '#ffd27a', 'center');
  }
  global.AuroraRenderScreens = {
    drawTitle: drawTitle, drawBriefing: drawBriefing, drawPause: drawPause,
    drawResults: drawResults, drawHelp: drawHelp, drawCrash: drawCrash, drawFallback: drawFallback
  };
})(typeof window !== 'undefined' ? window : globalThis);
