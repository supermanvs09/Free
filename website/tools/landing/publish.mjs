// Copies the landing prototype into public/next/ so the site serves it at /next/ (dev and build),
// rewriting the dev-only paths (/public/..., /src/..., /node_modules/...) to served ones.
// Run from website/: node tools/landing/publish.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';

const SRC = 'tools/landing/', OUT = 'public/next/';
mkdirSync(OUT + 'fonts', { recursive: true });
const fix = (s) => s
  .replaceAll('/public/', '/')
  .replaceAll('/src/components/scenes/land.json', '/next/land.json')
  .replaceAll('/node_modules/lenis/dist/lenis.mjs', '/next/lenis.mjs')
  .replaceAll('/node_modules/@fontsource-variable/geist-mono/files/', '/next/fonts/')
  .replaceAll('url(fonts/', 'url(/next/fonts/')
  .replace(/@font-face\{font-family:'Inter Tight'[^}]*\}\n?/, '') // declared but unused
  .replaceAll('href="landing.css"', 'href="/next/landing.css"')
  .replaceAll('src="landing.js"', 'src="/next/landing.js"');
for (const f of ['index.html', 'landing.css', 'landing.js']) writeFileSync(OUT + f, fix(readFileSync(SRC + f, 'utf8')));
copyFileSync('src/components/scenes/land.json', OUT + 'land.json');
copyFileSync('node_modules/lenis/dist/lenis.mjs', OUT + 'lenis.mjs');
copyFileSync('node_modules/lenis/LICENSE', OUT + 'lenis-LICENSE.txt');
copyFileSync(SRC + 'fonts/dm-sans-latin-wght-normal.woff2', OUT + 'fonts/dm-sans-latin-wght-normal.woff2');
copyFileSync(SRC + 'fonts/DM-Sans-OFL.txt', OUT + 'fonts/DM-Sans-OFL.txt');
copyFileSync('node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2', OUT + 'fonts/geist-mono-latin-wght-normal.woff2');
copyFileSync('node_modules/@fontsource-variable/geist-mono/LICENSE', OUT + 'fonts/Geist-Mono-LICENSE.txt');
// self-check: nothing dev-only left in the served copy
for (const f of ['index.html', 'landing.css', 'landing.js']) { const s = readFileSync(OUT + f, 'utf8'); if (/\/public\/|\/src\/|\/node_modules\//.test(s)) throw new Error(`dev path left in ${f}`); }
console.log('published to', OUT);
