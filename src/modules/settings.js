// Settings & Data Backup + Academic Coverage Audit.
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, badge, card, empty, toast, modal, confirmDialog, notice, fmtNum, fmtDateTime } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as backup from '../services/backup.js';
import * as db from '../database/db.js';
import { USER_STORES, DB_VERSION } from '../database/schema.js';
import { getSettings, setSetting } from '../app/state.js';
import { navigate } from '../app/router.js';

export async function render() {
  const v = mount({ crumbs: [{ label: 'Settings & Data Backup' }] });
  const s = getSettings();
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Local-first'), h('h1', {}, 'Settings & Data Backup'), h('div', { class: 'sub' }, 'There is no cloud account: your progress lives in this browser’s IndexedDB. Export backups regularly and keep them safe.'))));
  const num = (label, val, onchange, attrs = {}) => h('div', { class: 'field' }, h('label', {}, label), h('input', { class: 'input', type: 'number', value: val, onchange: (e) => onchange(+e.target.value), ...attrs }));
  v.append(h('div', { class: 'grid cols-2' },
    card('Appearance & reading', h('div', { class: 'stack' },
      h('div', { class: 'field' }, h('label', {}, 'Theme'), h('div', { class: 'seg' }, [['dark', 'Night — navy & charcoal'], ['light', 'Light reading']].map(([k, l]) => h('button', { class: s.theme === k ? 'on' : '', onclick: async () => { await setSetting('theme', k); location.reload(); } }, l)))),
      h('div', { class: 'filters' }, num('Reading font size (px)', s.readSize, (x) => setSetting('readSize', Math.max(14, Math.min(26, x))), { min: 14, max: 26 }), num('Line height', s.readLh, (x) => setSetting('readLh', Math.max(1.3, Math.min(2.2, x))), { step: 0.05, min: 1.3, max: 2.2 }), num('Reading width (px)', s.readWidth, (x) => setSetting('readWidth', Math.max(520, Math.min(1200, x))), { step: 20 })))),
    card('Daily goals', h('div', { class: 'filters' },
      num('Study minutes', s.dailyGoals.minutes, (x) => setSetting('dailyGoals', { ...getSettings().dailyGoals, minutes: x }), { min: 0 }), num('Chapters', s.dailyGoals.chapters, (x) => setSetting('dailyGoals', { ...getSettings().dailyGoals, chapters: x }), { min: 0 }),
      num('Questions', s.dailyGoals.questions, (x) => setSetting('dailyGoals', { ...getSettings().dailyGoals, questions: x }), { min: 0 }), num('Revisions', s.dailyGoals.revisions, (x) => setSetting('dailyGoals', { ...getSettings().dailyGoals, revisions: x }), { min: 0 }),
      h('div', { class: 'field' }, h('label', {}, 'Dashboard study plan (from the sources)'), h('select', { class: 'select', onchange: (e) => setSetting('studyPlan', e.target.value) }, [['both', 'Both groups'], ['G1', 'Group I day-by-day plan'], ['G2', 'Group II Plan A']].map(([k, l]) => h('option', { value: k, selected: s.studyPlan === k }, l))))), { hint: 'The source plans assume ~10 productive hours a day' }),
    card('Analytics thresholds', h('div', {}, h('div', { class: 'filters' }, num('“Strong” at or above', s.heatThresholds.strong, (x) => setSetting('heatThresholds', { ...getSettings().heatThresholds, strong: x }), { min: 1, max: 100 }), num('“Developing” at or above', s.heatThresholds.developing, (x) => setSetting('heatThresholds', { ...getSettings().heatThresholds, developing: x }), { min: 0, max: 99 })), h('p', { class: 'small muted mt-1' }, 'Used by the chapter heatmap. These are personal learning thresholds, not examination predictions.'))),
    card('Keyboard shortcuts', h('p', { class: 'small' }, 'Ctrl K or / search · g d dashboard · g l library · g q questions · g m mocks · g r revision · g a analytics · in the reader: [ ] sections, b bookmark, n note, f focus · in quizzes/exams: j / k · ? help'))));

  // backup
  const bk = h('div', { class: 'stack' });
  const counts = {}; for (const st of USER_STORES) counts[st] = await db.count(st);
  const est = navigator.storage?.estimate ? await navigator.storage.estimate().catch(() => null) : null;
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted().catch(() => false) : false;
  bk.append(h('div', { class: 'row' }, ...Object.entries(backup.KINDS).map(([k, d]) => btn(d.label, { icon: 'download', cls: k === 'full' ? 'primary' : '', onClick: async () => { const b = await backup.createBackup(k, academic.getCatalog().dataVersion); backup.download(b, `ca-mastery-${k}-backup-${new Date().toISOString().slice(0, 10)}.json`); toast(`${d.label} exported (${Object.values(b.counts).reduce((a, x) => a + x, 0)} records)`, 'ok'); } }))),
    h('div', { class: 'row' }, h('label', { class: 'btn' }, icon('upload'), 'Restore from backup…', h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: (e) => restoreFlow(e.target.files[0], e.target) })),
      btn('Export academic audit', { icon: 'file-json', onClick: () => backup.download(academic.getAudit(), 'ca-mastery-coverage-audit.json') }),
      btn('Database integrity check', { icon: 'shield-check', onClick: integrity }),
      !persisted && navigator.storage?.persist ? btn('Protect storage from eviction', { icon: 'lock', cls: 'ghost', onClick: async () => { const ok = await navigator.storage.persist(); toast(ok ? 'Browser granted persistent storage' : 'Browser declined persistent storage — keep exporting backups', ok ? 'ok' : 'warn'); } }) : null),
    h('div', { class: 'small muted' }, `Your records: ${Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(' · ') || 'none yet'}. ${est ? `Storage used ≈ ${(est.usage / 1048576).toFixed(1)} MB of ${(est.quota / 1073741824).toFixed(1)} GB available.` : ''} ${persisted ? 'Persistent storage: granted.' : ''}`),
    h('div', { class: 'divider' }),
    h('div', { class: 'row' }, btn('Clear my study data…', { icon: 'trash-2', cls: 'danger', onClick: clearData }), btn('Re-import academic library', { icon: 'refresh-cw', cls: 'ghost', onClick: async () => { if (!await confirmDialog({ title: 'Re-import academic content?', body: 'Re-reads the academic library from the local server (requires the server to be running). Your progress is not touched.', confirm: 'Re-import' })) return; await db.del('meta', 'dataVersion'); location.reload(); } })));
  v.append(card('Local data & backup', bk, { cls: 'mt-3', hint: `Database schema v${DB_VERSION} · backup format v${backup.BACKUP_VERSION}` }));
  v.append(card('About', h('dl', { class: 'kv' }, h('dt', {}, 'Application'), h('dd', {}, 'CA MASTERY 1.0 — local-first, no AI tutor, no external APIs, no login'), h('dt', {}, 'Academic data version'), h('dd', {}, academic.getCatalog().dataVersion), h('dt', {}, 'Generated'), h('dd', {}, fmtDateTime(academic.getCatalog().generatedAt)), h('dt', {}, 'Sources'), h('dd', {}, academic.getCatalog().groups.map(g => `${g.source.file} (${g.source.pages} pp.)`).join(' · ')), h('dt', {}, 'Coverage'), h('dd', {}, h('a', { href: '#/audit', style: { color: 'var(--gold-2)' } }, 'Open the academic coverage audit →'))), { cls: 'mt-3' }));
  finish();
}

