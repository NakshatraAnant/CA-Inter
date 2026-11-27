// Formula & Reference Library — formulas (verbatim from source formula tables), glossary, ICAI keywords,
// verification register, study plans. Hide-and-reveal and quick-reference modes; formula recall quizzes.
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, badge, card, empty, toast, debounce, paginate, pager, notice, highlightText } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { navigate, setQuery } from '../app/router.js';

const CATS = ['Advanced Accounting', 'Accounting Standards', 'Cost and Management Accounting', 'Financial Management', 'Income Tax', 'GST', 'Corporate Laws', 'Standards on Auditing', 'Strategic Management'];

export async function render({ query }) {
  const v = mount({ crumbs: [{ label: 'Formula & Reference Library' }] });
  const tab = query.tab || 'formulas';
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Reference'), h('h1', {}, 'Formula & Reference Library'), h('div', { class: 'sub' }, 'Every entry is extracted verbatim from the source formula sheets, glossaries, keyword banks and registers, and links back to its chapter.')),
    h('div', { class: 'actions' }, btn('Formula recall quiz', { icon: 'sigma', cls: 'primary', onClick: () => navigate('/quiz?mode=formula') }))));
  const tabs = [['formulas', 'Formulas'], ['glossary', 'Glossary'], ['keywords', 'ICAI keywords'], ['verify', 'Verification register'], ['plans', 'Study plans']];
  v.append(h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('a', { href: `#/formulas?tab=${k}`, class: tab === k ? 'on' : '' }, l))));
  const body = h('div'); v.append(body);
  if (tab === 'formulas') await formulas(body, query);
  else if (tab === 'glossary') glossary(body, query);
  else if (tab === 'keywords') keywords(body, query);
  else if (tab === 'verify') verify(body);
  else plans(body);
  finish();
}

