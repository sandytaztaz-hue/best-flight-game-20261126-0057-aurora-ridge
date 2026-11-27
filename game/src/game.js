// game.js — Aurora Ridge game logic: screens, HUD, input, modes, scoring.
// Written fresh from the prose brief. Zero combat. Ring-run + landing.
'use strict';

var MODES = {
  dawn: { name: 'DAWN RUN', sub: 'The full 10-ring course through the valley', rings: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], time: 300, desc: 'Ten glowing rings over the mirror lake, then land on the lit strip.' },
  circuit: { name: 'LAKE CIRCUIT', sub: 'A short 5-ring loop low over the water', rings: [1, 2, 3, 5, 9], time: 180, desc: 'Five rings, low and fast over the mirror lake. A gentle warm-up.' },
  free: { name: 'FREE FLIGHT', sub: 'No timer — explore the valley at dawn', rings: [], time: 0, desc: 'No timer, no rings to chase. Just you, the valley, and first light.' }
};

var RADIO_LINES = [
  { who: 'TOWER', text: 'Dawn One, runway clear, wind calm off the lake.' },
  { who: 'PAK IDRUS', text: 'This valley wakes up slow, Rani. Fly it gentle.' },
  { who: 'TOWER', text: 'Ring one, low over the water — you are looking good.' },
  { who: 'PAK IDRUS', text: 'My grandfather fished this lake before the strip.' },
  { who: 'TOWER', text: 'Ring four, left over the pines, hold her steady.' },
  { who: 'PAK IDRUS', text: 'The pines remember every pilot who rushed. Do not rush.' },
  { who: 'TOWER', text: 'Ring seven, through the gap — nice and easy now.' },
  { who: 'PAK IDRUS', text: 'See the sun on the snow? That is the valley saying good morning.' },
  { who: 'TOWER', text: 'Final ring ahead, then bring her home to the strip.' },
  { who: 'TOWER', text: 'Dawn One, cleared to land, runway two-seven, centreline.' }
];

function Game() {
  this.jet = new JetState();
  this.audio = new AudioSys();
  this.screen = 'title'; // title | briefing | flight | pause | results | help
  this.mode = 'dawn';
  this.camMode = 'chase';
  this.camPos = { x: 0, y: 0, z: 0 };
  this.input = { left: false, right: false, up: false, down: false };
  this.rings = [];
  this.ringIndex = 0;
  this.score = 0; this.style = 1.0; this.smooth = 100;
  this.timeLeft = 0; this.elapsed = 0;
  this.wind = { x: 2.5, z: -1.0, label: 'W 6 kt' };
  this.radioIdx = 0; this.radioTimer = 0;
  this.runLog = []; // per-ring times
  this.best = {};
  try { this.best = JSON.parse(localStorage.getItem('auroraRidgeBest') || '{}'); } catch (e) { this.best = {}; }
  this.shotMode = null;
  this.buildHUD();
  this.showScreen('title');
}

Game.prototype.bestGrade = function (mode) {
  return this.best[mode] || '—';
};

