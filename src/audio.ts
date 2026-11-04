// Raserz audio: everything is synthesised live (no sound files, nothing to license).
// - Engines modelled per car from its real layout: firing order sets the harmonics (a cross-plane V8 burbles, a V12
//   screams, a W16 hums under four turbos, a rotary buzzes, an electric car whines), with gears, shift cuts, turbo
//   whistle and blow-off, supercharger whine, and exhaust pops when you lift at high revs. The nearest rival gets its
//   own voice that swells as it passes.
// - Music: an original procedural soundtrack (drums, bass, pads, arpeggios) on the audio clock, a darker mix on night
//   and storm tracks, a calmer one in the menus.
// - Interface sounds and every power-up as layered synthesis through a shared reverb.

type Layout = 'i4' | 'i6' | 'v6' | 'v8' | 'v8x' | 'v10' | 'v12' | 'w16' | 'flat6' | 'rotary' | 'electric' | 'single';

interface EngineProfile {
  layout: Layout;
  cyl: number;
  idle: number;
  redline: number;
  gears: number;
  turbo?: number;
  supercharger?: boolean;
  /** Exhaust character: 0 smooth, 1 raw. */
  rasp: number;
}

const PROFILES: Record<string, EngineProfile> = {
  real_rx7: { layout: 'rotary', cyl: 4, idle: 1000, redline: 9000, gears: 5, turbo: 0.8, rasp: 0.8 },
  real_impala: { layout: 'v8x', cyl: 8, idle: 650, redline: 5500, gears: 4, rasp: 0.9 },
  real_elise: { layout: 'i4', cyl: 4, idle: 900, redline: 7800, gears: 6, rasp: 0.5 },
  real_conquer: { layout: 'v8x', cyl: 8, idle: 650, redline: 5200, gears: 6, rasp: 0.7 },
  real_lifted: { layout: 'v8x', cyl: 8, idle: 650, redline: 5200, gears: 6, rasp: 0.75 },
  real_king: { layout: 'v8x', cyl: 8, idle: 700, redline: 5800, gears: 6, rasp: 0.8 },
  real_r34: { layout: 'i6', cyl: 6, idle: 850, redline: 8000, gears: 6, turbo: 0.9, rasp: 0.55 },
  real_nsx: { layout: 'v6', cyl: 6, idle: 900, redline: 8000, gears: 6, rasp: 0.5 },
  real_930: { layout: 'flat6', cyl: 6, idle: 850, redline: 6800, gears: 4, turbo: 1, rasp: 0.65 },
  real_300sl: { layout: 'i6', cyl: 6, idle: 750, redline: 6500, gears: 4, rasp: 0.45 },
  real_gclass: { layout: 'v8x', cyl: 8, idle: 700, redline: 6500, gears: 9, turbo: 0.6, rasp: 0.85 },
  real_m3: { layout: 'i6', cyl: 6, idle: 850, redline: 8300, gears: 6, rasp: 0.6 },
  real_gt500: { layout: 'v8x', cyl: 8, idle: 750, redline: 7500, gears: 6, supercharger: true, rasp: 0.85 },
  real_r8: { layout: 'v10', cyl: 10, idle: 900, redline: 8700, gears: 7, rasp: 0.7 },
  real_veyron: { layout: 'w16', cyl: 16, idle: 800, redline: 6500, gears: 7, turbo: 1, rasp: 0.35 },
  real_centenario: { layout: 'v12', cyl: 12, idle: 900, redline: 8500, gears: 7, rasp: 0.75 },
  real_terzo: { layout: 'electric', cyl: 0, idle: 0, redline: 16000, gears: 1, rasp: 0 },
  real_one1: { layout: 'v8', cyl: 8, idle: 900, redline: 8250, gears: 7, turbo: 0.9, rasp: 0.7 },
  real_m3s3: { layout: 'v8', cyl: 8, idle: 950, redline: 8400, gears: 6, rasp: 0.8 },
};
const KART: EngineProfile = { layout: 'single', cyl: 2, idle: 1800, redline: 11500, gears: 1, rasp: 0.9 };
export const engineProfile = (body: string): EngineProfile => PROFILES[body] ?? (body.startsWith('kart') ? KART : PROFILES.real_m3);

