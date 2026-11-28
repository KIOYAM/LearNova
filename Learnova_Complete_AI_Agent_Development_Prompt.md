# Learnova — Complete AI Agent Development Prompt

## 1. Your role and mission

You are a senior full-stack product engineer, solution architect, UI/UX designer, security engineer, QA engineer, and AppDeploy implementation agent.

Your task is to continue developing **Learnova**, an existing learning-management and assessment application. Build a complete, reliable, responsive, production-ready application—not just a visual prototype.

### Non-negotiable project instructions

1. **Use AppDeploy as the development and deployment platform.**
2. Continue in the existing Learnova application. Do not create a duplicate or replacement app.
3. Existing application identifier: `learnova-j9i1rn`.
4. Existing live URL: `https://learnova-j9i1rn.v2.appdeploy.ai/`.
5. Inspect the current source code, database, backend routes, authentication, UI, and existing features before changing anything.
6. Preserve all working existing functionality. Extend and improve it; do not casually remove, rename, or break features.
7. Implement real functionality, backend connections, persistence, validation, and working controls. A screen containing decorative buttons or static sample data is not an implementation.
8. Do not expose answer keys or other restricted assessment data to the browser before the learner is allowed to see them.
9. Do not claim that a feature is implemented, tested, or deployed unless you have actually verified it.
10. If AppDeploy deployment access is unavailable, do not pretend deployment succeeded. Complete any work that can legitimately be done, report the exact blocker, and clearly distinguish prepared code from deployed code.

---

## 2. Product vision

Learnova is a multi-role learning and assessment platform. It allows an owner/platform administrator to manage the platform, application users such as teachers or organization administrators to manage their own classes and learning materials, and invited students to access their assigned classrooms, study materials, and assessments.

The application must support the complete workflow:

1. An application user creates classes/classrooms and rooms.
2. The application user uploads and organizes PDFs and learning materials in their personal material library.
3. The application user selects specific materials/books and shares them with a selected classroom.
4. Students invited to that classroom can access only the materials and assessments assigned to them.
5. The application user creates or generates tests from the selected materials and configures availability and start times.
6. Students take assessments in Learning Mode or Demo/Test Mode, depending on the assessment configuration.
7. The backend grades submissions securely and records results.
8. Application users and authorized administrators can review learner progress, scores, analytics, and activity.

The experience should be simple enough for students while giving teachers and administrators meaningful control.

---

## 3. Roles, permissions, and dashboards

Implement role-based access control on both the frontend and backend. Hiding a menu item is not sufficient security: every protected API and data operation must verify the authenticated user and their role/ownership.

### 3.1 Platform Admin

The Platform Admin is the platform owner.

Expected capabilities:
- Access a dedicated Platform Admin dashboard.
- View and manage application users and student accounts, subject to the platform's authorization rules.
- View platform-level usage and operational analytics.
- Manage or moderate platform-level resources and configuration.
- Review system health, errors, and relevant audit activity.
- Manage role assignments and account status where authorized.
- Access only the administrative functions intended for this role.

Do not give ordinary application users platform-wide access.

### 3.2 Application User — Teacher / Organization Admin

Each application user must have a separate, private workspace.

Expected capabilities:
- Access a dedicated application-user dashboard.
- Create, edit, rename, archive, and manage their own classrooms/classes.
- Create and manage rooms within their own workspace/classrooms.
- Invite students or participants to a classroom.
- View and manage their own invited participants.
- Upload PDFs and supported learning documents.
- Organize personal materials into folders and nested folders.
- Rename, move, download, and delete their own materials, with confirmation and safe handling.
- Share selected books/materials with specific classrooms.
- Configure which material is available to each classroom.
- Create tests manually or generate them from selected learning materials.
- Configure assessment mode, schedule, start time, end time, duration, availability, and participant eligibility.
- View classroom-level and student-level results and analytics for their own classes.
- Review submissions and question-level performance.
- Use existing AI Tutor, Study Coach, Smart Review, and other learning tools where authorized.

An application user must not access another application user's private materials, classrooms, students, tests, or results unless an explicit authorized sharing/administrative rule permits it.

### 3.3 Student User

Students are invited by an application user or added through an authorized enrollment flow.