async function restoreFlow(file, input) {
  input.value = '';
  if (!file) return;
  let obj; try { obj = JSON.parse(await file.text()); } catch { return toast('That file is not valid JSON.', 'bad'); }
  const val = backup.validate(obj);
  if (!val.ok) return modal((close) => h('div', {}, h('h2', {}, 'Backup rejected'), notice('bad', h('ul', { style: { margin: 0, paddingLeft: '18px' } }, val.errors.map(e => h('li', {}, e)))), h('div', { class: 'foot' }, btn('Close', { cls: 'primary', onClick: () => close() }))), { label: 'Backup rejected' });
  const pv = await backup.preview(obj);
  let mode = 'merge';
  modal((close) => h('div', {}, h('h2', {}, 'Restore preview'), h('p', { class: 'small muted' }, `${backup.KINDS[obj.kind]?.label || obj.kind} created ${new Date(obj.createdAt).toLocaleString()} · schema v${obj.schemaVersion} · checksum verified`),
    h('table', { class: 'dtable mt-1' }, h('thead', {}, h('tr', {}, ['Store', 'In backup', 'On device', 'New', 'Duplicates', 'Key conflicts'].map(t => h('th', {}, t)))), h('tbody', {}, pv.map(r => h('tr', {}, h('td', {}, r.store), h('td', { class: 'num' }, r.incoming), h('td', { class: 'num' }, r.existing), h('td', { class: 'num' }, r.add), h('td', { class: 'num' }, r.duplicates), h('td', { class: 'num' }, r.conflicts))))),
    h('div', { class: 'field mt-2' }, h('label', {}, 'How should conflicts be handled?'), h('div', { class: 'stack', style: { gap: '6px' } }, [['merge', 'Merge — add new records, keep my current version on conflicts (safest)'], ['prefer-backup', 'Merge — backup version wins on conflicts'], ['replace', 'Replace — erase these stores on this device, then restore the backup exactly']].map(([k, l]) => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'mode', value: k, checked: k === mode, onchange: () => mode = k }), l)))),
    h('div', { class: 'foot' }, btn('Cancel', { cls: 'ghost', onClick: () => close() }), btn('Restore', { cls: 'primary', onClick: async () => {
      if (mode === 'replace' && !await confirmDialog({ title: 'Replace existing data?', body: `This permanently erases the current contents of: ${Object.keys(obj.stores).join(', ')} on this device before restoring. Export a backup first if unsure.`, confirm: 'Erase and restore', danger: true })) return;
      try { const rep = await backup.restore(obj, mode); close(); toast(`Restored: ${rep.reduce((a, r) => a + r.written, 0)} records written, ${rep.reduce((a, r) => a + r.skipped, 0)} skipped`, 'ok', 6000); setTimeout(() => location.reload(), 900); }
      catch (e) { toast('Restore failed: ' + e.message, 'bad', 8000); }
    } }))), { cls: 'lg', label: 'Restore preview' });
}

