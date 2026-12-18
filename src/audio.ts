// Synthesized sounds via WebAudio, so there are no asset files yet.

export class Sfx {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private master: GainNode | null = null;

  /** Must be called from a user gesture (the click that locks the pointer). */
  init(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    const len = ctx.sampleRate * 0.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.ctx = ctx;
    this.noise = buf;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
  }

  shot(): void {
    const { ctx, noise, master } = this;
    if (!ctx || !noise || !master) return;
    const t = ctx.currentTime;

    // Crack: filtered noise burst.
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(6000, t);
    lp.frequency.exponentialRampToValueAtTime(400, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(lp).connect(g).connect(master);
    src.start(t);
    src.stop(t + 0.25);

    // Thump: pitched-down sine.
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.8, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(og).connect(master);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  click(freq = 2200, vol = 0.25, delay = 0): void {
    const { ctx, master } = this;
    if (!ctx || !master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  dryFire(): void {
    this.click(1400, 0.2);
  }

  reload(duration: number): void {
    this.click(900, 0.3, 0.15); // mag out
    this.click(700, 0.35, duration * 0.6); // mag in
    this.click(1800, 0.3, duration * 0.9); // charge
  }

  hit(): void {
    this.click(3200, 0.12);
  }

  /** Boot on concrete: a short low-passed scuff plus a soft heel thump, panned a touch toward the foot. */
  footstep(loudness: number, side: number): void {
    const { ctx, noise, master } = this;
    if (!ctx || !noise || !master || loudness <= 0) return;
    const t = ctx.currentTime;
    const pan = ctx.createStereoPanner();
    pan.pan.value = side * 0.18;
    pan.connect(master);

    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 500 + loudness * 500 + Math.random() * 200;
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32 * loudness, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src.connect(bp).connect(g).connect(pan);
    src.start(t, Math.random() * 0.3);
    src.stop(t + 0.1);

    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(95 + Math.random() * 15, t);
    osc.frequency.exponentialRampToValueAtTime(50, t + 0.06);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.25 * loudness, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(og).connect(pan);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  /** Both feet hitting the floor at once: a heavier, longer step. */
  land(impact: number): void {
    const k = Math.min(impact / 7, 1);
    this.footstep(0.6 + 0.6 * k, -1);
    this.footstep(0.5 + 0.6 * k, 1);
  }

  /** Short tone for run start/finish. */
  beep(freq: number, duration = 0.12, delay = 0, vol = 0.18): void {
    const { ctx, master } = this;
    if (!ctx || !master) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.setValueAtTime(vol, t + duration * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  /** Pneumatic clack of a target swinging up. */
  popUp(): void {
    this.click(320, 0.25);
    this.click(180, 0.2, 0.03);
  }

  /** An enemy rifle shot: the player's shot sound, dulled, quieter and slightly late with distance. */
  enemyShot(pan: number, distance: number): void {
    const { ctx, noise, master } = this;
    if (!ctx || !noise || !master) return;
    const t = ctx.currentTime + Math.min(distance / 343, 0.15);
    const vol = 0.7 / (1 + distance / 10);
    const far = Math.min(distance / 40, 1);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(master);

    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(5000 - 3600 * far, t);
    lp.frequency.exponentialRampToValueAtTime(300, t + 0.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    src.connect(lp).connect(g).connect(p);
    src.start(t);
    src.stop(t + 0.28);

    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(35, t + 0.14);
    const og = ctx.createGain();
    og.gain.setValueAtTime(vol * 0.8, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(og).connect(p);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  /** A round snapping past the player's head: a short bright crack. */
  crack(): void {
    const { ctx, noise, master } = this;
    if (!ctx || !noise || !master) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.45, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    src.connect(hp).connect(g).connect(master);
    src.start(t, Math.random() * 0.3);
    src.stop(t + 0.08);
  }

  /** Player takes a hit: a dull thud and a falling grunt-like tone. */
  hurt(): void {
    const { ctx, noise, master } = this;
    if (!ctx || !noise || !master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(70, t + 0.25);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(lp).connect(g).connect(master);
    osc.start(t);
    osc.stop(t + 0.32);

    const src = ctx.createBufferSource();
    src.buffer = noise;
    const nl = ctx.createBiquadFilter();
    nl.type = 'lowpass';
    nl.frequency.value = 400;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(nl).connect(ng).connect(master);
    src.start(t);
    src.stop(t + 0.13);
  }
}
