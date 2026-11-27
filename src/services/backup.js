// Backup / restore of the student's own data (never the read-only academic content).
import * as db from '../database/db.js';
import { DB_VERSION, USER_STORES } from '../database/schema.js';

export const FORMAT = 'ca-mastery-backup';
export const BACKUP_VERSION = 1;
export const KINDS = {
  full: { label: 'Full backup', stores: USER_STORES },
  progress: { label: 'Progress only', stores: ['progress', 'attempts', 'quizzes', 'exams', 'revisions', 'mastery', 'mistakes', 'sessions'] },
  notes: { label: 'Personal notes & bookmarks', stores: ['notes', 'bookmarks', 'highlights'] },
};
const KEYPATH = { settings: 'key', progress: 'id', quizzes: 'id', exams: 'id', revisions: 'id', bookmarks: 'id', sessions: 'id', attempts: 'id', mastery: 'id', mistakes: 'id', notes: 'id', highlights: 'id' };
const AUTO = new Set(['attempts', 'mastery', 'mistakes', 'notes', 'highlights']);

export function checksum(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); }

export async function createBackup(kind = 'full', dataVersion = null) {
  const def = KINDS[kind]; if (!def) throw new Error('Unknown backup kind');
  const stores = {}; for (const s of def.stores) stores[s] = await db.getAll(s);
  const body = JSON.stringify(stores);
  return { format: FORMAT, backupVersion: BACKUP_VERSION, schemaVersion: DB_VERSION, kind, createdAt: new Date().toISOString(), dataVersion, counts: Object.fromEntries(Object.entries(stores).map(([k, v]) => [k, v.length])), checksum: checksum(body), stores };
}

export function validate(obj) {
  const errors = [];
  if (!obj || typeof obj !== 'object') return { ok: false, errors: ['File is not a JSON object.'] };
  if (obj.format !== FORMAT) errors.push('Not a CA MASTERY backup (format field missing or different).');
  if (typeof obj.backupVersion !== 'number' || obj.backupVersion > BACKUP_VERSION) errors.push(`Unsupported backup version ${obj.backupVersion}.`);
  if (obj.schemaVersion > DB_VERSION) errors.push(`Backup was made by a newer app schema (v${obj.schemaVersion}); this app is v${DB_VERSION}.`);
  if (!obj.stores || typeof obj.stores !== 'object') errors.push('Missing stores section.');
  else {
    for (const [s, rows] of Object.entries(obj.stores)) {
      if (!USER_STORES.includes(s)) { errors.push(`Unknown store "${s}" — academic content cannot be imported.`); continue; }
      if (!Array.isArray(rows)) { errors.push(`Store "${s}" is not a list.`); continue; }
      const kp = KEYPATH[s];
      rows.forEach((r, i) => { if (!r || typeof r !== 'object') errors.push(`${s}[${i}] is not an object.`); else if (!AUTO.has(s) && r[kp] == null) errors.push(`${s}[${i}] is missing key "${kp}".`); });
    }
    if (obj.checksum && obj.checksum !== checksum(JSON.stringify(obj.stores))) errors.push('Checksum mismatch — the file was modified or is incomplete.');
  }
  return { ok: errors.length === 0, errors: errors.slice(0, 20) };
}

const fp = (r) => { const { id, ...rest } = r; return JSON.stringify(rest); };

// Preview what an import would do, per store.
export async function preview(obj) {
  const out = [];
  for (const [s, rows] of Object.entries(obj.stores)) {
    const existing = await db.getAll(s); const kp = KEYPATH[s];
    const byKey = new Map(existing.map(r => [r[kp], r])); const prints = new Set(existing.map(fp));
    let add = 0, same = 0, conflict = 0;
    for (const r of rows) {
      if (prints.has(fp(r))) { same++; continue; }
      if (r[kp] != null && byKey.has(r[kp])) conflict++; else add++;
    }
    out.push({ store: s, incoming: rows.length, existing: existing.length, add, duplicates: same, conflicts: conflict });
  }
  return out;
}

// mode: 'merge' (keep existing on key conflict; auto-id stores get new ids) | 'prefer-backup' (overwrite conflicts) | 'replace' (clear then restore)
export async function restore(obj, mode = 'merge') {
  const v = validate(obj); if (!v.ok) throw new Error(v.errors.join(' '));
  const report = [];
  for (const [s, rows] of Object.entries(obj.stores)) {
    const kp = KEYPATH[s]; let written = 0, skipped = 0;
    if (mode === 'replace') { await db.bulkPut(s, rows, { clearFirst: true }); report.push({ store: s, written: rows.length, skipped: 0 }); continue; }
    const existing = await db.getAll(s); const byKey = new Map(existing.map(r => [r[kp], r])); const prints = new Set(existing.map(fp));
    const toPut = [];
    for (const r of rows) {
      if (prints.has(fp(r))) { skipped++; continue; }
      if (r[kp] != null && byKey.has(r[kp])) {
        if (AUTO.has(s)) { const c = { ...r }; delete c[kp]; toPut.push(c); written++; }
        else if (mode === 'prefer-backup') { toPut.push(r); written++; } else skipped++;
      } else { toPut.push(r); written++; }
    }
    if (toPut.length) await db.bulkPut(s, toPut);
    report.push({ store: s, written, skipped });
  }
  return report;
}

// Integrity: relationships between user records and the academic database.
export async function integrityCheck({ questionIds, chapterIds, mockIds }) {
  const problems = []; const counts = {};
  for (const s of USER_STORES) counts[s] = await db.count(s);
  const at = await db.getAll('attempts'); at.forEach(a => { if (a.questionId && !questionIds.has(a.questionId)) problems.push(`Attempt #${a.id} references unknown question ${a.questionId}`); });
  const ms = await db.getAll('mistakes'); ms.forEach(m => { if (m.source !== 'mock' && m.questionId && !questionIds.has(m.questionId)) problems.push(`Mistake #${m.id} references unknown question ${m.questionId}`); });
  const rv = await db.getAll('revisions'); rv.forEach(r => { if (!chapterIds.has(r.chapterId)) problems.push(`Revision ${r.id} references unknown chapter`); });
  const ex = await db.getAll('exams'); ex.forEach(e => { if (!mockIds.has(e.mockId)) problems.push(`Exam ${e.id} references unknown mock ${e.mockId}`); });
  const nt = await db.getAll('notes'); nt.forEach(n => { if (n.target?.chapterId && !chapterIds.has(n.target.chapterId)) problems.push(`Note #${n.id} references unknown chapter`); });
  const pr = await db.getAll('progress'); pr.forEach(p => { if (!chapterIds.has(p.chapterId)) problems.push(`Progress ${p.id} references unknown chapter`); });
  return { ok: problems.length === 0, problems: problems.slice(0, 100), counts };
}

export function download(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export async function clearUserData(stores = USER_STORES) { for (const s of stores) await db.clear(s); }
