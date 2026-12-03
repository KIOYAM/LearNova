import { all, exec, fail, nowIso, one, uid, type AppContext, type SessionUser } from './lib';
import { intSetting, loadPlatformSettings } from './settings';

/**
 * Plans, entitlements and payments.
 *
 * Nothing here hardcodes a price, a classroom cap or a seat cap: plans live in
 * `subscription_plans` and the free (trial) allowances live in `platform_settings`.
 * The seed array below is only the documented fallback used when a deployment has not
 * received migration 0003 yet, mirroring the settings registry pattern.
 */

export type PlanRow = {
  id: string;
  code: string;
  name: string;
  tagline: string;
  price_amount: number;
  currency: string;
  billing_period: 'monthly' | 'quarterly' | 'yearly';
  max_classrooms: number;
  max_students_per_classroom: number;
  max_books: number;
  ai_credits_per_month: number;
  features: string;
  highlight: number;
  sort_order: number;
  is_active: number;
  created_at: string;
  updated_at: string;
};

/** Fallback plans, identical to the rows seeded by migration 0003. */
export const PLAN_SEED: Array<Omit<PlanRow, 'created_at' | 'updated_at'>> = [
  {
    id: 'plan_starter', code: 'starter', name: 'Starter', tagline: 'For a teacher running a few live batches',
    price_amount: 500, currency: 'INR', billing_period: 'monthly',
    max_classrooms: 3, max_students_per_classroom: 10, max_books: 0, ai_credits_per_month: 0,
    features: JSON.stringify(['3 classrooms', '10 students per classroom', 'AI question generation', 'Unlimited assessments']),
    highlight: 0, sort_order: 1, is_active: 1,
  },
  {
    id: 'plan_growth', code: 'growth', name: 'Growth', tagline: 'For a teacher scaling across sections',
    price_amount: 1200, currency: 'INR', billing_period: 'monthly',
    max_classrooms: 10, max_students_per_classroom: 25, max_books: 0, ai_credits_per_month: 0,
    features: JSON.stringify(['10 classrooms', '25 students per classroom', 'Book marketplace listings', 'Priority AI generation']),
    highlight: 1, sort_order: 2, is_active: 1,
  },
  {
    id: 'plan_institute', code: 'institute', name: 'Institute', tagline: 'For schools and coaching institutes',
    price_amount: 3500, currency: 'INR', billing_period: 'monthly',
    max_classrooms: 0, max_students_per_classroom: 0, max_books: 0, ai_credits_per_month: 0,
    features: JSON.stringify(['Unlimited classrooms', 'Unlimited students', 'Institution analytics', 'Dedicated support']),
    highlight: 0, sort_order: 3, is_active: 1,
  },
];

