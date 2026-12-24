export type Lang = 'en' | 'zh';

export interface Translations {
  pageTitle: string;
  brandTitle: string;
  hangWish: string;
  hangPicture: string;
  shareTree: string;
  myOwnTree: string;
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
  candlelight: string;
  fireworks: string;
  globeHint: string;
  salutationPrefix: string;
  recipientPlaceholder: string;
  merryChristmas: string;
  greetingBody: string;
  sealText: string;
  onThisTree: string;
  emptyTreeHint: string;
  ornamentCount: (n: number) => string;
  addWishInline: string;
  addPictureInline: string;
  engraveTitle: string;
  engravePlaceholder: string;
  engraveSave: string;
  engraveHint: string;
  placeBannerTitle: string;
  placeBannerDone: string;
  modalMoveOnTree: string;
  toastTreeShake: string;
  toastStarSparkle: string;
  toastStarWish: string;
  toastGlobeShake: string;
  toastSnowmanFound: string;
  toastHungSuccess: string;
  toastMovedSuccess: string;
  toastBaseUpdated: (text: string) => string;
  toastLinkCopied: string;
  toastFriendHung: (author: string) => string;
  toastAudioBlocked: string;
  toastAudioError: string;
  giftFortunes: string[];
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
  styleStamp: string;
  styleFluted: string;
  styleWreath: string;
  styleFilm: string;
  letterThemeXuan: string;
  letterThemeBotanical: string;
  letterThemeLace: string;
  fieldPhoto: string;
  uploadPrompt: string;
  removePhoto: string;
  submitWish: string;
  submitPicture: string;
  submitting: string;
  errNeedName: string;
  errNeedMessage: string;
  errNeedPhoto: string;
  errSubmitFail: string;
  newTreeKicker: string;
  newTreeTitle: string;
  newTreeTitleEm: string;
  newTreeRecipient: string;
  newTreeRecipientPlaceholder: string;
  newTreePedestal: string;
  newTreePedestalPlaceholder: string;
  newTreeGreeting: string;
  newTreeSubmit: string;
  newTreeCreating: string;
  toastNewTreeCreated: string;
}