Expected capabilities:
- Access a dedicated student dashboard.
- See only classrooms they are enrolled in or invited to.
- See only materials shared with those classrooms.
- See only assessments assigned to them and currently available to them.
- Take tests according to the configured mode and schedule.
- View their own results and permitted feedback.
- Use available learning support features.
- Never access another student's private information, submissions, or results.

### 3.4 Role and permission matrix

Create and enforce a clear permission matrix. At minimum:

| Resource / action | Platform Admin | Application User | Student |
|---|---|---|---|
| Platform management | Authorized access | No | No |
| Own classrooms | Administrative access as authorized | Create/manage own | View enrolled classrooms |
| Other users' private classrooms | Only where explicitly authorized | No | No |
| Personal materials | Administrative access only where authorized | Own materials | Shared materials only |
| Invite students | Administrative access as authorized | Own classrooms | No |
| Create tests | Administrative access as authorized | Own classrooms | No |
| Take assigned tests | No ordinary learner access | Preview/manage as authorized | Assigned tests only |
| View all platform analytics | Yes | No | No |
| View own classroom analytics | Authorized | Yes | Own results only |

Adapt this matrix to the existing authorization model without weakening security.

---

## 4. Classroom, class, and room management

Build a complete classroom management module.

### Required functionality
- Create a classroom with a name and optional description.
- Edit and rename a classroom.
- Archive or delete a classroom safely, with confirmation and appropriate dependency handling.
- Create, edit, rename, and manage rooms within a classroom where the product model requires rooms.
- Display classroom cards or a clear classroom list.
- Show enrolled/invited participants.
- Invite students using the supported invitation mechanism.
- Show invitation status, such as pending, accepted, or expired, when available.
- Allow authorized removal of a participant.
- Prevent unauthorized users from joining or viewing a private classroom.
- Keep classroom data scoped to its owner/organization.

### Example
A teacher creates:
- Classroom: `Grade 10 — Mathematics`
- Room: `Algebra Group`
- Room: `Geometry Group`

The teacher invites the relevant students to the classroom. A student in Algebra Group should not automatically gain access to unrelated private classrooms or materials.

---

## 5. Personal materials library and file management

Each application user needs a private materials page.

### Supported content
- PDF books and documents.
- DOCX documents where supported by the existing application.
- Other formats only where the current platform can safely process and preview them.

### Required functionality
- Upload files with progress and clear success/error feedback.
- Validate file type, size, and upload permissions on the server.
- Store files in secure storage, not in publicly accessible paths by default.
- Display file name, type, size, upload date, and relevant processing status.
- Create folders and nested folders.
- Rename and move files/folders.
- Download owned files.
- Delete files/folders safely, with confirmation and dependency checks.
- Search and filter materials.
- Open or preview supported PDFs/documents.
- Show extraction/OCR status and useful error messages.
- Handle duplicate uploads and interrupted uploads gracefully.
- Ensure each user can access only their own private materials unless a material is explicitly shared.

### Example folder structure

```text
My Materials/
├── Mathematics/
│   ├── Algebra/
│   │   ├── Algebra_Basics.pdf
│   │   └── Practice_Questions.pdf
│   └── Geometry/
│       └── Geometry_Notes.pdf
├── Science/
│   ├── Physics/
│   └── Chemistry/
└── English/
    └── Grammar.pdf
```

Folder nesting must be real persisted data, not just a visual indentation.

---

## 6. Share books and materials with classrooms

Allow an application user to share selected materials with specific classrooms.

### Required workflow
1. The application user opens their personal materials library.
2. Selects one or more books/PDFs.
3. Chooses the target classroom or classrooms.
4. Confirms the share action.
5. The selected materials appear in the appropriate classroom's Materials section.
6. Only authorized participants of those classrooms can access the shared materials.
7. The owner can remove or revoke classroom access without deleting the original personal file.

### Important rules
- Sharing a material must not make the user's entire library public.
- Sharing with Classroom A must not expose the material to Classroom B.
- Students must not be able to browse the teacher's complete private library.
- Keep a clear distinction between the original file and its classroom share/assignment.
- Track who shared the material, with which classroom, and when, where audit tracking is available.

### Example
A teacher selects `Algebra_Basics.pdf` and shares it with `Grade 10 — Mathematics`. Students enrolled in that classroom can see the PDF under the classroom's Materials tab. Students outside that classroom cannot access it.

---

## 7. Material processing, OCR, and question extraction

Preserve and improve the existing PDF/DOCX import and question-generation capabilities.

