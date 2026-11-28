# Changelog

## 2.0.0 — continuation build

### Added
- React Native mobile client (`mobile/`, Expo SDK 58 / RN 0.88, TypeScript) for Android and iOS: secure
  token storage, role-based tabs, student assessment runner with server timer and answer-safe payloads,
  results and released review, spaced review, classroom list/detail with authenticated material
  downloads and invitations, teacher per-assessment results, and admin account management.
- Multi-role platform: platform admin, teacher, student, with server-enforced permissions.
- Classrooms with rooms, participants, room assignment, removal, archive/delete rules.
- Expiring, email-bound invitation links with accept/revoke and re-use protection.
- Personal materials library: nested folders, validated uploads (PDF/DOCX/TXT/MD, content sniffing),
  rename, move, search, inline preview, download, safe delete.
- Classroom material sharing with revocation that keeps the original file.
- Book import with page/section structure, OCR fallback for scanned PDFs, question generation grounded
  in a chosen section, question review/approve/reject/edit, custom questions, source references.
- Assessment builder: drafts, per-question marks, scheduling, duration, attempt limits, pass mark,
  answer-release policy, shuffle, late entry, teacher preview, publish, close, manual release.
- Student assessment engine with Learning Mode (immediate server feedback) and Demo/Test Mode (no
  answer or correctness data during the attempt), idempotent submission, expiry auto-grading.
- Result review governed by release policy, per-question statistics, not-attempted tracking.
- Student progress (accuracy, XP, topics, revision targets, due reviews) and teacher classroom
  analytics (per-student averages, per-test results, weakest questions).
- Study tools: whole-library tutor with citations, adaptive missions, SM-2 smart review, achievement
  sharing and revocation.
- Platform admin metrics, account role/status management, audit log.
- In-app notifications for invitations, shares, published tests, submissions, releases and reminders.
- Encrypted per-user AI provider key vault (AES-GCM) with connection testing and honest error states.
- Guarded demo seeding and a 34-check integration/security suite.

### Changed
- Replaced the private `@appdeploy/sdk` / `@appdeploy/client` runtime with Hono on Cloudflare Workers,
  D1, R2 and first-party session auth (PBKDF2-SHA256, HttpOnly cookie or Bearer token).
- Split the 1,802-line single-file frontend into routed pages, a typed API client and shared UI.

### Security fixes
- Removed premature answer-key exposure in question retrieval.
- Removed client-authoritative scoring; all grading is server-side.
- Added idempotent submission and a unique attempt constraint.
- Added role, ownership, membership, schedule, attempt-limit and attempt-ownership checks on every
  protected route.

### Fixed
- Attempt timer no longer auto-submits a fresh attempt on load: the remaining time is derived from the
  server payload until the countdown starts (web and mobile).
- Learning mode options are answerable: they lock only after feedback is shown, instead of being
  disabled from the first render (web and mobile).
- Students can start another attempt when the assessment allows it: the UI now separates resume,
  result and new-attempt actions instead of always reopening the last attempt.
- Reminder preferences now produce a real daily in-app nudge instead of depending on an unavailable
  cron binding.
- OCR/import checkpoints from the export were replaced by a batched, validated import path.
