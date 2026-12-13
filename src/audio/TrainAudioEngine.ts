/**
 * External-asset-free Web Audio API synthesizer for Japanese commuter EMU trains:
 * - VVVF inverter harmonic whine (speed-linked pitch sweep on power/regen braking)
 * - Speed-linked rail joint "ta-tan, ta-tan" clicks (25m rail length)
 * - Aerodynamic & rolling broadband noise
 * - ATS warning chime, Hankyu-style dual-tone typhon horn, and station departure bell
 */
export class TrainAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private vvvfOsc1: OscillatorNode | null = null;
  private vvvfOsc2: OscillatorNode | null = null;
  private vvvfGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private muted = true;
  private initialized = false;
  private railDistAccum = 0;
  private lastAtsChimeTime = 0;

  isMuted(): boolean {
    return this.muted;
  }

  /** Must be called from a user gesture to unlock AudioContext. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted && !this.initialized) {
      this.initContext();
    }
    if (this.ctx && this.ctx.state === 'suspended' && !muted) {
      void this.ctx.resume();
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.28, this.ctx.currentTime, 0.06);
    }
  }

  private initContext(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.28;
    master.connect(ctx.destination);

    // 1. VVVF inverter dual oscillators
    const vvvfGain = ctx.createGain();
    vvvfGain.gain.value = 0;
    const vvvfFilter = ctx.createBiquadFilter();
    vvvfFilter.type = 'bandpass';
    vvvfFilter.frequency.value = 680;
    vvvfFilter.Q.value = 2.5;
    vvvfGain.connect(vvvfFilter);
    vvvfFilter.connect(master);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.value = 180;
    osc1.connect(vvvfGain);
    osc1.start();

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.value = 360;
    osc2.connect(vvvfGain);
    osc2.start();

    // 2. Rolling & aerodynamic noise (filtered white noise)
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 320;

    const windGain = ctx.createGain();
    windGain.gain.value = 0;

    noiseSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    noiseSrc.start();

    this.ctx = ctx;
    this.masterGain = master;
    this.vvvfOsc1 = osc1;
    this.vvvfOsc2 = osc2;
    this.vvvfGain = vvvfGain;
    this.windGain = windGain;
    this.initialized = true;
  }

  /** Update continuous train audio each animation frame. */
  update(params: {
    speedMs: number;
    notch: number;
    atsAlarm: boolean;
    dt: number;
  }): void {
    if (!this.initialized || !this.ctx || this.muted) return;

    const now = this.ctx.currentTime;
    const speedKmh = params.speedMs * 3.6;

    // VVVF motor tone active during power or regenerative braking (> 5 km/h)
    const motorActive =
      (params.notch > 0 && speedKmh > 0.5) || (params.notch < 0 && speedKmh > 6);
    const targetVvvfGain = motorActive
      ? Math.min(0.22, 0.05 + (Math.abs(params.notch) / 4) * 0.08)
      : 0;
    const baseFreq = 165 + speedKmh * 7.2;

    this.vvvfGain?.gain.setTargetAtTime(targetVvvfGain, now, 0.08);
    this.vvvfOsc1?.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.vvvfOsc2?.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.06);

    // Rolling / wind noise scales with speed^1.5
    const windLevel = Math.min(0.35, Math.pow(speedKmh / 110, 1.5) * 0.35);
    this.windGain?.gain.setTargetAtTime(windLevel, now, 0.1);

    // Rail joint clicks every 25 meters
    this.railDistAccum += params.speedMs * params.dt;
    if (this.railDistAccum >= 25 && speedKmh > 8) {
      this.railDistAccum %= 25;
      this.playJointClick(Math.min(1, speedKmh / 90));
    }

    // Periodic ATS alarm chime
    if (params.atsAlarm && now - this.lastAtsChimeTime > 0.55) {
      this.lastAtsChimeTime = now;
      this.playAtsChime();
    }
  }

  private playJointClick(intensity: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Double bogie axle thump ("ta-tan")
    for (const delay of [0, 0.09]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(115, now + delay);
      osc.frequency.exponentialRampToValueAtTime(42, now + delay + 0.05);
      gain.gain.setValueAtTime(0.14 * intensity, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.06);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + 0.065);
    }
  }

  private playAtsChime(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1760, now);
    osc.frequency.setValueAtTime(1320, now + 0.16);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  /** Play Hankyu-style dual-tone air horn (keyboard 'H' or HUD button). */
  playHorn(): void {
    if (this.muted) return;
    if (!this.initialized) this.initContext();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (const freq of [349.23, 440.0]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.05);
      gain.gain.setValueAtTime(0.16, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.75);
    }
  }

  /** Play subtle station departure chime. */
  playDepartureBell(): void {
    if (this.muted || !this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      const t0 = now + idx * 0.12;
      gain.gain.setValueAtTime(0.14, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
