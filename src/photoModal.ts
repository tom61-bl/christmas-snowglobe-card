import type { OrnamentDisplayItem } from './config';
import { i18n } from './i18n';

export class PhotoFlipModal {
  private modalEl: HTMLElement;
  private backdropEl: HTMLElement;
  private flipFrameEl: HTMLElement;
  private flipCardEl: HTMLElement;
  private placeholderEl: HTMLElement;
  private imgEl: HTMLImageElement;
  private notePaperEl: HTMLElement;
  private noteKickerEl: HTMLElement;
  private noteMessageEl: HTMLElement;
  private noteAuthorEl: HTMLElement;
  private captionEl: HTMLElement;
  private wishTextEl: HTMLElement;
  private counterEl: HTMLElement;
  private btnClose: HTMLButtonElement;
  private btnPrev: HTMLButtonElement;
  private btnNext: HTMLButtonElement;
  private btnMove: HTMLButtonElement;

  private items: OrnamentDisplayItem[];
  private onRequestMove?: (id: string) => void;
  private currentIndex = 0;
  private isOpen = false;
  private requestToken = 0;
  private touchStartX = 0;
  private touchStartY = 0;
  private previouslyFocused: HTMLElement | null = null;

  constructor(items: OrnamentDisplayItem[], onRequestMove?: (id: string) => void) {
    this.items = items;
    this.onRequestMove = onRequestMove;
    this.modalEl = document.getElementById('photo-modal')!;
    this.backdropEl = document.getElementById('modal-backdrop')!;
    this.flipFrameEl = document.getElementById('flip-frame')!;
    this.flipCardEl = document.getElementById('flip-card')!;
    this.placeholderEl = document.getElementById('flip-placeholder')!;
    this.imgEl = document.getElementById('modal-image') as HTMLImageElement;
    this.notePaperEl = document.getElementById('modal-note-paper')!;
    this.noteKickerEl = document.getElementById('modal-note-kicker')!;
    this.noteMessageEl = document.getElementById('modal-note-message')!;
    this.noteAuthorEl = document.getElementById('modal-note-author')!;
    this.captionEl = document.getElementById('modal-caption')!;
    this.wishTextEl = document.getElementById('modal-wish-text')!;
    this.counterEl = document.getElementById('modal-counter')!;
    this.btnClose = document.getElementById('btn-modal-close') as HTMLButtonElement;
    this.btnPrev = document.getElementById('btn-modal-prev') as HTMLButtonElement;
    this.btnNext = document.getElementById('btn-modal-next') as HTMLButtonElement;
    this.btnMove = document.getElementById('btn-modal-move') as HTMLButtonElement;

    this.bindEvents();
  }

  public setItems(items: OrnamentDisplayItem[]): void {
    this.items = items;
  }

  private bindEvents(): void {
    this.btnClose.addEventListener('click', () => this.close());
    this.backdropEl.addEventListener('click', () => this.close());
    this.btnPrev.addEventListener('click', () => this.step(-1));
    this.btnNext.addEventListener('click', () => this.step(1));
    this.btnMove.addEventListener('click', () => {
      const current = this.items[this.currentIndex];
      if (!current) return;
      this.close();
      this.onRequestMove?.(current.id);
    });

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
    if (this.items.length === 0) return;
    const clamped = ((index % this.items.length) + this.items.length) % this.items.length;
    if (!this.isOpen) {
      this.previouslyFocused = document.activeElement as HTMLElement | null;
      this.isOpen = true;
      this.modalEl.hidden = false;
      document.body.classList.add('modal-open');
      this.btnClose.focus();
    }
    void this.showItem(clamped, 1);
  }

  public step(delta: number): void {
    if (!this.isOpen || this.items.length === 0) return;
    const next = ((this.currentIndex + delta) % this.items.length + this.items.length) % this.items.length;
    void this.showItem(next, delta >= 0 ? 1 : -1);
  }

