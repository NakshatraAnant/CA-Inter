// Minimal, dependency-free XML tree parser sufficient for WordprocessingML.
export function parseXml(src) {
  const root = { n: '#root', a: {}, c: [] };
  const stack = [root];
  const re = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[6] !== undefined) {
      const top = stack[stack.length - 1];
      if (top.n === 'w:t' || top.n === 'm:t' || top.n === 'w:instrText' || top.n === 'w:delText') top.c.push(decode(m[6]));
      continue;
    }
    if (m[5] !== undefined) { stack[stack.length - 1].c.push(m[5]); continue; }
    if (!m[2]) continue;
    if (m[1]) {
      while (stack.length > 1) { const e = stack.pop(); if (e.n === m[2]) break; }
      continue;
    }
    const a = {};
    if (m[3]) {
      const ar = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let x;
      while ((x = ar.exec(m[3]))) a[x[1]] = decode(x[2] ?? x[3]);
    }
    const el = { n: m[2], a, c: [] };
    stack[stack.length - 1].c.push(el);
    if (!m[4]) stack.push(el);
  }
  return root;
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decode(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e];
  });
}
export const kids = (el, name) => el.c.filter(x => typeof x === 'object' && (!name || x.n === name));
export const kid = (el, name) => el.c.find(x => typeof x === 'object' && x.n === name);
