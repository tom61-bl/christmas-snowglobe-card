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
      const canPlayOgg = el.canPlayType('audio/ogg; codecs="vorbis"') !== '';
      el.src = canPlayOgg || !this.fallbackSrc ? this.primarySrc : this.fallbackSrc;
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
