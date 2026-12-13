// Builds the site into dist/: one bundled app.js plus the files in public/.
import { Resvg } from '@resvg/resvg-js';
import * as esbuild from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['safari16'],
  outfile: 'dist/app.js',
  legalComments: 'none',
  define: { __BUILD__: JSON.stringify(process.env.GITHUB_RUN_NUMBER || 'dev') },
});

cpSync('public', 'dist', { recursive: true });

// The home-screen icon: the Android app's heart and star on purple.
const HEART = 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';
const STAR = 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z';
const iconSvg = (viewBox) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">`
  + '<rect x="-10" y="-10" width="130" height="130" fill="#3D2B4F"/>'
  + `<g transform="translate(31.2 31.6) scale(1.9)"><path fill="#F2A6A0" d="${HEART}"/></g>`
  + `<g transform="translate(66 30) scale(.55)"><path fill="#FFE7B3" d="${STAR}"/></g></svg>`;
mkdirSync('dist/icons', { recursive: true });
for (const [name, viewBox, size] of [
  ['icon-180.png', '18 18 72 72', 180],
  ['icon-192.png', '18 18 72 72', 192],
  ['icon-512.png', '18 18 72 72', 512],
  ['icon-maskable-512.png', '0 0 108 108', 512], // keeps the heart inside Android's safe zone
]) {
  const png = new Resvg(iconSvg(viewBox), { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(`dist/icons/${name}`, png);
}

// A version from the built files, so phones pick up each new build.
const hash = createHash('sha256');
for (const f of ['dist/app.js', 'dist/styles.css', 'dist/index.html']) hash.update(readFileSync(f));
const version = hash.digest('hex').slice(0, 12);
for (const f of ['dist/index.html', 'dist/sw.js']) {
  writeFileSync(f, readFileSync(f, 'utf8').replaceAll('__VERSION__', version));
}
console.log('Built version', version);
