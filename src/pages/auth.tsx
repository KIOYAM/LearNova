import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Briefcase, Building2, Eye, EyeOff, KeyRound, Mail, ShieldCheck, UserRound, Users } from 'lucide-react';
import { Aurora, BrandTile, MarkGlyph } from '../components/effects';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import type { Bootstrap } from '../lib/types';
import { Button, Field, Input, Select, cx } from '../ui';

/** The three entrances. Kept in sync with the server's `portal` validation. */
export type AuthPortal = 'student' | 'teacher' | 'admin';

type Props = {
  onSignedIn: (bootstrap: Bootstrap) => void | Promise<void>;
  inviteToken?: string;
  /** Entrance taken from the URL (/join/:portal or /login/:portal). */
  portal?: AuthPortal | null;
  initialMode?: 'signin' | 'register';
};

const PORTAL_COPY: Record<AuthPortal, { title: string; blurb: string; role: 'student' | 'teacher' | null }> = {
  student: { title: 'Student', blurb: 'Read, practise and take the assessments your teacher assigns.', role: 'student' },
  teacher: { title: 'Teacher / professional', blurb: 'Run classrooms, import books and publish assessments.', role: 'teacher' },
  admin: { title: 'Platform administrator', blurb: 'Manage accounts, licences, settings and the book catalogue.', role: null },
};

