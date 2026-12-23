import bgmJingleBellsUrl from './assets/audio/jingle-bells-acoustic.oga';
import bgmFallbackUrl from './assets/audio/christmas-bgm.wav';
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
    title: 'Jingle Bells (Celesta & Violin)',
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
  const band = (idx % 10) / 9; // 0..1 across the 6 non-overlapping felt tiers
  // Local Y inside treePivot spans 0.66 .. 2.72 -> world Y = localY - 0.84 = -0.18 .. 1.88
  const slotY = -0.1 + band * 1.65;
  const t = Math.max(0, Math.min(1, (slotY + 0.18) / 2.1));
  const slotRadius = Math.max(0.42, 1.18 - t * 0.78);
  return { slotAngle, slotY, slotRadius };
}
