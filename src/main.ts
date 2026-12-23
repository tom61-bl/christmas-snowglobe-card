import './styles.css';
import { CARD_CONFIG } from './config';
import { SingletonAudioController } from './audio';
import { PhotoFlipModal } from './photoModal';
import { SnowGlobeScene } from './snowGlobe';

function bindConfigText(): void {
  document.title = `Merry Christmas ${CARD_CONFIG.year} · Interactive Snow Globe Card`;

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

function renderPhotoShortcuts(onOpenPhoto: (idx: number) => void): void {
  const container = document.getElementById('photo-shortcuts');
  if (!container) return;
  container.innerHTML = '';

  CARD_CONFIG.photos.forEach((photo, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'photo-thumb-btn';
    btn.setAttribute('role', 'listitem');
    btn.setAttribute('aria-label', `Open keepsake photo ${photo.id}: ${photo.caption}`);

    const ring = document.createElement('span');
    ring.className = 'thumb-ring';

    const img = document.createElement('img');
    img.src = photo.src;
    img.alt = photo.alt;
    img.loading = 'eager';
    ring.appendChild(img);

    const num = document.createElement('span');
    num.className = 'thumb-index';
    num.textContent = `0${photo.id}`;

    btn.append(ring, num);
    btn.addEventListener('click', () => onOpenPhoto(idx));
    container.appendChild(btn);
  });
}

function bootstrap(): void {
  bindConfigText();

  const openingOverlay = document.getElementById('opening-overlay')!;
  const envelopeCard = document.getElementById('envelope-card')!;
  const btnOpenCard = document.getElementById('btn-open-card') as HTMLButtonElement;
  const btnSkipOpening = document.getElementById('btn-skip-opening') as HTMLButtonElement;
  const introVideoWrap = document.getElementById('intro-video-wrap')!;
  const introVideo = document.getElementById('intro-video') as HTMLVideoElement;

  const mainStage = document.getElementById('main-stage')!;
  const btnReplay = document.getElementById('btn-replay') as HTMLButtonElement;
  const btnMusic = document.getElementById('btn-music') as HTMLButtonElement;
  const musicLabel = document.getElementById('music-label')!;
  const audioStatus = document.getElementById('audio-status')!;

  const globeCanvas = document.getElementById('globe-canvas') as HTMLCanvasElement;
  const globeLoading = document.getElementById('globe-loading')!;
  const globeFallback = document.getElementById('globe-fallback')!;
  const btnAutoOrbit = document.getElementById('btn-auto-orbit') as HTMLButtonElement;
  const btnFrontView = document.getElementById('btn-front-view') as HTMLButtonElement;
  const btnLetItSnow = document.getElementById('btn-let-it-snow') as HTMLButtonElement;

  const audio = new SingletonAudioController(CARD_CONFIG.bgm.src);
  const photoModal = new PhotoFlipModal(CARD_CONFIG.photos);
  renderPhotoShortcuts((idx) => photoModal.open(idx));

  // Audio UI state sync
  let statusTimer = 0;
  audio.subscribe(({ playing, error }) => {
    btnMusic.setAttribute('aria-pressed', String(playing));
    btnMusic.classList.toggle('is-active', playing);
    musicLabel.textContent = playing ? 'Music On' : 'Music Off';
    if (error) {
      audioStatus.textContent = error;
      audioStatus.hidden = false;
      window.clearTimeout(statusTimer);
      statusTimer = window.setTimeout(() => {
        audioStatus.hidden = true;
      }, 4500);
    }
  });

  btnMusic.addEventListener('click', () => {
    void audio.toggle();
  });

  // Initialize 3D Snow Globe
  const snowGlobe = new SnowGlobeScene({
    canvas: globeCanvas,
    photos: CARD_CONFIG.photos,
    year: CARD_CONFIG.year,
    onSelectPhoto: (idx) => photoModal.open(idx),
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

  // Sync Auto Orbit initial state (respects prefers-reduced-motion)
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

  btnFrontView.addEventListener('click', () => {
    snowGlobe.resetFrontView();
  });

  btnLetItSnow.addEventListener('click', () => {
    snowGlobe.triggerSnowBurst();
  });

  // Opening Ceremony & Replay Controller
  let openingTimer = 0;
  let isOpening = false;
  let hasStartedMusicOnce = false;

  const enterMainStage = () => {
    window.clearTimeout(openingTimer);
    isOpening = false;
    if (!introVideo.paused) {
      introVideo.pause();
    }
    introVideoWrap.hidden = true;
    btnSkipOpening.hidden = true;
    openingOverlay.classList.add('is-dismissed');
    openingOverlay.setAttribute('aria-hidden', 'true');
    mainStage.classList.add('is-visible');
    mainStage.setAttribute('aria-hidden', 'false');
    snowGlobe.triggerSnowBurst();
  };

  const startOpeningSequence = () => {
    if (isOpening) return;
    isOpening = true;

    // Start BGM strictly on first user click (never overlaps on replay)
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

    if (CARD_CONFIG.optional.introVideoSrc) {
      envelopeCard.hidden = true;
      introVideoWrap.hidden = false;
      introVideo.src = CARD_CONFIG.optional.introVideoSrc;
      introVideo.currentTime = 0;
      introVideo.onended = () => enterMainStage();
      introVideo.onerror = () => enterMainStage();
      void introVideo.play().catch(() => enterMainStage());
      return;
    }

    // Crafted envelope unsealing animation
    envelopeCard.classList.add('is-opening');
    openingTimer = window.setTimeout(() => {
      enterMainStage();
    }, 1500);
  };

  const replayOpening = () => {
    photoModal.close();
    window.clearTimeout(openingTimer);
    isOpening = false;
    envelopeCard.hidden = false;
    envelopeCard.classList.remove('is-opening');
    introVideoWrap.hidden = true;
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