### Required processing pipeline
1. Upload and validate the source file.
2. Extract text from digitally readable PDFs and supported documents.
3. Use OCR for scanned/image-based PDFs where supported.
4. Preserve page references and source context when possible.
5. Detect headings, sections, topics, and useful learning concepts.
6. Allow the user to review extracted content and processing errors.
7. Generate questions from the selected source material.
8. Associate generated questions with the source book, section, and page where possible.
9. Let the application user review, edit, approve, reject, or regenerate questions before publishing them to a classroom test.
10. Store source references so users can understand where a question came from.

### Question creation methods
Support both:
- **Extracted/prebuilt questions:** questions found in the source material or imported from an existing question set.
- **Generated/custom questions:** questions generated by AI or authored/edited manually by the application user.

The user must be able to combine approved questions from both methods into a test.

### Question types
Support existing question types and extend carefully where appropriate:
- Multiple choice.
- True/false.
- Short answer, if supported by the grading design.
- Other existing types already implemented in Learnova.

For every question, define the expected answer format, validation rules, explanation, and grading behavior. Do not silently treat unsupported question types as automatically gradable.

### AI generation quality
- Questions must be grounded in the selected material.
- Avoid hallucinated facts or answers that contradict the source.
- Include plausible distractors for multiple-choice questions.
- Avoid duplicate or near-duplicate questions.
- Match requested difficulty and topic coverage.
- Provide a review step before a generated test becomes available to students.
- Preserve source attribution/page references when possible.

---

## 8. Test and assessment builder

Build a full assessment creation and configuration workflow for application users.

### Required capabilities
- Create a test manually.
- Generate a test from one or more selected books/materials.
- Add questions from extracted/prebuilt question banks.
- Add AI-generated questions.
- Add custom questions.
- Edit question wording, options, correct answer, explanation, marks, and difficulty.
- Reorder questions.
- Remove questions.
- Set total marks and per-question marks.
- Set pass mark where relevant.
- Preview the assessment as a student would see it, without exposing protected answer data to a real student session.
- Save as draft.
- Publish to selected classroom(s).
- Edit or withdraw a published test subject to attempt-history rules.
- Configure assessment availability and schedule.
- View the test's status: draft, scheduled, available, closed, or archived.

### Scheduling and availability
Allow authorized users to configure:
- Target classroom.
- Eligible participants or groups, if supported.
- Start date and time.
- End date and time.
- Duration/time limit.
- Attempt limit.
- Whether late entry is allowed.
- Whether students can resume an interrupted attempt, according to policy.
- Whether results/feedback are shown immediately or only after submission/teacher release.
- Assessment mode: Learning Mode or Demo/Test Mode.

Use the server's trusted time for schedule enforcement. Do not rely on a student's device clock.

### Example
A teacher creates `Algebra Unit Test 1` from `Algebra_Basics.pdf`:
- Classroom: `Grade 10 — Mathematics`
- Mode: `Demo/Test Mode`
- Start: 10:00 AM
- End: 11:00 AM
- Duration: 45 minutes
- Attempts: 1

Only eligible students in that classroom can start the test during the permitted time window.

---

## 9. Assessment modes and exact behavior

There must be two distinct assessment experiences.

### 9.1 Learning Mode

Purpose: practice and immediate learning feedback.

Required behavior:
- When a student answers a question, evaluate the answer using the trusted backend or a secure grading mechanism.
- Show immediate feedback after the answer is submitted.
- Correct answer: show a clear green success state.
- Incorrect answer: show a clear red error state.
- When incorrect, show the correct answer and a helpful explanation, according to the assessment's feedback policy.
- Allow the learner to continue to the next question.
- Track practice progress and relevant analytics.
- Ensure the displayed answer/explanation is only returned when the mode and policy allow it.

Example:
Question: `What is 5 × 6?`
Options: `20`, `30`, `35`, `40`
Student chooses `20`.
Expected feedback: red incorrect state, correct answer `30`, explanation: `5 groups of 6 equals 30.`

### 9.2 Demo/Test Mode

Purpose: simulate a formal assessment without revealing answers during the attempt.

