// Aurora Ridge — the jet: flight model + the detailed aircraft drawing.
// A light dawn jet: swept wings, orange winglets, glowing engine, canopy
// with reflections, panel lines, tail, landing lights. Drawn in 2D but
// posed by the 3D camera (position, bank, scale from projection).
import { clamp, lerp } from './util.js';
import { terrainHeight, RUNWAY, START_POS } from './world.js';

export class Jet {
  constructor() { this.reset(); }
  reset() {
    this.x = START_POS.x; this.y = START_POS.y; this.z = START_POS.z;
    this.heading = START_POS.heading; // radians, 0 = north up the runway
    this.pitch = 0; this.bank = 0;
    this.speed = 62; this.throttle = 0.62;
    this.fuel = 100; this.gear = true; this.flaps = 0.5;
    this.afterburner = false; this.lights = true;
    this.alive = true; this.landed = false; this.crashed = false;
    this.smooth = 1.0; // style multiplier builds with gentle flying
    this.ringIndex = 0; this.passed = 0; this.missed = 0;
    this.time = 0; this.ringTimes = [];
  }
  // input: {pitch:-1..1, roll:-1..1, throttleUp, throttleDown, afterburner}
  update(dt, input, windX) {
    if (!this.alive || this.landed) return;
    this.time += dt;
    const targetBank = clamp(input.roll * 0.62, -0.62, 0.62);
    this.bank = lerp(this.bank, targetBank, clamp(dt * 2.2, 0, 1));
    const targetPitch = clamp(input.pitch * 0.22, -0.22, 0.22);
    this.pitch = lerp(this.pitch, targetPitch, clamp(dt * 2.0, 0, 1));
    this.throttle = clamp(this.throttle + (input.throttleUp ? dt * 0.5 : 0)
      - (input.throttleDown ? dt * 0.5 : 0), 0.2, 1);
    this.afterburner = !!input.afterburner && this.fuel > 0;
    const thrust = this.throttle * (this.afterburner ? 1.55 : 1);
    this.speed = lerp(this.speed, 48 + thrust * 95, clamp(dt * 0.5, 0, 1));
    this.speed -= Math.sin(this.pitch) * 22 * dt;
    this.speed = clamp(this.speed, 28, 175);
    // Banking turns the jet: a left bank (negative) swings the heading west.
    this.heading += Math.sin(this.bank) * (0.55 + this.speed * 0.0012) * dt;
    const lift = Math.cos(this.pitch) * this.speed;
    this.x += Math.sin(this.heading) * lift * dt + (windX || 0) * dt;
    this.z += Math.cos(this.heading) * lift * dt;
    this.y += Math.sin(this.pitch) * this.speed * dt;
    if (this.afterburner) this.fuel = Math.max(0, this.fuel - dt * 1.6);
    else this.fuel = Math.max(0, this.fuel - dt * 0.08);
    // Gentle flying builds the style multiplier; hard banks bleed it.
    if (Math.abs(this.bank) < 0.25 && Math.abs(this.pitch) < 0.08) {
      this.smooth = Math.min(2.5, this.smooth + dt * 0.05);
    } else if (Math.abs(this.bank) > 0.45) {
      this.smooth = Math.max(1.0, this.smooth - dt * 0.12);
    }
    // Ground contact.
    const ground = terrainHeight(this.x, this.z);
    const onStrip = Math.abs(this.x - RUNWAY.x) < RUNWAY.half - 2
      && this.z > RUNWAY.z0 && this.z < RUNWAY.z1;
    if (this.y <= ground + 1.5) {
      if (onStrip && this.gear && this.speed < 55 && Math.abs(this.bank) < 0.2) {
        this.landed = true; this.y = ground + 1.5; this.alive = false;
      } else if (onStrip && this.gear && this.speed < 90) {
        this.landed = true; this.y = ground + 1.5; this.alive = false;
      } else {
        this.crashed = true; this.alive = false;
      }
    }
    if (this.y > 320) this.y = 320;
    if (this.fuel <= 0) this.throttle = Math.min(this.throttle, 0.35);
  }
}

