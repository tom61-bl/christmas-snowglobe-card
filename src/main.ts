import './styles.css';
import { CARD_CONFIG, type OrnamentDisplayItem } from './config';
import { i18n } from './i18n';
import { SingletonAudioController, playChimeSfx, triggerHaptic } from './audio';
import { PhotoFlipModal } from './photoModal';
import type { SnowGlobeScene } from './snowGlobe';
import { WishComposerModal } from './wishComposer';
import {
  createNewTree,
  fetchSharedOrnaments,
  fetchTreeMeta,
  getActiveTreeSlug,
  getOwnedOrnamentIds,
  markOrnamentOwned,
  readSwrOrnaments,
  readSwrTreeMeta,
  subscribeToTreeRoom,
  updateOrnamentPosition,
  updateTreeLetterStyle,
  updateTreePedestal,
  writeSwrOrnaments,
  writeSwrTreeMeta,
  type LetterStyle,
  type OrnamentRecord,
  type TreeMeta,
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
  const treeSlug = getActiveTreeSlug();

  const btnHangWish = document.getElementById('btn-hang-wish') as HTMLButtonElement;
  const btnHangPicture = document.getElementById('btn-hang-picture') as HTMLButtonElement;
  const btnLetterWish = document.getElementById('btn-letter-wish') as HTMLButtonElement;
  const btnLetterPicture = document.getElementById('btn-letter-picture') as HTMLButtonElement;
  const btnShareTree = document.getElementById('btn-share-tree') as HTMLButtonElement;
  const btnNewTree = document.getElementById('btn-new-tree') as HTMLButtonElement;
  const btnMusic = document.getElementById('btn-music') as HTMLButtonElement;
  const musicLabel = document.getElementById('music-label')!;
  const statusToast = document.getElementById('status-toast')!;
  const countBadge = document.getElementById('ornament-count-badge')!;
  const shortcutsContainer = document.getElementById('photo-shortcuts')!;

  const globeCanvas = document.getElementById('globe-canvas') as HTMLCanvasElement;
  const globeLoading = document.getElementById('globe-loading')!;
  const globeFallback = document.getElementById('globe-fallback')!;
  const btnFrontView = document.getElementById('btn-front-view') as HTMLButtonElement;
  const btnLetItSnow = document.getElementById('btn-let-it-snow') as HTMLButtonElement;
  const btnGlassDome = document.getElementById('btn-glass-dome') as HTMLButtonElement;
  const btnCandlelight = document.getElementById('btn-candlelight') as HTMLButtonElement;
  const placeBanner = document.getElementById('place-banner')!;
  const btnPlaceDone = document.getElementById('btn-place-done') as HTMLButtonElement;

  // Live Inline 3D Pedestal Engraving Bar
  const engraveBar = document.getElementById('engrave-bar')!;
  const inputEngravePrefix = document.getElementById('input-engrave-prefix') as HTMLInputElement;
  const btnEngraveSave = document.getElementById('btn-engrave-save') as HTMLButtonElement;
  const btnEngraveClose = document.getElementById('btn-engrave-close') as HTMLButtonElement;
  const btnPostmarkEngrave = document.getElementById('btn-postmark-engrave') as HTMLButtonElement;

  // Create Your Own Tree Modal
  const newTreeModal = document.getElementById('new-tree-modal')!;
  const newTreeBackdrop = document.getElementById('new-tree-backdrop')!;
  const btnNewTreeClose = document.getElementById('btn-new-tree-close') as HTMLButtonElement;
  const newTreeForm = document.getElementById('new-tree-form') as HTMLFormElement;
  const inputNewRecipient = document.getElementById('input-new-recipient') as HTMLInputElement;
  const inputNewPedestal = document.getElementById('input-new-pedestal') as HTMLInputElement;
  const inputNewGreeting = document.getElementById('input-new-greeting') as HTMLTextAreaElement;
  const btnSubmitNewTree = document.getElementById('btn-submit-new-tree') as HTMLButtonElement;

  let activeTreeMeta: TreeMeta = {
    slug: treeSlug,
    recipient: CARD_CONFIG.recipientName,
    greeting: CARD_CONFIG.greeting,
    pedestal_text: `${new URLSearchParams(window.location.search).get('prefix')?.slice(0, 14) ?? CARD_CONFIG.pedestalPrefix}${CARD_CONFIG.year}`,
    letter_style: 'xuan',
  };

  const letterCardEl = document.getElementById('letter-card');
  const applyLetterTheme = (theme: LetterStyle) => {
    const safe: LetterStyle = theme === 'botanical' || theme === 'lace' ? theme : 'xuan';
    activeTreeMeta.letter_style = safe;
    if (letterCardEl) letterCardEl.dataset.letterTheme = safe;
    photoModal.setLetterTheme(safe);
    document.querySelectorAll<HTMLButtonElement>('[data-letter-pick]').forEach((b) => {
      const active = b.dataset.letterPick === safe;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  };

  let toastTimer = 0;
  const showToast = (msg: string, ms = 3200) => {
    statusToast.textContent = msg;
    statusToast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      statusToast.hidden = true;
    }, ms);
  };

  const ornaments: OrnamentDisplayItem[] = [];
  const audio = new SingletonAudioController(CARD_CONFIG.bgm.primarySrc, CARD_CONFIG.bgm.fallbackSrc);
  let enterPlacementMode: (id: string) => void = () => {};
  const photoModal = new PhotoFlipModal(ornaments, (id) => enterPlacementMode(id));
  let isAudioPlaying = false;

  const setText = (id: string, value: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };

  const syncTreeMetaUI = () => {
    const t = i18n.t;
    const salutation =
      activeTreeMeta.recipient === '[Recipient Name]' || !activeTreeMeta.recipient.trim()
        ? t.recipientPlaceholder
        : `${t.salutationPrefix}${activeTreeMeta.recipient}，`;
    setText('txt-salutation', salutation);
    const greeting =
      activeTreeMeta.greeting === 'Merry Christmas'
        ? t.greetingBody
        : activeTreeMeta.greeting;
    setText('txt-greeting-body', greeting);
    setText('txt-letter-pedestal', activeTreeMeta.pedestal_text || CARD_CONFIG.year);
  };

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
      ring.dataset.thumbStyle = item.photoUrl ? item.style : 'note';

      if (item.photoUrl) {
        const img = document.createElement('img');
        img.src = item.photoUrl;
        img.alt = item.alt;
        img.loading = 'lazy';
        ring.appendChild(img);
      } else {
        const noteGlyph = document.createElement('span');
        noteGlyph.className = 'thumb-note-glyph';
        noteGlyph.textContent = '✦';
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

  i18n.subscribe((_lang, t) => {
    document.title = t.pageTitle;
    btnHangWish.textContent = t.hangWish;
    btnHangPicture.textContent = t.hangPicture;
    setText('share-label', t.shareTree);
    btnNewTree.textContent = t.myOwnTree;
    musicLabel.textContent = isAudioPlaying ? t.musicOn : t.musicOff;

    setText('txt-loading-globe', t.loadingGlobe);
    setText('txt-fallback-title', t.fallbackTitle);
    setText('txt-fallback-body', t.fallbackBody);
    const setDockLabel = (btn: HTMLButtonElement, text: string) => {
      const span = btn.querySelector('.dock-label');
      if (span) span.textContent = text;
    };
    setDockLabel(btnFrontView, t.frontView);
    setDockLabel(btnLetItSnow, t.letItSnow);
    setDockLabel(btnGlassDome, t.glassDome);
    setDockLabel(btnCandlelight, t.candlelight);
    setText('txt-globe-hint', t.globeHint);

    setText('txt-merry-christmas', t.merryChristmas);
    setText('txt-vermilion-seal', t.sealText);
    setText('txt-on-this-tree', t.onThisTree);
    btnLetterWish.textContent = t.addWishInline;
    btnLetterPicture.textContent = t.addPictureInline;

    setText('txt-engrave-title', t.engraveTitle);
    inputEngravePrefix.placeholder = t.engravePlaceholder;
    btnEngraveSave.textContent = t.engraveSave;
    setText('txt-engrave-hint', t.engraveHint);
    setText('txt-place-banner', t.placeBannerTitle);
    btnPlaceDone.textContent = t.placeBannerDone;

    setText('lbl-author', t.fieldAuthor);
    setText('lbl-photo', t.fieldPhoto);
    setText('txt-upload-prompt', t.uploadPrompt);
    setText('btn-clear-photo', t.removePhoto);
    setText('lbl-style', t.fieldStyle);
    setText('chip-stamp', t.styleStamp);
    setText('chip-fluted', t.styleFluted);
    setText('chip-wreath', t.styleWreath);
    setText('chip-film', t.styleFilm);
    setText('btn-theme-xuan', t.letterThemeXuan);
    setText('btn-theme-botanical', t.letterThemeBotanical);
    setText('btn-theme-lace', t.letterThemeLace);
    setText('lbl-message', t.fieldMessage);

    setText('new-tree-kicker', t.newTreeKicker);
    const ntTitle = document.getElementById('new-tree-title');
    if (ntTitle) ntTitle.innerHTML = `${t.newTreeTitle}<em>${t.newTreeTitleEm}</em>`;
    setText('lbl-new-tree-recipient', t.newTreeRecipient);
    inputNewRecipient.placeholder = t.newTreeRecipientPlaceholder;
    setText('lbl-new-tree-pedestal', t.newTreePedestal);
    inputNewPedestal.placeholder = t.newTreePedestalPlaceholder;
    setText('lbl-new-tree-greeting', t.newTreeGreeting);
    btnSubmitNewTree.textContent = t.newTreeSubmit;

    syncTreeMetaUI();
    renderShortcuts();
  });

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

  const openEngraveBar = () => {
    const currentPrefix = activeTreeMeta.pedestal_text.endsWith(CARD_CONFIG.year)
      ? activeTreeMeta.pedestal_text.slice(0, -CARD_CONFIG.year.length)
      : activeTreeMeta.pedestal_text;
    inputEngravePrefix.value = currentPrefix;
    engraveBar.hidden = false;
    inputEngravePrefix.focus();
  };

  let snowGlobe: SnowGlobeScene | null = null;
  let fortuneIdx = Math.floor(Math.random() * 10);

  // SWR Instant Hydration (0ms from localStorage) or gentle skeleton until remote arrives
  const cachedMeta = readSwrTreeMeta(treeSlug);
  const cachedOrnaments = readSwrOrnaments(treeSlug);
  const hasSwrCache = Boolean(cachedMeta || (cachedOrnaments && cachedOrnaments.length > 0));
  if (cachedMeta) {
    activeTreeMeta = cachedMeta;
    const urlPrefix = new URLSearchParams(window.location.search).get('prefix');
    if (urlPrefix) activeTreeMeta.pedestal_text = `${urlPrefix.slice(0, 14)}${CARD_CONFIG.year}`;
  }
  const setSkeletonLoading = (loading: boolean) => {
    ['txt-salutation', 'txt-greeting-body', 'ornament-count-badge'].forEach((id) => {
      document.getElementById(id)?.classList.toggle('is-skeleton', loading);
    });
  };
  if (!hasSwrCache) setSkeletonLoading(true);

  const previewEngraving = (prefix: string) => {
    const clean = prefix.slice(0, 14);
    const full = `${clean}${CARD_CONFIG.year}`;
    snowGlobe?.setPedestalText(full);
    setText('txt-letter-pedestal', full);
  };

  inputEngravePrefix.addEventListener('input', () => {
    previewEngraving(inputEngravePrefix.value);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-engrave-preset]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const preset = chip.dataset.engravePreset ?? '';
      inputEngravePrefix.value = preset;
      previewEngraving(preset);
      inputEngravePrefix.focus();
    });
  });

  btnEngraveSave.addEventListener('click', () => {
    const full = `${inputEngravePrefix.value.trim().slice(0, 14)}${CARD_CONFIG.year}`;
    activeTreeMeta.pedestal_text = full;
    writeSwrTreeMeta(treeSlug, activeTreeMeta);
    snowGlobe?.setPedestalText(full);
    setText('txt-letter-pedestal', full);
    void updateTreePedestal(treeSlug, full);
    engraveBar.hidden = true;
    showToast(i18n.t.toastBaseUpdated(full), 2800);
  });

  btnEngraveClose.addEventListener('click', () => {
    snowGlobe?.setPedestalText(activeTreeMeta.pedestal_text);
    setText('txt-letter-pedestal', activeTreeMeta.pedestal_text);
    engraveBar.hidden = true;
  });

  btnPostmarkEngrave.addEventListener('click', openEngraveBar);

  // Selectable Letter Cover Theme (L2 Xuan / L3 Botanical / L5 French Lace)
  applyLetterTheme(activeTreeMeta.letter_style ?? 'xuan');
  document.querySelectorAll<HTMLButtonElement>('[data-letter-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.letterPick as LetterStyle;
      applyLetterTheme(next);
      writeSwrTreeMeta(treeSlug, activeTreeMeta);
      void updateTreeLetterStyle(treeSlug, next);
    });
  });

  // Real-time Supabase Tree Room Sync + SWR Cache Persistence
  const ownedIds = getOwnedOrnamentIds();
  const rawRecords: OrnamentRecord[] = cachedOrnaments ? [...cachedOrnaments] : [];

  const appendOrnament = (record: OrnamentRecord, announce: boolean, markAsOwn = false) => {
    if (ornaments.some((o) => o.id === record.id)) return;
    if (markAsOwn) {
      ownedIds.add(record.id);
      markOrnamentOwned(record.id);
    }
    if (!rawRecords.some((r) => r.id === record.id)) {
      rawRecords.push(record);
      writeSwrOrnaments(treeSlug, rawRecords);
    }
    const item = recordToDisplayItem(record, ownedIds.has(record.id));
    const newIndex = ornaments.length;
    ornaments.push(item);
    photoModal.setItems(ornaments);
    renderShortcuts();
    snowGlobe?.addOrnament(item, newIndex, true);
    if (announce) {
      showToast(i18n.t.toastFriendHung(record.author), 3400);
    }
  };

  if (cachedOrnaments && cachedOrnaments.length > 0) {
    cachedOrnaments.forEach((rec) => appendOrnament(rec, false, false));
    syncTreeMetaUI();
  }

  // Dynamically import Three.js 3D SnowGlobe after first paint so Sky, Moon, Letter & Dock are interactive in <300ms
  void import('./snowGlobe').then(({ SnowGlobeScene }) => {
    snowGlobe = new SnowGlobeScene({
      canvas: globeCanvas,
      initialOrnaments: ornaments,
      pedestalText: activeTreeMeta.pedestal_text,
      onSelectOrnament: (idx) => photoModal.open(idx),
      onMoveOrnament: (id, slotAngle, slotY, slotRadius) => {
        const target = ornaments.find((o) => o.id === id);
        if (target) {
          target.slotAngle = slotAngle;
          target.slotY = slotY;
          target.slotRadius = slotRadius;
        }
        const rawTarget = rawRecords.find((r) => r.id === id);
        if (rawTarget) {
          rawTarget.slot_angle = slotAngle;
          rawTarget.slot_y = slotY;
          rawTarget.slot_radius = slotRadius;
          writeSwrOrnaments(treeSlug, rawRecords);
        }
        playChimeSfx('hang');
        triggerHaptic(15);
        void updateOrnamentPosition(id, slotAngle, slotY, slotRadius);
        showToast(i18n.t.toastMovedSuccess, 2200);
      },
      onTapPedestal: () => openEngraveBar(),
      onEasterEgg: (kind) => {
        triggerHaptic(15);
        if (kind === 'gift-fortune') {
          playChimeSfx('gift');
          const list = i18n.t.giftFortunes;
          const msg = list[fortuneIdx % list.length];
          fortuneIdx++;
          showToast(msg, 3800);
        } else if (kind === 'star-sparkle' || kind === 'star-wish') {
          playChimeSfx('star');
        } else if (kind === 'tree-shake' || kind === 'globe-shake') {
          playChimeSfx('tree');
        } else if (kind === 'snowman-found') {
          playChimeSfx('snowman');
        }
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
  });

  const metaPromise = fetchTreeMeta(treeSlug).then((meta) => {
    if (!meta) return;
    activeTreeMeta = meta;
    const urlPrefix = new URLSearchParams(window.location.search).get('prefix');
    if (urlPrefix) {
      activeTreeMeta.pedestal_text = `${urlPrefix.slice(0, 14)}${CARD_CONFIG.year}`;
    }
    writeSwrTreeMeta(treeSlug, activeTreeMeta);
    snowGlobe?.setPedestalText(activeTreeMeta.pedestal_text);
    applyLetterTheme(activeTreeMeta.letter_style ?? 'xuan');
    syncTreeMetaUI();
  });

  const ornPromise = fetchSharedOrnaments(treeSlug).then((records) => {
    if (records.length > 0) writeSwrOrnaments(treeSlug, records);
    records.forEach((rec) => appendOrnament(rec, false, false));
  });

  const skeletonTimer = window.setTimeout(() => setSkeletonLoading(false), 1500);
  void Promise.allSettled([metaPromise, ornPromise]).then(() => {
    window.clearTimeout(skeletonTimer);
    setSkeletonLoading(false);
  });

  subscribeToTreeRoom(treeSlug, {
    onOrnamentInsert: (rec) => appendOrnament(rec, true, false),
    onOrnamentUpdate: (rec) => {
      const target = ornaments.find((o) => o.id === rec.id);
      if (target) {
        target.slotAngle = rec.slot_angle;
        target.slotY = rec.slot_y;
        target.slotRadius = rec.slot_radius;
      }
      snowGlobe?.updateOrnamentSlot(rec.id, rec.slot_angle, rec.slot_y, rec.slot_radius);
    },
    onTreeUpdate: (meta) => {
      activeTreeMeta = meta;
      writeSwrTreeMeta(treeSlug, meta);
      snowGlobe?.setPedestalText(meta.pedestal_text);
      if (meta.letter_style) applyLetterTheme(meta.letter_style);
      syncTreeMetaUI();
    },
  });

  enterPlacementMode = (id: string) => {
    placeBanner.hidden = false;
    snowGlobe?.setPlacingOrnamentId(id);
    placeBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const exitPlacementMode = () => {
    placeBanner.hidden = true;
    snowGlobe?.setPlacingOrnamentId(null);
  };

  btnPlaceDone.addEventListener('click', exitPlacementMode);

  const composer = new WishComposerModal({
    getTreeSlug: () => treeSlug,
    getOrnamentCount: () => ornaments.length,
    onOrnamentCreated: (record) => {
      playChimeSfx('hang');
      triggerHaptic(15);
      appendOrnament(record, false, true);
      enterPlacementMode(record.id);
    },
  });

  btnHangWish.addEventListener('click', () => composer.open('wish'));
  btnLetterWish.addEventListener('click', () => composer.open('wish'));
  btnHangPicture.addEventListener('click', () => composer.open('picture'));
  btnLetterPicture.addEventListener('click', () => composer.open('picture'));

  // Share Current Tree URL
  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
  };

  btnShareTree.addEventListener('click', () => {
    const shareUrl = new URL(window.location.href);
    shareUrl.searchParams.set('tree', treeSlug);
    shareUrl.searchParams.delete('lang');
    void copyUrl(shareUrl.toString()).then(() => showToast(i18n.t.toastLinkCopied, 3600));
  });

  // Create Your Own Tree Modal
  const closeNewTreeModal = () => {
    newTreeModal.hidden = true;
    document.body.classList.remove('modal-open');
  };

  btnNewTree.addEventListener('click', () => {
    newTreeModal.hidden = false;
    document.body.classList.add('modal-open');
    inputNewRecipient.focus();
  });

  btnNewTreeClose.addEventListener('click', closeNewTreeModal);
  newTreeBackdrop.addEventListener('click', closeNewTreeModal);

  newTreeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    btnSubmitNewTree.disabled = true;
    btnSubmitNewTree.textContent = i18n.t.newTreeCreating;
    const prefix = inputNewPedestal.value.trim().slice(0, 14);
    void createNewTree({
      recipient: inputNewRecipient.value.trim() || '[Recipient Name]',
      greeting: inputNewGreeting.value.trim() || 'Merry Christmas',
      pedestal_text: `${prefix}${CARD_CONFIG.year}`,
    }).then(async (created) => {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('tree', created.slug);
      nextUrl.searchParams.delete('lang');
      nextUrl.searchParams.delete('prefix');
      await copyUrl(nextUrl.toString());
      showToast(i18n.t.toastNewTreeCreated, 3200);
      window.setTimeout(() => {
        window.location.href = nextUrl.toString();
      }, 650);
    });
  });

  // Globe controls (auto-orbit & fireworks removed)
  btnFrontView.addEventListener('click', () => snowGlobe?.resetFrontView());
  btnLetItSnow.addEventListener('click', () => {
    snowGlobe?.triggerTreeWobble(0.11, 0.04);
    snowGlobe?.triggerSnowBurst(1.0);
  });

  btnGlassDome.addEventListener('click', () => {
    if (!snowGlobe) return;
    const next = !snowGlobe.getGlassDomeVisible();
    snowGlobe.setGlassDomeVisible(next);
    btnGlassDome.setAttribute('aria-pressed', String(next));
    btnGlassDome.classList.toggle('is-active', next);
  });

  btnCandlelight.addEventListener('click', () => {
    if (!snowGlobe) return;
    const next = !snowGlobe.getCandlelightMode();
    snowGlobe.setCandlelightMode(next);
    document.body.classList.toggle('is-candlelight', next);
    btnCandlelight.setAttribute('aria-pressed', String(next));
    btnCandlelight.classList.toggle('is-active', next);
  });

  // Subtle Moon Parallax (Motion Prompt #016 Parallax) on desktop pointer move
  const moonEl = document.getElementById('celestial-moon');
  if (moonEl && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        const nx = (e.clientX / window.innerWidth - 0.5) * 14;
        const ny = (e.clientY / window.innerHeight - 0.5) * 10;
        moonEl.style.marginLeft = `${nx.toFixed(1)}px`;
        moonEl.style.marginTop = `${ny.toFixed(1)}px`;
      },
      { passive: true },
    );
  }

  // Mobile Phone "Shake to Snow" Easter Egg (DeviceMotion)
  let lastShakeTime = 0;
  window.addEventListener('devicemotion', (e) => {
    const acc = e.accelerationIncludingGravity;
    if (!acc) return;
    const mag = Math.hypot(acc.x ?? 0, acc.y ?? 0, acc.z ?? 0);
    const now = performance.now();
    if (mag > 22 && now - lastShakeTime > 1500) {
      lastShakeTime = now;
      snowGlobe?.triggerTreeWobble(0.18, -0.08);
      snowGlobe?.triggerSnowBurst(1.0);
      showToast(i18n.t.toastGlobeShake, 2200);
    }
  });
}

bootstrap();