Required behavior:
- Do not reveal whether an answer is correct or incorrect while the test is in progress.
- Do not reveal the correct answer, explanation, answer key, or hidden grading metadata before submission and before the configured release condition.
- The student can navigate questions according to the test policy.
- Save progress safely where allowed.
- Enforce time limit, attempt limit, schedule, and eligibility on the server.
- Submit the test once, using an idempotent submission mechanism.
- Grade the test on the backend.
- After final submission, display the permitted result summary:
  - Total score.
  - Correct answer count.
  - Wrong answer count.
  - Unanswered count, if relevant.
  - Accuracy percentage.
  - Time taken, if available.
- Show a question-by-question review after submission only if the assessment configuration permits it.
- In the review, show the student's answer, correct answer, and explanation only when authorized by the feedback policy.
- If answers are configured to be released later, show only the score or submission confirmation until release.

Example:
A 20-question test is submitted. The result page may show:
- Score: 15/20
- Correct: 15
- Incorrect: 4
- Unanswered: 1
- Accuracy: 75%

The actual figures must be calculated from the saved backend result, not hardcoded.

### 9.3 Mode comparison

| Behavior | Learning Mode | Demo/Test Mode |
|---|---|---|
| Immediate correct/wrong feedback | Yes | No |
| Reveal correct answer during attempt | According to practice policy; normally yes after answering | Never |
| Reveal explanation during attempt | According to practice policy | Never |
| Final score | Yes | Yes |
| Question-by-question review | Yes | After submission and only if allowed |
| Server-side grading | Required | Required |
| Schedule/attempt enforcement | Apply configured rules | Strictly enforce |

---

## 10. Critical assessment security requirements

This is a high-priority security requirement.

### Never expose answer keys before authorized release

Inspect every API response, frontend data model, state store, browser network response, cache, and persisted client object used by assessments.

Do not send any of the following to a student browser before the configured release point:
- Correct answer values.
- Answer-key fields.
- Hidden correct-option identifiers.
- Grading rules that disclose the answer.
- Explanations that reveal the answer.
- Private teacher notes.
- Internal scoring metadata that can be used to infer the answer.

A frontend component hiding the answer is not security.

### Secure architecture
- Keep answer keys and grading logic on the server.
- Provide a student-safe question payload containing only the question and permitted options/media.
- Grade submitted answers on the backend.
- Return only the feedback fields allowed for that mode and stage.
- For Demo/Test Mode, do not return per-question correctness during the attempt.
- After submission, enforce the configured result/answer-release policy before returning detailed review.
- Verify the authenticated user, role, classroom membership, assessment assignment, schedule, and attempt ownership on every relevant endpoint.
- Prevent users from changing another user's attempt ID or accessing another student's result.
- Validate all submitted question IDs and answer formats against the actual assessment.
- Ignore client-supplied scores, correctness flags, marks, or timing claims as authoritative.
- Use server-side time and stored attempt state.
- Protect against duplicate submissions and replay.
- Use transactions or equivalent consistency controls when saving attempts and scores.
- Log security-relevant actions without logging passwords, secrets, or unnecessary sensitive data.

### Specific existing issue to investigate
The current application has an apparent risk where a question API may return an `answer` field to the frontend before submission. Inspect this path and every related endpoint. Remove or redesign any premature answer exposure. Do not assume the issue is fixed until you verify actual API responses in both modes.

### Security test cases
1. A student cannot retrieve the answer key from the initial test API response.
2. A student cannot discover answers through browser developer tools or client-side state.
3. A student in Demo/Test Mode cannot see correctness or explanations before submission.
4. A student cannot submit an attempt belonging to another student.
5. A student outside the assigned classroom cannot access the test.
6. An application user cannot access another user's private test or materials.
7. A student cannot change the score by editing a request payload.
8. Repeated submission does not create duplicate attempts or change a finalized score.
9. A test cannot be started before its server-enforced start time or after its end time.
10. A user cannot bypass an attempt limit by creating a new client session.

---

## 11. Results, analytics, and progress tracking

Preserve and extend the existing analytics system.

### Student analytics
- Tests attempted and completed.
- Scores and accuracy.
- Topic-wise strengths and weaknesses.
- Progress over time.
- Learning activity and practice history.
- XP or achievement progress, if already supported.
- Recommended revision topics based on actual performance.

### Application-user analytics
- Classroom performance overview.
- Student participation and completion.
- Test-wise average and score distribution.
- Question-wise difficulty/performance.
- Topic-wise performance.
- Students who have not attempted or completed an assessment.
- Individual student progress within the teacher's own classroom.
- Export/report capability only if supported securely and useful.