/** Idempotent plan seeding, safe to call on every bootstrap. */
export async function ensurePlans(c: AppContext): Promise<void> {
  const now = nowIso();
  for (const plan of PLAN_SEED) {
    await exec(c,
      `INSERT OR IGNORE INTO subscription_plans
        (id, code, name, tagline, price_amount, currency, billing_period, max_classrooms,
         max_students_per_classroom, max_books, ai_credits_per_month, features, highlight, sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      plan.id, plan.code, plan.name, plan.tagline, plan.price_amount, plan.currency, plan.billing_period,
      plan.max_classrooms, plan.max_students_per_classroom, plan.max_books, plan.ai_credits_per_month,
      plan.features, plan.highlight, plan.sort_order, plan.is_active, now, now,
    );
  }
}

export function planView(plan: PlanRow) {
  let features: string[] = [];
  try {
    const parsed = JSON.parse(plan.features ?? '[]');
    features = Array.isArray(parsed) ? parsed.map(String) : [];
  } catch { features = []; }
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    tagline: plan.tagline,
    price: Number(plan.price_amount),
    currency: plan.currency,
    billingPeriod: plan.billing_period,
    maxClassrooms: Number(plan.max_classrooms),
    maxStudentsPerClassroom: Number(plan.max_students_per_classroom),
    maxBooks: Number(plan.max_books),
    aiCreditsPerMonth: Number(plan.ai_credits_per_month),
    features,
    highlight: Boolean(plan.highlight),
    sortOrder: Number(plan.sort_order),
    active: Boolean(plan.is_active),
  };
}

/** Active plans for the pricing screen, ordered by the administrator's sort order. */
export async function listPlans(c: AppContext): Promise<PlanRow[]> {
  try {
    return await all<PlanRow>(c, 'SELECT * FROM subscription_plans WHERE is_active = 1 ORDER BY sort_order, price_amount');
  } catch {
    const now = nowIso();
    return PLAN_SEED.map(plan => ({ ...plan, created_at: now, updated_at: now }));
  }
}

export async function allPlans(c: AppContext): Promise<PlanRow[]> {
  try {
    return await all<PlanRow>(c, 'SELECT * FROM subscription_plans ORDER BY sort_order, price_amount');
  } catch {
    const now = nowIso();
    return PLAN_SEED.map(plan => ({ ...plan, created_at: now, updated_at: now }));
  }
}

export async function findPlan(c: AppContext, idOrCode: string): Promise<PlanRow | undefined> {
  return one<PlanRow>(c, 'SELECT * FROM subscription_plans WHERE id = ? OR code = ?', idOrCode, idOrCode);
}

export type SubscriptionRow = {
  id: string; user_id: string; plan_id: string; status: string; provider: string; provider_ref: string | null;
  starts_at: string | null; ends_at: string | null; cancelled_at: string | null; created_at: string; updated_at: string;
};

/**
 * The subscription that currently grants access. Expiry is evaluated against the server
 * clock and a stale `active` row is downgraded lazily, so an expired plan can never keep
 * the paywall open.
 */
export async function activeSubscription(c: AppContext, userId: string): Promise<{ subscription: SubscriptionRow; plan: PlanRow } | null> {
  const row = await one<SubscriptionRow & { plan_row: string }>(c,
    `SELECT s.* FROM subscriptions s WHERE s.user_id = ? AND s.status IN ('active', 'past_due')
     ORDER BY s.created_at DESC LIMIT 1`, userId);
  if (!row) return null;
  if (row.ends_at && Date.parse(row.ends_at) < Date.now()) {
    await exec(c, "UPDATE subscriptions SET status = 'expired', updated_at = ? WHERE id = ?", nowIso(), row.id);
    return null;
  }
  const plan = await one<PlanRow>(c, 'SELECT * FROM subscription_plans WHERE id = ?', row.plan_id);
  if (!plan || !plan.is_active) return null;
  return { subscription: row, plan };
}

export type Entitlements = {
  role: SessionUser['role'];
  source: 'admin' | 'subscription' | 'trial';
  status: 'active' | 'trial' | 'pending_payment' | 'expired' | 'past_due' | 'cancelled';
  planId: string | null;
  planCode: string | null;
  planName: string | null;
  endsAt: string | null;
  limits: {
    maxClassrooms: number; // 0 = unlimited
    maxStudentsPerClassroom: number; // 0 = unlimited
    maxBooks: number;
    aiCreditsPerMonth: number;
  };
  usage: { classrooms: number; students: number; books: number };
  seats: { limit: number; perClassroom: number; used: number; pending: number; remaining: number; classrooms: number; maxClassrooms: number; source: 'plan' | 'trial' };
  /** True when the account is on the trial allowance and should be nudged to subscribe. */
  upgradeSuggested: boolean;
};

const UNLIMITED = 0;

async function usageFor(c: AppContext, userId: string) {
  const [classrooms, students, books] = await Promise.all([
    one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM classrooms WHERE owner_id = ? AND archived = 0', userId),
    one<{ n: number }>(c,
      `SELECT COUNT(DISTINCT m.user_id) AS n FROM memberships m JOIN classrooms c ON c.id = m.classroom_id
       WHERE c.owner_id = ? AND m.role = 'student'`, userId),
    one<{ n: number }>(c, 'SELECT COUNT(*) AS n FROM books WHERE owner_id = ?', userId),
  ]);
  return {
    classrooms: Number(classrooms?.n ?? 0),
    students: Number(students?.n ?? 0),
    books: Number(books?.n ?? 0),
  };
}

/**
 * Resolves the limits that apply to one account right now.
 *
 * Administrators are unlimited (they operate the platform, not a classroom business).
 * Teachers and students resolve to their active plan, or to the free trial allowance
 * stored in platform_settings when they have not subscribed yet.
 */
export async function entitlementsFor(c: AppContext, user: Pick<SessionUser, 'id' | 'role'>): Promise<Entitlements> {
  const usage = await usageFor(c, user.id);
  const settings = await loadPlatformSettings(c);
  const base = {
    role: user.role,
    planId: null as string | null,
    planCode: null as string | null,
    planName: null as string | null,
    endsAt: null as string | null,
    usage,
  };

  if (user.role === 'admin') {
    return {
      ...base, source: 'admin', status: 'active',
      limits: { maxClassrooms: UNLIMITED, maxStudentsPerClassroom: UNLIMITED, maxBooks: UNLIMITED, aiCreditsPerMonth: UNLIMITED },
      seats: { limit: UNLIMITED, perClassroom: UNLIMITED, used: usage.students, pending: 0, remaining: UNLIMITED, classrooms: usage.classrooms, maxClassrooms: UNLIMITED, source: 'plan' },
      upgradeSuggested: false,
    };
  }

  const active = await activeSubscription(c, user.id);
  if (active) {
    const plan = active.plan;
    const perClassroom = Number(plan.max_students_per_classroom);
    const maxClassrooms = Number(plan.max_classrooms);
    const totalSeats = perClassroom && maxClassrooms ? perClassroom * maxClassrooms : 0;
    return {
      ...base,
      source: 'subscription',
      status: active.subscription.status === 'past_due' ? 'past_due' : 'active',
      planId: plan.id, planCode: plan.code, planName: plan.name, endsAt: active.subscription.ends_at,
      limits: {
        maxClassrooms, maxStudentsPerClassroom: perClassroom,
        maxBooks: Number(plan.max_books), aiCreditsPerMonth: Number(plan.ai_credits_per_month),
      },
      seats: {
        limit: totalSeats, perClassroom, used: usage.students, pending: 0,
        remaining: totalSeats ? Math.max(0, totalSeats - usage.students) : UNLIMITED,
        classrooms: usage.classrooms, maxClassrooms, source: 'plan',
      },
      upgradeSuggested: false,
    };
  }

  // Free allowance. Both values are administrator-controlled (platform_settings).
  const trialClassrooms = intSetting(settings, 'trial_max_classrooms');
  const trialSeats = intSetting(settings, 'trial_max_students_per_classroom');
  return {
    ...base,
    source: 'trial', status: 'trial',
    limits: { maxClassrooms: trialClassrooms, maxStudentsPerClassroom: trialSeats, maxBooks: UNLIMITED, aiCreditsPerMonth: 0 },
    seats: {
      limit: trialSeats && trialClassrooms ? trialSeats * trialClassrooms : 0,
      perClassroom: trialSeats, used: usage.students, pending: 0,
      remaining: trialSeats && trialClassrooms ? Math.max(0, trialSeats * trialClassrooms - usage.students) : 0,
      classrooms: usage.classrooms, maxClassrooms: trialClassrooms, source: 'trial',
    },
    upgradeSuggested: true,
  };
}

/**
 * Server-side classroom cap. `maxClassrooms = 0` means unlimited. Archived classrooms do
 * not consume a slot, so archiving is the supported way to stay inside a plan.
 */
export async function assertClassroomAllowance(c: AppContext, user: SessionUser): Promise<Entitlements> {
  const entitlements = await entitlementsFor(c, user);
  if (entitlements.role === 'student') fail('Only teachers can create classrooms.', 403);
  const cap = entitlements.limits.maxClassrooms;
  if (cap && entitlements.usage.classrooms >= cap) {
    fail(
      'Your ' + (entitlements.planName ?? 'free') + ' plan allows ' + cap + ' active classroom' + (cap === 1 ? '' : 's') +
      '. Archive one or upgrade to add another.',
      402,
    );
  }
  return entitlements;
}

/**
 * Per-classroom seat cap. Pending invitations count as reserved seats when requested, so
 * a teacher cannot over-invite and then fail at acceptance time. A learner already seated
 * in this classroom is detected by the caller and skipped.
 */
export async function assertSeatAllowance(
  c: AppContext,
  classroom: { id: string; owner_id: string },
  options: { includePending?: boolean } = {},
): Promise<{ perClassroom: number; used: number; pending: number }> {
  const owner = await one<{ id: string; role: SessionUser['role'] }>(c, 'SELECT id, role FROM users WHERE id = ?', classroom.owner_id);
  if (!owner) fail('Classroom owner not found.', 404);
  const entitlements = await entitlementsFor(c, owner);
  const perClassroom = entitlements.limits.maxStudentsPerClassroom;
  if (!perClassroom) return { perClassroom: 0, used: 0, pending: 0 };
  const usedRow = await one<{ n: number }>(c,
    "SELECT COUNT(*) AS n FROM memberships WHERE classroom_id = ? AND role = 'student'", classroom.id);
  const pendingRow = await one<{ n: number }>(c,
    "SELECT COUNT(*) AS n FROM invitations WHERE classroom_id = ? AND status = 'pending' AND expires_at > ?",
    classroom.id, nowIso());
  const used = Number(usedRow?.n ?? 0);
  const pending = Number(pendingRow?.n ?? 0);
  if (used + (options.includePending ? pending : 0) >= perClassroom) {
    fail(
      'This classroom is full: ' + perClassroom + ' students per classroom on the ' +
      (entitlements.planName ?? 'free') + ' plan. Remove a student or upgrade the plan to add more.',
      402,
    );
  }
  return { perClassroom, used, pending };
}

/* ------------------------------------------------------------------ */
/* Payments                                                            */
/* ------------------------------------------------------------------ */

export type PaymentRow = {
  id: string; user_id: string; kind: 'subscription' | 'book'; plan_id: string | null; book_id: string | null;
  subscription_id: string | null; amount: number; currency: string; provider: string; provider_ref: string | null;
  status: 'pending' | 'paid' | 'failed' | 'refunded'; note: string; created_at: string; paid_at: string | null;
};

/** Adds `months` to a date, clamping the day so 31 Jan + 1 month stays in February. */
function addMonths(iso: string, months: number): string {
  const date = new Date(iso);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString();
}

export function periodMonths(period: string): number {
  if (period === 'yearly') return 12;
  if (period === 'quarterly') return 3;
  return 1;
}

/**
 * Activates (or extends) a plan for a user. Called by the admin console for manual/UPI
 * payments and by the provider webhook for online payments. The previous active
 * subscription is cancelled so exactly one plan is ever in force.
 */
export async function activateSubscription(
  c: AppContext,
  userId: string,
  plan: PlanRow,
  options: { months?: number; provider?: string; providerRef?: string | null; paymentId?: string | null; note?: string } = {},
): Promise<SubscriptionRow> {
  const now = nowIso();
  const months = options.months && options.months > 0 ? Math.min(36, Math.round(options.months)) : periodMonths(plan.billing_period);
  const current = await activeSubscription(c, userId);
  const startsAt = current && current.subscription.ends_at && Date.parse(current.subscription.ends_at) > Date.now()
    ? current.subscription.ends_at
    : now;
  const endsAt = addMonths(startsAt, months);
  await exec(c,
    "UPDATE subscriptions SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE user_id = ? AND status IN ('active', 'past_due')",
    now, now, userId);
  const id = uid('sub');
  await exec(c,
    `INSERT INTO subscriptions (id, user_id, plan_id, status, provider, provider_ref, starts_at, ends_at, created_at, updated_at)
     VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`,
    id, userId, plan.id, options.provider ?? 'manual', options.providerRef ?? null, startsAt, endsAt, now, now);
  if (options.paymentId) {
    await exec(c, "UPDATE payments SET status = 'paid', paid_at = ?, subscription_id = ? WHERE id = ?", now, id, options.paymentId);
  }
  return { id, user_id: userId, plan_id: plan.id, status: 'active', provider: options.provider ?? 'manual', provider_ref: options.providerRef ?? null, starts_at: startsAt, ends_at: endsAt, cancelled_at: null, created_at: now, updated_at: now };
}

/** The unlock row for a learner and book, if any. */
export async function entitlementFor(c: AppContext, userId: string, bookId: string) {
  return one<{ id: string; source: string; created_at: string }>(c,
    'SELECT id, source, created_at FROM book_entitlements WHERE user_id = ? AND book_id = ?', userId, bookId);
}

/** Grants a book unlock. Idempotent so a replayed webhook cannot duplicate rows. */
export async function grantBook(c: AppContext, userId: string, bookId: string, source: 'purchase' | 'grant' | 'free', options: { paymentId?: string | null; grantedBy?: string | null } = {}): Promise<void> {
  await exec(c,
    `INSERT OR IGNORE INTO book_entitlements (id, user_id, book_id, source, payment_id, granted_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    uid('ent'), userId, bookId, source, options.paymentId ?? null, options.grantedBy ?? null, nowIso());
}

/* ------------------------------------------------------------------ */
/* Razorpay adapter (optional)                                        */
/* ------------------------------------------------------------------ */

export function razorpayReady(c: AppContext): boolean {
  return Boolean(c.env.RAZORPAY_KEY_ID && c.env.RAZORPAY_KEY_SECRET);
}

function basicAuth(c: AppContext): string {
  return btoa((c.env.RAZORPAY_KEY_ID ?? '') + ':' + (c.env.RAZORPAY_KEY_SECRET ?? ''));
}

/**
 * Creates a provider order. With no provider keys configured the payment stays `manual`,
 * which is the supported demo/UPI flow: the learner sees instructions and an
 * administrator confirms the receipt.
 */
export async function createPayment(
  c: AppContext,
  user: SessionUser,
  options: { kind: 'subscription' | 'book'; amount: number; currency: string; planId?: string | null; bookId?: string | null; note?: string },
): Promise<{ payment: PaymentRow; checkout: { provider: 'razorpay' | 'manual'; keyId?: string; orderId?: string; amount: number; currency: string } }> {
  const id = uid('pay');
  const now = nowIso();
  let provider = 'manual';
  let providerRef: string | null = null;
  if (razorpayReady(c) && options.amount > 0) {
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { authorization: 'Basic ' + basicAuth(c), 'content-type': 'application/json' },
      body: JSON.stringify({
        amount: Math.round(options.amount * 100),
        currency: options.currency,
        receipt: id.slice(0, 40),
        notes: { kind: options.kind, userId: user.id, planId: options.planId ?? '', bookId: options.bookId ?? '' },
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
    if (!response.ok || !data.id) {
      fail('The payment provider rejected the request: ' + (data.error?.description ?? 'unknown error'), 502);
    }
    provider = 'razorpay';
    providerRef = data.id ?? null;
  }
  await exec(c,
    `INSERT INTO payments (id, user_id, kind, plan_id, book_id, amount, currency, provider, provider_ref, status, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    id, user.id, options.kind, options.planId ?? null, options.bookId ?? null, options.amount, options.currency,
    provider, providerRef, (options.note ?? '').slice(0, 200), now);
  const payment: PaymentRow = {
    id, user_id: user.id, kind: options.kind, plan_id: options.planId ?? null, book_id: options.bookId ?? null,
    subscription_id: null, amount: options.amount, currency: options.currency, provider, provider_ref: providerRef,
    status: 'pending', note: options.note ?? '', created_at: now, paid_at: null,
  };
  return {
    payment,
    checkout: { provider: provider === 'razorpay' ? 'razorpay' : 'manual', keyId: provider === 'razorpay' ? c.env.RAZORPAY_KEY_ID : undefined, orderId: providerRef ?? undefined, amount: options.amount, currency: options.currency },
  };
}

async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Verifies and applies a Razorpay webhook. Only `payment.captured` and `order.paid`
 * activate anything; every other event is acknowledged and ignored.
 */
export async function handleRazorpayWebhook(c: AppContext, rawBody: string, signature: string | undefined): Promise<{ handled: boolean; reason?: string }> {
  const secret = c.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) fail('Razorpay webhooks are not configured (RAZORPAY_WEBHOOK_SECRET missing).', 503);
  if (!signature) fail('Missing webhook signature.', 400);
  const expected = await hmacHex(secret, rawBody);
  if (!timingSafeEqual(expected, signature)) fail('Invalid webhook signature.', 401);
  let payload: { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string; status?: string } }; order?: { entity?: { id?: string } } } };
  try { payload = JSON.parse(rawBody); } catch { fail('Malformed webhook body.', 400); }
  const event = String(payload.event ?? '');
  if (!['payment.captured', 'order.paid'].includes(event)) return { handled: false, reason: 'ignored ' + event };
  const orderId = payload.payload?.payment?.entity?.order_id ?? payload.payload?.order?.entity?.id;
  if (!orderId) return { handled: false, reason: 'no order id' };
  const payment = await one<PaymentRow>(c, 'SELECT * FROM payments WHERE provider_ref = ?', orderId);
  if (!payment) return { handled: false, reason: 'unknown order' };
  if (payment.status === 'paid') return { handled: true, reason: 'already paid' };
  const now = nowIso();
  if (payment.kind === 'book' && payment.book_id) {
    await exec(c, "UPDATE payments SET status = 'paid', paid_at = ? WHERE id = ?", now, payment.id);
    await grantBook(c, payment.user_id, payment.book_id, 'purchase', { paymentId: payment.id });
  } else if (payment.kind === 'subscription' && payment.plan_id) {
    const plan = await findPlan(c, payment.plan_id);
    if (!plan) fail('The plan for this payment no longer exists.', 409);
    await activateSubscription(c, payment.user_id, plan, { provider: 'razorpay', providerRef: orderId, paymentId: payment.id });
  }
  return { handled: true };
}
