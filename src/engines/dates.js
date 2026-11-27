// Local-calendar date handling. All scheduling uses local date keys ('YYYY-MM-DD') computed in the
// browser's current timezone, so a timezone change never shifts an already-scheduled due date.
export function dateKey(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
export function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12, 0, 0); } // noon avoids DST edges
export function addDays(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return dateKey(d); }
export function diffDays(a, b) { return Math.round((parseKey(b) - parseKey(a)) / 86400000); } // b - a in days
export const today = () => dateKey(new Date());
export function fmtKey(k, opts = { day: 'numeric', month: 'short', year: 'numeric' }) { return k ? parseKey(k).toLocaleDateString(undefined, opts) : '—'; }
export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}
export function clock(sec) {
  sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? `${h}:` : '') + `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
