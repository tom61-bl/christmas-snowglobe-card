import photo1Url from './assets/photos/photo-1.svg';
import photo2Url from './assets/photos/photo-2.svg';
import photo3Url from './assets/photos/photo-3.svg';
import photo4Url from './assets/photos/photo-4.svg';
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
  isDefault?: boolean;
}

export interface CardConfig {
  recipientName: string;
  year: string;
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
  greeting: 'Merry Christmas',
  defaultOrnaments: [
    {
      id: 'default-1',
      author: 'Winter Keepsake',
      message: 'May your winter evenings glow with quiet warmth and laughter.',
      style: 'medallion',
      photoUrl: photo1Url,
      caption: 'Memory 01 · Winter Cabin',
      alt: 'Keepsake photograph 1: cozy winter cabin in soft snow',
      slotAngle: 0.42,
      slotY: 0.62,
      slotRadius: 0.86,
      isDefault: true,
    },
    {
      id: 'default-2',
      author: 'Winter Keepsake',
      message: 'For every warm cup shared when the snow begins to fall.',
      style: 'polaroid',
      photoUrl: photo2Url,
      caption: 'Memory 02 · Warm Cocoa',
      alt: 'Keepsake photograph 2: warm holiday cocoa by candlelight',
      slotAngle: -0.62,
      slotY: 0.14,
      slotRadius: 1.04,
      isDefault: true,
    },
    {
      id: 'default-3',
      author: 'Winter Keepsake',
      message: 'Wishing you starlit skies and gentle wonder all through 2026.',
      style: 'medallion',
      photoUrl: photo3Url,
      caption: 'Memory 03 · Starry Eve',
      alt: 'Keepsake photograph 3: lantern glow under a starry winter moon',
      slotAngle: 2.38,
      slotY: 0.7,
      slotRadius: 0.82,
      isDefault: true,
    },
    {
      id: 'default-4',
      author: 'Winter Keepsake',
      message: 'Wrapped with gratitude and holiday cheer for the year ahead.',
      style: 'polaroid',
      photoUrl: photo4Url,
      caption: 'Memory 04 · Holiday Wreath',
      alt: 'Keepsake photograph 4: pine wreath with crimson ribbon bow',
      slotAngle: -2.36,
      slotY: 0.2,
      slotRadius: 1.02,
      isDefault: true,
    },
  ],
  bgm: {
    primarySrc: bgmJingleBellsUrl,
    fallbackSrc: bgmFallbackUrl,
    title: 'Jingle Bells (Celesta & Violin)',
  },
};

export function computeNextBranchSlot(existingCount: number): {
  slotAngle: number;
  slotY: number;
  slotRadius: number;
} {
  const idx = Math.max(0, existingCount);
  const goldenAngle = 2.399963229728653;
  const slotAngle = idx * goldenAngle + 0.85;
  const band = (idx % 12) / 11;
  const slotY = -0.18 + band * 1.44;
  const t = (slotY + 0.34) / 1.95;
  const slotRadius = Math.max(0.44, 1.12 - t * 0.72);
  return { slotAngle, slotY, slotRadius };
}
