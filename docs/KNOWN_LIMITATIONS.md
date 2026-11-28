# Known limitations

1. **Nothing is deployed.** The AppDeploy project `learnova-j9i1rn` still has the expired free
   deployment window (`deploy_app_allowed: false`). This continuation runs locally and is ready for a
   free Cloudflare deployment, but no public URL exists for it yet.
2. **Mobile is a native React Native app for Android/iOS, with limits.** `mobile/` covers sign-in, the
   student assessment runner/results/review, classrooms and shared materials, teacher results/invites
   and admin accounts. A debug-signed arm64 APK was built and inspected but not installed on a device
   (no emulator or phone was available), no release-signed APK/AAB or iOS binary exists, iOS needs
   macOS/EAS, and online-only attempts are required (no offline mode). Authoring stays on the web. See
   `docs/MOBILE.md`.
3. **AI features need the user's own provider key.** There is no managed/free AI tier. Without a key,
   question generation, the tutor and OCR return a clear 409/503 message; the coach falls back to
   rule-based missions from real performance data.
4. **No email or push delivery.** Invitations produce a link you copy or share; events appear in the
   in-app notification bell. No SMTP or push provider is configured, so the app never claims a message
   was sent.
5. **DOCX is download-only.** PDF and text preview inline; DOCX must be downloaded and opened in an
   editor.
6. **OCR depends on Gemini or OpenAI vision.** Grok/Claude keys do not enable OCR in this build.
7. **Platform admins cannot browse a teacher's private workspace.** They manage accounts, statuses,
   platform metrics and the audit log. This is deliberate: per-owner isolation is not weakened for
   administrators.
8. **Assessment editing is restricted after submissions.** Questions cannot be removed, the mode cannot
   change, and a test with submissions cannot be deleted (close/archive instead) so historical results
   stay consistent.
9. **Scale.** The app targets classroom-scale usage on free tiers. Bulk imports write sections in
   batches of 15 and cap at 500 sections / 12 MB of extracted text per book; tutor retrieval scans up to
   3,000 sections in memory.
10. **The AppDeploy export (`source/`) is not runnable here.** Its private SDK packages are unavailable
    publicly; it is preserved unchanged as the audit baseline.
11. **Automated tests are integration-level.** There is no unit-test suite and no browser/E2E suite;
    the 34 checks cover API behaviour and security boundaries only.