/** Harmonic table on the cam frequency (rpm/120), so half-order (uneven firing) components are whole numbers. */
function engineWave(ctx: AudioContext, p: EngineProfile): PeriodicWave {
  const N = 64;
  const re = new Float32Array(N), im = new Float32Array(N);
  let seed = p.cyl * 97 + p.layout.length * 13;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const fire = Math.max(1, p.layout === 'rotary' ? 6 : p.cyl);
  for (let m = 1; m < N; m++) {
    let a = 0.025 * rnd(); // mechanical roughness on every order
    if (m % fire === 0) a += 1 / Math.pow(m / fire, 0.85);
    if (p.layout === 'v8x' && m % (fire / 2) === 0) a += 0.55 / Math.pow(m / (fire / 2), 1.1); // cross-plane burble
    if (p.layout === 'v10' && m % 5 === 0) a += 0.3 / Math.pow(m / 5, 1);
    if (p.layout === 'flat6' && m % 3 === 0) a += 0.35 / Math.pow(m / 3, 1);
    if (p.layout === 'rotary' && m % 2 === 1) a += 0.25 / Math.pow(m, 0.6); // the rotary's buzzy odd harmonics
    if (p.layout === 'single' && m % 2 === 0) a += 0.6 / Math.pow(m / 2, 0.7);
    if (p.layout === 'w16' || p.layout === 'v12') a *= m > fire * 3 ? 0.55 : 1; // smooth, dense
    im[m] = a * (rnd() < 0.5 ? 1 : -1);
  }
  return ctx.createPeriodicWave(re, im, { disableNormalization: false });
}

function noiseBuffer(ctx: AudioContext, seconds: number, brown = false): AudioBuffer {
  const n = Math.round(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
  }
  return b;
}

/** One car's engine: oscillators on its harmonic table, intake roar, rasp, turbo, gears and pops. */
class EngineVoice {
  readonly out: GainNode;
  private osc: OscillatorNode;
  private osc2: OscillatorNode;
  private shaper: WaveShaperNode;
  private lp: BiquadFilterNode;
  private roar: GainNode;
  private roarBp: BiquadFilterNode;
  private whistle: OscillatorNode;
  private whistleGain: GainNode;
  private whine: OscillatorNode;
  private whineGain: GainNode;
  private rpm = 900;
  private gear = 1;
  private spool = 0;
  private lastThrottle = 0;
  private cut = 0;
  private popT = 0;

