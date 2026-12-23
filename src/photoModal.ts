import type { PhotoAssetConfig } from './config';

/**
 * Anti-Flash Golden Flip Photo Modal.
 * Guarantees that an image is NEVER visible before:
 * 1. Full image decode (`img.decode()`),
 * 2. Natural aspect ratio measurement (portrait & landscape fitted cleanly),
 * 3. Initial pre-flip transform state committed on screen (double rAF).
 * Monotonic requestToken prevents stale async loads during rapid switching or reopen.
 */
export class PhotoFlipModal {
  private modalEl: HTMLElement;
  private backdropEl: HTMLElement;
  private flipFrameEl: HTMLElement;
  private flipCardEl: HTMLElement;
  private placeholderEl: HTMLElement;
  private imgEl: HTMLImageElement;
  private captionEl: HTMLElement;
  private counterEl: HTMLElement;
  private btnClose: HTMLButtonElement;
  private btnPrev: HTMLButtonElement;
  private btnNext: HTMLButtonElement;

  private photos: PhotoAssetConfig[];
  private currentIndex = 0;
  private isOpen = false;
  private requestToken = 0;
  private touchStartX = 0;
  private touchStartY = 0;
  private previouslyFocused: HTMLElement | null = null;

  constructor(photos: PhotoAssetConfig[]) {
    this.photos = photos;
    this.modalEl = document.getElementById('photo-modal')!;
    this.backdropEl = document.getElementById('modal-backdrop')!;
    this.flipFrameEl = document.getElementById('flip-frame')!;
    this.flipCardEl = document.getElementById('flip-card')!;
    this.placeholderEl = document.getElementById('flip-placeholder')!;
    this.imgEl = document.getElementById('modal-image') as HTMLImageElement;
    this.captionEl = document.getElementById('modal-caption')!;
    this.counterEl = document.getElementById('modal-counter')!;
    this.btnClose = document.getElementById('btn-modal-close') as HTMLButtonElement;
    this.btnPrev = document.getElementById('btn-modal-prev') as HTMLButtonElement;
    this.btnNext = document.getElementById('btn-modal-next') as HTMLButtonElement;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.btnClose.addEventListener('click', () => this.close());
    this.backdropEl.addEventListener('click', () => this.close());
    this.btnPrev.addEventListener('click', () => this.step(-1));
    this.btnNext.addEventListener('click', () => this.step(1));

    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.step(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.step(1);
      }
    });

    this.flipFrameEl.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;
        this.touchStartX = e.touches[0].clientX;
        this.touchStartY = e.touches[0].clientY;
      },
      { passive: true },
    );

    this.flipFrameEl.addEventListener(
      'touchend',
      (e) => {
        if (!this.isOpen || e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - this.touchStartX;
        const dy = e.changedTouches[0].clientY - this.touchStartY;
        if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          this.step(dx < 0 ? 1 : -1);
        }
      },
      { passive: true },
    );
  }

  public open(index: number): void {
    const clamped = ((index % this.photos.length) + this.photos.length) % this.photos.length;
    if (!this.isOpen) {
      this.previouslyFocused = document.activeElement as HTMLElement | null;
      this.isOpen = true;
      this.modalEl.hidden = false;
      document.body.classList.add('modal-open');
      this.btnClose.focus();
    }
    void this.showPhoto(clamped, 1);
  }

  public step(delta: number): void {
    if (!this.isOpen) return;
    const next = ((this.currentIndex + delta) % this.photos.length + this.photos.length) % this.photos.length;
    void this.showPhoto(next, delta >= 0 ? 1 : -1);
  }

  public close(): void {
    if (!this.isOpen) return;
    this.requestToken++;
    this.isOpen = false;
    this.hideImageImmediately();
    this.modalEl.hidden = true;
    document.body.classList.remove('modal-open');
    this.previouslyFocused?.focus();
  }

  private hideImageImmediately(): void {
    this.flipCardEl.classList.remove('is-revealed', 'is-flipped-left', 'is-flipped-right');
    this.flipFrameEl.classList.remove('is-shining');
    this.imgEl.style.visibility = 'hidden';
    this.imgEl.style.opacity = '0';
    this.placeholderEl.style.opacity = '1';
  }

  private async showPhoto(index: number, direction: 1 | -1): Promise<void> {
    const token = ++this.requestToken;
    this.currentIndex = index;
    const photo = this.photos[index];

    // 1. Immediately conceal previous/next image and show warm golden placeholder
    this.hideImageImmediately();
    this.captionEl.textContent = photo.caption;
    this.counterEl.textContent = `${index + 1} / ${this.photos.length}`;

    // 2. Decode offscreen first so the visible <img> never flashes a partial/unflipped frame
    const loader = new Image();
    loader.decoding = 'async';
    loader.src = photo.src;

    try {
      if (typeof loader.decode === 'function') {
        await loader.decode();
      } else {
        await new Promise<void>((resolve, reject) => {
          loader.onload = () => resolve();
          loader.onerror = () => reject(new Error('Image load failed'));
        });
      }
    } catch {
      if (token !== this.requestToken || !this.isOpen) return;
      this.captionEl.textContent = `${photo.caption} — Unable to load photo`;
      return;
    }

    // Abort if user switched photos or closed the modal while decoding
    if (token !== this.requestToken || !this.isOpen) return;

    // 3. Measure natural aspect ratio and size the frame cleanly for portrait or landscape
    const nw = loader.naturalWidth || 960;
    const nh = loader.naturalHeight || 720;
    const aspect = nw / nh;
    const maxW = Math.min(window.innerWidth * 0.78, 760);
    const maxH = Math.min(window.innerHeight * 0.68, 620);

    let targetW = maxW;
    let targetH = targetW / aspect;
    if (targetH > maxH) {
      targetH = maxH;
      targetW = targetH * aspect;
    }

    this.flipCardEl.style.width = `${Math.round(targetW)}px`;
    this.flipCardEl.style.height = `${Math.round(targetH)}px`;

    // 4. Assign decoded image while still hidden, then lock initial flip angle
    this.imgEl.src = loader.src;
    this.imgEl.alt = photo.alt;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const startClass = direction >= 0 ? 'is-flipped-right' : 'is-flipped-left';

    this.flipCardEl.classList.remove('is-revealed', 'is-flipped-left', 'is-flipped-right');
    if (!reducedMotion) {
      this.flipCardEl.classList.add(startClass);
    }

    // Force layout flush + double rAF so the browser commits the hidden pre-flip state
    void this.flipCardEl.offsetWidth;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );

    if (token !== this.requestToken || !this.isOpen) return;

    // 5. Reveal with golden glow & smooth flip
    this.placeholderEl.style.opacity = '0';
    this.imgEl.style.visibility = 'visible';
    this.imgEl.style.opacity = '1';
    this.flipFrameEl.classList.add('is-shining');
    this.flipCardEl.classList.remove('is-flipped-left', 'is-flipped-right');
    this.flipCardEl.classList.add('is-revealed');
  }
}
