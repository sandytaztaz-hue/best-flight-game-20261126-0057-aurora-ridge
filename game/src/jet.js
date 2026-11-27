// jet.js — the hero jet: arcade flight model + model geometry + 2D fallback draw.
// Written fresh from the prose brief. A modern light jet: fuselage, canopy,
// swept wings, tail, winglets, glowing engine, panel lines, landing lights.
'use strict';

function JetState() {
  this.reset();
}
JetState.prototype.reset = function (mode) {
  // Parked on the strip for the title screen; flight starts are set by game.js.
  this.x = WORLD.RUNWAY.x; this.z = WORLD.RUNWAY.cz + 40;
  this.y = WORLD.terrainHeight(this.x, this.z) + 2.2;
  this.heading = Math.PI; // facing north (-Z) down the strip
  this.pitch = 0; this.roll = 0;
  this.speed = 0; this.throttle = 0.55;
  this.fuel = 100; this.ab = false;
  this.landingLights = false; // lit on final approach and on the ground
  this.vspeed = 0; this.onGround = true;
  this.landed = false; this.crashed = false;
  this.mode = mode || 'dawn';
};
JetState.prototype.update = function (dt, input, wind) {
  if (this.landed || this.crashed) return;
  var ground = WORLD.terrainHeight(this.x, this.z);
  var targetSpeed = 30 + this.throttle * 110 + (this.ab ? 55 : 0);
  this.speed += clamp(targetSpeed - this.speed, -60 * dt, 45 * dt);
  if (this.ab) this.fuel = Math.max(0, this.fuel - 2.2 * dt);
  else this.fuel = Math.max(0, this.fuel - 0.12 * dt);

  // Steering: roll into the turn, pitch for climb/descent.
  var rollTarget = 0, pitchTarget = 0;
  if (input.left) rollTarget = -0.9;
  if (input.right) rollTarget = 0.9;
  if (input.up) pitchTarget = 0.32;      // nose up
  if (input.down) pitchTarget = -0.3;    // nose down
  this.roll += (rollTarget - this.roll) * Math.min(1, 3.2 * dt);
  this.pitch += (pitchTarget - this.pitch) * Math.min(1, 2.4 * dt);

  var turnRate = -this.roll * 0.55 * clamp(this.speed / 90, 0.25, 1);
  this.heading = wrapAngle(this.heading + turnRate * dt);

  var fx = Math.sin(this.heading), fz = -Math.cos(this.heading);
  var forward = this.speed * dt;
  this.x += fx * forward + (wind ? wind.x : 0) * dt;
  this.z += fz * forward + (wind ? wind.z : 0) * dt;
  this.vspeed = Math.sin(this.pitch) * this.speed;
  this.y += this.vspeed * dt;

  // Landing lights: on whenever the jet is low over the strip or on the ground.
  this.landingLights = this.onGround || (this.y < 60 && Math.abs(this.x - WORLD.RUNWAY.x) < 120);
  if (this.onGround) {
    if (this.speed > 62 && this.pitch > 0.05) this.onGround = false;
    else this.y = ground + 2.2;
  }
  // Terrain collision (soft): never fly through a ridge.
  var clearance = this.y - ground;
  if (clearance < 1.5) {
    if (this.onGround) { this.y = ground + 2.2; }
    else if (this.speed < 40) {
      // Slow and low over the strip = landing roll.
      this.y = ground + 2.2; this.onGround = true; this.speed *= (1 - 0.5 * dt);
      if (this.speed < 8) this.landed = true;
    } else {
      this.y = ground + 1.5; this.crashed = true;
    }
  }
  // Water: touching the lake at speed ends the run; slow ditching is a crash too.
  if (!this.onGround && this.y <= WORLD.WATER_Y + 1.2 &&
      Math.abs(this.x) < 280 && this.z > -380 && this.z < 780) {
    this.crashed = true;
  }
  // Soft valley bounds: turn the jet back gently.
  if (Math.abs(this.x) > 1100 || this.z < -1100 || this.z > 1200) {
    this.heading = wrapAngle(this.heading + Math.PI * dt * 0.5);
  }
  if (this.y > 320) this.y = 320;
  if (this.fuel <= 0 && this.speed < 25 && !this.onGround) this.crashed = true;
};