export default function AuthPage({ onSignedIn, inviteToken, portal = null, initialMode }: Props) {
  // Invitations are always for students, so they bypass the entrance chooser entirely.
  const [activePortal, setActivePortal] = useState<AuthPortal | null>(inviteToken ? 'student' : portal);
  const [mode, setMode] = useState<'signin' | 'register'>(
    initialMode ?? (inviteToken || portal === 'student' || portal === 'teacher' ? 'register' : 'signin'),
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [profession, setProfession] = useState('');
  const [organization, setOrganization] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Profession categories are administrator-managed, so the form reads them instead of
  // carrying a hardcoded list.
  const professions = useAsync(
    () => (activePortal === 'teacher' ? api.get<{ professions: string[] }>('/api/auth/professions') : Promise.resolve(null)),
    [activePortal],
  );

  const effectivePortal: AuthPortal = activePortal ?? 'student';
  const copy = PORTAL_COPY[effectivePortal];
  const canRegister = Boolean(copy.role);
  const strength = password.length === 0 ? 0 : password.length < 8 ? 1 : password.length < 12 ? 2 : 3;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!activePortal) return;
    setError('');
    setBusy(true);
    try {
      if (mode === 'register') {
        await api.post('/api/auth/register', {
          name, email, password, role: copy.role, portal: activePortal,
          // Teacher onboarding captures the professional profile in the same request.
          profession: activePortal === 'teacher' ? profession : '',
          organization: activePortal === 'teacher' ? organization : '',
        });
      } else {
        await api.post('/api/auth/login', { email, password, portal: activePortal });
      }
      const bootstrap = await api.get<Bootstrap>('/api/bootstrap');
      await onSignedIn(bootstrap);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const brand = (
    <aside className="relative hidden overflow-hidden bg-brand p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <Aurora />
      <div className="relative">
        <div className="flex items-center gap-3">
          <BrandTile size={50} />
          <div>
            <p className="font-display text-[24px] font-extrabold leading-none tracking-[-0.03em] text-white">Learnova</p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.2em] text-white/50">Read · practise · master</p>
          </div>
        </div>
        <h1 className="mt-20 max-w-[440px] text-balance text-[42px] font-extrabold leading-[1.06] tracking-[-0.04em] text-white">
          One calm place for classrooms, books and secure assessments.
        </h1>
        <p className="mt-5 max-w-[420px] text-[15px] leading-relaxed text-white/65">
          Teachers share selected material with a class and schedule assessments. Learners keep a daily streak and only
          ever see what belongs to them — answers never reach the browser before release.
        </p>
      </div>
      <div className="relative grid max-w-[460px] gap-2.5 sm:grid-cols-3">
        {[
          { title: 'Answer-safe', text: 'Server-side grading' },
          { title: 'Private', text: 'Per-owner isolation' },
          { title: 'Two modes', text: 'Learning & test' },
        ].map(item => (
          <div key={item.title} className="rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur">
            <ShieldCheck className="h-4 w-4 text-white/90" aria-hidden />
            <p className="mt-2 text-[13px] font-bold text-white">{item.title}</p>
            <p className="text-[11px] text-white/60">{item.text}</p>
          </div>
        ))}
      </div>
    </aside>
  );

  const mobileMark = (
    <div className="mb-8 flex items-center gap-2.5 lg:hidden">
      <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-brand text-white">
        <MarkGlyph className="h-5 w-5" />
      </span>
      <p className="font-display text-[22px] font-extrabold tracking-[-0.03em]">Learnova</p>
    </div>
  );

  /* --------------------------- entrance chooser --------------------------- */
  if (!activePortal) {
    return (
      <div className="min-h-[100dvh] lg:grid lg:grid-cols-[1.05fr_1fr]">
        {brand}
        <main className="flex min-h-[100dvh] flex-col justify-center bg-paper px-5 py-10 sm:px-8">
          <div className="mx-auto w-full max-w-[440px]">
            {mobileMark}
            <h2 className="text-[30px] leading-tight">How do you use Learnova?</h2>
            <p className="mt-1.5 text-[14px] text-ink-500">Choose the entrance that matches your account. Each one has its own sign-in and registration.</p>

            <div className="mt-6 space-y-3">
              {(['student', 'teacher'] as const).map(item => (
                <div key={item} className="rounded-2xl border border-ink/[0.08] bg-white p-4 shadow-card">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-[12px] bg-brand-soft text-brand">
                      {item === 'student' ? <UserRound className="h-4 w-4" aria-hidden /> : <Briefcase className="h-4 w-4" aria-hidden />}
                    </span>
                    <div>
                      <p className="text-[15px] font-extrabold">{PORTAL_COPY[item].title}</p>
                      <p className="text-[12px] text-ink-500">{PORTAL_COPY[item].blurb}</p>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button size="sm" onClick={() => { setActivePortal(item); setMode('signin'); setError(''); }}>Sign in</Button>
                    <Button size="sm" variant="primary" onClick={() => { setActivePortal(item); setMode('register'); setError(''); }}>Create account</Button>
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={() => { setActivePortal('admin'); setMode('signin'); setError(''); }}
              className="mt-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-400 transition hover:text-ink"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Platform administrator sign in
            </button>

            <p className="mt-6 text-[12px] leading-relaxed text-ink-400">
              The first account created on a fresh deployment becomes the platform administrator. Student seats and every
              import limit are managed by that administrator.
            </p>
          </div>
        </main>
      </div>
    );
  }

  /* ------------------------------- form -------------------------------- */
  const showRegister = mode === 'register' && canRegister;
  return (
    <div className="min-h-[100dvh] lg:grid lg:grid-cols-[1.05fr_1fr]">
      {brand}
      <main className="flex min-h-[100dvh] flex-col justify-center bg-paper px-5 py-10 sm:px-8">
        <div className="mx-auto w-full max-w-[420px]">
          {mobileMark}

          {!inviteToken && (
            <button
              onClick={() => { setActivePortal(null); setError(''); }}
              className="mb-4 inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-400 transition hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Choose a different entrance
            </button>
          )}

          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.12em] text-brand">
            {effectivePortal === 'student' ? <UserRound className="h-3.5 w-3.5" aria-hidden /> : effectivePortal === 'teacher' ? <Briefcase className="h-3.5 w-3.5" aria-hidden /> : <ShieldCheck className="h-3.5 w-3.5" aria-hidden />}
            {copy.title}
          </span>

          <h2 className="mt-3 text-[30px] leading-tight">{showRegister ? 'Create your account' : 'Welcome back'}</h2>
          <p className="mt-1.5 text-[14px] text-ink-500">
            {inviteToken
              ? 'Use the invited email address to join the classroom.'
              : showRegister
                ? effectivePortal === 'teacher' ? 'Tell us your profession so your classrooms are grouped correctly.' : 'Start learning with the classrooms you are invited to.'
                : effectivePortal === 'admin' ? 'Administrator accounts are created on first setup or by another administrator.' : 'Sign in to your classrooms, materials and assessments.'}
          </p>

          {canRegister && (
            <div className="mt-6 grid grid-cols-2 gap-1 rounded-full bg-white p-1 ring-1 ring-ink/[0.06]" role="tablist">
              {(['signin', 'register'] as const).map(item => (
                <button
                  key={item}
                  role="tab"
                  aria-selected={mode === item}
                  onClick={() => { setMode(item); setError(''); }}
                  className={cx(
                    'rounded-full px-4 py-2.5 text-[13px] font-bold transition',
                    mode === item ? 'bg-brand text-white shadow-blue' : 'text-ink-500 hover:text-ink',
                  )}
                >
                  {item === 'signin' ? 'Sign in' : 'Register'}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={submit} className="mt-5 space-y-4">
            {showRegister && (
              <>
                <Field label="Full name" htmlFor="name">
                  <div className="relative">
                    <UserRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-ink-400" aria-hidden />
                    <Input id="name" value={name} onChange={event => setName(event.target.value)} autoComplete="name" required minLength={2} placeholder="Meera Raghavan" className="pl-10" />
                  </div>
                </Field>

                {effectivePortal === 'teacher' && (
                  <>
                    <Field label="Profession" htmlFor="profession" hint="Categories are managed by your platform administrator.">
                      <div className="relative">
                        <Briefcase className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-ink-400" aria-hidden />
                        <Select id="profession" value={profession} onChange={event => setProfession(event.target.value)} required className="pl-10" disabled={!professions.data}>
                          <option value="">{professions.data ? 'Choose your profession' : 'Loading professions…'}</option>
                          {(professions.data?.professions ?? []).map(item => <option key={item} value={item}>{item}</option>)}
                        </Select>
                      </div>
                    </Field>
                    <Field label="School or organisation (optional)" htmlFor="organization">
                      <div className="relative">
                        <Building2 className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-ink-400" aria-hidden />
                        <Input id="organization" value={organization} onChange={event => setOrganization(event.target.value)} autoComplete="organization" placeholder="Govt. Higher Secondary School" className="pl-10" />
                      </div>
                    </Field>
                  </>
                )}
              </>
            )}

            <Field label="Email" htmlFor="email">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-ink-400" aria-hidden />
                <Input id="email" type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required placeholder="you@school.edu" className="pl-10" />
              </div>
            </Field>

            <Field label="Password" htmlFor="password" hint={showRegister ? 'At least 8 characters.' : undefined}>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-ink-400" aria-hidden />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  autoComplete={showRegister ? 'new-password' : 'current-password'}
                  required
                  minLength={8}
                  placeholder="••••••••"
                  className="pl-10 pr-11"
                />
                <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-2.5 rounded-md p-0.5 text-ink-400 transition hover:text-ink">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {showRegister && password.length > 0 && (
                <div className="mt-2 flex gap-1" aria-hidden>
                  {[1, 2, 3].map(level => (
                    <span key={level} className={cx('h-1.5 flex-1 rounded-full transition', level <= strength ? (strength === 1 ? 'bg-bad' : strength === 2 ? 'bg-accent' : 'bg-good') : 'bg-ink/10')} />
                  ))}
                </div>
              )}
            </Field>

            {error && (
              <div className="flex items-start gap-2 rounded-2xl border border-bad/25 bg-bad-soft px-3.5 py-2.5 text-[13px] text-bad" role="alert">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{error}</span>
              </div>
            )}

            <Button type="submit" variant="primary" loading={busy} className="w-full py-3.5 text-[15px]">
              {showRegister ? 'Create account' : 'Sign in'} <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          </form>

          <p className="mt-5 flex items-center gap-1.5 text-[12px] leading-relaxed text-ink-400">
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Student seats, import limits and profession categories are configured by the platform administrator.
          </p>
        </div>
      </main>
    </div>
  );
}
