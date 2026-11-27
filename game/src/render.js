// Aurora Ridge — render.js (part 1): pure 2D canvas renderer with a real
// 3D projection pipeline. NO WebGL anywhere — the nebula look (deep purple
// sky, ringed planet, glowing teal asteroids, afterburner jet) is painted
// with canvas gradients, glows and projected 3D geometry.
'use strict';

AR.FOCAL = 760;
AR.W = 1280;
AR.H = 720;

// Camera: {x,y,z,heading (deg, 0=north), pitch (deg), roll (deg)}.
AR.makeCamera = function (jet, view) {
  if (view === 'cockpit') {
    return { x: jet.x, y: jet.y, z: jet.z + 1.2, heading: jet.heading, pitch: jet.pitch, roll: jet.roll * 0.35 };
  }
  // Chase: behind and above the jet, looking along its heading.
  var hr = AR.deg2rad(jet.heading);
  return {
    x: jet.x - Math.sin(hr) * 26, y: jet.y - Math.cos(hr) * 26,
    z: jet.z + 9, heading: jet.heading, pitch: jet.pitch * 0.5 - 2, roll: jet.roll * 0.4
  };
};

// Project a world point to screen. Returns null when behind the camera.
AR.project = function (cam, p) {
  var dx = p.x - cam.x, dy = p.y - cam.y, dz = p.z - cam.z;
  var hr = AR.deg2rad(cam.heading);
  var fwd = dx * Math.sin(hr) + dy * Math.cos(hr);
  if (fwd < 10) return null;
  var right = dx * Math.cos(hr) - dy * Math.sin(hr);
  var up = dz;
  var horizon = AR.H / 2 - cam.pitch * 7;
  return {
    x: AR.W / 2 + (right / fwd) * AR.FOCAL,
    y: horizon - (up / fwd) * AR.FOCAL,
    d: fwd, s: AR.FOCAL / fwd
  };
};

// --- Nebula sky, pre-rendered once to an offscreen canvas. ---
AR.skyCanvas = null;
AR.buildSky = function () {
  var c = document.createElement('canvas');
  c.width = AR.W * 2; c.height = AR.H; // two identical halves: seamless wrap
  var g = c.getContext('2d');
  var grad = g.createLinearGradient(0, 0, 0, AR.H);
  grad.addColorStop(0, '#12041f');
  grad.addColorStop(0.35, '#2c0a4a');
  grad.addColorStop(0.62, '#4b1160');
  grad.addColorStop(0.8, '#6e2278');
  grad.addColorStop(1, '#8a2f7e');
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, AR.H);
  // Nebula clouds: soft radial blobs, magenta / cyan / violet, no hard edges.
  var r = AR.rng(4242);
  var cols = ['255,79,216', '55,224,255', '155,77,255', '255,120,180', '80,120,255'];
  for (var i = 0; i < 46; i++) {
    var x = r() * AR.W, y = r() * AR.H * 0.75, rad = 60 + r() * 220;
    var col = cols[Math.floor(r() * cols.length)];
    var rg = g.createRadialGradient(x, y, 0, x, y, rad);
    rg.addColorStop(0, 'rgba(' + col + ',' + (0.10 + r() * 0.16) + ')');
    rg.addColorStop(1, 'rgba(' + col + ',0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(x, y, rad, 0, AR.TAU); g.fill();
  }
  // Stars: dense, varied brightness.
  for (var j = 0; j < 620; j++) {
    var sx = r() * AR.W, sy = r() * AR.H, a = 0.25 + r() * 0.75;
    var sz = r() < 0.06 ? 2.2 : r() < 0.3 ? 1.4 : 0.8;
    g.fillStyle = 'rgba(255,255,255,' + a.toFixed(2) + ')';
    g.beginPath(); g.arc(sx, sy, sz, 0, AR.TAU); g.fill();
    if (r() < 0.05) { // a few cross-sparkle stars
      g.strokeStyle = 'rgba(255,255,255,' + (a * 0.6).toFixed(2) + ')';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(sx - 5, sy); g.lineTo(sx + 5, sy);
      g.moveTo(sx, sy - 5); g.lineTo(sx, sy + 5);
      g.stroke();
    }
  }
  // A soft comet streak, top-left, like the reference.
  var cg = g.createLinearGradient(60, 60, 420, 170);
  cg.addColorStop(0, 'rgba(255,255,255,0.9)');
  cg.addColorStop(1, 'rgba(255,255,255,0)');
  g.strokeStyle = cg; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(60, 60); g.lineTo(430, 175); g.stroke();
  // Second identical half, so the canvas wraps seamlessly.
  g.drawImage(c, 0, 0, AR.W, AR.H, AR.W, 0, AR.W, AR.H);
  AR.skyCanvas = c;
};

// Draw the sky with heading parallax (wraps horizontally, seamless).
AR.drawSky = function (ctx, cam) {
  if (!AR.skyCanvas) AR.buildSky();
  var off = -(((cam.heading % 360) + 360) % 360) / 360 * AR.W * 0.55;
  var yoff = AR.clamp(-cam.pitch * 6, -90, 90);
  ctx.drawImage(AR.skyCanvas, off, yoff);
};

// The big ringed blue planet, fixed in the sky by bearing/elevation.
AR.drawPlanet = function (ctx, cam, scale) {
  scale = scale || 1;
  var az = AR.angDiff(AR.WORLD.planet.bearing, cam.heading);
  if (Math.abs(az) > 78) return;
  var cx = AR.W / 2 + az * 7;
  var cy = AR.H / 2 - (AR.WORLD.planet.elev - cam.pitch * 0.4) * 7;
  var R = AR.WORLD.planet.radius * scale;
  if (cx < -R * 2 || cx > AR.W + R * 2 || cy < -R * 2 || cy > AR.H + R) return;
  ctx.save();
  ctx.shadowColor = 'rgba(90,180,255,0.8)';
  ctx.shadowBlur = 42;
  var g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
  g.addColorStop(0, '#bfe6ff');
  g.addColorStop(0.35, '#6fb7f2');
  g.addColorStop(0.65, '#3a6fd8');
  g.addColorStop(0.9, '#1d3f9e');
  g.addColorStop(1, '#122a6e');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, AR.TAU); ctx.fill();
  ctx.shadowBlur = 0;
  // Bands across the disc.
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, AR.TAU); ctx.clip();
  var bands = ['rgba(255,255,255,0.20)', 'rgba(20,60,140,0.35)', 'rgba(255,255,255,0.12)', 'rgba(10,40,110,0.30)', 'rgba(190,230,255,0.18)'];
  for (var i = 0; i < bands.length; i++) {
    ctx.fillStyle = bands[i];
    var by = cy - R * 0.7 + i * R * 0.34;
    ctx.beginPath();
    ctx.ellipse(cx, by, R * 1.05, R * 0.13, -0.06, 0, AR.TAU);
    ctx.fill();
  }
  ctx.restore();
  // Thin bright ring, tilted.
  ctx.strokeStyle = 'rgba(210,235,255,0.85)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(cx, cy, R * 1.75, R * 0.30, AR.deg2rad(AR.WORLD.planet.ringTilt), 0, AR.TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,200,255,0.35)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.ellipse(cx, cy, R * 1.75, R * 0.30, AR.deg2rad(AR.WORLD.planet.ringTilt), 0, AR.TAU);
  ctx.stroke();
  ctx.restore();
};

// Glowing teal crystalline asteroids, projected from 3D.
AR.drawAsteroids = function (ctx, cam, t) {
  var list = [];
  for (var i = 0; i < AR.WORLD.asteroids.length; i++) {
    var a = AR.WORLD.asteroids[i];
    var p = AR.project(cam, { x: a.x, y: a.y, z: a.z + Math.sin(t * 0.3 + i) * 6 });
    if (p && p.d < 5200) list.push({ p: p, a: a, i: i });
  }
  list.sort(function (u, v) { return v.p.d - u.p.d; });
  for (var j = 0; j < list.length; j++) {
    var it = list[j], pr = it.p, s = it.a.s * pr.s;
    if (s < 2) continue;
    var rot = it.a.rot + t * it.a.spin;
    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(rot);
    ctx.shadowColor = 'rgba(46,230,200,0.9)';
    ctx.shadowBlur = Math.min(26, s * 0.7);
    var g = ctx.createLinearGradient(-s, -s, s, s);
    g.addColorStop(0, '#d8fff6');
    g.addColorStop(0.4, '#2ee6c8');
    g.addColorStop(1, '#0a6e7a');
    ctx.fillStyle = g;
    ctx.beginPath();
    var n = 7;
    for (var k = 0; k < n; k++) {
      var ang = (k / n) * AR.TAU;
      var rr = s * (0.72 + 0.38 * AR.hash(it.i * 13 + k * 7));
      var px = Math.cos(ang) * rr, py = Math.sin(ang) * rr * 0.85;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(220,255,245,0.7)';
    ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.stroke();
    // Facet lines + bright white core on some.
    ctx.strokeStyle = 'rgba(10,80,90,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-s * 0.6, -s * 0.4); ctx.moveTo(0, 0); ctx.lineTo(s * 0.55, s * 0.5); ctx.moveTo(0, 0); ctx.lineTo(s * 0.1, -s * 0.7); ctx.stroke();
    if (it.a.core) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.arc(0, 0, Math.max(1.5, s * 0.14), 0, AR.TAU); ctx.fill();
    }
    ctx.restore();
  }
};