async function formulas(body, query) {
  const all = academic.allFormulas(); const bms = await user.bookmarkSet();
  const state = { cat: query.cat || '', chapter: query.chapter || '', q: query.q || '', mode: query.mode || 'cards', bm: query.bm || '', page: +query.page || 1, f: query.f || '' };
  if (state.f) { const f = all.find(x => x.id === state.f); if (f) { state.chapter = f.chapterId; } }
  const counts = Object.fromEntries(CATS.map(c => [c, all.filter(f => f.category === c).length]));
  const chapters = [...new Map(all.map(f => [f.chapterId, f.chapterTitle])).entries()];
  const input = h('input', { class: 'input', placeholder: 'Search formulas (name, symbol, chapter)…', value: state.q, 'aria-label': 'Search formulas' });
  const out = h('div', { class: 'mt-2' });
  body.append(h('div', { class: 'row', style: { marginBottom: '12px' } }, h('button', { class: `chip ${!state.cat ? 'on' : ''}`, onclick: () => { state.cat = ''; state.page = 1; draw(); } }, `All (${all.length})`), CATS.map(c => h('button', { class: `chip ${state.cat === c ? 'on' : ''}`, title: counts[c] ? '' : 'The source has no formula tables for this subject — see its chapters for rule tables', onclick: () => { state.cat = c; state.page = 1; draw(); } }, `${c} (${counts[c]})`))),
    h('div', { class: 'card tight' }, h('div', { class: 'filters' }, h('div', { class: 'field', style: { flex: '2 1 260px' } }, h('label', {}, 'Search'), input),
      h('div', { class: 'field' }, h('label', {}, 'Chapter'), h('select', { class: 'select', onchange: (e) => { state.chapter = e.target.value; state.page = 1; draw(); } }, h('option', { value: '' }, 'All chapters'), chapters.map(([id, t]) => h('option', { value: id, selected: state.chapter === id }, `${id} — ${t.slice(0, 50)}`)))),
      h('div', { class: 'field' }, h('label', {}, 'Mode'), h('div', { class: 'seg' }, [['cards', 'Study'], ['quick', 'Quick reference'], ['hide', 'Hide & reveal']].map(([k, l]) => h('button', { class: state.mode === k ? 'on' : '', onclick: (e) => { state.mode = k; [...e.currentTarget.parentElement.children].forEach(b => b.classList.toggle('on', b === e.currentTarget)); draw(); } }, l)))),
      h('div', { class: 'field', style: { flex: '0 0 auto' } }, h('label', {}, ' '), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!state.bm, onchange: (e) => { state.bm = e.target.checked ? '1' : ''; draw(); } }), 'Bookmarked only')))), out);
  input.addEventListener('input', debounce(() => { state.q = input.value; state.page = 1; draw(); }, 150));
  function draw() {
    setQuery({ tab: 'formulas', ...state, f: '' });
    const terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = all.filter(f => (!state.cat || f.category === state.cat) && (!state.chapter || f.chapterId === state.chapter) && (!state.bm || bms.has('formula:' + f.id)) && (!terms.length || terms.every(t => (f.name + ' ' + f.expression + ' ' + f.chapterTitle + ' ' + f.cells.join(' ')).toLowerCase().includes(t))));
    if (!list.length) { out.replaceChildren(state.cat && !counts[state.cat] ? notice('info', `The source documents contain no formula tables for ${state.cat}. Their rules are taught in chapter tables — open the relevant chapters in the Learning Library.`) : empty('sigma', 'No formulas match', 'Clear the search or category.')); return finish(out); }
    if (state.mode === 'quick') {
      const by = {}; list.forEach(f => (by[f.chapterTitle] ||= []).push(f));
      out.replaceChildren(...Object.entries(by).map(([ch, fs]) => card(ch, h('table', { class: 'dtable' }, h('tbody', {}, fs.map(f => h('tr', {}, h('td', { style: { width: '32%', fontWeight: 600 } }, highlightText(f.name, terms)), h('td', { class: 'mono', style: { fontSize: '12.5px' } }, highlightText(f.expression, terms)))))), { cls: 'mt-2', right: h('a', { class: 'btn xs', href: `#/read/${fs[0].chapterId}?s=${fs[0].sectionId}` }, 'Chapter') })));
      return finish(out);
    }
    const pg = paginate(list, state.page, 24);
    out.replaceChildren(h('div', { class: 'small muted', style: { marginBottom: '8px' } }, `${list.length} entries`), h('div', { class: 'grid cols-2' }, pg.slice.map(f => fcard(f))), pager(pg, (p) => { state.page = p; draw(); }));
    finish(out);
    if (query.f) setTimeout(() => document.getElementById('f-' + query.f)?.scrollIntoView({ block: 'center' }), 50);
  }
  function fcard(f) {
    const qs = academic.questionsOfChapter(f.chapterId);
    const expr = h('div', { class: 'mono', style: { fontSize: '14px', padding: '10px 12px', borderRadius: '10px', background: 'var(--bg-2)', border: '1px solid var(--border)', whiteSpace: 'pre-wrap' } }, f.expression);
    let hidden = state.mode === 'hide';
    const cover = h('button', { class: 'btn sm', onclick: () => { hidden = false; cover.replaceWith(expr); } }, icon('eye'), 'Reveal formula');
    const bm = btn('', { icon: 'bookmark', cls: `xs icon ghost ${bms.has('formula:' + f.id) ? 'on' : ''}`, title: 'Bookmark formula', onClick: async () => { const on = await user.toggleBookmark({ type: 'formula', ref: f.id, label: `${f.name} (${f.chapterTitle})`, chapterId: f.chapterId }); bm.classList.toggle('on', on); on ? bms.add('formula:' + f.id) : bms.delete('formula:' + f.id); } });
    const details = f.columns.map((c, i) => (i === f.formulaCol || (f.formulaCol !== 0 && i === 0) || !f.cells[i]) ? null : h('div', { class: 'small' }, h('b', {}, c + ': '), f.cells[i])).filter(Boolean);
    return h('div', { class: 'card tight', id: 'f-' + f.id, style: query.f === f.id ? { borderColor: 'var(--gold)' } : {} }, h('div', { class: 'row' }, badge(f.category, 'outline'), h('span', { class: 'spacer' }), bm),
      h('div', { style: { fontWeight: 650, margin: '6px 0 8px' } }, f.name), hidden ? cover : expr, details.length ? h('div', { class: 'stack mt-1', style: { gap: '4px' } }, details) : null,
      h('div', { class: 'row mt-1 small muted' }, `Source: ${f.chapterTitle} — ${f.sectionTitle}`), h('div', { class: 'row mt-1' }, h('a', { class: 'btn xs', href: `#/read/${f.chapterId}?s=${f.sectionId}` }, icon('book-open'), 'Open in chapter'), qs.length ? h('a', { class: 'btn xs', href: `#/questions?chapter=${f.chapterId}` }, icon('list-checks'), `Related questions (${qs.length})`) : null, qs.some(q => q.autoCheck) ? h('a', { class: 'btn xs', href: `#/quiz?chapter=${f.chapterId}&start=1` }, icon('zap'), 'Attempt') : null));
  }
  draw();
}

function glossary(body, query) {
  const all = academic.getGlossary(); let q = query.q || '';
  const input = h('input', { class: 'input', value: q, placeholder: 'Search terms…' }); const out = h('div', { class: 'mt-2' });
  body.append(h('div', { class: 'card tight' }, input), out);
  const draw = () => { const terms = q.toLowerCase().split(/\s+/).filter(Boolean); const list = all.filter(g => !terms.length || terms.every(t => (g.term + ' ' + g.meaning).toLowerCase().includes(t)));
    out.replaceChildren(card(`Glossary (${list.length} of ${all.length}) — from Appendix A of each source`, h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, h('th', {}, 'Term'), h('th', {}, 'Meaning'), h('th', {}, 'Source'))), h('tbody', {}, list.map(g => h('tr', {}, h('td', { style: { fontWeight: 600, width: '26%' } }, highlightText(g.term, terms)), h('td', {}, highlightText(g.meaning, terms)), h('td', {}, badge(g.group === 'G1' ? 'Group I' : 'Group II', g.group === 'G1' ? 'g1' : 'g2')))))))); finish(out); };
  input.addEventListener('input', debounce(() => { q = input.value; draw(); }, 120)); draw();
}

