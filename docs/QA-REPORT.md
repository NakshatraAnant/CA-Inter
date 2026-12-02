# CA MASTERY: quality assurance report (26 Nov 2026, re-verified 2 Dec 2026)

## Re-verification on 2 Dec 2026 (after adding the remaining features)

- **New features checked in the browser:**
  - **Try again** on MCQ and descriptive cards: the retry is saved as a new attempt with `independent = false`.
  - **ICAI keyword identification** (AA-01-03): 12 chapter keywords listed, 3 auto-detected from the typed answer, coverage 0.25 stored and averaged into the writing evidence.
  - **Focus-session timer**: a 25-minute session counted down, was ended early and was logged; Analytics shows it.
  - **Dashboard**: the chapters goal and **upcoming tests** (the next unsat mock for each of the 6 papers).
  - **Mistake records** show previous attempts on the same question.
- **Automated tests:** 23 passed, 0 failed. Rebuilding the data from the DOCX files gives byte-identical questions, mocks, concepts, formulas and search files.
- **Smoke test:** 35 routes and all 143 chapters/guides opened with 0 JavaScript errors.
- **Journeys A–F:** all pass on the live app. E: a new tab resumed FM-07 section s3 at the saved scroll position.
- **Offline:** with the server stopped (connection refused), a hard reload ran from the service worker (213 cached files). Dashboard, reader, question, mock, formulas, analytics and search all worked with 0 errors.
- **Docs:** the README committed on 27 Nov had been truncated by a bad edit; it has been restored in full.
- Test data created during verification was cleared afterwards.

## 1. Automated tests: `npm test` (node:test)

**Result: 23 passed, 0 failed.**

| Suite | Tests | What is checked |
|---|---|---|
| `tests/academic/data.test.mjs` | 11 | Both sources recognised. Six papers present, P3 split into IT/GST and P6 into FM/SM. Every chapter-level TOC entry in both DOCX files is accessible. 993 questions (416 + 577) with unique IDs, all matched to the source indexes with no metadata differences, and all with solutions. MCQ keys are among their options. Every question is labelled AI-created. 12 mocks (3 + 9) have keys, solutions and choice rules, and each adds up to 100 marks. Paper 6 mocks have FM/SM sections. There are no broken references and 0 unassigned source blocks. Warnings are preserved, and reference data and frameworks are extracted. |
| `tests/engines/engines.test.mjs` | 7 | Date keys and rollovers. Revision cycle +1/+3/+7/+14 → complete, failure resets to +1, scheduling is idempotent. Mastery weights are 30/25/20/15/10, reading-only earns level 1 with a score of 0, and level 5+ needs retention evidence. Quiz filtering, seeded determinism and scoring from source keys. Exam choice rules (a third optional question is blocked), MCQ scoring and estimated totals. Mistake retest after +3 days, with history kept after resolution. Heatmap thresholds. |
| `tests/database/database.test.mjs` | 5 | Schema v2 stores and indexes. Migration v1 → v2 keeps data and fills in missing stores. Backup → clear → restore round-trip keeps relationships (mistake → attempt, note → section, revision schedule). Re-importing creates no duplicates. Validation rejects tampering, academic stores and future schemas. Merge never overwrites existing progress silently. |

The database tests found a real defect: migrations only ran for versions above the stored version, so a partially created database was never repaired. This is fixed in `src/database/db.js`, and every migration is now idempotent and always applied.

## 2. Extraction audit (`data/academic/coverage-audit.json`)

- **Questions:** 993 / 993 reconciled (G1 416/416, G2 577/577).
- **Mocks:** 12 / 12 reconciled (G1 3, G2 9).
- **Issues:** 0 errors, 0 warnings, 0 informational issues.
- **Coverage:** 0 unassigned source blocks.

## 3. User journeys

These ran in the live app at `http://localhost:4173/` using `tests/browser/journeys.js`.

