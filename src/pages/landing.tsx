import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight, BadgeCheck, BookOpen, Bot, ClipboardList, Cpu, Download, GraduationCap, Lock,
  ScanLine, ShieldCheck, Smartphone, Sparkles, Users, Wand2,
} from 'lucide-react';
import { Aurora, BookStack3D, BrandTile, GrainWash, LiquidMark, MarkGlyph, prefersReducedMotion } from '../components/effects';
import { Glass } from '../components/glass';
import { api } from '../lib/api';
import { cx } from '../ui';

type AppDownload = { android: { url: string; version: string; sizeBytes?: number } | null };

const FEATURES = [
  { icon: ScanLine, title: 'Import the book you already teach from', body: 'Drop in a PDF or DOCX. Learnova sections it and keeps the text as published — no invented chapters.', tone: 'from-[#0B57FF] to-[#4F86FF]' },
  { icon: Wand2, title: 'Grounded question generation', body: 'Questions are generated against one section at the difficulty and count you pick, then land in a review queue. Nothing reaches a student unapproved.', tone: 'from-[#6E4BF0] to-[#B06BFF]' },
  { icon: ClipboardList, title: 'Assessments graded on the server', body: 'Timers, attempt limits, late entry and answer release are enforced by the Worker, never by the browser.', tone: 'from-[#FF7A1A] to-[#FFB25E]' },
  { icon: Users, title: 'Classrooms and student seats', body: 'Invite by email, assign rooms, and let the platform administrator cap how many students each teacher can licence.', tone: 'from-[#1D9E6B] to-[#54C99A]' },
  { icon: BookOpen, title: 'A library students can actually see', body: 'Publish a book to your students or to fellow teachers. Unpublish it and it leaves their catalogue immediately.', tone: 'from-[#0B3FC4] to-[#2B7BFF]' },
  { icon: ShieldCheck, title: 'One auditable platform', body: 'Every account change, publish and grading event is written to an audit log. Admins see the roster, the seats and the settings in one place.', tone: 'from-[#4B3B66] to-[#8E7BB5]' },
];

const STEPS = [
  { title: 'Import a book', body: 'PDF or DOCX in, sections and pages out. The text stays exactly as published — no paraphrase, no padding.', icon: BookOpen },
  { title: 'Generate and approve', body: 'Choose a section and a difficulty. Approve what you like, discard the rest. Drafts stay invisible to students.', icon: Wand2 },
  { title: 'Publish an assessment', body: 'Attach approved questions to a classroom assessment, pick the window, and watch results land per student.', icon: BadgeCheck },
];

const ROLES = [
  { name: 'Students', icon: GraduationCap, points: ['A catalogue of the books your teachers published', 'Timed assessments with instant feedback in learning mode', 'Per-question review once your teacher releases answers'] },
  { name: 'Teachers', icon: Users, points: ['Classrooms, materials and shareable books', 'AI question generation with an approval queue', 'Results per student, with a review of every attempt'] },
  { name: 'Administrators', icon: ShieldCheck, points: ['Seats, limits and professions from one settings page', 'Publish queue for every book on the platform', 'Audit trail for every privileged action'] },
];

/** Reveal-on-scroll wrapper: adds a class once, then stops observing. */
function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (prefersReducedMotion()) { setShown(true); return; }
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

/** Pointer-tracked tilt for a card; flat when motion is reduced. */
function TiltCard({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || prefersReducedMotion()) return;
    let frame = 0;
    const onMove = (event: PointerEvent) => {
      const rect = node.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width - 0.5;
      const py = (event.clientY - rect.top) / rect.height - 0.5;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        node.style.transform = 'perspective(900px) rotateX(' + (-py * 5).toFixed(2) + 'deg) rotateY(' + (px * 5).toFixed(2) + 'deg) translateY(-2px)';
      });
    };
    const onLeave = () => {
      cancelAnimationFrame(frame);
      node.style.transform = '';
    };
    node.addEventListener('pointermove', onMove);
    node.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return <div ref={ref} className={cx('will-change-transform', className)}>{children}</div>;
}

/** Counts up to the target once visible; plain value for reduced-motion users. */
function Counter({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);
  const [n, setN] = useState(prefersReducedMotion() ? value : 0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (prefersReducedMotion()) { setN(value); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setShown(true); observer.disconnect(); }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [value]);

  useEffect(() => {
    if (!shown) return;
    const started = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - started) / 900);
      setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shown, value]);

  return <span ref={ref}>{n}</span>;
}

function formatSize(bytes?: number) {
  if (!bytes) return null;
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? mb.toFixed(1) + ' MB' : Math.round(bytes / 1024) + ' KB';
}

