# Architecture

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | React 19, Vite 6, TypeScript, Tailwind 3 | Same UI stack as the export; fast builds |
| Backend | Hono 4 on Cloudflare Workers (workerd locally via `wrangler dev`) | One runtime for local and deployed code, no Node server needed |
| Database | Cloudflare D1 (SQLite) | Free tier, SQL, atomic batches |
| Files | Cloudflare R2 | Free tier, private bucket, streamed downloads |
| Documents | `pdfjs-dist` (text + page rendering), `mammoth` (DOCX) in the browser | Keeps large files out of the Worker; OCR only for scanned pages |
| AI | The signed-in user's Gemini / OpenAI / Grok / Claude key | No hidden paid dependency; keys encrypted with AES-GCM |
| Auth | Email + password (PBKDF2-SHA256, 150k iterations), server sessions, HttpOnly cookie or Bearer token | Works in Workers, no external provider needed |

## Repository layout

```
worker/
  index.ts              Hono app: middleware, mounts, error handling, SPA fallback
  lib.ts                D1 helpers, auth/session, access control, assessment state, safe payloads
  ai.ts                 Provider routing, key vault, OCR, grounding, error messages
  routes/auth.ts        register/login/logout/me/bootstrap/profile/notifications/invitations
  routes/classrooms.ts  classrooms, rooms, participants, invitations, classroom analytics
  routes/materials.ts   folders, uploads, downloads, shares, classroom material listing
  routes/learning.ts    books, sections, question bank, manual + AI questions
  routes/tests.ts       builder, publish/close/release, results, student attempt engine
  routes/tools.ts       tutor, coach, missions, SM-2 review, achievements, reminders, AI settings, OCR
  routes/admin.ts       platform overview, accounts, audit
  routes/seed.ts        guarded demo seeding
src/
  App.tsx               role-aware shell, navigation, notifications, routing
  ui.tsx                design-system components, toasts, formatters
  lib/                  api client, types, router context, async hook, document extraction
  pages/                auth, dashboard, classrooms, assessments, attempt, builder, materials,
                        library, tools, admin, settings, invite, achievement
migrations/0001_schema.sql
scripts/seed.mjs, scripts/smoke.mjs
```

## Data model

`users`, `sessions`, `profiles`, `classrooms`, `rooms`, `memberships`, `invitations`, `folders`,
`materials`, `material_shares`, `books`, `book_sections`, `questions`, `tests`, `test_questions`,
`attempts`, `attempt_answers`, `reviews`, `missions`, `achievements`, `reminders`, `ai_settings`,
`notifications`, `tutor_history`, `audit_log`.

Key relationships and rules:

- A classroom belongs to one owner (`classrooms.owner_id`); `memberships` is unique per
  `(classroom_id, user_id)` and carries the room and role.
- `material_shares` is the only path by which a file becomes visible to students; unique per
  `(material_id, classroom_id)`.
- `questions` are owned by a teacher (`owner_id`) and carry `status` (`draft|approved|rejected`).
  Only approved questions can join a test or be published.
- `tests` hold mode, schedule, duration, attempt limit, pass mark, reveal policy, review/shuffle/late
  entry; `test_questions` holds order and per-question marks.
- `attempts` are unique per `(test_id, student_id, attempt_number)`; `attempt_answers` is unique per
  `(attempt_id, question_id)` and stores server-computed correctness and awarded marks.

Indexes cover the hot paths: memberships by user, shares by classroom, sections by book/order,
attempts by student/test, review due dates, notifications by user.

## Assessment request flow (Demo/Test mode)

1. `GET /api/student/assessments` lists published tests for classrooms where the caller's membership
   role is `student`, with a server-computed phase (`draft|scheduled|live|closed`).
2. `POST /api/student/tests/:id/start` validates membership, phase, late-entry policy and attempt
   limit, then creates an attempt with `expires_at = min(now + duration, test.end_at)`.
3. The response contains `test` metadata, safe questions, saved choices, an empty feedback map and
   `remainingSeconds`. No answer key.
4. `POST /api/student/attempts/:id/answer` validates ownership, phase and expiry, validates the choice
   against the question's options, then upserts the answer with `is_correct` computed server-side.
   In test mode the response is `{ saved: true, feedback: null }`.
5. `POST /api/student/attempts/:id/submit` grades from stored answers (plus any answers in the body
   while the attempt is still inside its window), writes the score/counts/accuracy, seeds SM-2 review
   cards for missed questions, audits, and notifies the teacher. Repeated calls return the stored result.
6. `GET /api/student/attempts/:id/result` returns the summary always, and the question review only when
   `answersReleasable(test)` is true and `show_review` is set.

## Learning mode flow

Same attempt engine; `POST …/answer` returns `{ feedback: { correct, correctAnswer, explanation } }`
for the answered question (unless the policy is `never`). Reloading an attempt re-sends feedback only
for questions the student already answered, which reveals nothing new.

## Authorization matrix (enforced in code)

| Resource | Platform admin | Teacher (owner) | Student (member) |
| --- | --- | --- | --- |
| Classroom CRUD | no implicit access (must be owner) | yes | read own membership view |
| Participants/invitations | own classrooms only | yes | no |
| Material files | own files only | own files only | shared files of joined classrooms |
| Material share | own files → own classrooms | own files → own classrooms | no |
| Questions/tests builder | own records only | own records only | no (404) |
| Test attempt | no (owner instead) | preview/analytics only | own assigned attempts |
| Platform metrics/accounts | yes | 403 | 403 |

Platform administrators do not get automatic access to a teacher's private workspace: the brief asks
for no weakening of per-owner isolation, so admin tools are limited to account metadata, platform
counts and the audit log.

## Frontend structure

`App.tsx` parses `window.location.pathname`, renders public routes (invitation, shared achievement)
first, then the signed-in shell with a role-specific navigation. Pages fetch through `src/lib/api.ts`
and never hold answer data they were not given. The assessment runner keeps the timer locally for
display but always resubmits against the server expiry, and auto-submits when the server-provided
remaining time reaches zero.
