export type SurfaceType = 'asphalt' | 'dirt' | 'grass' | 'concrete' | 'wood';

export interface ReelAudioParams {
  active: boolean;
  intensity: number;
  frictionFreqHz: number;
  clickRateHz: number;
  noiseGain: number;
  clickGain: number;
}

export function computeReelAudioParams(
  reelVelocity: number,
  isRetracting: boolean,
): ReelAudioParams {
  const effectiveSpeed = isRetracting ? Math.max(8.5, reelVelocity) : reelVelocity;
  if (!isRetracting && effectiveSpeed <= 0.18) {
    return {
      active: false,
      intensity: 0,
      frictionFreqHz: 2450,
      clickRateHz: 0,
      noiseGain: 0,
      clickGain: 0,
    };
  }
  const normSpeed = Math.max(0, Math.min(1, (effectiveSpeed - 0.18) / 28.0));
  return {
    active: true,
    intensity: 0.22 + normSpeed * 0.78,
    // Crisp high-frequency metallic tooth ping (no low motor drone)
    frictionFreqHz: 2450 + normSpeed * 1250,
    // Bicycle freewheel / catraca click cadence scaling proportionally with reel speed
    clickRateHz: 18.0 + normSpeed * 54.0,
    // Strictly zero continuous motor hum/buzz
    noiseGain: 0,
    clickGain: 0.022 + normSpeed * 0.020,
  };
}

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private windGain: GainNode | null = null;
  private reelClickAccum = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private crispNoiseBuffer: AudioBuffer | null = null;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.windGain) {
      this.windGain.gain.setTargetAtTime(muted ? 0 : 0.018, this.ctx.currentTime, 0.08);
    }
    if (muted) {
      this.reelClickAccum = 0;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
      this.startAmbientBreeze();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.windGain && this.ctx) {
      this.windGain.gain.setTargetAtTime(this.muted ? 0 : 0.018, this.ctx.currentTime, 0.1);
    }
  }

  public pauseAmbience(): void {
    if (this.ctx) {
      if (this.windGain) {
        this.windGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
      }
      this.reelClickAccum = 0;
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    const crispBuf = this.ctx.createBuffer(1, sampleRate, sampleRate);
    const crispData = crispBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // Pinkish soft wind filter
      data[i] = (lastOut + 0.03 * white) / 1.03;
      lastOut = data[i];
      data[i] *= 2.5;
      if (i < sampleRate) {
        crispData[i] = white;
      }
    }
    this.noiseBuffer = buf;
    this.crispNoiseBuffer = crispBuf;
  }

  private startAmbientBreeze(): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.7;

    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : 0.018;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
    this.windGain = gain;
  }

  private triggerRatchetClick(
    atTime: number,
    intensity: number,
    centerHz: number,
    clickGain: number,
  ): void {
    if (!this.ctx) return;
    const jitter = 0.94 + Math.random() * 0.12;

    // 1. Crisp mechanical pawl transient (short filtered impulse, zero hum)
    if (this.crispNoiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.crispNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((3350 + intensity * 1250) * jitter, atTime);
      bp.Q.value = 3.4;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.0001, atTime);
      nGain.gain.linearRampToValueAtTime(clickGain * 0.92, atTime + 0.0005);
      nGain.gain.exponentialRampToValueAtTime(0.0004, atTime + 0.0048);

      nSrc.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.ctx.destination);
      nSrc.start(atTime, Math.random() * 0.8, 0.006);
    }

    // 2. Light metallic ratchet tooth ring (~4.5ms ping, no motor pitch drop)
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    const f0 = centerHz * jitter;
    osc.frequency.setValueAtTime(f0, atTime);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.74, atTime + 0.0045);

    g.gain.setValueAtTime(0.0001, atTime);
    g.gain.linearRampToValueAtTime(clickGain * 0.44, atTime + 0.0004);
    g.gain.exponentialRampToValueAtTime(0.0003, atTime + 0.0055);

    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(atTime);
    osc.stop(atTime + 0.0065);
  }

  public updateReelAudio(reelVelocity: number, isRetracting: boolean, dt: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const params = computeReelAudioParams(reelVelocity, isRetracting);

    if (this.muted || !params.active || dt <= 0) {
      this.reelClickAccum = 0;
      return;
    }

    // Sub-frame accurate bicycle catraca click scheduling across [now, now + stepDt]
    const stepDt = Math.min(dt, 0.05);
    this.reelClickAccum += params.clickRateHz * stepDt;
    let spawned = 0;
    while (this.reelClickAccum >= 1 && spawned < 6) {
      this.reelClickAccum -= 1;
      const fracBehind = this.reelClickAccum / params.clickRateHz;
      const offsetSec = Math.max(0, Math.min(stepDt, stepDt - fracBehind));
      this.triggerRatchetClick(
        now + offsetSec,
        params.intensity,
        params.frictionFreqHz,
        params.clickGain,
      );
      spawned++;
    }
    if (this.reelClickAccum > 1.5) {
      this.reelClickAccum = 1.5;
    }
  }

  public playFootstep(surface: SurfaceType, sprinting: boolean): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;

    // Short percussive thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq =
      surface === 'wood' ? 185 : surface === 'dirt' || surface === 'grass' ? 95 : 135;
    osc.frequency.setValueAtTime(baseFreq * pitchJitter, now);
    osc.frequency.exponentialRampToValueAtTime(surface === 'wood' ? 68 : 38, now + 0.065);

    const vol = sprinting ? 0.08 : 0.05;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'wood' ? 0.058 : 0.075));

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);

    // Grit/scuff burst on dirt, grass, or hollow wood tap
    if (this.noiseBuffer && (surface === 'dirt' || surface === 'grass' || surface === 'wood')) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = surface === 'wood' ? 'bandpass' : 'highpass';
      filter.frequency.value = surface === 'wood' ? 520 : surface === 'dirt' ? 900 : 1400;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(vol * (surface === 'wood' ? 0.35 : 0.45), now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      nSrc.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      nSrc.start(now, Math.random(), 0.06);
    }
  }

  public playJump(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.11);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playLand(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.1);
    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playDesbique(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // Crisp slack-line whip / silk flutter snap when desbicando
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(920, now);
      filter.frequency.exponentialRampToValueAtTime(420, now + 0.11);
      filter.Q.value = 1.6;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.08, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      nSrc.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      nSrc.start(now, Math.random(), 0.15);
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.085);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playKiteLaunch(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.18);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playKiteCollect(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.12);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playLineCut(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(1450, now);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.11, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      nSrc.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      nSrc.start(now, Math.random(), 0.15);
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.12);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.windGain = null;
      this.crispNoiseBuffer = null;
      this.reelClickAccum = 0;
    }
  }
}