| Journey | Result | Evidence |
|---|---|---|
| A: Dashboard → Group I → Advanced Accounting → Chapter → Read → Practice → Quiz → Results | **Pass** | Opened P1, then AA-04-U2 (AS 3). The section completion was written to IndexedDB and a practice card rendered. The chapter quiz started, was submitted, and the results page showed marks and explanations. |
| B: Dashboard → Group II → CMA → Chapter → Read → Solve → Record mistake → Schedule revision | **Pass** | Answered CMA-03-01 wrongly on purpose and it was detected against the source key. The mistake was logged as "application". The revision was scheduled for Day +1 (2026-11-27) and is visible in the planner. |
| C: Mock Centre → Select paper → Attempt → Submit → Review → Analyse weaknesses | **Pass** | Mock 4-1: answered 15 MCQs and Q1, then submitted. The analysis rendered and self-marking was saved, giving an estimated total of 15/100. Weak chapters were derived from the source chapter map. |
| D: Formula Library → Search formula → Open related chapter → Attempt related question | **Pass** | Searching "EOQ" found the formula in CMA Ch 0 and opened its source chapter. Related question CMA-00-01 was answered correctly. |
| E: Close browser → Reopen → Resume → Progress retained | **Pass** | Opened a new tab and closed the original. The dashboard showed "Resume learning", which reopened FM-07 section s3 at the saved scroll position. All 22 attempts were retained. |
| F: Export backup → Clear database → Restore → Confirm | **Pass** | Exported 12 progress, 22 attempts, 1 note, 2 mistakes, 2 revisions, 2 exams, 2 quizzes and 66 mastery-evidence records. After clearing, every store was 0. After restoring, every count matched and the integrity check was OK. |

## 4. Interactive checks (real clicks in the browser pane)

- **MCQ check:** choosing a wrong answer marks it incorrect with "source answer key is (c)". The solution is revealed, and the mistake is logged with a retest due 2026-11-29 (+3 days).
- **Descriptive self-assessment:** a score of 3/4 with a rubric produced solving, writing and speed evidence records.
- **Quick quiz:** 10 items, submitted, then results with chapter and difficulty charts.
- **Mock 6-1:**
  - Section A/B tabs work.
  - Choosing a third optional question is blocked with a message quoting the rule.
  - After a reload, the timer kept counting down and the answers and choices were kept.
  - Submitting shows the objective score and the remaining marks to self-mark. Saving Q1 = 9 updated the estimated total.
- **Revision:** a chapter was added with a learned date of 23 Nov and showed as overdue. Adding it again created no duplicate. A failed recall (0%) reset it to Day +1 (27 Nov).
- **Formula quiz and closed-book recall quiz:** reveal and comparison work.

## 5. Technical checks

- **Route smoke test:** 38 routes plus the formula and recall quizzes were loaded with an error listener attached. After fixing one bug in the five-level stepper, there are 0 JavaScript errors and 0 unhandled rejections.
- **Assets:** everything is local (Chart.js 4.4.7, Lucide 0.468.0, Inter, Source Serif 4, JetBrains Mono). There are no CDN or network dependencies.
- **Service worker:** registered at `service-worker.js?v=<precache version>` and holds 213 cached files.
- **Offline:** the local server process was stopped (`curl` showed the connection refused). A hard reload then booted the app from the service worker, and these all worked with no errors: dashboard, reader (SM-04), question bank (P5), mock (G1-3), formulas, analytics and full-text search ("materiality").
- **Responsive:** at 375 px there's no horizontal scroll. The sidebar becomes a drawer and a bottom navigation bar appears. The reader turns into one column with drawers for contents and tools, and the toolbars collapse to icons.
- **Persistence:** IndexedDB survives reloads and closing the tab (journeys E and F).

## 6. Known limitations (stated honestly)

- **Formulas use no KaTeX.** The sources contain no equation objects (0 OMML math runs), and every formula is Unicode text (√, ×, ÷, superscripts). Formulas are shown verbatim in a monospace style, because converting them to LaTeX would mean rewriting the source notation.
- **Some formula categories are empty.** Income Tax, GST, Corporate Laws and Strategic Management have no "Formula" tables in the sources, so their formula categories show 0 with an explanation. Their rules are still in the chapter tables in the reader.
- **Non-MCQ question types are derived.** The numerical, descriptive, short and case-based labels come from the question text. MCQ status depends on (a)–(d) options plus an explicit source answer key. Fifteen multi-mark questions whose (a)(b)(c) are sub-parts were correctly kept as descriptive.
- **Checkpoints are chapter-level.** The sources map questions to chapters, not to individual five-level concepts, so checkpoints use the chapter's question pool.
- **Some Group I weak-chapter analysis isn't possible.** The three Group I mocks have no chapter map in the source, so weak chapters can't be derived for them. The app says so instead of inventing a map.
- **Free-text answers are self-assessed.** Descriptive answers, recalls and formula recall are rated by the student against the source's model answers. JavaScript doesn't grade open-ended answers.
- **Thresholds are app-defined.** The mastery level thresholds and the 70% recall pass mark are set by CA MASTERY and documented in the app. They are not ICAI criteria.
- **Journey E used a tab, not a full browser.** It closed and reopened a tab in the in-app browser rather than quitting a whole browser application. IndexedDB persistence is per origin, so the result is the same.