Game.prototype.buildHUD = function () {
  var hud = document.getElementById('hud');
  hud.innerHTML = [
    '<div id="compass"><div id="compass-tape"></div><div id="compass-centre">▲</div></div>',
    '<div id="hud-top-right"><div id="hud-timer">--:--</div><div id="hud-rings">RING 0/10</div><div id="hud-score">SCORE 0</div></div>',
    '<div id="panel-left"><canvas id="radar" width="150" height="110"></canvas>',
    '<div id="gauge-rows"></div></div>',
    '<div id="panel-right"><div id="obj-title">OBJECTIVES</div><div id="obj-list"></div>',
    '<div id="style-row">STYLE <span id="style-mult">x1.0</span></div>',
    '<div id="wind-row">WIND <span id="wind-val">W 6 kt</span></div></div>',
    '<div id="radio-line"><span id="radio-who">TOWER</span><span id="radio-text"></span></div>',
    '<div id="next-ring"><span id="next-ring-label">NEXT RING</span><span id="next-ring-dist">— m</span></div>',
    '<div id="cockpit-panel"><div class="cp-gauge"><div class="cp-label">ALT</div><div class="cp-val" id="cp-alt">0</div></div>',
    '<div class="cp-gauge"><div class="cp-label">SPD</div><div class="cp-val" id="cp-spd">0</div></div>',
    '<div class="cp-gauge"><div class="cp-label">HDG</div><div class="cp-val" id="cp-hdg">000°</div></div>',
    '<div class="cp-gauge"><div class="cp-label">THR</div><div class="cp-bar"><div id="cp-thr" class="cp-fill"></div></div></div>',
    '<div class="cp-gauge"><div class="cp-label">FUEL</div><div class="cp-bar"><div id="cp-fuel" class="cp-fill fuel"></div></div></div></div>',
    '<div id="cockpit-frame"></div>',
    '<div id="fallback-note">2D VIEW — WebGL unavailable, flying on the backup renderer</div>'
  ].join('');
  var rows = [
    ['ALT', 'alt'], ['SPD', 'spd'], ['V/S', 'vs'], ['HDG', 'hdg'],
    ['THR', 'thr'], ['AB', 'ab'], ['FUEL', 'fuel'], ['WIND', 'wind']
  ];
  document.getElementById('gauge-rows').innerHTML = rows.map(function (r) {
    return '<div class="gauge-row"><span class="g-label">' + r[0] + '</span><span class="g-val" id="g-' + r[1] + '">—</span></div>';
  }).join('');
};

Game.prototype.showScreen = function (name) {
  this.screen = name;
  ['title', 'briefing', 'pause', 'results', 'help'].forEach(function (s) {
    var el = document.getElementById('screen-' + s);
    if (el) el.style.display = (s === name) ? 'flex' : 'none';
  });
  document.getElementById('hud').style.display = (name === 'flight' || name === 'pause') ? 'block' : 'none';
  // In cockpit view the canopy frame overlaps the screen edges, so the HUD
  // elements shift inward (see style.css #hud.cockpit rules).
  document.getElementById('hud').classList.toggle('cockpit', name === 'flight' && this.camMode === 'cockpit');
  document.getElementById('cockpit-panel').style.display = (name === 'flight' && this.camMode === 'cockpit') ? 'flex' : 'none';
  document.getElementById('cockpit-frame').style.display = (name === 'flight' && this.camMode === 'cockpit') ? 'block' : 'none';
  if (name === 'title') this.fillTitle();
  if (name === 'results') this.fillResults();
};

Game.prototype.fillTitle = function () {
  var self = this;
  document.getElementById('title-best').textContent =
    'BEST — DAWN RUN ' + self.bestGrade('dawn') + '  ·  LAKE CIRCUIT ' + self.bestGrade('circuit') + '  ·  FREE FLIGHT ' + self.bestGrade('free');
};

Game.prototype.startRun = function (mode) {
  this.mode = mode;
  var def = MODES[mode];
  this.jet.reset(mode);
  // Start parked on the strip, facing north; briefing covers the route.
  this.jet.x = WORLD.RUNWAY.x; this.jet.z = WORLD.RUNWAY.cz + 60;
  this.jet.y = WORLD.terrainHeight(this.jet.x, this.jet.z) + 2.2;
  this.jet.heading = Math.PI;
  this.rings = def.rings.map(function (id) {
    var r = WORLD.RINGS[id - 1];
    return { id: r.id, x: r.x, y: r.y, z: r.z, r: r.r, passed: false, missed: false };
  });
  this.ringIndex = 0;
  this.score = 0; this.style = 1.0; this.smooth = 100;
  this.elapsed = 0; this.timeLeft = def.time;
  this.radioIdx = 0; this.radioTimer = 0;
  this.runLog = [];
  this.camMode = 'chase';
  this.snapCamera();
  this.showBriefing();
};