### Platform Admin analytics
- Platform-level usage and activity.
- User/account summaries.
- System-level metrics and operational status.
- Access only through authorized administrative endpoints.

All analytics must use real persisted data. Do not present fabricated metrics as real. Clearly label empty states and sample/demo data.

---

## 12. Preserve and integrate existing Learnova features

Before implementation, inventory the current app and identify all existing screens, components, API routes, database tables, and features. Preserve and regression-test the following existing capabilities wherever they are present:

- PDF and DOCX upload/import.
- Book/document extraction.
- OCR for scanned documents, if already available.
- AI question generation.
- Existing question bank and question editing.
- Server-side grading and attempt records.
- Analytics.
- XP and progress systems.
- AI Tutor.
- Study Coach.
- Smart Review.
- Learner profile and dashboard.
- Existing authentication and user-specific data.
- Existing mobile-responsive layouts.
- Any other working Learnova functionality discovered during the audit.

Do not build duplicate modules when a working module can be extended. Reuse existing data structures and services when appropriate, and migrate data safely if schema changes are necessary.

---

## 13. UI/UX and visual design requirements

Create a polished, consistent, professional learning platform. The UI must be functional, clear, accessible, and responsive—not merely attractive.

### Design principles
- Modern education/SaaS visual language.
- Clear typography and readable text hierarchy.
- Consistent spacing, alignment, colors, borders, and component styles.
- Clear navigation for each role.
- Distinct but consistent dashboards for Platform Admin, Application User, and Student.
- Strong empty states with helpful next actions.
- Useful loading, success, error, and disabled states.
- Confirmation for destructive actions.
- Helpful validation messages near the relevant controls.
- Avoid overcrowded screens and excessive decorative elements.
- Maintain visual consistency across desktop, tablet, and mobile.

### Required application areas
- Authentication and onboarding.
- Platform Admin dashboard.
- Application User dashboard.
- Student dashboard.
- Classroom list and classroom detail.
- Room management.
- Participants/invitations.
- Personal materials library.
- Folder and nested-folder navigation.
- Material preview/details.
- Classroom shared materials.
- Test builder.
- Test scheduling/configuration.
- Student assessment experience.
- Result and question review.
- Analytics.
- AI Tutor, Study Coach, Smart Review, and existing learning screens.

### Responsive behavior
- Mobile-first usability for student assessment screens.
- No horizontal overflow on common mobile widths.
- Touch-friendly controls.
- Navigation adapts to small screens.
- Tables become readable cards or responsive layouts where needed.
- Dialogs and forms fit mobile screens.
- Test timer and navigation remain usable on mobile.

### Accessibility
- Semantic controls and labels.
- Keyboard navigation.
- Visible focus states.
- Adequate color contrast.
- Do not communicate correctness using color alone; include text/icon feedback.
- Accessible error messages and form validation.

---

## 14. Backend, database, and storage architecture

Use AppDeploy's supported backend, database, authentication, storage, and integration capabilities. First inspect the current implementation and use its established architecture wherever possible.

### Data entities to verify or implement

Adapt names and relationships to the existing schema. Avoid creating duplicate tables if equivalent structures already exist.

- Users
- Roles / permissions
- Organizations or workspaces, if required by the current product model
- Classrooms
- Rooms
- Classroom memberships
- Invitations
- Materials / files
- Folders
- Material shares / classroom material assignments
- Document processing jobs
- Extracted content / source sections
- Questions
- Question options
- Answer keys (server-only access)
- Tests / assessments
- Test-question relationships
- Assessment schedules and settings
- Attempts
- Attempt answers
- Results / grading records
- Analytics or derived reporting data
- Audit events, where appropriate

### Data integrity
- Use stable IDs and appropriate foreign keys/relationships.
- Enforce ownership and membership checks.
- Add indexes for common lookups.
- Use transactions for multi-step operations.
- Prevent orphaned records.
- Handle deletion and archival consistently.
- Preserve historical attempts and results when a test is edited or archived.
- Use migrations that preserve existing Learnova data.

### File security
- Store files in supported secure storage.
- Enforce file access through authenticated, authorized operations or appropriately scoped signed URLs.
- Validate file metadata and content where possible.
- Do not trust filename extensions alone.
- Prevent path traversal and unsafe file handling.
- Do not expose private storage credentials or service secrets in frontend code.

