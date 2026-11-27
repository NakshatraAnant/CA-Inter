// Hash router: #/path/:param?query — no full reloads between modules.
const routes = [];
let notFound = null; let current = null; let beforeEach = null;
export function route(pattern, handler, meta = {}) {
  const keys = []; const re = new RegExp('^' + pattern.replace(/\/:(\w+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; }) + '/?$');
  routes.push({ pattern, re, keys, handler, meta });
}
export function fallback(h) { notFound = h; }
export function onBeforeEach(fn) { beforeEach = fn; }
export function parse(hash = location.hash) {
  const full = hash.replace(/^#/, '') || '/dashboard';
  const [raw, anchor] = full.split('#'); // optional in-page anchor: #/read/X?s=Y#q-ID
  const [path, qs] = raw.split('?');
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  for (const r of routes) { const m = r.re.exec(path); if (m) { const params = {}; r.keys.forEach((k, i) => params[k] = decodeURIComponent(m[i + 1])); return { route: r, params, query, path, anchor }; } }
  return { route: null, params: {}, query, path, anchor };
}
export function navigate(path, { replace = false } = {}) { const h = '#' + path; if (replace) history.replaceState(null, '', h); else if (location.hash !== h) location.hash = h; else resolve(); if (replace) resolve(); }
export function setQuery(q, { replace = true } = {}) {
  const { path } = parse(); const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null && v !== false)).toString();
  const h = '#' + path + (s ? '?' + s : ''); if (replace) history.replaceState(null, '', h); else location.hash = h;
}
export async function resolve() {
  const ctx = parse();
  if (beforeEach) { const r = await beforeEach(ctx, current); if (r === false) return; }
  current = ctx;
  if (!ctx.route) return notFound?.(ctx);
  return ctx.route.handler(ctx);
}
export function start() { window.addEventListener('hashchange', resolve); if (!location.hash) history.replaceState(null, '', '#/dashboard'); return resolve(); }
export const currentRoute = () => current;