export default function Landing({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  const [download, setDownload] = useState<AppDownload['android']>(null);
  const [loaded, setLoaded] = useState(false);

  // The APK link is deployment configuration, not a build-time constant: the Worker reads
  // ANDROID_APK_URL, so a fresh build goes live without shipping new front-end code.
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
            <button onClick={onSignIn} className="rounded-full px-3 py-2 text-[13px] font-bold text-ink-600 transition hover:text-ink">Sign in</button>
            <button onClick={onStart} className="rounded-full bg-ink px-4 py-2 text-[13px] font-bold text-white shadow-[0_10px_24px_-12px_rgba(11,11,20,0.9)] transition hover:bg-brand">
              Get started
            </button>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <Aurora />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(6,18,48,0.3)_0%,rgba(6,18,48,0.55)_55%,#F7F5F0_100%)]" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:pb-28 lg:pt-20">
          <div className="text-white">
            <Glass className="mb-5 inline-flex" radius={999} padding="6px 14px" mode="prominent">
              <span className="inline-flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                <span className="text-[12px] font-bold tracking-wide">Now with per-student attempt review</span>
              </span>
            </Glass>
            <h1 className="text-balance font-display text-[42px] font-extrabold leading-[1.02] tracking-[-0.03em] sm:text-[62px]">
              Read the book.<br />
              {/* A solid tint, not a gradient-clipped headline: the playbook lists gradient
                  headline text as a hard-floor tell, so the emphasis comes from the tint. */}
              <span className="text-[#DCE9FF]">Master the exam.</span>
            </h1>
            <p className="mt-5 max-w-[52ch] text-[15px] leading-relaxed text-white/75 sm:text-[17px]">
              Learnova turns the material your teachers already have into grounded questions, timed assessments and
              per-student results — with every answer graded on the server, never in the browser.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button onClick={onStart} className="group inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-[15px] font-extrabold text-ink shadow-[0_18px_40px_-18px_rgba(0,0,0,0.65)] transition hover:-translate-y-0.5">
                Start free
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden />
              </button>
              <a href="#mobile" className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-3.5 text-[14px] font-bold text-white/90 backdrop-blur transition hover:border-white/50 hover:text-white">
                <Smartphone className="h-4 w-4" aria-hidden /> Android app
              </a>
            </div>
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] font-semibold text-white/60">
              <span className="inline-flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" aria-hidden /> Session cookies only</span>
              <span className="inline-flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5" aria-hidden /> Runs on Cloudflare Workers</span>
              <span className="inline-flex items-center gap-1.5"><BadgeCheck className="h-3.5 w-3.5" aria-hidden /> Server-enforced grading</span>
            </div>
          </div>

          <Reveal delay={80} className="relative">
            <div className="relative mx-auto w-full max-w-[440px]">
              <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[32px] border border-white/20 bg-white/[0.06] shadow-[0_50px_120px_-50px_rgba(0,0,0,0.7)] backdrop-blur-sm">
                <GrainWash className="opacity-60" />
                <BookStack3D className="absolute inset-0" />
                <div className="absolute left-4 top-4">
                  <Glass radius={18} padding="8px 12px" mode="prominent">
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/70">Question bank</p>
                    <p className="text-[13px] font-extrabold text-white">10 approved · 0 drafts</p>
                  </Glass>
                </div>
                <div className="absolute bottom-4 right-4">
                  <Glass radius={18} padding="8px 12px" mode="prominent">
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/70">Attempt review</p>
                    <p className="text-[13px] font-extrabold text-white">2 / 5 · 40%</p>
                  </Glass>
                </div>
              </div>
              <div className="pointer-events-none absolute -left-6 top-1/3 hidden rounded-2xl border border-white/25 bg-white/10 px-3 py-2 text-[11px] font-bold text-white backdrop-blur-md sm:block animate-float-slow">
                Server-graded
              </div>
              <div className="pointer-events-none absolute -right-4 bottom-16 hidden rounded-2xl border border-white/25 bg-white/10 px-3 py-2 text-[11px] font-bold text-white backdrop-blur-md sm:block animate-float-slower">
                Instant feedback
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="relative z-10 mx-auto -mt-10 max-w-5xl px-4 sm:px-6">
        <Reveal>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[24px] border border-ink/[0.07] bg-ink/[0.06] shadow-card sm:grid-cols-4">
            {[
              { label: 'Grounded questions', value: 10 },
              { label: 'Sections parsed', value: 4 },
              { label: 'Roles supported', value: 3 },
              { label: 'Smoke checks', value: 34 },
            ].map(item => (
              <div key={item.label} className="bg-white px-4 py-5 text-center">
                <p className="font-display text-[26px] font-extrabold text-ink"><Counter value={item.value} /></p>
                <p className="mt-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-400">{item.label}</p>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
        <Reveal>
          <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-brand">What it does</p>
          <h2 className="mt-2 max-w-[24ch] font-display text-[30px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[40px]">
            Everything between &ldquo;here is a book&rdquo; and &ldquo;here is the result&rdquo;.
          </h2>
        </Reveal>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature, index) => (
            <Reveal key={feature.title} delay={index * 60}>
              <TiltCard className="h-full">
                <div className="group h-full rounded-[22px] border border-ink/[0.07] bg-white p-5 shadow-card transition-shadow duration-300 hover:shadow-[0_28px_60px_-32px_rgba(11,11,20,0.4)]">
                  <span className={cx('inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-[0_10px_22px_-12px_rgba(11,11,20,0.6)]', feature.tone)}>
                    <feature.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <h3 className="mt-4 text-[16px] font-extrabold leading-snug">{feature.title}</h3>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-ink-500">{feature.body}</p>
                </div>
              </TiltCard>
            </Reveal>
          ))}
        </div>
      </section>

      <section id="how" className="relative overflow-hidden bg-ink py-20 text-white lg:py-24">
        <div className="pointer-events-none absolute inset-0 opacity-40" aria-hidden><GrainWash /></div>
        <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-[#8FB4FF]">How it works</p>
                <h2 className="mt-2 max-w-[22ch] font-display text-[30px] font-extrabold leading-tight sm:text-[40px]">Three steps, one loop.</h2>
              </div>
              <p className="max-w-[38ch] text-[14px] leading-relaxed text-white/60">
                No copying questions into a slide deck, no spreadsheets for marks. The same flow serves a single class or an entire institution.
              </p>
            </div>
          </Reveal>
          <div className="mt-10 grid gap-3 lg:grid-cols-3">
            {STEPS.map((step, index) => (
              <Reveal key={step.title} delay={index * 80}>
                <div className="relative h-full overflow-hidden rounded-[22px] border border-white/10 bg-white/[0.05] p-6 backdrop-blur-sm">
                  <span className="absolute right-4 top-3 font-display text-[46px] font-extrabold leading-none text-white/[0.07]">{index + 1}</span>
                  <step.icon className="h-6 w-6 text-[#8FB4FF]" aria-hidden />
                  <h3 className="mt-4 text-[16px] font-extrabold">{step.title}</h3>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-white/60">{step.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="roles" className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
        <Reveal>
          <p className="text-[12px] font-bold uppercase tracking-[0.18em] text-brand">Built for three people</p>
          <h2 className="mt-2 max-w-[26ch] font-display text-[30px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[40px]">
            Same platform, three very different jobs.
          </h2>
        </Reveal>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {ROLES.map((role, index) => (
            <Reveal key={role.name} delay={index * 70}>
              <div className="h-full rounded-[22px] border border-ink/[0.07] bg-white p-6 shadow-card">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand">
                    <role.icon className="h-4 w-4" aria-hidden />
                  </span>
                  <h3 className="text-[15px] font-extrabold">{role.name}</h3>
                </div>
                <ul className="mt-4 space-y-2.5">
                  {role.points.map(point => (
                    <li key={point} className="flex gap-2 text-[13px] leading-relaxed text-ink-600">
                      <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-good" aria-hidden />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section id="mobile" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 lg:pb-24">
        <Reveal>
          <div className="relative overflow-hidden rounded-[30px] bg-gradient-to-br from-[#0B57FF] via-[#2B6BFF] to-[#4B1FA8] p-6 text-white shadow-[0_40px_90px_-40px_rgba(11,87,255,0.6)] sm:p-10">
            <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-white/15 blur-2xl" aria-hidden />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]">
              <div>
                <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.18em] text-white/70">
                  <Smartphone className="h-4 w-4" aria-hidden /> Learnova for Android
                </div>
                <h2 className="mt-3 max-w-[24ch] font-display text-[28px] font-extrabold leading-tight sm:text-[36px]">
                  The same account, the same results, in your pocket.
                </h2>
                <p className="mt-3 max-w-[46ch] text-[14px] leading-relaxed text-white/75">
                  Sign in with the account you already use on the web. Classrooms, assessments and results come from the
                  same server, so an attempt graded on the phone appears in the teacher&rsquo;s Results tab immediately.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  {download ? (
                    <a
                      href={download.url}
                      className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[14px] font-extrabold text-ink shadow-[0_16px_36px_-18px_rgba(0,0,0,0.7)] transition hover:-translate-y-0.5"
                      download
                    >
                      <Download className="h-4 w-4" aria-hidden />
                      Download APK
                      <span className="ml-1 rounded-full bg-ink/[0.08] px-2 py-0.5 text-[11px] font-bold text-ink-600">
                        v{download.version}{formatSize(download.sizeBytes) ? ' · ' + formatSize(download.sizeBytes) : ''}
                      </span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-3 text-[13px] font-bold text-white/70">
                      <Download className="h-4 w-4" aria-hidden />
                      {loaded ? 'Android build is being prepared' : 'Checking for the Android build…'}
                    </span>
                  )}
                  <button onClick={onStart} className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-3 text-[13px] font-bold text-white/90 transition hover:border-white/60 hover:text-white">
                    Use it in the browser
                  </button>
                </div>
                <p className="mt-3 text-[11.5px] text-white/55">
                  Android 8.0 and newer. Installing from a download may require allowing &ldquo;install unknown apps&rdquo; for your browser.
                </p>
              </div>

              <div className="mx-auto w-[210px] shrink-0">
                <div className="relative rounded-[34px] border border-white/25 bg-ink/40 p-2 shadow-[0_30px_70px_-30px_rgba(0,0,0,0.8)]">
                  <div className="overflow-hidden rounded-[26px] bg-paper">
                    <div className="flex items-center justify-between bg-white px-3 py-2 text-[9px] font-bold text-ink-400">
                      <span>9:41</span>
                      <span>Learnova</span>
                    </div>
                    <div className="space-y-2 px-3 pb-3 pt-2">
                      <div className="rounded-xl bg-white p-2.5 shadow-sm">
                        <p className="text-[8px] font-bold uppercase tracking-wide text-ink-400">Open now</p>
                        <p className="mt-0.5 text-[11px] font-extrabold leading-tight text-ink">Algebra Practice</p>
                        <div className="mt-1.5 flex items-center gap-1">
                          <span className="h-1.5 flex-1 rounded-full bg-brand" />
                          <span className="text-[8px] font-bold text-brand">40%</span>
                        </div>
                      </div>
                      <div className="rounded-xl bg-white p-2.5 shadow-sm">
                        <p className="text-[8px] font-bold uppercase tracking-wide text-ink-400">Question 3 of 5</p>
                        <p className="mt-0.5 text-[9.5px] font-semibold leading-snug text-ink">Factor x² − 9</p>
                        <div className="mt-1.5 space-y-1">
                          <div className="rounded-md bg-good-soft px-1.5 py-1 text-[8px] font-bold text-good">A · (x−3)(x+3)</div>
                          <div className="rounded-md bg-ink/[0.05] px-1.5 py-1 text-[8px] text-ink-500">B · (x−9)(x+1)</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between rounded-xl bg-ink px-2.5 py-2">
                        <p className="text-[8px] font-bold uppercase tracking-wide text-white/50">Score</p>
                        <p className="text-[12px] font-extrabold text-white">2/5</p>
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

      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <Reveal>
          <div className="relative overflow-hidden rounded-[30px] border border-ink/[0.07] bg-white px-6 py-12 text-center shadow-card sm:px-10">
            <div className="pointer-events-none absolute inset-0 opacity-[0.14]" aria-hidden><Aurora /></div>
            <div className="relative mx-auto max-w-[46ch]">
              <div className="mx-auto mb-4 w-fit"><LiquidMark size={54} /></div>
              <h2 className="font-display text-[28px] font-extrabold leading-tight sm:text-[34px]">Bring your own book. Publish in an afternoon.</h2>
              <p className="mt-2 text-[14px] text-ink-500">
                Create a teacher account, import a chapter and generate your first approved questions in the next ten minutes.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button onClick={onStart} className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3.5 text-[14px] font-extrabold text-white shadow-blue transition hover:-translate-y-0.5">
                  Create an account <ArrowRight className="h-4 w-4" aria-hidden />
                </button>
                <button onClick={onSignIn} className="inline-flex items-center gap-2 rounded-full border border-ink/15 px-6 py-3.5 text-[14px] font-bold text-ink transition hover:border-ink/40">
                  I already have one
                </button>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-ink/[0.07] bg-white/60">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-brand text-white"><MarkGlyph className="h-4 w-4" /></span>
            <span className="text-[13px] font-bold text-ink">Learnova</span>
            <span className="text-[12px] text-ink-400">Read, practise, master.</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[12px] font-semibold text-ink-500">
            <a className="hover:text-ink" href="#features">Features</a>
            <a className="hover:text-ink" href="#mobile">Android</a>
            <button className="hover:text-ink" onClick={onSignIn}>Sign in</button>
            <span className="inline-flex items-center gap-1.5 text-ink-400"><Bot className="h-3.5 w-3.5" aria-hidden /> Grounded AI</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
