# CA MASTERY

A local-first learning management system for **CA Intermediate, January 2027**, Group I (Papers 1–3) and Group II (Papers 4–6). It's built from two source documents:

- `CA_Inter_Jan2027_Group1_Complete_Academic_Mastery_Encyclopedia.docx` (533 pages)
- `CA_Inter_Jan2027_Group2_Complete_Academic_Intelligence_Master_Knowledge_Library.docx` (1,067 pages)

It has no AI tutor, no external LLM or API, no cloud database and no login. After the first load, everything runs offline from IndexedDB and a service worker.

## Start

```powershell
cd ca-mastery
npm start
```

Then open **http://localhost:4173/**. The first visit imports the academic library (about 13 MB of JSON) into the browser's IndexedDB. This takes a few seconds and shows a progress bar.

To use a different port: `node server.mjs --port 5000`.

### Rebuild from the source documents (optional)

The generated data is already in `data/academic/`. To regenerate it:

```powershell
npm install
npm run build
```

`build` runs four steps:

1. `vendor`: copies Chart.js, Lucide and the fonts into `public/vendor`.
2. `extract`: unzips the DOCX files into `source/raw/`.
3. `build:data`: parses both DOCX files into `data/academic/**` and writes `coverage-audit.json`.
4. `precache`: writes the offline file list.

The DOCX files are read from `source/group1.docx` and `source/group2.docx`.

### Tests

```powershell
npm test
```

This runs 23 Node tests covering:

- **Academic reconciliation**: chapters, the 993 questions, the 12 mocks, references and omissions.
- **Engines**: revision, mastery, quiz, exam, mistakes, dates and analytics.
- **Database**: schema, migrations, and backup/restore round-trips via `fake-indexeddb`.

The user-journey tests run inside the real app. Open the app, then run this in the browser console:

```js
const j = await import('/tests/browser/journeys.js'); await j.runAll();   // journeys A, B, C, D, F
```

Journey E needs a real reload:

1. Run `j.journeyE_before()`.
2. Reload the tab.
3. Run `j.journeyE_after()`.

## What's inside

| Module | What it does |
|---|---|
| Dashboard | Group, paper and combined progress, today's rows from the source study plans, daily goals (study time, chapters, questions, revisions), upcoming tests (unfinished quizzes/mocks and the next unsat mock for each paper), due revisions and retests, performance indicators, resume position and weaknesses. Every figure comes from recorded data, and a new install shows onboarding instead. |
| Groups & Subjects | Exact chapter inventories, ABC/star/severity ratings from each chapter's rating table, prerequisites, marks history, search, sort and filters. |
| Learning Library + Reader | Three-panel reader: contents, one section at a time, and tools. Includes semantic callouts, five-level tabs, tables with merged cells, highlights, bookmarks, notes, chapter/document/all-paper search, resume, focus mode, and font, line-height, width and theme controls. |
| Five-level learning | One concept at a time through the source's Levels 1–5. Checkpoints use the chapter's source MCQs (with retry), followed by a closed-book recall (self-rated). |
| Question Bank | All 993 indexed questions with 10 filters and 7 views, including chapter sets and saved custom sets. Each question has an attempt history and a **Try again** retry (retries are recorded as not hint-free). Descriptive self-assessment includes **missing ICAI keyword identification** from the chapter's source keyword boxes, which feeds the answer-writing mastery dimension. |
| Quiz & Tests | 10 modes, configurable count, marks, difficulty, type, time and feedback. Includes a palette, mark-for-review, a countdown, autosave and full results. |
| Mock Examination Centre | 12 papers with source instructions and rules, a timed full-screen simulator, enforcement of the optional-question rule and FM/SM sections for Paper 6. Results show estimated self-marking, section analysis, time per question and weak chapters (from the source chapter maps). |
| Revision Planner | Day +1, +3, +7 and +14 recalls. A failed recall resets to Day +1. Dates use local calendar keys. Manual rescheduling is supported, and there are no duplicates. |
| Mastery Tracker | Separate Group I and Group II frameworks with weights of 30/25/20/15/10 and evidence history. Reading never earns mastery. |
| Mistake Intelligence | Six error categories, a retest after 3 days, previous attempts per question, repeats, chapter analysis, and wrong-question practice. History is never erased. |
| Formula & Reference Library | 353 formula rows copied verbatim, plus the glossary, ICAI keywords, verification registers and study plans. Supports hide-and-reveal, quick reference and formula quizzes. |
| Bookmarks & Notes | Bookmark chapters, sections, questions and formulas. Notes support tags and search, and each note links back to where it came from. |
| Performance Analytics | Trends, group and paper comparison, a chapter heatmap with configurable thresholds, question, error and mastery charts, and focus-session totals. |
| Study timer | Top-bar timer: passive active-time tracking (pause/resume) plus explicit 25/50/90-minute focus sessions, logged locally. |
| Settings & Data Backup | Full, progress-only and notes backups. Restore shows a preview and lets you merge, prefer the backup, or replace (with confirmation). Also covers the integrity check, audit export, theme, goals and thresholds. |

## Backups

Your progress lives only in this browser's IndexedDB, so export a backup regularly.

1. Go to **Settings → Local data & backup**.
2. Choose **Full backup**. This downloads `ca-mastery-full-backup-YYYY-MM-DD.json`.
3. To restore, choose **Restore from backup…** and pick the file.

Before anything is written, the restore validates the format, schema version and checksum, then shows a preview with new, duplicate and conflicting records. Merge is the default and never overwrites your existing records. Replace asks for an extra confirmation.

Academic content can't be imported through a backup. It's read-only and rebuilt only from the source documents.

## Project layout

```
ca-mastery/
  index.html, server.mjs, service-worker.js, precache.json
  src/app/          bootstrap (shell, search palette, shortcuts, study timer), router, state, ui toolkit
  src/database/     db.js (IndexedDB layer), schema.js (versioned, idempotent migrations)
  src/engines/      dates, revision, mastery, quiz, exam, mistake, analytics (pure, unit-tested)
  src/services/     academic (import + read), user (progress/evidence/mistakes/notes…), stats, search (+worker), backup
  src/components/   content renderer, question card, charts
  src/modules/      one file per navigation module
  src/styles/       tokens, base, layout, components, academic, responsive
  data/academic/    generated database: catalog, chapters/*.json, questions, mocks, concepts, formulas, glossary, keywords, references, search, coverage-audit.json
  scripts/          parse-docx, extract-docx, build-data (+lib), build-precache, copy-vendor, inspect
  tests/            academic/, engines/, database/ (node:test) and browser/journeys.js
  docs/             DATA-SCHEMA.md, QA-REPORT.md
  source/           the two DOCX sources (source/raw/ is generated by `npm run extract`)
```

See `docs/DATA-SCHEMA.md` for the data model and `docs/QA-REPORT.md` for the verified test evidence.
