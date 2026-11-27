// Copies third-party runtime assets from node_modules into public/vendor so the app runs fully offline.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nm = (p) => path.join(root, 'node_modules', p);
const out = path.join(root, 'public', 'vendor');
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
const copy = (from, to) => { fs.copyFileSync(nm(from), path.join(out, to)); console.log('copied', to); };
copy('chart.js/dist/chart.umd.js', 'chart.umd.js');
copy('lucide/dist/umd/lucide.min.js', 'lucide.min.js');
const fonts = [
  ['@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter-latin-wght.woff2'],
  ['@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2', 'inter-latin-ext-wght.woff2'],
  ['@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff2', 'source-serif-400.woff2'],
  ['@fontsource/source-serif-4/files/source-serif-4-latin-400-italic.woff2', 'source-serif-400i.woff2'],
  ['@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff2', 'source-serif-600.woff2'],
  ['@fontsource/source-serif-4/files/source-serif-4-latin-700-normal.woff2', 'source-serif-700.woff2'],
  ['@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2', 'jetbrains-mono-400.woff2'],
];
for (const [f, t] of fonts) copy(f, 'fonts/' + t);