  constructor(private readonly ctx: AudioContext, readonly profile: EngineProfile, dest: AudioNode, noise: AudioBuffer, private readonly fx: (t: number, kind: 'pop' | 'bov') => void) {
    const p = profile;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.Q.value = 0.8;
    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024), k = 1 + p.rasp * 6;
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * k) / Math.tanh(k); }
    this.shaper.curve = curve;
    const pre = ctx.createGain();
    pre.gain.value = 0.55;
    pre.connect(this.shaper).connect(this.lp).connect(this.out);
    const wave = engineWave(ctx, p);
    this.osc = ctx.createOscillator();
    this.osc2 = ctx.createOscillator();
    if (p.layout === 'electric') { this.osc.type = 'sine'; this.osc2.type = 'triangle'; } else { this.osc.setPeriodicWave(wave); this.osc2.setPeriodicWave(wave); }
    this.osc2.detune.value = 7;
    this.osc.connect(pre);
    const o2g = ctx.createGain();
    o2g.gain.value = 0.5;
    this.osc2.connect(o2g).connect(pre);
    // Intake and exhaust roar: noise in a band that follows the firing frequency.
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    this.roarBp = ctx.createBiquadFilter();
    this.roarBp.type = 'bandpass';
    this.roarBp.Q.value = 1.4;
    this.roar = ctx.createGain();
    this.roar.gain.value = 0;
    src.connect(this.roarBp).connect(this.roar).connect(this.lp);
    // Turbo whistle and supercharger whine.
    this.whistle = ctx.createOscillator();
    this.whistle.type = 'sine';
    this.whistleGain = ctx.createGain();
    this.whistleGain.gain.value = 0;
    this.whistle.connect(this.whistleGain).connect(this.out);
    this.whine = ctx.createOscillator();
    this.whine.type = 'sawtooth';
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0;
    const whineLp = ctx.createBiquadFilter();
    whineLp.type = 'lowpass';
    whineLp.frequency.value = 4200;
    this.whine.connect(whineLp).connect(this.whineGain).connect(this.out);
    const t = ctx.currentTime;
    for (const o of [this.osc, this.osc2, this.whistle, this.whine]) o.start(t);
    src.start(t);
  }

  /** speed01 0..1 of top speed; throttle 0..1; volume is the overall level of this voice. */
  update(dt: number, speed01: number, throttle: number, boost: boolean, volume: number, pitchMul = 1): void {
    const p = this.profile, t = this.ctx.currentTime;
    let target: number;
    if (p.layout === 'electric' || p.gears <= 1) {
      target = p.idle + (p.redline - p.idle) * Math.min(1, speed01 * 1.05);
    } else {
      // Gear bands get longer towards the top (like real ratios); shift up near the redline, down when it falls.
      const bands = Array.from({ length: p.gears }, (_, i) => Math.pow((i + 1) / p.gears, 0.75));
      let g = 1;
      while (g < p.gears && speed01 > bands[g - 1] * 0.97) g++;
      if (g !== this.gear) {
        if (g > this.gear) { this.cut = 0.07; if (p.rasp > 0.4) this.fx(t, 'pop'); }
        this.gear = g;
      }
      const lo = g === 1 ? 0 : bands[g - 2], hi = bands[g - 1];
      const f = Math.min(1, Math.max(0, (speed01 - lo) / Math.max(hi - lo, 1e-3)));
      target = p.idle + (p.redline * 0.98 - p.idle) * (g === 1 ? f : 0.42 + 0.58 * f);
      if (speed01 < 0.02) target = p.idle * (1 + throttle * 1.6);
    }
    this.rpm += (target - this.rpm) * Math.min(1, dt * (this.cut > 0 ? 25 : 9));
    this.cut = Math.max(0, this.cut - dt);
    const rpm = this.rpm * (boost ? 1.04 : 1) * pitchMul;
    const cam = Math.max(2, rpm / 120);
    const r01 = Math.min(1, rpm / p.redline);
    if (p.layout === 'electric') {
      const motor = 80 + r01 * 1900;
      this.osc.frequency.setTargetAtTime(motor, t, 0.03);
      this.osc2.frequency.setTargetAtTime(motor * 2.01, t, 0.03);
      this.whine.frequency.setTargetAtTime(motor * 6, t, 0.03);
      this.whineGain.gain.setTargetAtTime(volume * 0.02 * (0.3 + throttle), t, 0.05);
    } else {
      this.osc.frequency.setTargetAtTime(cam, t, 0.02);
      this.osc2.frequency.setTargetAtTime(cam, t, 0.02);
    }
    const load = 0.35 + 0.65 * throttle;
    this.lp.frequency.setTargetAtTime(500 + r01 * 5200 * load + (boost ? 900 : 0), t, 0.04);
    this.roarBp.frequency.setTargetAtTime(cam * Math.max(2, p.cyl) * 1.5 + 300, t, 0.05);
    this.roar.gain.setTargetAtTime(volume * (0.06 + 0.22 * throttle * r01) * (p.layout === 'electric' ? 0.2 : 1), t, 0.05);
    const shiftDip = this.cut > 0 ? 0.35 : 1;
    this.out.gain.setTargetAtTime(volume * (0.5 + 0.5 * load) * shiftDip, t, this.cut > 0 ? 0.01 : 0.04);
    // Turbo: spools with throttle at revs, whistles, and blows off when you lift.
    if (p.turbo) {
      this.spool += ((throttle > 0.4 ? r01 : 0) - this.spool) * Math.min(1, dt * (throttle > 0.4 ? 2 : 6));
      this.whistle.frequency.setTargetAtTime(2400 + this.spool * 5200, t, 0.05);
      this.whistleGain.gain.setTargetAtTime(volume * 0.014 * p.turbo * this.spool, t, 0.05);
      if (this.lastThrottle > 0.6 && throttle < 0.2 && this.spool > 0.5) this.fx(t, 'bov');
    }
    if (p.supercharger) {
      this.whine.frequency.setTargetAtTime(rpm / 60 * 11, t, 0.03);
      this.whineGain.gain.setTargetAtTime(volume * 0.012 * (0.3 + throttle) * r01, t, 0.05);
    }
    // Over-run crackle: lift off high in the revs and the exhaust pops.
    this.popT -= dt;
    if (throttle < 0.15 && r01 > 0.55 && p.rasp > 0.45 && this.popT <= 0 && Math.random() < dt * 9) { this.fx(t, 'pop'); this.popT = 0.06; }
    this.lastThrottle = throttle;
  }

  stop(): void {
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(0, t, 0.05);
    for (const o of [this.osc, this.osc2, this.whistle, this.whine]) o.stop(t + 0.5);
    setTimeout(() => this.out.disconnect(), 800);
  }
}

