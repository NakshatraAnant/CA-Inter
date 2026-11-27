// Revision Intelligence — Day +1, +3, +7, +14 closed-book recall cycle from the sources; failure resets to Day +1.
import { mount, finish } from '../app/bootstrap.js';
import { h, icon, btn, badge, card, empty, toast, confirmDialog, modal, notice, pct, refreshIcons } from '../app/ui.js';
import * as academic from '../services/academic.js';
import * as user from '../services/user.js';
import { INTERVALS, PASS_THRESHOLD, bucket, retentionScore, isWeakRetention } from '../engines/revision-engine.js';
import { today, fmtKey, diffDays, addDays } from '../engines/dates.js';
import { renderNodes } from '../components/content.js';
import { navigate } from '../app/router.js';

const BUCKETS = [['due', 'Due today', 'gold'], ['overdue', 'Overdue', 'bad'], ['upcoming', 'Upcoming', 'info'], ['failed', 'Failed recall', 'bad'], ['priority', 'High priority', 'warn'], ['weak', 'Weak retention', 'warn'], ['completed', 'Completed', 'ok']];

export async function render({ query }) {
  const v = mount({ crumbs: [{ label: 'Revision Planner' }] });
  const t = today();
  const revs = (await user.revisions()).map(r => ({ ...r, b: bucket(r, t), info: academic.chapterInfo(r.chapterId) }));
  const fw = academic.getReferences().frameworks;
  v.append(h('div', { class: 'page-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Spaced repetition'), h('h1', {}, 'Revision Planner'), h('div', { class: 'sub' }, `Source rule: “${fw.G1?.revisionText || 'Day +1, +3, +7 and +14; if recall fails, reset to +1.'}” A recall passes at ≥ ${PASS_THRESHOLD * 100}% (app threshold). Dates use your local calendar, so timezone changes never move a due date.`)),
    h('div', { class: 'actions' }, btn('Add chapter to schedule', { icon: 'calendar-plus', onClick: addTopic }))));
  const counts = {
    due: revs.filter(r => r.b === 'due'), overdue: revs.filter(r => r.b === 'overdue'), upcoming: revs.filter(r => r.b === 'upcoming'),
    failed: revs.filter(r => r.lastFailed && r.status !== 'completed'), priority: revs.filter(r => r.status !== 'completed' && (r.info?.meta?.stars === 3 || r.info?.meta?.abc === 'A')),
    weak: revs.filter(r => isWeakRetention(r)), completed: revs.filter(r => r.b === 'completed'),
  };
  let tab = query.tab || (counts.overdue.length ? 'overdue' : 'due');
  const tabs = h('div', { class: 'tabs' }); const body = h('div');
  v.append(h('div', { class: 'grid cols-6', style: { marginBottom: '16px' } }, BUCKETS.slice(0, 6).map(([k, l, c]) => h('button', { class: 'card tight metric', style: { textAlign: 'left' }, onclick: () => { tab = k; draw(); } }, h('div', { class: 'label' }, l), h('div', { class: 'value' }, counts[k].length)))), tabs, body);
  if (!revs.length) { body.append(empty('calendar-clock', 'No topics scheduled yet', 'A chapter enters the cycle automatically when you complete all its sections (or use “Mark chapter as learned” in the reader). The first recall is due the next day.', btn('Add a chapter now', { icon: 'calendar-plus', onClick: addTopic }))); tabs.remove(); return finish(); }
  function draw() {
    tabs.replaceChildren(...BUCKETS.map(([k, l]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; draw(); } }, `${l} (${counts[k].length})`)));
    const list = counts[tab].sort((a, b) => (a.nextDue || '9').localeCompare(b.nextDue || '9'));
    body.replaceChildren(list.length ? h('div', { class: 'stack' }, list.map(row)) : empty('check-check', 'Nothing here', 'This list fills from your schedule.'));
    finish(body);
  }
  function row(r) {
    const late = r.nextDue && r.b === 'overdue' ? diffDays(r.nextDue, t) : 0;
    const ret = retentionScore(r);
    return h('div', { class: 'card tight' }, h('div', { class: 'row' },
      h('div', { style: { flex: '1 1 320px' } }, h('div', { class: 'row' }, h('span', { class: 'mono small', style: { color: 'var(--gold-2)' } }, r.chapterId), r.info?.meta?.abc ? h('span', { class: `badge abc-${r.info.meta.abc}` }, r.info.meta.abc) : null, r.info?.meta?.stars ? h('span', { class: 'stars' }, '★'.repeat(r.info.meta.stars)) : null, r.manual ? badge('rescheduled', 'outline') : null),
        h('a', { href: `#/read/${r.chapterId}`, style: { fontWeight: 650, display: 'block', margin: '4px 0' } }, r.title),
        h('div', { class: 'small muted' }, `First learned ${fmtKey(r.firstLearned)} · last revised ${fmtKey(r.lastRevised)} · ${r.status === 'completed' ? 'cycle complete' : `next: Day +${INTERVALS[r.stage]} recall on ${fmtKey(r.nextDue)}${late ? ` (${late} day${late > 1 ? 's' : ''} overdue)` : ''}`}`),
        h('div', { class: 'row mt-1' }, INTERVALS.map((d, i) => badge(`+${d}`, i < r.stage || r.status === 'completed' ? 'ok' : i === r.stage ? 'gold' : 'outline')), h('span', { class: 'small muted' }, `Recall score ${pct(r.recallScore)} · retention ${pct(ret)} · failures ${r.failCount}`))),
      h('div', { class: 'row' }, r.status !== 'completed' ? btn('Start recall', { icon: 'brain', cls: r.b === 'upcoming' ? 'sm' : 'sm primary', onClick: () => recall(r) }) : null,
        btn('', { icon: 'calendar-cog', cls: 'sm icon ghost', title: 'Reschedule', onClick: () => resched(r) }),
        btn('', { icon: 'trash-2', cls: 'sm icon ghost', title: 'Remove from schedule', onClick: async () => { if (await confirmDialog({ title: 'Remove from revision schedule?', body: `${r.title} — its recall history will be deleted. Mastery evidence already recorded is kept.`, confirm: 'Remove', danger: true })) { await user.removeRevision(r.id); render({ query: { tab } }); } } }))));
  }
  async function recall(r) {
    const ch = await academic.getChapter(r.chapterId);
    const qs = academic.questionsOfChapter(r.chapterId).filter(q => q.autoCheck).slice(0, 50);
    const pick = qs.sort(() => Math.random() - 0.5).slice(0, Math.min(5, qs.length));
    // revision material from the source: must-study one-page revision boxes, keywords and memory triggers
    const summary = ch.sections.flatMap(s => s.nodes.filter(n => n.k === 'co' && ['priority', 'keywords', 'memory'].includes(n.ct)));
    const answers = {};
    modal((close) => {
      const box = h('div', {});
      const ta = h('textarea', { class: 'textarea', placeholder: 'Closed-book: write the key rules, formats, formulas and keywords of this chapter from memory…' });
      const reveal = h('div', { hidden: true, class: 'doc', style: { padding: 0, maxWidth: 'none', fontSize: '15px', maxHeight: '40vh', overflow: 'auto' } }, summary.length ? renderNodes(summary) : h('p', {}, 'This chapter has no one-page revision boxes in the source; compare with the chapter in the reader.'));
      const mcqs = h('div', { class: 'stack' }, pick.map((q, i) => h('div', { class: 'rubric' }, h('div', { class: 'small' }, h('b', {}, `${i + 1}. `), q.body.map(n => (n.x || []).map(x => typeof x === 'string' ? x : x.t).join('')).join(' ').slice(0, 400)), h('div', { class: 'row' }, q.options.map(o => h('button', { class: 'chip', onclick: (e) => { answers[q.id] = o.key; [...e.currentTarget.parentElement.children].forEach(c => c.classList.toggle('on', c === e.currentTarget)); } }, `(${o.key}) ${o.text.slice(0, 50)}`))))));
      let self = null;
      const selfSeg = h('div', { class: 'seg' }, [[0, 'Blank'], [0.25, 'Fragments'], [0.5, 'Half'], [0.75, 'Most'], [1, 'Complete']].map(([v2, l]) => h('button', { onclick: (e) => { self = v2; [...selfSeg.children].forEach(b => b.classList.toggle('on', b === e.currentTarget)); } }, l)));
      box.append(h('h2', {}, `Recall: ${r.title}`), h('p', { class: 'small muted' }, `Stage Day +${INTERVALS[r.stage]}. Step 1 — write from memory. Step 2 — answer ${pick.length} source MCQs (auto-checked). Step 3 — compare and rate your written recall.`),
        ta, h('div', { class: 'mt-2' }, pick.length ? mcqs : h('p', { class: 'small muted' }, 'No auto-checkable MCQs in this chapter; the recall is self-rated only.')),
        h('div', { class: 'row mt-2' }, btn('Compare with source revision boxes', { icon: 'eye', cls: 'sm', onClick: (e) => { reveal.hidden = false; e.currentTarget.remove(); refreshIcons(box); } })), reveal,
        h('div', { class: 'mt-2' }, h('div', { class: 'label-sm' }, 'Rate your written recall'), selfSeg),
        h('div', { class: 'foot' }, btn('Cancel', { cls: 'ghost', onClick: () => close() }), btn('Record recall', { cls: 'primary', onClick: async () => {
          if (self == null) return toast('Rate your written recall first', 'warn');
          let auto = null;
          if (pick.length) { let right = 0; for (const q of pick) { const ok = answers[q.id] === [].concat(q.answer)[0]; if (answers[q.id]) await user.recordAttempt({ questionId: q.id, kind: 'recall', choice: answers[q.id], correct: ok, marksAwarded: ok ? 1 : 0, maxMarks: 1, independent: true }); if (ok) right++; } auto = right / pick.length; }
          const score = auto == null ? self : (auto + self) / 2;
          const n = await user.recordRecall(r.id, score, t);
          close(); toast(score >= PASS_THRESHOLD ? `Recall passed (${pct(score)}). ${n.status === 'completed' ? 'Cycle complete!' : `Next: Day +${INTERVALS[n.stage]} on ${fmtKey(n.nextDue)}`}` : `Recall below ${PASS_THRESHOLD * 100}% (${pct(score)}) — reset to Day +1 (${fmtKey(n.nextDue)}).`, score >= PASS_THRESHOLD ? 'ok' : 'warn', 6000);
          render({ query: { tab } });
        } })));
      return box;
    }, { cls: 'lg', label: 'Recall' });
  }
  async function resched(r) {
    const input = h('input', { class: 'input', type: 'date', value: r.nextDue || t });
    modal((close) => h('div', {}, h('h2', {}, 'Reschedule recall'), h('p', { class: 'small muted' }, r.title), h('div', { class: 'field mt-2' }, h('label', {}, 'New due date'), input), h('div', { class: 'foot' }, btn('Cancel', { cls: 'ghost', onClick: () => close() }), btn('Save', { cls: 'primary', onClick: async () => { if (!/^\d{4}-\d{2}-\d{2}$/.test(input.value)) return toast('Choose a date', 'warn'); await user.rescheduleRevision(r.id, input.value); close(); render({ query: { tab } }); } }))), { label: 'Reschedule' });
  }
  async function addTopic() {
    const chs = academic.studyChapters(); const sel = h('select', { class: 'select' }, chs.map(c => h('option', { value: c.id }, `${c.id} — ${c.title}`)));
    const date = h('input', { class: 'input', type: 'date', value: t });
    modal((close) => h('div', {}, h('h2', {}, 'Add chapter to revision schedule'), h('div', { class: 'field mt-2' }, h('label', {}, 'Chapter'), sel), h('div', { class: 'field mt-2' }, h('label', {}, 'Date first learned'), date), h('p', { class: 'small muted mt-1' }, 'Adding a chapter that is already scheduled changes nothing — duplicates are never created.'),
      h('div', { class: 'foot' }, btn('Cancel', { cls: 'ghost', onClick: () => close() }), btn('Add', { cls: 'primary', onClick: async () => { await user.markLearned(sel.value, date.value || t); close(); toast('Scheduled', 'ok'); render({ query: {} }); } }))), { label: 'Add chapter' });
  }
  draw(); finish();
}
