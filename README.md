# Learnova — classrooms, materials and secure assessments

Learnova is a multi-role learning platform: a platform administrator, teachers who run their own
private classrooms, and students who only see what was shared with them. It is a complete, runnable
application (React + Vite web frontend, Hono backend on Cloudflare Workers, D1 database, R2 object
storage, plus a React Native app for Android and iOS in `mobile/`), built as the continuation of the
AppDeploy `learnova-j9i1rn` project.

> **About the original export.** `source/` is the untouched AppDeploy source export used for the audit.
> It imports `@appdeploy/sdk` and `@appdeploy/client`, which are private build-time packages (404 on the
> public npm registry), so that export cannot be installed or run outside AppDeploy. The runnable
> continuation lives at the repository root and ports the export's learner features (book import,
> AI question generation, XP, Smart review, Study Coach, achievements) onto an open, self-hostable stack.
> See `docs/AUDIT.md` for the full audit and gap list.

## Quick start (local, real database)

Requirements: Node 20+ (Node 22 recommended) and the repository on a non-C: drive.

```bash
npm install
npm run db:migrate      # create D1 tables in the local SQLite state
npm run worker          # Worker + built frontend on http://127.0.0.1:8787
# in a second terminal:
npm run seed            # optional demo accounts, classroom, book and assessments
npm run test            # 34 integration + security checks against the running Worker
```

To work on the UI with hot reload, run `npm run worker` in one terminal and `npm run dev` (Vite on
`127.0.0.1:5173`, proxying `/api` to 8787) in another. Rebuild with `npm run build` before using the
Worker-only preview.

All local state (D1 SQLite, R2 objects) lives in `.wrangler/state`, inside the project folder.

### Demo accounts (only after `npm run seed`)

| Account | Role | What it shows |
| --- | --- | --- |
| `admin@learnova.demo` | Platform admin | Platform metrics, account management, audit log |
| `teacher@learnova.demo` | Teacher | `Grade 10 — Mathematics`, materials, question bank, assessments, results |
| `teacher2@learnova.demo` | Teacher | An isolated classroom; cannot see teacher 1's data |
| `student@learnova.demo` | Student | Live Demo/Test assessment, Learning-mode practice, results, study tools |
| `student2@learnova.demo` | Student | Second student in the same classroom (isolation checks) |

Password for every demo account: `Learnova#2026`. The seeding endpoint is guarded by `SEED_TOKEN` and
`ALLOW_SEED`, and is disabled unless both are configured.

## What works end to end

- **Roles and isolation** — every API checks the session, the role and the resource owner/membership on
  the server. Teachers cannot read another teacher's classrooms, materials or assessments; students
  cannot read another student's attempt or result.
- **Classrooms and rooms** — create, rename, describe, archive; rooms inside a classroom; participants;
  expiring invitation links tied to the invited email; room assignment; removal.
- **Personal materials library** — nested folders (six levels), upload (PDF/DOCX/TXT/Markdown, 25 MB,
  content sniffing), rename, move, download, preview (PDF inline, text inline), delete, search, and
  per-owner isolation.
- **Classroom sharing** — share selected files with selected classrooms only; revoke without touching
  the original; students see only shared material.
- **Books and questions** — PDF/DOCX/TXT/Markdown import with page-level sections, OCR fallback for
  scanned PDFs through a configured provider, AI question generation grounded in a chosen section,
  review/approve/reject/edit/custom questions, source references.
- **Assessment builder** — draft, add approved questions, per-question marks, schedule (start/end,
  duration, attempts, pass mark), answer-release policy, shuffle, late entry, preview, publish, close,
  release answers, results and per-question difficulty.
- **Learning Mode** — each answer is graded on the server and feedback (correct/incorrect, correct
  answer, explanation) is returned immediately, subject to the release policy.
- **Demo/Test Mode** — answers are graded and stored server-side; the browser only ever receives the
  question text and options during the attempt. Summary and question review follow the release policy.
- **Results and progress** — server-calculated score, correct/wrong/unanswered, accuracy, pass mark,
  time taken, per-topic strengths, XP, revision targets, teacher analytics.
- **Study tools** — whole-library tutor with citations, adaptive mission plan (AI when configured,
  deterministic rules from real accuracy otherwise), SM-2 spaced review, shareable achievement links.
