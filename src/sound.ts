import type { Timing } from './sim/boat.ts';

/** Tune of the bronze kettles. Every well timed stroke plays the next note. */
const TUNE = [0, 3, 2, 4, 3, 5, 4, 2, 0, 2, 3, 5, 6, 5, 3, 2, 4, 6, 7, 6, 5, 3, 4, 2];
const SCALE = [293.7, 329.6, 370, 440, 493.9, 587.3, 659.3, 740];
/** Lowest note of the lute in every bar of four strokes. */
const ROOTS = [0, 0, 4, 3, 0, 1, 3, 0];

/** All sounds are made on the spot: water, frame drum, kettles, gambus, gong, log cannons and the crowd. */
export class Sound {
  on = true;
  /** The band that follows the strokes. */
  music = true;
  private context: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private flow: GainNode | null = null;
  private crowd: GainNode | null = null;
  private rain: GainNode | null = null;
  private crickets: GainNode | null = null;
  private note = 0;
  private strings: { buffer: AudioBuffer; rate: number }[] = [];
  private beats = 0;
  private lastStroke = 0;
  /** Extra cheering after a burst or a narrow miss. */
  private joy = 0;

  /** Browsers only allow sound after someone touched the page. */
  wake() {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume();
      return;
    }
    const Context = globalThis.AudioContext;
    if (!Context) return;
    const c = (this.context = new Context({ latencyHint: 'interactive' }));
    this.out = c.createGain();
    this.out.gain.value = this.on ? 0.8 : 0;
    const squeeze = c.createDynamicsCompressor();
    squeeze.threshold.value = -14;
    squeeze.ratio.value = 5;
    this.out.connect(squeeze).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.strings = SCALE.map((f) => this.string(f / 2));
    this.flow = this.loop(520, 0.7, 'lowpass');
    this.crowd = this.loop(1150, 1.1, 'bandpass');
    this.rain = this.loop(3200, 0.35, 'bandpass');
    this.crickets = this.chirp();
  }

  /** Crickets: a high tone that opens and closes many times a second, in waves. */
  private chirp(): GainNode {
    const c = this.context!;
    const out = c.createGain();
    out.gain.value = 0;
    for (const [f, beat, wave, pan] of [[4180, 17, 0.9, -0.5], [4630, 21, 0.63, 0.5]]) {
      const tone = c.createOscillator();
      tone.frequency.value = f;
      const quick = c.createGain();
      quick.gain.value = 0.5;
      const lfo = c.createOscillator();
      lfo.frequency.value = beat;
      const slow = c.createGain();
      slow.gain.value = 0.5;
      const swell = c.createOscillator();
      swell.type = 'square';
      swell.frequency.value = wave;
      const depth = c.createGain();
      depth.gain.value = 0.5;
      const depth2 = c.createGain();
      depth2.gain.value = 0.5;
      lfo.connect(depth).connect(quick.gain);
      swell.connect(depth2).connect(slow.gain);
      const p = c.createStereoPanner();
      p.pan.value = pan;
      tone.connect(quick).connect(slow).connect(p).connect(out);
      for (const o of [tone, lfo, swell]) o.start();
    }
    out.connect(this.out);
    return out;
  }

  /** A plucked string: a burst of noise that goes round and round and loses its edge. */
  private string(f: number) {
    const c = this.context!;
    const period = Math.round(c.sampleRate / f);
    const buffer = c.createBuffer(1, Math.round(c.sampleRate * 1.2), c.sampleRate);
    const d = buffer.getChannelData(0);
    let soft = 0;
    for (let i = 0; i < d.length; i++) {
      if (i < period) d[i] = soft = soft * 0.45 + (Math.random() * 2 - 1) * 0.55;
      else d[i] = (d[i - period] * 0.5 + (d[i - period - 1] ?? 0) * 0.5) * 0.994;
    }
    return { buffer, rate: (f * (period + 0.5)) / c.sampleRate };
  }

  private pluck(at: number, step: number, volume: number, pan = 0, octave = 1) {
    const c = this.context!;
    const { buffer, rate } = this.strings[step % this.strings.length];
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate * octave;
    const g = c.createGain();
    g.gain.setValueAtTime(volume, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.95 / octave);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    src.connect(g).connect(p).connect(this.out);
    src.start(at);
    src.stop(at + 1 / octave);
  }

  toggle(on: boolean) {
    this.on = on;
    if (this.context) this.out.gain.setTargetAtTime(on ? 0.8 : 0, this.context.currentTime, 0.05);
  }

  sleep(asleep: boolean) {
    if (!this.context) return;
    void (asleep ? this.context.suspend() : this.context.resume());
  }

  private loop(frequency: number, q: number, type: BiquadFilterType): GainNode {
    const c = this.context!;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.out);
    src.start();
    return g;
  }

  /** Rush of water with speed, and people where they stand along the bank. */
  around(speed: number, people: number, rain = 0, night = 0) {
    if (!this.context) return;
    const t = this.context.currentTime;
    this.flow!.gain.setTargetAtTime(0.02 + Math.min(1, speed / 11) * 0.1, t, 0.3);
    const wave = 0.75 + 0.25 * Math.sin(t * 5.3) * Math.sin(t * 1.7);
    this.joy *= 0.985;
    this.crowd!.gain.setTargetAtTime((people * 0.085 + this.joy * 0.07) * wave, t, 0.25);
    this.rain!.gain.setTargetAtTime(rain * 0.075, t, 0.6);
    this.crickets!.gain.setTargetAtTime(night * 0.011 * (1 - people * 0.7), t, 0.8);
  }

  private burst(at: number, seconds: number, volume: number, from: number, to: number, type: BiquadFilterType = 'bandpass', q = 0.8, pan = 0) {
    const c = this.context!;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + seconds);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(volume, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    src.connect(f).connect(g).connect(p).connect(this.out);
    src.start(at, Math.random());
    src.stop(at + seconds + 0.05);
  }

  private tone(at: number, seconds: number, volume: number, from: number, to = from, type: OscillatorType = 'sine', pan = 0) {
    const c = this.context!;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + seconds * 0.4);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(volume, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    o.connect(g).connect(p).connect(this.out);
    o.start(at);
    o.stop(at + seconds + 0.05);
  }

  private kettle(at: number, step: number, volume: number, pan = 0) {
    const f = SCALE[step];
    this.tone(at, 1.1, volume, f, f, 'sine', pan);
    this.tone(at, 0.5, volume * 0.42, f * 2.02, f * 2.02, 'sine', pan);
    this.tone(at, 0.28, volume * 0.3, f * 2.98, f * 2.98, 'sine', pan);
    this.tone(at, 0.09, volume * 0.3, f * 5.2, f * 5.1, 'triangle', pan);
  }

  stroke(side: number, timing: Timing, rhythm: number, gas = false) {
    if (!this.context) return;
    const t = this.context.currentTime;
    const pan = side * 0.35;
    // The band follows the paddler, not the other way round.
    const beat = Math.min(0.72, Math.max(0.42, t - this.lastStroke));
    this.lastStroke = t;
    this.burst(t, 0.26, 0.17, 900, 380, 'bandpass', 0.7, pan);
    this.burst(t + 0.05, 0.3, 0.09, 2400, 1100, 'bandpass', 0.6, pan);
    if (timing === 'awal') {
      this.tone(t, 0.09, 0.12, 180, 150, 'triangle', pan);
      return;
    }
    // Frame drum: deep on the left, bright on the right.
    if (side < 0) this.tone(t, 0.3, 0.42 + rhythm * 0.2, 128, 82, 'sine');
    else {
      this.tone(t, 0.16, 0.26 + rhythm * 0.14, 215, 172, 'sine');
      this.burst(t, 0.06, 0.13, 2600, 1700);
    }
    if (timing !== 'pas' || !this.music) return;
    const root = ROOTS[Math.floor(this.beats / 4) % ROOTS.length];
    this.pluck(t, root, 0.26 + rhythm * 0.12, -0.15);
    if (rhythm > 0.3) {
      this.pluck(t + beat / 2, (root + [2, 4, 3, 4][this.beats % 4]) % 8, 0.15 + rhythm * 0.09, 0.2, 2);
      if (this.beats % 4 === 3) this.pluck(t + beat * 0.75, (root + 1) % 8, 0.14, 0.2, 2);
    }
    if (gas) for (let i = 1; i < 4; i++) {
      this.tone(t + (beat * i) / 4, 0.09, 0.2, i === 2 ? 190 : 240, 170);
      this.burst(t + (beat * i) / 4, 0.05, 0.08, 6400, 5400, 'highpass');
    }
    this.beats++;
    if (rhythm > 0.2) this.kettle(t, TUNE[this.note++ % TUNE.length], 0.05 + rhythm * 0.11, pan);
    if (rhythm > 0.55) {
      this.burst(t + beat / 2, 0.05, 0.09, 6200, 5200, 'highpass');
      this.tone(t + beat / 2, 0.1, 0.1, 240, 200);
    }
    if (rhythm > 0.85) this.burst(t + beat / 4, 0.035, 0.05, 6800, 6000, 'highpass');
  }

  thunder() {
    if (!this.context) return;
    const t = this.context.currentTime + 0.5 + Math.random() * 1.4;
    this.burst(t, 2.8, 0.34, 190, 48, 'lowpass', 0.5);
    this.burst(t + 0.35, 2.2, 0.2, 120, 40, 'lowpass', 0.5);
  }

  /** A rocket opens, or a string of firecrackers. */
  pop(small: boolean) {
    if (!this.context) return;
    const t = this.context.currentTime + (small ? 0 : 0.22);
    this.burst(t, small ? 0.09 : 0.5, small ? 0.2 : 0.3, small ? 2600 : 1400, small ? 900 : 160, 'lowpass', 0.6, Math.random() - 0.5);
    if (!small) for (let i = 0; i < 6; i++) this.burst(t + 0.25 + Math.random() * 0.6, 0.05, 0.05, 5200, 3800, 'highpass', 0.8, Math.random() - 0.5);
  }

  /** A button. */
  tap() {
    if (!this.context) return;
    this.tone(this.context.currentTime, 0.07, 0.09, 330, 250, 'triangle');
  }

  /** Something was earned: a star, a medal, a new coat. */
  prize(step = 0) {
    if (!this.context) return;
    const t = this.context.currentTime;
    [3, 5, 7].forEach((s, i) => this.kettle(t + i * 0.07, Math.min(7, s + (step % 2)), 0.13));
  }

  /** One orange; a row of them climbs the scale. */
  pick(streak: number) {
    if (!this.context) return;
    const t = this.context.currentTime;
    const f = SCALE[Math.min(7, streak)] * 2;
    this.tone(t, 0.22, 0.14, f, f, 'triangle');
    this.tone(t + 0.055, 0.3, 0.1, f * 1.5, f * 1.5);
  }

  drink() {
    if (!this.context) return;
    const t = this.context.currentTime;
    SCALE.forEach((_, i) => this.kettle(t + i * 0.055, i, 0.1));
    this.joy = 1;
  }

  /** Gong and a shout from the banks. */
  gas() {
    if (!this.context) return;
    const t = this.context.currentTime;
    [[98, 0.42, 2.6], [147.5, 0.16, 1.9], [233, 0.1, 1.3], [271, 0.07, 1]].forEach(([f, v, s]) => this.tone(t, s, v, f, f * 0.985));
    this.burst(t, 0.5, 0.2, 500, 3400, 'bandpass', 0.8);
    this.joy = 1.6;
  }

  /** Lifted out and set down in open water. */
  rescue() {
    if (!this.context) return;
    const t = this.context.currentTime;
    this.burst(t, 0.42, 0.26, 420, 1700, 'bandpass', 0.9);
    [2, 4, 6].forEach((s, i) => this.kettle(t + 0.1 + i * 0.06, s, 0.12));
  }

  whoosh() {
    if (!this.context) return;
    const t = this.context.currentTime;
    this.burst(t, 0.34, 0.24, 500, 2600, 'bandpass', 1.1);
    this.joy = 1;
  }

  /** Log cannon. `far` in metres. */
  cannon(far: number) {
    if (!this.context) return;
    const t = this.context.currentTime + Math.min(0.35, far / 340);
    const v = 1.1 / (1 + far / 55);
    this.tone(t, 1.3, v, 92, 30, 'sine');
    this.burst(t, 0.9, v * 0.9, 700, 70, 'lowpass', 0.4);
    this.burst(t + 0.18, 1.9, v * 0.28, 260, 60, 'lowpass', 0.4);
  }

  bump(force: number, soft: boolean) {
    if (!this.context) return;
    const t = this.context.currentTime;
    const v = Math.min(0.5, 0.12 + force * 0.05);
    if (soft) return this.burst(t, 0.4, 0.14, 1500, 500);
    this.tone(t, 0.17, v, 150, 88, 'triangle');
    this.tone(t, 0.1, v * 0.5, 410, 300, 'triangle');
    this.burst(t, 0.3, v * 0.6, 1100, 420);
  }

  count(go: boolean) {
    if (!this.context) return;
    this.kettle(this.context.currentTime + 0.02, go ? 7 : 3, 0.2);
    if (go) this.kettle(this.context.currentTime + 0.02, 5, 0.16);
    this.note = this.beats = 0;
  }

  finish(won: boolean) {
    if (!this.context) return;
    const t = this.context.currentTime + 0.1;
    const steps = won ? [3, 5, 6, 7, 6, 7, 5, 7] : [3, 5, 4, 5];
    steps.forEach((s, i) => {
      this.kettle(t + i * 0.16, s, 0.17);
      if (i % 2 === 0) this.tone(t + i * 0.16, 0.3, 0.4, 128, 82);
    });
    this.kettle(t + steps.length * 0.16 + 0.05, 7, 0.2);
    this.kettle(t + steps.length * 0.16 + 0.05, 3, 0.16);
    this.burst(t, 3.4, 0.3, 1300, 900, 'bandpass', 0.7);
  }
}