const EN: Translations = {
  pageTitle: 'Merry Christmas 2026 · Handcrafted Snow Globe Keepsake',
  brandTitle: 'WINTER KEEPSAKE · 2026',
  hangWish: '+ Hang a Wish',
  hangPicture: '+ Hang a Picture',
  shareTree: 'Share Tree',
  myOwnTree: 'My Own Tree',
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
  candlelight: 'Candlelight',
  fireworks: 'Fireworks',
  globeHint: 'Tap gold pedestal to engrave · Drag your ornaments · Tap gifts, tree, hidden snowman & long-press star',
  salutationPrefix: 'To ',
  recipientPlaceholder: '[Recipient Name]',
  merryChristmas: 'Merry Christmas!',
  greetingBody: 'Merry Christmas',
  sealText: '岁安',
  onThisTree: 'On This Tree',
  emptyTreeHint: 'No ornaments yet — hang the first wish or photo on this tree!',
  ornamentCount: (n) => `${n} Ornaments`,
  addWishInline: '+ Wish',
  addPictureInline: '+ Picture',
  engraveTitle: 'Engrave Gold Pedestal',
  engravePlaceholder: 'Prefix before 2026 (e.g. ALEX)',
  engraveSave: 'Save to Tree',
  engraveHint: 'Live 3D preview · Tap pedestal anytime to edit',
  placeBannerTitle: 'Tap any branch on the tree to place it (drag to rotate 360°)',
  placeBannerDone: 'Done',
  modalMoveOnTree: 'Move Position on Tree',
  toastTreeShake: 'A gentle snow flurry shakes loose from the felt boughs.',
  toastStarSparkle: 'Golden starlight ripples across the Christmas tree.',
  toastStarWish: '✦ A shooting star crossed the winter sky — make a wish for 2026!',
  toastGlobeShake: 'Snow globe swirled into a winter flurry!',
  toastSnowmanFound: '⛄ You found the hidden felt snowman behind the trunk!',
  toastHungSuccess: 'Hung on the tree! Press & drag it anytime to reposition.',
  toastMovedSuccess: 'New position synced to the shared tree!',
  toastBaseUpdated: (text) => `Pedestal engraved: ✦ ${text} ✦`,
  toastLinkCopied: 'Shared tree link copied! Friends can decorate this same tree live.',
  toastFriendHung: (author) => `${author} just hung a new keepsake on the tree!`,
  toastAudioBlocked: 'Playback paused by browser. Tap "Music Off" to play Jingle Bells.',
  toastAudioError: 'Music could not be loaded. Tap "Music Off" to retry.',
  giftFortunes: [
    '🎁 Gift Fortune: May 2026 bring gentle mornings and unexpected joy.',
    '🎁 Gift Fortune: Peace like a crimson apple, sweetness like a winter persimmon.',
    '🎁 Gift Fortune: Tonight calls for warm cocoa and someone you love.',
    '🎁 Gift Fortune: Everything you hoped for is quietly on its way.',
    '🎁 Gift Fortune: Wishing you bright lantern light through every winter night.',
  ],
  modalHolidayWish: 'HOLIDAY WISH',
  modalFrom: (author) => `From ${author}`,
  modalLoadError: (caption) => `${caption} — Unable to load photo`,
  composerWishKicker: 'HANDWRITTEN BLESSING SCROLL · 2026',
  composerWishTitle: 'Hang a holiday ',
  composerWishTitleEm: 'wish.',
  composerPicKicker: 'CURATED MUSEUM FRAMES · 2026',
  composerPicTitle: 'Hang a favorite ',
  composerPicTitleEm: 'picture.',
  fieldAuthor: 'Your Name',
  fieldAuthorPlaceholder: 'e.g. Alex',
  fieldMessage: 'Your Message',
  fieldMessageWishPlaceholder: 'Write a warm holiday wish for the tree…',
  fieldMessagePicPlaceholder: 'Add a short memory or caption for this photo…',
  fieldStyle: 'Frame Style',
  styleStamp: 'F2 · Postage Stamp',
  styleFluted: 'F4 · Fluted Glass',
  styleWreath: 'F5 · Felt Wreath',
  styleFilm: 'F6 · 35mm Film',
  letterThemeXuan: 'L2 · Xuan Scroll',
  letterThemeBotanical: 'L3 · Botanical',
  letterThemeLace: 'L5 · French Lace',
  fieldPhoto: 'Photo or Group Selfie',
  uploadPrompt: 'Choose a photo or group selfie (auto-compressed)',
  removePhoto: 'Remove photo',
  submitWish: 'Hang Wish on Tree',
  submitPicture: 'Hang Picture on Tree',
  submitting: 'Hanging on the tree…',
  errNeedName: 'Please enter your name.',
  errNeedMessage: 'Please write a short holiday message.',
  errNeedPhoto: 'Please choose a photo to hang on the tree.',
  errSubmitFail: 'Could not hang your keepsake right now. Please try again.',
  newTreeKicker: 'CREATE YOUR OWN · 2026',
  newTreeTitle: 'Plant your own ',
  newTreeTitleEm: 'Christmas tree.',
  newTreeRecipient: 'Tree Title / Recipient',
  newTreeRecipientPlaceholder: 'e.g. Alex & Friends',
  newTreePedestal: 'Gold Pedestal Prefix (before 2026)',
  newTreePedestalPlaceholder: 'e.g. ALEX ',
  newTreeGreeting: 'Opening Greeting',
  newTreeSubmit: 'Create & Copy Share Link',
  newTreeCreating: 'Planting your tree…',
  toastNewTreeCreated: 'Your own tree is ready & link copied! Share it with friends.',
};