Game.prototype.showBriefing = function () {
  var def = MODES[this.mode];
  document.getElementById('brief-title').textContent = def.name;
  document.getElementById('brief-desc').textContent = def.desc;
  document.getElementById('brief-meta').textContent =
    (def.rings.length ? def.rings.length + ' rings  ·  ' : 'Free flight  ·  ') +
    (def.time ? 'Time limit ' + fmtTime(def.time) + '  ·  ' : '') +
    'Wind W 6 kt  ·  Fuel 100%  ·  Pilot Rani “Dawn” Kusuma';
  this.drawRouteMap();
  this.showScreen('briefing');
};

Game.prototype.drawRouteMap = function () {
  var c = document.getElementById('route-map');
  if (!c) return;
  var ctx = c.getContext('2d');
  var w = c.width, h = c.height;
  ctx.clearRect(0, 0, w, h);
  // Valley floor.
  ctx.fillStyle = '#20301f'; ctx.fillRect(0, 0, w, h);
  // Lake.
  ctx.fillStyle = '#3d6f9e';
  ctx.beginPath(); ctx.ellipse(w * 0.42, h * 0.5, w * 0.16, h * 0.42, 0, 0, Math.PI * 2); ctx.fill();
  // Ridges.
  ctx.fillStyle = '#4a5a48';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.2, 0); ctx.lineTo(w * 0.24, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(w * 0.78, 0); ctx.lineTo(w * 0.74, h); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  // Runway.
  ctx.fillStyle = '#d8d8d0';
  ctx.fillRect(w * 0.68, h * 0.12, 5, h * 0.62);
  ctx.fillStyle = '#f2e6b8';
  ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('AIRSTRIP', w * 0.7, h * 0.1);
  // Ring course.
  var pts = this.rings.map(function (r) {
    return { x: w * 0.42 + (r.x / 300) * w * 0.2, y: h * 0.5 + ((r.z - 280) / 1100) * h * 0.48, id: r.id };
  });
  ctx.strokeStyle = '#7fe8ff'; ctx.lineWidth = 2;
  ctx.beginPath();
  pts.forEach(function (p, i) { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
  ctx.stroke();
  pts.forEach(function (p) {
    ctx.fillStyle = '#101418';
    ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7fe8ff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#eafcff'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('' + p.id, p.x, p.y + 3.5);
  });
  // Start marker.
  ctx.fillStyle = '#ffd27f';
  ctx.beginPath(); ctx.arc(w * 0.68, h * 0.72, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2e6b8'; ctx.font = '11px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('START', w * 0.7, h * 0.72 + 4);
};

Game.prototype.beginFlight = function () {
  this.showScreen('flight');
  this.radioTimer = 0.1;
  this.setRadio(0);
  this.audio.ensure();
};

Game.prototype.setRadio = function (idx) {
  var line = RADIO_LINES[idx % RADIO_LINES.length];
  document.getElementById('radio-who').textContent = line.who;
  document.getElementById('radio-text').textContent = '“' + line.text + '”';
  this.audio.radioSquelch();
};

Game.prototype.snapCamera = function () {
  var jet = this.jet;
  var fx = Math.sin(jet.heading), fz = -Math.cos(jet.heading);
  this.camPos.x = jet.x - fx * 20; this.camPos.y = jet.y + 5.5; this.camPos.z = jet.z - fz * 20;
};

Game.prototype.nextRing = function () {
  return this.rings[this.ringIndex] || null;
};

Game.prototype.update = function (dt) {
  if (this.screen !== 'flight') return;
  var jet = this.jet;
  jet.ab = !!this.input.ab;
  if (this.input.throttleUp) jet.throttle = clamp(jet.throttle + 0.6 * dt, 0.15, 1);
  if (this.input.throttleDown) jet.throttle = clamp(jet.throttle - 0.6 * dt, 0.15, 1);
  jet.update(dt, this.input, this.wind);
  this.elapsed += dt;
  if (this.mode !== 'free' && this.timeLeft > 0) {
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) { this.timeLeft = 0; this.endRun('time'); return; }
  }
  // Smooth-flying style: gentle banks build the multiplier.
  var bank = Math.abs(jet.roll);
  if (bank < 0.35) this.smooth = Math.min(100, this.smooth + 1.2 * dt);
  else this.smooth = Math.max(0, this.smooth - 6 * dt);
  this.style = 1 + (this.smooth / 100) * 2;
  // Ring checks.
  var ring = this.nextRing();
  if (ring) {
    var dx = jet.x - ring.x, dy = jet.y - ring.y, dz = jet.z - ring.z;
    var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < ring.r + 5) {
      ring.passed = true;
      this.runLog.push({ ring: ring.id, t: this.elapsed });
      var pts = Math.round(100 * this.style);
      this.score += pts;
      if (this.mode !== 'free') this.timeLeft += 8;
      this.audio.chime();
      this.ringIndex++;
      this.setRadio(this.ringIndex + 1);
      if (this.ringIndex >= this.rings.length) {
        this.setRadio(9);
      }
    } else if (this.ringIndex < this.rings.length) {
      // Missed only once the jet is actually airborne and well past the
      // ring along the course — never while still parked on the strip,
      // where every ring sits "behind" the jet's starting position.
      var ahead = !jet.onGround && (jet.z - ring.z) > 130 && Math.abs(jet.x - ring.x) > 60;
      if (ahead && !ring.missed) {
        ring.missed = true;
        this.runLog.push({ ring: ring.id, t: this.elapsed, missed: true });
        if (this.mode !== 'free') this.timeLeft = Math.max(0, this.timeLeft - 10);
        this.ringIndex++;
      }
    }
  }
  // Landing: on the strip, slow, centred.
  if (jet.onGround && jet.speed < 8 && jet.landed) {
    this.endRun('landed');
    return;
  }
  if (jet.crashed) { this.endRun('crashed'); return; }
  // Radio lines rotate slowly.
  this.radioTimer -= dt;
  if (this.radioTimer <= 0) {
    this.radioIdx++;
    this.setRadio(this.radioIdx);
    this.radioTimer = 9;
  }
  // Camera follow (chase): ease behind the jet.
  var fx = Math.sin(jet.heading), fz = -Math.cos(jet.heading);
  var tx = jet.x - fx * 20, ty = jet.y + 5.5 + Math.sin(jet.pitch) * 4, tz = jet.z - fz * 20;
  var k = Math.min(1, 4.5 * dt);
  this.camPos.x += (tx - this.camPos.x) * k;
  this.camPos.y += (ty - this.camPos.y) * k;
  this.camPos.z += (tz - this.camPos.z) * k;
  this.audio.setEngine(jet.throttle, jet.speed, !jet.onGround);
  this.updateHUD();
};

Game.prototype.gradeFor = function (outcome) {
  if (outcome === 'crashed' || outcome === 'time') return 'C';
  var ringsDone = this.rings.filter(function (r) { return r.passed; }).length;
  var total = this.rings.length || 1;
  var frac = ringsDone / total;
  if (outcome === 'landed' && frac >= 0.9 && this.smooth > 70) return 'S';
  if (frac >= 0.8 && this.smooth > 55) return 'A';
  if (frac >= 0.6) return 'B';
  return 'C';
};

Game.prototype.endRun = function (outcome) {
  var grade = this.gradeFor(outcome);
  this.outcome = outcome; this.grade = grade;
  var landingAcc = 0;
  if (outcome === 'landed') {
    var off = Math.abs(this.jet.x - WORLD.RUNWAY.x);
    landingAcc = Math.max(0, Math.round(100 - off * 3));
  }
  this.finalStats = {
    score: this.score, grade: grade, outcome: outcome,
    rings: this.rings.filter(function (r) { return r.passed; }).length,
    totalRings: this.rings.length,
    smooth: Math.round(this.smooth), landing: landingAcc,
    time: fmtTime(this.elapsed),
    ringLog: this.runLog.slice()
  };
  var prev = this.best[this.mode];
  var order = { 'S': 4, 'A': 3, 'B': 2, 'C': 1, '—': 0 };
  if (!prev || order[grade] > order[prev]) {
    this.best[this.mode] = grade;
    try { localStorage.setItem('auroraRidgeBest', JSON.stringify(this.best)); } catch (e) {}
  }
  if (outcome === 'landed') this.audio.rumble();
  this.showScreen('results');
};

Game.prototype.fillResults = function () {
  var s = this.finalStats;
  var outcomeText = { landed: 'LANDED CLEAN ON THE STRIP', crashed: 'RUN ENDED — THE VALLEY WINS THIS TIME', time: 'TIME UP OVER THE LAKE' }[s.outcome] || 'RUN COMPLETE';
  document.getElementById('res-grade').textContent = s.grade;
  document.getElementById('res-title').textContent = outcomeText;
  document.getElementById('res-mode').textContent = MODES[this.mode].name + '  ·  ' + s.time;
  var rows = [
    ['SCORE', '' + s.score],
    ['RINGS', s.rings + ' / ' + s.totalRings],
    ['SMOOTH FLYING', s.smooth + '%'],
    ['LANDING ACCURACY', s.landing + '%']
  ];
  document.getElementById('res-rows').innerHTML = rows.map(function (r) {
    return '<div class="res-row"><span>' + r[0] + '</span><span>' + r[1] + '</span></div>';
  }).join('');
  // Per-ring time chart.
  var chart = document.getElementById('res-chart');
  var bars = this.runLog.map(function (e) {
    var hgt = e.missed ? 8 : Math.max(10, Math.min(64, e.t * 2));
    return '<div class="chart-bar' + (e.missed ? ' missed' : '') + '" style="height:' + hgt + 'px" title="Ring ' + e.ring + '"></div>';
  }).join('');
  chart.innerHTML = bars || '<div class="chart-empty">No rings on this run — try Free Flight to learn the valley.</div>';
  document.getElementById('res-best').textContent = 'BEST GRADE FOR THIS MODE: ' + this.bestGrade(this.mode);
};

Game.prototype.updateHUD = function () {
  var jet = this.jet;
  var hdg = Math.round((rad2deg(jet.heading) + 360) % 360);
  var set = function (id, v) { var el = document.getElementById(id); if (el) el.textContent = v; };
  set('g-alt', Math.round(jet.y * 3.28) + ' ft');
  set('g-spd', Math.round(jet.speed * 1.94) + ' kt');
  set('g-vs', (jet.vspeed >= 0 ? '+' : '') + Math.round(jet.vspeed * 196.85) + ' fpm');
  set('g-hdg', ('00' + hdg).slice(-3) + '°');
  set('g-thr', Math.round(jet.throttle * 100) + '%');
  set('g-ab', jet.ab ? 'ON' : '—');
  set('g-fuel', Math.round(jet.fuel) + '%');
  set('g-wind', this.wind.label);
  set('hud-timer', this.mode === 'free' ? fmtTime(this.elapsed) : fmtTime(this.timeLeft));
  set('hud-rings', 'RING ' + this.ringIndex + '/' + this.rings.length);
  set('hud-score', 'SCORE ' + this.score);
  set('style-mult', 'x' + this.style.toFixed(1));
  set('wind-val', this.wind.label);
  var ring = this.nextRing();
  if (ring) {
    var d = Math.sqrt(Math.pow(jet.x - ring.x, 2) + Math.pow(jet.y - ring.y, 2) + Math.pow(jet.z - ring.z, 2));
    set('next-ring-dist', Math.round(d * 3.28) + ' ft');
    set('next-ring-label', 'NEXT RING ' + ring.id);
  } else {
    set('next-ring-dist', 'LAND');
    set('next-ring-label', 'LAND ON THE STRIP');
  }
  // Compass tape: heading marks scrolling under the centre caret.
  var tape = document.getElementById('compass-tape');
  if (tape) {
    var marks = [];
    for (var off = -60; off <= 60; off += 15) {
      var hh = ((hdg + off) % 360 + 360) % 360;
      var label = hh === 0 ? 'N' : hh === 90 ? 'E' : hh === 180 ? 'S' : hh === 270 ? 'W' : ('' + hh);
      marks.push('<span style="left:' + (50 + off * 0.55) + '%">' + label + '</span>');
    }
    tape.innerHTML = marks.join('');
  }
  // Cockpit gauges.
  set('cp-alt', Math.round(jet.y * 3.28));
  set('cp-spd', Math.round(jet.speed * 1.94));
  set('cp-hdg', ('00' + hdg).slice(-3) + '°');
  var thr = document.getElementById('cp-thr'); if (thr) thr.style.width = Math.round(jet.throttle * 100) + '%';
  var fuel = document.getElementById('cp-fuel'); if (fuel) fuel.style.width = Math.round(jet.fuel) + '%';
  // Objectives list.
  var obj = document.getElementById('obj-list');
  if (obj) {
    obj.innerHTML = this.rings.map(function (r, i) {
      var cls = r.passed ? 'done' : (i === this.ringIndex ? 'next' : '');
      return '<div class="obj-row ' + cls + '">' + (r.passed ? '✓' : r.missed ? '✕' : '○') + ' Ring ' + r.id + '</div>';
    }, this).join('') || '<div class="obj-row">Explore the valley</div>';
  }
  this.drawRadar();
};

Game.prototype.drawRadar = function () {
  var c = document.getElementById('radar');
  if (!c) return;
  var ctx = c.getContext('2d');
  var w = c.width, h = c.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(8,20,16,0.85)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(120,255,180,0.35)';
  ctx.beginPath(); ctx.arc(w / 2, h / 2, 44, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(w / 2, h / 2, 22, 0, Math.PI * 2); ctx.stroke();
  // Lake blob.
  ctx.fillStyle = 'rgba(90,160,220,0.5)';
  ctx.beginPath(); ctx.ellipse(w * 0.42, h * 0.5, 14, 38, 0, 0, Math.PI * 2); ctx.fill();
  // Runway.
  ctx.fillStyle = '#ffd27f';
  ctx.fillRect(w * 0.68, h * 0.12, 3, h * 0.7);
  // Rings.
  var self = this;
  this.rings.forEach(function (r, i) {
    var rx = w * 0.42 + (r.x / 300) * 26, ry = h * 0.5 + ((r.z - 280) / 1100) * h * 0.9;
    ctx.fillStyle = r.passed ? '#7fff9e' : (i === self.ringIndex ? '#ff5d5d' : '#7fe8ff');
    ctx.beginPath(); ctx.arc(rx, ry, i === self.ringIndex ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
  });
  // Jet.
  var jx = w * 0.42 + (this.jet.x / 300) * 26, jy = h * 0.5 + ((this.jet.z - 280) / 1100) * h * 0.9;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(jx, jy - 6); ctx.lineTo(jx + 4, jy + 5); ctx.lineTo(jx - 4, jy + 5);
  ctx.closePath(); ctx.fill();
  // Next-ring bearing line.
  var ring = this.nextRing();
  if (ring) {
    var rx2 = w * 0.42 + (ring.x / 300) * 26, ry2 = h * 0.5 + ((ring.z - 280) / 1100) * h * 0.9;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.moveTo(jx, jy); ctx.lineTo(rx2, ry2); ctx.stroke();
  }
};

Game.prototype.togglePause = function () {
  if (this.screen === 'flight') this.showScreen('pause');
  else if (this.screen === 'pause') this.showScreen('flight');
};

Game.prototype.toggleCamera = function () {
  this.camMode = this.camMode === 'chase' ? 'cockpit' : 'chase';
  if (this.screen === 'flight') this.showScreen('flight');
};

Game.prototype.handleKey = function (code, down) {
  var k = code;
  if (k === 'ArrowLeft' || k === 'KeyA') this.input.left = down;
  else if (k === 'ArrowRight' || k === 'KeyD') this.input.right = down;
  else if (k === 'ArrowUp' || k === 'KeyW') this.input.up = down;
  else if (k === 'ArrowDown' || k === 'KeyS') this.input.down = down;
  else if (k === 'ShiftLeft' || k === 'ShiftRight') this.input.ab = down;
  else if (k === 'KeyQ') this.input.throttleDown = down;
  else if (k === 'KeyE') this.input.throttleUp = down;
  if (!down) return;
  if (k === 'KeyM') { this.audio.ensure(); this.audio.toggleMute(); }
  else if (k === 'KeyV') { if (this.screen === 'flight') this.toggleCamera(); }
  else if (k === 'KeyP') { if (this.screen === 'flight' || this.screen === 'pause') this.togglePause(); }
  else if (k === 'KeyR') { if (this.screen === 'results' || this.screen === 'flight') this.startRun(this.mode); }
  else if (k === 'Enter') {
    if (this.screen === 'briefing') this.beginFlight();
    else if (this.screen === 'results') this.showScreen('title');
  }
  else if (k === 'Escape') { if (this.screen === 'help') this.showScreen('title'); }
  else if (this.screen === 'title') {
    if (k === 'Digit1') this.startRun('dawn');
    else if (k === 'Digit2') this.startRun('circuit');
    else if (k === 'Digit3') this.startRun('free');
    else if (k === 'KeyH') this.showScreen('help');
  }
};

Game.prototype.bindUI = function () {
  var self = this;
  document.querySelectorAll('[data-mode]').forEach(function (el) {
    el.addEventListener('click', function () { self.audio.ensure(); self.startRun(el.getAttribute('data-mode')); });
  });
  document.getElementById('btn-fly').addEventListener('click', function () { self.beginFlight(); });
  document.getElementById('btn-back-title').addEventListener('click', function () { self.showScreen('title'); });
  document.getElementById('btn-resume').addEventListener('click', function () { self.togglePause(); });
  document.getElementById('btn-quit').addEventListener('click', function () { self.showScreen('title'); });
  document.getElementById('btn-again').addEventListener('click', function () { self.startRun(self.mode); });
  document.getElementById('btn-results-title').addEventListener('click', function () { self.showScreen('title'); });
  document.getElementById('btn-help').addEventListener('click', function () { self.showScreen('help'); });
  document.getElementById('btn-help-back').addEventListener('click', function () { self.showScreen('title'); });
  document.getElementById('btn-mute').addEventListener('click', function () {
    self.audio.ensure();
    var m = self.audio.toggleMute();
    document.getElementById('btn-mute').textContent = m ? 'SOUND: OFF' : 'SOUND: ON';
  });
  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    self.handleKey(e.code, true);
  });
  window.addEventListener('keyup', function (e) { self.handleKey(e.code, false); });
};

// State object handed to the renderer each frame.
Game.prototype.renderState = function () {
  var self = this;
  var ring = this.nextRing();
  return {
    jet: this.jet,
    camMode: this.screen === 'title' ? 'title' : this.camMode,
    camPos: this.camPos,
    nextRing: ring,
    ringVisible: function (r) {
      // In flight show only the course rings; on the title screen show all.
      if (self.screen === 'flight' || self.screen === 'pause') {
        return self.rings.some(function (cr) { return cr.id === r.id; });
      }
      return true;
    }
  };
};
