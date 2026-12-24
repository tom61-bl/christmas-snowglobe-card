export interface AudioStateListener {
  (state: { playing: boolean; error: string | null }): void;
}

/**
 * Singleton holiday BGM controller with genuine acoustic audio + gentle fade-in
 * and delicate harp/chime easter-egg plucks.
 */
export class SingletonAudioController {
  private audio: HTMLAudioElement | null = null;
  private isPlaying = false;
  private isStarting = false;
  private lastError: string | null = null;
  private listeners = new Set<AudioStateListener>();
  private fadeTimer = 0;

  constructor(
    private readonly primarySrc: string,
    private readonly fallbackSrc: string,
  ) {}

  public subscribe(listener: AudioStateListener): () => void {
    this.listeners.add(listener);
    listener({ playing: this.isPlaying, error: this.lastError });
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener({ playing: this.isPlaying, error: this.lastError });
    }
  }

  private ensureAudio(): HTMLAudioElement {
    if (!this.audio) {
      const el = new Audio();
      el.src = this.primarySrc;
      el.loop = true;
      el.preload = 'none';
      el.volume = 0;

      el.addEventListener('play', () => {
        this.isPlaying = true;
        this.lastError = null;
        this.fadeTo(0.52, 1400);
        this.emit();
      });

      el.addEventListener('pause', () => {
        this.isPlaying = false;
        this.emit();
      });

      el.addEventListener('error', () => {
        if (el.src !== this.fallbackSrc && this.fallbackSrc) {
          el.src = this.fallbackSrc;
          return;
        }
        this.isPlaying = false;
        this.lastError = 'Music could not be loaded. Tap "Music Off" to retry.';
        this.emit();
      });

      this.audio = el;
    }
    return this.audio;
  }

  private fadeTo(target: number, durationMs: number): void {
    if (!this.audio) return;
    window.clearInterval(this.fadeTimer);
    const steps = 20;
    const startVol = this.audio.volume;
    let step = 0;
    this.fadeTimer = window.setInterval(() => {
      if (!this.audio) {
        window.clearInterval(this.fadeTimer);
        return;
      }
      step++;
      const t = Math.min(1, step / steps);
      this.audio.volume = startVol + (target - startVol) * t;
      if (t >= 1) window.clearInterval(this.fadeTimer);
    }, durationMs / steps);
  }

  public async startFromUserGesture(): Promise<void> {
    if (this.isPlaying || this.isStarting) return;
    this.isStarting = true;
    const el = this.ensureAudio();
    try {
      await el.play();
      this.isPlaying = true;
      this.lastError = null;
    } catch {
      this.isPlaying = false;
      this.lastError = 'Playback was blocked by the browser. Tap "Music Off" to start audio.';
    } finally {
      this.isStarting = false;
      this.emit();
    }
  }

  public async toggle(): Promise<void> {
    const el = this.ensureAudio();
    if (this.isPlaying) {
      window.clearInterval(this.fadeTimer);
      el.pause();
      this.isPlaying = false;
      this.emit();
      return;
    }
    await this.startFromUserGesture();
  }
}

let sfxCtx: AudioContext | null = null;

/**
 * Zero-dependency Web Audio API synthesizer for 3D fireworks:
 * soft launch whoosh + warm low-end bloom + sparkling chime shimmer.
 */
export function playFireworkSfx(burstDelayMs = 380): void {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!sfxCtx) sfxCtx = new Ctx();
    if (sfxCtx.state === 'suspended') void sfxCtx.resume();

    const ctx = sfxCtx;
    const now = ctx.currentTime;

    // 1. Rising whistle / soft whoosh
    const launchOsc = ctx.createOscillator();
    const launchGain = ctx.createGain();
    launchOsc.type = 'sine';
    launchOsc.frequency.setValueAtTime(280, now);
    launchOsc.frequency.exponentialRampToValueAtTime(860, now + burstDelayMs / 1000);
    launchGain.gain.setValueAtTime(0.0001, now);
    launchGain.gain.linearRampToValueAtTime(0.032, now + 0.06);
    launchGain.gain.exponentialRampToValueAtTime(0.0001, now + burstDelayMs / 1000);
    launchOsc.connect(launchGain);
    launchGain.connect(ctx.destination);
    launchOsc.start(now);
    launchOsc.stop(now + burstDelayMs / 1000 + 0.02);

    // 2. Warm firework bloom + sparkling chimes at apex
    const tBurst = now + burstDelayMs / 1000;
    const boomOsc = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boomOsc.type = 'sine';
    boomOsc.frequency.setValueAtTime(170, tBurst);
    boomOsc.frequency.exponentialRampToValueAtTime(42, tBurst + 0.28);
    boomGain.gain.setValueAtTime(0.11, tBurst);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, tBurst + 0.3);
    boomOsc.connect(boomGain);
    boomGain.connect(ctx.destination);
    boomOsc.start(tBurst);
    boomOsc.stop(tBurst + 0.32);

    const sparkleFreqs = [1568, 1975.5, 2349.3, 2793.8];
    sparkleFreqs.forEach((freq, i) => {
      const start = tBurst + 0.03 + i * 0.045;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.032, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    });
  } catch {
    // Ignore audio context restrictions
  }
}
