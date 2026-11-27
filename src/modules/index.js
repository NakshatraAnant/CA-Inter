// Module registry: navigation metadata + lazily loaded route handlers.
export const MODULES = [
  { id: 'dashboard', section: 'Study', label: 'Dashboard', short: 'Home', icon: 'layout-dashboard', href: '/dashboard', match: /^\/dashboard/, mobile: true },
  { id: 'groups', section: 'Study', label: 'Groups & Subjects', icon: 'layers', href: '/groups', match: /^\/(groups|group|paper)/ },
  { id: 'library', section: 'Study', label: 'Learning Library', short: 'Library', icon: 'library-big', href: '/library', match: /^\/(library|read|learn)/, mobile: true },
  { id: 'questions', section: 'Practise', label: 'Question Bank', short: 'Questions', icon: 'list-checks', href: '/questions', match: /^\/(questions|question)/, mobile: true },
  { id: 'quiz', section: 'Practise', label: 'Quiz & Tests', icon: 'timer-reset', href: '/quiz', match: /^\/quiz/ },
  { id: 'mocks', section: 'Practise', label: 'Mock Examination Centre', short: 'Mocks', icon: 'file-clock', href: '/mocks', match: /^\/(mocks|mock|exam)/, mobile: true },
  { id: 'revision', section: 'Retain', label: 'Revision Planner', short: 'Revise', icon: 'calendar-clock', href: '/revision', match: /^\/revision/, badge: true, mobile: true },
  { id: 'mastery', section: 'Retain', label: 'Mastery Tracker', icon: 'gauge', href: '/mastery', match: /^\/mastery/ },
  { id: 'mistakes', section: 'Retain', label: 'Mistake Intelligence', icon: 'notebook-tabs', href: '/mistakes', match: /^\/mistakes/, badge: true },
  { id: 'formulas', section: 'Reference', label: 'Formula & Reference Library', icon: 'sigma', href: '/formulas', match: /^\/formulas/ },
  { id: 'notes', section: 'Reference', label: 'Bookmarks & Notes', icon: 'bookmark', href: '/notes', match: /^\/notes/ },
  { id: 'analytics', section: 'Measure', label: 'Performance Analytics', icon: 'chart-column-big', href: '/analytics', match: /^\/analytics/ },
  { id: 'settings', section: 'Measure', label: 'Settings & Data Backup', icon: 'settings-2', href: '/settings', match: /^\/(settings|audit)/ },
];

const lazy = (path, fn) => async (ctx) => { const m = await import(path); return m[fn](ctx); };
export function registerRoutes(r) {
  r.route('/dashboard', lazy('./dashboard.js', 'render'));
  r.route('/groups', lazy('./groups.js', 'renderGroups'));
  r.route('/group/:gid', lazy('./groups.js', 'renderGroup'));
  r.route('/paper/:pid', lazy('./groups.js', 'renderPaper'));
  r.route('/library', lazy('./library.js', 'render'));
  r.route('/read/:cid', lazy('./reader.js', 'render'));
  r.route('/learn/:cid', lazy('./learn.js', 'renderList'));
  r.route('/learn/:cid/:conceptId', lazy('./learn.js', 'renderConcept'));
  r.route('/questions', lazy('./questions.js', 'render'));
  r.route('/question/:id', lazy('./questions.js', 'renderOne'));
  r.route('/quiz', lazy('./quiz.js', 'renderBuilder'));
  r.route('/quiz/:id', lazy('./quiz.js', 'renderRun'));
  r.route('/quiz/:id/result', lazy('./quiz.js', 'renderResult'));
  r.route('/mocks', lazy('./mocks.js', 'renderCentre'));
  r.route('/mock/:id', lazy('./mocks.js', 'renderMock'));
  r.route('/exam/:id', lazy('./mocks.js', 'renderExam'));
  r.route('/exam/:id/result', lazy('./mocks.js', 'renderExamResult'));
  r.route('/revision', lazy('./revision.js', 'render'));
  r.route('/mastery', lazy('./mastery.js', 'render'));
  r.route('/mistakes', lazy('./mistakes.js', 'render'));
  r.route('/formulas', lazy('./formulas.js', 'render'));
  r.route('/notes', lazy('./notes.js', 'render'));
  r.route('/analytics', lazy('./analytics.js', 'render'));
  r.route('/settings', lazy('./settings.js', 'render'));
  r.route('/audit', lazy('./settings.js', 'renderAudit'));
  r.route('/search', lazy('./search-page.js', 'render'));
}
