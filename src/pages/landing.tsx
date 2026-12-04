import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight, BadgeCheck, BookOpen, Bot, ClipboardList, Cpu, Download, GraduationCap,
  Lock, ScanLine, ShieldCheck, Smartphone, Users, Wand2,
} from 'lucide-react';
import { BrandTile, MarkGlyph } from '../components/effects';
import { Glass } from '../components/glass';
import { api } from '../lib/api';
import { cx } from '../ui';

type AppDownload = { android: { url: string; version: string; sizeBytes?: number } | null };

const FEATURES = [
  {
    icon: BookOpen,
    title: 'Import the book you already teach from',
    body: 'Drop in a PDF or DOCX. Learnova sections it and keeps the text exactly as published — no invented chapters.',
  },
  {
    icon: Wand2,
    title: 'Grounded question generation',
    body: 'Questions are generated against one section at the difficulty and count you pick, then land in a review queue. Nothing reaches a student unapproved.',
  },
  {
    icon: ClipboardList,
    title: 'Assessments graded on the server',
    body: 'Timers, attempt limits, late entry and answer release are enforced by the Worker, never by the browser.',
  },
  {
    icon: Users,
    title: 'Classrooms and student seats',
    body: 'Invite by email, assign rooms, and let the platform administrator cap how many students each teacher can licence.',
  },
];

const STEPS = [
  { title: 'Import a book', body: 'PDF or DOCX in, sections and pages out. The text stays exactly as published.', icon: BookOpen },
  { title: 'Generate and approve', body: 'Choose a section and a difficulty. Approve what you like, discard the rest. Drafts stay invisible to students.', icon: Wand2 },
  { title: 'Publish an assessment', body: 'Attach approved questions to a classroom assessment, pick the window, and watch results land per student.', icon: BadgeCheck },
];

const ROLES = [
  { name: 'Students', icon: GraduationCap, points: ['A catalogue of the books your teachers published', 'Timed assessments with instant feedback in learning mode', 'Per-question review once your teacher releases answers'] },
  { name: 'Teachers', icon: Users, points: ['Classrooms, materials and shareable books', 'AI question generation with an approval queue', 'Results per student, with a review of every attempt'] },
  { name: 'Administrators', icon: ShieldCheck, points: ['Seats, limits and professions from one settings page', 'Publish queue for every book on the platform', 'Audit trail for every privileged action'] },
];

/** Reveal-on-scroll wrapper: fades up once, then stops observing. */
function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(true); return; }
    const observer = new IntersectionObserver(
      entries => entries.forEach(entry => { if (entry.isIntersecting) { setShown(true); observer.disconnect(); } }),
      { rootMargin: '-10% 0px -10% 0px', threshold: 0.1 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={cx('reveal', shown && 'is-visible', className)} style={{ transitionDelay: shown ? delay + 'ms' : '0ms' }}>
      {children}
    </div>
  );
}

/** One quiet icon, 18px, stroke 1.5, muted text color. */
function FeatureIcon({ icon: Icon, tone }: { icon: typeof BookOpen; tone?: string }) {
  return (
    <span className={cx('flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[12px] bg-ink/[0.04]', tone)}>
      <Icon className="h-5 w-5 text-ink-500" aria-hidden />
    </span>
  );
}

