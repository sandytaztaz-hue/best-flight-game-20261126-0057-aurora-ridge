/* AURORA RIDGE — jet.js. The light jet: flight model, ring passing, landing,
   scoring and grades. Written fresh from the design brief. Zero combat. */
'use strict';
(function (global) {
  var U = global.AuroraUtil;
  var W = global.AuroraWorld;

  function makeJet() {
    return {
      x: 0, y: 58, z: -140, hdg: 0, pitch: 0, bank: 0,
      speed: 118, throttle: 0.62, fuel: 100, afterburner: false,
      gearDown: false, flaps: 0, landed: false, crashed: false,
      ringsPassed: 0, ringsMissed: 0, points: 0, style: 1.0,
      smoothTime: 0, roughTime: 0, time: 0, landOffset: null, landSpeed: null
    };
  }
  /* input: {left,right,up,down,thrUp,thrDown,afterburner} — keys held this frame. */
  function step(jet, input, dt, mode) {
    if (jet.landed || jet.crashed) return;
    jet.time += dt;
    /* Steering: bank into turns, pitch with elevator. Gentle inputs build style. */
    var turnRate = 1.05;
    var targetBank = 0;
    if (input.left) targetBank = 0.72;
    if (input.right) targetBank = -0.72;
    jet.bank += (targetBank - jet.bank) * Math.min(1, dt * 3.2);
    jet.hdg -= jet.bank * turnRate * dt;
    var targetPitch = 0;
    if (input.up) targetPitch = 0.30;
    if (input.down) targetPitch = -0.34;
    jet.pitch += (targetPitch - jet.pitch) * Math.min(1, dt * 2.6);
    if (input.thrUp) jet.throttle = U.clamp(jet.throttle + dt * 0.45, 0, 1);
    if (input.thrDown) jet.throttle = U.clamp(jet.throttle - dt * 0.45, 0, 1);
    jet.afterburner = !!input.afterburner && jet.fuel > 0.5;
    var targetSpeed = 55 + jet.throttle * 135 + (jet.afterburner ? 95 : 0);
    jet.speed += (targetSpeed - jet.speed) * Math.min(1, dt * 0.55);
    jet.fuel = Math.max(0, jet.fuel - dt * (0.16 + jet.throttle * 0.35 + (jet.afterburner ? 1.5 : 0)));
    /* Wind pushes the jet sideways, gently. */
    var windRad = U.rad(W.WIND.fromDeg);
    var wx = Math.sin(windRad) * W.WIND.speed, wz = Math.cos(windRad) * W.WIND.speed;
    var climb = Math.sin(jet.pitch) * jet.speed;
    jet.x += (Math.sin(jet.hdg) * Math.cos(jet.pitch) * jet.speed + wx * 0.35) * dt;
    jet.z += (Math.cos(jet.hdg) * Math.cos(jet.pitch) * jet.speed + wz * 0.35) * dt;
    jet.y += climb * dt;
    if (jet.y < 4) jet.y = 4;
    /* Style: smooth flying (small bank rate, steady pitch) grows the multiplier. */
    var rough = Math.abs(jet.bank) > 0.55 || Math.abs(jet.pitch) > 0.26;
    if (rough) { jet.roughTime += dt; jet.style = Math.max(1.0, jet.style - dt * 0.25); }
    else { jet.smoothTime += dt; jet.style = Math.min(2.5, jet.style + dt * 0.05); }
    /* Terrain collision: touching a ridge ends the run. */
    var gh = W.height(jet.x, jet.z);
    if (!W.inLake(jet.x, jet.z) && jet.y <= gh + 2.5) {
      jet.crashed = true;
      return;
    }
    if (W.inLake(jet.x, jet.z) && jet.y <= 1.2) { jet.crashed = true; return; }
    /* Runway touchdown: low, slow, over the strip. */
    var rw = W.RUNWAY;
    if (jet.y <= 5.5 && Math.abs(jet.x - rw.x) < rw.w / 2 + 6 && jet.z > rw.z0 - 30 && jet.z < rw.z1 + 20 && jet.speed < 150) {
      jet.landed = true;
      jet.landOffset = Math.abs(jet.x - rw.x);
      jet.landSpeed = jet.speed;
      jet.y = 3.2;
    }
    if (jet.fuel <= 0 && jet.speed < 60 && jet.y <= 6) { jet.crashed = true; }
  }
  /* Ring checks. Returns 'pass', 'miss' or null. Misses fire only once airborne. */
  function checkRings(jet, rings) {
    var idx = jet.ringsPassed + jet.ringsMissed;
    if (idx >= rings.length) return null;
    var r = rings[idx];
    var dx = jet.x - r.x, dy = jet.y - r.y, dz = jet.z - r.z;
    var d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < r.r) {
      jet.ringsPassed++;
      jet.points += Math.round(100 * jet.style) + 50;
      return 'pass';
    }
    /* Passed the ring's plane without going through it: only when clearly past it. */
    var along = Math.sin(jet.hdg) * dx + Math.cos(jet.hdg) * dz;
    if (along > 55 && d > r.r + 18) {
      jet.ringsMissed++;
      jet.points = Math.max(0, jet.points - 25);
      return 'miss';
    }
    return null;
  }
  function nextRing(jet, rings) {
    var idx = jet.ringsPassed + jet.ringsMissed;
    return idx < rings.length ? rings[idx] : null;
  }
  function ringDistance(jet, rings) {
    var r = nextRing(jet, rings);
    if (!r) return 0;
    var dx = jet.x - r.x, dy = jet.y - r.y, dz = jet.z - r.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  function speedKt(jet) { return Math.round(jet.speed * 1.94); }
  function altFt(jet) { return Math.round(jet.y * 3.28); }
  function gradeFor(run) {
    /* run: {ringsPassed, ringsTotal, time, landed, landOffset, style, points} */
    if (!run.landed) return 'C';
    var s = run.ringsPassed * 100 - Math.max(0, run.time - 240) * 0.4;
    s -= (run.landOffset || 0) * 6;
    s += Math.min(40, (run.style - 1) * 40);
    if (run.ringsPassed >= run.ringsTotal && s >= 900) return 'S';
    if (s >= 620) return 'A';
    if (s >= 380) return 'B';
    return 'C';
  }
  global.AuroraJet = { makeJet: makeJet, step: step, checkRings: checkRings, nextRing: nextRing, ringDistance: ringDistance, gradeFor: gradeFor, speedKt: speedKt, altFt: altFt };
})(typeof window !== 'undefined' ? window : globalThis);
