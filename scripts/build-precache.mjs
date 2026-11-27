// Generates precache.json: every file the app needs offline, plus a content hash used as the cache version.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const list = ['index.html'];
const walk = (d) => { for (const f of fs.readdirSync(path.join(ROOT, d))) { const rel = path.posix.join(d, f); const st = fs.statSync(path.join(ROOT, rel)); if (st.isDirectory()) walk(rel); else if (!/\.map$/.test(f)) list.push(rel); } };
['src', 'public', 'data/academic'].forEach(walk);
const hash = crypto.createHash('sha256');
for (const f of list) hash.update(f).update(fs.readFileSync(path.join(ROOT, f)));
const out = { version: hash.digest('hex').slice(0, 12), files: list.map(f => './' + f) };
fs.writeFileSync(path.join(ROOT, 'precache.json'), JSON.stringify(out, null, 1));
console.log(`precache.json: ${list.length} files, version ${out.version}`);
