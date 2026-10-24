/** Fully synthesized audio: no sound files to download, works offline. */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engineOsc!: OscillatorNode;
  private engineOsc2!: OscillatorNode;
  private engineGain!: GainNode;
  private engineFilter!: BiquadFilterNode;
  private screechGain!: GainNode;
  private musicTimer = 0;
  private musicStep = 0;
  private musicOn = false;
  muted = false;

  /** Must be called from a user gesture (browser autoplay rules). */
  unlock(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();

    // Tire screech: looped noise through a band-pass.
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    bp.Q.value = 6;
    this.screechGain = ctx.createGain();
    this.screechGain.gain.value = 0;
    noise.connect(bp).connect(this.screechGain).connect(this.master);
    noise.start();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05);
  }

  engine(speed01: number, boosting: boolean, drifting: boolean, active: boolean): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 55 + speed01 * 150 + (boosting ? 40 : 0);
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + speed01 * 1400, t, 0.08);
    this.engineGain.gain.setTargetAtTime(active ? 0.12 + speed01 * 0.08 : 0, t, 0.1);
    this.screechGain.gain.setTargetAtTime(active && drifting ? 0.05 : 0, t, 0.05);
  }

  blip(freq: number, dur = 0.12, type: OscillatorType = 'square', vol = 0.25, slide = 0): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  pickup(): void { this.blip(660, 0.08, 'triangle'); setTimeout(() => this.blip(990, 0.12, 'triangle'), 70); }
  boost(): void { this.blip(220, 0.35, 'sawtooth', 0.18, 500); }
  hit(): void { this.blip(180, 0.3, 'square', 0.3, -140); }
  power(): void { this.blip(330, 0.5, 'sawtooth', 0.25, 900); }

  music(on: boolean): void {
    this.musicOn = on;
  }

  /** Tiny chiptune loop scheduled from the game loop. */
  tick(dt: number): void {
    if (!this.ctx || !this.musicOn) return;
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.16;
    const bass = [110, 110, 165, 110, 147, 147, 196, 147, 131, 131, 196, 131, 165, 165, 220, 196];
    const lead = [440, 0, 523, 0, 587, 523, 0, 440, 392, 0, 440, 0, 523, 0, 659, 587];
    const i = this.musicStep++ % 16;
    this.blip(bass[i], 0.14, 'triangle', 0.08);
    if (lead[i] && Math.floor(this.musicStep / 16) % 2 === 1) this.blip(lead[i], 0.12, 'square', 0.035);
  }
}