function keywords(body, query) {
  const all = academic.getKeywords(); let q = query.q || ''; let g = '';
  const input = h('input', { class: 'input', value: q, placeholder: 'Search keywords or chapters…' }); const out = h('div', { class: 'mt-2' });
  body.append(h('div', { class: 'card tight row' }, h('div', { style: { flex: 1 } }, input), h('div', { class: 'seg' }, [['', 'Both'], ['G1', 'Group I'], ['G2', 'Group II']].map(([k, l]) => h('button', { class: g === k ? 'on' : '', onclick: (e) => { g = k; [...e.currentTarget.parentElement.children].forEach(b => b.classList.toggle('on', b === e.currentTarget)); draw(); } }, l)))), out);
  const draw = () => { const t = q.toLowerCase(); const list = all.filter(k => (!g || k.group === g) && (!t || (k.scope + ' ' + (k.chapterTitle || '') + ' ' + k.terms.join(' ')).toLowerCase().includes(t)));
    out.replaceChildren(h('div', { class: 'small muted', style: { marginBottom: '8px' } }, `${list.length} keyword sets (chapter “ICAI KEYWORDS” boxes and the Group I consolidated keyword bank)`), h('div', { class: 'grid cols-2' }, list.map(k => h('div', { class: 'card tight' }, h('div', { class: 'row' }, badge(k.kind === 'bank' ? 'Keyword bank' : 'Chapter box', k.kind === 'bank' ? 'gold' : 'outline'), badge(k.group === 'G1' ? 'Group I' : 'Group II', k.group === 'G1' ? 'g1' : 'g2')), h('div', { style: { fontWeight: 600, margin: '6px 0' } }, k.scope), k.chapterTitle ? h('div', { class: 'small muted' }, k.chapterTitle) : null, h('div', { class: 'kw-chips mt-1' }, k.terms.map(x => h('span', { class: 'kw-chip' }, x))))))); finish(out); };
  input.addEventListener('input', debounce(() => { q = input.value; draw(); }, 120)); draw();
}

function verify(body) {
  const r = academic.getReferences();
  body.append(notice('warn', 'These items are flagged BY THE SOURCES THEMSELVES for verification against the ICAI module / January 2027 updates. CA MASTERY preserves them unchanged and does not correct them with outside knowledge.'),
    card(`Source verification / uncertainty registers (${r.verification.length})`, h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, h('th', {}, 'Group'), h('th', {}, 'Area'), h('th', {}, 'Item(s)'))), h('tbody', {}, r.verification.map(x => h('tr', {}, h('td', {}, badge(x.group === 'G1' ? 'Group I' : 'Group II', x.group === 'G1' ? 'g1' : 'g2')), h('td', { style: { fontWeight: 600 } }, x.area), h('td', { class: 'small' }, x.item))))), { cls: 'mt-2', hint: 'Group I Appendix F · Group II Appendix D' }),
    card(`Inline “Verify in ICAI module” flags (${r.verifyFlags.length})`, h('div', { class: 'table-wrap', style: { maxHeight: '60vh' } }, h('table', { class: 'dtable' }, h('tbody', {}, r.verifyFlags.map(x => h('tr', {}, h('td', { style: { width: '30%' } }, h('a', { href: `#/read/${x.chapterId}?s=${x.sectionId}&hl=Verify`, style: { color: 'var(--gold-2)' } }, `${academic.chapterInfo(x.chapterId)?.title || x.chapterId}`), h('div', { class: 'small muted' }, x.sectionTitle)), h('td', { class: 'small' }, x.context)))))), { cls: 'mt-2' }));
}

function plans(body) {
  const r = academic.getReferences();
  body.append(notice('info', 'The day-by-day plans are reproduced from the sources. The dashboard’s “Today’s learning” reads today’s row (choose the plan in Settings).'), ...r.studyPlans.map(p => card(p.title, h('div', { class: 'table-wrap', style: { maxHeight: '70vh' } }, h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, p.columns.map(c => h('th', {}, c)))), h('tbody', {}, p.days.map(d => h('tr', { style: d.date === new Date().toLocaleDateString('en-CA') ? { outline: '2px solid var(--gold)' } : {} }, d.cells.map(c => h('td', { class: 'small' }, c))))))), { cls: 'mt-2', hint: p.group === 'G1' ? 'Group I' : 'Group II' })));
}
