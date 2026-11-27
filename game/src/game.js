/* game.js — AURORA RIDGE game logic: flight physics, ring course, landing,
   HUD (compass, radar, gauges), radio dialogue, screens, scoring, saves.
   Zero combat. Everything degrades cleanly if audio or WebGL is missing. */
'use strict';

var Game = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var BEST_KEY = 'aurora-ridge-best-v1';
  var GRADE_ORDER = { S: 4, A: 3, B: 2, C: 1, '—': 0 };

  var MODES = {
    dawn: { name: 'DAWN RUN', rings: WORLD.RINGS, par: 240, label: 'Dawn Run' },
    lake: { name: 'LAKE CIRCUIT', rings: WORLD.LAKE_RINGS, par: 120, label: 'Lake Circuit' },
    free: { name: 'FREE FLIGHT', rings: [], par: 0, label: 'Free Flight' },
  };

  var G = null; /* the live state */

  function newState() {
    return {
      screen: 'title', mode: 'dawn', camera: 'chase',
      jet: { x: 0, y: 60, z: -760, yaw: Math.PI, pitch: 0, roll: 0, speed: 55, throttle: 0.62, fuel: 100 },
      afterburner: false, wind: 3, /* m/s from the east, pushes west */
      rings: [], ringIdx: 0, ringTimes: [], score: 0, style: 1.0, styleSum: 0, styleN: 0,
      time: 0, penalty: 0, landed: false, crashed: false, landAcc: 0,
      radioUntil: 0, radioShown: {}, msgUntil: 0, msgText: '',
      prevScreen: 'title', result: null, bounceUntil: 0,
      camEye: [0, 80, -800], camCenter: [0, 60, -700],
      shotMode: 0, frozenTime: 0,
    };
  }

  function bestGrades() {
    try {
      var raw = window.localStorage.getItem(BEST_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }
  function saveBest(mode, grade) {
    try {
      var b = bestGrades();
      if (GRADE_ORDER[grade] > GRADE_ORDER[b[mode] || '—']) {
        b[mode] = grade;
        window.localStorage.setItem(BEST_KEY, JSON.stringify(b));
      }
    } catch (e) { /* saves are optional */ }
  }

  /* ---------- screens ---------- */
  function show(id) {
    var ids = ['screen-title', 'screen-brief', 'screen-pause', 'screen-results', 'screen-help'];
    for (var i = 0; i < ids.length; i++) $(ids[i]).hidden = (ids[i] !== id);
    $('hud').hidden = !(id === null);
  }
  function showScreen(name) {
    G.screen = name;
    if (name === 'title') { show('screen-title'); refreshBestLabels(); }
    else if (name === 'brief') { show('screen-brief'); drawBrief(); }
    else if (name === 'fly') { show(null); }
    else if (name === 'pause') { show('screen-pause'); }
    else if (name === 'results') { show('screen-results'); }
    else if (name === 'help') { G.prevScreen = G.screen === 'help' ? G.prevScreen : G.screen; show('screen-help'); }
    $('cockpit').hidden = !(name === 'fly' && G.camera === 'cockpit');
  }
  function refreshBestLabels() {
    var b = bestGrades();
    $('best-dawn').textContent = 'BEST ' + (b.dawn || '—');
    $('best-lake').textContent = 'BEST ' + (b.lake || '—');
    $('best-free').textContent = 'BEST ' + (b.free || '—');
  }

  /* ---------- run setup ---------- */
  function startRun(mode) {
    G.mode = mode;
    var def = MODES[mode];
    G.rings = def.rings.map(function (r) {
      return { pos: [r[0], r[1], r[2]], name: r[3], state: 'todo', dir: [0, 0, 1] };
    });
    for (var i = 0; i < G.rings.length; i++) {
      var nxt = G.rings[Math.min(i + 1, G.rings.length - 1)];
      var dx = nxt.pos[0] - G.rings[i].pos[0], dz = nxt.pos[2] - G.rings[i].pos[2];
      var l = Math.hypot(dx, dz) || 1;
      G.rings[i].dir = [dx / l, 0, dz / l];
    }
    if (G.rings.length) G.rings[0].state = 'next';
    G.ringIdx = 0; G.ringTimes = []; G.score = 0; G.style = 1.0; G.styleSum = 0; G.styleN = 0;
    G.time = 0; G.penalty = 0; G.landed = false; G.crashed = false; G.landAcc = 0;
    G.radioShown = {}; G.msgUntil = 0; G.bounceUntil = 0; G.result = null;
    var j = G.jet;
    j.x = 0; j.y = 62; j.z = -780; j.yaw = Math.PI; j.pitch = 0; j.roll = 0;
    j.speed = 55; j.throttle = 0.62; j.fuel = 100;
    G.camEye = [0, 78, -812]; G.camCenter = [0, 60, -720];
    say('TOWER', WORLD.RADIO.tower[0], 6);
    showScreen('fly');
    AudioSys.stopTheme();
  }

  function quitToTitle() {
    AudioSys.startTheme();
    showScreen('title');
  }

  /* ---------- radio / messages ---------- */
  function say(speaker, text, secs) {
    $('radio-speaker').textContent = speaker;
    $('radio-text').textContent = text;
    $('radio-line').hidden = false;
    G.radioUntil = G.time + (secs || 5);
  }
  function centerMsg(text, secs) {
    $('center-msg').textContent = text;
    $('center-msg').hidden = false;
    G.msgUntil = G.time + (secs || 2.2);
  }

  /* ---------- physics ---------- */
  function forward(j) {
    var cp = Math.cos(j.pitch);
    return [-Math.sin(j.yaw) * cp, Math.sin(j.pitch), -Math.cos(j.yaw) * cp];
  }
  function headingDeg(j) {
    var f = forward(j);
    var h = Math.atan2(f[0], -f[2]) * 180 / Math.PI;
    return (h + 360) % 360;
  }

  function update(dt) {
    if (G.screen !== 'fly') return;
    var j = G.jet;
    var k = Keys.down;
    /* steering */
    var rollT = 0, pitchT = 0;
    if (k['ArrowLeft'] || k['KeyA']) rollT = -0.95;
    if (k['ArrowRight'] || k['KeyD']) rollT = 0.95;
    if (k['ArrowUp'] || k['KeyW']) pitchT = -0.42;
    if (k['ArrowDown'] || k['KeyS']) pitchT = 0.42;
    var prevRoll = j.roll, prevPitch = j.pitch;
    j.roll += (rollT - j.roll) * Math.min(1, dt * 3.2);
    j.pitch += (pitchT - j.pitch) * Math.min(1, dt * 2.6);
    j.yaw += -Math.sin(j.roll) * 0.55 * dt;
    /* gentle auto-level when hands off */
    if (rollT === 0) j.roll *= Math.max(0, 1 - dt * 0.9);
    if (pitchT === 0) j.pitch *= Math.max(0, 1 - dt * 0.7);
    /* speed + fuel */
    G.afterburner = !!(k['ShiftLeft'] || k['ShiftRight']) && j.fuel > 0;
    var target = G.afterburner ? 96 : 55;
    if (j.fuel <= 0) target = 32;
    j.speed += (target - j.speed) * Math.min(1, dt * 0.7);
    j.fuel = Math.max(0, j.fuel - dt * (G.afterburner ? 1.4 : 0.22));
    /* style: gentle flying raises the multiplier */
    var agitation = Math.abs(j.roll - prevRoll) / Math.max(dt, 0.001) + Math.abs(j.pitch - prevPitch) / Math.max(dt, 0.001);
    if (agitation < 0.55) G.style = Math.min(2.0, G.style + dt * 0.05);
    else if (agitation > 1.6) G.style = Math.max(1.0, G.style - dt * 0.35);
    G.styleSum += G.style; G.styleN++;
    /* move */
    var f = forward(j);
    j.x += f[0] * j.speed * dt - G.wind * dt;
    j.y += f[1] * j.speed * dt;
    j.z += f[2] * j.speed * dt;
    j.x = clamp(j.x, -640, 640); j.z = clamp(j.z, -940, 940);
    j.y = clamp(j.y, 4, 320);
    G.time += dt;
    AudioSys.setEngine(j.throttle + (G.afterburner ? 0.38 : 0), G.afterburner, j.speed * 1.944);

    /* rings */
    var cur = G.rings[G.ringIdx];
    if (cur) {
      var dx = j.x - cur.pos[0], dy = j.y - cur.pos[1], dz = j.z - cur.pos[2];
      var dist = Math.hypot(dx, dy, dz);
      if (dist < 12.5) passRing(cur);
      else {
        var toRing = [cur.pos[0] - j.x, cur.pos[1] - j.y, cur.pos[2] - j.z];
        var behind = (f[0] * toRing[0] + f[1] * toRing[1] + f[2] * toRing[2]) < 0;
        if (behind && dist > 70) missRing(cur);
      }
    }
    /* radio lines by ring */
    var idx = G.ringIdx;
    if (idx === 3 && !G.radioShown.t1) { G.radioShown.t1 = 1; say('TOWER', WORLD.RADIO.tower[1], 5); }
    if (idx === 5 && !G.radioShown.i1) { G.radioShown.i1 = 1; say('PAK IDRUS', WORLD.RADIO.idrus[1], 5); }
    if (idx === 7 && !G.radioShown.i2) { G.radioShown.i2 = 1; say('PAK IDRUS', WORLD.RADIO.idrus[2], 5); }
    if (idx === G.rings.length - 1 && G.rings.length && !G.radioShown.t2) {
      G.radioShown.t2 = 1; say('TOWER', WORLD.RADIO.tower[2], 5);
    }
    /* hide expired radio / message */
    if (G.time > G.radioUntil) $('radio-line').hidden = true;
    if (G.time > G.msgUntil) $('center-msg').hidden = true;

    /* terrain / water collision + landing */
    var ground = WORLD.terrainHeight(j.x, j.z);
    var overLake = WORLD.lakeT(j.x, j.z) < 1;
    var overRunway = Math.abs(j.x - WORLD.RUNWAY.cx) < 12 && j.z > WORLD.RUNWAY.cz - WORLD.RUNWAY.len / 2 && j.z < WORLD.RUNWAY.cz + WORLD.RUNWAY.len / 2;
    var allRingsDone = G.rings.length === 0 || G.ringIdx >= G.rings.length;
    if (overRunway && allRingsDone && j.y < WORLD.RUNWAY.y + 4.5 && G.time > G.bounceUntil) {
      if (j.speed < 74 && Math.abs(j.pitch) < 0.28 && Math.abs(j.roll) < 0.32) {
        G.landAcc = clamp(1 - Math.abs(j.x - WORLD.RUNWAY.cx) / 12, 0, 1);
        land();
      } else {
        j.y = WORLD.RUNWAY.y + 5.5;
        j.speed *= 0.985;
        G.bounceUntil = G.time + 3;
        centerMsg('TOO FAST — GO AROUND', 2.5);
        AudioSys.thud();
      }
    } else if ((overLake && j.y < 5) || (!overRunway && j.y < ground + 3)) {
      crash(overLake ? 'ditched in the mirror lake' : 'clipped the ridge');
    }
  }

  function passRing(ring) {
    ring.state = 'done';
    var bonus = 100 + Math.round(G.style * 50);
    G.score += bonus;
    G.ringTimes.push(G.time);
    G.ringIdx++;
    AudioSys.chime();
    centerMsg('RING ' + G.ringIdx + '/' + G.rings.length + '  +' + bonus, 2);
    var nxt = G.rings[G.ringIdx];
    if (nxt) nxt.state = 'next';
    else if (G.mode !== 'free') {
      say('TOWER', 'All rings clear, Rani. Bring her home to the runway — ground crew is waiting.', 6);
    }
  }
  function missRing(ring) {
    ring.state = 'done';
    G.penalty += 15;
    G.score = Math.max(0, G.score - 50);
    G.ringTimes.push(-1);
    G.ringIdx++;
    centerMsg('RING MISSED  +15s', 2);
    var nxt = G.rings[G.ringIdx];
    if (nxt) nxt.state = 'next';
  }

  function land() {
    G.landed = true;
    AudioSys.rumble();
    say('TOWER', WORLD.RADIO.tower[3], 6);
    finishRun(true);
  }
  function crash(why) {
    G.crashed = true;
    AudioSys.thud();
    finishRun(false, why);
  }

  function finishRun(landed, why) {
    var def = MODES[G.mode];
    var ringsHit = G.ringTimes.filter(function (t) { return t >= 0; }).length;
    var total = G.rings.length;
    var avgStyle = G.styleN ? G.styleSum / G.styleN : 1;
    var totalTime = G.time + G.penalty;
    var timeBonus = 0;
    if (landed && def.par > 0) timeBonus = Math.max(0, Math.round((def.par - totalTime) * 10));
    if (landed) G.score += Math.round(500 * G.landAcc) + timeBonus;
    var grade = 'C';
    if (landed && total > 0 && ringsHit === total && G.landAcc >= 0.8 && avgStyle >= 1.4) grade = 'S';
    else if (landed && total > 0 && ringsHit === total) grade = 'A';
    else if (landed && ringsHit >= Math.ceil(total * 0.8)) grade = 'B';
    else if (landed) grade = 'B';
    if (!landed) grade = 'C';
    if (G.mode === 'free' && landed) grade = avgStyle >= 1.4 ? 'S' : 'A';
    G.result = {
      landed: landed, why: why || '', grade: grade, ringsHit: ringsHit, total: total,
      time: totalTime, score: G.score, avgStyle: avgStyle, landAcc: G.landAcc,
      timeBonus: timeBonus, fuel: G.jet.fuel,
    };
    saveBest(G.mode, grade);
    showResults();
  }

  /* ---------- results ---------- */
  function showResults() {
    var r = G.result;
    G.screen = 'results';
    show('screen-results');
    $('res-head').textContent = r.landed ? 'RUN COMPLETE — ' + MODES[G.mode].name : 'RUN ENDED — ' + (r.why || 'flight over');
    $('res-grade').textContent = r.grade;
    var lines = [];
    lines.push('Rings: ' + r.ringsHit + ' / ' + r.total + (r.total ? '' : ' (free flight)'));
    lines.push('Time: ' + fmtTime(r.time) + (G.penalty ? '  (incl. +' + G.penalty + 's penalties)' : ''));
    lines.push('Score: ' + r.score + (r.timeBonus ? '  (time bonus +' + r.timeBonus + ')' : ''));
    lines.push('Smooth flying: ×' + r.avgStyle.toFixed(2) + ' average style');
    lines.push(r.landed ? 'Landing accuracy: ' + Math.round(r.landAcc * 100) + '% on the centreline' : 'No landing — ' + r.why);
    lines.push('Fuel remaining: ' + Math.round(r.fuel) + '%');
    $('res-lines').innerHTML = lines.map(function (l) { return '<div>' + l + '</div>'; }).join('');
    drawChart();
  }
  function drawChart() {
    var cv = $('res-chart'), c = cv.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, 560, 150);
    c.fillStyle = '#0a1428'; c.fillRect(0, 0, 560, 150);
    var times = G.ringTimes;
    if (!times.length) {
      c.fillStyle = '#9fc6ff'; c.font = '14px sans-serif'; c.textAlign = 'center';
      c.fillText('Free flight — no ring times to chart.', 280, 78);
      return;
    }
    var prev = 0, max = 1;
    var splits = times.map(function (t) { var s = t < 0 ? 0 : t - prev; prev = t < 0 ? prev : t; return s; });
    for (var i = 0; i < splits.length; i++) max = Math.max(max, splits[i]);
    var bw = 560 / splits.length;
    for (var j = 0; j < splits.length; j++) {
      var h = splits[j] > 0 ? (splits[j] / max) * 100 : 8;
      c.fillStyle = times[j] < 0 ? '#c05050' : '#ffd23c';
      c.fillRect(j * bw + 8, 128 - h, bw - 16, h);
      c.fillStyle = '#dbe9ff'; c.font = '11px sans-serif'; c.textAlign = 'center';
      c.fillText('R' + (j + 1), j * bw + bw / 2, 144);
      if (splits[j] > 0) c.fillText(splits[j].toFixed(1) + 's', j * bw + bw / 2, 120 - h);
    }
    c.fillStyle = '#9fc6ff'; c.font = '12px sans-serif'; c.textAlign = 'left';
    c.fillText('Seconds per ring (red = missed)', 10, 16);
  }

  /* ---------- briefing map ---------- */
  function drawBrief() {
    var def = MODES[G.mode];
    $('brief-title').textContent = def.name + ' — BRIEFING';
    var cv = $('brief-map'), c = cv.getContext('2d');
    if (c) {
      c.clearRect(0, 0, 560, 300);
      c.fillStyle = '#0a1428'; c.fillRect(0, 0, 560, 300);
      /* terrain tint bands */
      for (var y = 0; y < 300; y += 6) {
        for (var x = 0; x < 560; x += 6) {
          var wx = (x / 560) * 1300 - 650, wz = (y / 300) * 1900 - 950;
          var h = WORLD.terrainHeight(wx, wz);
          if (WORLD.lakeT(wx, wz) < 1) c.fillStyle = '#2c5a80';
          else if (h > 85) c.fillStyle = '#dfe6ee';
          else if (h > 55) c.fillStyle = '#5a564e';
          else if (h > 16) c.fillStyle = '#24401f';
          else c.fillStyle = '#3d5c2a';
          c.fillRect(x, y, 6, 6);
        }
      }
      var px = function (wx) { return (wx + 650) / 1300 * 560; };
      var py = function (wz) { return (wz + 950) / 1900 * 300; };
      /* runway */
      c.fillStyle = '#e8e8e8';
      c.fillRect(px(WORLD.RUNWAY.cx) - 3, py(WORLD.RUNWAY.cz - 130), 6, 42);
      /* route */
      var rings = def.rings;
      if (rings.length) {
        c.strokeStyle = '#ffd23c'; c.lineWidth = 2; c.beginPath();
        c.moveTo(px(0), py(-780));
        for (var i = 0; i < rings.length; i++) {
          c.lineTo(px(rings[i][0]), py(rings[i][2]));
          c.fillStyle = '#ffd23c';
          c.beginPath(); c.arc(px(rings[i][0]), py(rings[i][2]), 7, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#0b1020'; c.font = 'bold 9px sans-serif'; c.textAlign = 'center';
          c.fillText(String(i + 1), px(rings[i][0]), py(rings[i][2]) + 3);
        }
        c.lineTo(px(WORLD.RUNWAY.cx), py(WORLD.RUNWAY.cz));
        c.stroke();
      }
      c.fillStyle = '#7fe0a8'; c.font = 'bold 11px sans-serif'; c.textAlign = 'left';
      c.fillText('START', px(0) + 8, py(-780) + 4);
      c.fillText('RUNWAY', px(WORLD.RUNWAY.cx) + 8, py(WORLD.RUNWAY.cz) + 4);
    }
    var notes = [];
    if (G.mode === 'dawn') notes.push('Route: 10 rings from the north end of the mirror lake, through the rock gap, past the town — then land on the lit runway.');
    if (G.mode === 'lake') notes.push('Route: 5 rings low over the mirror lake. Short, fast, and all about smooth water-skimming turns.');
    if (G.mode === 'free') notes.push('Route: none. Explore the valley — the lake, the pines, the snow peaks, the airstrip town.');
    notes.push('Wind: 6 kt from the east — it will push you west; hold a touch of right bank on the long legs.');
    notes.push('Fuel: full tank. Afterburner (SHIFT) is fast and thirsty — save some for the final approach.');
    notes.push('Tower: Rani “Dawn” Kusuma flying. Pak Idrus on the radio between rings.');
    $('brief-text').textContent = notes.join('\n');
  }

  /* ---------- HUD ---------- */
  function drawCompass() {
    var cv = $('compass'), c = cv.getContext('2d');
    if (!c) return;
    var hdg = headingDeg(G.jet);
    c.clearRect(0, 0, 640, 44);
    c.fillStyle = '#0a1428'; c.fillRect(0, 0, 640, 44);
    c.textAlign = 'center'; c.font = 'bold 11px sans-serif';
    for (var d = -120; d <= 120; d += 5) {
      var a = (hdg + d + 360) % 360;
      var x = 320 + d * 2.4;
      var major = a % 30 === 0;
      c.strokeStyle = major ? '#cfe4ff' : 'rgba(160,190,255,0.5)';
      c.lineWidth = major ? 2 : 1;
      c.beginPath(); c.moveTo(x, major ? 8 : 16); c.lineTo(x, 26); c.stroke();
      if (major) {
        var label = a === 0 ? 'N' : a === 90 ? 'E' : a === 180 ? 'S' : a === 270 ? 'W' : String(a);
        c.fillStyle = '#eef4ff'; c.fillText(label, x, 40);
      }
    }
    c.fillStyle = '#ffd23c';
    c.beginPath(); c.moveTo(320, 2); c.lineTo(314, 10); c.lineTo(326, 10); c.closePath(); c.fill();
    c.font = 'bold 12px sans-serif';
    c.fillText(String(Math.round(hdg)).padStart(3, '0') + '°', 320, 40);
  }

  function drawRadar() {
    var cv = $('radar'), c = cv.getContext('2d');
    if (!c) return;
    var W2 = 220, H2 = 170;
    c.clearRect(0, 0, W2, H2);
    c.fillStyle = '#06101f'; c.fillRect(0, 0, W2, H2);
    var px = function (wx) { return (wx + 650) / 1300 * W2; };
    var py = function (wz) { return (wz + 950) / 1900 * H2; };
    /* lake */
    c.fillStyle = '#1d4a70';
    c.beginPath(); c.ellipse(px(0), py(-170), 175 / 1300 * W2, 360 / 1900 * H2, 0, 0, Math.PI * 2); c.fill();
    /* runway */
    c.fillStyle = '#e8e8e8';
    c.fillRect(px(140) - 2, py(300), 4, py(560) - py(300));
    /* town */
    c.fillStyle = '#ffd28a';
    c.fillRect(px(250) - 2, py(440) - 2, 4, 4);
    /* rings */
    for (var i = 0; i < G.rings.length; i++) {
      var r = G.rings[i];
      c.fillStyle = r.state === 'done' ? '#3fae6a' : r.state === 'next' ? '#ffd23c' : '#8fb8dd';
      c.beginPath(); c.arc(px(r.pos[0]), py(r.pos[2]), r.state === 'next' ? 5 : 3.5, 0, Math.PI * 2); c.fill();
    }
    /* jet */
    var hdg = headingDeg(G.jet) * Math.PI / 180;
    c.save();
    c.translate(px(G.jet.x), py(G.jet.z));
    c.rotate(hdg);
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(0, -7); c.lineTo(5, 6); c.lineTo(-5, 6); c.closePath(); c.fill();
    c.restore();
    /* next-ring bearing */
    var cur = G.rings[G.ringIdx];
    if (cur) {
      var dx = cur.pos[0] - G.jet.x, dz = cur.pos[2] - G.jet.z;
      var brg = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360;
      c.fillStyle = '#9fc6ff'; c.font = '11px sans-serif'; c.textAlign = 'left';
      c.fillText('BRG ' + String(Math.round(brg)).padStart(3, '0') + '°', 6, 14);
    }
  }

  function drawPanel() {
    var cv = $('panel-gauges'), c = cv.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, 1280, 118);
    var j = G.jet;
    function gauge(cx, label, drawFn) {
      c.save(); c.translate(cx, 52);
      c.fillStyle = '#101828'; c.beginPath(); c.arc(0, 0, 40, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#5f8fd0'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 40, 0, Math.PI * 2); c.stroke();
      drawFn();
      c.fillStyle = '#9fc6ff'; c.font = 'bold 10px sans-serif'; c.textAlign = 'center';
      c.fillText(label, 0, 55);
      c.restore();
    }
    gauge(120, 'ATTITUDE', function () {
      c.save();
      c.beginPath(); c.arc(0, 0, 38, 0, Math.PI * 2); c.clip();
      c.rotate(-j.roll);
      c.fillStyle = '#2a6db0'; c.fillRect(-40, -40, 80, 40 + clamp(j.pitch * 60, -36, 36));
      c.fillStyle = '#8a6a3c'; c.fillRect(-40, clamp(j.pitch * 60, -36, 36), 80, 40);
      c.restore();
      c.strokeStyle = '#ffd23c'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(-18, 0); c.lineTo(18, 0); c.stroke();
    });
    gauge(300, 'AIRSPEED KT', function () {
      var kt = j.speed * 1.944;
      c.strokeStyle = '#7fe0a8'; c.lineWidth = 3;
      var a = -Math.PI * 0.75 + clamp(kt / 220, 0, 1) * Math.PI * 1.5;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 32, Math.sin(a) * 32); c.stroke();
      c.fillStyle = '#fff'; c.font = 'bold 15px sans-serif'; c.textAlign = 'center';
      c.fillText(String(Math.round(kt)), 0, 6);
    });
    gauge(480, 'ALT FT', function () {
      var ft = (j.y - 2) * 3.28;
      c.strokeStyle = '#7fd4ff'; c.lineWidth = 3;
      var a = -Math.PI * 0.75 + clamp(ft / 1200, 0, 1) * Math.PI * 1.5;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 32, Math.sin(a) * 32); c.stroke();
      c.fillStyle = '#fff'; c.font = 'bold 15px sans-serif'; c.textAlign = 'center';
      c.fillText(String(Math.round(ft)), 0, 6);
    });
    gauge(660, 'HEADING', function () {
      var h = headingDeg(j);
      c.fillStyle = '#fff'; c.font = 'bold 16px sans-serif'; c.textAlign = 'center';
      c.fillText(String(Math.round(h)).padStart(3, '0') + '°', 0, 6);
      c.strokeStyle = '#ffd23c'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, -34); c.lineTo(0, -26); c.stroke();
    });
    gauge(840, 'FUEL %', function () {
      c.strokeStyle = '#3c8cff'; c.lineWidth = 3;
      var a = -Math.PI * 0.75 + clamp(j.fuel / 100, 0, 1) * Math.PI * 1.5;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 32, Math.sin(a) * 32); c.stroke();
      c.fillStyle = '#fff'; c.font = 'bold 15px sans-serif'; c.textAlign = 'center';
      c.fillText(String(Math.round(j.fuel)), 0, 6);
    });
    /* digital strip on the right */
    c.fillStyle = '#eef4ff'; c.font = 'bold 15px sans-serif'; c.textAlign = 'left';
    var cur = G.rings[G.ringIdx];
    c.fillText(cur ? 'NEXT  ' + cur.name.toUpperCase() : (G.mode === 'free' ? 'FREE FLIGHT — ENJOY THE VALLEY' : 'ALL RINGS CLEAR — LAND ON THE RUNWAY'), 940, 44);
    c.fillStyle = '#ffd23c'; c.font = 'bold 17px sans-serif';
    c.fillText('SCORE ' + G.score + '   STYLE ×' + G.style.toFixed(1) + '   ' + fmtTime(G.time + G.penalty), 940, 76);
  }

  function updateHUD() {
    var j = G.jet;
    $('hud-mode').textContent = MODES[G.mode].name;
    $('g-alt').textContent = Math.round((j.y - 2) * 3.28) + ' FT';
    $('g-spd').textContent = Math.round(j.speed * 1.944) + ' KT';
    $('g-vs').textContent = Math.round(Math.sin(j.pitch) * j.speed * 196.85) + ' FPM';
    $('g-hdg').textContent = String(Math.round(headingDeg(j))).padStart(3, '0') + '°';
    $('g-thr').textContent = Math.round(j.throttle * 100 + (G.afterburner ? 38 : 0)) + '%';
    $('bar-thr').style.width = Math.round(j.throttle * 100) + '%';
    $('bar-ab').style.width = G.afterburner ? '100%' : '0%';
    $('g-ab').textContent = G.afterburner ? 'ON' : 'OFF';
    $('bar-fuel').style.width = Math.round(j.fuel) + '%';
    $('g-fuel').textContent = Math.round(j.fuel) + '%';
    $('g-wind').textContent = '6 KT E';
    var cur = G.rings[G.ringIdx];
    if (G.mode === 'free') {
      $('ring-count').textContent = 'FREE FLIGHT';
      $('ring-dist').textContent = 'NO RINGS';
    } else if (cur) {
      $('ring-count').textContent = 'RING ' + (G.ringIdx + 1) + '/' + G.rings.length;
      $('ring-dist').textContent = fmtDist(Math.hypot(j.x - cur.pos[0], j.y - cur.pos[1], j.z - cur.pos[2]));
    } else {
      $('ring-count').textContent = 'RINGS CLEAR';
      $('ring-dist').textContent = 'LAND ON RUNWAY';
    }
    $('run-timer').textContent = fmtTime(G.time + G.penalty);
    $('style-box').textContent = 'STYLE ×' + G.style.toFixed(1);
    $('g-score').textContent = String(G.score);
    $('g-next').textContent = cur ? cur.name : (G.mode === 'free' ? 'Explore' : 'Runway 14');
    $('cam-tag').textContent = G.camera === 'cockpit' ? 'COCKPIT' : 'CHASE';
    drawCompass();
    drawRadar();
    if (G.camera === 'cockpit') drawPanel();
  }

  /* ---------- camera + render state ---------- */
  function renderState(time) {
    var j = G.jet, f = forward(j);
    var eye, center;
    if (G.screen === 'title') {
      /* parked jet seen from the south end of the runway looking north:
         jet on the strip, lake and north peaks behind it, town to the right. */
      eye = [140, 35, 620]; center = [118, 11, 480];
      return {
        eye: eye, center: center, up: [0, 1, 0],
        jetPos: [140, 11.5, 480], jetYaw: Math.PI, jetPitch: 0, jetRoll: 0,
        rings: G.rings, time: time, afterburner: false, hideJet: false,
      };
    }
    if (G.camera === 'cockpit') {
      eye = [j.x + f[0] * 1.2, j.y + 0.9, j.z + f[2] * 1.2];
      center = [eye[0] + f[0] * 60, eye[1] + f[1] * 60, eye[2] + f[2] * 60];
    } else {
      var want = [j.x - f[0] * 15, j.y - f[1] * 15 + 4.5, j.z - f[2] * 15];
      if (G.shotMode) {
        /* staged shots: snap the chase camera, never lerp into the frame */
        G.camEye = [want[0], want[1], want[2]];
      } else {
        var k = 0.3;
        G.camEye[0] += (want[0] - G.camEye[0]) * k;
        G.camEye[1] += (want[1] - G.camEye[1]) * k;
        G.camEye[2] += (want[2] - G.camEye[2]) * k;
      }
      eye = G.camEye;
      center = [j.x + f[0] * 24, j.y + f[1] * 24 + 1, j.z + f[2] * 24];
    }
    return {
      eye: eye, center: center, up: [0, 1, 0],
      jetPos: [j.x, j.y, j.z], jetYaw: j.yaw, jetPitch: j.pitch, jetRoll: j.roll,
      rings: G.rings, time: time, afterburner: G.afterburner,
      hideJet: G.camera === 'cockpit',
    };
  }

  /* ---------- input ---------- */
  var Keys = { down: {} };

  function onKeyDown(e) {
    Keys.down[e.code] = true;
    if (e.code === 'KeyM') {
      AudioSys.setMuted(!AudioSys.isMuted());
      $('mute-tag').hidden = !AudioSys.isMuted();
      return;
    }
    if (G.screen === 'title') {
      if (e.code === 'Digit1') { startRun('dawn'); }
      else if (e.code === 'Digit2') { startRun('lake'); }
      else if (e.code === 'Digit3') { startRun('free'); }
      else if (e.code === 'Enter') { showScreen('brief'); }
      else if (e.code === 'KeyH') { showScreen('help'); }
    } else if (G.screen === 'brief') {
      if (e.code === 'Enter') startRun(G.mode);
      else if (e.code === 'Escape') quitToTitle();
    } else if (G.screen === 'fly') {
      if (e.code === 'KeyP') showScreen('pause');
      else if (e.code === 'KeyV') {
        G.camera = G.camera === 'cockpit' ? 'chase' : 'cockpit';
        $('cockpit').hidden = G.camera !== 'cockpit';
      } else if (e.code === 'KeyR') startRun(G.mode);
      else if (e.code === 'Escape') quitToTitle();
    } else if (G.screen === 'pause') {
      if (e.code === 'KeyP' || e.code === 'Enter') showScreen('fly');
      else if (e.code === 'KeyR') quitToTitle();
    } else if (G.screen === 'results') {
      if (e.code === 'KeyR') startRun(G.mode);
      else if (e.code === 'Escape') quitToTitle();
    } else if (G.screen === 'help') {
      if (e.code === 'KeyH' || e.code === 'Escape' || e.code === 'Enter') showScreen(G.prevScreen === 'fly' ? 'pause' : 'title');
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
  }
  function onKeyUp(e) { Keys.down[e.code] = false; }

  function bindButtons() {
    var cards = document.querySelectorAll('.mode-card');
    for (var i = 0; i < cards.length; i++) {
      cards[i].addEventListener('click', function () {
        G.mode = this.getAttribute('data-mode');
        showScreen('brief');
      });
    }
    $('btn-fly').addEventListener('click', function () { startRun(G.mode); });
    $('btn-back').addEventListener('click', quitToTitle);
    $('btn-resume').addEventListener('click', function () { showScreen('fly'); });
    $('btn-quit').addEventListener('click', quitToTitle);
    $('btn-again').addEventListener('click', function () { startRun(G.mode); });
    $('btn-title').addEventListener('click', quitToTitle);
    $('btn-help').addEventListener('click', function () { showScreen('help'); });
    $('btn-help-close').addEventListener('click', function () { showScreen(G.prevScreen === 'fly' ? 'pause' : 'title'); });
  }

  function init() {
    G = newState();
    G.rings = MODES.dawn.rings.map(function (r) {
      return { pos: [r[0], r[1], r[2]], name: r[3], state: 'todo', dir: [0, 0, 1] };
    });
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    bindButtons();
    refreshBestLabels();
    showScreen('title');
  }

  return {
    init: init, update: update, updateHUD: updateHUD, renderState: renderState,
    startRun: startRun, quitToTitle: quitToTitle, showScreen: showScreen,
    get state() { return G; },
    get Keys() { return Keys; },
    MODES: MODES,
  };
})();
