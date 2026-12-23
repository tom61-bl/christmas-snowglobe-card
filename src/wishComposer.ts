import { compressPhotoFile, createSharedOrnament, type OrnamentRecord, type OrnamentStyle } from './supabase';
import { computeNextBranchSlot } from './config';

export interface WishComposerOptions {
  getOrnamentCount: () => number;
  onOrnamentCreated: (record: OrnamentRecord) => void;
}

/**
 * Interactive "Hang a Wish & Photo" composer modal.
 * Lets any visitor upload a photo/group selfie (compressed to WebP) and write a wish,
 * then immediately hangs it onto the shared 3D Christmas tree.
 */
export class WishComposerModal {
  private modalEl: HTMLElement;
  private backdropEl: HTMLElement;
  private formEl: HTMLFormElement;
  private authorInput: HTMLInputElement;
  private messageInput: HTMLTextAreaElement;
  private counterEl: HTMLElement;
  private fileInput: HTMLInputElement;
  private previewWrap: HTMLElement;
  private previewImg: HTMLImageElement;
  private clearPhotoBtn: HTMLButtonElement;
  private submitBtn: HTMLButtonElement;
  private errorEl: HTMLElement;
  private closeBtn: HTMLButtonElement;

  private selectedStyle: OrnamentStyle = 'polaroid';
  private selectedFile: File | null = null;
  private previewObjectUrl: string | null = null;
  private isSubmitting = false;

  constructor(private readonly opts: WishComposerOptions) {
    this.modalEl = document.getElementById('composer-modal')!;
    this.backdropEl = document.getElementById('composer-backdrop')!;
    this.formEl = document.getElementById('composer-form') as HTMLFormElement;
    this.authorInput = document.getElementById('input-author') as HTMLInputElement;
    this.messageInput = document.getElementById('input-message') as HTMLTextAreaElement;
    this.counterEl = document.getElementById('composer-char-count')!;
    this.fileInput = document.getElementById('input-photo') as HTMLInputElement;
    this.previewWrap = document.getElementById('composer-photo-preview')!;
    this.previewImg = document.getElementById('composer-preview-img') as HTMLImageElement;
    this.clearPhotoBtn = document.getElementById('btn-clear-photo') as HTMLButtonElement;
    this.submitBtn = document.getElementById('btn-submit-wish') as HTMLButtonElement;
    this.errorEl = document.getElementById('composer-error')!;
    this.closeBtn = document.getElementById('btn-composer-close') as HTMLButtonElement;

    this.bindEvents();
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
        document.querySelectorAll<HTMLButtonElement>('[data-ornament-style]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-selected', active);
          b.setAttribute('aria-pressed', String(active));
        });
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

  public open(): void {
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
    const author = this.authorInput.value.trim();
    const message = this.messageInput.value.trim();

    if (!author) {
      this.showError('Please enter your name.');
      this.authorInput.focus();
      return;
    }
    if (!message) {
      this.showError('Please write a short holiday message.');
      this.messageInput.focus();
      return;
    }

    this.isSubmitting = true;
    this.errorEl.hidden = true;
    this.submitBtn.disabled = true;
    this.submitBtn.textContent = 'Hanging on the tree…';

    try {
      let photoBlob: Blob | null = null;
      let style = this.selectedStyle;
      if (this.selectedFile) {
        photoBlob = await compressPhotoFile(this.selectedFile);
        if (style === 'note') style = 'polaroid';
      } else {
        style = 'note';
      }

      const slot = computeNextBranchSlot(this.opts.getOrnamentCount());
      const record = await createSharedOrnament({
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
      this.isSubmitting = false;
      this.close();
    } catch {
      this.showError('Could not hang your ornament right now. Please try again.');
    } finally {
      this.isSubmitting = false;
      this.submitBtn.disabled = false;
      this.submitBtn.textContent = 'Hang on the Tree';
    }
  }

  private showError(msg: string): void {
    this.errorEl.textContent = msg;
    this.errorEl.hidden = false;
  }
}
