import { Hono } from 'hono';
import { audit, fail, currentUser, exec, nowIso, one, type AppEnv, type SessionUser } from '../lib';
import {
  activateSubscription, allPlans, createPayment, entitlementsFor, findPlan, grantBook, handleRazorpayWebhook,
  listPlans, periodMonths, planView, type PaymentRow,
} from '../plans';
import { sendEmail } from '../outbound';

/**
 * Billing and subscription API.
 *
 * Teachers pick a plan → a checkout is created. With Razorpay keys configured the
 * checkout returns a provider order; otherwise it returns manual instructions and an
 * administrator confirms the receipt in the admin console. Nothing about the price or the
 * limits is hardcoded in this file: both come from `subscription_plans`.
 */

const billing = new Hono<AppEnv>();

/** Public pricing table (used by /plans before sign-in too). */
billing.get('/plans', async c => {
  const plans = await listPlans(c);
  return c.json({ plans: plans.map(planView), payment: { provider: c.env.RAZORPAY_KEY_ID ? 'razorpay' : 'manual', currency: plans[0]?.currency ?? 'INR' } });
});

/** Current entitlements, usage and subscription for the signed-in account. */
billing.get('/subscription', async c => {
  const user = currentUser(c);
  const entitlements = await entitlementsFor(c, user);
  const rows = await c.env.DB.prepare(
    `SELECT s.id, s.status, s.provider, s.starts_at, s.ends_at, p.name AS plan, p.price_amount, p.currency
     FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.user_id = ? ORDER BY s.created_at DESC LIMIT 6`,
  ).bind(user.id).all();
  return c.json({ entitlements, history: rows.results ?? [] });
});

/**
 * Starts a checkout for a plan. Manual mode records a pending payment so the admin
 * console can reconcile it; Razorpay mode returns the order the browser should open.
 */
billing.post('/subscription/checkout', async c => {
  const user = currentUser(c);
  if (user.role === 'admin') fail('Administrators do not need a subscription.', 400);
  const body = (await c.req.json().catch(() => ({}))) as { planId?: string; months?: number };
  const plan = await findPlan(c, String(body.planId ?? ''));
  if (!plan || !plan.is_active) fail('Choose an available plan.', 404);
  const months = body.months && body.months > 0 ? Math.min(36, Math.round(body.months)) : periodMonths(plan.billing_period);
  const amount = Number(plan.price_amount) * Math.max(1, months / periodMonths(plan.billing_period));
  const { payment, checkout } = await createPayment(c, user, {
    kind: 'subscription', amount, currency: plan.currency, planId: plan.id,
    note: plan.name + ' · ' + months + ' month(s)',
  });
  await audit(c, user.id, 'billing.checkout', 'payment', payment.id, plan.code + ' ' + amount + ' ' + plan.currency);
  return c.json({
    payment,
    checkout,
    manual: checkout.provider === 'manual'
      ? {
        reference: payment.id,
        instructions: 'Your workspace has no card gateway configured. Pay ' + plan.currency + ' ' + amount + ' by UPI/bank transfer and send reference ' + payment.id + ' to the platform administrator, who will activate the plan.',
      }
      : null,
  }, 201);
});

/** Provider webhook. Signature is verified before anything is written. */
billing.post('/billing/razorpay/webhook', async c => {
  const raw = await c.req.text();
  const result = await handleRazorpayWebhook(c, raw, c.req.header('x-razorpay-signature'));
  return c.json({ ok: true, ...result });
});

/* ------------------------------------------------------------------ */
/* Administrator billing console                                      */
/* ------------------------------------------------------------------ */

async function teacherOrFail(c: Parameters<typeof one>[0], id: string) {
  const row = await one<{ id: string; role: string; email: string; name: string }>(c, 'SELECT id, role, email, name FROM users WHERE id = ?', id);
  if (!row) fail('Account not found.', 404);
  if (row.role !== 'teacher') fail('Plans apply to teacher accounts.', 400);
  return row;
}

billing.get('/admin/plans', async c => {
  const me = currentUser(c);
  if (me.role !== 'admin') fail('Administrators only.', 403);
  return c.json({ plans: (await allPlans(c)).map(planView) });
});

/**
 * Creates a plan. Only the administrator console calls this; prices, periods and caps are
 * validated here so a bad row can never reach the entitlement engine.
 */