// Layered valley ridges (screen-space, parallax by heading), violet and hazy.
AR.drawRidges = function (ctx, cam) {
  var horizon = AR.H / 2 - cam.pitch * 7;
  var layers = [
    { base: horizon + 6, amp: 46, col: '#7a3ba0', alpha: 0.55, par: 0.12, seed: 11, freq: 0.006 },
    { base: horizon + 42, amp: 70, col: '#4a2368', alpha: 0.8, par: 0.25, seed: 23, freq: 0.009 },
    { base: horizon + 96, amp: 92, col: '#2a1140', alpha: 1, par: 0.45, seed: 37, freq: 0.013 }
  ];
  for (var l = 0; l < layers.length; l++) {
    var L = layers[l];
    ctx.save();
    ctx.globalAlpha = L.alpha;
    ctx.fillStyle = L.col;
    ctx.beginPath();
    ctx.moveTo(-4, AR.H);
    var off = cam.heading * L.par * 8;
    for (var x = -4; x <= AR.W + 4; x += 16) {
      var n = AR.noise1(x * L.freq + off * 0.01 + L.seed, L.seed);
      var n2 = AR.noise1(x * L.freq * 2.7 + L.seed * 3, L.seed + 5);
      ctx.lineTo(x, L.base - (n * 0.5 + 0.5) * L.amp - (n2 * 0.5 + 0.5) * L.amp * 0.35);
    }
    ctx.lineTo(AR.W + 4, AR.H);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
};

// Valley floor: screen-space fill below the horizon (never vanishes when
// a corner goes behind the camera — a projected quad would).
AR.drawFloor = function (ctx, cam) {
  var horizon = AR.H / 2 - cam.pitch * 7;
  var g = ctx.createLinearGradient(0, horizon, 0, AR.H);
  g.addColorStop(0, '#3d1a56');
  g.addColorStop(1, '#1c0a30');
  ctx.fillStyle = g;
  ctx.fillRect(0, Math.max(0, horizon), AR.W, AR.H);
};

// Mirror lake: projected horizontal strips (each strip drawn only when both
// edge points project, so the lake degrades gracefully at any heading).
AR.drawGround = function (ctx, cam, t) {
  var lk = AR.WORLD.lake;
  var hr = AR.deg2rad(cam.heading);
  var fwdY = Math.cos(hr);
  // Only the part of the lake ahead of the camera can project.
  var yStart = fwdY >= 0 ? Math.max(lk.y0, cam.y + 30) : lk.y0;
  var yEnd = fwdY >= 0 ? lk.y1 : Math.min(lk.y1, cam.y - 30);
  if (yEnd - yStart < 50) return;
  var step = 150;
  var prev = null;
  for (var y = yStart; y <= yEnd; y += step) {
    var L = AR.project(cam, { x: lk.x0, y: y, z: 0 });
    var R = AR.project(cam, { x: lk.x1, y: y, z: 0 });
    if (!L || !R) { prev = null; continue; }
    if (prev) {
      var lg = ctx.createLinearGradient(0, prev.L.y, 0, L.y);
      lg.addColorStop(0, '#5a2a86');
      lg.addColorStop(0.5, '#7c3fae');
      lg.addColorStop(1, '#3a1a66');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(prev.L.x, prev.L.y); ctx.lineTo(prev.R.x, prev.R.y);
      ctx.lineTo(R.x, R.y); ctx.lineTo(L.x, L.y);
      ctx.closePath(); ctx.fill();
    }
    prev = { L: L, R: R };
  }
  // Shimmer streaks across the water only (clipped to the lake's screen span).
  var horizon = AR.H / 2 - cam.pitch * 7;
  var yMid = (yStart + yEnd) / 2;
  var mL = AR.project(cam, { x: lk.x0, y: yMid, z: 0 });
  var mR = AR.project(cam, { x: lk.x1, y: yMid, z: 0 });
  var clipX0 = mL && mR ? Math.min(mL.x, mR.x) - 40 : 0;
  var clipX1 = mL && mR ? Math.max(mL.x, mR.x) + 40 : AR.W;
  ctx.save();
  ctx.beginPath();
  ctx.rect(clipX0, horizon, clipX1 - clipX0, AR.H - horizon);
  ctx.clip();
  for (var i = 0; i < 26; i++) {
    var yy = horizon + 30 + i * ((AR.H - horizon - 30) / 26) + Math.sin(t * 0.8 + i * 1.7) * 2;
    ctx.strokeStyle = 'rgba(220,190,255,' + (0.05 + 0.10 * AR.hash(i * 3 + 1)).toFixed(2) + ')';
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    var x0 = 80 + (AR.W - 300) * AR.hash(i * 5 + 2);
    ctx.moveTo(x0, yy); ctx.lineTo(x0 + 60 + 120 * AR.hash(i * 7 + 3), yy);
    ctx.stroke();
  }
  // Planet reflection: a soft blue glow band on the water.
  var az = AR.angDiff(AR.WORLD.planet.bearing, cam.heading);
  if (Math.abs(az) < 60) {
    var rx = AR.W / 2 + az * 7;
    var rg = ctx.createRadialGradient(rx, AR.H - 60, 4, rx, AR.H - 60, 190);
    rg.addColorStop(0, 'rgba(120,190,255,0.30)');
    rg.addColorStop(1, 'rgba(120,190,255,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(rx - 200, horizon, 400, AR.H - horizon);
  }
  ctx.restore();
  // Shore foam: pale lines where the water meets the valley walls.
  var fL = AR.project(cam, { x: lk.x0, y: yStart, z: 0 });
  var fR = AR.project(cam, { x: lk.x1, y: yStart, z: 0 });
  var nL = AR.project(cam, { x: lk.x0, y: yEnd, z: 0 });
  var nR = AR.project(cam, { x: lk.x1, y: yEnd, z: 0 });
  ctx.strokeStyle = 'rgba(230,210,255,0.5)';
  ctx.lineWidth = 2;
  if (fL && nL) { ctx.beginPath(); ctx.moveTo(fL.x, fL.y); ctx.lineTo(nL.x, nL.y); ctx.stroke(); }
  if (fR && nR) { ctx.beginPath(); ctx.moveTo(fR.x, fR.y); ctx.lineTo(nR.x, nR.y); ctx.stroke(); }
};

// Runway 09: projected asphalt strip with every marking and light system.
AR.drawRunway = function (ctx, cam, t) {
  var rw = AR.WORLD.runway;
  var N = 14;
  var left = [], right = [], centre = [];
  for (var i = 0; i <= N; i++) {
    var y = rw.y0 + (rw.y1 - rw.y0) * (i / N);
    centre.push(AR.project(cam, { x: rw.x, y: y, z: 0.4 }));
    left.push(AR.project(cam, { x: rw.x - rw.w / 2, y: y, z: 0.4 }));
    right.push(AR.project(cam, { x: rw.x + rw.w / 2, y: y, z: 0.4 }));
  }
  if (!centre[0] || !centre[N]) {
    // One end is behind the camera: draw only the projected span instead
    // of dropping the whole runway.
    var vis = [];
    for (var vi = 0; vi <= N; vi++) {
      if (centre[vi]) vis.push(vi);
    }
    if (vis.length < 2) return;
    var v0 = vis[0], v1 = vis[vis.length - 1];
    ctx.fillStyle = '#2e2a33';
    ctx.beginPath();
    ctx.moveTo(left[v0].x, left[v0].y);
    for (var vj = v0 + 1; vj <= v1; vj++) { if (left[vj]) ctx.lineTo(left[vj].x, left[vj].y); }
    for (var vk = v1; vk >= v0; vk--) { if (right[vk]) ctx.lineTo(right[vk].x, right[vk].y); }
    ctx.closePath(); ctx.fill();
    return;
  }
  // Asphalt surface.
  ctx.fillStyle = '#2e2a33';
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (var j = 1; j <= N; j++) ctx.lineTo(left[j].x, left[j].y);
  for (var k = N; k >= 0; k--) ctx.lineTo(right[k].x, right[k].y);
  ctx.closePath(); ctx.fill();
  // Rubber darkening in the touchdown zone.
  ctx.fillStyle = 'rgba(12,10,14,0.55)';
  ctx.beginPath();
  var td0 = Math.floor(N * 0.16), td1 = Math.floor(N * 0.34);
  ctx.moveTo(left[td0].x, left[td0].y);
  for (var m = td0 + 1; m <= td1; m++) ctx.lineTo(left[m].x, left[m].y);
  for (var n = td1; n >= td0; n--) ctx.lineTo(right[n].x, right[n].y);
  ctx.closePath(); ctx.fill();
  // Side stripes.
  ctx.strokeStyle = 'rgba(240,240,240,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (var s1 = 1; s1 <= N; s1++) ctx.lineTo(left[s1].x, left[s1].y);
  ctx.moveTo(right[0].x, right[0].y);
  for (var s2 = 1; s2 <= N; s2++) ctx.lineTo(right[s2].x, right[s2].y);
  ctx.stroke();
  // Centreline dashes the whole length.
  ctx.strokeStyle = '#f5f5f5';
  ctx.lineWidth = 3;
  for (var d = 0; d < N; d++) {
    if (d % 2 === 0 && centre[d] && centre[d + 1]) {
      ctx.beginPath();
      ctx.moveTo(centre[d].x, centre[d].y);
      ctx.lineTo(centre[d + 1].x, centre[d + 1].y);
      ctx.stroke();
    }
  }
  // Edge lights: white both sides, full length, glowing.
  ctx.save();
  ctx.shadowColor = 'rgba(255,255,220,0.9)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#fff8d0';
  for (var e = 0; e <= N; e += 1) {
    if (left[e] && right[e]) {
      ctx.beginPath(); ctx.arc(left[e].x, left[e].y, 2.6, 0, AR.TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(right[e].x, right[e].y, 2.6, 0, AR.TAU); ctx.fill();
    }
  }
  ctx.restore();
  // Near threshold: green lights + piano keys + "09".
  var near = centre[0];
  if (near) {
    ctx.save();
    ctx.shadowColor = 'rgba(80,255,140,0.9)'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#4dff88';
    for (var g2 = -4; g2 <= 4; g2++) {
      var gp = AR.project(cam, { x: rw.x + g2 * 5.4, y: rw.y0, z: 0.6 });
      if (gp) { ctx.beginPath(); ctx.arc(gp.x, gp.y, 3, 0, AR.TAU); ctx.fill(); }
    }
    ctx.restore();
    // Piano keys: 8 white bars across the threshold.
    for (var pk = -4; pk < 4; pk++) {
      var a = AR.project(cam, { x: rw.x + pk * 5.4 - 1.8, y: rw.y0 + 6, z: 0.5 });
      var b = AR.project(cam, { x: rw.x + pk * 5.4 + 1.8, y: rw.y0 + 6, z: 0.5 });
      var c = AR.project(cam, { x: rw.x + pk * 5.4 + 1.8, y: rw.y0 + 26, z: 0.5 });
      var dd = AR.project(cam, { x: rw.x + pk * 5.4 - 1.8, y: rw.y0 + 26, z: 0.5 });
      if (a && b && c && dd) {
        ctx.fillStyle = 'rgba(245,245,245,0.95)';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(dd.x, dd.y);
        ctx.closePath(); ctx.fill();
      }
    }
    // Runway designation "09" — drawn horizontal (never upside-down) at
    // the projected threshold, sized by the strip's screen scale.
    var n1 = AR.project(cam, { x: rw.x - 8, y: rw.y0 + 70, z: 0.5 });
    var n2 = AR.project(cam, { x: rw.x - 8, y: rw.y0 + 150, z: 0.5 });
    if (n1 && n2) {
      var size = Math.max(14, Math.abs(n2.y - n1.y) * 0.42);
      ctx.save();
      ctx.font = 'bold ' + Math.round(size) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('09', (n1.x + n2.x) / 2, (n1.y + n2.y) / 2);
      ctx.restore();
    }
    // Touchdown-zone paired bars.
    ctx.fillStyle = 'rgba(245,245,245,0.9)';
    var tz = [rw.tdY, rw.tdY + 90];
    for (var tzi = 0; tzi < tz.length; tzi++) {
      for (var side = -1; side <= 1; side += 2) {
        var p1 = AR.project(cam, { x: rw.x + side * 14 - 4, y: tz[tzi], z: 0.5 });
        var p2 = AR.project(cam, { x: rw.x + side * 14 + 4, y: tz[tzi], z: 0.5 });
        var p3 = AR.project(cam, { x: rw.x + side * 14 + 4, y: tz[tzi] + 34, z: 0.5 });
        var p4 = AR.project(cam, { x: rw.x + side * 14 - 4, y: tz[tzi] + 34, z: 0.5 });
        if (p1 && p2 && p3 && p4) {
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
          ctx.closePath(); ctx.fill();
        }
      }
    }
  }
  // Far end: red runway-end lights + far threshold bars + blast pad + grass.
  var far = centre[N];
  if (far) {
    ctx.save();
    ctx.shadowColor = 'rgba(255,60,60,0.95)'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#ff4040';
    for (var fr = -4; fr <= 4; fr++) {
      var fp = AR.project(cam, { x: rw.x + fr * 5.4, y: rw.y1, z: 0.6 });
      if (fp) { ctx.beginPath(); ctx.arc(fp.x, fp.y, 3, 0, AR.TAU); ctx.fill(); }
    }
    ctx.restore();
    // Blast pad beyond the far end.
    var bp1 = AR.project(cam, { x: rw.x - rw.w / 2, y: rw.y1, z: 0.4 });
    var bp2 = AR.project(cam, { x: rw.x + rw.w / 2, y: rw.y1, z: 0.4 });
    var bp3 = AR.project(cam, { x: rw.x + rw.w / 2, y: rw.y1 + 90, z: 0.4 });
    var bp4 = AR.project(cam, { x: rw.x - rw.w / 2, y: rw.y1 + 90, z: 0.4 });
    if (bp1 && bp2 && bp3 && bp4) {
      ctx.fillStyle = '#3a3440';
      ctx.beginPath();
      ctx.moveTo(bp1.x, bp1.y); ctx.lineTo(bp2.x, bp2.y); ctx.lineTo(bp3.x, bp3.y); ctx.lineTo(bp4.x, bp4.y);
      ctx.closePath(); ctx.fill();
    }
  }
  // Approach lights: sequenced white lights leading into the near threshold.
  ctx.save();
  ctx.shadowColor = 'rgba(255,255,255,0.95)'; ctx.shadowBlur = 9;
  ctx.fillStyle = '#ffffff';
  for (var al = 1; al <= 6; al++) {
    var ap = AR.project(cam, { x: rw.x, y: rw.y0 - al * 55, z: 1 });
    if (ap) {
      var pulse = 0.6 + 0.4 * Math.sin(t * 4 - al);
      ctx.globalAlpha = pulse;
      ctx.beginPath(); ctx.arc(ap.x, ap.y, 3.2, 0, AR.TAU); ctx.fill();
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  // PAPI lights: four boxes beside the near threshold.
  for (var pi = 0; pi < 4; pi++) {
    var pp = AR.project(cam, { x: rw.x - rw.w / 2 - 14 - pi * 7, y: rw.y0 + 40, z: 1 });
    if (pp) {
      ctx.save();
      ctx.shadowColor = pi < 2 ? 'rgba(255,255,255,0.9)' : 'rgba(255,60,60,0.9)';
      ctx.shadowBlur = 7;
      ctx.fillStyle = pi < 2 ? '#ffffff' : '#ff4040';
      ctx.fillRect(pp.x - 2.5, pp.y - 2.5, 5, 5);
      ctx.restore();
    }
  }
  // Parallel taxiway with blue edge lights + hold-short bars.
  var tx = rw.x + rw.w / 2 + 46;
  var tL = [], tR = [];
  for (var ti = 0; ti <= 6; ti++) {
    var ty = rw.y0 + (rw.y1 - rw.y0) * (ti / 6);
    tL.push(AR.project(cam, { x: tx - 9, y: ty, z: 0.4 }));
    tR.push(AR.project(cam, { x: tx + 9, y: ty, z: 0.4 }));
  }
  if (tL[0] && tL[6]) {
    ctx.fillStyle = '#33302e';
    ctx.beginPath();
    ctx.moveTo(tL[0].x, tL[0].y);
    for (var tq = 1; tq <= 6; tq++) ctx.lineTo(tL[tq].x, tL[tq].y);
    for (var tr = 6; tr >= 0; tr--) ctx.lineTo(tR[tr].x, tR[tr].y);
    ctx.closePath(); ctx.fill();
    ctx.save();
    ctx.shadowColor = 'rgba(60,140,255,0.9)'; ctx.shadowBlur = 6;
    ctx.fillStyle = '#4d9bff';
    for (var tb = 0; tb <= 6; tb++) {
      if (tL[tb]) { ctx.beginPath(); ctx.arc(tL[tb].x, tL[tb].y, 2.2, 0, AR.TAU); ctx.fill(); }
      if (tR[tb]) { ctx.beginPath(); ctx.arc(tR[tb].x, tR[tb].y, 2.2, 0, AR.TAU); ctx.fill(); }
    }
    ctx.restore();
  }
};

// Town buildings + pine forest, depth-sorted, projected.
AR.drawTownForest = function (ctx, cam) {
  var items = [];
  for (var i = 0; i < AR.WORLD.town.length; i++) {
    var b = AR.WORLD.town[i];
    var p = AR.project(cam, { x: b.x, y: b.y, z: 0 });
    if (p && p.d < 4200) items.push({ kind: 'b', p: p, b: b });
  }
  for (var j = 0; j < AR.WORLD.forest.length; j++) {
    var f = AR.WORLD.forest[j];
    var q = AR.project(cam, { x: f.x, y: f.y, z: 0 });
    if (q && q.d < 3200) items.push({ kind: 't', p: q, b: f });
  }
  items.sort(function (a, b2) { return b2.p.d - a.p.d; });
  for (var k = 0; k < items.length; k++) {
    var it = items[k], s = it.p.s;
    if (it.kind === 'b') {
      var bd = it.b;
      var w = bd.w * s, h = bd.h * s;
      if (w < 2 || h < 2) continue;
      var bx = it.p.x - w / 2, by = it.p.y - h;
      ctx.fillStyle = '#241a33';
      ctx.fillRect(bx, by, w, h);
      if (bd.roof === 'pitch') {
        ctx.fillStyle = '#3a2140';
        ctx.beginPath();
        ctx.moveTo(bx - 2, by); ctx.lineTo(bx + w / 2, by - h * 0.45); ctx.lineTo(bx + w + 2, by);
        ctx.closePath(); ctx.fill();
      }
      // Lit windows, varied warmth.
      var cols = Math.max(1, Math.floor(w / 9)), rows = Math.max(1, Math.floor(h / 12));
      for (var wi = 0; wi < cols; wi++) {
        for (var wj = 0; wj < rows; wj++) {
          if (AR.hash(it.b.x * 7 + wi * 13 + wj * 29) < 0.55 * bd.warm) {
            ctx.fillStyle = 'rgba(255,' + Math.floor(190 + 50 * bd.hue) + ',110,0.95)';
            ctx.fillRect(bx + 3 + wi * (w / cols), by + 4 + wj * (h / rows), Math.max(1.5, w / cols * 0.45), Math.max(1.5, h / rows * 0.5));
          }
        }
      }
    } else {
      var tr = it.b;
      var th = tr.h * s, tw = tr.w * s;
      if (th < 3) continue;
      var tx = it.p.x, ty = it.p.y;
      ctx.strokeStyle = '#1a0e24';
      ctx.lineWidth = Math.max(1, tw * 0.08);
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + tr.lean * th, ty - th * 0.35); ctx.stroke();
      // Layered pine silhouette: three stacked branch tiers.
      ctx.fillStyle = '#1d2b1e';
      for (var tier = 0; tier < 3; tier++) {
        var tyTop = ty - th * (0.35 + tier * 0.24);
        var tyBot = ty - th * (0.12 + tier * 0.24);
        var twHalf = tw * (0.55 - tier * 0.13);
        ctx.beginPath();
        ctx.moveTo(tx + tr.lean * th * (0.4 + tier * 0.2), tyTop);
        ctx.lineTo(tx - twHalf, tyBot);
        ctx.lineTo(tx + twHalf, tyBot);
        ctx.closePath(); ctx.fill();
      }
      // Violet rim light on the pine edge.
      ctx.strokeStyle = 'rgba(190,120,255,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx, ty - th * 0.95);
      ctx.lineTo(tx - tw * 0.42, ty - th * 0.36);
      ctx.stroke();
    }
  }
};

// Glowing course rings, far to near, with the next ring labelled.
AR.drawRings = function (ctx, cam, jet, t, view) {
  var rings = AR.WORLD.rings;
  var total = jet.mode === 'lake' ? 5 : jet.mode === 'dawn' ? 10 : 10;
  var list = [];
  for (var i = 0; i < total; i++) {
    var p = AR.project(cam, rings[i]);
    if (p && p.d < 3600) list.push({ i: i, p: p, ring: rings[i] });
  }
  list.sort(function (a, b) { return b.p.d - a.p.d; });
  for (var j = 0; j < list.length; j++) {
    var it = list[j];
    var isNext = it.i === jet.ringIndex;
    var isDone = it.i < jet.ringIndex;
    var rr = it.ring.r * it.p.s;
    if (rr < 3) continue;
    var cx = it.p.x, cy = it.p.y;
    ctx.save();
    var pulse = 1 + 0.08 * Math.sin(t * 3 + it.i * 1.3);
    ctx.globalAlpha = isDone ? 0.35 : 0.95;
    ctx.shadowColor = isNext ? 'rgba(255,215,94,0.95)' : 'rgba(46,230,200,0.8)';
    ctx.shadowBlur = isNext ? 26 : 16;
    ctx.lineWidth = Math.max(2, rr * 0.07);
    var rg = ctx.createLinearGradient(cx - rr, cy - rr, cx + rr, cy + rr);
    rg.addColorStop(0, '#ffe9a8');
    rg.addColorStop(0.5, isNext ? '#ffd75e' : '#2ee6c8');
    rg.addColorStop(1, '#ff9de2');
    ctx.strokeStyle = rg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rr * pulse, rr * 0.92 * pulse, 0, 0, AR.TAU);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = isDone ? 0.2 : 0.5;
    ctx.lineWidth = Math.max(1, rr * 0.03);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rr * 0.82 * pulse, rr * 0.75 * pulse, 0, 0, AR.TAU);
    ctx.stroke();
    ctx.restore();
    if (isNext) {
      // Lock brackets around the next ring + distance label.
      var b = rr * 1.22;
      ctx.save();
      ctx.strokeStyle = '#7df9ff';
      ctx.lineWidth = 2.5;
      ctx.shadowColor = 'rgba(125,249,255,0.9)'; ctx.shadowBlur = 8;
      var cor = Math.min(26, b * 0.22);
      var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (var c = 0; c < 4; c++) {
        var sx = corners[c][0], sy = corners[c][1];
        ctx.beginPath();
        ctx.moveTo(cx + sx * b - sx * cor, cy + sy * b);
        ctx.lineTo(cx + sx * b, cy + sy * b);
        ctx.lineTo(cx + sx * b, cy + sy * b - sy * cor);
        ctx.stroke();
      }
      ctx.restore();
      var dist = Math.round(AR.dist3(jet, it.ring));
      var lx = cx;
      // In cockpit view the centre post crosses the middle of the sky:
      // shift the next-ring label clear of it so no digit is hidden.
      if (view === 'cockpit' && lx > 560 && lx < 720) lx -= 110;
      AR.label(ctx, 'RING ' + (it.i + 1) + '  ·  ' + dist + ' m', lx, cy - b - 14, '#7df9ff');
    }
  }
};

// Small centred label with a dark chip behind it (never touching an edge).
AR.label = function (ctx, text, x, y, color) {
  ctx.save();
  ctx.font = 'bold 13px system-ui, sans-serif';
  var w = ctx.measureText(text).width + 16;
  ctx.fillStyle = 'rgba(10,4,24,0.72)';
  ctx.strokeStyle = 'rgba(125,249,255,0.45)';
  ctx.lineWidth = 1;
  var bx = AR.clamp(x - w / 2, 6, AR.W - w - 6);
  var by = AR.clamp(y - 11, 6, AR.H - 24);
  ctx.beginPath();
  ctx.rect(bx, by, w, 22);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = color || '#eafcff';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + w / 2, by + 12);
  ctx.restore();
};

// The twin-engine jet, chase view (from behind-above), with afterburner beams.
AR.drawJetChase = function (ctx, cx, cy, scale, roll, ab, t) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(AR.deg2rad(roll));
  ctx.scale(scale, scale);
  // Afterburner beams: two bright streaks streaming back toward the viewer.
  if (ab) {
    for (var e = -1; e <= 1; e += 2) {
      var bx = e * 26;
      var flick = 1 + 0.12 * Math.sin(t * 31 + e * 5);
      var bg = ctx.createLinearGradient(0, 96, 0, 96 + 250 * flick);
      bg.addColorStop(0, 'rgba(255,255,255,0.98)');
      bg.addColorStop(0.25, 'rgba(140,230,255,0.9)');
      bg.addColorStop(0.7, 'rgba(60,140,255,0.45)');
      bg.addColorStop(1, 'rgba(60,140,255,0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(bx - 13, 92);
      ctx.lineTo(bx + 13, 92);
      ctx.lineTo(bx + 4, 96 + 250 * flick);
      ctx.lineTo(bx - 4, 96 + 250 * flick);
      ctx.closePath(); ctx.fill();
      ctx.save();
      ctx.shadowColor = 'rgba(160,220,255,1)'; ctx.shadowBlur = 22;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(bx, 96, 7, 0, AR.TAU); ctx.fill();
      ctx.restore();
    }
  }
  // Swept wings (behind the fuselage).
  var wing = ctx.createLinearGradient(-190, 0, 190, 0);
  wing.addColorStop(0, '#8fa8c8');
  wing.addColorStop(0.5, '#b9cbe0');
  wing.addColorStop(1, '#8fa8c8');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-14, -30); ctx.lineTo(-185, 52); ctx.lineTo(-168, 78); ctx.lineTo(-10, 46);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, -30); ctx.lineTo(185, 52); ctx.lineTo(168, 78); ctx.lineTo(10, 46);
  ctx.closePath(); ctx.fill();
  // Wingtip lights: teal left, magenta right.
  ctx.save();
  ctx.shadowColor = 'rgba(46,230,200,1)'; ctx.shadowBlur = 12;
  ctx.fillStyle = '#2ee6c8';
  ctx.beginPath(); ctx.arc(-178, 62, 5, 0, AR.TAU); ctx.fill();
  ctx.shadowColor = 'rgba(255,79,216,1)';
  ctx.fillStyle = '#ff4fd8';
  ctx.beginPath(); ctx.arc(178, 62, 5, 0, AR.TAU); ctx.fill();
  ctx.restore();
  // Twin tail fins.
  ctx.fillStyle = '#7d94b8';
  ctx.beginPath();
  ctx.moveTo(-34, 52); ctx.lineTo(-52, -6); ctx.lineTo(-30, -2); ctx.lineTo(-16, 52);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(34, 52); ctx.lineTo(52, -6); ctx.lineTo(30, -2); ctx.lineTo(16, 52);
  ctx.closePath(); ctx.fill();
  // Fuselage: tapered, nose away from the viewer (up), tail toward us.
  var fg = ctx.createLinearGradient(-30, -150, 30, 110);
  fg.addColorStop(0, '#5d7396');
  fg.addColorStop(0.45, '#9fb2cc');
  fg.addColorStop(0.8, '#c3d2e6');
  fg.addColorStop(1, '#7d94b8');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(0, -158);
  ctx.quadraticCurveTo(20, -120, 26, -40);
  ctx.lineTo(34, 78);
  ctx.quadraticCurveTo(34, 100, 20, 102);
  ctx.lineTo(-20, 102);
  ctx.quadraticCurveTo(-34, 100, -34, 78);
  ctx.lineTo(-26, -40);
  ctx.quadraticCurveTo(-20, -120, 0, -158);
  ctx.closePath(); ctx.fill();
  // Canopy hump, glowing teal in the nebula light.
  var cg = ctx.createLinearGradient(0, -140, 0, -70);
  cg.addColorStop(0, '#dffaff');
  cg.addColorStop(1, '#2e9db8');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.ellipse(0, -104, 13, 34, 0, 0, AR.TAU);
  ctx.fill();
  // Panel lines along the fuselage.
  ctx.strokeStyle = 'rgba(30,45,70,0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-18, -90); ctx.lineTo(-24, 60);
  ctx.moveTo(18, -90); ctx.lineTo(24, 60);
  ctx.moveTo(-26, -30); ctx.lineTo(26, -30);
  ctx.moveTo(-30, 20); ctx.lineTo(30, 20);
  ctx.stroke();
  // Engine nozzles: two glowing rings at the tail.
  for (var n = -1; n <= 1; n += 2) {
    ctx.save();
    ctx.shadowColor = ab ? 'rgba(180,235,255,1)' : 'rgba(120,180,255,0.7)';
    ctx.shadowBlur = ab ? 20 : 8;
    ctx.fillStyle = ab ? '#eafcff' : '#8fb8dd';
    ctx.beginPath(); ctx.arc(n * 26, 96, 11, 0, AR.TAU); ctx.fill();
    ctx.fillStyle = '#1a2a44';
    ctx.beginPath(); ctx.arc(n * 26, 96, 6.5, 0, AR.TAU); ctx.fill();
    ctx.restore();
  }
  // Rim light: cyan on the left edge, magenta on the right.
  ctx.strokeStyle = 'rgba(46,230,200,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-24, -60); ctx.quadraticCurveTo(-28, 0, -30, 70); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,79,216,0.7)';
  ctx.beginPath(); ctx.moveTo(24, -60); ctx.quadraticCurveTo(28, 0, 30, 70); ctx.stroke();
  ctx.restore();
};