const ZH: Translations = {
  pageTitle: '2026 圣诞快乐 · 手作毛毡圣诞树水晶球',
  brandTitle: '冬日手作馆 · 2026',
  hangWish: '挂祝福',
  hangPicture: '挂照片',
  shareTree: '分享此树',
  myOwnTree: '建我的树',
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
  candlelight: '烛光夜',
  fireworks: '放烟花',
  globeHint: '轻点金色底座直接刻字 · 拖动自己的挂件自由摆位 · 点礼盒拆签 · 背面藏小雪人 · 长按树顶星许愿',
  salutationPrefix: '致 ',
  recipientPlaceholder: '亲爱的朋友',
  merryChristmas: '圣诞快乐！',
  greetingBody: 'Merry Christmas · 愿你平安喜乐，事事如意。',
  sealText: '岁安',
  onThisTree: '树上的心意',
  emptyTreeHint: '树上还没有挂件，快来挂上第一句祝福或照片吧！',
  ornamentCount: (n) => `共 ${n} 件挂件`,
  addWishInline: '挂祝福',
  addPictureInline: '挂照片',
  engraveTitle: '金色底座实时微刻',
  engravePlaceholder: '输入 2026 前的前缀（如 岁安 / TOM）',
  engraveSave: '同步刻字',
  engraveHint: '边输入边在 3D 底座实时浮现 · 点击底座随时修改',
  placeBannerTitle: '点击圣诞树任意枝头即可摆放到那里（拖动可 360° 旋转选背面）',
  placeBannerDone: '完成摆位',
  modalMoveOnTree: '调整树上位置',
  toastTreeShake: '毛毡树枝轻轻晃动，抖落了一阵细雪。',
  toastStarSparkle: '金色星光顺着圣诞树与小宫灯缓缓流淌。',
  toastStarWish: '✦ 流星划过冬夜——闭上眼睛，为 2026 许个愿吧！',
  toastGlobeShake: '水晶球摇起了一阵漫天飞雪！',
  toastSnowmanFound: '⛄ 你发现了藏在树干背面的毛毡小雪人！',
  toastHungSuccess: '已挂上圣诞树！按住拖动它即可自由调整位置。',
  toastMovedSuccess: '新位置已同步到共享圣诞树！',
  toastBaseUpdated: (text) => `底座已刻字：✦ ${text} ✦`,
  toastLinkCopied: '共享圣诞树链接已复制！朋友打开即可一起实时装扮这棵树。',
  toastFriendHung: (author) => `${author} 刚刚往圣诞树上挂了新心意！`,
  toastAudioBlocked: '浏览器拦截了自动播放，请点击「音乐 Off」开启 Jingle Bells。',
  toastAudioError: '音乐加载失败，请点击音乐按钮重试。',
  giftFortunes: [
    '🎁 盲盒签语：愿 2026 岁岁常欢愉，万事皆胜意。',
    '🎁 盲盒签语：平安果祝你平安顺遂，小柿子祝你「事事如意」。',
    '🎁 盲盒签语：今晚适合喝一杯热可可，和喜欢的人看一场雪。',
    '🎁 盲盒签语：所有认真期待的美好，都在悄悄奔你而来。',
    '🎁 盲盒签语：愿冬夜暖灯长明，所行皆坦途。',
  ],
  modalHolidayWish: '圣诞祈福签',
  modalFrom: (author) => `来自 ${author}`,
  modalLoadError: (caption) => `${caption} — 图片加载失败`,
  composerWishKicker: '宣纸红绳祝福签 · 2026',
  composerWishTitle: '挂上一句圣诞',
  composerWishTitleEm: '祝福。',
  composerPicKicker: '典藏艺术相框 · 2026',
  composerPicTitle: '挂上一张珍贵',
  composerPicTitleEm: '照片。',
  fieldAuthor: '你的署名',
  fieldAuthorPlaceholder: '例如：小晚 / Alex',
  fieldMessage: '想说的话',
  fieldMessageWishPlaceholder: '写一句给 2026 圣诞节的温暖祝福…',
  fieldMessagePicPlaceholder: '为这张合照或照片写一句附言…',
  fieldStyle: '选择相框质感',
  styleStamp: '复古邮票',
  styleFluted: '长虹玻璃',
  styleWreath: '毛毡刺绣',
  styleFilm: '35mm 胶片',
  letterThemeXuan: '洒金宣纸',
  letterThemeBotanical: '植物毛边',
  letterThemeLace: '法式蕾丝',
  fieldPhoto: '选择合照或个人照片',
  uploadPrompt: '点击选择照片或合照（自动轻量化压缩）',
  removePhoto: '移除照片',
  submitWish: '挂祝福',
  submitPicture: '挂照片',
  submitting: '正在挂到树枝上…',
  errNeedName: '请先填写你的署名。',
  errNeedMessage: '请写一句祝福或附言。',
  errNeedPhoto: '请先选择一张要挂上树的照片。',
  errSubmitFail: '暂时无法挂上挂件，请稍后重试。',
  newTreeKicker: '创建专属圣诞树 · 2026',
  newTreeTitle: '种一棵属于你的',
  newTreeTitleEm: '圣诞树。',
  newTreeRecipient: '收件人 / 圣诞树名字',
  newTreeRecipientPlaceholder: '例如：小晚和朋友们',
  newTreePedestal: '金色底座前缀（刻在 2026 之前）',
  newTreePedestalPlaceholder: '例如：岁安 · ',
  newTreeGreeting: '信纸寄语',
  newTreeSubmit: '创建并复制分享链接',
  newTreeCreating: '正在种下你的圣诞树…',
  toastNewTreeCreated: '你的专属圣诞树已创建，链接已复制，快发给朋友一起装扮吧！',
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
      // ignore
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
