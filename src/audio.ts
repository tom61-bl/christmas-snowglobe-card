export interface AudioStateListener {
  (state: { playing: boolean; error: string | null }): void;
}

/**
 * Singleton holiday BGM controller.
 * - Starts only on explicit user gesture (first "Open your Christmas" click or Music toggle).
 * - Guarantees zero overlapping audio tracks on replay or rapid clicks.
 * - Handles playback or load errors gracefully.
 */
export class SingletonAudioController {
  private audio: HTMLAudioElement | null = null;
  private isPlaying = false;
  private isStarting = false;
  private lastError: string | null = null;
  private listeners = new Set<AudioStateListener>();

  constructor(private readonly src: string) {}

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
      el.src = this.src;
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0.55;

      el.addEventListener('play', () => {
        this.isPlaying = true;
        this.lastError = null;
        this.emit();
      });

      el.addEventListener('pause', () => {
        this.isPlaying = false;
        this.emit();
      });

      el.addEventListener('error', () => {
        this.isPlaying = false;
        this.lastError = 'Music could not be loaded. Check the audio file or click to retry.';
        this.emit();
      });

      this.audio = el;
    }
    return this.audio;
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
      el.pause();
      this.isPlaying = false;
      this.emit();
      return;
    }
    await this.startFromUserGesture();
  }

  public pause(): void {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
    this.isPlaying = false;
    this.emit();
  }
}