// The jet in side profile, nose along +x (caller rotates it). Parked on the
// runway for the title screen: gear down, canopy, panel lines, glowing engines.
AR.drawJetSide = function (ctx, cx, cy, scale, t) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  // Landing gear.
  ctx.strokeStyle = '#2a3444';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-70, 22); ctx.lineTo(-70, 44);
  ctx.moveTo(60, 22); ctx.lineTo(60, 44);
  ctx.moveTo(150, 18); ctx.lineTo(150, 44);
  ctx.stroke();
  ctx.fillStyle = '#141a24';
  ctx.beginPath(); ctx.arc(-70, 48, 7, 0, AR.TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(60, 48, 7, 0, AR.TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(150, 48, 7, 0, AR.TAU); ctx.fill();
  // Far wing (darker, behind).
  ctx.fillStyle = '#6d829f';
  ctx.beginPath();
  ctx.moveTo(-30, 8); ctx.lineTo(-95, 66); ctx.lineTo(-55, 70); ctx.lineTo(10, 16);
  ctx.closePath(); ctx.fill();
  // Fuselage.
  var fg = ctx.createLinearGradient(0, -34, 0, 34);
  fg.addColorStop(0, '#c3d2e6');
  fg.addColorStop(0.5, '#93a7c2');
  fg.addColorStop(1, '#5d7396');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(212, 2);
  ctx.quadraticCurveTo(150, -26, 60, -26);
  ctx.lineTo(-60, -24);
  ctx.quadraticCurveTo(-150, -18, -185, 4);
  ctx.quadraticCurveTo(-150, 22, -60, 26);
  ctx.lineTo(60, 28);
  ctx.quadraticCurveTo(160, 26, 212, 2);
  ctx.closePath(); ctx.fill();
  // Canopy.
  var cg = ctx.createLinearGradient(0, -40, 0, -8);
  cg.addColorStop(0, '#eafcff');
  cg.addColorStop(1, '#2e9db8');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(96, -24); ctx.quadraticCurveTo(140, -30, 168, -8); ctx.lineTo(120, -6); ctx.lineTo(96, -14);
  ctx.closePath(); ctx.fill();
  // Near swept wing.
  var wg = ctx.createLinearGradient(0, 0, 0, 80);
  wg.addColorStop(0, '#b9cbe0');
  wg.addColorStop(1, '#7d94b8');
  ctx.fillStyle = wg;
  ctx.beginPath();
  ctx.moveTo(-10, 10); ctx.lineTo(-120, 84); ctx.lineTo(-70, 88); ctx.lineTo(40, 20);
  ctx.closePath(); ctx.fill();
  // Twin tail fins.
  ctx.fillStyle = '#7d94b8';
  ctx.beginPath();
  ctx.moveTo(-150, -16); ctx.lineTo(-185, -78); ctx.lineTo(-158, -78); ctx.lineTo(-118, -18);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-128, -16); ctx.lineTo(-158, -66); ctx.lineTo(-134, -66); ctx.lineTo(-100, -18);
  ctx.closePath(); ctx.fill();
  // Panel lines + rivets.
  ctx.strokeStyle = 'rgba(30,45,70,0.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(60, -24); ctx.lineTo(58, 26);
  ctx.moveTo(-20, -24); ctx.lineTo(-22, 26);
  ctx.moveTo(-90, -20); ctx.lineTo(-92, 24);
  ctx.moveTo(-180, 2); ctx.lineTo(200, 0);
  ctx.stroke();
  // Engine glow at the tail + wingtip light.
  ctx.save();
  ctx.shadowColor = 'rgba(140,220,255,0.95)'; ctx.shadowBlur = 18;
  ctx.fillStyle = '#cfeeff';
  ctx.beginPath(); ctx.ellipse(-188, 4, 9, 12, 0, 0, AR.TAU); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.shadowColor = 'rgba(46,230,200,1)'; ctx.shadowBlur = 10;
  ctx.fillStyle = '#2ee6c8';
  ctx.beginPath(); ctx.arc(-118, 86, 4.5, 0, AR.TAU); ctx.fill();
  ctx.restore();
  ctx.restore();
};