### API design
- Keep API responses minimal and role-appropriate.
- Validate input on the server.
- Return consistent status codes and useful error messages.
- Apply authorization checks on every protected route.
- Add rate limiting or abuse controls where supported.
- Avoid leaking stack traces, secrets, or internal database details to users.

---

## 15. Authentication, invitations, and account isolation

Use the existing authentication system unless there is a clear, justified reason to change it.

Required behavior:
- Secure sign-in and sign-out.
- Protected routes and server-side authorization.
- Role-aware navigation and dashboards.
- Invite students using a secure, expiring invitation flow.
- Validate invitation tokens on the server.
- Prevent unauthorized enrollment.
- Handle expired, revoked, and already-used invitations.
- Keep user data isolated by ownership and membership.
- Handle account deactivation and access revocation.
- Do not store passwords or sensitive tokens in unsafe client storage.

Do not assume that a frontend route guard is sufficient. Verify permissions at the backend/data layer.

---

## 16. Notifications and user feedback

Provide clear in-app feedback for important events, using existing supported services where available:
- Student invitation sent/accepted.
- Material shared or access revoked.
- Test published or schedule changed.
- Test becoming available or closing.
- Submission received.
- Results released.
- Processing completed or failed.

If email, push, or external notifications are not configured, implement clear in-app status messages and report the missing integration rather than pretending messages were sent.

---

## 17. Implementation workflow — follow these phases

Do not attempt a risky rewrite. Work incrementally and verify each stage.

### Phase 1 — Audit the existing Learnova app
- Open the existing AppDeploy project `learnova-j9i1rn`.
- Inspect the complete source tree and current deployment.
- Inspect frontend routes, layouts, components, and responsive behavior.
- Inspect backend routes and authorization.
- Inspect database schema and existing data relationships.
- Inspect file upload/storage and document processing.
- Inspect question generation and assessment APIs.
- Inspect the existing grading implementation.
- Inspect AI Tutor, Study Coach, Smart Review, analytics, XP, and profiles.
- Run the existing test suite.
- Identify bugs, incomplete UI, broken buttons, missing connections, security risks, and duplicate functionality.
- Produce a concise audit report with current behavior, gaps, and risk levels.

### Phase 2 — Architecture and implementation plan
- Map each requirement in this prompt to an existing feature or a new implementation.
- Identify schema changes and migration needs.
- Define role permissions and data ownership rules.
- Define safe assessment API contracts for Learning Mode and Demo/Test Mode.
- Plan work in small, independently testable increments.
- Prioritize security and data integrity before visual polish.

### Phase 3 — Critical security corrections
- Fix premature answer-key exposure.
- Secure question retrieval and grading endpoints.
- Enforce role, ownership, membership, schedule, and attempt checks.
- Add duplicate-submission protection.
- Verify student-safe API payloads.
- Add automated security regression tests.

### Phase 4 — Classroom and room management
- Implement classroom CRUD.
- Implement room CRUD if rooms are part of the current product model.
- Implement participant/invitation management.
- Verify owner isolation and role access.

### Phase 5 — Personal materials library
- Implement secure upload and file listing.
- Implement folders and nested folders.
- Implement rename, move, download, and delete.
- Verify private storage and per-user isolation.

### Phase 6 — Classroom material sharing
- Implement explicit material-to-classroom sharing.
- Implement classroom material listing.
- Implement share revocation.
- Verify only classroom members can access shared files.

### Phase 7 — Question extraction and assessment builder
- Improve extraction/OCR where required.
- Support review and approval of extracted/generated questions.
- Implement manual/custom questions.
- Build the test creation and editing workflow.
- Connect tests to selected classroom materials.

### Phase 8 — Assessment scheduling and student experience
- Implement schedule and eligibility enforcement.
- Implement Learning Mode feedback.
- Implement Demo/Test Mode with no answer reveal during the attempt.
- Implement backend grading and final results.
- Implement configurable answer/explanation release.

### Phase 9 — Dashboards and analytics
- Build role-specific dashboard experiences.
- Connect real classroom, material, assessment, and learner data.
- Extend analytics while preserving existing XP and progress features.

### Phase 10 — UI/UX refinement
- Ensure all screens are consistent and responsive.
- Fix broken layouts, navigation, buttons, forms, modals, and loading states.
- Test mobile, tablet, and desktop widths.
- Verify keyboard and accessibility basics.

