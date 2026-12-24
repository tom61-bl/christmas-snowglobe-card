import { compressPhotoFile, createSharedOrnament, type OrnamentRecord, type OrnamentStyle } from './supabase';
import { computeNextBranchSlot } from './config';
import { i18n } from './i18n';

export type ComposerMode = 'wish' | 'picture';

export interface WishComposerOptions {
  getTreeSlug: () => string;
  getOrnamentCount: () => number;
  onOrnamentCreated: (record: OrnamentRecord) => void;
}

/**
 * Dual-mode interactive composer modal:
 * - mode='wish': Streamlined handwritten paper scroll wish flow.
 * - mode='picture': Photo / group selfie ornament flow (Polaroid or Gold Medallion).
 */
export class WishComposerModal {
  private modalEl: HTMLElement;
  private backdropEl: HTMLElement;
  private formEl: HTMLFormElement;
  private kickerEl: HTMLElement;
  private titleEl: HTMLElement;
  private authorInput: HTMLInputElement;
  private messageInput: HTMLTextAreaElement;
  private counterEl: HTMLElement;
  private styleFieldEl: HTMLElement;
  private photoFieldEl: HTMLElement;
  private fileInput: HTMLInputElement;
  private previewWrap: HTMLElement;
  private previewImg: HTMLImageElement;
  private clearPhotoBtn: HTMLButtonElement;
  private submitBtn: HTMLButtonElement;
  private errorEl: HTMLElement;
  private closeBtn: HTMLButtonElement;

  private mode: ComposerMode = 'wish';
  private selectedStyle: OrnamentStyle = 'stamp';
  private selectedFile: File | null = null;
  private previewObjectUrl: string | null = null;
  private isSubmitting = false;
  private hasFailedAttempt = false;

  constructor(private readonly opts: WishComposerOptions) {
    this.modalEl = document.getElementById('composer-modal')!;
    this.backdropEl = document.getElementById('composer-backdrop')!;
    this.formEl = document.getElementById('composer-form') as HTMLFormElement;
    this.kickerEl = document.getElementById('composer-kicker')!;
    this.titleEl = document.getElementById('composer-title')!;
    this.authorInput = document.getElementById('input-author') as HTMLInputElement;
    this.messageInput = document.getElementById('input-message') as HTMLTextAreaElement;
    this.counterEl = document.getElementById('composer-char-count')!;
    this.styleFieldEl = document.getElementById('composer-style-field')!;
    this.photoFieldEl = document.getElementById('composer-photo-field')!;
    this.fileInput = document.getElementById('input-photo') as HTMLInputElement;
    this.previewWrap = document.getElementById('composer-photo-preview')!;
    this.previewImg = document.getElementById('composer-preview-img') as HTMLImageElement;
    this.clearPhotoBtn = document.getElementById('btn-clear-photo') as HTMLButtonElement;
    this.submitBtn = document.getElementById('btn-submit-wish') as HTMLButtonElement;
    this.errorEl = document.getElementById('composer-error')!;
    this.closeBtn = document.getElementById('btn-composer-close') as HTMLButtonElement;

    this.bindEvents();
    i18n.subscribe(() => this.syncCopy());
  }