// --- HUD: dense glowing Zenith-style panels. ---
AR.panel = function (ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,4,22,0.72)';
  ctx.strokeStyle = 'rgba(125,249,255,0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
  ctx.restore();
};

AR.bar = function (ctx, x, y, w, h, frac, col, bg) {
  ctx.save();
  ctx.fillStyle = bg || 'rgba(255,255,255,0.14)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = col;
  ctx.fillRect(x, y, Math.max(0, w * AR.clamp(frac, 0, 1)), h);
  ctx.restore();
};

AR.drawHUD = function (ctx, jet, view, radioLine, t) {
  var W = AR.W;
  // Top compass strip with degree numerals.
  AR.panel(ctx, W / 2 - 250, 10, 500, 34);
  var hdg = ((jet.heading % 360) + 360) % 360;
  ctx.save();
  ctx.beginPath(); ctx.rect(W / 2 - 250, 10, 500, 34); ctx.clip();
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (var d = -60; d <= 60; d += 5) {
    var deg = Math.round((hdg + d) / 5) * 5;
    var norm = ((deg % 360) + 360) % 360;
    var x = W / 2 + (d / 60) * 240;
    if (d % 15 === 0) {
      ctx.fillStyle = '#eafcff';
      ctx.fillText(String(norm).padStart(3, '0'), x, 22);
      ctx.strokeStyle = 'rgba(234,252,255,0.8)';
      ctx.beginPath(); ctx.moveTo(x, 34); ctx.lineTo(x, 40); ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(234,252,255,0.45)';
      ctx.beginPath(); ctx.moveTo(x, 37); ctx.lineTo(x, 41); ctx.stroke();
    }
  }
  ctx.restore();
  ctx.fillStyle = '#7df9ff';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 7, 44); ctx.lineTo(W / 2 + 7, 44); ctx.lineTo(W / 2, 52); ctx.closePath(); ctx.fill();
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillStyle = '#eafcff';
  ctx.textAlign = 'center';
  ctx.fillText(Math.round(hdg) + '°', W / 2, 62);
  // Top-right title chip.
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(234,252,255,0.9)';
  ctx.fillText('AURORA RIDGE — DAWN VALLEY RING RUN', W - 16, 24);
  ctx.fillStyle = 'rgba(125,249,255,0.8)';
  ctx.fillText(jet.mode === 'dawn' ? 'DAWN RUN · 10 RINGS' : jet.mode === 'lake' ? 'LAKE CIRCUIT · 5 RINGS' : 'FREE FLIGHT', W - 16, 42);

  // Bottom-left: radar disc + score / fuel / throttle rows.
  // In cockpit view the instrument panel already carries fuel, gauges and
  // switches, so the bottom HUD panels are skipped there (they would cover
  // the consoles and dials); a compact ring/score chip is drawn instead.
  var total = jet.mode === 'lake' ? 5 : jet.mode === 'dawn' ? 10 : 10;
  if (view === 'cockpit') {
    var chipText = 'RING ' + jet.ringsPassed + '/' + total + '  ·  SCORE ' + jet.score + '  ·  TIME ' + AR.fmtTime(jet.time);
    ctx.font = 'bold 13px system-ui, sans-serif';
    var cw = ctx.measureText(chipText).width + 28;
    AR.panel(ctx, 170, 78, cw, 30);
    ctx.fillStyle = '#eafcff';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(chipText, 184, 94);
    ctx.textBaseline = 'alphabetic';
  } else {
  var px = 14, py = AR.H - 178;
  AR.panel(ctx, px, py, 250, 164);
  // Radar disc.
  var rcx = px + 56, rcy = py + 56, rr = 44;
  ctx.save();
  ctx.beginPath(); ctx.arc(rcx, rcy, rr, 0, AR.TAU); ctx.clip();
  ctx.fillStyle = 'rgba(10,30,40,0.85)';
  ctx.fillRect(rcx - rr, rcy - rr, rr * 2, rr * 2);
  ctx.strokeStyle = 'rgba(125,249,255,0.35)';
  ctx.beginPath(); ctx.arc(rcx, rcy, rr * 0.66, 0, AR.TAU); ctx.stroke();
  ctx.beginPath(); ctx.arc(rcx, rcy, rr * 0.33, 0, AR.TAU); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(rcx - rr, rcy); ctx.lineTo(rcx + rr, rcy); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(rcx, rcy - rr); ctx.lineTo(rcx, rcy + rr); ctx.stroke();
  // Ring blips relative to the jet.
  var rings = AR.WORLD.rings;
  var total = jet.mode === 'lake' ? 5 : jet.mode === 'dawn' ? 10 : 10;
  for (var i = 0; i < total; i++) {
    var dx = rings[i].x - jet.x, dy = rings[i].y - jet.y;
    var hr = AR.deg2rad(jet.heading);
    var fwd = dx * Math.sin(hr) + dy * Math.cos(hr);
    var right = dx * Math.cos(hr) - dy * Math.sin(hr);
    var bx = rcx + AR.clamp(right / 1400, -1, 1) * (rr - 4);
    var by = rcy - AR.clamp(fwd / 1400, -1, 1) * (rr - 4);
    ctx.fillStyle = i === jet.ringIndex ? '#ffd75e' : i < jet.ringIndex ? 'rgba(46,230,200,0.5)' : '#2ee6c8';
    ctx.beginPath(); ctx.arc(bx, by, i === jet.ringIndex ? 4 : 2.5, 0, AR.TAU); ctx.fill();
  }
  // Jet marker at the centre.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(rcx, rcy - 6); ctx.lineTo(rcx - 4, rcy + 5); ctx.lineTo(rcx + 4, rcy + 5); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(125,249,255,0.6)';
  ctx.beginPath(); ctx.arc(rcx, rcy, rr, 0, AR.TAU); ctx.stroke();
  // Score / fuel / throttle rows (padded inside the panel).
  var lx = px + 116, lw = 122;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#eafcff';
  ctx.fillText('SCORE ' + jet.score, lx, py + 24);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#9be8ff';
  ctx.fillText('RING ' + jet.ringsPassed + '/' + total, lx, py + 44);
  ctx.fillText('TIME ' + AR.fmtTime(jet.time), lx, py + 62);
  ctx.fillText('FUEL ' + Math.round(jet.fuel) + '%', lx, py + 82);
  AR.bar(ctx, lx, py + 90, lw, 8, jet.fuel / 100, jet.fuel > 30 ? '#2ee6c8' : '#ff5a5a');
  ctx.fillText('THR ' + Math.round(jet.throttle * 100) + '%', lx, py + 116);
  AR.bar(ctx, lx, py + 124, lw, 8, jet.throttle, '#7db8ff');
  ctx.fillStyle = jet.afterburner ? '#ffd75e' : 'rgba(234,252,255,0.55)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText(jet.afterburner ? 'AFTERBURNER ENGAGED' : 'AFTERBURNER READY', lx, py + 150);

  // Bottom-right: HULL INTEGRITY + systems rows.
  var qx = W - 264, qy = AR.H - 178;
  AR.panel(ctx, qx, qy, 250, 164);
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#eafcff';
  ctx.fillText('HULL INTEGRITY', qx + 14, qy + 22);
  ctx.textAlign = 'right';
  ctx.fillText(Math.round(jet.hull) + '%', qx + 236, qy + 22);
  AR.bar(ctx, qx + 14, qy + 30, 222, 10, jet.hull / 100, '#2ee6c8');
  var sys = [
    ['ENG', 0.98, '98%'], ['NAV', 1, 'LOCKED'], ['COM', 1, 'OPEN'],
    ['FLAPS', 0.8, 'SET'], ['GEAR', jet.z < 60 ? 1 : 0.4, jet.z < 60 ? 'DOWN' : 'UP']
  ];
  ctx.font = '12px system-ui, sans-serif';
  for (var s = 0; s < sys.length; s++) {
    var sy = qy + 58 + s * 19;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9be8ff';
    ctx.fillText(sys[s][0], qx + 14, sy);
    AR.bar(ctx, qx + 66, sy - 9, 110, 7, sys[s][1], '#7db8ff');
    ctx.textAlign = 'right';
    ctx.fillStyle = '#eafcff';
    ctx.fillText(sys[s][2], qx + 236, sy);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(234,252,255,0.7)';
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText('WIND 250° · 6 KT', qx + 14, qy + 156);
  } // end of chase-view bottom panels

  // Left-centre flight data: altitude / speed / vertical speed.
  var fx = 14, fy = 210;
  AR.panel(ctx, fx, fy, 168, 108);
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7df9ff';
  ctx.fillText('ALT', fx + 12, fy + 24);
  ctx.fillText('SPD', fx + 12, fy + 52);
  ctx.fillText('V/S', fx + 12, fy + 80);
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(Math.round(jet.z * 3.28) + ' FT', fx + 156, fy + 24);
  ctx.fillText(Math.round(jet.speed * 1.94) + ' KT', fx + 156, fy + 52);
  var vs = Math.round(Math.sin(AR.deg2rad(jet.pitch)) * jet.speed * 196);
  ctx.fillText((vs >= 0 ? '+' : '') + vs + ' FPM', fx + 156, fy + 80);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = '#9be8ff';
  ctx.textAlign = 'left';
  ctx.fillText('STYLE ×' + jet.style.toFixed(2), fx + 12, fy + 100);

  // Radio line, bottom-centre, clear of both panels — in cockpit view it
  // lifts just above the glareshield so it never covers the instruments.
  if (radioLine) {
    ctx.font = '13px system-ui, sans-serif';
    var rw2 = ctx.measureText(radioLine).width + 28;
    var rx = (W - rw2) / 2, ry = view === 'cockpit' ? 424 : AR.H - 52;
    AR.panel(ctx, rx, ry, rw2, 30);
    ctx.fillStyle = '#ffe9a8';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(radioLine, W / 2, ry + 16);
    ctx.textBaseline = 'alphabetic';
  }
};

