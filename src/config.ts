import bgmJingleBellsUrl from './assets/audio/jingle-bells-choir.mp3';
import bgmFallbackUrl from './assets/audio/jingle-bells-acoustic.oga';
import type { OrnamentStyle } from './supabase';

export interface OrnamentDisplayItem {
  id: string;
  author: string;
  message: string;
  style: OrnamentStyle;
  photoUrl: string | null;
  caption: string;
  alt: string;
  slotAngle: number;
  slotY: number;
  slotRadius: number;
  isOwn?: boolean;
}

export interface CardConfig {
  recipientName: string;
  year: string;
  /** Optional prefix engraved before the year on the 3D gold pedestal, e.g. "TOM " -> "TOM 2026" or "XXX" -> "XXX2026" */
  pedestalPrefix: string;
  greeting: string;
  defaultOrnaments: OrnamentDisplayItem[];
  bgm: {
    primarySrc: string;
    fallbackSrc: string;
    title: string;
  };
}

export const CARD_CONFIG: CardConfig = {
  recipientName: '[Recipient Name]',
  year: '2026',
  pedestalPrefix: '',
  greeting: 'Merry Christmas',
  // All 4 default placeholder photos removed — tree displays real ornaments hung by you & friends
  defaultOrnaments: [],
  bgm: {
    primarySrc: bgmJingleBellsUrl,
    fallbackSrc: bgmFallbackUrl,
    title: "Jingle Bells (Obernkirchen Children's Choir)",
  },
};

/**
 * Computes a well-spaced 3D branch coordinate around the taller, zero-overlap felt tree.
 */
export function computeNextBranchSlot(existingCount: number): {
  slotAngle: number;
  slotY: number;
  slotRadius: number;
} {
  const idx = Math.max(0, existingCount);
  const goldenAngle = 2.399963229728653;
  const slotAngle = idx * goldenAngle + 0.55;
  const band = (idx % 10) / 9;
  const slotY = 0.02 + band * 2.15;
  const t = Math.max(0, Math.min(1, (slotY + 0.06) / 2.6));
  const slotRadius = Math.max(0.46, 1.30 - t * 0.88);
  return { slotAngle, slotY, slotRadius };
}
