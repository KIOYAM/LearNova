import { useState } from 'react';
import { BellRing, Check, DollarSign, Lock, X } from 'lucide-react';
import { useRouter } from '../lib/router';
import { cx, useToast } from '../ui';

type Plan = 'annual' | 'monthly';

const STEPS = [
  { icon: Lock, title: 'Today: get instant access', body: 'Every classroom, book and study tool unlocks for 7 days with the annual plan.' },
  { icon: BellRing, title: 'In 5 days: trial reminder', body: 'We email you before anything is charged. Cancel any time.' },
  { icon: DollarSign, title: 'In 7 days: trial ends', body: 'You are billed for one year unless you cancel before this date.' },
];

export default function PlansPage() {
  const [plan, setPlan] = useState<Plan>('annual');
  const { navigate } = useRouter();
  const { notify } = useToast();

  return (
    <div className="min-h-[100dvh] bg-[#F5F4FB]">
      <div className="mx-auto w-full max-w-[560px] px-0 pb-10 pt-2 sm:px-4 sm:pt-8">
        <div className="animate-sheet-up rounded-t-[34px] bg-[#F7F6FC] px-5 pb-8 pt-4 sm:rounded-[34px] sm:px-7 sm:shadow-lift">
          <div className="flex items-center justify-center pb-2" aria-hidden>
            <span className="h-1.5 w-11 rounded-full bg-ink/20 sm:hidden" />
          </div>

          <div className="relative flex items-center justify-center">
            <button
              onClick={() => navigate('/')}
              aria-label="Close plans"
              className="absolute left-0 flex h-11 w-11 items-center justify-center rounded-full bg-white text-ink shadow-[0_8px_20px_-14px_rgba(11,11,20,.8)] transition hover:bg-paper"
            >
              <X className="h-5 w-5" />
            </button>
            <h1 className="text-[23px] font-extrabold tracking-[-0.03em]">Choose your plan</h1>
          </div>

          <div className="mt-6 space-y-4">
            <button
              onClick={() => setPlan('annual')}
              aria-pressed={plan === 'annual'}
              className={cx(
                'relative block w-full rounded-[18px] border-2 bg-white px-4 pb-4 pt-5 text-left transition',
                plan === 'annual' ? 'border-transparent shadow-[0_10px_26px_-20px_rgba(11,11,20,.9)]' : 'border-transparent',
              )}
            >
              <span className="absolute -top-2.5 left-4 rounded-full bg-sun px-2.5 py-1 text-[11px] font-extrabold text-[#3A2A08]">Best Value</span>
              <div className="flex items-start justify-between gap-3">
                <p className="text-[17px] font-extrabold text-ink">Annual + 7-day free trial</p>
                <span
                  className={cx(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white transition',
                    plan === 'annual' ? 'bg-[#2ED3A2]' : 'bg-ink/15',
                  )}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={3.5} />
                </span>
              </div>
              <p className="mt-2 text-ink">
                <span className="text-[28px] font-extrabold tracking-[-0.04em]">$49.98</span>
                <span className="ml-1 text-[15px] font-semibold text-ink-500">/ year</span>
              </p>
              <p className="mt-1 text-[13px] text-ink-500">Cancel up to 24 hours before the trial ends</p>
              <span
                className={cx('mt-3 block h-1.5 rounded-full transition', plan === 'annual' ? 'bg-[#9BA6FF]' : 'bg-transparent')}
                aria-hidden
              />
            </button>

            <button
              onClick={() => setPlan('monthly')}
              aria-pressed={plan === 'monthly'}
              className={cx(
                'block w-full rounded-[18px] border-2 bg-white px-4 py-5 text-left transition',
                plan === 'monthly' ? 'border-[#9BA6FF]' : 'border-transparent',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-[17px] font-extrabold text-ink">Monthly</p>
                <span
                  className={cx(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white transition',
                    plan === 'monthly' ? 'bg-[#2ED3A2]' : 'bg-ink/15',
                  )}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={3.5} />
                </span>
              </div>
              <p className="mt-2 text-ink">
                <span className="text-[28px] font-extrabold tracking-[-0.04em]">$14.98</span>
                <span className="ml-1 text-[15px] font-semibold text-ink-500">/ month</span>
              </p>
              <p className="mt-1 text-[13px] text-ink-500">Recurring billing. Cancel anytime.</p>
            </button>
          </div>

          <h2 className="mt-8 text-[17px] font-extrabold">How the annual plan with free trial works</h2>
          <ol className="mt-4 space-y-5">
            {STEPS.map((step, index) => (
              <li key={step.title} className="relative flex gap-3.5 pb-4 last:pb-0">
                {index < STEPS.length - 1 && (
                  <span className="absolute left-[15px] top-9 h-[calc(100%-1.5rem)] w-px bg-ink/15" aria-hidden />
                )}
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-ink-500 shadow-[0_2px_8px_rgba(11,11,20,.08)]">
                  <step.icon className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-[15px] font-extrabold text-ink">{step.title}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed text-ink-500">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>

          <button
            onClick={() => notify('Billing is not connected in this workspace yet. Ask your administrator to enable plans.', 'info')}
            className="mt-6 w-full rounded-full bg-sun py-4 text-[15px] font-extrabold text-[#3A2A08] shadow-[0_16px_30px_-22px_rgba(11,11,20,.9)] transition hover:brightness-[0.98] active:scale-[0.99]"
          >
            {plan === 'annual' ? 'Try free and subscribe' : 'Subscribe monthly'}
          </button>

          <button
            onClick={() => notify('Your administrator manages terms for this workspace.', 'info')}
            className="mt-4 w-full text-center text-[13px] font-semibold text-ink-400 hover:text-ink"
          >
            Terms and conditions
          </button>
        </div>
      </div>
    </div>
  );
}