// --- Full dense cockpit: panel, yoke, consoles, canopy frame. ---
AR.drawCockpit = function (ctx, jet, t) {
  var W = AR.W, H = AR.H;
  // Canopy frame: side pillars, centre post, glareshield.
  ctx.save();
  ctx.fillStyle = '#0d0718';
  // Side pillars with rivet detail.
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(150, 0); ctx.lineTo(96, 300); ctx.lineTo(0, 420);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0); ctx.lineTo(W - 150, 0); ctx.lineTo(W - 96, 300); ctx.lineTo(W, 420);
  ctx.closePath(); ctx.fill();
  // Centre post (slim, no rivet dots — they read as a ruler).
  ctx.fillRect(W / 2 - 5, 0, 10, 300);
  // Glareshield along the top of the panel.
  ctx.fillStyle = '#120a20';
  ctx.beginPath();
  ctx.moveTo(0, 470); ctx.lineTo(W, 470); ctx.lineTo(W, 440); ctx.lineTo(0, 440);
  ctx.closePath(); ctx.fill();
  ctx.restore();

  // Instrument panel: full width, deep, layered.
  var py = 470, ph = H - py;
  ctx.fillStyle = '#171226';
  ctx.fillRect(0, py, W, ph);
  ctx.strokeStyle = 'rgba(125,249,255,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, py + 0.5, W - 1, ph - 1);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fillRect(0, py, W, 10);

  function dial(cx, cy, r, label, frac, color) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, AR.TAU);
    ctx.fillStyle = '#0a0616'; ctx.fill();
    ctx.strokeStyle = '#3a2a55'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = 'rgba(234,252,255,0.7)'; ctx.lineWidth = 1;
    for (var a = -120; a <= 120; a += 30) {
      var ar = AR.deg2rad(a - 90);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ar) * (r - 8), cy + Math.sin(ar) * (r - 8));
      ctx.lineTo(cx + Math.cos(ar) * (r - 3), cy + Math.sin(ar) * (r - 3));
      ctx.stroke();
    }
    var na = AR.deg2rad(-120 + 240 * AR.clamp(frac, 0, 1) - 90);
    ctx.strokeStyle = color || '#2ee6c8'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * (r - 6), cy + Math.sin(na) * (r - 6));
    ctx.stroke();
    ctx.fillStyle = '#eafcff';
    ctx.beginPath(); ctx.arc(cx, cy, 3, 0, AR.TAU); ctx.fill();
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9be8ff';
    ctx.fillText(label, cx, cy + r + 13);
    ctx.restore();
  }

  // Centre PFD: artificial horizon + pitch ladder + bank pointer.
  var pcx = W / 2, pcy = py + 92, pr = 62;
  ctx.save();
  ctx.beginPath(); ctx.arc(pcx, pcy, pr, 0, AR.TAU); ctx.clip();
  ctx.fillStyle = '#1a5f8a'; ctx.fillRect(pcx - pr, pcy - pr, pr * 2, pr);
  ctx.fillStyle = '#3a2410'; ctx.fillRect(pcx - pr, pcy, pr * 2, pr);
  ctx.save();
  ctx.translate(pcx, pcy);
  ctx.rotate(AR.deg2rad(-jet.roll * 0.5));
  ctx.translate(0, AR.clamp(jet.pitch, -20, 20) * 1.6);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5;
  for (var pl = -20; pl <= 20; pl += 10) {
    var pw = pl === 0 ? 70 : 34;
    ctx.beginPath(); ctx.moveTo(-pw / 2, -pl * 2.4); ctx.lineTo(pw / 2, -pl * 2.4); ctx.stroke();
  }
  ctx.restore();
  // Flight-path marker.
  ctx.strokeStyle = '#2ee6c8'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(pcx, pcy + 14, 7, 0, AR.TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(pcx - 12, pcy + 14); ctx.lineTo(pcx - 6, pcy + 14);
  ctx.moveTo(pcx + 6, pcy + 14); ctx.lineTo(pcx + 12, pcy + 14);
  ctx.moveTo(pcx, pcy + 7); ctx.lineTo(pcx, pcy + 2);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#3a2a55'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(pcx, pcy, pr, 0, AR.TAU); ctx.stroke();
  // Bank pointer.
  ctx.save();
  ctx.translate(pcx, pcy);
  ctx.rotate(AR.deg2rad(-jet.roll * 0.5));
  ctx.fillStyle = '#ffd75e';
  ctx.beginPath(); ctx.moveTo(0, -pr - 2); ctx.lineTo(-6, -pr - 12); ctx.lineTo(6, -pr - 12); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9be8ff';
  ctx.fillText('PFD', pcx, pcy + pr + 13);

  // Airspeed tape (left of PFD) + altitude tape (right), moving numerals.
  function tape(x, y, w, h, value, unit, step, fmt) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = '#0a0616'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#3a2a55'; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    var mid = Math.round(value / step) * step;
    for (var v = mid - step * 3; v <= mid + step * 3; v += step) {
      var yy = y + h / 2 - (v - value) / step * 22;
      if (yy < y + 4 || yy > y + h - 4) continue;
      ctx.fillStyle = v === mid ? '#ffd75e' : '#9be8ff';
      ctx.fillText(fmt(v), x + 6, yy + 4);
      ctx.strokeStyle = 'rgba(234,252,255,0.5)';
      ctx.beginPath(); ctx.moveTo(x + w - 12, yy); ctx.lineTo(x + w - 4, yy); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#eafcff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(fmt(Math.round(value)) + ' ' + unit, x + w / 2, y + h + 15);
  }
  tape(pcx - 218, py + 30, 96, 124, jet.speed * 1.94, 'KT', 20, function (v) { return String(Math.round(v)); });
  tape(pcx + 122, py + 30, 96, 124, jet.z * 3.28, 'FT', 100, function (v) { return String(Math.round(v)); });

  // VSI, heading rose, turn coordinator.
  dial(pcx - 300, py + 92, 34, 'VSI', AR.clamp(0.5 + Math.sin(AR.deg2rad(jet.pitch)) * 2, 0, 1), '#7db8ff');
  dial(pcx + 300, py + 92, 34, 'HDG', (((jet.heading % 360) + 360) % 360) / 360, '#ffd75e');
  // Turn coordinator with slip ball.
  var tcx = pcx - 300, tcy = py + 178;
  ctx.save();
  ctx.beginPath(); ctx.arc(tcx, tcy, 22, 0, AR.TAU);
  ctx.fillStyle = '#0a0616'; ctx.fill(); ctx.strokeStyle = '#3a2a55'; ctx.lineWidth = 2; ctx.stroke();
  ctx.save();
  ctx.translate(tcx, tcy); ctx.rotate(AR.deg2rad(-jet.roll * 0.4));
  ctx.fillStyle = '#eafcff';
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(-7, 10); ctx.lineTo(7, 10); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#2ee6c8';
  ctx.beginPath(); ctx.arc(tcx + AR.clamp(-jet.roll * 0.2, -8, 8), tcy + 14, 4, 0, AR.TAU); ctx.fill();
  ctx.restore();
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.fillStyle = '#9be8ff';
  ctx.fillText('TURN', tcx, tcy + 36);
  ctx.fillText('COORD', tcx, tcy + 47);

  // Engine dials: RPM, EGT, fuel flow.
  dial(pcx + 300, py + 178, 26, 'RPM', 0.55 + jet.throttle * 0.4, '#2ee6c8');
  dial(pcx + 372, py + 92, 26, 'EGT', 0.5 + jet.throttle * 0.35, '#ff9d5c');
  dial(pcx + 372, py + 178, 26, 'FLOW', jet.afterburner ? 0.95 : 0.4 + jet.throttle * 0.3, '#7db8ff');

  // Fuel gauge + throttle quadrant.
  var fx = pcx - 380, fy = py + 178;
  ctx.fillStyle = '#0a0616';
  ctx.fillRect(fx, fy - 12, 90, 12);
  AR.bar(ctx, fx, fy - 12, 90, 12, jet.fuel / 100, jet.fuel > 30 ? '#2ee6c8' : '#ff5a5a');
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.fillStyle = '#9be8ff';
  ctx.fillText('FUEL ' + Math.round(jet.fuel) + '%', fx, fy + 22);
  // Throttle quadrant: two levers with detents.
  var qx = pcx + 428, qy = py + 40;
  ctx.fillStyle = '#0a0616';
  ctx.fillRect(qx, qy, 56, 120);
  ctx.strokeStyle = '#3a2a55'; ctx.strokeRect(qx + 0.5, qy + 0.5, 56, 120);
  for (var dt2 = 0; dt2 <= 4; dt2++) {
    ctx.strokeStyle = 'rgba(234,252,255,0.4)';
    ctx.beginPath(); ctx.moveTo(qx + 4, qy + 12 + dt2 * 26); ctx.lineTo(qx + 52, qy + 12 + dt2 * 26); ctx.stroke();
  }
  for (var lv = 0; lv < 2; lv++) {
    var ly = qy + 108 - jet.throttle * 96 - lv * 4;
    ctx.fillStyle = '#c3d2e6';
    ctx.fillRect(qx + 12 + lv * 22, ly - 4, 12, 16);
    ctx.fillStyle = '#2ee6c8';
    ctx.fillRect(qx + 12 + lv * 22, ly - 4, 12, 4);
  }
  ctx.fillStyle = '#9be8ff';
  ctx.fillText('THR', qx + 10, qy + 136);

  // Annunciator row: lit warning lights, tucked just under the
  // glareshield so they never cover the PFD, the tapes or the yoke.
  var ann = [['GEAR', jet.z < 60, '#2ee6c8'], ['FLAPS', true, '#2ee6c8'], ['AB', jet.afterburner, '#ffd75e'], ['NAV', true, '#7db8ff'], ['COM', true, '#7db8ff'], ['FUEL', jet.fuel < 30, '#ff5a5a']];
  for (var ai = 0; ai < ann.length; ai++) {
    var ax = pcx - 180 + ai * 62, ay = py + 8;
    ctx.fillStyle = ann[ai][1] ? ann[ai][2] : 'rgba(255,255,255,0.10)';
    ctx.fillRect(ax, ay, 52, 20);
    ctx.fillStyle = ann[ai][1] ? '#0a0616' : 'rgba(234,252,255,0.5)';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ann[ai][0], ax + 26, ay + 14);
  }

  // Yoke: grip + buttons rising from the lower centre.
  ctx.save();
  ctx.translate(pcx, H - 6);
  ctx.fillStyle = '#1c1428';
  ctx.beginPath();
  ctx.moveTo(-10, 0); ctx.lineTo(-8, -52); ctx.lineTo(8, -52); ctx.lineTo(10, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2c2140';
  ctx.beginPath();
  ctx.ellipse(0, -58, 46, 14, 0, 0, AR.TAU); ctx.fill();
  ctx.fillStyle = '#ff5a5a';
  ctx.beginPath(); ctx.arc(-24, -60, 4, 0, AR.TAU); ctx.fill();
  ctx.fillStyle = '#2ee6c8';
  ctx.beginPath(); ctx.arc(24, -60, 4, 0, AR.TAU); ctx.fill();
  ctx.restore();

  // Side consoles: labelled switches + knobs + breaker rows.
  function console_(x, y, w, h, flip) {
    ctx.fillStyle = '#141021';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(125,249,255,0.3)';
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.font = '9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    var labels = ['NAV', 'COM', 'LT', 'PITOT', 'FUEL', 'IGN'];
    for (var i = 0; i < 6; i++) {
      var sx = x + 16 + (i % 3) * ((w - 32) / 2);
      var sy = y + 22 + Math.floor(i / 3) * 34;
      ctx.fillStyle = i % 2 ? '#2ee6c8' : '#3a2a55';
      ctx.fillRect(sx - 7, sy - 10, 14, 8);
      ctx.fillStyle = '#9be8ff';
      ctx.fillText(labels[i], sx, sy + 8);
    }
    for (var k2 = 0; k2 < 4; k2++) {
      var kx = x + 20 + k2 * ((w - 40) / 3);
      ctx.beginPath(); ctx.arc(kx, y + h - 34, 9, 0, AR.TAU);
      ctx.fillStyle = '#0a0616'; ctx.fill();
      ctx.strokeStyle = '#3a2a55'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(kx, y + h - 34);
      ctx.lineTo(kx + Math.cos(-2 + k2 * 0.9) * 7, y + h - 34 + Math.sin(-2 + k2 * 0.9) * 7);
      ctx.strokeStyle = '#eafcff'; ctx.stroke();
    }
    ctx.fillStyle = '#9be8ff';
    ctx.fillText('CIRCUIT BREAKERS', x + w / 2, y + h - 12);
  }
  console_(8, py + 14, 150, 200);
  console_(W - 158, py + 14, 150, 200);
};