billing.post('/admin/plans', async c => {
  const me = currentUser(c);
  if (me.role !== 'admin') fail('Administrators only.', 403);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name ?? '').trim().slice(0, 60);
  const code = String(body.code ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30);
  if (name.length < 2) fail('Give the plan a name.', 400);
  if (code.length < 2) fail('Give the plan a short code (letters, numbers, dash).', 400);
  const price = Number(body.price ?? 0);
  if (!Number.isFinite(price) || price < 0) fail('Enter a valid price.', 400);
  const currency = String(body.currency ?? 'INR').toUpperCase().slice(0, 4);
  const period = ['monthly', 'quarterly', 'yearly'].includes(String(body.billingPeriod)) ? String(body.billingPeriod) as 'monthly' | 'quarterly' | 'yearly' : 'monthly';
  const caps = {
    classrooms: Math.max(0, Math.round(Number(body.maxClassrooms ?? 3))),
    seats: Math.max(0, Math.round(Number(body.maxStudentsPerClassroom ?? 10))),
  };
  const features = Array.isArray(body.features) ? body.features.map(item => String(item).slice(0, 80)).filter(Boolean).slice(0, 8) : [];
  const id = 'plan_' + code;
  await exec(c,
    `INSERT INTO subscription_plans (id, code, name, tagline, price_amount, currency, billing_period, max_classrooms,
      max_students_per_classroom, max_books, ai_credits_per_month, features, highlight, sort_order, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, 1, ?, ?)`,
    id, code, name, String(body.tagline ?? '').slice(0, 160), price, currency, period,
    caps.classrooms, caps.seats, JSON.stringify(features), body.highlight ? 1 : 0,
    Math.max(0, Math.round(Number(body.sortOrder ?? 10))), nowIso(), nowIso());
  await audit(c, me.id, 'admin.plan.create', 'plan', id, name);
  return c.json({ plan: planView((await findPlan(c, id))!) }, 201);
});

