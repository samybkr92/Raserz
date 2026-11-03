/** Synthesized audio — engine, tyres, effects and a chiptune loop. No sound files needed. */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engOsc!: OscillatorNode;
  private engOsc2!: OscillatorNode;
  private engGain!: GainNode;
  private engFilter!: BiquadFilterNode;
  private screech!: GainNode;
  private musicOn = false;
  private musicT = 0;
  private step = 0;
  muted = false;

  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return;
    const ctx = new C();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engOsc = ctx.createOscillator(); this.engOsc.type = 'sawtooth';
    this.engOsc2 = ctx.createOscillator(); this.engOsc2.type = 'square';
    this.engOsc.connect(this.engFilter); this.engOsc2.connect(this.engFilter);
    this.engFilter.connect(this.engGain).connect(this.master);
    this.engOsc.start(); this.engOsc2.start();
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf; noise.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 6;
    this.screech = ctx.createGain(); this.screech.gain.value = 0;
    noise.connect(bp).connect(this.screech).connect(this.master);
    noise.start();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05);
  }

  engine(speed01: number, boosting: boolean, drifting: boolean, on: boolean): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 55 + speed01 * 160 + (boosting ? 45 : 0);
    this.engOsc.frequency.setTargetAtTime(f, t, 0.05);
    this.engOsc2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.engFilter.frequency.setTargetAtTime(500 + speed01 * 1500, t, 0.08);
    this.engGain.gain.setTargetAtTime(on ? 0.11 + speed01 * 0.08 : 0, t, 0.1);
    this.screech.gain.setTargetAtTime(on && drifting ? 0.05 : 0, t, 0.05);
  }

  private rumble: AudioBuffer | null = null;

  private hiss: AudioBuffer | null = null;

  /** Thunder: a sharp crack that rolls into a long low rumble (brown noise through a closing low-pass). */
  /** Tyres cutting through standing water: a short hiss of white noise through a band-pass. */
  splash(power = 1): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.hiss) {
      const n = Math.round(ctx.sampleRate * 0.8);
      this.hiss = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = this.hiss.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.hiss;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(2600, t);
    bp.frequency.exponentialRampToValueAtTime(900, t + 0.6);
    const g = ctx.createGain();
    const v = 0.22 * Math.min(1, power);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    src.connect(bp).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 0.8);
  }

  thunder(power = 1, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.rumble) {
      const n = Math.round(ctx.sampleRate * 4);
      this.rumble = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = this.rumble.getChannelData(0);
      let b = 0;
      for (let i = 0; i < n; i++) { b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = b * 3.5; }
    }
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.rumble;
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

  blip(freq: number, dur = 0.12, type: OscillatorType = 'square', vol = 0.25, slide = 0, delay = 0): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  sfx(name: string): void {
    switch (name) {
      case 'pickup': this.blip(660, 0.08, 'triangle'); this.blip(990, 0.12, 'triangle', 0.25, 0, 0.07); break;
      case 'boost': this.blip(220, 0.35, 'sawtooth', 0.18, 500); break;
      case 'launch': this.blip(520, 0.25, 'sawtooth', 0.2, 300); break;
      case 'shield': this.blip(880, 0.3, 'sine', 0.2, -300); break;
      case 'zap': this.blip(1200, 0.2, 'square', 0.15, -1000); break;
      case 'wave': case 'quake': this.blip(90, 0.5, 'sawtooth', 0.3, -40); break;
      case 'ram': case 'bump': this.blip(120, 0.12, 'square', 0.22, -40); break;
      case 'glide': case 'warp': this.blip(300, 0.6, 'sine', 0.2, 900); break;
      case 'phase': this.blip(600, 0.4, 'sine', 0.15, -400); break;
      case 'spring': this.blip(200, 0.3, 'triangle', 0.25, 600); break;
      case 'well': this.blip(150, 0.6, 'sine', 0.25, -100); break;
      case 'tick': for (let i = 0; i < 4; i++) this.blip(1400, 0.04, 'square', 0.1 + i * 0.06, 0, i * 0.12); break;
      case 'clock': this.blip(2100, 0.025, 'square', 0.12); this.blip(1050, 0.04, 'triangle', 0.1, 0, 0.02); break;
      case 'timestop': this.blip(800, 0.9, 'sawtooth', 0.25, -760); break;
      case 'flare': this.blip(1500, 0.5, 'sine', 0.2, -1200); break;
      case 'gate': this.blip(1047, 0.1, 'triangle', 0.25); this.blip(1319, 0.15, 'triangle', 0.25, 0, 0.08); break;
      case 'bust': this.blip(180, 0.3, 'square', 0.3, -140); break;
      case 'ult': this.blip(330, 0.5, 'sawtooth', 0.25, 900); break;
      case 'nav': this.blip(520, 0.04, 'triangle', 0.12); break;
      case 'select': this.blip(700, 0.07, 'triangle', 0.18); break;
      case 'buy': this.blip(880, 0.08, 'triangle', 0.2); this.blip(1320, 0.14, 'triangle', 0.2, 0, 0.08); break;
      case 'deny': this.blip(160, 0.2, 'square', 0.2); break;
      case 'win': for (let i = 0; i < 5; i++) this.blip(523 * 2 ** (i / 4), 0.2, 'triangle', 0.25, 0, i * 0.12); break;
      default: break;
    }
  }

  music(on: boolean): void { this.musicOn = on; }

  tick(dt: number): void {
    if (!this.ctx || !this.musicOn) return;
    this.musicT -= dt;
    if (this.musicT > 0) return;
    this.musicT = 0.15;
    const bass = [110, 110, 165, 110, 147, 147, 196, 147, 131, 131, 196, 131, 165, 165, 220, 196];
    const lead = [440, 0, 523, 0, 587, 523, 0, 440, 392, 0, 440, 0, 523, 0, 659, 587];
    const i = this.step++ % 16;
    this.blip(bass[i], 0.13, 'triangle', 0.07);
    if (lead[i] && Math.floor(this.step / 16) % 2 === 1) this.blip(lead[i], 0.11, 'square', 0.03);
    if (i % 4 === 0) this.blip(60, 0.08, 'sine', 0.12, -20);
  }
}
