import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const src = resolve('dist', 'index.html');
const dst = resolve('preview.html');
if (!existsSync(src)) {
  console.error('Build output dist/index.html not found.');
  process.exit(1);
}
copyFileSync(src, dst);
console.log(`Updated single-file offline preview: ${dst}`);
