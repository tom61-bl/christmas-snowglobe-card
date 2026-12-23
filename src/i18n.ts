export type Lang = 'en' | 'zh';

export interface Translations {
  pageTitle: string;
  brandTitle: string;
  envelopeSub: string;
  envelopeForYou: string;
  envelopeButton: string;
  envelopeHint: string;
  envelopeSkip: string;
  envelopePreviewNote: string;
  hangWish: string;
  hangPicture: string;
  replay: string;
  musicOn: string;
  musicOff: string;
  langToggle: string;
  loadingGlobe: string;
  fallbackTitle: string;
  fallbackBody: string;
  autoOrbit: string;
  frontView: string;
  letItSnow: string;
  glassDome: string;
  engraveBase: string;
  engravePrompt: string;
  toastBaseUpdated: (text: string) => string;
  globeHint: string;
  salutationPrefix: string;
  recipientPlaceholder: string;
  merryChristmas: string;
  greetingBody: string;
  onThisTree: string;
  emptyTreeHint: string;
  ornamentCount: (n: number) => string;
  addWishInline: string;
  addPictureInline: string;
  toastTreeShake: string;
  toastStarSparkle: string;
  toastGlobeShake: string;
  toastHungSuccess: string;
  toastMovedSuccess: string;
  toastFriendHung: (author: string) => string;
  toastAudioBlocked: string;
  toastAudioError: string;
  modalHolidayWish: string;
  modalFrom: (author: string) => string;
  modalLoadError: (caption: string) => string;
  composerWishKicker: string;
  composerWishTitle: string;
  composerWishTitleEm: string;
  composerPicKicker: string;
  composerPicTitle: string;
  composerPicTitleEm: string;
  fieldAuthor: string;
  fieldAuthorPlaceholder: string;
  fieldMessage: string;
  fieldMessageWishPlaceholder: string;
  fieldMessagePicPlaceholder: string;
  fieldStyle: string;
  stylePolaroid: string;
  styleMedallion: string;
  styleNote: string;
  fieldPhoto: string;
  fieldOptional: string;
  uploadPrompt: string;
  removePhoto: string;
  submitWish: string;
  submitPicture: string;
  submitting: string;
  errNeedName: string;
  errNeedMessage: string;
  errNeedPhoto: string;
  errSubmitFail: string;
}