// --- Screens: title / briefing / pause / results / help. ---
AR.drawTitle = function (ctx, state, t) {
  var W = AR.W, H = AR.H;
  var cam = { x: 380, y: 900, z: 120, heading: 0, pitch: 2, roll: 0 };
  AR.drawSky(ctx, cam);
  AR.drawPlanet(ctx, cam, 0.95);
  AR.drawAsteroids(ctx, cam, t);
  AR.drawRidges(ctx, cam);
  // Lake + town in the lower half, screen-space composition.
  ctx.save();
  var lg = ctx.createLinearGradient(0, 330, 0, H);
  lg.addColorStop(0, '#5a2a86');
  lg.addColorStop(1, '#2a1140');
  ctx.fillStyle = lg;
  ctx.fillRect(0, 330, W, H - 330);
  for (var i = 0; i < 22; i++) {
    ctx.strokeStyle = 'rgba(220,190,255,' + (0.05 + 0.09 * AR.hash(i * 3 + 4)).toFixed(2) + ')';
    ctx.beginPath();
    var yy = 350 + i * 16;
    ctx.moveTo(120 + 60 * AR.hash(i * 7), yy);
    ctx.lineTo(560 + 120 * AR.hash(i * 11), yy);
    ctx.stroke();
  }
  ctx.restore();
  // Runway: near bottom-right, far upper-left — a diagonal band.
  var near = { x: 830, y: 716 }, far = { x: 560, y: 330 };
  ctx.save();
  ctx.fillStyle = '#2e2a33';
  ctx.beginPath();
  ctx.moveTo(near.x - 58, near.y); ctx.lineTo(far.x - 16, far.y);
  ctx.lineTo(far.x + 16, far.y); ctx.lineTo(near.x + 58, near.y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(240,240,240,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(near.x - 58, near.y); ctx.lineTo(far.x - 16, far.y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(near.x + 58, near.y); ctx.lineTo(far.x + 16, far.y); ctx.stroke();
  // Centreline dashes along the band.
  ctx.strokeStyle = '#f5f5f5';
  ctx.lineWidth = 3;
  for (var d = 0; d < 8; d++) {
    var f0 = d / 8, f1 = (d + 0.5) / 8;
    var x0 = near.x + (far.x - near.x) * f0, y0 = near.y + (far.y - near.y) * f0;
    var x1 = near.x + (far.x - near.x) * f1, y1 = near.y + (far.y - near.y) * f1;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  // Edge lights along the band.
  ctx.save();
  ctx.shadowColor = 'rgba(255,255,220,0.9)'; ctx.shadowBlur = 8;
  ctx.fillStyle = '#fff8d0';
  for (var e = 0; e <= 8; e++) {
    var fe = e / 8;
    var ex = near.x + (far.x - near.x) * fe, ey = near.y + (far.y - near.y) * fe;
    var half = 58 + (16 - 58) * fe;
    ctx.beginPath(); ctx.arc(ex - half, ey, 3, 0, AR.TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(ex + half, ey, 3, 0, AR.TAU); ctx.fill();
  }
  ctx.restore();
  // Far-end red lights + near green threshold lights.
  ctx.save();
  ctx.shadowColor = 'rgba(255,60,60,0.95)'; ctx.shadowBlur = 9;
  ctx.fillStyle = '#ff4040';
  ctx.beginPath(); ctx.arc(far.x - 12, far.y, 3.5, 0, AR.TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(far.x + 12, far.y, 3.5, 0, AR.TAU); ctx.fill();
  ctx.shadowColor = 'rgba(80,255,140,0.95)';
  ctx.fillStyle = '#4dff88';
  ctx.beginPath(); ctx.arc(near.x - 30, near.y - 2, 3.5, 0, AR.TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(near.x + 30, near.y - 2, 3.5, 0, AR.TAU); ctx.fill();
  ctx.restore();
  ctx.restore();
  // Town: pitched-roof buildings with lit windows beside the runway,
  // staggered (never a rigid grid) with varied heights and footprints.
  for (var b = 0; b < 9; b++) {
    var bx = 890 + (b % 3) * 115 + AR.hash(b * 13 + 1) * 26;
    var by = 462 + Math.floor(b / 3) * 76 + AR.hash(b * 17 + 2) * 18;
    var bw = 58 + 26 * AR.hash(b * 5), bh = 30 + 28 * AR.hash(b * 9);
    ctx.fillStyle = '#241a33';
    ctx.fillRect(bx, by - bh, bw, bh);
    ctx.fillStyle = '#3a2140';
    ctx.beginPath();
    ctx.moveTo(bx - 3, by - bh); ctx.lineTo(bx + bw / 2, by - bh - 16); ctx.lineTo(bx + bw + 3, by - bh);
    ctx.closePath(); ctx.fill();
    for (var w2 = 0; w2 < 3; w2++) {
      if (AR.hash(b * 17 + w2) < 0.7) {
        ctx.fillStyle = 'rgba(255,205,110,0.95)';
        ctx.fillRect(bx + 8 + w2 * (bw / 3), by - bh + 10, 9, 11);
      }
    }
  }
  // Flight-path dashed line: from the jet's nose toward the far end.
  // The jet sits high on the band (clear of the mode cards below), nose
  // pointing up-left ALONG the runway strip toward the far end.
  var jetPos = { x: 641, y: 446 };
  var noseDir = Math.atan2(far.y - near.y, far.x - near.x); // along the runway
  var nose = { x: jetPos.x + Math.cos(noseDir) * 190, y: jetPos.y + Math.sin(noseDir) * 190 };
  ctx.save();
  ctx.strokeStyle = 'rgba(125,249,255,0.85)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(nose.x, nose.y);
  ctx.lineTo(far.x, far.y - 30);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  // BIG parked jet, nose pointing ALONG the runway (toward the far end).
  // The side profile is drawn nose +x with dorsal -y; rotating it past 90 deg
  // would flip the dorsal downward, so mirror it vertically first: after the
  // flip, dorsal stays up-right and the gear stays down-left while the nose
  // points up-left along the runway strip.
  ctx.save();
  ctx.translate(jetPos.x, jetPos.y);
  ctx.rotate(noseDir);
  ctx.scale(0.85, -0.85);
  AR.drawJetSideAtOrigin(ctx, t);
  ctx.restore();
  // Fuel truck parked beside the runway, clear of the jet and the cards.
  ctx.save();
  ctx.translate(jetPos.x + 210, jetPos.y + 84);
  ctx.fillStyle = '#3a2a18';
  ctx.fillRect(-34, -26, 68, 26);
  ctx.fillStyle = '#c8a24a';
  ctx.fillRect(-30, -22, 40, 18);
  ctx.fillStyle = '#141a24';
  ctx.beginPath(); ctx.arc(-22, 4, 7, 0, AR.TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(20, 4, 7, 0, AR.TAU); ctx.fill();
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FUEL', -10, -8);
  ctx.restore();
  // Marshaller with lit batons, on the ground beside the runway.
  var mx = jetPos.x - 20, my = jetPos.y + 96;
  ctx.save();
  ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(mx - 8, my - 26); ctx.lineTo(mx - 22, my - 44); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mx + 8, my - 26); ctx.lineTo(mx + 22, my - 44); ctx.stroke();
  ctx.fillStyle = '#ff8c42';
  ctx.beginPath(); ctx.arc(mx, my - 34, 7, 0, AR.TAU); ctx.fill();
  ctx.fillRect(mx - 8, my - 28, 16, 28);
  ctx.restore();

  // Title card (top-left) + tagline.
  AR.panel(ctx, 28, 26, 560, 118);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('AURORA RIDGE', 48, 78);
  ctx.fillStyle = '#7df9ff';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('Dawn Valley Ring Run — Ten Rings Over the Mirror Lake', 48, 108);
  ctx.fillStyle = 'rgba(234,252,255,0.85)';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('Pilot Rani “Dawn” Kusuma · Tower and Pak Idrus on the radio · zero combat, pure flying', 48, 132);

  // Three run-mode cards (tall enough that no row collides).
  var modes = AR.WORLD.modes;
  for (var m = 0; m < 3; m++) {
    var cx = 28 + m * 296, cy = 560;
    AR.panel(ctx, cx, cy, 280, 118);
    var best = state.best[modes[m].id] || '—';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd75e';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('[' + modes[m].key + ']  ' + modes[m].name, cx + 14, cy + 26);
    ctx.fillStyle = 'rgba(234,252,255,0.9)';
    ctx.font = '12px system-ui, sans-serif';
    var words = modes[m].desc.split(' ');
    var line1 = '', line2 = '';
    for (var wi = 0; wi < words.length; wi++) {
      if ((line1 + ' ' + words[wi]).trim().length <= 34) line1 = (line1 + ' ' + words[wi]).trim();
      else line2 = (line2 + ' ' + words[wi]).trim();
    }
    ctx.fillText(line1, cx + 14, cy + 46);
    ctx.fillText(line2, cx + 14, cy + 63);
    ctx.fillStyle = '#2ee6c8';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('BEST GRADE: ' + best, cx + 14, cy + 86);
    ctx.fillStyle = 'rgba(234,252,255,0.65)';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('Press ' + modes[m].key + ' to fly', cx + 14, cy + 106);
  }
  // Controls strip + footer.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(234,252,255,0.9)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('ARROWS / WASD steer · SHIFT afterburner · V cockpit / chase · P pause · M mute · H help', W / 2, 700);
  ctx.fillStyle = 'rgba(234,252,255,0.6)';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('A make.fun entry — best-flight-game-20261126-0057 · free flight, no combat', W - 20, 76);
  ctx.textAlign = 'center';
};

// drawJetSide without its own translate (title screen positions it).
AR.drawJetSideAtOrigin = function (ctx, t) {
  ctx.save();
  ctx.scale(1, 1);
  // Reuse the side-profile drawing centred on the origin, nose along +x.
  ctx.translate(-10, 0);
  AR.drawJetSide(ctx, 0, 0, 1, t);
  ctx.restore();
};

AR.drawBriefing = function (ctx, state) {
  var W = AR.W, H = AR.H;
  ctx.fillStyle = 'rgba(10,4,24,0.88)';
  ctx.fillRect(0, 0, W, H);
  AR.panel(ctx, 90, 60, W - 180, H - 120);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('BRIEFING — ' + state.modeName, 120, 118);
  ctx.fillStyle = '#7df9ff';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('Pilot Rani “Dawn” Kusuma · Valley wind 250° at 6 kt · Fuel 100% · Afterburner burns fuel fast', 120, 148);
  // Route map: lake, runway, ring course.
  var mx = 140, my = 180, mw = 560, mh = 380;
  ctx.fillStyle = '#1a0b30';
  ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = 'rgba(125,249,255,0.4)';
  ctx.strokeRect(mx + 0.5, my + 0.5, mw - 1, mh - 1);
  ctx.fillStyle = '#5a2a86';
  ctx.fillRect(mx + 60, my + 20, 220, mh - 40); // lake
  ctx.fillStyle = '#2e2a33';
  ctx.fillRect(mx + 330, my + 30, 26, mh - 60); // runway
  ctx.fillStyle = '#fff8d0';
  for (var e = 0; e <= 8; e++) ctx.fillRect(mx + 330 - 3, my + 30 + e * (mh - 60) / 8 - 2, 3, 4);
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.fillText('RUNWAY 09', mx + 366, my + 40);
  ctx.fillText('MIRROR LAKE', mx + 80, my + 40);
  // Ring course polyline with numbered dots.
  var rings = AR.WORLD.rings;
  var total = state.jet.mode === 'lake' ? 5 : 10;
  ctx.strokeStyle = '#ffd75e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (var i = 0; i < total; i++) {
    var px = mx + 60 + ((rings[i].x + 620) / 1240) * 560;
    var py = my + mh - 20 - ((rings[i].y + 900) / 3500) * (mh - 40);
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  for (var j = 0; j < total; j++) {
    var qx = mx + 60 + ((rings[j].x + 620) / 1240) * 560;
    var qy = my + mh - 20 - ((rings[j].y + 900) / 3500) * (mh - 40);
    ctx.fillStyle = '#2ee6c8';
    ctx.beginPath(); ctx.arc(qx, qy, 9, 0, AR.TAU); ctx.fill();
    ctx.fillStyle = '#0a0616';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(j + 1), qx, qy + 3.5);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(234,252,255,0.9)';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('Fly the glowing rings in order, then land on runway 09.', 760, 220);
  ctx.fillText('Miss a ring: +10 s. Smooth flying builds your style', 760, 248);
  ctx.fillText('multiplier. Land on the centreline for the best grade.', 760, 276);
  ctx.fillStyle = '#ffd75e';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('Tower: “Ring one, low over the lake. You are looking good.”', 760, 330);
  ctx.fillStyle = 'rgba(234,252,255,0.85)';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('Pak Idrus: “Smooth hands, Rani. The mountain rewards the patient.”', 760, 360);
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PRESS ENTER TO FLY  ·  ESC FOR TITLE', W / 2, H - 96);
};

AR.drawPause = function (ctx) {
  ctx.fillStyle = 'rgba(8,4,22,0.72)';
  ctx.fillRect(0, 0, AR.W, AR.H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('PAUSED', AR.W / 2, 300);
  ctx.fillStyle = '#7df9ff';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('P resume · R restart run · L end run · H help · M mute', AR.W / 2, 350);
};

AR.drawResults = function (ctx, state) {
  var W = AR.W, H = AR.H;
  ctx.fillStyle = 'rgba(10,4,24,0.9)';
  ctx.fillRect(0, 0, W, H);
  AR.panel(ctx, 190, 70, W - 380, H - 140);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd75e';
  ctx.font = 'bold 88px system-ui, sans-serif';
  ctx.fillText(state.grade, W / 2, 200);
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(state.resultTitle, W / 2, 244);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(234,252,255,0.9)';
  var total = state.jet.mode === 'lake' ? 5 : state.jet.mode === 'dawn' ? 10 : 0;
  ctx.fillText('Rings ' + state.jet.ringsPassed + '/' + total + ' · Score ' + state.jet.score +
    ' · Time ' + AR.fmtTime(state.jet.time) + ' · Smooth ' + Math.round(state.jet.smooth) + '%', W / 2, 280);
  // Per-ring time chart (bars).
  var bars = state.ringTimes;
  var bx = 260, bw = (W - 520) / Math.max(1, bars.length);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#9be8ff';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('SECONDS PER RING', bx, 316);
  var maxT = Math.max.apply(null, bars.concat([10]));
  for (var i = 0; i < bars.length; i++) {
    var bh = (bars[i] / maxT) * 110;
    ctx.fillStyle = '#2ee6c8';
    ctx.fillRect(bx + i * bw + 4, 430 - bh, bw - 8, bh);
    ctx.fillStyle = '#eafcff';
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(bars[i])) + 's', bx + i * bw + bw / 2, 448);
    ctx.fillText('R' + (i + 1), bx + i * bw + bw / 2, 466);
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = '#7df9ff';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('Landing: ' + (state.landedClean ? 'clean, on the centreline' : 'ended away from the runway'), W / 2, 500);
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('BEST GRADE FOR THIS MODE: ' + (state.best[state.jet.mode] || '—'), W / 2, 540);
  ctx.fillStyle = 'rgba(234,252,255,0.85)';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('R — fly again · T — title screen', W / 2, 590);
};

AR.drawHelp = function (ctx) {
  ctx.fillStyle = 'rgba(10,4,24,0.92)';
  ctx.fillRect(0, 0, AR.W, AR.H);
  AR.panel(ctx, 340, 110, AR.W - 680, AR.H - 220);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#eafcff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('HOW TO FLY', 370, 160);
  var rows = [
    ['ARROWS / WASD', 'steer the jet'],
    ['SHIFT', 'afterburner (burns fuel)'],
    ['V', 'cockpit / chase camera'],
    ['P', 'pause'],
    ['L', 'end the run early'],
    ['M', 'mute sound'],
    ['1 / 2 / 3', 'Dawn Run / Lake Circuit / Free Flight'],
    ['ENTER', 'confirm / start'],
    ['R', 'restart the run'],
    ['H', 'this help screen']
  ];
  ctx.font = '15px system-ui, sans-serif';
  for (var i = 0; i < rows.length; i++) {
    var y = 200 + i * 34;
    ctx.fillStyle = '#ffd75e';
    ctx.fillText(rows[i][0], 370, y);
    ctx.fillStyle = 'rgba(234,252,255,0.9)';
    ctx.fillText(rows[i][1], 560, y);
  }
  ctx.fillStyle = '#7df9ff';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('ESC closes this screen.', 370, 200 + rows.length * 34 + 8);
};

// Landing-light pools thrown onto the runway surface ahead of the jet.
AR.drawLightPools = function (ctx, cam, jet) {
  var hr = AR.deg2rad(jet.heading);
  for (var i = 0; i < 2; i++) {
    var d = 60 + i * 70;
    var p = AR.project(cam, {
      x: jet.x + Math.sin(hr) * d,
      y: jet.y + Math.cos(hr) * d, z: 0.6
    });
    if (!p) continue;
    var r = AR.clamp(26 * p.s, 18, 110);
    var g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, 'rgba(255,250,220,0.42)');
    g.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.4, r * 0.7, 0, 0, AR.TAU); ctx.fill();
  }
};

// --- Master scene draw. ---
AR.drawScene = function (ctx, state, t) {
  var jet = state.jet;
  if (state.screen === 'title') { AR.drawTitle(ctx, state, t); return; }
  if (state.screen === 'briefing') { AR.drawBriefing(ctx, state); return; }
  if (state.screen === 'help') { AR.drawHelp(ctx); return; }
  // Flight / pause / results share the 3D world underneath.
  var cam = AR.makeCamera(jet, state.view);
  AR.drawSky(ctx, cam);
  AR.drawPlanet(ctx, cam, 1);
  AR.drawAsteroids(ctx, cam, t);
  AR.drawFloor(ctx, cam);
  AR.drawRidges(ctx, cam);
  AR.drawGround(ctx, cam, t);
  AR.drawRunway(ctx, cam, t);
  AR.drawTownForest(ctx, cam);
  AR.drawRings(ctx, cam, jet, t, state.view);
  if (state.view === 'chase' && state.screen === 'flight') {
    var js = state.jetScreen || { x: AR.W / 2, y: 470, scale: 1 };
    AR.drawJetChase(ctx, js.x, js.y, js.scale, jet.roll, jet.afterburner, t);
    if (state.lightPools) AR.drawLightPools(ctx, cam, jet);
  }
  if (state.view === 'cockpit' && state.screen === 'flight') {
    AR.drawCockpit(ctx, jet, t);
  }
  if (state.screen === 'flight' || state.screen === 'pause') {
    AR.drawHUD(ctx, jet, state.view, state.radioLine, t);
  }
  if (state.screen === 'pause') AR.drawPause(ctx);
  if (state.screen === 'results') AR.drawResults(ctx, state);
};