// ---- WebGL model: merged triangle mesh, built from prisms ----
// Local space: nose points -Z, up +Y, wingspan along X. ~2.2 long in model
// units; the renderer scales it to a 9 m jet.
function buildJetMesh() {
  var P = [], C = [], I = [];
  function quad(a, b, c, d, col) {
    var base = P.length / 3;
    [a, b, c, d].forEach(function (p) { P.push(p[0], p[1], p[2]); C.push(col[0], col[1], col[2]); });
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function tri(a, b, c, col) {
    var base = P.length / 3;
    [a, b, c].forEach(function (p) { P.push(p[0], p[1], p[2]); C.push(col[0], col[1], col[2]); });
    I.push(base, base + 1, base + 2);
  }
  var silver = [0.78, 0.8, 0.83], silverD = [0.6, 0.62, 0.66];
  var dark = [0.22, 0.24, 0.28], canopy = [0.1, 0.16, 0.24];
  var accent = [0.85, 0.35, 0.15]; // dawn-orange cheatline
  var glow = [1.0, 0.62, 0.2];
  // Fuselage: nose (-Z) to tail (+Z), diamond-ish cross-section.
  var nose = [0, 0.02, -1.15], mid = 0.16, tail = 0.13;
  var top = [0, 0.22, 0], bot = [0, -0.14, 0];
  // Top face
  quad([0, 0.24, -0.55], [0, 0.2, 0.55], [0.13, 0.08, 0.55], [0.1, 0.08, -0.55], silver);
  // Side faces (left/right) with cheatline stripe via a thin accent quad.
  quad([-0.1, 0.08, -0.55], [-0.13, 0.08, 0.55], [-0.11, -0.08, 0.55], [-0.07, -0.06, -0.55], silver);
  quad([0.1, 0.08, -0.55], [0.13, 0.08, 0.55], [0.11, -0.08, 0.55], [0.07, -0.06, -0.55], silver);
  // Belly
  quad([-0.07, -0.06, -0.55], [-0.11, -0.08, 0.55], [0.11, -0.08, 0.55], [0.07, -0.06, -0.55], silverD);
  // Nose cone
  tri([0, 0.02, -1.15], [-0.1, 0.08, -0.55], [0.1, 0.08, -0.55], dark);
  tri([0, 0.02, -1.15], [0.07, -0.06, -0.55], [-0.07, -0.06, -0.55], silverD);
  tri([0, 0.02, -1.15], [-0.07, -0.06, -0.55], [-0.1, 0.08, -0.55], silver);
  tri([0, 0.02, -1.15], [0.1, 0.08, -0.55], [0.07, -0.06, -0.55], silver);
  // Tail cap + engine glow disc (emissive orange, drawn bright).
  quad([-0.13, 0.08, 0.55], [0.13, 0.08, 0.55], [0.11, -0.08, 0.55], [-0.11, -0.08, 0.55], dark);
  quad([-0.09, 0.05, 0.56], [0.09, 0.05, 0.56], [0.07, -0.05, 0.56], [-0.07, -0.05, 0.56], glow);
  // Canopy: raised glossy bubble over the nose half.
  quad([-0.07, 0.1, -0.62], [0.07, 0.1, -0.62], [0.08, 0.2, -0.05], [-0.08, 0.2, -0.05], canopy);
  quad([-0.07, 0.1, -0.62], [-0.08, 0.2, -0.05], [-0.08, 0.1, -0.05], [-0.07, 0.1, -0.62], canopy);
  quad([0.07, 0.1, -0.62], [0.08, 0.2, -0.05], [0.08, 0.1, -0.05], [0.07, 0.1, -0.62], canopy);
  // Main wings: swept, thin, slight dihedral.
  quad([-0.12, 0.02, 0.05], [-1.05, 0.06, 0.42], [-0.95, 0.06, 0.62], [-0.12, 0.02, 0.4], silver);
  quad([0.12, 0.02, 0.05], [1.05, 0.06, 0.42], [0.95, 0.06, 0.62], [0.12, 0.02, 0.4], silver);
  // Winglets (upturned tips).
  quad([-1.05, 0.06, 0.42], [-1.02, 0.24, 0.5], [-0.95, 0.24, 0.56], [-0.95, 0.06, 0.62], accent);
  quad([1.05, 0.06, 0.42], [1.02, 0.24, 0.5], [0.95, 0.24, 0.56], [0.95, 0.06, 0.62], accent);
  // Tailplane + vertical fin.
  quad([-0.1, 0.05, 0.42], [-0.55, 0.07, 0.66], [-0.5, 0.07, 0.74], [-0.1, 0.05, 0.62], silverD);
  quad([0.1, 0.05, 0.42], [0.55, 0.07, 0.66], [0.5, 0.07, 0.74], [0.1, 0.05, 0.62], silverD);
  quad([-0.05, 0.12, 0.3], [0.05, 0.12, 0.3], [0.05, 0.5, 0.62], [-0.05, 0.5, 0.62], dark);
  quad([-0.05, 0.5, 0.62], [0.05, 0.5, 0.62], [0.05, 0.42, 0.72], [-0.05, 0.42, 0.72], accent);
  // Panel lines: thin dark strips along the fuselage sides.
  quad([-0.131, 0.02, -0.4], [-0.131, 0.02, 0.5], [-0.131, -0.02, 0.5], [-0.131, -0.02, -0.4], [0.12, 0.12, 0.14]);
  quad([0.131, 0.02, -0.4], [0.131, 0.02, 0.5], [0.131, -0.02, 0.5], [0.131, -0.02, -0.4], [0.12, 0.12, 0.14]);
  return { positions: new Float32Array(P), colors: new Float32Array(C), indices: new Uint16Array(I) };
}

// 2D fallback drawing of the jet (chase view, centred, banked).
function drawJet2D(ctx, cx, cy, scale, roll, ab) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(roll * 0.5);
  ctx.scale(scale, scale);
  // Engine glow
  if (ab) {
    var g = ctx.createRadialGradient(0, 26, 2, 0, 26, 34);
    g.addColorStop(0, 'rgba(255,180,80,0.9)');
    g.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 26, 34, 0, Math.PI * 2); ctx.fill();
  }
  // Wings
  ctx.fillStyle = '#c8ccd2';
  ctx.beginPath();
  ctx.moveTo(-6, -2); ctx.lineTo(-52, 14); ctx.lineTo(-46, 24); ctx.lineTo(-6, 12); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6, -2); ctx.lineTo(52, 14); ctx.lineTo(46, 24); ctx.lineTo(6, 12); ctx.closePath(); ctx.fill();
  // Fuselage
  ctx.fillStyle = '#dfe3e8';
  ctx.beginPath();
  ctx.moveTo(0, -34); ctx.lineTo(7, -6); ctx.lineTo(6, 22); ctx.lineTo(-6, 22); ctx.lineTo(-7, -6); ctx.closePath(); ctx.fill();
  // Canopy
  ctx.fillStyle = '#18242f';
  ctx.beginPath(); ctx.ellipse(0, -14, 4.5, 11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(180,220,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-1.5, -18, 1.6, 5, 0, 0, Math.PI * 2); ctx.fill();
  // Tail fin
  ctx.fillStyle = '#3a4048';
  ctx.beginPath(); ctx.moveTo(-3, 18); ctx.lineTo(0, 34); ctx.lineTo(3, 18); ctx.closePath(); ctx.fill();
  // Panel line + cheatline
  ctx.strokeStyle = 'rgba(40,44,52,0.6)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(-5, -4); ctx.lineTo(-5, 18); ctx.moveTo(5, -4); ctx.lineTo(5, 18); ctx.stroke();
  ctx.strokeStyle = '#d96a28'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(-6.5, 2); ctx.lineTo(-6.5, 14); ctx.moveTo(6.5, 2); ctx.lineTo(6.5, 14); ctx.stroke();
  ctx.restore();
}