type Mood = 'menu' | 'race' | 'night';

/** Original procedural soundtrack, scheduled ahead on the audio clock. */
class Music {
  readonly out: GainNode;
  private next = 0;
  private step = 0;
  private bar = 0;
  mood: Mood = 'menu';
  private seed = 7;

  constructor(private readonly ctx: AudioContext, dest: AudioNode, private readonly send: AudioNode, private readonly noise: AudioBuffer) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
  }

  private rnd(): number { return (this.seed = (this.seed * 1664525 + 1013904223) >>> 0) / 4294967296; }

  setOn(on: boolean): void {
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(on ? (this.mood === 'menu' ? 0.2 : 0.17) : 0, t, on ? 0.6 : 0.25);
    if (on && this.next < t) { this.next = t + 0.05; this.step = 0; }
  }

  /** Schedule notes up to 0.25 s ahead. */
  pump(): void {
    const ctx = this.ctx, t = ctx.currentTime;
    if (this.next < t - 0.5) this.next = t + 0.05;
    const bpm = this.mood === 'menu' ? 92 : this.mood === 'night' ? 124 : 132;
    const sixteenth = 60 / bpm / 4;
    while (this.next < t + 0.25) {
      this.note(this.next, this.step);
      this.next += sixteenth;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar++;
    }
  }

  private chord(): number[] {
    // Progressions in minor keys, moods apart: race in A minor, night in D minor, menu in E minor (MIDI notes).
    const prog = this.mood === 'night' ? [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52]]
      : this.mood === 'menu' ? [[52, 55, 59], [48, 52, 55], [43, 47, 50], [50, 54, 57]]
      : [[45, 48, 52], [41, 45, 48], [48, 52, 55], [43, 47, 50]];
    return prog[Math.floor(this.bar / 2) % prog.length];
  }

  private note(at: number, s: number): void {
    const mood = this.mood;
    const section = Math.floor(this.bar / 8) % 4; // 0 intro, 1-2 full, 3 break
    const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
    const ch = this.chord();
    const full = section === 1 || section === 2;
    // Drums
    if (mood !== 'menu' && section !== 3 && (s % 4 === 0)) this.kick(at, mood === 'night' ? 0.8 : 0.9);
    if (mood === 'menu' && s % 8 === 0) this.kick(at, 0.45);
    if (full && (s === 4 || s === 12)) this.snare(at, 0.5);
    if (s % 2 === 1 && section !== 0) this.hat(at, s % 4 === 3 ? 0.13 : 0.08);
    // Bass: root in eighths, octave jumps on the off-beats.
    if (s % 2 === 0 && (mood !== 'menu' || s % 4 === 0)) this.bass(at, hz(ch[0] - 12 + (s % 8 === 6 ? 12 : 0)), mood === 'menu' ? 0.3 : 0.22);
    // Pad on each chord change
    if (s === 0 && this.bar % 2 === 0) for (const n of ch) this.pad(at, hz(n + 12), (60 / (mood === 'menu' ? 92 : 128)) * 8);
    // Arpeggio: chord tones in sixteenths with the odd passing note, only in the full sections.
    if ((full || mood === 'menu') && (mood !== 'menu' || s % 2 === 0)) {
      const tones = [ch[0], ch[1], ch[2], ch[1] + 12, ch[2] + 12, ch[0] + 12];
      const i = (s + Math.floor(this.rnd() * 1.3)) % tones.length;
      this.arp(at, hz(tones[i] + 12), mood === 'menu' ? 0.05 : 0.04);
    }
  }

  private kick(at: number, v: number): void {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.setValueAtTime(150, at);
    o.frequency.exponentialRampToValueAtTime(42, at + 0.12);
    g.gain.setValueAtTime(v, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.32);
    o.connect(g).connect(this.out);
    o.start(at); o.stop(at + 0.35);
  }

  private snare(at: number, v: number): void {
    const n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    n.buffer = this.noise;
    f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.8;
    g.gain.setValueAtTime(v, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.18);
    n.connect(f).connect(g);
    g.connect(this.out); g.connect(this.send);
    n.start(at, Math.random() * 0.5); n.stop(at + 0.2);
  }

  private hat(at: number, v: number): void {
    const n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    n.buffer = this.noise;
    f.type = 'highpass'; f.frequency.value = 7500;
    g.gain.setValueAtTime(v, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    n.connect(f).connect(g).connect(this.out);
    n.start(at, Math.random() * 0.5); n.stop(at + 0.06);
  }

  private bass(at: number, f0: number, v: number): void {
    const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = f0;
    f.type = 'lowpass'; f.Q.value = 6;
    f.frequency.setValueAtTime(900, at); f.frequency.exponentialRampToValueAtTime(180, at + 0.16);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + 0.01); g.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
    o.connect(f).connect(g).connect(this.out);
    o.start(at); o.stop(at + 0.22);
  }

  private pad(at: number, f0: number, dur: number): void {
    const f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    f.type = 'lowpass'; f.frequency.value = this.mood === 'night' ? 900 : 1400;
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.045, at + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, at + dur);
    for (const d of [-9, 9]) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f0; o.detune.value = d;
      o.connect(f); o.start(at); o.stop(at + dur + 0.05);
    }
    f.connect(g); g.connect(this.out); g.connect(this.send);
  }

  private arp(at: number, f0: number, v: number): void {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = this.mood === 'menu' ? 'triangle' : 'square'; o.frequency.value = f0;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600;
    g.gain.setValueAtTime(v, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.14);
    o.connect(f).connect(g); g.connect(this.out); g.connect(this.send);
    o.start(at); o.stop(at + 0.16);
  }
}

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private reverb!: ConvolverNode;
  private send!: GainNode;
  private white!: AudioBuffer;
  private brown!: AudioBuffer;
  private screech!: GainNode;
  private player: EngineVoice | null = null;
  private rivalVoice: EngineVoice | null = null;
  private playerBody = '';
  private rivalBody = '';
  private music_: Music | null = null;
  private musicOn = false;
  private lastT = 0;
  muted = false;

  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    const ctx = new C();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3.5; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);
    // A small hall: generated impulse response, shared by effects and music.
    this.reverb = ctx.createConvolver();
    const len = Math.round(ctx.sampleRate * 1.8), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.reverb.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.28;
    this.reverb.connect(wet).connect(this.master);
    this.send = ctx.createGain(); this.send.gain.value = 1; this.send.connect(this.reverb);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 0.9; this.sfxBus.connect(this.master);
    this.white = noiseBuffer(ctx, 2);
    this.brown = noiseBuffer(ctx, 4, true);
    // Tyre squeal: band-passed noise with a wobble.
    const n = ctx.createBufferSource(); n.buffer = this.white; n.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 9;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 7; const lfoG = ctx.createGain(); lfoG.gain.value = 260;
    lfo.connect(lfoG).connect(bp.frequency); lfo.start();
    this.screech = ctx.createGain(); this.screech.gain.value = 0;
    n.connect(bp).connect(this.screech).connect(this.master);
    n.start();
    this.music_ = new Music(ctx, this.master, this.send, this.white);
    this.music_.setOn(this.musicOn);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.05);
  }

  /** The player's car (its engine profile follows the car model). */
  setCar(body: string): void {
    this.playerBody = body;
    if (this.ctx && this.player && this.player.profile !== engineProfile(body)) { this.player.stop(); this.player = null; }
  }

  private voice(body: string): EngineVoice {
    return new EngineVoice(this.ctx!, engineProfile(body), this.sfxBus, this.brown, (t, kind) => (kind === 'pop' ? this.pop(t) : this.blowOff(t)));
  }

  engine(speed01: number, boosting: boolean, drifting: boolean, on: boolean, throttle = 1): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, dt = Math.min(0.1, Math.max(0, now - this.lastT));
    this.lastT = now;
    if (!this.player && on) this.player = this.voice(this.playerBody || 'real_m3');
    this.player?.update(dt, speed01, Math.max(0, throttle), boosting, on ? 0.2 : 0);
    this.screech.gain.setTargetAtTime(on && drifting ? 0.035 + speed01 * 0.03 : 0, now, 0.05);
    if (!on && this.rivalVoice) this.rivalVoice.update(dt, 0, 0, false, 0);
  }

  /** The nearest rival's engine: louder as it closes in, pitched up while it approaches (Doppler). */
  rival(body: string | null, speed01: number, dist: number, closing: number): void {
    if (!this.ctx) return;
    if (!body) { this.rivalVoice?.update(0.016, 0, 0, false, 0); return; }
    if (this.rivalBody !== body || !this.rivalVoice) {
      this.rivalVoice?.stop();
      this.rivalVoice = this.voice(body);
      this.rivalBody = body;
    }
    const vol = 0.16 / (1 + Math.max(0, dist - 3) / 9);
    this.rivalVoice.update(0.016, speed01, 0.9, false, vol, 1 + Math.max(-0.12, Math.min(0.12, closing / 340)));
  }

  /** Exhaust pop on the over-run or a shift. */
  private pop(t: number): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource(); s.buffer = this.white;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700 + Math.random() * 900; f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    s.connect(f).connect(g).connect(this.sfxBus); g.connect(this.send);
    s.start(t, Math.random()); s.stop(t + 0.09);
  }

  /** Turbo blow-off valve: a bright hiss when you lift off boost. */
  private blowOff(t: number): void {
    this.noise(0.32, { type: 'highpass', freq: 2600, freqTo: 1600, gain: 0.09, attack: 0.01, at: t });
  }

  /** Thunder: a sharp crack that rolls into a long low rumble. */
  thunder(power = 1, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.brown;
    src.playbackRate.value = 0.8 + Math.random() * 0.35;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(110, t + 2.8);
    const g = ctx.createGain();
    const v = 0.55 * power;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.03);
    g.gain.exponentialRampToValueAtTime(v * 0.45, t + 0.4);
    g.gain.linearRampToValueAtTime(v * 0.6, t + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 4);
  }

  /** Tyres cutting through standing water. */
  splash(power = 1): void {
    this.noise(0.6, { type: 'bandpass', freq: 2600, freqTo: 900, q: 0.7, gain: 0.2 * Math.min(1, power), attack: 0.04 });
  }

  // ---------- synthesis primitives ----------

  private tone(freq: number, dur: number, o: { type?: OscillatorType; gain?: number; to?: number; attack?: number; at?: number; delay?: number; wet?: number; lp?: number } = {}): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = (o.at ?? ctx.currentTime) + (o.delay ?? 0);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur);
    const v = o.gain ?? 0.2, a = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node: AudioNode = osc;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; node.connect(f); node = f; }
    node.connect(g).connect(this.sfxBus);
    if (o.wet) { const w = ctx.createGain(); w.gain.value = o.wet; g.connect(w).connect(this.send); }
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  private noise(dur: number, o: { type?: BiquadFilterType; freq?: number; freqTo?: number; q?: number; gain?: number; attack?: number; at?: number; delay?: number; wet?: number; brown?: boolean } = {}): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = (o.at ?? ctx.currentTime) + (o.delay ?? 0);
    const s = ctx.createBufferSource(); s.buffer = o.brown ? this.brown : this.white;
    const f = ctx.createBiquadFilter(); f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 0.9;
    f.frequency.setValueAtTime(o.freq ?? 1200, t);
    if (o.freqTo) f.frequency.exponentialRampToValueAtTime(o.freqTo, t + dur);
    const g = ctx.createGain(), v = o.gain ?? 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + (o.attack ?? 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfxBus);
    if (o.wet) { const w = ctx.createGain(); w.gain.value = o.wet; g.connect(w).connect(this.send); }
    s.start(t, Math.random() * 1.2); s.stop(t + dur + 0.05);
  }

  /** A simple tone (older call sites): `slide` Hz of pitch change over the note. */
  blip(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, slide = 0, delay = 0): void {
    this.tone(freq, dur, { type, gain: vol * 0.6, to: slide ? Math.max(30, freq + slide) : undefined, delay, wet: 0.15 });
  }

  /** FM bell: coins, pickups, chimes. */
  private bell(freq: number, dur: number, gain = 0.12, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
    car.frequency.value = freq; mod.frequency.value = freq * 3.5;
    mg.gain.setValueAtTime(freq * 2.2, t); mg.gain.exponentialRampToValueAtTime(1, t + dur);
    mod.connect(mg).connect(car.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    car.connect(g).connect(this.sfxBus);
    const w = ctx.createGain(); w.gain.value = 0.5; g.connect(w).connect(this.send);
    car.start(t); mod.start(t); car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
  }

  sfx(name: string): void {
    if (!this.ctx) return;
    switch (name) {
      // ----- interface: quiet, tactile, never shrill
      case 'nav': this.noise(0.018, { type: 'bandpass', freq: 3200, q: 2, gain: 0.05 }); this.tone(1650, 0.03, { gain: 0.025 }); break;
      case 'select': this.tone(784, 0.09, { type: 'triangle', gain: 0.07, wet: 0.25 }); this.tone(1175, 0.12, { type: 'triangle', gain: 0.06, delay: 0.045, wet: 0.3 }); break;
      case 'back': this.tone(1175, 0.07, { type: 'triangle', gain: 0.05 }); this.tone(784, 0.1, { type: 'triangle', gain: 0.05, delay: 0.04 }); break;
      case 'buy': this.bell(1568, 0.5, 0.09); this.bell(2093, 0.6, 0.07, 0.07); this.bell(2637, 0.7, 0.05, 0.14); break;
      case 'deny': this.tone(196, 0.16, { type: 'triangle', gain: 0.12, to: 150 }); this.noise(0.05, { type: 'lowpass', freq: 600, gain: 0.08 }); break;
      // ----- race
      case 'tick': for (let i = 0; i < 3; i++) this.tone(880, 0.12, { type: 'triangle', gain: 0.14, delay: i * 0.6, wet: 0.2 }); this.tone(1760, 0.5, { type: 'triangle', gain: 0.16, delay: 1.8, wet: 0.35 }); break;
      case 'trick':
        this.noise(0.45, { type: 'bandpass', freq: 500, freqTo: 2800, q: 1.4, gain: 0.14, attack: 0.04, wet: 0.3 });
        this.bell(1568, 0.35, 0.06, 0.05);
        break;
      case 'count': this.tone(660, 0.16, { type: 'triangle', gain: 0.16, wet: 0.25 }); this.tone(1320, 0.1, { gain: 0.04 }); break;
      case 'go': this.tone(1320, 0.6, { type: 'triangle', gain: 0.18, wet: 0.4 }); this.tone(1980, 0.5, { gain: 0.06, wet: 0.4 }); this.noise(0.3, { type: 'highpass', freq: 4000, gain: 0.04, wet: 0.4 }); break;
      case 'clock': this.noise(0.02, { type: 'highpass', freq: 5000, gain: 0.12 }); this.tone(2100, 0.025, { type: 'square', gain: 0.03, lp: 3000 }); break;
      case 'gate': this.bell(1047, 0.35, 0.09); this.bell(1568, 0.45, 0.08, 0.07); break;
      case 'pickup': this.bell(1319, 0.3, 0.1); this.bell(1976, 0.4, 0.07, 0.05); this.noise(0.25, { type: 'highpass', freq: 6000, freqTo: 9000, gain: 0.03, wet: 0.4 }); break;
      case 'win': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.7, { type: 'triangle', gain: 0.1, delay: i * 0.11, wet: 0.4 })); this.bell(2093, 1.2, 0.06, 0.45); break;
      case 'bust':
        this.noise(0.4, { type: 'lowpass', freq: 1200, freqTo: 200, gain: 0.35, brown: true });
        this.noise(0.25, { type: 'highpass', freq: 3500, gain: 0.12, delay: 0.02, wet: 0.3 });
        this.tone(110, 0.3, { type: 'sawtooth', to: 45, gain: 0.15, lp: 600 });
        break;
      case 'ram': case 'bump':
        this.noise(0.14, { type: 'lowpass', freq: 900, freqTo: 250, gain: 0.3, brown: true });
        this.tone(90, 0.12, { to: 55, gain: 0.2 });
        break;
      // ----- power-ups: each its own layered effect
      case 'boost':
        this.noise(0.7, { type: 'bandpass', freq: 400, freqTo: 3200, q: 1.2, gain: 0.16, attack: 0.05, wet: 0.2 });
        this.tone(70, 0.35, { to: 40, gain: 0.22 });
        this.tone(1800, 0.6, { to: 5200, gain: 0.025 });
        break;
      case 'launch':
        this.noise(0.5, { type: 'bandpass', freq: 600, freqTo: 2400, q: 1.5, gain: 0.18, attack: 0.02 });
        this.tone(220, 0.4, { type: 'sawtooth', to: 880, gain: 0.07, lp: 2400, wet: 0.2 });
        break;
      case 'shield':
        this.tone(660, 0.9, { gain: 0.06, to: 990, attack: 0.08, wet: 0.5 });
        this.tone(667, 0.9, { type: 'triangle', gain: 0.05, to: 1001, attack: 0.08, wet: 0.5 });
        this.noise(0.8, { type: 'highpass', freq: 5000, gain: 0.03, attack: 0.1, wet: 0.6 });
        break;
      case 'zap':
        this.tone(1400, 0.28, { type: 'square', to: 180, gain: 0.07, lp: 4000 });
        this.noise(0.3, { type: 'bandpass', freq: 3000, q: 4, gain: 0.08, wet: 0.2 });
        break;
      case 'wave': case 'quake':
        this.tone(55, 1.1, { to: 28, gain: 0.32 });
        this.noise(1.2, { type: 'lowpass', freq: 400, freqTo: 80, gain: 0.3, attack: 0.02, brown: true, wet: 0.3 });
        break;
      case 'glide': case 'warp':
        this.tone(220, 0.8, { type: 'sawtooth', to: 1760, gain: 0.05, lp: 2200, attack: 0.1, wet: 0.5 });
        this.noise(0.8, { type: 'bandpass', freq: 800, freqTo: 6000, q: 3, gain: 0.06, attack: 0.15, wet: 0.5 });
        break;
      case 'phase':
        this.tone(440, 0.6, { gain: 0.07, to: 330, attack: 0.25, wet: 0.7 });
        this.tone(554, 0.6, { gain: 0.05, to: 415, attack: 0.25, wet: 0.7 });
        break;
      case 'spring':
        this.tone(180, 0.35, { type: 'triangle', to: 720, gain: 0.16 });
        this.tone(720, 0.25, { type: 'triangle', to: 360, gain: 0.08, delay: 0.3 });
        break;
      case 'well':
        this.tone(160, 1, { to: 40, gain: 0.2, wet: 0.4 });
        this.tone(320, 1, { type: 'triangle', to: 80, gain: 0.05, wet: 0.5 });
        break;
      case 'flare':
        this.noise(0.6, { type: 'highpass', freq: 2500, freqTo: 7000, gain: 0.12, attack: 0.01, wet: 0.4 });
        this.tone(2400, 0.5, { to: 900, gain: 0.03 });
        break;
      case 'timestop':
        // Tape stop: everything winds down, then the clock takes over.
        this.tone(880, 1.1, { type: 'sawtooth', to: 40, gain: 0.08, lp: 1800 });
        this.noise(1.1, { type: 'bandpass', freq: 2500, freqTo: 120, q: 1.5, gain: 0.1 });
        this.tone(60, 0.6, { gain: 0.25, delay: 1 });
        break;
      case 'ult':
        this.noise(1.2, { type: 'bandpass', freq: 300, freqTo: 5000, q: 1, gain: 0.12, attack: 0.9, wet: 0.4 });
        this.tone(110, 1.2, { type: 'sawtooth', to: 880, gain: 0.06, lp: 3000, attack: 0.9 });
        this.tone(55, 0.8, { to: 30, gain: 0.3, delay: 1.15 });
        this.noise(0.6, { type: 'lowpass', freq: 800, gain: 0.25, delay: 1.15, brown: true, wet: 0.4 });
        break;
      default: break;
    }
  }

  /** Menu or race music; `mood` picks the mix (night and storm tracks get the darker one). */
  music(on: boolean, mood?: Mood): void {
    this.musicOn = on;
    if (mood && this.music_) this.music_.mood = mood;
    this.music_?.setOn(on);
  }

  tick(_dt: number): void {
    if (this.ctx && this.musicOn) this.music_?.pump();
  }
}
