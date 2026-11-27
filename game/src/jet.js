// Aurora Ridge — jet.js: the twin-engine jet state, flight model, ring
// passes, landing. Pure numbers; rendering lives in render.js.
'use strict';

// Create a fresh jet at the valley start, heading north up the course.
AR.createJet = function (mode) {
  var s = AR.WORLD.start;
  return {
    x: s.x, y: s.y, z: s.z, heading: s.heading, pitch: 0, roll: 0,
    speed: s.speed, throttle: 0.62, afterburner: false,
    fuel: 100, hull: 100, airborne: false, landed: false,
    ringIndex: 0, ringsPassed: 0, ringsMissed: 0, score: 0,
    style: 1.0, smooth: 100, time: 0, mode: mode,
    prevRingDist: null, log: []
  };
};

// Course direction at a ring: from the previous ring (or start) to the next.
AR.ringCourseDir = function (i) {
  var rings = AR.WORLD.rings;
  var a = i === 0 ? AR.WORLD.start : rings[i - 1];
  var b = rings[i];
  var dx = b.x - a.x, dy = b.y - a.y;
  var len = Math.sqrt(dx * dx + dy * dy) || 1;
  return { x: dx / len, y: dy / len };
};

// Step the jet one frame. input: {left,right,up,down,ab} booleans.
// Returns an event string ('ring' | 'miss' | 'landed' | null).
AR.stepJet = function (jet, input, dt) {
  if (jet.landed) return null;
  dt = Math.min(dt, 0.05);
  jet.time += dt;

  // Steering: bank changes heading; pitch changes climb.
  var turnRate = 34 * (jet.speed / 80);
  if (input.left) { jet.heading -= turnRate * dt; jet.roll = AR.lerp(jet.roll, -38, dt * 4); }
  else if (input.right) { jet.heading += turnRate * dt; jet.roll = AR.lerp(jet.roll, 38, dt * 4); }
  else jet.roll = AR.lerp(jet.roll, 0, dt * 3);

  if (input.up) jet.pitch = AR.lerp(jet.pitch, 14, dt * 3);
  else if (input.down) jet.pitch = AR.lerp(jet.pitch, -16, dt * 3);
  else jet.pitch = AR.lerp(jet.pitch, 0, dt * 2);

  // Throttle + afterburner: speed target, fuel burn.
  jet.afterburner = !!input.ab && jet.fuel > 0;
  var target = 58 + jet.throttle * 42 + (jet.afterburner ? 34 : 0);
  jet.speed = AR.lerp(jet.speed, target, dt * 0.7);
  jet.fuel = Math.max(0, jet.fuel - dt * (0.22 + jet.throttle * 0.35 + (jet.afterburner ? 1.5 : 0)));
  if (jet.fuel <= 0) jet.throttle = Math.max(jet.throttle, 0.3);
  jet.fuelLow = jet.fuel < 25;

  // Gentle valley wind pushes the jet sideways.
  var wind = AR.WORLD.wind;
  var wx = Math.sin(AR.deg2rad(wind.dir)) * wind.speed * 0.12;
  var wy = Math.cos(AR.deg2rad(wind.dir)) * wind.speed * 0.12;

  var hr = AR.deg2rad(jet.heading);
  var fwd = { x: Math.sin(hr), y: Math.cos(hr) };
  var climb = Math.sin(AR.deg2rad(jet.pitch)) * jet.speed;
  jet.x += (fwd.x * jet.speed + wx) * dt;
  jet.y += (fwd.y * jet.speed + wy) * dt;
  jet.z += climb * dt;
  if (jet.z < 12) jet.z = 12; // valley floor safety; landing handled below
  if (jet.z > 420) jet.z = 420;
  if (jet.y > 2900) jet.y = 2900;
  if (jet.x < -1400) jet.x = -1400;
  if (jet.x > 1400) jet.x = 1400;

  // Smooth flying builds the style multiplier.
  var bank = Math.abs(jet.roll), pitchAbs = Math.abs(jet.pitch);
  if (bank < 22 && pitchAbs < 9) jet.smooth = Math.min(100, jet.smooth + dt * 2.2);
  else jet.smooth = Math.max(0, jet.smooth - dt * 3.5);
  jet.style = 1 + (jet.smooth / 100) * 0.5;

  var ev = null;
  // Ring pass / miss: signed distance along the ring's course direction.
  var rings = AR.WORLD.rings;
  var total = jet.mode === 'lake' ? 5 : jet.mode === 'dawn' ? 10 : 0;
  if (jet.ringIndex < total) {
    var ring = rings[jet.ringIndex];
    var dir = AR.ringCourseDir(jet.ringIndex);
    var along = (jet.x - ring.x) * dir.x + (jet.y - ring.y) * dir.y;
    if (jet.prevRingDist === null) jet.prevRingDist = along;
    if (jet.prevRingDist < 0 && along >= 0) {
      // Crossed the ring plane: radial distance decides pass or miss.
      var rx = jet.x - ring.x, ry = jet.y - ring.y, rz = jet.z - ring.z;
      var radial = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (radial <= ring.r) {
        jet.ringsPassed++;
        var pts = Math.round(100 * jet.style);
        jet.score += pts;
        jet.log.push('ring ' + (jet.ringIndex + 1) + ' passed +' + pts);
        jet.ringIndex++;
        jet.prevRingDist = null;
        ev = 'ring';
      } else {
        jet.ringsMissed++;
        jet.time += 10; // missed ring costs ten seconds
        jet.log.push('ring ' + (jet.ringIndex + 1) + ' missed +10s');
        jet.ringIndex++;
        jet.prevRingDist = null;
        ev = 'miss';
      }
    } else {
      jet.prevRingDist = along;
    }
  }

  // Landing: low, slow, over runway 09, after the course (or in free flight).
  var rw = AR.WORLD.runway;
  var overRunway = Math.abs(jet.x - rw.x) < rw.w / 2 + 14 &&
    jet.y > rw.y0 - 60 && jet.y < rw.y1 + 60;
  if (overRunway && jet.z <= 14 && jet.speed < 62 && jet.time > 3) {
    jet.landed = true;
    jet.z = 8;
    jet.log.push('landed runway 09');
    ev = 'landed';
  }
  if (jet.z <= 12 && !overRunway && jet.time > 3) {
    // Valley-floor touch outside the runway: rough field landing ends the run.
    jet.landed = true;
    jet.log.push('field landing');
    ev = 'landed';
  }
  if (!jet.airborne && jet.time > 1) jet.airborne = true;
  return ev;
};

// Grade from rings passed, smoothness and landing.
AR.gradeRun = function (jet, landedClean) {
  var total = jet.mode === 'lake' ? 5 : jet.mode === 'dawn' ? 10 : 0;
  var pct = total ? jet.ringsPassed / total : 1;
  var base = pct * 70 + (jet.smooth / 100) * 15 + (landedClean ? 15 : 0);
  if (base >= 92) return 'S';
  if (base >= 78) return 'A';
  if (base >= 60) return 'B';
  return 'C';
};
