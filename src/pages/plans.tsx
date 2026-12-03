import { useEffect, useState } from 'react';
import { BadgeCheck, Check, CreditCard, Loader2, Lock, Sparkles, X } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useRouter } from '../lib/router';
import { useUser } from '../lib/user';
import type { Plan, SubscriptionResponse } from '../lib/types';
import { Modal, useToast } from '../ui';
import { openRazorpayCheckout } from '../lib/razorpay';

/**
 * Pricing page.
 *
 * Every number on this screen (price, currency, classroom and seat caps, feature bullets)
 * comes from GET /api/plans, which reads subscription_plans. The page never keeps its own
 * copy of a price, so an administrator edit applies on the next load.
 */

const PERIOD_LABEL: Record<Plan['billingPeriod'], string> = {
  monthly: '/ month',
  quarterly: '/ quarter',
  yearly: '/ year',
};

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return currency + ' ' + amount;
  }
}

function limitLabel(value: number): string {
  return value === 0 ? 'Unlimited' : String(value);
}


export default function PlansPage() {
  const user = useUser();
  const { navigate } = useRouter();
  const { notify } = useToast();
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState<{ reference: string; instructions: string } | null>(null);

  const plans = useAsync(() => api.get<{ plans: Plan[]; payment: { provider: string; currency: string } }>('/api/plans'), []);
  const subscription = useAsync(() => api.get<SubscriptionResponse>('/api/subscription'), []);

  const current = subscription.data?.entitlements;
  const list = plans.data?.plans ?? [];

  // Preselect the cheapest plan once the list arrives.
  useEffect(() => {
    if (!selected && list.length) setSelected(list[0].id);
  }, [list, selected]);

  async function choose(plan: Plan) {
    setBusy(true);
    try {
      const result = await api.post<{
        payment: { id: string };
        checkout: { provider: 'razorpay' | 'manual'; keyId?: string; orderId?: string; amount: number; currency: string };
        manual: { reference: string; instructions: string } | null;
      }>('/api/subscription/checkout', { planId: plan.id });
      if (result.checkout.provider === 'razorpay' && result.checkout.keyId && result.checkout.orderId) {
        await openRazorpayCheckout({
          keyId: result.checkout.keyId,
          orderId: result.checkout.orderId,
          amount: result.checkout.amount,
          currency: result.checkout.currency,
          name: plan.name,
          description: plan.name + ' plan',
          onPaid: async () => {
            notify('Payment received. Your plan activates as soon as the provider confirms it.', 'success');
            await subscription.reload();
          },
        });
      } else if (result.manual) {
        setManual(result.manual);
      }
      await subscription.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#F5F4FB]">
      <div className="mx-auto w-full max-w-[1120px] px-4 pb-16 pt-3 sm:px-6 sm:pt-8">
        <div className="animate-sheet-up rounded-[26px] bg-[#F7F6FC] px-4 pb-8 pt-4 sm:rounded-[34px] sm:px-7 sm:shadow-lift">
          <div className="flex items-center justify-between">
            <button
              onClick={() => navigate('/')}
              aria-label="Close plans"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-ink shadow-[0_8px_20px_-14px_rgba(11,11,20,.8)] transition hover:bg-paper"
            >
              <X className="h-5 w-5" />
            </button>
            <h1 className="text-[23px] font-extrabold tracking-[-0.03em]">Choose your plan</h1>
            <span className="w-11" aria-hidden />
          </div>

          {current && (
            <div className="mt-5 flex flex-wrap items-center gap-2 rounded-2xl bg-white px-4 py-3 ring-1 ring-ink/[0.06]">
              <BadgeCheck className="h-4 w-4 text-[#0F9D58]" aria-hidden />
              <p className="text-[13px] font-bold">
                {current.source === 'admin'
                  ? 'Administrator account — no plan required'
                  : current.planName
                    ? current.planName + ' plan · ' + (current.status === 'active' ? 'active' : current.status)
                    : 'Free allowance'}
              </p>
              {current.endsAt && (
                <p className="text-[12px] text-ink-500">Renews {new Date(current.endsAt).toLocaleDateString()}</p>
              )}
              <p className="ml-auto text-[12px] font-semibold text-ink-500">
                {current.usage.classrooms}/{limitLabel(current.limits.maxClassrooms)} classrooms ·{' '}
                {current.usage.students} students
              </p>
            </div>
          )}

          <p className="mx-auto mt-6 max-w-[560px] text-center text-[14px] leading-relaxed text-ink-500">
            Plans set how many classrooms you can run and how many students each classroom holds.
            Every plan includes the full question engine, assessments and marketplace tools.
          </p>

          {plans.loading && !plans.data ? (
            <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-ink-400" /></div>
          ) : plans.error ? (
            <p className="mt-8 rounded-xl bg-white px-4 py-3 text-center text-sm text-ink-500">{plans.error}</p>
          ) : (
            <div className="mt-7 grid gap-4 sm:grid-cols-3">
              {list.map(plan => {
                const active = current?.planId === plan.id && current.status === 'active';
                return (
                  <button
                    key={plan.id}
                    onClick={() => setSelected(plan.id)}
                    aria-pressed={selected === plan.id}
                    className={
                      'relative flex flex-col rounded-[20px] border-2 bg-white p-5 text-left transition ' +
                      (selected === plan.id ? 'border-[#9BA6FF] shadow-[0_18px_36px_-28px_rgba(11,11,20,.9)]' : 'border-transparent')
                    }
                  >
                    {plan.highlight && (
                      <span className="absolute -top-2.5 left-4 inline-flex items-center gap-1 rounded-full bg-sun px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-[#3A2A08]">
                        <Sparkles className="h-3 w-3" aria-hidden /> Most popular
                      </span>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[17px] font-extrabold text-ink">{plan.name}</p>
                      {active
                        ? <span className="rounded-full bg-[#E7F8F1] px-2 py-0.5 text-[10px] font-extrabold text-[#0A6B45]">Current</span>
                        : (
                          <span className={'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white ' + (selected === plan.id ? 'bg-[#2ED3A2]' : 'bg-ink/15')}>
                            <Check className="h-3.5 w-3.5" strokeWidth={3.5} />
                          </span>
                        )}
                    </div>
                    <p className="mt-1 min-h-[34px] text-[12px] leading-snug text-ink-500">{plan.tagline}</p>
                    <p className="mt-3 text-ink">
                      <span className="text-[27px] font-extrabold tracking-[-0.04em]">{money(plan.price, plan.currency)}</span>
                      <span className="ml-1 text-[13px] font-semibold text-ink-500">{PERIOD_LABEL[plan.billingPeriod]}</span>
                    </p>
                    <p className="mt-2 text-[12px] font-semibold text-ink-500">
                      {limitLabel(plan.maxClassrooms)} classrooms · {limitLabel(plan.maxStudentsPerClassroom)} students each
                    </p>
                    <ul className="mt-3 space-y-1.5">
                      {plan.features.map(feature => (
                        <li key={feature} className="flex items-start gap-2 text-[12.5px] text-ink-600">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F9D58]" aria-hidden />
                          {feature}
                        </li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>
          )}

          {user.role !== 'admin' && (
            <div className="mt-6 flex flex-col items-center gap-3">
              <button
                disabled={busy || !selected}
                onClick={() => {
                  const plan = list.find(item => item.id === selected);
                  if (plan) void choose(plan);
                }}
                className="inline-flex w-full max-w-[420px] items-center justify-center gap-2 rounded-full bg-sun py-4 text-[15px] font-extrabold text-[#3A2A08] shadow-[0_16px_30px_-22px_rgba(11,11,20,.9)] transition hover:brightness-[0.98] disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CreditCard className="h-4 w-4" aria-hidden />}
                Subscribe
              </button>
              <p className="inline-flex items-center gap-1.5 text-[12px] text-ink-400">
                <Lock className="h-3 w-3" aria-hidden />
                Activated by your administrator after the payment is confirmed.
              </p>
            </div>
          )}
        </div>
      </div>

      <Modal open={Boolean(manual)} onClose={() => setManual(null)} title="Complete your payment"
        footer={<button onClick={() => setManual(null)} className="btn btn-primary">Done</button>}>
        {manual && (
          <div className="space-y-3 text-[14px] leading-relaxed text-ink-600">
            <p>{manual.instructions}</p>
            <p className="rounded-xl bg-paper px-3 py-2 font-mono text-[12px] text-ink">{manual.reference}</p>
            <p className="text-[12px] text-ink-400">
              Once confirmed, this page shows your new plan. You can keep using the free allowance in the meantime.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
