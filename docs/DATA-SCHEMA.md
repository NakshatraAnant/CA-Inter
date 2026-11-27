# CA MASTERY data schema

## Academic database (generated and read-only)

`scripts/build-data.mjs` generates this into `data/academic/`. On the first run (and whenever `dataVersion` changes) it's imported into IndexedDB.

| File / store | Key | Contents |
|---|---|---|
| `catalog.json` → `meta.catalog` | — | Groups → papers (subjects) → chapter metadata, plus guides, mock list, source file info (pages, words, SHA-256) and `dataVersion`. |
| `chapters/<ID>.json` → `chapters` | `id` | Chapter or guide. `sections[]` each hold `nodes[]` (see Node types below). Also holds `meta`, `concepts[]`, `questionIds[]`, `words` and `worked`. |
| `questions.json` → `questions` | `id` (source ID, e.g. `AA-01-01`) | `group`, `paper`, `subject`, `chapterId`, `sectionId`, `title`, `heading`, `source`, `provenance`, `marks`, `difficulty`, `time`, `body[]`, `options[]`, `answer`, `solution[]`, `type`, `autoCheck`, `indexLocation`. |
| `mocks.json` → `mocks` | `MOCK-G1-1`, `MOCK-G2-6-3`, … | `rules` (parsed from the instructions, with `sourceText`), `sections[]` (MCQs with key, reason and explanation; descriptive questions with solution), `cases[]`, `chapterMap[]`, `paperNodes`, `solutionNodes`, `extras`. |
| `concepts.json` → `concepts` | `<chapter>-Cnn` | Five-level concept: section plus the node indices of Levels 1–5, and `checkpointPool`. |
| `formulas.json` → `formulas` | `<chapter>-Fn` | Verbatim rows from source tables that have a "Formula" column: `name`, `expression`, `columns`, `cells`, `category`, chapter and section links. |
| `glossary.json`, `keywords.json` | `id` | Appendix glossaries, chapter "ICAI KEYWORDS" boxes, and the Group I keyword bank. |
| `references.json` → `references` | key | `verification` (source registers), `verifyFlags` (inline red "Verify in ICAI module"), `studyPlans` (dated rows), `frameworks` (levels, mastery dimensions, quoted rule text). |
| `search.json` | — | Text per section, question and mock MCQ for the search worker. |
| `coverage-audit.json` | — | The extraction and reconciliation report. The Audit page shows it. |

### Node types

These are the render nodes inside `sections[].nodes`, `body` and `solution`.

| Node | Fields | Meaning |
|---|---|---|
| `p` | `x` | Paragraph |
| `h` | `l`, `x` | Heading |
| `li` | `lk` (`ol`/`ul`/`plain`), `lv`, `x` | List item |
| `tbl` | `hdr`, `rows[][]` | Table. Each cell is `{x, sp (colspan), vm (vertical merge), s (fill)}`. |
| `co` | `ct`, `lab`, `ti`, `body[]`, `lvl` | Callout, typed from the source label. `ct` is one of `level`, `concept`, `solution`, `trap`, `keywords`, `memory`, `caution`, `example`, `priority`, `tutor` or `box`. |
| `q` | `id` | Inline question reference |

Runs (`x`) are strings or `{t, b, i, u, c, v}`. `c` is a semantic colour taken from the source's colour language:

| `c` | Meaning |
|---|---|
| `kw` | Green keyword |
| `red` | Caution or verify |
| `blue` | Concept |
| `purple` | Memory |
| `orange` | Trap |
| `gold` | Priority |

`v` is `sup` or `sub`.

## User database (IndexedDB, schema v2)

| Store | Key | Indexes | Purpose |
|---|---|---|---|
| `settings` | `key` | — | Preferences and `x:*` values (last position, search history, practice sets, learnDone, levelMode). |
| `progress` | `chapterId#sectionId` | `chapterId` | Section visits and completion. This is reading progress only. |
| `attempts` | auto | `questionId`, `chapterId`, `at`, `kind` | Every answer: kind, choice, correct, marks, max, time, independent (hint-free), rubric. |
| `quizzes` | `QZ…` | `status`, `startedAt` | Quiz config, items, answers, flags, times, result. |
| `exams` | `EX-…` | `mockId`, `status` | Mock attempt: start/end, answers, review flags, optional choices, time per item, self-marking, result. |
| `revisions` | topic (chapter ID) | `nextDue`, `status` | Spaced-repetition record: stage, nextDue (local date key), history, failCount. |
| `mastery` | auto | `topicId`, `dimension`, `at` | Evidence items `{dimension, score 0..1, source, independent, day7Passed}`. |
| `mistakes` | auto | `questionId`, `status`, `chapterId`, `category` | Mistake log, retests and resolution. History is never deleted. |
| `notes` | auto | `target.chapterId`, `updatedAt` | Notes with tags and a `target` link (section, question or chapter). |
| `bookmarks` | `type:ref` | `type`, `chapterId` | Bookmarks for chapters, sections, questions and formulas. |
| `highlights` | auto | `chapterId` | User highlights (section, node index, text). |
| `sessions` | date key | `date` | Active study seconds per day and per paper. |

Migrations in `src/database/schema.js` are idempotent and all of them run in order on every upgrade. This also repairs a partially created older database.

## Backup format

```json
{ "format": "ca-mastery-backup", "backupVersion": 1, "schemaVersion": 2, "kind": "full|progress|notes",
  "createdAt": "ISO", "dataVersion": "…", "counts": {}, "checksum": "fnv1a(stores JSON)", "stores": { "<user store>": [ … ] } }
```

There are three restore modes:

- **merge**: adds new records. Exact duplicates are skipped. On a key conflict it keeps your current record. For auto-ID stores it adds the record under a new ID.
- **prefer-backup**: on a key conflict, the backup's record wins.
- **replace**: clears the stores contained in the backup, then restores it exactly.
