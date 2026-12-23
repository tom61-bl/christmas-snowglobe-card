# Interactive 3D Christmas Snow Globe Card (2026)

An interactive, warm, tactile 3D glass snow globe Christmas card built with **TypeScript**, **Three.js**, and **Vite** — featuring an opening Christmas letter ceremony, 360° rotatable glass snow globe, falling snow, warm fairy lights, four stereoscopic golden photo ornaments with an anti-flash flip viewer, and classic *We Wish You a Merry Christmas* music-box BGM.

- **Live Demo (GitHub Pages)**: https://tom61-bl.github.io/christmas-snowglobe-card/
- **Offline Single-File Preview**: Double-click `preview.html` directly in any modern browser.

## Customize Your Card

1. Replace the four placeholder photos in `src/assets/photos/` (or point to your own `.jpg`/`.png` files).
2. Optionally replace the holiday music in `src/assets/audio/christmas-bgm.wav`.
3. Update `recipientName`, `year`, `greeting`, and photo captions in `src/config.ts`.
4. Rebuild the single-file offline preview:

```bash
npm install
npm run build
```

`npm run build` type-checks the project and updates `preview.html` in place.
