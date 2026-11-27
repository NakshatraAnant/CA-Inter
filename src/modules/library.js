// Learning Library — every chapter, unit and guide document from both sources, with real coverage counts.
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, badge, stars, bar, empty, fmtNum, debounce, paginate, pager } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { navigate, setQuery } from '../app/router.js';

export async function render({ query }) {
  const v = mount({ crumbs: [{ label: 'Learning Library' }] });
  const audit = academic.getAudit(); const prog = await user.allProgress(); const last = await user.getLastPosition();
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Digital textbook'), h('h1', {}, 'Learning Library'), h('div', { class: 'sub' }, 'The complete academic content of both source documents — textbooks, foundations, examination intelligence, study plans and appendices — rendered as an interactive reader.')),
    h('div', { class: 'actions' }, last ? btn('Resume reading', { icon: 'play', cls: 'primary', onClick: () => navigate(`/read/${last.chapterId}?s=${last.sectionId}&resume=1`) }) : null)));
  v.append(h('div', { class: 'grid cols-4', style: { marginBottom: '18px' } },
    stat('Chapters & units', audit.totals.chapters, 'book-open'), stat('Sections', fmtNum(audit.totals.sections), 'list-tree'), stat('Five-level concepts', audit.totals.concepts, 'layers'), h('a', { class: 'card tight metric', href: '#/audit' }, h('div', { class: 'label' }, icon('shield-check'), 'Academic coverage status'), h('div', { class: 'value', style: { fontSize: '18px' } }, audit.status.errors === 0 ? 'Verified' : `${audit.status.errors} errors`), h('div', { class: 'foot' }, `${audit.reconciliation.actual.questions.total}/${audit.reconciliation.expected.questions.total} questions · ${audit.reconciliation.actual.mocks.total}/${audit.reconciliation.expected.mocks.total} mocks reconciled`))));
  const all = academic.allChapterInfo();
  const state = { g: query.g || '', p: query.p || '', kind: query.kind || '', q: query.q || '', page: +query.page || 1 };
  const input = h('input', { class: 'input', placeholder: 'Filter by title…', value: state.q, 'aria-label': 'Filter chapters' });
  const sel = (k, label, opts) => h('div', { class: 'field' }, h('label', {}, label), h('select', { class: 'select', onchange: (e) => { state[k] = e.target.value; state.page = 1; draw(); } }, opts.map(([a, b]) => h('option', { value: a, selected: state[k] === a }, b))));
  v.append(h('div', { class: 'card tight', style: { marginBottom: '14px' } }, h('div', { class: 'filters' }, h('div', { class: 'field', style: { flex: '2 1 240px' } }, h('label', {}, 'Search titles'), input),
    sel('g', 'Group', [['', 'Both groups'], ['G1', 'Group I'], ['G2', 'Group II']]), sel('p', 'Paper', [['', 'All papers'], ...academic.allPapers().map(p => [p.id, `Paper ${p.no} — ${p.name}`])]), sel('kind', 'Type', [['', 'Chapters and guides'], ['chapter', 'Textbook chapters'], ['guide', 'Guides, plans & appendices']]))));
  const list = h('div', { class: 'card pad-0' }); v.append(list);
  input.addEventListener('input', debounce(() => { state.q = input.value; state.page = 1; draw(); }, 150));
  function draw() {
    setQuery(state);
    const rows = all.filter(c => (!state.g || c.group === state.g) && (!state.p || c.paper === state.p) && (!state.kind || c.kind === state.kind) && (!state.q || c.title.toLowerCase().includes(state.q.toLowerCase()))).sort((a, b) => a.order - b.order);
    const pg = paginate(rows, state.page, 40);
    list.replaceChildren(rows.length ? h('div', { class: 'table-wrap', style: { border: 0 } }, h('table', { class: 'dtable' }, h('thead', {}, h('tr', {}, ['Chapter / document', 'Group · paper', 'Rating', 'Sections', 'Words', 'Questions', 'Read'].map(t => h('th', {}, t)))),
      h('tbody', {}, pg.slice.map(c => { const pr = prog.get(c.id); const pct = c.sections.length ? Math.min(100, (pr?.done || 0) / c.sections.length * 100) : 0; return h('tr', { class: 'clickable', onclick: () => navigate(`/read/${c.id}`) },
        h('td', {}, h('div', { class: 'row nowrap' }, icon(c.kind === 'guide' ? 'map' : 'book-open'), h('div', {}, h('a', { href: `#/read/${c.id}`, style: { fontWeight: 600 } }, c.title), h('div', { class: 'mono small muted' }, c.id)))),
        h('td', {}, badge(c.groupName, c.group === 'G2' ? 'g2' : 'g1'), ' ', h('span', { class: 'small muted' }, c.paperName)),
        h('td', {}, c.meta?.abc ? h('span', { class: `badge abc-${c.meta.abc}` }, c.meta.abc) : null, ' ', stars(c.meta?.stars)),
        h('td', { class: 'num' }, c.sections.length), h('td', { class: 'num' }, c.words ? fmtNum(c.words) : '—'), h('td', { class: 'num' }, c.questionCount ?? '—'),
        h('td', { style: { minWidth: '120px' } }, bar(pct, pct >= 100 ? 'ok' : ''), h('div', { class: 'small muted' }, `${Math.round(pct)}%`)));
      })))) : empty('search-x', 'Nothing matches', 'Clear the filters to see all documents.'), pager(pg, (p) => { state.page = p; draw(); }));
    finish(list);
  }
  draw(); finish();
}
function stat(label, value, ic) { return h('div', { class: 'card tight metric' }, h('div', { class: 'label' }, icon(ic), label), h('div', { class: 'value' }, value)); }