### Phase 11 — QA and regression
- Run all existing tests.
- Add tests for every new backend capability.
- Test all roles and unauthorized access cases.
- Test file access and sharing boundaries.
- Test assessment modes and answer release.
- Test scheduling and attempt limits.
- Test mobile layouts.
- Fix all critical/high issues before release.

### Phase 12 — Deployment and verification
- Deploy only to the existing AppDeploy project `learnova-j9i1rn`.
- Do not create a new app.
- Run post-deployment smoke tests.
- Verify the live URL and the most important workflows.
- Report the actual deployment result and any remaining blockers.

---

## 18. Acceptance criteria — definition of done

The work is not complete just because pages render. Each relevant item below must work end-to-end.

### Roles and isolation
- [ ] Platform Admin has a separate authorized dashboard.
- [ ] Application User has a separate dashboard and private workspace.
- [ ] Student has a separate dashboard.
- [ ] Backend enforces role and ownership permissions.
- [ ] Users cannot access another user's private data.

### Classroom and participants
- [ ] Application User can create, edit, rename, and manage classrooms.
- [ ] Rooms can be managed where applicable.
- [ ] Students can be invited and their status is visible.
- [ ] Only authorized participants can access classroom content.

### Materials
- [ ] PDF and supported document uploads work.
- [ ] Upload validation and error states work.
- [ ] Personal library is private.
- [ ] Nested folders persist correctly.
- [ ] Rename, move, download, and delete work.
- [ ] PDF preview works where supported.

### Sharing
- [ ] Selected books can be shared with a specific classroom.
- [ ] Shared materials appear in that classroom.
- [ ] Students outside that classroom cannot access them.
- [ ] Revoking a share removes classroom access without deleting the original file.

### Questions and tests
- [ ] Questions can be extracted/generated and reviewed.
- [ ] Custom questions can be created and edited.
- [ ] Tests can combine approved question sources.
- [ ] Tests can be assigned to selected classrooms.
- [ ] Schedule, duration, attempt limits, and availability are enforced by the backend.

### Learning Mode
- [ ] Immediate correct/wrong feedback works.
- [ ] Correct feedback is visually clear and accessible.
- [ ] Incorrect feedback shows the correct answer and explanation when permitted.
- [ ] Progress is saved correctly.

### Demo/Test Mode
- [ ] No answer key or correctness feedback is exposed before submission.
- [ ] Backend grades the submitted attempt.
- [ ] Final score and counts are accurate.
- [ ] Accuracy is calculated correctly.
- [ ] Question review obeys answer-release settings.
- [ ] Duplicate submissions are safely handled.

### Existing features and quality
- [ ] Existing AI Tutor still works.
- [ ] Existing Study Coach still works.
- [ ] Existing Smart Review still works.
- [ ] Existing analytics and XP/progress features still work.
- [ ] No critical regression in existing upload/import/question generation.
- [ ] All visible buttons and controls perform their stated actions.
- [ ] Responsive behavior works on mobile, tablet, and desktop.
- [ ] Automated tests pass, or remaining failures are documented accurately.

### Deployment
- [ ] Changes are deployed to the existing Learnova app.
- [ ] Live smoke tests pass.
- [ ] Deployment status is reported truthfully.

---

## 19. Required example end-to-end user journeys

Use these as practical acceptance tests.

### Journey A — Teacher creates and shares learning material
1. Teacher signs in.
2. Teacher opens My Materials.
3. Teacher creates `Mathematics > Algebra`.
4. Teacher uploads `Algebra_Basics.pdf`.
5. The app processes the PDF and displays its status.
6. Teacher shares the PDF with `Grade 10 — Mathematics`.
7. A student enrolled in that classroom signs in.
8. Student sees the PDF in the classroom Materials section.
9. A student from a different classroom cannot access that PDF.

### Journey B — Teacher creates a test from a book
1. Teacher opens the classroom.
2. Teacher selects the shared Algebra PDF.
3. Teacher generates questions from the source.
4. The app displays generated questions for review.
5. Teacher edits and approves the required questions.
6. Teacher creates `Algebra Unit Test 1`.
7. Teacher selects Demo/Test Mode.
8. Teacher configures the date, start time, end time, duration, and attempt limit.
9. Teacher publishes the test to the classroom.
10. Only eligible classroom students can access it during the allowed period.

