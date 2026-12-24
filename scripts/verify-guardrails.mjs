import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const distHtml = fs.readFileSync(path.join(root, 'dist', 'index.html'), 'utf8');
const srcCss = fs.readFileSync(path.join(root, 'src', 'styles.css'), 'utf8');
const srcHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const srcI18n = fs.readFileSync(path.join(root, 'src', 'i18n.ts'), 'utf8');
const srcConfig = fs.readFileSync(path.join(root, 'src', 'config.ts'), 'utf8');

const failures = [];
const assert = (cond, msg) => {
  if (!cond) failures.push(msg);
};

// 1. No Google Fonts external blocking requests
assert(!distHtml.includes('googleapis.com') && !distHtml.includes('gstatic.com'), 'Blocked Google Fonts URL found in dist/index.html');

// 2. No stale 2026 labels in visible UI files
assert(!srcHtml.includes('2026'), 'Stale 2026 year found in index.html');
assert(!srcI18n.includes('2026'), 'Stale 2026 year found in src/i18n.ts');
assert(!srcConfig.includes("'2026'"), 'Stale 2026 year found in src/config.ts');

// 3. Removed controls must not creep back
for (const banned of ['btn-auto-orbit', 'btn-fireworks', 'btn-lang']) {
  assert(!distHtml.includes(banned), `Removed control "${banned}" found in dist/index.html`);
}

// 4. Mobile modal close button must remain position: fixed (prevents WeChat right-edge clipping)
assert(/\.modal-close\s*\{[^}]*position:\s*fixed/s.test(srcCss), '.modal-close must stay position: fixed');

// 5. 44px minimum touch target guardrail
for (const sel of ['.btn-glass-pill', '.btn-dock-item', '.letter-theme-pill', '.letter-postmark', '.btn-inline-link']) {
  const re = new RegExp(`\\${sel}\\s*\\{[^}]*min-height:\\s*44px`, 's');
  assert(re.test(srcCss), `${sel} missing min-height: 44px touch target`);
}

// 6. Code-splitting & async Three.js budget
const assetDir = path.join(root, 'dist', 'assets');
const assetFiles = fs.readdirSync(assetDir);
const appJs = assetFiles.find((f) => /^index-.*\.js$/.test(f));
const threeJs = assetFiles.find((f) => /^vendor-three-.*\.js$/.test(f));
const mp3 = assetFiles.find((f) => /\.mp3$/.test(f));
assert(Boolean(threeJs), 'Missing vendor-three chunk (code splitting broken)');
assert(!/modulepreload[^>]+vendor-three/.test(distHtml), 'vendor-three must load asynchronously without blocking modulepreload');
if (appJs) {
  const kb = fs.statSync(path.join(assetDir, appJs)).size / 1024;
  assert(kb <= 120, `App entry chunk ${appJs} is ${kb.toFixed(1)} KB (> 120 KB budget)`);
}
if (mp3) {
  const mp3Kb = fs.statSync(path.join(assetDir, mp3)).size / 1024;
  assert(mp3Kb <= 550, `Audio ${mp3} is ${mp3Kb.toFixed(1)} KB (> 550 KB budget)`);
}

// 7. OG metadata, static cover, Cloudflare _headers & InstancedMesh batching
assert(distHtml.includes('og:title') && distHtml.includes('og:description') && distHtml.includes('og:image'), 'Missing OG meta tags in dist/index.html');
assert(fs.existsSync(path.join(root, 'dist', 'og-cover.png')), 'Missing dist/og-cover.png');
const headersPath = path.join(root, 'dist', '_headers');
assert(fs.existsSync(headersPath) && fs.readFileSync(headersPath, 'utf8').includes('immutable'), 'Missing immutable Cache-Control in dist/_headers');
const srcGlobe = fs.readFileSync(path.join(root, 'src', 'snowGlobe.ts'), 'utf8');
assert(srcGlobe.includes('THREE.InstancedMesh'), 'src/snowGlobe.ts must use THREE.InstancedMesh batching');

if (failures.length > 0) {
  console.error('❌ Guardrail checks FAILED:\n - ' + failures.join('\n - '));
  process.exit(1);
}

console.log('✅ All 10 automated guardrails passed!');
for (const f of assetFiles) {
  const kb = (fs.statSync(path.join(assetDir, f)).size / 1024).toFixed(2);
  console.log(`   dist/assets/${f}: ${kb} KB`);
}