/** Updates any field of a plan (price, period, caps, feature list, visibility). */
billing.patch('/admin/plans/:id', async c => {
  const me = currentUser(c);
  if (me.role !== 'admin') fail('Administrators only.', 403);
  const plan = await findPlan(c, c.req.param('id'));
  if (!plan) fail('Plan not found.', 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const numberOr = (value: unknown, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : fallback;
  };
  const price = body.price === undefined ? Number(plan.price_amount) : Number(body.price);
  if (!Number.isFinite(price) || price < 0) fail('Enter a valid price.', 400);
  const features = Array.isArray(body.features)
    ? JSON.stringify(body.features.map(item => String(item).slice(0, 80)).filter(Boolean).slice(0, 8))
    : plan.features;
  await exec(c,
    `UPDATE subscription_plans SET name = ?, tagline = ?, price_amount = ?, currency = ?, billing_period = ?,
      max_classrooms = ?, max_students_per_classroom = ?, features = ?, highlight = ?, sort_order = ?,
      is_active = ?, updated_at = ? WHERE id = ?`,
    body.name === undefined ? plan.name : String(body.name).slice(0, 60),
    body.tagline === undefined ? plan.tagline : String(body.tagline).slice(0, 160),
    price,
    body.currency === undefined ? plan.currency : String(body.currency).toUpperCase().slice(0, 4),
    body.billingPeriod && ['monthly', 'quarterly', 'yearly'].includes(String(body.billingPeriod))
      ? String(body.billingPeriod) : plan.billing_period,
    body.maxClassrooms === undefined ? Number(plan.max_classrooms) : numberOr(body.maxClassrooms, Number(plan.max_classrooms)),
    body.maxStudentsPerClassroom === undefined ? Number(plan.max_students_per_classroom) : numberOr(body.maxStudentsPerClassroom, Number(plan.max_students_per_classroom)),
    features,
    body.highlight === undefined ? Number(plan.highlight) : body.highlight ? 1 : 0,
    body.sortOrder === undefined ? Number(plan.sort_order) : numberOr(body.sortOrder, Number(plan.sort_order)),
    body.isActive === undefined ? Number(plan.is_active) : body.isActive ? 1 : 0,
    nowIso(), plan.id);
  await audit(c, me.id, 'admin.plan.update', 'plan', plan.id, plan.code);
  return c.json({ plan: planView((await findPlan(c, plan.id))!) });
});

/** Teachers with their plan state, for the admin monitoring panel. */
billing.get('/admin/subscriptions', async c => {
  const me = currentUser(c);
  if (me.role !== 'admin') fail('Administrators only.', 403);
  const rows = await c.env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.created_at, s.id AS subscription_id, s.status, s.ends_at, s.provider,
       p.id AS plan_id, p.name AS plan, p.price_amount, p.currency
     FROM users u
     LEFT JOIN subscriptions s ON s.id = (
       SELECT id FROM subscriptions WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1
     )
     LEFT JOIN subscription_plans p ON p.id = s.plan_id
     WHERE u.role = 'teacher' ORDER BY u.name`,
  ).all();
  return c.json({ teachers: rows.results ?? [] });
});

/**
 * Manually activates/extend a plan (bank transfer, UPI, comp, support fix). This is also
 * where a pending manual payment gets confirmed.
 */
billing.post('/admin/subscriptions', async c => {
  const me = currentUser(c);
  if (me.role !== 'admin') fail('Administrators only.', 403);
  const body = (await c.req.json().catch(() => ({}))) as { userId?: string; planId?: string; months?: number; paymentId?: string };
  const teacher = await teacherOrFail(c, String(body.userId ?? ''));
  const plan = await findPlan(c, String(body.planId ?? ''));
  if (!plan) fail('Choose a plan.', 404);
  const payment = body.paymentId ? await one<PaymentRow>(c, 'SELECT * FROM payments WHERE id = ?', body.paymentId) : undefined;
  const subscription = await activateSubscription(c, teacher.id, plan, {
    months: Number(body.months) || periodMonths(plan.billing_period),
    provider: payment?.provider ?? 'manual',
    providerRef: payment?.provider_ref ?? null,
    paymentId: payment?.id ?? null,
  });
  await audit(c, me.id, 'admin.subscription.activate', 'user', teacher.id, plan.code);
  await sendEmail(c, teacher.email, 'Your Learnova plan is active',
    'Hello ' + teacher.name + ',\n\nYour ' + plan.name + ' plan is active until ' + subscription.ends_at + '.\n\n— Learnova', teacher.id);
  return c.json({ subscription, plan: planView(plan) }, 201);
});

/** Every payment attempt, for reconciliation. */
billing.get('/admin/payments', async c => {
  const me = currentUser(c);
  if (me.role !== 'admin') fail('Administrators only.', 403);
  const rows = await c.env.DB.prepare(
    `SELECT pay.*, u.name AS user, u.email,
       COALESCE(p.name, b.title) AS item
     FROM payments pay
     JOIN users u ON u.id = pay.user_id
     LEFT JOIN subscription_plans p ON p.id = pay.plan_id
     LEFT JOIN books b ON b.id = pay.book_id
     ORDER BY pay.created_at DESC LIMIT 100`,
  ).all();
  const totals = await one<{ paid: number; pending: number }>(c,
    `SELECT COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS paid,
      COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) AS pending
     FROM payments`);
  return c.json({ payments: rows.results ?? [], totals: { paid: Number(totals?.paid ?? 0), pending: Number(totals?.pending ?? 0) } });
});

/** Confirms a manual payment: activates the plan or grants the book it was for. */
billing.post('/admin/payments/:id/confirm', async c => {
  const me = currentUser(c);
  if (me.role !== 'admin') fail('Administrators only.', 403);
  const payment = await one<PaymentRow>(c, 'SELECT * FROM payments WHERE id = ?', c.req.param('id'));
  if (!payment) fail('Payment not found.', 404);
  if (payment.status === 'paid') fail('That payment is already confirmed.', 409);
  if (payment.kind === 'subscription' && payment.plan_id) {
    const plan = await findPlan(c, payment.plan_id);
    if (!plan) fail('The plan for this payment no longer exists.', 409);
    await activateSubscription(c, payment.user_id, plan, {
      months: periodMonths(plan.billing_period), provider: 'manual', providerRef: payment.provider_ref, paymentId: payment.id,
    });
  } else if (payment.kind === 'book' && payment.book_id) {
    await exec(c, "UPDATE payments SET status = 'paid', paid_at = ? WHERE id = ?", nowIso(), payment.id);
    await grantBook(c, payment.user_id, payment.book_id, 'purchase', { paymentId: payment.id, grantedBy: me.id });
  } else {
    fail('That payment has nothing to activate.', 409);
  }
  await audit(c, me.id, 'admin.payment.confirm', 'payment', payment.id, payment.kind);
  return c.json({ ok: true });
});

/**
 * Grants a plan to a specific teacher without payment (support gesture, pilot, partner).
 * Separate endpoint so the audit trail can distinguish it from a confirmed receipt.
 */
billing.post('/admin/subscriptions/grant', async c => {
  const me = currentUser(c);
  if (me.role !== 'admin') fail('Administrators only.', 403);
  const body = (await c.req.json().catch(() => ({}))) as { userId?: string; planId?: string; months?: number };
  const teacher = await teacherOrFail(c, String(body.userId ?? ''));
  const plan = await findPlan(c, String(body.planId ?? ''));
  if (!plan) fail('Choose a plan.', 404);
  const subscription = await activateSubscription(c, teacher.id, plan, {
    months: Number(body.months) || periodMonths(plan.billing_period), provider: 'grant',
  });
  await audit(c, me.id, 'admin.subscription.grant', 'user', teacher.id, plan.code);
  return c.json({ subscription }, 201);
});

export default billing;
