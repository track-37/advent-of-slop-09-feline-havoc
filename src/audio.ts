// All sound is synthesised at runtime — no samples, no files. One AudioContext
// unlocked on the first gesture; a master gain; short synth voices for the
// cat's chaos and a music-box advent loop that thickens with the mess.

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private musicBus: GainNode | null = null;
  private nextNote = 0;
  private step = 0;
  muted = false;

  unlock(): void {
    if (this.ctx !== null) {
      void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor === undefined) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    this.master = master;
    const music = ctx.createGain();
    music.gain.value = 0.5;
    music.connect(master);
    this.musicBus = music;
    // one second of white noise, reused by every noise voice
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.nextNote = ctx.currentTime + 0.2;
  }

  private env(peak: number, attack: number, decay: number, at: number): GainNode {
    const ctx = this.ctx as AudioContext;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    g.connect(this.master as GainNode);
    return g;
  }

  private osc(type: OscillatorType, freq: number, peak: number, attack: number, decay: number, at: number, bus?: GainNode): void {
    const ctx = this.ctx as AudioContext;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = this.env(peak, attack, decay, at);
    o.connect(g);
    if (bus !== undefined) {
      g.disconnect();
      g.connect(bus);
    }
    o.start(at);
    o.stop(at + attack + decay + 0.05);
  }

  private noise(peak: number, decay: number, at: number, filterType: BiquadFilterType, freq: number, q = 1): void {
    const ctx = this.ctx as AudioContext;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.env(peak, 0.005, decay, at);
    src.connect(f);
    f.connect(g);
    src.start(at);
    src.stop(at + decay + 0.05);
  }

  private get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private ready(): boolean {
    return this.ctx !== null && this.master !== null && !this.muted;
  }

  /** test tap: a dry wooden tick */
  tick(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.osc('sine', 1900, 0.12, 0.002, 0.05, t);
    this.noise(0.05, 0.03, t, 'highpass', 2500);
  }

  /** bauble hits the floor */
  bounce(kind: 'glass' | 'wood' | 'gold'): void {
    if (!this.ready()) return;
    const t = this.now;
    if (kind === 'wood') {
      this.osc('sine', 110, 0.2, 0.004, 0.12, t);
      this.noise(0.08, 0.06, t, 'lowpass', 500);
    } else if (kind === 'gold') {
      this.osc('sine', 880, 0.1, 0.004, 0.4, t);
      this.osc('sine', 1320, 0.06, 0.004, 0.3, t);
    } else {
      this.tinkle(0.5);
    }
  }

  /** glass breaking: noise burst over falling partials */
  shatter(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.noise(0.25, 0.25, t, 'bandpass', 3200, 0.8);
    for (let i = 0; i < 5; i++) {
      this.osc('sine', 1600 + Math.random() * 2600, 0.06, 0.002, 0.25 + Math.random() * 0.3, t + i * 0.015);
    }
  }

  private tinkle(peak: number): void {
    const t = this.now;
    for (let i = 0; i < 3; i++) {
      this.osc('sine', 1800 + Math.random() * 2400, peak * (0.5 - i * 0.12), 0.002, 0.18 + i * 0.08, t + i * 0.01);
    }
  }

  /** bar or door landing: a big soft thud */
  thudBig(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.osc('sine', 62, 0.4, 0.005, 0.35, t);
    this.noise(0.15, 0.2, t, 'lowpass', 300);
  }

  /** wood under strain */
  creak(): void {
    if (!this.ready()) return;
    const ctx = this.ctx as AudioContext;
    const t = this.now;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(150, t);
    o.frequency.linearRampToValueAtTime(85, t + 0.5);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 300;
    f.Q.value = 6;
    const g = this.env(0.08, 0.05, 0.5, t);
    o.connect(f);
    f.connect(g);
    o.start(t);
    o.stop(t + 0.6);
  }

  /** pounce: a quick filtered-noise sweep */
  whoosh(): void {
    if (!this.ready()) return;
    const ctx = this.ctx as AudioContext;
    const t = this.now;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.5;
    f.frequency.setValueAtTime(500, t);
    f.frequency.exponentialRampToValueAtTime(1600, t + 0.22);
    const g = this.env(0.12, 0.02, 0.22, t);
    src.connect(f);
    f.connect(g);
    src.start(t);
    src.stop(t + 0.3);
  }

  /** stash: a short contented purr */
  purr(): void {
    if (!this.ready()) return;
    const ctx = this.ctx as AudioContext;
    const t = this.now;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = 52;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 24;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.5;
    const amp = ctx.createGain();
    amp.gain.value = 0.5;
    lfo.connect(lfoGain);
    lfoGain.connect(amp.gain);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.1);
    g.gain.setValueAtTime(0.22, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    o.connect(amp);
    amp.connect(g);
    g.connect(this.master as GainNode);
    o.start(t);
    lfo.start(t);
    o.stop(t + 1.1);
    lfo.stop(t + 1.1);
  }

  /** a sniff: two quick breathy bursts */
  sniff(): void {
    if (!this.ready()) return;
    const t = this.now;
    this.noise(0.06, 0.07, t, 'highpass', 1400);
    this.noise(0.05, 0.09, t + 0.13, 'highpass', 1800);
  }

  /** the humans' world intruding: car door (60 s), footsteps (30 s), door (10 s) */
  cue(which: 'car' | 'steps' | 'door'): void {
    if (!this.ready()) return;
    const t = this.now;
    if (which === 'car') {
      this.osc('square', 210, 0.1, 0.002, 0.12, t);
      this.noise(0.1, 0.1, t, 'highpass', 1200);
    } else if (which === 'steps') {
      for (let i = 0; i < 3; i++) {
        this.osc('sine', 75, 0.16, 0.004, 0.1, t + i * 0.55);
        this.noise(0.05, 0.05, t + i * 0.55, 'lowpass', 400);
      }
    } else {
      this.creak();
      this.osc('sine', 130, 0.12, 0.003, 0.15, t + 0.5);
    }
  }

  /** the fish is won: a small rising fanfare */
  fanfare(): void {
    if (!this.ready()) return;
    const t = this.now;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.osc('sine', n, 0.12, 0.005, 0.5, t + i * 0.12);
      this.osc('sine', n * 2, 0.04, 0.005, 0.3, t + i * 0.12);
    });
  }

  /** music-box advent loop: sparse plucks, thickening with the chaos */
  updateMusic(intensity: number): void {
    if (!this.ready() || this.musicBus === null) return;
    const ctx = this.ctx as AudioContext;
    const ahead = ctx.currentTime + 0.3;
    // pentatonic music box, two octaves
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    while (this.nextNote < ahead) {
      const t = this.nextNote;
      const s = this.step;
      // melody: wander the scale, rest sometimes
      if (s % 2 === 0 && Math.random() < 0.8) {
        const n = scale[(s * 3 + Math.floor(Math.random() * 3)) % scale.length] as number;
        this.osc('sine', n, 0.09, 0.004, 0.9, t, this.musicBus);
        this.osc('sine', n * 2, 0.03, 0.004, 0.5, t, this.musicBus);
      }
      // layer 1: bass on the bar
      if (intensity >= 1 && s % 8 === 0) {
        this.osc('sine', 130.8, 0.1, 0.01, 0.8, t, this.musicBus);
      }
      // layer 2: shimmer
      if (intensity >= 2 && s % 4 === 2) {
        this.osc('triangle', scale[(s + 5) % scale.length] as number * 2, 0.035, 0.004, 0.4, t, this.musicBus);
      }
      this.nextNote += 0.32;
      this.step++;
    }
  }
}