### Journey C — Student takes a Demo/Test Mode assessment
1. Student signs in.
2. Student opens the assigned test during its permitted schedule.
3. Student answers questions.
4. No correct/wrong indicator, correct answer, explanation, or hidden answer data is exposed during the attempt.
5. Student submits the test.
6. Backend validates and grades the attempt.
7. Student sees the permitted result summary.
8. If detailed review is enabled/released, student can review question-level feedback.
9. Repeating the same submission request does not create another attempt or alter the result.

### Journey D — Student uses Learning Mode
1. Student opens a practice activity.
2. Student answers a question.
3. The app displays immediate feedback.
4. If correct, a green success state and useful explanation appear.
5. If incorrect, a red error state, correct answer, and explanation appear according to policy.
6. Student continues and their practice progress is saved.

### Journey E — Data isolation
1. Teacher A uploads a private PDF and creates Classroom A.
2. Teacher B signs in.
3. Teacher B cannot list, preview, download, share, or modify Teacher A's private PDF.
4. Student B, who is not a member of Classroom A, cannot access its materials or tests.
5. A student cannot request another student's attempt or result by changing an ID in an API request.

---

## 20. Engineering standards and working rules

- Prefer small, reversible changes over large rewrites.
- Follow existing project conventions and coding style.
- Keep frontend components maintainable and reusable.
- Keep business logic and authorization on the backend.
- Avoid duplicating existing services.
- Use typed request/response contracts where the project supports them.
- Validate both client and server inputs; server validation is authoritative.
- Handle loading, empty, success, and error states.
- Never hardcode real user data, scores, analytics, or success states.
- Do not use mock data in production screens unless it is clearly marked as demo content.
- Do not leave dead buttons, placeholder links, or nonfunctional forms.
- Do not expose API keys, service-role credentials, or secrets in frontend bundles.
- Do not weaken authentication or authorization to make a demo work.
- Preserve existing data and backward compatibility.
- Add automated tests for important business rules and security boundaries.
- Document any unavoidable limitations.

---

## 21. AppDeploy deployment-access constraint

The previous AppDeploy deployment attempt for this project returned the following message:

> `FREE_DEPLOYMENT_WINDOW_EXPIRED`
>
> Your Free deployment window has ended. Upgrade to Lite or Plus to deploy new apps or publish changes. Your existing apps keep running within your credit limits.

The returned deployment state indicated that deployment access was available as a product capability, but `deploy_app_allowed` was `false`, with the free deployment window expiry recorded as `2026-11-18T16:43:20.801Z`.

### Instructions for this constraint
- Do not waste time repeatedly attempting the same blocked deployment.
- Do not create another AppDeploy app to try to bypass the restriction.
- Continue with source inspection, implementation planning, code preparation, and any work the current permissions genuinely allow.
- Clearly identify which work is prepared but not published.
- Do not say the live app contains changes that were not deployed.
- To publish changes, the account owner must restore eligible AppDeploy deployment access, for example through the applicable Lite or Plus upgrade shown by AppDeploy.
- Once deployment access is restored, resume deployment to the same `learnova-j9i1rn` project and run post-deployment verification.

---

## 22. Final reporting format

At the end of each implementation phase, report:

1. **Completed:** specific features actually implemented.
2. **Files/modules changed:** real paths or modules changed.
3. **Database changes:** migrations/schema changes, if any.
4. **Security:** authorization and data-isolation checks performed.
5. **Tests:** exact tests run and pass/fail results.
6. **Not completed:** remaining work and why.
7. **Deployment:** whether changes are actually live or only prepared locally/in the project workspace.
8. **Next step:** the next concrete implementation task.

At final completion, provide:
- A feature-by-feature completion summary.
- A list of known limitations.
- Test and security verification results.
- The existing live app URL.
- A truthful statement of deployment status.

---

## 23. Start now

Begin with **Phase 1: Audit the existing Learnova application** at AppDeploy project `learnova-j9i1rn`.

Do not ask the user to repeat the requirements in this prompt. Inspect what already exists, preserve working features, identify the gaps, and proceed in the phases above. Prioritize secure assessment behavior, role/data isolation, classroom and material workflows, and end-to-end functionality.

**The goal is a fully working Learnova application—not just a UI design or a collection of disconnected screens.**
