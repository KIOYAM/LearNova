# Testing

## What was run in this session

```
npm run typecheck     # frontend tsconfig + worker tsconfig → clean
npm run build         # vite production build → success (dist/)
npx wrangler d1 execute learnova --local --file=migrations/0001_schema.sql
npm run seed          # demo data created locally
npm test              # 34 integration + security checks → 34 passed, 0 failed
```

The suite (`scripts/smoke.mjs`) talks to the real Worker over HTTP against the local D1/R2 instance, so
it exercises routing, SQL, storage and authorisation rather than mocks. It creates a fresh assessment
per run, which keeps it repeatable.

## Coverage (34 checks)

**Access control**
- seed route refuses an unauthenticated/tokenless call
- unauthenticated classroom list and profile update return 401
- teacher cannot open another teacher's assessment (404)
- teacher cannot read another teacher's classroom materials (403)
- student cannot open the builder payload (404)
- student cannot read another student's attempt (403)
- admin overview is 403 for a teacher and 200 for an admin
- an administrator cannot change their own role

**Assessment security**
- start payload in Demo/Test mode contains no `answer`, `explanation`, `correctAnswer`, `is_correct`
  or `marks_awarded` keys
- no feedback is returned while the test is in progress, including after reload
- invalid option index → 400
- client-supplied `score`/`correct` on submit are ignored
- duplicate submit returns `alreadySubmitted` with the same score and does not create a second attempt
- answers released only when the policy allows; `manual` hides them until `POST /release`
- scheduled assessment cannot be started before its start time (403)

**Learning mode**
- immediate feedback with `correct`, `correctAnswer`, `explanation`
- start payload still hides answers before the student answers

**Grading and analytics**
- score/correct/wrong/unanswered computed server-side (counts sum to the question count)
- student progress aggregates the submitted attempt and XP
- teacher results include the submission and per-question statistics

**Classrooms, materials, sharing**
- private material is 403 for another user, 200 for the owner
- share exposes it to a classroom member only; outsiders still 403
- revoking a share removes student access and keeps the file for the owner
- nested folders persist; a file can be moved into a child folder
- fake PDF content is rejected (415) even with a `.pdf` name and PDF mime type
- a valid text upload succeeds (201)

**Invitations**
- invitation requires the invited email (403 for a different account)
- the invited account accepts and immediately sees the classroom's assessments
- reuse or misuse of an accepted invitation is rejected

**AI boundaries**
- question generation without a provider key returns 409 with an actionable message
- tutor returns 409 without a key instead of inventing an answer; coach falls back to rule-based
  missions from real data

**Achievements**
- public share link is readable without auth, then returns 404 after revocation

## Browser pass (manual, after the suite)

Sign-in (wrong password, correct password), student dashboard, assessments list, starting and resuming a
learning attempt, per-answer feedback, submission, result review, study tools (tutor without a provider
key, smart review), classroom detail (overview/assessments), assessment builder and results, admin
overview and account list. This pass found and fixed three defects: an attempt that auto-submitted at
load, disabled learning-mode options, and no way to start a second allowed attempt.

## Not tested

- Real AI provider calls (no provider key was configured, and no key should be shared in chat).
- Real OCR of a scanned PDF (needs a Gemini/OpenAI key).
- Visual review on physical Android/iOS devices; layout was designed responsively but device-level
  testing is a separate step.
- Real email delivery (the app uses in-app notifications only).
- Concurrent submission races beyond the unique constraint and idempotent endpoint; no load testing.
- The full AppDeploy live site (its deployment window is expired; nothing was deployed).
