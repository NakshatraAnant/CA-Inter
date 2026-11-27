// Developer inspection utility: outline + style/table statistics + text dump.
import fs from 'node:fs';
import { plain } from './parse-docx.mjs';
const [file, mode = 'outline', a, b] = process.argv.slice(2);
const blocks = JSON.parse(fs.readFileSync(file, 'utf8'));
if (mode === 'outline') {
  blocks.forEach((bl, i) => { if (bl.t === 'p' && /^(Heading[1-4]|Title)$/.test(bl.style)) console.log(i, bl.style.replace('Heading', 'H'), plain(bl).slice(0, 140)); });
} else if (mode === 'stats') {
  const st = {}, fills = {}, colors = {}, shapes = {};
  for (const bl of blocks) {
    if (bl.t === 'p') { st[bl.style] = (st[bl.style] || 0) + 1; for (const r of bl.runs) if (r.color) colors[r.color] = (colors[r.color] || 0) + 1; }
    else { const k = bl.rows.length + 'x' + (bl.rows[0]?.length || 0); shapes[k] = (shapes[k] || 0) + 1; const f = bl.rows[0]?.[0]?.shd || 'none'; fills[f] = (fills[f] || 0) + 1; }
  }
  console.log({ st, colors, fills, shapes: Object.entries(shapes).sort((x, y) => y[1] - x[1]).slice(0, 25) });
} else if (mode === 'dump') {
  for (let i = +a; i < +b; i++) { const bl = blocks[i]; console.log(`[${i}] ${bl.t === 'p' ? bl.style + (bl.shd ? ' shd=' + bl.shd : '') + (bl.num ? ' num' + bl.num.lvl : '') : 'TABLE ' + bl.rows.length + 'x' + bl.rows[0]?.length + ' fill=' + (bl.rows[0]?.[0]?.shd || '')}: ${plain(bl).slice(0, 600)}`); }
}
