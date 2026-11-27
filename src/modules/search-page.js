// Full search results page (the Ctrl+K palette is the quick version).
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, badge, empty, debounce, highlightText, paginate, pager } from '../app/ui.js';
import * as search from '../services/search.js';
import * as academic from '../services/academic.js';
import { setQuery, navigate } from '../app/router.js';

export async function render({ query }) {
  const v = mount({ crumbs: [{ label: 'Search' }] });
  const state = { q: query.q || '', kind: query.kind || '', group: query.group || '', paper: query.paper || '', page: +query.page || 1 };
  const input = h('input', { class: 'input', value: state.q, placeholder: 'Search all six papers, guides, question IDs, mock MCQs…', style: { height: '44px', fontSize: '16px' }, 'aria-label': 'Search' });
  const out = h('div', { class: 'mt-2' });
  const sel = (k, opts) => h('select', { class: 'select', style: { width: 'auto' }, onchange: (e) => { state[k] = e.target.value; state.page = 1; run(); } }, opts.map(([a, b]) => h('option', { value: a, selected: state[k] === a }, b)));
  const hist = await search.history();
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Search'), h('div', { class: 'sub' }, 'Instant local full-text search — no external service. Exact question IDs jump straight to the question.'))),
    h('div', { class: 'card tight' }, input, h('div', { class: 'row mt-1' }, sel('kind', [['', 'Everything'], ['section', 'Chapter sections'], ['question', 'Questions'], ['guide', 'Guides & plans'], ['mock', 'Mock MCQs']]), sel('group', [['', 'Both groups'], ['G1', 'Group I'], ['G2', 'Group II']]), sel('paper', [['', 'All papers'], ...academic.allPapers().map(p => [p.id, `Paper ${p.no}`])]), hist.length ? h('span', { class: 'small muted' }, 'Recent:') : null, hist.slice(0, 6).map(x => h('button', { class: 'chip', onclick: () => { input.value = state.q = x; run(); } }, x)), hist.length ? btn('Clear history', { cls: 'xs ghost', onClick: async () => { await search.clearHistory(); render({ query: state }); } }) : null)), out);
  input.addEventListener('input', debounce(() => { state.q = input.value; state.page = 1; run(); }, 200));
  async function run() {
    setQuery(state);
    if (!state.q.trim()) { out.replaceChildren(empty('search', 'Type to search', 'Try “abnormal loss”, “section 141”, “SA 505”, or an ID like GST-08-05.')); return finish(out); }
    const r = await search.searchContent({ q: state.q, kind: state.kind || undefined, group: state.group || undefined, paper: state.paper || undefined, limit: 400 });
    const all = await search.searchAll(state.q);
    search.pushHistory(state.q.trim());
    const terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    const pg = paginate(r.results, state.page, 25);
    out.replaceChildren(
      all.exact ? h('a', { class: 'card tight', href: `#/question/${all.exact.id}`, style: { display: 'block', borderColor: 'var(--gold)', marginBottom: '12px' } }, badge('Exact ID match', 'gold'), h('b', { style: { marginLeft: '8px' } }, `${all.exact.id} — ${all.exact.title}`)) : null,
      h('div', { class: 'small muted', style: { marginBottom: '8px' } }, `${r.total} matches in ${r.ms} ms${all.formulas.length ? ` · ${all.formulas.length} formulas` : ''}${all.notes.length ? ` · ${all.notes.length} of your notes` : ''}${all.glossary.length ? ` · ${all.glossary.length} glossary terms` : ''}`),
      all.notes.length || all.formulas.length ? h('div', { class: 'row', style: { marginBottom: '10px' } }, all.formulas.slice(0, 6).map(f => h('a', { class: 'chip', href: `#/formulas?f=${f.id}` }, icon('sigma'), f.name.slice(0, 40))), all.notes.slice(0, 6).map(n => h('a', { class: 'chip', href: `#/notes?id=${n.id}` }, icon('sticky-note'), n.text.slice(0, 40)))) : null,
      r.results.length ? h('div', { class: 'card pad-0' }, pg.slice.map(x => { const href = x.k === 'question' ? `#/question/${x.id.slice(2)}` : x.k === 'mock' ? `#/mock/${x.id.split(':')[1]}` : `#/read/${x.id.split('#')[0]}?s=${x.id.split('#')[1]}&hl=${encodeURIComponent(state.q)}`; return h('a', { class: 'result', href, style: { borderBottom: '1px solid var(--border)', borderRadius: 0 } }, h('div', { class: 'rt' }, icon(x.k === 'question' ? 'circle-help' : x.k === 'mock' ? 'file-clock' : x.k === 'guide' ? 'map' : 'book-open'), highlightText(x.ti, terms), badge(x.g === 'G1' ? 'Group I' : 'Group II', x.g === 'G1' ? 'g1' : 'g2')), h('div', { class: 'rs' }, x.ch), h('div', { class: 'rx' }, highlightText(x.snip, terms))); })) : empty('search-x', 'No matches', 'Try fewer or different words.'),
      pager(pg, (p) => { state.page = p; run(); window.scrollTo(0, 0); }));
    finish(out);
  }
  run(); finish(); setTimeout(() => input.focus(), 30);
}
