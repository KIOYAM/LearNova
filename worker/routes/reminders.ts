import { Hono } from 'hono';
import type { AppEnv } from '../lib';
import { dispatchDueReminders } from '../reminders';

/**
 * Reminder dispatch endpoint.
 *
 * The managed host does not expose Cron Triggers, so this endpoint is the single seam an
 * external scheduler (or an administrator) calls. It is protected by either an
 * administrator session or the REMINDER_DISPATCH_TOKEN shared secret. The dispatcher is
 * idempotent: rows are marked `sent` and unique per (test, learner, kind, due_at).
 */
const reminders = new Hono<AppEnv>();

reminders.post('/reminders/dispatch', async c => {
  const user = c.get('user');
  const token = c.env.REMINDER_DISPATCH_TOKEN;
  const header = c.req.header('x-dispatch-token');
  const viaToken = Boolean(token && header && header === token);
  if (!viaToken && user?.role !== 'admin') {
    return c.json({ error: 'Not authorised to dispatch reminders.' }, 403);
  }
  const limit = Number(c.req.query('limit'));
  return c.json(await dispatchDueReminders(c, { limit: Number.isFinite(limit) ? limit : 50 }));
});

export default reminders;