  public close(): void {
    if (!this.isOpen) return;
    this.requestToken++;
    this.isOpen = false;
    this.hideContentImmediately();
    this.modalEl.hidden = true;
    document.body.classList.remove('modal-open');
    this.previouslyFocused?.focus();
  }

  private hideContentImmediately(): void {
    this.flipCardEl.classList.remove('is-revealed', 'is-flipped-left', 'is-flipped-right');
    this.flipFrameEl.classList.remove('is-shining');
    this.imgEl.style.visibility = 'hidden';
    this.imgEl.style.opacity = '0';
    this.notePaperEl.hidden = true;
    this.placeholderEl.style.opacity = '1';
  }

  private async showItem(index: number, direction: 1 | -1): Promise<void> {
    const token = ++this.requestToken;
    this.currentIndex = index;
    const item = this.items[index];
    const t = i18n.t;

    this.hideContentImmediately();
    this.captionEl.textContent = t.modalFrom(item.author);
    this.wishTextEl.textContent = item.photoUrl ? item.message : '';
    this.counterEl.textContent = `${index + 1} / ${this.items.length}`;
    this.btnMove.textContent = t.modalMoveOnTree;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const startClass = direction >= 0 ? 'is-flipped-right' : 'is-flipped-left';

    if (!item.photoUrl) {
      const cardW = Math.min(window.innerWidth * 0.78, 460);
      const cardH = Math.min(window.innerHeight * 0.52, 340);
      this.flipCardEl.style.width = `${Math.round(cardW)}px`;
      this.flipCardEl.style.height = `${Math.round(cardH)}px`;
      this.noteKickerEl.textContent = t.modalHolidayWish;
      this.noteMessageEl.textContent = item.message;
      this.noteAuthorEl.textContent = `— ${item.author}`;

      this.flipCardEl.classList.remove('is-revealed', 'is-flipped-left', 'is-flipped-right');
      if (!reducedMotion) this.flipCardEl.classList.add(startClass);
      void this.flipCardEl.offsetWidth;
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      if (token !== this.requestToken || !this.isOpen) return;

      this.placeholderEl.style.opacity = '0';
      this.notePaperEl.hidden = false;
      this.flipFrameEl.classList.add('is-shining');
      this.flipCardEl.classList.remove('is-flipped-left', 'is-flipped-right');
      this.flipCardEl.classList.add('is-revealed');
      return;
    }

    const loader = new Image();
    loader.decoding = 'async';
    loader.crossOrigin = 'anonymous';
    loader.src = item.photoUrl;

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
      this.captionEl.textContent = t.modalLoadError(item.caption);
      return;
    }

    if (token !== this.requestToken || !this.isOpen) return;

    const nw = loader.naturalWidth || 960;
    const nh = loader.naturalHeight || 720;
    const aspect = nw / nh;
    const maxW = Math.min(window.innerWidth * 0.78, 740);
    const maxH = Math.min(window.innerHeight * 0.62, 580);

    let targetW = maxW;
    let targetH = targetW / aspect;
    if (targetH > maxH) {
      targetH = maxH;
      targetW = targetH * aspect;
    }

    this.flipCardEl.style.width = `${Math.round(targetW)}px`;
    this.flipCardEl.style.height = `${Math.round(targetH)}px`;

    this.imgEl.src = loader.src;
    this.imgEl.alt = item.alt;

    this.flipCardEl.classList.remove('is-revealed', 'is-flipped-left', 'is-flipped-right');
    if (!reducedMotion) this.flipCardEl.classList.add(startClass);

    void this.flipCardEl.offsetWidth;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );

    if (token !== this.requestToken || !this.isOpen) return;

    this.placeholderEl.style.opacity = '0';
    this.imgEl.style.visibility = 'visible';
    this.imgEl.style.opacity = '1';
    this.flipFrameEl.classList.add('is-shining');
    this.flipCardEl.classList.remove('is-flipped-left', 'is-flipped-right');
    this.flipCardEl.classList.add('is-revealed');
  }
}