- **Platform admin** — usage metrics, account role/status management, audit trail.
- **Notifications** — in-app events for invitations, shares, published assessments, submissions,
  released answers and study reminders (daily nudge generated from the saved schedule).

## Mobile app (Android + iOS)

The `mobile/` folder is an Expo SDK 58 / React Native 0.88 TypeScript client that uses the same API and
server-side grading. It covers sign-in/registration, the student home, assessment runner with timer and
navigator, results and released review, study review cards, classroom list/detail with shared material
downloads, teacher results per assessment, classroom creation and invitations, admin account management,
and profile settings. Token storage uses the OS keystore, not AsyncStorage.

```bash
cd mobile && npm install && npx expo start    # press a for Android, i for iOS (macOS)
npx tsc --noEmit && npx expo export --platform android --platform ios
```

A built, self-contained Android APK (arm64, debug-signed, JS bundle embedded) is at
`mobile/artifacts/learnova-2.0.0-arm64-debug.apk`; `docs/MOBILE.md` documents the local build
(project-local JDK + `gradlew assembleDebug`), the Windows long-path caveat and the EAS/iOS paths.
Authoring steps (import/OCR, AI question generation, builder, sharing) stay on the web.

## Security model (assessment-critical)

1. `GET /api/student/tests/:id/start` returns a student-safe payload: `id, position, marks, type,
   chapter, prompt, options, difficulty`. No `answer`, `explanation`, correctness or grading metadata.
2. Answers are stored with server-computed correctness and are only returned after submission when the
   assessment's release policy allows it (`immediate`, `after_end`, `manual` via `POST /release`, or
   `never`).
3. Submission is idempotent: a second `POST /submit` returns the stored result and never creates a new
   attempt (enforced further by a unique `(test_id, student_id, attempt_number)` constraint).
4. Client-supplied scores, correctness flags and timings are ignored; the server recomputes from stored
   answers and its own clock.
5. Availability, late entry, attempt limits and expiry use the Worker's clock; expiry auto-grades saved
   answers. Expired or closed attempts reject further answers.
6. Every attempt route verifies the attempt belongs to the signed-in student; every classroom route
   verifies membership; every builder/material route verifies ownership.
7. Provider API keys are encrypted with AES-GCM using `AI_KEY_SECRET` and are never returned to the
   browser (only a provider label and the last four characters).

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server with `/api` proxy |
| `npm run build` | Production frontend build into `dist/` |
| `npm run worker` | `wrangler dev` on 127.0.0.1:8787 (Worker + built assets) |
| `npm run db:migrate` | Apply `migrations/0001_schema.sql` to the local D1 database |
| `npm run seed` | Seed demo data (requires the guarded seed token) |
| `npm test` / `npm run smoke` | Integration and security suite (server must be running) |
| `npm run typecheck` | TypeScript for frontend and Worker |
| `cd mobile && npx tsc --noEmit` | TypeScript for the React Native app |
| `cd mobile && npx expo export --platform android --platform ios` | Bundle the mobile app for both platforms |

## Documentation

- `docs/AUDIT.md` — audit of the exported app, gaps and what was built
- `docs/ARCHITECTURE.md` — stack, modules, data model, request flows
- `docs/DEPLOYMENT.md` — free deployment with Cloudflare Workers/D1/R2, limits and steps
- `docs/TESTING.md` — what the automated suite covers and what is not covered
- `docs/MOBILE.md` — the React Native app, its coverage and Android/iOS build paths
- `docs/ENVIRONMENT.md` — environment variables and secrets
- `docs/KNOWN_LIMITATIONS.md` — honest limits of this build
- `docs/CHANGELOG.md` — what changed

## Deployment status

Live on Freebuff Sites (Cloudflare Workers + D1 + R2, bindings `DB` and `FILES`):

- Production — <https://learnova-mqlxqa.freebuff.site>
- Preview — <https://learnova-mqlxqa-preview.freebuff.site>

Both environments are published and serving the build in `dist/`. The AppDeploy project `learnova-j9i1rn`
remains unavailable on the current account (`FREE_DEPLOYMENT_WINDOW_EXPIRED`, `deploy_app_allowed: false`),
so it is not used. Deployed sites start empty: the first registered account becomes the platform
administrator, and the demo accounts below only exist where `npm run seed` has been run against that
database. See `docs/DEPLOYMENT.md` for the deployment and verification steps.
#   L e a r N o v a  
 