const EN: Translations = {
  pageTitle: 'Merry Christmas 2026 · Handcrafted Snow Globe Keepsake',
  brandTitle: 'WINTER KEEPSAKE · 2026',
  envelopeSub: 'DIGITAL HOLIDAY ATELIER',
  envelopeForYou: 'For you',
  envelopeButton: 'Pull to untie · Open your Christmas',
  envelopeHint: 'Acoustic Jingle Bells & handcrafted 3D snow globe',
  envelopeSkip: 'Skip',
  envelopePreviewNote: 'Merry Christmas!',
  hangWish: '+ Hang a Wish',
  hangPicture: '+ Hang a Picture',
  replay: 'Replay',
  musicOn: 'Music On',
  musicOff: 'Music Off',
  langToggle: '中文',
  loadingGlobe: 'Sculpting your snow globe…',
  fallbackTitle: 'Interactive 3D View Unavailable',
  fallbackBody: 'Your browser could not initialize WebGL. You can still read the holiday letter, hang wishes, and open all keepsake photos below.',
  autoOrbit: 'Auto Orbit',
  frontView: 'Front View',
  letItSnow: 'Let It Snow',
  glassDome: 'Glass Dome',
  engraveBase: 'Base Label',
  engravePrompt: 'Enter prefix before 2026 (e.g. ALEX → ALEX2026):',
  toastBaseUpdated: (text) => `Pedestal engraved: ${text}`,
  globeHint: 'Drag globe to rotate · Drag your own wish/photo to move · Tap tree to shake · Tap star to sparkle',
  salutationPrefix: 'To ',
  recipientPlaceholder: '[Recipient Name]',
  merryChristmas: 'Merry Christmas!',
  greetingBody: 'Merry Christmas',
  onThisTree: 'On This Tree',
  emptyTreeHint: 'No ornaments yet — hang the first wish or photo on the tree!',
  ornamentCount: (n) => `${n} Ornaments`,
  addWishInline: '+ Wish',
  addPictureInline: '+ Picture',
  toastTreeShake: 'A gentle snow flurry shakes loose from the felt boughs.',
  toastStarSparkle: 'Golden starlight ripples across the Christmas tree.',
  toastGlobeShake: 'Snow globe swirled!',
  toastHungSuccess: 'Hung on the tree! Press & drag it anytime to move it.',
  toastMovedSuccess: 'Position saved on the tree!',
  toastFriendHung: (author) => `${author} just hung a new keepsake on the tree!`,
  toastAudioBlocked: 'Playback was paused by the browser. Tap "Music Off" to play Jingle Bells.',
  toastAudioError: 'Music could not be loaded. Tap "Music Off" to retry.',
  modalHolidayWish: 'HOLIDAY WISH',
  modalFrom: (author) => `From ${author}`,
  modalLoadError: (caption) => `${caption} — Unable to load photo`,
  composerWishKicker: 'HANDWRITTEN PAPER SCROLL · 2026',
  composerWishTitle: 'Hang a holiday ',
  composerWishTitleEm: 'wish.',
  composerPicKicker: 'POLAROID OR MEDALLION · 2026',
  composerPicTitle: 'Hang a favorite ',
  composerPicTitleEm: 'picture.',
  fieldAuthor: 'Your Name',
  fieldAuthorPlaceholder: 'e.g. Alex',
  fieldMessage: 'Your Message',
  fieldMessageWishPlaceholder: 'Write a warm holiday wish for the tree…',
  fieldMessagePicPlaceholder: 'Add a short memory or caption for this photo…',
  fieldStyle: 'Frame Style',
  stylePolaroid: 'Polaroid Frame',
  styleMedallion: 'Gold Medallion',
  styleNote: 'Paper Scroll',
  fieldPhoto: 'Photo or Group Selfie',
  fieldOptional: 'Optional',
  uploadPrompt: 'Choose a photo or group selfie (auto-compressed)',
  removePhoto: 'Remove photo',
  submitWish: 'Hang Wish on Tree',
  submitPicture: 'Hang Picture on Tree',
  submitting: 'Hanging on the tree…',
  errNeedName: 'Please enter your name.',
  errNeedMessage: 'Please write a short holiday message.',
  errNeedPhoto: 'Please choose a photo to hang on the tree.',
  errSubmitFail: 'Could not hang your keepsake right now. Please try again.',
};

