import './styles.css';
import { CARD_CONFIG, type OrnamentDisplayItem } from './config';
import { i18n } from './i18n';
import { SingletonAudioController } from './audio';
import { PhotoFlipModal } from './photoModal';
import { SnowGlobeScene } from './snowGlobe';
import { WishComposerModal } from './wishComposer';
import {
  fetchSharedOrnaments,
  getOwnedOrnamentIds,
  markOrnamentOwned,
  subscribeToOrnaments,
  updateOrnamentPosition,
  type OrnamentRecord,
} from './supabase';

function recordToDisplayItem(rec: OrnamentRecord, isOwn: boolean): OrnamentDisplayItem {
  return {
    id: rec.id,
    author: rec.author,
    message: rec.message,
    style: rec.style,
    photoUrl: rec.photo_url,
    caption: i18n.t.modalFrom(rec.author),
    alt: rec.photo_url ? `Holiday photo shared by ${rec.author}` : `Holiday wish note from ${rec.author}`,
    slotAngle: rec.slot_angle,
    slotY: rec.slot_y,
    slotRadius: rec.slot_radius,
    isOwn,
  };
}

function bootstrap(): void {
  const openingOverlay = document.getElementById('opening-overlay')!;
  const parcelWrap = document.getElementById('parcel-wrap')!;
  const btnOpenCard = document.getElementById('btn-open-card') as HTMLButtonElement;
  const btnSkipOpening = document.getElementById('btn-skip-opening') as HTMLButtonElement;
  const btnCoverLang = document.getElementById('btn-cover-lang') as HTMLButtonElement;

  const mainStage = document.getElementById('main-stage')!;
  const btnHangWish = document.getElementById('btn-hang-wish') as HTMLButtonElement;
  const btnHangPicture = document.getElementById('btn-hang-picture') as HTMLButtonElement;
  const btnLetterWish = document.getElementById('btn-letter-wish') as HTMLButtonElement;
  const btnLetterPicture = document.getElementById('btn-letter-picture') as HTMLButtonElement;
  const btnReplay = document.getElementById('btn-replay') as HTMLButtonElement;
  const btnMusic = document.getElementById('btn-music') as HTMLButtonElement;
  const btnLang = document.getElementById('btn-lang') as HTMLButtonElement;
  const musicLabel = document.getElementById('music-label')!;
  const statusToast = document.getElementById('status-toast')!;
  const countBadge = document.getElementById('ornament-count-badge')!;
  const shortcutsContainer = document.getElementById('photo-shortcuts')!;

  const globeCanvas = document.getElementById('globe-canvas') as HTMLCanvasElement;
  const globeLoading = document.getElementById('globe-loading')!;
  const globeFallback = document.getElementById('globe-fallback')!;
  const btnAutoOrbit = document.getElementById('btn-auto-orbit') as HTMLButtonElement;
  const btnFrontView = document.getElementById('btn-front-view') as HTMLButtonElement;
  const btnLetItSnow = document.getElementById('btn-let-it-snow') as HTMLButtonElement;
  const btnGlassDome = document.getElementById('btn-glass-dome') as HTMLButtonElement;
  const btnEngraveBase = document.getElementById('btn-engrave-base') as HTMLButtonElement;

  const PREFIX_STORAGE_KEY = 'xmas-snowglobe-pedestal-prefix';
  const urlPrefix = new URLSearchParams(window.location.search).get('prefix');
  let pedestalPrefix =
    urlPrefix !== null
      ? urlPrefix.slice(0, 14)
      : (window.localStorage.getItem(PREFIX_STORAGE_KEY) ?? CARD_CONFIG.pedestalPrefix);
  const formatPedestalText = () => `${pedestalPrefix}${CARD_CONFIG.year}`;

  let toastTimer = 0;
  const showToast = (msg: string, ms = 3200) => {
    statusToast.textContent = msg;
    statusToast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      statusToast.hidden = true;
    }, ms);
  };

  const ornaments: OrnamentDisplayItem[] = [...CARD_CONFIG.defaultOrnaments];
  const audio = new SingletonAudioController(CARD_CONFIG.bgm.primarySrc, CARD_CONFIG.bgm.fallbackSrc);
  const photoModal = new PhotoFlipModal(ornaments);

  let isAudioPlaying = false;

  const renderShortcuts = () => {
    countBadge.textContent = i18n.t.ornamentCount(ornaments.length);
    shortcutsContainer.innerHTML = '';

    if (ornaments.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-tree-hint';
      empty.textContent = i18n.t.emptyTreeHint;
      shortcutsContainer.appendChild(empty);
      return;
    }

    ornaments.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'photo-thumb-btn';
      btn.setAttribute('role', 'listitem');
      btn.setAttribute('aria-label', `${idx + 1}: ${i18n.t.modalFrom(item.author)}`);

      const ring = document.createElement('span');
      ring.className = 'thumb-ring';

      if (item.photoUrl) {
        const img = document.createElement('img');
        img.src = item.photoUrl;
        img.alt = item.alt;
        img.loading = 'lazy';
        ring.appendChild(img);
      } else {
        const noteGlyph = document.createElement('span');
        noteGlyph.className = 'thumb-note-glyph';
        noteGlyph.textContent = '✉';
        ring.appendChild(noteGlyph);
      }

      const label = document.createElement('span');
      label.className = 'thumb-index';
      label.textContent = item.author.slice(0, 8);

      btn.append(ring, label);
      btn.addEventListener('click', () => photoModal.open(idx));
      shortcutsContainer.appendChild(btn);
    });
  };

  // Sync all bilingual UI strings whenever language changes
  const setText = (id: string, value: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };

  i18n.subscribe((lang, t) => {
    document.title = t.pageTitle;
    document.querySelectorAll<HTMLElement>('[data-bind="year"]').forEach((el) => {
      el.textContent = CARD_CONFIG.year;
    });

    setText('txt-envelope-sub', t.envelopeSub);
    setText('txt-envelope-foryou', t.envelopeForYou);
    setText('txt-envelope-preview-note', t.envelopePreviewNote);
    btnOpenCard.textContent = t.envelopeButton;
    setText('txt-envelope-hint', t.envelopeHint);
    btnSkipOpening.textContent = t.envelopeSkip;
    btnCoverLang.textContent = t.langToggle;

    setText('txt-brand-title', t.brandTitle);
    btnHangWish.textContent = t.hangWish;
    btnHangPicture.textContent = t.hangPicture;
    btnReplay.textContent = t.replay;
    btnLang.textContent = t.langToggle;
    musicLabel.textContent = isAudioPlaying ? t.musicOn : t.musicOff;

    setText('txt-loading-globe', t.loadingGlobe);
    setText('txt-fallback-title', t.fallbackTitle);
    setText('txt-fallback-body', t.fallbackBody);
    btnAutoOrbit.textContent = t.autoOrbit;
    btnFrontView.textContent = t.frontView;
    btnLetItSnow.textContent = t.letItSnow;
    btnGlassDome.textContent = t.glassDome;
    btnEngraveBase.textContent = t.engraveBase;
    setText('txt-globe-hint', t.globeHint);

    const recipient = CARD_CONFIG.recipientName === '[Recipient Name]' && lang === 'zh'
      ? t.recipientPlaceholder
      : CARD_CONFIG.recipientName;
    setText('txt-salutation', `${t.salutationPrefix}${recipient},`);
    setText('txt-merry-christmas', t.merryChristmas);
    setText('txt-greeting-body', t.greetingBody);
    setText('txt-on-this-tree', t.onThisTree);
    btnLetterWish.textContent = t.addWishInline;
    btnLetterPicture.textContent = t.addPictureInline;

    setText('lbl-author', t.fieldAuthor);
    setText('lbl-photo', t.fieldPhoto);
    setText('txt-upload-prompt', t.uploadPrompt);
    setText('btn-clear-photo', t.removePhoto);
    setText('lbl-style', t.fieldStyle);
    setText('chip-polaroid', t.stylePolaroid);
    setText('chip-medallion', t.styleMedallion);
    setText('lbl-message', t.fieldMessage);

    renderShortcuts();
  });

  btnLang.addEventListener('click', () => i18n.toggle());
  btnCoverLang.addEventListener('click', () => i18n.toggle());

  audio.subscribe(({ playing, error }) => {
    isAudioPlaying = playing;
    btnMusic.setAttribute('aria-pressed', String(playing));
    btnMusic.classList.toggle('is-active', playing);
    musicLabel.textContent = playing ? i18n.t.musicOn : i18n.t.musicOff;
    if (error) {
      showToast(error.includes('blocked') ? i18n.t.toastAudioBlocked : i18n.t.toastAudioError, 4500);
    }
  });

  btnMusic.addEventListener('click', () => {
    void audio.toggle();
  });

  const snowGlobe = new SnowGlobeScene({
    canvas: globeCanvas,
    initialOrnaments: ornaments,
    pedestalText: formatPedestalText(),
    onSelectOrnament: (idx) => photoModal.open(idx),
    onMoveOrnament: (id, slotAngle, slotY, slotRadius) => {
      const target = ornaments.find((o) => o.id === id);
      if (target) {
        target.slotAngle = slotAngle;
        target.slotY = slotY;
        target.slotRadius = slotRadius;
      }
      void updateOrnamentPosition(id, slotAngle, slotY, slotRadius);
      showToast(i18n.t.toastMovedSuccess, 2200);
    },
    onEasterEgg: (kind) => {
      if (kind === 'tree-shake') showToast(i18n.t.toastTreeShake, 2400);
      else if (kind === 'star-sparkle') showToast(i18n.t.toastStarSparkle, 2400);
      else if (kind === 'globe-shake') showToast(i18n.t.toastGlobeShake, 2400);
    },
    onReady: () => {
      globeLoading.hidden = true;
    },
    onError: (msg) => {
      globeLoading.hidden = true;
      globeFallback.hidden = false;
      const body = document.getElementById('txt-fallback-body');
      if (body) body.textContent = msg;
    },
  });

  const ownedIds = getOwnedOrnamentIds();

  const appendOrnament = (record: OrnamentRecord, announce: boolean, markAsOwn = false) => {
    if (ornaments.some((o) => o.id === record.id)) return;
    if (markAsOwn) {
      ownedIds.add(record.id);
      markOrnamentOwned(record.id);
    }
    const item = recordToDisplayItem(record, ownedIds.has(record.id));
    const newIndex = ornaments.length;
    ornaments.push(item);
    photoModal.setItems(ornaments);
    renderShortcuts();
    snowGlobe.addOrnament(item, newIndex, true);
    if (announce) {
      showToast(i18n.t.toastFriendHung(record.author), 3400);
    }
  };

  void fetchSharedOrnaments().then((records) => {
    records.forEach((rec) => appendOrnament(rec, false, false));
  });
  subscribeToOrnaments(
    (rec) => appendOrnament(rec, true, false),
    (rec) => {
      const target = ornaments.find((o) => o.id === rec.id);
      if (target) {
        target.slotAngle = rec.slot_angle;
        target.slotY = rec.slot_y;
        target.slotRadius = rec.slot_radius;
      }
      snowGlobe.updateOrnamentSlot(rec.id, rec.slot_angle, rec.slot_y, rec.slot_radius);
    },
  );

  const composer = new WishComposerModal({
    getOrnamentCount: () => ornaments.length,
    onOrnamentCreated: (record) => {
      appendOrnament(record, false, true);
      showToast(i18n.t.toastHungSuccess, 3600);
    },
  });

  btnHangWish.addEventListener('click', () => composer.open('wish'));
  btnLetterWish.addEventListener('click', () => composer.open('wish'));
  btnHangPicture.addEventListener('click', () => composer.open('picture'));
  btnLetterPicture.addEventListener('click', () => composer.open('picture'));

  const syncAutoOrbitUI = () => {
    const active = snowGlobe.getAutoOrbit();
    btnAutoOrbit.setAttribute('aria-pressed', String(active));
    btnAutoOrbit.classList.toggle('is-active', active);
  };
  syncAutoOrbitUI();

  btnAutoOrbit.addEventListener('click', () => {
    snowGlobe.setAutoOrbit(!snowGlobe.getAutoOrbit());
    syncAutoOrbitUI();
  });

  btnFrontView.addEventListener('click', () => snowGlobe.resetFrontView());
  btnLetItSnow.addEventListener('click', () => {
    snowGlobe.triggerTreeWobble(0.1, 0.04);
    snowGlobe.triggerSnowBurst(1.0);
  });

  btnGlassDome.addEventListener('click', () => {
    const next = !snowGlobe.getGlassDomeVisible();
    snowGlobe.setGlassDomeVisible(next);
    btnGlassDome.setAttribute('aria-pressed', String(next));
    btnGlassDome.classList.toggle('is-active', next);
  });

  btnEngraveBase.addEventListener('click', () => {
    const entered = window.prompt(i18n.t.engravePrompt, pedestalPrefix);
    if (entered === null) return;
    pedestalPrefix = entered.trim().slice(0, 14);
    try {
      window.localStorage.setItem(PREFIX_STORAGE_KEY, pedestalPrefix);
    } catch {
      // ignore private mode errors
    }
    const label = formatPedestalText();
    snowGlobe.setPedestalText(label);
    showToast(i18n.t.toastBaseUpdated(label), 2800);
  });

  // Wrapworth-Style Untie & Reveal Ceremony
  let openingTimer = 0;
  let isOpening = false;
  let hasStartedMusicOnce = false;

  const enterMainStage = () => {
    window.clearTimeout(openingTimer);
    isOpening = false;
    btnSkipOpening.hidden = true;
    openingOverlay.classList.add('is-dismissed');
    openingOverlay.setAttribute('aria-hidden', 'true');
    mainStage.classList.add('is-visible');
    mainStage.setAttribute('aria-hidden', 'false');
    snowGlobe.triggerSnowBurst(0.7);
  };

  const startOpeningSequence = () => {
    if (isOpening) return;
    isOpening = true;

    if (!hasStartedMusicOnce) {
      hasStartedMusicOnce = true;
      void audio.startFromUserGesture();
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      enterMainStage();
      return;
    }

    btnSkipOpening.hidden = false;
    parcelWrap.classList.add('is-untying');
    openingTimer = window.setTimeout(() => enterMainStage(), 1650);
  };

  const replayOpening = () => {
    photoModal.close();
    composer.close();
    window.clearTimeout(openingTimer);
    isOpening = false;
    parcelWrap.classList.remove('is-untying');
    btnSkipOpening.hidden = true;
    openingOverlay.classList.remove('is-dismissed');
    openingOverlay.setAttribute('aria-hidden', 'false');
    mainStage.classList.remove('is-visible');
    mainStage.setAttribute('aria-hidden', 'true');
    snowGlobe.resetFrontView();
    btnOpenCard.focus();
  };

  btnOpenCard.addEventListener('click', startOpeningSequence);
  btnSkipOpening.addEventListener('click', enterMainStage);
  btnReplay.addEventListener('click', replayOpening);
}

bootstrap();
