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

export type ChimeKind = 'gift' | 'star' | 'hang' | 'tree' | 'snowman';

/**
 * Subtle tactile vibration feedback on supported mobile devices (15ms).
 */
export function triggerHaptic(ms = 15): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported platforms
  }
}

/**
 * Zero-dependency Web Audio music-box / wind-chime harmonic overtone.
 * Delicate pentatonic notes that enrich easter-egg interactions without clashing with BGM.
 */
export function playChimeSfx(kind: ChimeKind): void {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!sfxCtx) sfxCtx = new Ctx();
    if (sfxCtx.state === 'suspended') void sfxCtx.resume();

    const ctx = sfxCtx;
    const now = ctx.currentTime;

    const noteSets: Record<ChimeKind, number[]> = {
      gift: [1046.5, 1318.5, 1568.0], // C6 - E6 - G6 warm music box arpeggio
      star: [1318.5, 1568.0, 2093.0], // E6 - G6 - C7 celestial chime
      hang: [880.0, 1174.66], // A5 - D6 gentle hang clink
      tree: [1568.0, 1975.5], // G6 - B6 soft snow chime
      snowman: [1174.66, 1396.9, 1760.0], // D6 - F6 - A6 playful chime
    };

    const notes = noteSets[kind];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();
      const oGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2.0, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.036, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.52);

      oGain.gain.setValueAtTime(0.0001, start);
      oGain.gain.exponentialRampToValueAtTime(0.01, start + 0.01);
      oGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);

      osc.connect(gain);
      overtone.connect(oGain);
      gain.connect(ctx.destination);
      oGain.connect(ctx.destination);

      osc.start(start);
      overtone.start(start);
      osc.stop(start + 0.56);
      overtone.stop(start + 0.28);
    });
  } catch {
    // Ignore audio context restrictions
  }
}