/** Code-built product preview: an open book section beside a grounded question card. */
function ProductPreview() {
  return (
    <div className="relative h-[520px] w-full overflow-hidden rounded-[24px] border border-ink/[0.08] bg-white shadow-card">
      {/* Left: the book section being taught. */}
      <div className="absolute inset-0 flex items-end">
        <div className="h-[60%] w-full bg-ink/[0.06] rounded-b-[24px]" />
        <div className="absolute inset-x-0 bottom-0 p-6 pb-10">
          <p className="text-[11px] font-bold text-ink-400 tracking-[0.02em]">Section 3 · Algebra — Quadratic equations</p>
          <p className="mt-1 text-[20px] font-extrabold text-ink leading-tight">Factorising the difference of two squares</p>
          <p className="mt-3 max-w-[34ch] text-[14px] text-ink-500 leading-relaxed">
            x² − 9 splits into (x − 3)(x + 3). The section below is what students read before the assessment.
          </p>
        </div>
      </div>

      {/* Right: the grounded question card, floating over the bottom edge. */}
      <div className="absolute -bottom-6 left-6 right-6 bottom-6 flex gap-3">
        <div className="flex-1 rounded-[18px] border border-ink/[0.08] bg-white p-5 shadow-[0_24px_48px_-20px_rgba(11,11,20,0.18)]">
          <div className="flex items-center gap-2 mb-3">
            <BadgeCheck className="h-4 w-4 text-good" aria-hidden />
            <p className="text-[11px] font-bold text-ink-400">Approved question · Q3 of 5</p>
          </div>
          <p className="text-[15px] font-extrabold text-ink leading-snug mb-3">Factor x² − 9</p>
          <ul className="space-y-2">
            <li className="flex items-start gap-2 rounded-[10px] border border-ink/[0.08] bg-ink/[0.02] p-3 text-[14px] text-ink">
              <span className="mt-0.5 shrink-0 w-5 text-center text-[13px] font-bold text-brand">A</span>
              (x − 3)(x + 3)
            </li>
            <li className="flex items-start gap-2 rounded-[10px] border border-ink/10 bg-white p-3 text-[14px] text-ink-500 hover:border-brand/50 transition-colors">
              <span className="mt-0.5 shrink-0 w-5 text-center text-[13px] font-bold text-ink-400">B</span>
              (x − 9)(x + 1)
            </li>
          </ul>
          <p className="mt-4 flex items-center gap-1 text-[12px] font-bold text-ink-500">
            Server-graded <span className="w-px h-3 bg-ink/[0.15]" aria-hidden /> Answer released after the window closes
          </p>
        </div>

        <div className="flex-none w-[260px] rounded-[18px] border border-ink/[0.08] bg-white p-4 shadow-[0_24px_48px_-20px_rgba(11,11,20,0.18)]">
          <p className="text-[11px] font-bold text-ink-400 mb-2">Attempt review</p>
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-[10px] bg-ink/[0.02] p-2">
              <span className="text-[12px] font-bold text-ink">Score</span>
              <span className="text-[14px] font-extrabold text-brand num">2 / 5</span>
            </div>
            <div className="flex items-center gap-2 rounded-[10px] border border-ink/[0.08] bg-white p-2">
              <span className="h-1.5 w-[60%] rounded-full bg-ink/[0.08]" aria-hidden />
              <span className="text-[11px] font-bold text-ink-500">40% · released</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Landing({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  const [download, setDownload] = useState<AppDownload['android']>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api.get<AppDownload>('/api/public/app')
      .then(data => setDownload(data.android))
      .catch(() => setDownload(null))
      .finally(() => setLoaded(true));
  }, []);

  return (
    <div className="min-h-[100dvh] bg-paper text-ink">
      <header className="sticky top-0 z-40 border-b border-ink/[0.06] bg-paper/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandTile size={34} />
            <span className="font-display text-[19px] font-extrabold tracking-tight">Learnova</span>
          </div>
          <nav className="hidden items-center gap-7 text-[13px] font-semibold text-ink-500 md:flex">
            <a className="transition hover:text-ink" href="#features">Features</a>
            <a className="transition hover:text-ink" href="#how">How it works</a>
            <a className="transition hover:text-ink" href="#roles">For your team</a>
            <a className="transition hover:text-ink" href="#mobile">Android app</a>
          </nav>
          <div className="flex items-center gap-2">
            <button onClick={onSignIn} className="text-[13px] font-bold text-ink-500 transition hover:text-ink">Sign in</button>
            <button onClick={onStart} className="rounded-full bg-ink px-5 py-2.5 text-[14px] font-bold text-white shadow-[0_10px_24px_-12px_rgba(11,11,20,0.4)] transition hover:bg-brand-dark">
              Get started
            </button>
          </div>
        </div>
      </header>

      <section className="relative px-4 sm:px-6 lg:px-8">
        <Reveal>
          <div className="mx-auto max-w-5xl lg:grid lg:grid-cols-[1fr_0.9fr] lg:gap-10 lg:items-center py-24 lg:py-32">
            <div className="lg:col-span-1">
              <Glass className="mb-6 inline-flex" radius={999} padding="6px 14px" mode="prominent">
                <span className="inline-flex items-center gap-2">
                  <ScanLine className="h-3.5 w-3.5 text-ink-400" aria-hidden />
                  <span className="text-[12px] font-bold text-ink-500 tracking-[0.02em]">Server-enforced grading</span>
                </span>
              </Glass>
              <h1 className="text-balance font-display text-[40px] font-extrabold leading-[1.05] tracking-[-0.025em] sm:text-[56px] lg:text-[60px]">
                Read the book.<br />
                <span className="text-brand">Master the exam.</span>
              </h1>
              <p className="mt-6 max-w-[48ch] text-[16px] leading-relaxed text-ink-500 sm:text-[18px]">
                Learnova turns the material your teachers already have into grounded questions, timed assessments and per-student results — every answer graded on the server, never in the browser.
              </p>
              <div className="mt-10 flex flex-wrap items-center gap-4">
                <button onClick={onStart} className="group inline-flex items-center gap-2 rounded-[12px] bg-brand px-7 py-4 text-[16px] font-bold text-white shadow-blue transition hover:bg-brand-dark hover:-translate-y-0.5">
                  Get started free
                  <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden />
                </button>
                <button onClick={onSignIn} className="inline-flex items-center gap-2 rounded-[12px] border border-ink/15 px-7 py-4 text-[16px] font-bold text-ink transition hover:border-ink/30 hover:bg-paper">
                  Sign in
                </button>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-[12px] font-bold text-ink-400 tracking-[0.02em]">
                <span className="inline-flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" aria-hidden /> Session cookies only</span>
                <span className="inline-flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5" aria-hidden /> Runs on Cloudflare Workers</span>
              </div>
            </div>

            <div className="lg:col-span-1">
              <Reveal delay={60}>
                <ProductPreview />
              </Reveal>
            </div>
          </div>
        </Reveal>
      </section>

      <section id="features" className="mx-auto max-w-5xl px-4 py-24 sm:px-6 lg:py-32 lg:px-8">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[12px] font-bold text-brand tracking-[0.02em]">What it does</p>
              <h2 className="mt-2 max-w-[28ch] font-display text-[32px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[40px]">
                From a book chapter to a graded assessment.
              </h2>
            </div>
          </div>
          <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feature, index) => (
              <Reveal key={feature.title} delay={index * 40}>
                <div className="h-full rounded-[16px] border border-ink/[0.07] bg-white p-7 shadow-card transition-colors hover:border-ink/20">
                  <FeatureIcon icon={feature.icon} />
                  <h3 className="mt-5 text-[16px] font-extrabold text-ink leading-snug">{feature.title}</h3>
                  <p className="mt-3 text-[14px] leading-relaxed text-ink-500">{feature.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </Reveal>
      </section>

      <section id="how" className="mx-auto max-w-5xl px-4 py-24 sm:px-6 lg:py-32 lg:px-8">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[12px] font-bold text-brand tracking-[0.02em]">How it works</p>
              <h2 className="mt-2 max-w-[28ch] font-display text-[32px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[40px]">Three steps, one loop.</h2>
            </div>
          </div>
          <div className="mt-14 grid gap-6 lg:grid-cols-3">
            {STEPS.map((step, index) => (
              <Reveal key={step.title} delay={index * 40}>
                <div className="h-full rounded-[16px] border border-ink/[0.07] bg-white p-7 shadow-card">
                  <span className="inline-flex h-[46px] w-[46px] items-center justify-center rounded-[12px] bg-ink/[0.04] text-ink-500 font-display text-[30px] font-extrabold">
                    {index + 1}
                  </span>
                  <step.icon className="mt-5 h-5 w-5 text-brand" aria-hidden />
                  <h3 className="mt-4 text-[16px] font-extrabold text-ink">{step.title}</h3>
                  <p className="mt-3 text-[14px] leading-relaxed text-ink-500">{step.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </Reveal>
      </section>

      <section id="roles" className="mx-auto max-w-5xl px-4 py-24 sm:px-6 lg:py-32 lg:px-8">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[12px] font-bold text-brand tracking-[0.02em]">Built for three people</p>
              <h2 className="mt-2 max-w-[30ch] font-display text-[32px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[40px]">Same platform, three different jobs.</h2>
            </div>
          </div>
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {ROLES.map((role, index) => (
              <Reveal key={role.name} delay={index * 40}>
                <div className="h-full rounded-[16px] border border-ink/[0.07] bg-white p-7 shadow-card">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand-soft text-brand">
                      <role.icon className="h-4 w-4" aria-hidden />
                    </span>
                    <h3 className="text-[16px] font-extrabold text-ink">{role.name}</h3>
                  </div>
                  <ul className="mt-5 space-y-3">
                    {role.points.map(point => (
                      <li key={point} className="flex gap-2.5 text-[14px] leading-relaxed text-ink-500">
                        <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-good" aria-hidden />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>
        </Reveal>
      </section>

      <section id="mobile" className="mx-auto max-w-5xl px-4 pb-32 sm:px-6 lg:pb-40 lg:px-8">
        <Reveal>
          <div className="relative overflow-hidden rounded-[24px] border border-ink/[0.08] bg-white p-8 sm:p-12 shadow-card">
            <div className="grid items-center gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:gap-14">
              <div>
                <div className="flex items-center gap-2 text-[12px] font-bold text-brand tracking-[0.02em]">
                  <Smartphone className="h-4 w-4" aria-hidden /> Learnova for Android
                </div>
                <h2 className="mt-3 max-w-[28ch] font-display text-[32px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[40px]">
                  The same account, the same results, in your pocket.
                </h2>
                <p className="mt-5 max-w-[46ch] text-[15px] leading-relaxed text-ink-500">
                  Sign in with the account you already use on the web. Classrooms, assessments and results come from the same server, so an attempt graded on the phone appears in the teacher&rsquo;s results immediately.
                </p>
                <div className="mt-10 flex flex-wrap items-center gap-4">
                  {download ? (
                    <a
                      href={download.url}
                      className="inline-flex items-center gap-2 rounded-[12px] bg-ink px-6 py-4 text-[15px] font-bold text-white shadow-[0_16px_36px_-18px_rgba(11,11,20,0.3)] transition hover:bg-brand-dark hover:-translate-y-0.5"
                      download
                    >
                      <Download className="h-4 w-4" aria-hidden />
                      Download APK
                      <span className="ml-2 flex items-center gap-1 rounded-full bg-ink/[0.08] px-2 py-0.5 text-[11px] font-bold text-ink-600">
                        v{download.version}{download.sizeBytes ? ' · ' + (download.sizeBytes / (1024 * 1024)).toFixed(1) + ' MB' : ''}
                      </span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-2 rounded-[12px] border border-ink/15 px-6 py-4 text-[14px] font-bold text-ink-500 transition hover:border-ink/30">
                      <Download className="h-4 w-4" aria-hidden />
                      {loaded ? 'Android build is being prepared' : 'Checking for the Android build…'}
                    </span>
                  )}
                  <button onClick={onStart} className="inline-flex items-center gap-2 rounded-[12px] border border-ink/15 px-6 py-4 text-[15px] font-bold text-ink transition hover:border-ink/30 hover:bg-paper">
                    Use it in the browser
                  </button>
                </div>
                <p className="mt-4 text-[11px] text-ink-400">
                  Android 8.0 and newer. Installing from a download may require allowing &ldquo;install unknown apps&rdquo; for your browser.
                </p>
              </div>

              <div className="mx-auto w-[220px] shrink-0">
                <div className="relative rounded-[26px] border border-ink/[0.12] bg-white p-2 shadow-[0_24px_48px_-20px_rgba(11,11,20,0.12)]">
                  <div className="overflow-hidden rounded-[20px] bg-paper">
                    <div className="flex items-center justify-between bg-white px-3 py-2 text-[9px] font-bold text-ink-400">
                      <span>9:41</span>
                      <span>Learnova</span>
                    </div>
                    <div className="space-y-2 px-3 pb-3 pt-2">
                      <div className="rounded-xl bg-white p-2.5 shadow-sm">
                        <p className="text-[8px] font-bold text-ink-400">Open now</p>
                        <p className="mt-0.5 text-[11px] font-extrabold leading-tight text-ink">Algebra Practice</p>
                        <div className="mt-1.5 flex items-center gap-1">
                          <span className="h-1.5 flex-1 rounded-full bg-brand" />
                          <span className="text-[8px] font-bold text-brand">40%</span>
                        </div>
                      </div>
                      <div className="rounded-xl bg-white p-2.5 shadow-sm">
                        <p className="text-[8px] font-bold text-ink-400">Question 3 of 5</p>
                        <p className="mt-0.5 text-[9.5px] font-semibold leading-snug text-ink">Factor x² − 9</p>
                        <div className="mt-1.5 space-y-1">
                          <div className="rounded-md bg-good-soft px-1.5 py-1 text-[8px] font-bold text-good">A · (x−3)(x+3)</div>
                          <div className="rounded-md border border-ink/10 px-1.5 py-1 text-[8px] text-ink-500">B · (x−9)(x+1)</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between rounded-xl bg-ink px-2.5 py-2">
                        <p className="text-[8px] font-bold text-ink-500">Score</p>
                        <p className="text-[12px] font-extrabold text-brand num">2 / 5</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-around border-t border-ink/10 bg-white px-2 py-1.5 text-[7px] font-bold text-ink-400">
                      <span className="text-brand">Home</span><span>Explore</span><span>Classes</span><span>Profile</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-32 sm:px-6 lg:pb-40 lg:px-8">
        <Reveal>
          <div className="relative overflow-hidden rounded-[24px] border border-ink/[0.08] bg-white p-10 sm:p-14 text-center shadow-card">
            <div className="relative mx-auto max-w-[46ch]">
              <div className="mx-auto mb-5 w-fit"><BrandTile size={56} className="text-brand" /></div>
              <h2 className="font-display text-[32px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[40px]">Bring your own book. Publish in an afternoon.</h2>
              <p className="mt-4 text-[15px] text-ink-500 leading-relaxed">
                Create a teacher account, import a chapter and generate your first approved questions in the next ten minutes.
              </p>
              <div className="mt-10 flex flex-wrap justify-center gap-4">
                <button onClick={onStart} className="inline-flex items-center gap-2 rounded-[12px] bg-brand px-7 py-4 text-[15px] font-bold text-white shadow-blue transition hover:bg-brand-dark hover:-translate-y-0.5">
                  Create an account <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
                <button onClick={onSignIn} className="inline-flex items-center gap-2 rounded-[12px] border border-ink/15 px-7 py-4 text-[15px] font-bold text-ink transition hover:border-ink/30 hover:bg-paper">
                  I already have one
                </button>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-ink/[0.07] bg-white/60">
        <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:py-12 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-brand text-white"><MarkGlyph className="h-4 w-4" /></span>
            <span className="text-[13px] font-bold text-ink">Learnova</span>
            <span className="text-[12px] text-ink-400">Read, practise, master.</span>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-[12px] font-bold text-ink-500 tracking-[0.02em]">
            <a className="transition hover:text-ink" href="#features">Features</a>
            <a className="transition hover:text-ink" href="#mobile">Android</a>
            <button className="transition hover:text-ink" onClick={onSignIn}>Sign in</button>
            <span className="inline-flex items-center gap-1.5 text-ink-400"><Bot className="h-3.5 w-3.5" aria-hidden /> Grounded AI</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
