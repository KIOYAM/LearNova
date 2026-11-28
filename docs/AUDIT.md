# Audit of the exported Learnova app (Phase 1)

## What the export contained

`source/` is the AppDeploy export (`build_manifest/` records app `learnova-j9i1rn`, source version
`1794845516733`, build `2bb2bb46…`). Its complete source is:

- `source/src/App.tsx` (1,802 lines) — one single-page learner workspace, screens: Overview, My library,
  Practice, Analytics, AI Tutor, Study Coach, Smart review, Settings.
- `source/backend/index.ts` (689 lines) — AppDeploy router with 30 endpoints, per-user tables
  (`u_<userId>_books`, `…_questions`, `…_attempts`, `…_reviews`, `…_missions`, …), encrypted
  per-user AI key vault, OCR batching, checkpointed book import, generated questions, attempts,
  tutor, coach, reviews, missions, public achievements, reminders.
- `source/backend/realtime*.ts`, `source/tests/tests.json`, Tailwind config, Vite config, `cron.json`.

## Architecture of the export

- React 19 + Vite SPA (no router; screen state in one component), Tailwind, `pdfjs-dist`, `mammoth`.
- Backend: `@appdeploy/sdk` router on AppDeploy's runtime, DB tables per user, `storage`, `secrets`,
  `ai` (managed AI) and `notifications` bindings.
- Authentication: AppDeploy OAuth redirect (`auth.signInWithRedirect()`), browser session managed by
  the platform client.
- No tests beyond a hand-written `tests/tests.json` scenario list; no unit or API tests.

## Findings

| # | Finding | Severity | Status in this build |
| --- | --- | --- | --- |
| 1 | `GET /api/books/:bookId/questions` returned every question including `answer` and `explanation` to the learner who requested a practice set — the "premature answer exposure" noted in the brief. | Critical | Redesigned: student assessment payloads exclude answer fields; correctness only after release. Covered by the smoke suite. |
| 2 | Grading trusted the client: `App.tsx` computed `correct`/`accuracy` and sent them; `POST /api/attempts` accepted `total`, `correct`, `accuracy` from the body (only recomputing its own copy implicitly). | Critical | Removed. The server computes score, counts, accuracy and marks from stored answers. Client-supplied scores are ignored (tested). |
| 3 | No classroom, room, membership, invitation, sharing or teacher/student role model existed at all — only per-user personal data. | High | Implemented (classrooms, rooms, memberships, invitations, shares, three roles). |
| 4 | No assessment scheduling, availability, attempt limit or mode distinction (Learning vs Demo/Test). | High | Implemented, server-enforced, including late entry and expiry auto-grading. |
| 5 | No idempotent submission; a retried submit could create duplicate attempts. | High | `POST /submit` is idempotent and a unique constraint prevents duplicate attempt numbers (tested). |
| 6 | Practice attempts were saved but had no per-question correctness record, so review analytics could not be recomputed or audited. | Medium | `attempt_answers` stores the choice, server-computed correctness and awarded marks. |
| 7 | The export cannot be installed or built outside AppDeploy: `@appdeploy/sdk` / `@appdeploy/client` are not published to npm (404). | Blocker | Replaced with an open stack that runs locally and deploys free; the export is preserved untouched. |
| 8 | OCR, question generation and tutoring depended on AppDeploy managed AI with no provider configuration in the project. | Medium | Reimplemented with the user's own Gemini/OpenAI/Grok/Claude key, encrypted at rest; features explain the missing key instead of failing silently. |
| 9 | Reminder preferences were saved but delivery relied on an AppDeploy cron binding that does not exist here. | Low | In-app daily nudge generated from the saved schedule on workspace load. |
| 10 | `App.tsx` mixed transport, business logic, state and rendering in one 1,800-line file. | Medium | Split into routed pages, a typed API client and a shared UI layer. |

## What was preserved

Book import with page/section structure, OCR for scanned PDFs, AI question generation with
deduplication and source references, the question bank, server-side attempts, analytics, XP, Smart
review (SM-2), Study Coach missions, whole-library AI Tutor, achievements with public share links,
reminder preferences, the learner profile and the visual language (indigo/paper palette, serif
display headings, card-based layout).

## Not ported

AppDeploy-managed AI (no equivalent free managed key exists), the AppDeploy push-notification runtime,
and the AppDeploy auth redirect (replaced by email/password sessions with PBKDF2 + HttpOnly cookies).