  private bindEvents(): void {
    this.closeBtn.addEventListener('click', () => this.close());
    this.backdropEl.addEventListener('click', () => this.close());

    window.addEventListener('keydown', (e) => {
      if (!this.modalEl.hidden && e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });

    this.messageInput.addEventListener('input', () => {
      this.counterEl.textContent = `${this.messageInput.value.length} / 280`;
    });

    document.querySelectorAll<HTMLButtonElement>('[data-ornament-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = btn.dataset.ornamentStyle as OrnamentStyle;
        this.selectedStyle = st;
        this.syncStyleChips();
      });
    });

    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0] ?? null;
      this.setPhotoFile(file);
    });

    this.clearPhotoBtn.addEventListener('click', () => {
      this.setPhotoFile(null);
      this.fileInput.value = '';
    });

    this.formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.handleSubmit();
    });
  }

  private syncStyleChips(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-ornament-style]').forEach((b) => {
      const active = b.dataset.ornamentStyle === this.selectedStyle;
      b.classList.toggle('is-selected', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }

  private syncCopy(): void {
    const t = i18n.t;
    const isPic = this.mode === 'picture';
    this.kickerEl.textContent = isPic ? t.composerPicKicker : t.composerWishKicker;
    this.titleEl.innerHTML = isPic
      ? `${t.composerPicTitle}<em>${t.composerPicTitleEm}</em>`
      : `${t.composerWishTitle}<em>${t.composerWishTitleEm}</em>`;
    this.authorInput.placeholder = t.fieldAuthorPlaceholder;
    this.messageInput.placeholder = isPic ? t.fieldMessagePicPlaceholder : t.fieldMessageWishPlaceholder;
    this.styleFieldEl.hidden = !isPic;
    this.photoFieldEl.hidden = !isPic;
    if (!this.isSubmitting) {
      this.submitBtn.textContent = this.hasFailedAttempt
        ? t.retrySubmit
        : isPic
          ? t.submitPicture
          : t.submitWish;
    }
  }

  private setPhotoFile(file: File | null): void {
    if (this.previewObjectUrl) {
      URL.revokeObjectURL(this.previewObjectUrl);
      this.previewObjectUrl = null;
    }
    this.selectedFile = file;
    if (!file) {
      this.previewWrap.hidden = true;
      this.previewImg.removeAttribute('src');
      return;
    }
    this.previewObjectUrl = URL.createObjectURL(file);
    this.previewImg.src = this.previewObjectUrl;
    this.previewWrap.hidden = false;
  }

  public open(mode: ComposerMode): void {
    this.mode = mode;
    this.selectedStyle = mode === 'picture' ? 'stamp' : 'note';
    this.hasFailedAttempt = false;
    this.syncStyleChips();
    this.syncCopy();
    this.errorEl.hidden = true;
    this.modalEl.hidden = false;
    document.body.classList.add('modal-open');
    this.authorInput.focus();
  }

  public close(): void {
    if (this.isSubmitting) return;
    this.modalEl.hidden = true;
    document.body.classList.remove('modal-open');
  }

  private async handleSubmit(): Promise<void> {
    if (this.isSubmitting) return;
    const t = i18n.t;
    const author = this.authorInput.value.trim();
    const message = this.messageInput.value.trim();

    if (!author) {
      this.showError(t.errNeedName);
      this.authorInput.focus();
      return;
    }
    if (this.mode === 'picture' && !this.selectedFile) {
      this.showError(t.errNeedPhoto);
      return;
    }
    if (!message) {
      this.showError(t.errNeedMessage);
      this.messageInput.focus();
      return;
    }

    this.isSubmitting = true;
    this.errorEl.hidden = true;
    this.submitBtn.disabled = true;
    this.submitBtn.textContent = t.submitting;

    try {
      let photoBlob: Blob | null = null;
      const style: OrnamentStyle = this.mode === 'picture' ? this.selectedStyle : 'note';
      if (this.mode === 'picture' && this.selectedFile) {
        photoBlob = await compressPhotoFile(this.selectedFile);
      }

      const slot = computeNextBranchSlot(this.opts.getOrnamentCount());
      const record = await createSharedOrnament({
        tree_slug: this.opts.getTreeSlug(),
        author,
        message,
        style,
        photoBlob,
        slot_angle: slot.slotAngle,
        slot_y: slot.slotY,
        slot_radius: slot.slotRadius,
      });

      this.opts.onOrnamentCreated(record);
      this.formEl.reset();
      this.counterEl.textContent = '0 / 280';
      this.setPhotoFile(null);
      this.hasFailedAttempt = false;
      this.isSubmitting = false;
      this.close();
    } catch {
      this.hasFailedAttempt = true;
      this.showError(t.errSubmitFail);
    } finally {
      this.isSubmitting = false;
      this.submitBtn.disabled = false;
      this.syncCopy();
    }
  }

  private showError(msg: string): void {
    this.errorEl.textContent = msg;
    this.errorEl.hidden = false;
  }
}
