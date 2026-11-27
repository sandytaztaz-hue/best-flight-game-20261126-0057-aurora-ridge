// Aurora Ridge — WebAudio sound, all synthesised, no audio files.
// Every call is guarded: no AudioContext exists until the player first
// interacts, and a missing/failed context can never throw.
export class AudioSys {
  constructor() {
    this.ctx = null; this.muted = false;
    this.engineOsc = null; this.engineOsc2 = null;
    this.engineGain = null; this.windGain = null;
    this.menuTimer = null;
  }
  ensure() {
    if (this.ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      // Engine: two detuned saws through a low-pass, gain follows throttle.
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass'; filt.frequency.value = 420;
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth'; this.engineOsc.frequency.value = 68;
      const osc2 = this.ctx.createOscillator();
      osc2.type = 'sawtooth'; osc2.frequency.value = 102;
      const g2 = this.ctx.createGain(); g2.gain.value = 0.4;
      this.engineOsc.connect(filt); osc2.connect(g2); g2.connect(filt);
      filt.connect(this.engineGain); this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start(); osc2.start();
      this.engineOsc2 = osc2;
      // Wind: filtered noise buffer, gain follows airspeed.
      const len = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf; noise.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
      this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0.0;
      noise.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.ctx.destination);
      noise.start();
      return true;
    } catch (e) { this.ctx = null; return false; }
  }
  setFlight(throttle, speed, afterburner) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(0.05 + throttle * 0.09, t, 0.15);
      this.engineOsc.frequency.setTargetAtTime(58 + throttle * 70 + (afterburner ? 40 : 0), t, 0.2);
      this.engineOsc2.frequency.setTargetAtTime(88 + throttle * 95, t, 0.2);
      this.windGain.gain.setTargetAtTime(Math.min(0.12, speed * 0.0007), t, 0.2);
    } catch (e) { /* never throw from audio */ }
  }
  setMenu() {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(0.015, t, 0.3);
      this.windGain.gain.setTargetAtTime(0.01, t, 0.3);
    } catch (e) { /* never throw from audio */ }
  }
  blip(freq, dur, type, vol) {
    if (!this.ctx || this.muted) return;
    try {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq || 880;
      g.gain.value = vol || 0.12;
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + (dur || 0.18));
      o.connect(g); g.connect(this.ctx.destination);
      o.start(); o.stop(this.ctx.currentTime + (dur || 0.18));
    } catch (e) { /* never throw from audio */ }
  }
  chime() { this.blip(880, 0.35, 'sine', 0.16); setTimeout(() => this.blip(1318, 0.4, 'sine', 0.12), 90); }
  radio() { this.blip(1200, 0.06, 'square', 0.05); setTimeout(() => this.blip(900, 0.06, 'square', 0.05), 70); }
  rumble() { this.blip(55, 0.8, 'sawtooth', 0.14); }
  toggleMute() { this.muted = !this.muted; return this.muted; }
}