async function integrity() {
  const cat = academic.getCatalog();
  const r = await backup.integrityCheck({ questionIds: new Set(academic.allQuestions().map(q => q.id)), chapterIds: new Set(academic.allChapterInfo().map(c => c.id)), mockIds: new Set(academic.allMocks().map(m => m.id)) });
  const acad = { chapters: await db.count('chapters'), questions: await db.count('questions'), mocks: await db.count('mocks'), concepts: await db.count('concepts'), formulas: await db.count('formulas') };
  const a = academic.getAudit();
  const expect = { chapters: a.totals.chapters + a.totals.guides, questions: a.totals.questions, mocks: a.totals.mockPapers, concepts: a.totals.concepts, formulas: a.totals.formulas };
  modal((close) => h('div', {}, h('h2', {}, 'Database integrity check'), r.ok ? notice('ok', 'All user records reference valid academic content.') : notice('bad', h('ul', { style: { margin: 0, paddingLeft: '18px' } }, r.problems.map(p => h('li', {}, p)))),
    h('table', { class: 'dtable mt-2' }, h('thead', {}, h('tr', {}, h('th', {}, 'Academic store'), h('th', {}, 'Records'), h('th', {}, 'Expected (audit)'), h('th', {}, ''))), h('tbody', {}, Object.keys(acad).map(k => h('tr', {}, h('td', {}, k), h('td', { class: 'num' }, acad[k]), h('td', { class: 'num' }, expect[k]), h('td', {}, acad[k] === expect[k] ? badge('OK', 'ok') : badge('Mismatch', 'bad')))))),
    h('p', { class: 'small muted mt-1' }, `User stores: ${Object.entries(r.counts).map(([k, n]) => `${k} ${n}`).join(' · ')}`), h('div', { class: 'foot' }, btn('Close', { cls: 'primary', onClick: () => close() }))), { cls: 'lg', label: 'Integrity check' });
}

