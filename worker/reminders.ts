import { all, exec, notify, nowIso, one, type AppContext, type TestRow } from './lib';
import { sendEmail, sendSms } from './outbound';
import { intSetting, listSetting, loadPlatformSettings } from './settings';

/**
 * Scheduled assessment reminders.
 *
 * Reminder offsets are administrator-controlled (`reminder_offsets_minutes`), stored as
 * minutes-before-start. Each row is unique per (test, learner, kind, due_at), so the
 * dispatcher is idempotent and safe to retry.
 *
 * Dispatch can be triggered three ways, because the managed host does not expose Cron:
 *   1. opportunistically when the app shell asks for notifications (throttled below),
 *   2. by an administrator from the console,
 *   3. by an external scheduler calling POST /api/reminders/dispatch with the
 *      REMINDER_DISPATCH_TOKEN header.
 */

async function offsetsMinutes(c: AppContext): Promise<number[]> {
  const settings = await loadPlatformSettings(c);
  const parsed = listSetting(settings, 'reminder_offsets_minutes')
    .map(value => Number(value))
    .filter(value => Number.isFinite(value) && value > 0)
    .sort((a, b) => b - a);
  // Fallback documented in the settings registry: one day before, then two hours before.
  return parsed.length ? parsed : [1440, 120];
}

/** Creates the reminder rows for a published assessment (idempotent). */
export async function enqueueTestReminders(c: AppContext, test: TestRow): Promise<number> {
  if (!test.start_at || !test.published_at) return 0;
  const start = Date.parse(test.start_at);
  if (!Number.isFinite(start)) return 0;
  const offsets = await offsetsMinutes(c);
  const students = await all<{ user_id: string }>(c,
    "SELECT user_id FROM memberships WHERE classroom_id = ? AND role = 'student'", test.classroom_id);
  let created = 0;
  for (const offset of offsets) {
    const dueAt = new Date(start - offset * 60000).toISOString();
    if (Date.parse(dueAt) <= Date.now()) continue; // never schedule a reminder in the past
    for (const student of students) {
      await exec(c,
        `INSERT OR IGNORE INTO scheduled_reminders (id, test_id, user_id, kind, due_at, status, created_at)
         VALUES (?, ?, ?, 'test_reminder', ?, 'pending', ?)`,
        'rem_' + test.id + '_' + student.user_id + '_' + offset, test.id, student.user_id, dueAt, nowIso());
      created += 1;
    }
  }
  return created;
}

/** Cancels anything still pending for an assessment (unpublish, close, delete). */
export async function cancelTestReminders(c: AppContext, testId: string): Promise<void> {
  await exec(c, "UPDATE scheduled_reminders SET status = 'cancelled' WHERE test_id = ? AND status = 'pending'", testId);
}

export type DispatchResult = { due: number; sent: number; failed: number; skipped: boolean };

/**
 * Sends every reminder whose due time has passed. Each delivery writes an in-app
 * notification, and additionally emails/SMSes when the learner opted in and a provider is
 * configured. Without a provider the outbound row stays queued (visible to the operator).
 */
export async function dispatchDueReminders(c: AppContext, options: { throttle?: boolean; limit?: number } = {}): Promise<DispatchResult> {
  const settings = await loadPlatformSettings(c);
  const interval = Math.max(1, intSetting(settings, 'reminder_dispatch_interval_minutes'));
  if (options.throttle) {
    const state = await one<{ value: string }>(c, "SELECT value FROM runtime_state WHERE key = 'reminders.last_dispatch'");
    const last = state ? Date.parse(state.value) : 0;
    if (Number.isFinite(last) && Date.now() - last < interval * 60000) {
      return { due: 0, sent: 0, failed: 0, skipped: true };
    }
  }
  await exec(c,
    `INSERT INTO runtime_state (key, value, updated_at) VALUES ('reminders.last_dispatch', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    nowIso(), nowIso());

  const limit = Math.max(1, Math.min(200, options.limit ?? 50));
  const rows = await all<{
    id: string; test_id: string; user_id: string; kind: string; due_at: string;
    title: string; start_at: string | null; email: string; name: string; email_opt_in: number; sms_opt_in: number; phone: string | null;
  }>(c,
    `SELECT r.id, r.test_id, r.user_id, r.kind, r.due_at, t.title, t.start_at,
      u.email, u.name, COALESCE(u.email_opt_in, 1) AS email_opt_in, COALESCE(u.sms_opt_in, 0) AS sms_opt_in,
      (SELECT p.phone FROM profiles p WHERE p.user_id = u.id) AS phone
     FROM scheduled_reminders r
     JOIN tests t ON t.id = r.test_id
     JOIN users u ON u.id = r.user_id
     WHERE r.status = 'pending' AND r.due_at <= ?
     ORDER BY r.due_at LIMIT ?`, nowIso(), limit);

  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      const opens = row.start_at ? new Date(row.start_at).toLocaleString() : 'soon';
      await notify(c, row.user_id, 'test.reminder', 'Starts soon: ' + row.title,
        'Your assessment opens ' + opens + '. Open Learnova to check the details.', '/assessments', 'reminder');
      if (Number(row.email_opt_in)) {
        await sendEmail(c, row.email, 'Reminder: ' + row.title + ' opens soon',
          'Hello ' + row.name + ',\n\n' + row.title + ' opens ' + opens + '.\n\n— Learnova',
          row.user_id);
      }
      if (Number(row.sms_opt_in) && row.phone) {
        await sendSms(c, row.phone, row.title + ' opens ' + opens + '. — Learnova', row.user_id);
      }
      await exec(c, "UPDATE scheduled_reminders SET status = 'sent', sent_at = ?, attempts = attempts + 1 WHERE id = ?", nowIso(), row.id);
      sent += 1;
    } catch (error) {
      failed += 1;
      await exec(c, "UPDATE scheduled_reminders SET status = 'failed', last_error = ?, attempts = attempts + 1 WHERE id = ?",
        String(error).slice(0, 300), row.id);
    }
  }
  return { due: rows.length, sent, failed, skipped: false };
}
