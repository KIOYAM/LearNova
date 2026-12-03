import { nowIso, uid, type AppContext } from './lib';

/**
 * Email and SMS delivery.
 *
 * Every message is written to `outbound_messages` first, then handed to the configured
 * provider. With no provider keys the row stays `queued`, which is the honest demo state:
 * the workspace has no SMTP/SMS account, so nothing is silently "sent".
 *
 *   email  -> Resend (RESEND_API_KEY + EMAIL_FROM)
 *   sms    -> any webhook that accepts {to, message} (SMS_WEBHOOK_URL,
 *             optional SMS_WEBHOOK_TOKEN bearer)
 *
 * The provider call is best-effort: a delivery failure never fails the user's request,
 * it is recorded on the row and retried by the reminder dispatcher.
 */

export type Channel = 'email' | 'sms';

type OutboundInput = {
  userId: string | null;
  channel: Channel;
  address: string;
  subject?: string;
  body: string;
};

function providerFor(c: AppContext, channel: Channel): { name: string; ready: boolean } {
  if (channel === 'email') return { name: 'resend', ready: Boolean(c.env.RESEND_API_KEY && c.env.EMAIL_FROM) };
  return { name: 'sms-webhook', ready: Boolean(c.env.SMS_WEBHOOK_URL) };
}

export async function sendMessage(c: AppContext, input: OutboundInput): Promise<{ id: string; status: string }> {
  const id = uid('msg');
  const createdAt = nowIso();
  const provider = providerFor(c, input.channel);
  // Row first: even a crash during the provider call leaves an audit trail, and the
  // dispatcher can retry by status.
  await c.env.DB.prepare(
    `INSERT INTO outbound_messages (id, user_id, channel, address, subject, body, status, provider, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?)`,
  ).bind(id, input.userId, input.channel, input.address.slice(0, 190), (input.subject ?? '').slice(0, 200),
    input.body.slice(0, 4000), provider.name, createdAt).run();

  if (!provider.ready) {
    // No provider configured: keep the row queued so an operator can see what would have
    // been sent, and let the UI describe the workspace as "offline notifications".
    return { id, status: 'queued' };
  }

  try {
    if (input.channel === 'email') {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + c.env.RESEND_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({
          from: c.env.EMAIL_FROM,
          to: [input.address],
          subject: input.subject ?? 'Learnova',
          text: input.body,
        }),
      });
      if (!response.ok) throw new Error('Resend responded ' + response.status + ': ' + (await response.text()).slice(0, 200));
    } else {
      const response = await fetch(c.env.SMS_WEBHOOK_URL!, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(c.env.SMS_WEBHOOK_TOKEN ? { authorization: 'Bearer ' + c.env.SMS_WEBHOOK_TOKEN } : {}),
        },
        body: JSON.stringify({ to: input.address, message: input.body }),
      });
      if (!response.ok) throw new Error('SMS webhook responded ' + response.status);
    }
    await c.env.DB.prepare("UPDATE outbound_messages SET status = 'sent', sent_at = ? WHERE id = ?").bind(nowIso(), id).run();
    return { id, status: 'sent' };
  } catch (error) {
    await c.env.DB.prepare("UPDATE outbound_messages SET status = 'failed', error = ? WHERE id = ?")
      .bind(String(error).slice(0, 300), id).run();
    console.error('Outbound delivery failed', error);
    return { id, status: 'failed' };
  }
}

/** Convenience wrapper used by the reminder dispatcher and auth flows. */
export async function sendEmail(c: AppContext, to: string, subject: string, body: string, userId: string | null = null) {
  return sendMessage(c, { channel: 'email', address: to, subject, body, userId });
}

export async function sendSms(c: AppContext, to: string, body: string, userId: string | null = null) {
  return sendMessage(c, { channel: 'sms', address: to, body, userId });
}
