// Unzips source/group1.docx and source/group2.docx into source/raw/<group>/ (needed only to rebuild the data).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const g of ['group1', 'group2']) {
  const src = path.join(ROOT, 'source', `${g}.docx`); const out = path.join(ROOT, 'source', 'raw', g);
  if (fs.existsSync(path.join(out, 'word', 'document.xml'))) { console.log(`${g}: already extracted`); continue; }
  fs.mkdirSync(out, { recursive: true });
  try { execFileSync('tar', ['-xf', src, '-C', out], { stdio: 'pipe' }); }
  catch {
    try { execFileSync('unzip', ['-o', '-q', src, '-d', out], { stdio: 'pipe' }); }
    catch { const zip = path.join(ROOT, 'source', `${g}.zip`); fs.copyFileSync(src, zip); execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${out}' -Force`]); fs.rmSync(zip); }
  }
  console.log(`${g}: extracted`, fs.existsSync(path.join(out, 'word', 'document.xml')) ? 'OK' : 'FAILED');
}