// Draw the jet sprite centred at (sx, sy), scale s (pixels per metre-ish),
// banked by `bank` radians. Rear three-quarter chase pose: fuselage,
// swept wings, tail, orange winglets, canopy glint, engine glow, panel
// lines and a soft shadow ellipse when low.
export function drawJet(ctx, sx, sy, s, bank, opts) {
  const o = opts || {};
  const W = 64 * s, H = 15 * s;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(bank * 0.55);
  // Soft shadow on the ground when low (only in chase view).
  if (o.shadowY != null && o.shadowY > sy) {
    ctx.fillStyle = 'rgba(10,14,20,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, o.shadowY - sy, 30 * s, 5 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Landing-light pools on the surface ahead (final approach).
  if (o.landingLights) {
    const g = ctx.createRadialGradient(0, 26 * s, 2, 0, 26 * s, 46 * s);
    g.addColorStop(0, 'rgba(255,244,200,0.55)');
    g.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 26 * s, 34 * s, 20 * s, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Main wings (swept, light grey with darker tips).
  ctx.fillStyle = '#c8ccd4';
  ctx.beginPath();
  ctx.moveTo(-4 * s, -2 * s); ctx.lineTo(-W, 10 * s); ctx.lineTo(-W + 6 * s, 13 * s);
  ctx.lineTo(2 * s, 3 * s); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4 * s, -2 * s); ctx.lineTo(W, 10 * s); ctx.lineTo(W - 6 * s, 13 * s);
  ctx.lineTo(-2 * s, 3 * s); ctx.closePath(); ctx.fill();
  // Orange winglets.
  ctx.fillStyle = '#e8722a';
  ctx.beginPath(); ctx.moveTo(-W, 10 * s); ctx.lineTo(-W - 3 * s, 2 * s);
  ctx.lineTo(-W + 1 * s, 12 * s); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W, 10 * s); ctx.lineTo(W + 3 * s, 2 * s);
  ctx.lineTo(W - 1 * s, 12 * s); ctx.closePath(); ctx.fill();
  // Tailplane + fin.
  ctx.fillStyle = '#9aa0ab';
  ctx.beginPath();
  ctx.moveTo(-16 * s, -12 * s); ctx.lineTo(-30 * s, -6 * s); ctx.lineTo(-14 * s, -6 * s);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(16 * s, -12 * s); ctx.lineTo(30 * s, -6 * s); ctx.lineTo(14 * s, -6 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8722a';
  ctx.beginPath();
  ctx.moveTo(-2 * s, -13 * s); ctx.lineTo(0, -26 * s); ctx.lineTo(3 * s, -13 * s);
  ctx.closePath(); ctx.fill();
  // Fuselage with panel lines and a warm dawn rim.
  const fg = ctx.createLinearGradient(0, -H, 0, H);
  fg.addColorStop(0, '#e8ebf0'); fg.addColorStop(0.55, '#b9bec8'); fg.addColorStop(1, '#7e8592');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(0, -20 * s);
  ctx.quadraticCurveTo(7 * s, -14 * s, 6 * s, -2 * s);
  ctx.lineTo(5 * s, 12 * s); ctx.lineTo(-5 * s, 12 * s); ctx.lineTo(-6 * s, -2 * s);
  ctx.quadraticCurveTo(-7 * s, -14 * s, 0, -20 * s);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(60,66,78,0.55)'; ctx.lineWidth = Math.max(0.6, 0.7 * s);
  ctx.beginPath(); ctx.moveTo(-5 * s, -6 * s); ctx.lineTo(5 * s, -6 * s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-5 * s, 4 * s); ctx.lineTo(5 * s, 4 * s); ctx.stroke();
  // Canopy with sky reflection.
  const cg = ctx.createLinearGradient(-4 * s, -18 * s, 4 * s, -8 * s);
  cg.addColorStop(0, '#ffe9b8'); cg.addColorStop(0.5, '#7fb4d8'); cg.addColorStop(1, '#274b66');
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(0, -19 * s);
  ctx.quadraticCurveTo(4.5 * s, -15 * s, 4 * s, -9 * s);
  ctx.lineTo(-4 * s, -9 * s);
  ctx.quadraticCurveTo(-4.5 * s, -15 * s, 0, -19 * s);
  ctx.closePath(); ctx.fill();
  // Engine glow (rim light + afterburner flame).
  const eg = ctx.createRadialGradient(0, 13 * s, 1, 0, 13 * s, 12 * s);
  eg.addColorStop(0, o.afterburner ? 'rgba(255,190,90,0.95)' : 'rgba(255,170,80,0.7)');
  eg.addColorStop(1, 'rgba(255,140,50,0)');
  ctx.fillStyle = eg;
  ctx.beginPath(); ctx.ellipse(0, 13 * s, 7 * s, 10 * s, 0, 0, Math.PI * 2); ctx.fill();
  if (o.afterburner) {
    ctx.fillStyle = '#ffd27a';
    ctx.beginPath(); ctx.moveTo(-2.5 * s, 12 * s); ctx.lineTo(0, 24 * s); ctx.lineTo(2.5 * s, 12 * s);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
