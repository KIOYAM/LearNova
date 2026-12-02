import { useState } from 'react';
import { BookStack3D, MarkGlyph } from '../components/effects';
import { cx } from '../ui';

type Props = { onDone: () => void; onSignIn: () => void };

function WavingPerson({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 240" className={className} aria-hidden>
      <ellipse cx="118" cy="226" rx="62" ry="10" fill="rgba(0,0,0,0.22)" />
      {/* waving arm */}
      <path d="M74 152c-16-8-30-24-34-40" stroke="#C9BEDC" strokeWidth="15" strokeLinecap="round" fill="none" />
      <path d="M40 112c-2-12 2-22 6-28" stroke="#C9BEDC" strokeWidth="14" strokeLinecap="round" fill="none" />
      <g stroke="#C9BEDC" strokeWidth="4" strokeLinecap="round">
        <path d="M32 88l-2-12" />
        <path d="M40 84l1-13" />
        <path d="M48 88l5-11" />
      </g>
      {/* torso */}
      <path d="M78 226c0-46 14-72 40-72s40 26 40 72z" fill="#FFFFFF" />
      <path d="M78 226c0-46 14-72 40-72" stroke="#E7E1F3" strokeWidth="2" fill="none" />
      {/* neck + head */}
      <path d="M108 152h20v16c0 8-20 8-20 0z" fill="#C9BEDC" />
      <ellipse cx="118" cy="126" rx="31" ry="34" fill="#EDE6F7" />
      <path d="M87 116c2-22 18-30 31-30 16 0 29 10 31 26-10-4-19-11-24-16-6 10-22 18-38 20z" fill="#8E7BB5" />
      <g fill="#4B3B66">
        <circle cx="108" cy="126" r="2.6" />
        <circle cx="130" cy="126" r="2.6" />
      </g>
      <path d="M112 140c3 4 9 4 12 0" stroke="#4B3B66" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M140 176c10 4 18 16 20 28" stroke="#EDE6F7" strokeWidth="13" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export default function Welcome({ onDone, onSignIn }: Props) {
  const [step, setStep] = useState(0);

  if (step === 0) {
    return (
      <div className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-[#DBEBFB] sm:items-center sm:justify-center sm:bg-paper sm:p-8">
        <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col overflow-hidden px-6 pb-8 pt-14 sm:min-h-[740px] sm:flex-none sm:justify-center sm:rounded-[40px] sm:bg-[#DBEBFB] sm:px-9 sm:pb-9 sm:pt-12 sm:shadow-[0_40px_100px_-46px_rgba(11,11,20,0.5)]">
          <h1 className="text-balance text-center text-[40px] font-extrabold leading-[1.06] tracking-[-0.035em] text-brand sm:text-[46px]">
            They read.
            <br />
            A lot.
          </h1>
          <div className="relative my-4 min-h-[300px] flex-1 sm:min-h-[380px]">
            <BookStack3D className="absolute inset-0" />
          </div>
          <button
            onClick={() => setStep(1)}
            className="w-full rounded-[14px] bg-brand py-4 text-[17px] font-bold text-white shadow-blue transition active:scale-[0.99]"
          >
            Continue
          </button>
          <button onClick={onSignIn} className="mt-4 text-center text-[13px] font-semibold text-[#4B6F94] hover:text-brand">
            I already have an account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-[#3B1B5C] text-white sm:items-center sm:justify-center sm:bg-paper sm:p-8">
      <div className="relative mx-auto flex w-full max-w-[480px] flex-1 flex-col overflow-hidden bg-[#3B1B5C] px-7 pb-10 pt-10 sm:min-h-[740px] sm:flex-none sm:rounded-[40px] sm:px-9 sm:pb-9 sm:pt-10 sm:shadow-[0_40px_100px_-46px_rgba(11,11,20,0.6)]">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <div className="absolute -left-24 -top-24 h-64 w-64 rounded-full bg-[#9B1D6E]" />
          <div className="absolute -left-16 top-[24%] h-52 w-52 rounded-full bg-[#2FB463]" />
          <div className="absolute -right-16 top-[18%] h-64 w-64 rounded-full bg-[#9B5CF0]" />
        </div>
        <div className="flex justify-end">
          <button onClick={onSignIn} className="text-[15px] font-medium text-white/60 transition hover:text-white">
            Already using Learnova? <span className="font-bold text-white">Log in</span>
          </button>
        </div>

        <div className="relative mx-auto mt-6 flex w-full max-w-[300px] flex-1 items-center justify-center">
          <WavingPerson className="h-auto w-[230px]" />
        </div>

        <div className="mt-6">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/70">
            <MarkGlyph className="h-3.5 w-3.5 text-white/80" /> Learnova
          </span>
          <h1 className="mt-4 text-balance text-[34px] font-extrabold leading-[1.08] tracking-[-0.035em] text-white sm:text-[40px]">
            Hi! Ready to learn a subject the fun way?
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-white/60">Let&apos;s set up your profile.</p>
        </div>

        <button
          onClick={onDone}
          className="mt-8 w-full rounded-full bg-[#E4F87C] py-4 text-[15px] font-extrabold uppercase tracking-[0.08em] text-[#2A1650] shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)] transition active:scale-[0.99]"
        >
          Get started
        </button>

        <div className="mt-6 flex items-center justify-center gap-2" aria-hidden>
          <span className={cx('h-1.5 rounded-full bg-white transition-all', step === 0 ? 'w-1.5' : 'w-6')} />
          <span className="h-1.5 w-1.5 rounded-full bg-white/35" />
        </div>
      </div>
    </div>
  );
}
