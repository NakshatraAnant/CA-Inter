// Bookmarks & Personal Notes — every item links back to its academic source location.
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, badge, card, empty, toast, modal, confirmDialog, fmtDateTime, debounce, highlightText } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { navigate } from '../app/router.js';

export async function render({ query }) {
  const v = mount({ crumbs: [{ label: 'Bookmarks & Notes' }] });
  const [notes, bms] = await Promise.all([user.notes(), user.bookmarks()]);
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Personal workspace'), h('h1', {}, 'Bookmarks & Notes'), h('div', { class: 'sub' }, 'Stored only on this device. Shortcuts in the reader: b bookmarks the current section, n writes a note.')),
    h('div', { class: 'actions' }, btn('New note', { icon: 'plus', cls: 'primary', onClick: () => editNote({}) }))));
  let tag = query.tag || ''; let q = '';
  const tags = [...new Set(notes.flatMap(n => n.tags || []))].sort();
  const search = h('input', { class: 'input', placeholder: 'Search notes…' });
  const noteList = h('div', { class: 'stack' });
  const bmTypes = [['chapter', 'Chapters'], ['section', 'Sections'], ['question', 'Questions'], ['formula', 'Formulas']];
  v.append(h('div', { class: 'grid cols-3' },
    h('div', { class: 'span-2' }, card(`Personal notes (${notes.length})`, h('div', {}, h('div', { class: 'row', style: { marginBottom: '10px' } }, h('div', { style: { flex: 1 } }, search)), tags.length ? h('div', { class: 'row', style: { marginBottom: '10px' } }, h('button', { class: `chip ${!tag ? 'on' : ''}`, onclick: () => { tag = ''; draw(); } }, 'All tags'), tags.map(t => h('button', { class: `chip ${tag === t ? 'on' : ''}`, onclick: () => { tag = t; draw(); } }, '#' + t))) : null, noteList))),
    card(`Bookmarks (${bms.length})`, bms.length ? h('div', { class: 'stack' }, bmTypes.map(([t, l]) => { const items = bms.filter(b => b.type === t).sort((a, b) => b.at - a.at); return items.length ? h('div', {}, h('div', { class: 'label-sm', style: { margin: '6px 0' } }, `${l} (${items.length})`), h('div', { class: 'list' }, items.map(b => h('div', { class: 'list-item' }, icon(t === 'question' ? 'circle-help' : t === 'formula' ? 'sigma' : 'book-open'), h('a', { class: 'grow t', href: bmHref(b), title: b.label }, b.label), btn('', { icon: 'x', cls: 'xs icon ghost', title: 'Remove bookmark', onClick: async () => { await user.toggleBookmark(b); render({ query }); } }))))) : null; })) : empty('bookmark', 'No bookmarks yet', 'Bookmark sections, questions and formulas as you study.'))));
  search.addEventListener('input', debounce(() => { q = search.value.toLowerCase(); draw(); }, 120));
  function draw() {
    const terms = q.split(/\s+/).filter(Boolean);
    const list = notes.filter(n => (!tag || (n.tags || []).includes(tag)) && (!terms.length || terms.every(t => (n.text + ' ' + (n.target?.label || '') + ' ' + (n.tags || []).join(' ')).toLowerCase().includes(t)))).sort((a, b) => b.updatedAt - a.updatedAt);
    noteList.replaceChildren(...(list.length ? list.map(n => h('div', { class: 'card tight', id: 'note-' + n.id, style: String(n.id) === query.id ? { borderColor: 'var(--gold)' } : {} },
      h('div', { class: 'row' }, n.target ? h('a', { href: targetHref(n.target), class: 'small', style: { color: 'var(--gold-2)' } }, icon('link'), ' ', n.target.label) : h('span', { class: 'small muted' }, 'General note'), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, fmtDateTime(n.updatedAt)), btn('', { icon: 'pencil', cls: 'xs icon ghost', title: 'Edit', onClick: () => editNote(n) }), btn('', { icon: 'trash-2', cls: 'xs icon ghost', title: 'Delete', onClick: async () => { if (await confirmDialog({ title: 'Delete note?', body: n.text.slice(0, 200), confirm: 'Delete', danger: true })) { await user.deleteNote(n.id); render({ query }); } } })),
      h('div', { style: { whiteSpace: 'pre-wrap', marginTop: '6px', lineHeight: 1.6 } }, highlightText(n.text, terms)), n.tags?.length ? h('div', { class: 'row mt-1' }, n.tags.map(t => badge('#' + t, 'outline'))) : null)) : [empty('sticky-note', notes.length ? 'No notes match' : 'No notes yet', 'Write notes from any section or question; they link back to the source.')]));
    finish(noteList);
    if (query.id) setTimeout(() => document.getElementById('note-' + query.id)?.scrollIntoView({ block: 'center' }), 50);
  }
  function editNote(n) {
    const ta = h('textarea', { class: 'textarea', style: { minHeight: '180px' } }, n.text || '');
    const tg = h('input', { class: 'input', value: (n.tags || []).join(', '), placeholder: 'tags, comma separated (e.g. revision, doubt)' });
    const chSel = h('select', { class: 'select' }, h('option', { value: '' }, 'No linked chapter (general note)'), academic.allChapterInfo().sort((a, b) => a.order - b.order).map(c => h('option', { value: c.id, selected: n.target?.chapterId === c.id }, `${c.id} — ${c.title.slice(0, 70)}`)));
    modal((close) => h('div', {}, h('h2', {}, n.id ? 'Edit note' : 'New note'), h('div', { class: 'field mt-1' }, h('label', {}, 'Note'), ta), h('div', { class: 'field mt-1' }, h('label', {}, 'Tags'), tg), n.target?.type && n.target.type !== 'chapter' ? h('p', { class: 'small muted mt-1' }, `Linked to: ${n.target.label}`) : h('div', { class: 'field mt-1' }, h('label', {}, 'Link to chapter'), chSel),
      h('div', { class: 'foot' }, btn('Cancel', { cls: 'ghost', onClick: () => close() }), btn('Save', { cls: 'primary', onClick: async () => {
        if (!ta.value.trim()) return toast('Write something first', 'warn');
        let target = n.target || null; if (!n.target || n.target.type === 'chapter') { const c = academic.chapterInfo(chSel.value); target = c ? { type: 'chapter', id: c.id, chapterId: c.id, label: c.title } : null; }
        await user.saveNote({ ...n, text: ta.value.trim(), tags: tg.value.split(',').map(s => s.trim().replace(/^#/, '')).filter(Boolean), target }); close(); toast('Note saved', 'ok'); render({ query: {} });
      } }))), { label: 'Note' });
  }
  draw(); finish();
}
const bmHref = (b) => b.type === 'question' ? `#/question/${b.ref}` : b.type === 'formula' ? `#/formulas?f=${b.ref}` : b.type === 'section' ? `#/read/${b.ref.split('#')[0]}?s=${b.ref.split('#')[1]}` : `#/read/${b.ref}`;
const targetHref = (t) => t.type === 'question' ? `#/question/${t.id}` : t.sectionId ? `#/read/${t.chapterId}?s=${t.sectionId}` : `#/read/${t.chapterId}`;
