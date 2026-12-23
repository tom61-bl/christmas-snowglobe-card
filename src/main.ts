import './styles.css';
import { CARD_CONFIG, type OrnamentDisplayItem } from './config';
import { SingletonAudioController } from './audio';
import { PhotoFlipModal } from './photoModal';
import { SnowGlobeScene } from './snowGlobe';
import { WishComposerModal } from './wishComposer';
import { fetchSharedOrnaments, subscribeToOrnaments, type OrnamentRecord } from './supabase';

function bindConfigText(): void {
  document.title = `Merry Christmas ${CARD_CONFIG.year} · Interactive Snow Globe Keepsake`;

  document.querySelectorAll<HTMLElement>('[data-bind="recipient"]').forEach((el) => {
    el.textContent = CARD_CONFIG.recipientName;
  });
  document.querySelectorAll<HTMLElement>('[data-bind="year"]').forEach((el) => {
    el.textContent = CARD_CONFIG.year;
  });
  document.querySelectorAll<HTMLElement>('[data-bind="greeting"]').forEach((el) => {
    el.textContent = CARD_CONFIG.greeting;
  });
}

function recordToDisplayItem(rec: OrnamentRecord): OrnamentDisplayItem {
  return {
    id: rec.id,
    author: rec.author,
    message: rec.message,
    style: rec.style,
    photoUrl: rec.photo_url,
    caption: `From ${rec.author}`,
    alt: rec.photo_url ? `Holiday photo shared by ${rec.author}` : `Holiday wish note from ${rec.author}`,
    slotAngle: rec.slot_angle,
    slotY: rec.slot_y,
    slotRadius: rec.slot_radius,
    isDefault: false,
  };
}

function bootstrap(): void {
  bindConfigText();

  const openingOverlay = document.getElementById('opening-overlay')!;
  const envelopeCard = document.getElementById('envelope-card')!;
  const btnOpenCard = document.getElementById('btn-open-card') as HTMLButtonElement;
  const btnSkipOpening = document.getElementById('btn-skip-opening') as HTMLButtonElement;

  const mainStage = document.getElementById('main-stage')!;
  const btnAddWish = document.getElementById('btn-add-wish') as HTMLButtonElement;
  const btnLetterHang = document.getElementById('btn-letter-hang') as HTMLButtonElement;
  const btnReplay = document.getElementById('btn-replay') as HTMLButtonElement;
  const btnMusic = document.getElementById('btn-music') as HTMLButtonElement;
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

  // Live toast helper
  let toastTimer = 0;
  const showToast = (msg: string, ms = 3200) => {
    statusToast.textContent = msg;
    statusToast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      statusToast.hidden = true;
    }, ms);
  };

  // Unified ornaments list (4 curated defaults + live guest ornaments from Supabase)
  const ornaments: OrnamentDisplayItem[] = [...CARD_CONFIG.defaultOrnaments];

  const audio = new SingletonAudioController(CARD_CONFIG.bgm.primarySrc, CARD_CONFIG.bgm.fallbackSrc);
  const photoModal = new PhotoFlipModal(ornaments);

  const renderShortcuts = () => {
    countBadge.textContent = `${ornaments.length} Ornaments`;
    shortcutsContainer.innerHTML = '';

    ornaments.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'photo-thumb-btn';
      btn.setAttribute('role', 'listitem');
      btn.setAttribute('aria-label', `Open keepsake ${idx + 1}: ${item.caption}`);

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
      label.textContent = item.isDefault ? `0${idx + 1}` : item.author.slice(0, 7);

      btn.append(ring, label);
      btn.addEventListener('click', () => photoModal.open(idx));
      shortcutsContainer.appendChild(btn);
    });
  };
  renderShortcuts();

  // Audio UI state sync
  audio.subscribe(({ playing, error }) => {
    btnMusic.setAttribute('aria-pressed', String(playing));
    btnMusic.classList.toggle('is-active', playing);
    musicLabel.textContent = playing ? 'Music On' : 'Music Off';
    if (error) showToast(error, 4500);
  });

  btnMusic.addEventListener('click', () => {
    void audio.toggle();
  });

  // 3D Glass Snow Globe
  const snowGlobe = new SnowGlobeScene({
    canvas: globeCanvas,
    initialOrnaments: ornaments,
    year: CARD_CONFIG.year,
    onSelectOrnament: (idx) => photoModal.open(idx),
    onEasterEgg: (kind) => {
      if (kind === 'tree-shake') showToast('A gentle snow flurry shakes loose from the pine boughs.', 2400);
      else if (kind === 'star-sparkle') showToast('Starlight cascades down the Christmas tree.', 2400);
      else if (kind === 'globe-shake') showToast('Snow globe swirled!', 2400);
    },
    onReady: () => {
      globeLoading.hidden = true;
    },
    onError: (msg) => {
      globeLoading.hidden = true;
      globeFallback.hidden = false;
      const body = globeFallback.querySelector('.fallback-body');
      if (body) body.textContent = msg;
    },
  });

  const appendOrnament = (record: OrnamentRecord, announce: boolean) => {
    if (ornaments.some((o) => o.id === record.id)) return;
    const item = recordToDisplayItem(record);
    const newIndex = ornaments.length;
    ornaments.push(item);
    photoModal.setItems(ornaments);
    renderShortcuts();
    snowGlobe.addOrnament(item, newIndex, true);
    if (announce) {
      showToast(`${record.author} hung a new keepsake on the tree!`, 3400);
    }
  };

  // Load shared ornaments from Supabase & subscribe to live updates
  void fetchSharedOrnaments().then((records) => {
    records.forEach((rec) => appendOrnament(rec, false));
  });
  subscribeToOrnaments((rec) => appendOrnament(rec, true));

  // Interactive Wish & Photo Composer
  const composer = new WishComposerModal({
    getOrnamentCount: () => ornaments.length,
    onOrnamentCreated: (record) => {
      appendOrnament(record, false);
      showToast('Your keepsake is now hanging on the tree!', 3400);
    },
  });

  btnAddWish.addEventListener('click', () => composer.open());
  btnLetterHang.addEventListener('click', () => composer.open());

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

  // Opening Ceremony & Replay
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
    snowGlobe.triggerSnowBurst(0.75);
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
    envelopeCard.classList.add('is-opening');
    openingTimer = window.setTimeout(() => enterMainStage(), 1450);
  };

  const replayOpening = () => {
    photoModal.close();
    composer.close();
    window.clearTimeout(openingTimer);
    isOpening = false;
    envelopeCard.classList.remove('is-opening');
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