async function clearData() {
  if (!await confirmDialog({ title: 'Clear all your study data?', body: 'Permanently deletes progress, attempts, quizzes, exams, revisions, mastery evidence, mistakes, notes, bookmarks, highlights, study time and settings from this browser. The academic library stays. This cannot be undone — export a full backup first.', confirm: 'Delete my data', danger: true })) return;
  await backup.clearUserData(); toast('Study data cleared', 'ok'); setTimeout(() => location.reload(), 600);
}

// ───────── academic coverage audit ─────────
export async function renderAudit() {
  const v = mount({ crumbs: [{ label: 'Settings & Data Backup', href: '/settings' }, { label: 'Academic coverage audit' }] });
  const a = academic.getAudit();
  const rc = a.reconciliation;
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Extraction & validation'), h('h1', {}, 'Academic Coverage Audit'), h('div', { class: 'sub' }, `Generated automatically by the extraction pipeline on ${fmtDateTime(a.generatedAt)} (data version ${a.dataVersion}). No completion percentage here is estimated — every figure is a count from the source files.`)),
    h('div', { class: 'actions' }, btn('Download JSON', { icon: 'download', onClick: () => backup.download(a, 'coverage-audit.json') }))));
  v.append(h('div', { class: 'grid cols-4' },
    statusCard('Indexed questions', `${rc.actual.questions.total} / ${rc.expected.questions.total}`, rc.questionsReconciled, `G1 ${rc.actual.questions.G1}/416 · G2 ${rc.actual.questions.G2}/577 · IDs unique: ${rc.questionIdsUnique ? 'yes' : 'NO'}`),
    statusCard('Mock papers', `${rc.actual.mocks.total} / ${rc.expected.mocks.total}`, rc.mocksReconciled, `G1 ${rc.actual.mocks.G1}/3 · G2 ${rc.actual.mocks.G2}/9`),
    statusCard('Extraction issues', `${a.status.errors} errors`, a.status.errors === 0, `${a.status.warnings} warnings · ${a.status.info} notes`),
    statusCard('Unassigned source blocks', `${a.sources.reduce((x, s) => x + s.unassignedBlocks, 0)}`, a.sources.every(s => s.unassignedBlocks === 0), 'Every paragraph and table in both DOCX files is placed in the app')));
  for (const s of a.sources) {
    v.append(card(`${s.group === 'G1' ? 'Group I' : 'Group II'} — ${s.documentName}`, h('div', {},
      h('dl', { class: 'kv', style: { gridTemplateColumns: 'max-content 1fr max-content 1fr' } },
        ...[['Source page count', s.pageCount], ['Words (document properties)', fmtNum(s.wordCount)], ['Raw paragraphs', fmtNum(s.rawParagraphs)], ['Raw tables', fmtNum(s.rawTables)], ['Chapters & units', s.chapters], ['Guide documents', s.guides], ['Sections', fmtNum(s.sections)], ['Data tables', s.dataTables], ['Worked examples (boxes / headed)', `${s.workedExamples.calloutBoxes} / ${s.workedExamples.headedWorkedExamples}`], ['Five-level concepts', s.fiveLevelConcepts], ['Formula entries', s.formulas], ['Glossary entries', s.glossary], ['Keyword sets', s.keywordSets], ['Critical cautions', s.warnings.criticalCautions], ['Exam traps', s.warnings.examTraps], ['Inline verify flags', s.warnings.verifyFlags], ['Verification register items', s.verificationRegister], ['Questions (index / extracted)', `${s.questions.indexRows} / ${s.questions.extracted}`], ['Questions with solution', s.questions.withSolution], ['MCQs with source answer key', `${s.questions.mcqWithAnswerKey} / ${s.questions.mcq}`], ['Mock papers', s.mocks.found], ['SHA-256', s.sha256.slice(0, 16) + '…']].flatMap(([k, val]) => [h('dt', {}, k), h('dd', { class: 'num' }, val)])),
      h('h3', { class: 'mt-2', style: { fontSize: '13px' } }, 'Papers'), h('div', { class: 'row mt-1' }, s.papers.map(p => badge(`${p.id} ${p.name}: ${p.chapters} chapters, ${p.questions} questions`, 'outline'))),
      h('h3', { class: 'mt-2', style: { fontSize: '13px' } }, 'Mock papers'), h('table', { class: 'dtable mt-1' }, h('thead', {}, h('tr', {}, ['Paper', 'MCQs', 'MCQ keys', 'Descriptive', 'With model solution', 'Choice rules parsed'].map(t => h('th', {}, t)))), h('tbody', {}, s.mocks.list.map(m => h('tr', {}, h('td', {}, m.title), h('td', { class: 'num' }, m.mcqs), h('td', { class: 'num' }, m.mcqKeys), h('td', { class: 'num' }, m.descriptive), h('td', { class: 'num' }, m.descriptiveWithSolution), h('td', { class: 'num' }, m.rulesParsed))))),
      s.questions.missingFromBody.length || s.questions.withoutSolution.length ? notice('bad', `Missing: ${s.questions.missingFromBody.join(', ')} ${s.questions.withoutSolution.join(', ')}`) : notice('ok', 'Every indexed question found in the body, every question has its solution, every ID unique.')), { cls: 'mt-3', hint: `Callouts: ${Object.entries(s.callouts).map(([k, n]) => `${k} ${n}`).join(' · ')}` }));
  }
  v.append(card('Totals', h('dl', { class: 'kv', style: { gridTemplateColumns: 'max-content 1fr max-content 1fr' } }, Object.entries(a.totals).flatMap(([k, val]) => [h('dt', {}, k), h('dd', { class: 'num' }, fmtNum(val))])), { cls: 'mt-3' }));
  v.append(card('Items requiring manual verification', h('div', {}, h('p', { class: 'small' }, a.manualVerification.note), h('p', {}, `${a.manualVerification.sourceRegisterItems} source register items · ${a.manualVerification.inlineVerifyFlags} inline “Verify in ICAI module” flags · ${a.manualVerification.extractionItems} extraction items`), h('a', { class: 'btn sm', href: '#/formulas?tab=verify' }, 'Open verification register')), { cls: 'mt-3' }));
  v.append(card('Known limitations', h('ul', { style: { margin: 0, paddingLeft: '18px' } }, a.limitations.map(l => h('li', { style: { marginBottom: '6px' } }, l))), { cls: 'mt-3' }));
  v.append(card(`Issue log (${a.issues.length})`, a.issues.length ? h('table', { class: 'dtable' }, h('tbody', {}, a.issues.map(i => h('tr', {}, h('td', {}, badge(i.severity, i.severity === 'error' ? 'bad' : i.severity === 'warning' ? 'warn' : 'info')), h('td', {}, i.area), h('td', { class: 'small' }, i.message))))) : notice('ok', 'No extraction errors or warnings remain.'), { cls: 'mt-3' }));
  finish();
}
function statusCard(label, value, ok, foot) { return h('div', { class: 'card tight metric' }, h('div', { class: 'label' }, icon(ok ? 'circle-check' : 'circle-alert'), label), h('div', { class: 'value', style: { color: ok ? 'var(--ok)' : 'var(--bad)', fontSize: '22px' } }, value), h('div', { class: 'foot' }, foot)); }