const ZH: Translations = {
  pageTitle: '2026 圣诞快乐 · 手作毛毡圣诞树水晶球',
  brandTitle: '冬日手作馆 · 2026',
  envelopeSub: '数字圣诞来信',
  envelopeForYou: '致特别的你',
  envelopeButton: '拉开红白麻绳 · 开启圣诞惊喜',
  envelopeHint: '附原声版《Jingle Bells》与 360° 手作圣诞树水晶球',
  envelopeSkip: '跳过开场',
  envelopePreviewNote: '圣诞快乐！',
  hangWish: '挂祝福',
  hangPicture: '挂照片',
  replay: '重播',
  musicOn: '音乐 On',
  musicOff: '音乐 Off',
  langToggle: 'EN',
  loadingGlobe: '正在唤醒你的圣诞水晶球…',
  fallbackTitle: '3D 水晶球暂不可用',
  fallbackBody: '当前浏览器未启用 WebGL，你仍可阅读圣诞信笺、挂上祝福并点击下方挂件翻看照片。',
  autoOrbit: '自动环绕',
  frontView: '正面回正',
  letItSnow: '飘落雪花',
  glassDome: '玻璃球罩',
  engraveBase: '底座刻字',
  engravePrompt: '输入 2026 前的前缀文字（例如输入 XXX 将刻为 XXX2026）：',
  toastBaseUpdated: (text) => `底座已刻字：${text}`,
  globeHint: '拖动旋转 360° · 按住拖动自己挂的信/照片可自由移动 · 点树摇晃掉雪 · 点星流光',
  salutationPrefix: '致 ',
  recipientPlaceholder: '亲爱的朋友',
  merryChristmas: '圣诞快乐！',
  greetingBody: 'Merry Christmas · 愿你的冬日充满细碎的温暖与惊喜。',
  onThisTree: '树上的心意',
  emptyTreeHint: '树上还没有挂件，快来挂上第一句祝福或照片吧！',
  ornamentCount: (n) => `共 ${n} 件挂件`,
  addWishInline: '挂祝福',
  addPictureInline: '挂照片',
  toastTreeShake: '毛毡树枝轻轻晃动，抖落了一阵细雪。',
  toastStarSparkle: '金色星光顺着圣诞树缓缓流淌。',
  toastGlobeShake: '水晶球摇起了一阵漫天飞雪！',
  toastHungSuccess: '已挂上圣诞树！按住拖动它即可自由调整位置。',
  toastMovedSuccess: '新位置已保存！',
  toastFriendHung: (author) => `${author} 刚刚往圣诞树上挂了新心意！`,
  toastAudioBlocked: '浏览器拦截了自动播放，请点击「音乐已关」开启 Jingle Bells。',
  toastAudioError: '音乐加载失败，请点击音乐按钮重试。',
  modalHolidayWish: '圣诞祝福签',
  modalFrom: (author) => `来自 ${author}`,
  modalLoadError: (caption) => `${caption} — 图片加载失败`,
  composerWishKicker: '奶油手写祝福卷轴 · 2026',
  composerWishTitle: '挂上一句圣诞',
  composerWishTitleEm: '祝福。',
  composerPicKicker: '拍立得 / 金边圆框 · 2026',
  composerPicTitle: '挂上一张珍贵',
  composerPicTitleEm: '照片。',
  fieldAuthor: '你的署名',
  fieldAuthorPlaceholder: '例如：小晚 / Alex',
  fieldMessage: '想说的话',
  fieldMessageWishPlaceholder: '写一句给 2026 圣诞节的温暖祝福…',
  fieldMessagePicPlaceholder: '为这张合照或照片写一句附言…',
  fieldStyle: '挂件样式',
  stylePolaroid: '拍立得相框',
  styleMedallion: '金边圆框',
  styleNote: '手写纸卷',
  fieldPhoto: '选择合照或个人照片',
  fieldOptional: '选填',
  uploadPrompt: '点击选择照片或合照（自动轻量化压缩）',
  removePhoto: '移除照片',
  submitWish: '挂上我的祝福',
  submitPicture: '挂上我的照片',
  submitting: '正在挂到树枝上…',
  errNeedName: '请先填写你的署名。',
  errNeedMessage: '请写一句祝福或附言。',
  errNeedPhoto: '请先选择一张要挂上树的照片。',
  errSubmitFail: '暂时无法挂上挂件，请稍后重试。',
};

const STORAGE_KEY = 'xmas-snowglobe-lang';
type LangListener = (lang: Lang, t: Translations) => void;

class I18nStore {
  private lang: Lang;
  private listeners = new Set<LangListener>();

  constructor() {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('lang');
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (q === 'zh' || q === 'en') {
      this.lang = q;
    } else if (saved === 'zh' || saved === 'en') {
      this.lang = saved;
    } else {
      this.lang = 'en';
    }
    document.documentElement.lang = this.lang === 'zh' ? 'zh-CN' : 'en';
  }

  public getLang(): Lang {
    return this.lang;
  }

  public get t(): Translations {
    return this.lang === 'zh' ? ZH : EN;
  }

  public setLang(next: Lang): void {
    if (next === this.lang) return;
    this.lang = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors in private mode
    }
    document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en';
    for (const l of this.listeners) l(next, this.t);
  }

  public toggle(): void {
    this.setLang(this.lang === 'en' ? 'zh' : 'en');
  }

  public subscribe(listener: LangListener): () => void {
    this.listeners.add(listener);
    listener(this.lang, this.t);
    return () => this.listeners.delete(listener);
  }
}

export const i18n = new I18nStore();
