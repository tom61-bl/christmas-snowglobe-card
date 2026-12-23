import photo1Url from './assets/photos/photo-1.svg';
import photo2Url from './assets/photos/photo-2.svg';
import photo3Url from './assets/photos/photo-3.svg';
import photo4Url from './assets/photos/photo-4.svg';
import bgmUrl from './assets/audio/christmas-bgm.wav';

export interface PhotoAssetConfig {
  id: number;
  src: string;
  caption: string;
  alt: string;
  isPlaceholder: boolean;
}

export interface CardConfig {
  recipientName: string;
  year: string;
  greeting: string;
  photos: [PhotoAssetConfig, PhotoAssetConfig, PhotoAssetConfig, PhotoAssetConfig];
  bgm: {
    src: string;
    title: string;
  };
  optional: {
    introVideoSrc: string | null;
    blenderModelSrc: string | null;
  };
}

/**
 * Centralized configuration for easy personalization.
 * Replace recipientName, year, greeting, photo files in src/assets/photos/,
 * or audio in src/assets/audio/, then run `npm run build` to regenerate preview.html.
 */
export const CARD_CONFIG: CardConfig = {
  recipientName: '[Recipient Name]',
  year: '2026',
  greeting: 'Merry Christmas',
  photos: [
    {
      id: 1,
      src: photo1Url,
      caption: 'Memory 01 · Winter Cabin',
      alt: 'Keepsake photograph 1: cozy winter cabin in soft snow',
      isPlaceholder: true,
    },
    {
      id: 2,
      src: photo2Url,
      caption: 'Memory 02 · Warm Cocoa',
      alt: 'Keepsake photograph 2: warm holiday cocoa by candlelight',
      isPlaceholder: true,
    },
    {
      id: 3,
      src: photo3Url,
      caption: 'Memory 03 · Starry Eve',
      alt: 'Keepsake photograph 3: lantern glow under a starry winter moon',
      isPlaceholder: true,
    },
    {
      id: 4,
      src: photo4Url,
      caption: 'Memory 04 · Holiday Wreath',
      alt: 'Keepsake photograph 4: pine wreath with crimson ribbon bow',
      isPlaceholder: true,
    },
  ],
  bgm: {
    src: bgmUrl,
    title: 'We Wish You a Merry Christmas',
  },
  optional: {
    introVideoSrc: null,
    blenderModelSrc: null,
  },
};
