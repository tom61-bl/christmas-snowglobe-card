export type Lang = 'zh';

export interface Translations {
  pageTitle: string;
  brandTitle: string;
  hangWish: string;
  hangPicture: string;
  shareTree: string;
  myOwnTree: string;
  musicOn: string;
  musicOff: string;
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
  retrySubmit: string;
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

const ZH: Translations = {
  pageTitle: '来帮我装扮这棵 2027 圣诞树 🎄',
  brandTitle: '冬日手作馆 · 2027',
  hangWish: '挂句祝福',
  hangPicture: '贴张合照',
  shareTree: '喊朋友来挂',
  myOwnTree: '我也种一棵',
  musicOn: '音乐 · 开',
  musicOff: '音乐 · 关',
  loadingGlobe: '正在唤醒你的圣诞水晶球…',
  fallbackTitle: '3D 水晶球暂不可用',
  fallbackBody: '当前浏览器未启用 WebGL，你仍可阅读圣诞信笺、挂上祝福并点击下方挂件翻看照片。',
  autoOrbit: '自动环绕',
  frontView: '回正',
  letItSnow: '落一场雪',
  glassDome: '水晶罩',
  candlelight: '烛光夜',
  fireworks: '放烟花',
  globeHint: '轻晃树枝会落雪 · 树干背后与礼盒里藏着小彩蛋',
  salutationPrefix: '致 ',
  recipientPlaceholder: '见字如晤，',
  merryChristmas: '岁末安康，圣诞快乐',
  greetingBody: '凛冬散尽，星河长明。愿 2027 的每一天，都有微光与好事如约而至。',
  sealText: '岁安',
  onThisTree: '枝头来信',
  emptyTreeHint: '枝头尚空，等你落笔第一份岁末心意。',
  ornamentCount: (n) => `已收 ${n} 份心意`,
  addWishInline: '挂句祝福',
  addPictureInline: '贴张合照',
  engraveTitle: '底座落款',
  engravePlaceholder: '输入 2027 前的前缀（如 岁安 / TOM）',
  engraveSave: '刻上底座',
  engraveHint: '边输入边在 3D 底座实时浮现 · 点击底座随时修改',
  placeBannerTitle: '轻点任意枝头，安放这份心意',
  placeBannerDone: '就挂这儿',
  modalMoveOnTree: '挪个位置',
  toastTreeShake: '毛毡树枝轻轻晃动，抖落了一阵细雪。',
  toastStarSparkle: '金色星光顺着圣诞树与小宫灯缓缓流淌。',
  toastStarWish: '✦ 流星划过冬夜——闭上眼睛，为 2027 许个愿吧！',
  toastGlobeShake: '水晶球摇起了一阵漫天飞雪！',
  toastSnowmanFound: '⛄ 你发现了藏在树干背面的毛毡小雪人！',
  toastHungSuccess: '已挂上枝头！按住拖动它即可自由调整位置。',
  toastMovedSuccess: '新位置已同步到圣诞树上！',
  toastBaseUpdated: (text) => `底座落款已刻好：✦ ${text} ✦`,
  toastLinkCopied: '邀请链接已备好，快寄给想见的人吧。',
  toastFriendHung: (author) => `${author} 刚刚往枝头挂了一份新心意！`,
  toastAudioBlocked: '浏览器拦截了自动播放，请点击「音乐 · 关」开启 Jingle Bells。',
  toastAudioError: '音乐加载失败，请点击音乐按钮重试。',
  giftFortunes: [
    '🎁【上上签 · 长明】凛冬散尽，星河长明，2027 愿你眼里常有光。',
    '🎁【上上签 · 顺遂】平安果佑你岁岁平安，小柿子祝你事事如意。',
    '🎁【上上签 · 如约】所有悄悄埋下的期待，都会在 2027 的某个清晨发芽。',
    '🎁【上上签 · 偏爱】愿新的一年，风也温柔，云也松软，好运偏爱认真生活的你。',
    '🎁【上上签 · 丰盈】口袋有余钱，心头有闲暇，三餐四季皆有热汤相伴。',
    '🎁【上上签 · 相逢】愿山河远阔，人间烟火，2027 与欢喜之人常相见。',
    '🎁【上上签 · 轻盈】把旧年的疲惫留在雪里，新的一年只管轻装赴山海。',
    '🎁【上上签 · 锦鲤】转角有微风，抬头有晴空，意料之外的好消息正在路上。',
    '🎁【上上签 · 笃定】不慌不忙，自有主张，你走过的每一步都算数。',
    '🎁【上上签 · 暖灯】愿冬夜长街暖灯不灭，所行皆坦途，所念皆回响。',
  ],
  modalHolidayWish: '圣诞祈福笺',
  modalFrom: (author) => `来自 ${author}`,
  modalLoadError: (caption) => `${caption} — 图片加载失败`,
  composerWishKicker: '宣纸红绳祝福签 · 2027',
  composerWishTitle: '挂上一句圣诞',
  composerWishTitleEm: '祝福。',
  composerPicKicker: '典藏艺术相框 · 2027',
  composerPicTitle: '挂上一张珍贵',
  composerPicTitleEm: '照片。',
  fieldAuthor: '落款',
  fieldAuthorPlaceholder: '例如：小晚 / Alex',
  fieldMessage: '想说的话',
  fieldMessageWishPlaceholder: '写一句给 2027 圣诞节的温暖祝福…',
  fieldMessagePicPlaceholder: '为这张合照或照片写一句附言…',
  fieldStyle: '选择相框质感',
  styleStamp: '复古邮票',
  styleFluted: '长虹玻璃',
  styleWreath: '毛毡刺绣',
  styleFilm: '35mm 胶片',
  letterThemeXuan: '洒金宣纸',
  letterThemeBotanical: '植物毛边',
  letterThemeLace: '法式蕾丝',
  fieldPhoto: '选择照片',
  uploadPrompt: '选一张想留住的瞬间',
  removePhoto: '移除照片',
  submitWish: '挂句祝福',
  submitPicture: '贴张合照',
  retrySubmit: '重新挂上枝头',
  submitting: '正在挂到枝头…',
  errNeedName: '请先写下你的落款。',
  errNeedMessage: '请写一句祝福或附言。',
  errNeedPhoto: '请先选一张想留住的照片。',
  errSubmitFail: '网络不太稳，你写的话和照片都还留着，点下面按钮即可重试。',
  newTreeKicker: '创建专属圣诞树 · 2027',
  newTreeTitle: '种一棵属于你的',
  newTreeTitleEm: '圣诞树。',
  newTreeRecipient: '收件人 / 圣诞树名字',
  newTreeRecipientPlaceholder: '例如：小晚和朋友们',
  newTreePedestal: '金色底座前缀（刻在 2027 之前）',
  newTreePedestalPlaceholder: '例如：岁安 · ',
  newTreeGreeting: '信纸寄语',
  newTreeSubmit: '种好啦，去喊朋友装扮',
  newTreeCreating: '正在种下你的圣诞树…',
  toastNewTreeCreated: '你的专属圣诞树已种好，邀请链接已备好，快寄给朋友一起装扮吧！',
};

type LangListener = (lang: Lang, t: Translations) => void;

class I18nStore {
  private lang: Lang = 'zh';
  private listeners = new Set<LangListener>();

  constructor() {
    document.documentElement.lang = 'zh-CN';
  }

  public getLang(): Lang {
    return this.lang;
  }

  public get t(): Translations {
    return ZH;
  }

  public subscribe(listener: LangListener): () => void {
    this.listeners.add(listener);
    listener(this.lang, this.t);
    return () => this.listeners.delete(listener);
  }
}

export const i18n = new I18nStore();
