import { useState } from 'react';
import { ArrowRight, GraduationCap, KeyRound, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { Bootstrap } from '../lib/types';
import { Button, Field, Input, Select, cx } from '../ui';

type Props = { onSignedIn: (bootstrap: Bootstrap) => void | Promise<void>; inviteToken?: string };

export default function AuthPage({ onSignedIn, inviteToken }: Props) {
  const [mode, setMode] = useState<'signin' | 'register'>(inviteToken ? 'register' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('student');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'register') {
        await api.post('/api/auth/register', { name, email, password, role });
      } else {
        await api.post('/api/auth/login', { email, password });
      }
      const bootstrap = await api.get<Bootstrap>('/api/bootstrap');
      await onSignedIn(bootstrap);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-ink px-10 py-12 text-white lg:flex">
        <div className="absolute -right-24 top-1/3 h-72 w-72 rounded-full bg-brand/40 blur-3xl" aria-hidden />
        <div className="absolute -left-16 bottom-0 h-64 w-64 rounded-full bg-accent/30 blur-3xl" aria-hidden />
        <div className="relative">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand text-white shadow-lg shadow-brand/40">
              <GraduationCap className="h-6 w-6" aria-hidden />
            </span>
            <div>
              <p className="font-display text-2xl">Learnova</p>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/45">Teach · learn · assess</p>
            </div>
          </div>
          <h1 className="mt-16 max-w-md font-display text-4xl leading-tight">
            One workspace for classrooms, materials and assessments that keep answers on the server.
          </h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-white/60">
            Teachers organise material libraries, share selected books with a class and schedule assessments.
            Learners see only what belongs to them — and Demo/Test Mode never sends the answer key to the browser.
          </p>
        </div>
        <div className="relative grid gap-3 sm:grid-cols-3">
          {[
            { icon: ShieldCheck, title: 'Answer-safe', text: 'Server-side grading' },
            { icon: KeyRound, title: 'Private', text: 'Per-owner isolation' },
            { icon: ArrowRight, title: 'Two modes', text: 'Learning & test' },
          ].map(item => (
            <div key={item.title} className="rounded-xl border border-white/10 bg-white/5 p-3">
              <item.icon className="h-4 w-4 text-white/70" aria-hidden />
              <p className="mt-2 text-sm font-semibold">{item.title}</p>
              <p className="text-xs text-white/50">{item.text}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-white">
              <GraduationCap className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="font-display text-xl">Learnova</p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-400">Teach · learn · assess</p>
            </div>
          </div>

          <h2 className="text-2xl">{mode === 'signin' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="mt-1 text-sm text-ink-500">
            {inviteToken
              ? 'Create an account with the invited email address to join the classroom.'
              : mode === 'signin' ? 'Sign in to your classrooms, materials and assessments.' : 'Start a classroom as a teacher, or join one with a student account.'}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-1 rounded-full border border-ink/10 bg-white p-1" role="tablist">
            {(['signin', 'register'] as const).map(item => (
              <button key={item} role="tab" aria-selected={mode === item} onClick={() => { setMode(item); setError(''); }}
                className={cx('rounded-full px-4 py-2 text-sm font-semibold transition', mode === item ? 'bg-ink text-white' : 'text-ink-500 hover:text-ink')}>
                {item === 'signin' ? 'Sign in' : 'Register'}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <>
                <Field label="Full name" htmlFor="name">
                  <div className="relative">
                    <UserRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-400" aria-hidden />
                    <Input id="name" value={name} onChange={event => setName(event.target.value)} autoComplete="name" required minLength={2} placeholder="Meera Raghavan" className="pl-9" />
                  </div>
                </Field>
                <Field label="I am joining as" htmlFor="role">
                  <Select id="role" value={role} onChange={event => setRole(event.target.value)}>
                    <option value="student">Student — take assigned assessments</option>
                    <option value="teacher">Teacher — run classrooms and assessments</option>
                  </Select>
                </Field>
              </>
            )}
            <Field label="Email" htmlFor="email">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-400" aria-hidden />
                <Input id="email" type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required placeholder="you@school.edu" className="pl-9" />
              </div>
            </Field>
            <Field label="Password" htmlFor="password" hint={mode === 'register' ? 'At least 8 characters.' : undefined}>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-400" aria-hidden />
                <Input id="password" type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required minLength={8} placeholder="••••••••" className="pl-9" />
              </div>
            </Field>

            {error && <p className="rounded-lg border border-bad/25 bg-bad-soft px-3 py-2 text-sm text-bad" role="alert">{error}</p>}

            <Button type="submit" variant="primary" loading={busy} className="w-full">
              {mode === 'signin' ? 'Sign in' : 'Create account'} <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          </form>

          <p className="mt-6 text-xs leading-relaxed text-ink-400">
            The first account created on a fresh deployment becomes the platform administrator. Later accounts are
            teachers or students. Demo data can be seeded locally — see the README for the demo credentials.
          </p>
        </div>
      </div>
    </div>
  );
}
