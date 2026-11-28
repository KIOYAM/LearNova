import { useState } from 'react';
import { ArrowRight, Brain, CalendarClock, Check, MessageCircle, RefreshCw, Send, Sparkles, Target, Trophy, WandSparkles } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import type { Mission, ReviewCard } from '../lib/types';
import { Badge, Button, Card, CardHead, Empty, Field, Select, Spinner, Tabs, Textarea, cx, formatDate, useToast } from '../ui';

export default function ToolsPage() {
  const [tab, setTab] = useState('tutor');
  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">Learning support</p>
        <h1 className="mt-1 text-3xl">Study tools</h1>
        <p className="mt-1 text-sm text-ink-500">Grounded tutoring, an adaptive study plan and spaced review built from your own answers.</p>
      </header>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'tutor', label: 'AI Tutor' },
        { id: 'coach', label: 'Study Coach' },
        { id: 'review', label: 'Smart review' },
      ]} />
      {tab === 'tutor' && <Tutor />}
      {tab === 'coach' && <Coach />}
      {tab === 'review' && <Review />}
    </div>
  );
}

function Tutor() {
  const { notify } = useToast();
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const [prompt, setPrompt] = useState('');
  const [sources, setSources] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function send() {
    const question = prompt.trim();
    if (!question) return;
    setPrompt('');
    setMessages(old => [...old, { role: 'user', content: question }]);
    setBusy(true);
    try {
      const result = await api.post<{ reply: string; sources: string[] }>('/api/tutor', { prompt: question, history: messages.slice(-8) });
      setMessages(old => [...old, { role: 'assistant', content: result.reply }]);
      setSources(result.sources ?? []);
    } catch (err) {
      notify(errorMessage(err), 'error');
      setMessages(old => [...old, { role: 'assistant', content: 'I could not answer that yet: ' + errorMessage(err) }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
      <Card className="flex min-h-[60vh] flex-col">
        <CardHead title="Whole-library tutor" subtitle="Answers cite the books and sections it used" />
        <div className="flex-1 space-y-3 overflow-y-auto p-4 scroll-thin sm:p-5">
          {messages.length === 0 ? (
            <Empty icon={<MessageCircle className="h-7 w-7" />} title="Ask about your material"
              hint="The tutor retrieves passages from your books and shared classroom books, then answers with citations and a quick understanding check." />
          ) : messages.map((message, index) => (
            <div key={index} className={cx('max-w-[92%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed',
              message.role === 'user' ? 'ml-auto bg-ink text-white' : 'border border-ink/10 bg-paper text-ink')}>
              <p className="whitespace-pre-wrap">{message.content}</p>
            </div>
          ))}
          {busy && <p className="text-xs text-ink-400">Searching your library and composing an answer…</p>}
        </div>
        <div className="border-t border-ink/10 p-3 sm:p-4">
          <div className="flex items-end gap-2">
            <Textarea value={prompt} onChange={event => setPrompt(event.target.value)} placeholder="Explain the difference between factorising and solving a quadratic." aria-label="Ask the tutor" className="min-h-[52px]" />
            <Button variant="primary" loading={busy} onClick={() => void send()} disabled={!prompt.trim()}><Send className="h-4 w-4" aria-hidden /></Button>
          </div>
        </div>
      </Card>
      <div className="space-y-3">
        <Card className="p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><Sparkles className="h-4 w-4 text-brand" aria-hidden /> Grounded sources</p>
          {sources.length === 0 ? <p className="mt-2 text-xs text-ink-400">Sources appear after an answer.</p> : (
            <ul className="mt-2 space-y-1.5 text-xs text-ink-600">{sources.map(source => <li key={source} className="rounded bg-paper px-2 py-1">{source}</li>)}</ul>
          )}
        </Card>
        <Card className="p-4 text-xs text-ink-500">
          <p className="font-semibold text-ink">AI provider</p>
          <p className="mt-1">Tutoring uses the key you configure in Settings → AI engine. Without a key, the tutor explains what is missing instead of pretending to answer.</p>
        </Card>
      </div>
    </div>
  );
}

function Coach() {
  const { notify } = useToast();
  const missions = useAsync(() => api.get<{ missions: Mission[] }>('/api/missions'), []);
  const [plan, setPlan] = useState<{ headline: string; encouragement: string; generatedBy?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [shareId, setShareId] = useState('');

  async function generate() {
    setBusy(true);
    try {
      const result = await api.post<{ headline: string; encouragement: string; generatedBy: string }>('/api/coach');
      setPlan(result);
      notify(result.generatedBy === 'ai' ? 'A new mission plan was generated.' : 'Missions built from your real performance data.', 'success');
      await missions.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function complete(mission: Mission) {
    try {
      await api.post('/api/missions/' + mission.id + '/complete');
      notify('Mission completed.', 'success');
      await missions.reload();
      const share = await api.post<{ id: string }>('/api/achievements/share', { kind: 'mission', title: mission.title, detail: 'Completed a Learnova study mission: ' + mission.title });
      setShareId(share.id);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  }

  const list = missions.data?.missions ?? [];
  const pending = list.filter(mission => mission.status !== 'completed');
  const done = list.filter(mission => mission.status === 'completed');

  return (
    <div className="space-y-4">
      <Card>
        <CardHead title="Adaptive study plan" subtitle="Missions are built from your actual accuracy, never invented progress"
          action={<Button size="sm" variant="primary" loading={busy} onClick={generate}><WandSparkles className="h-3.5 w-3.5" aria-hidden /> {list.length ? 'Regenerate' : 'Build my plan'}</Button>} />
        <div className="p-4 sm:p-5">
          {plan && (
            <div className="mb-4 rounded-xl border border-brand/20 bg-brand-soft p-3">
              <p className="font-display text-lg text-brand">{plan.headline}</p>
              <p className="mt-0.5 text-sm text-ink-600">{plan.encouragement}</p>
            </div>
          )}
          {missions.loading && !missions.data ? <Spinner /> : pending.length === 0 ? (
            <Empty icon={<Target className="h-7 w-7" />} title="No pending missions"
              hint="Build a plan to get 3–4 concrete study blocks based on your weakest topics." />
          ) : (
            <ul className="space-y-2">
              {pending.map(mission => (
                <li key={mission.id} className="rounded-lg border border-ink/10 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{mission.title}</p>
                      <p className="text-xs text-ink-500">{mission.task}</p>
                      <p className="mt-1 text-[11px] text-ink-400">{mission.chapter} · {mission.minutes} min · {mission.difficulty} · {mission.goal}</p>
                      {mission.reason && <p className="mt-1 text-[11px] text-accent">Why: {mission.reason}</p>}
                    </div>
                    <Button size="sm" variant="primary" onClick={() => void complete(mission)}><Check className="h-3.5 w-3.5" aria-hidden /> Complete</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      {shareId && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold">Achievement link ready</p>
              <p className="text-xs text-ink-500">Anyone with this link can see the summary only.</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => { void navigator.clipboard?.writeText(window.location.origin + '/achievement/' + shareId); notify('Link copied.', 'success'); }}>Copy link</Button>
              <Button size="sm" variant="danger" onClick={async () => {
                try { await api.delete('/api/achievements/share/' + shareId); setShareId(''); notify('Share link revoked.', 'success'); }
                catch (err) { notify(errorMessage(err), 'error'); }
              }}>Revoke</Button>
            </div>
          </div>
        </Card>
      )}

      {done.length > 0 && (
        <Card>
          <CardHead title="Completed missions" subtitle={done.length + ' saved'} />
          <ul className="divide-y divide-ink/5">
            {done.map(mission => (
              <li key={mission.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
                <span className="truncate">{mission.title}</span>
                <Badge tone="good"><Trophy className="h-3 w-3" aria-hidden /> done</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Review() {
  const { notify } = useToast();
  const due = useAsync(() => api.get<{ dueCount: number; reviews: ReviewCard[] }>('/api/reviews'), []);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const card = due.data?.reviews[0];

  async function rate(quality: number) {
    if (!card) return;
    setBusy(true);
    try {
      const result = await api.post<{ intervalDays: number }>('/api/reviews/answer', { reviewId: card.id, quality });
      notify('Next review in ' + result.intervalDays + ' day' + (result.intervalDays === 1 ? '' : 's') + '.', 'success');
      setRevealed(false);
      setSelected(null);
      await due.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-500">{due.data?.dueCount ?? 0} card{(due.data?.dueCount ?? 0) === 1 ? '' : 's'} due now · SM-2 spacing</p>
        <Button size="sm" onClick={() => due.reload()}><RefreshCw className="h-3.5 w-3.5" aria-hidden /> Refresh</Button>
      </div>
      {due.loading && !due.data ? <Spinner /> : !card ? (
        <Empty icon={<CalendarClock className="h-7 w-7" />} title="Nothing due right now"
          hint="Questions you miss in an assessment enter this queue automatically. Completed cards return when their interval is due." />
      ) : (
        <Card>
          <CardHead title={card.chapter} subtitle={card.difficulty + ' · seen ' + card.repetitions + ' time' + (card.repetitions === 1 ? '' : 's')}
            action={<Badge tone="brand"><Brain className="h-3 w-3" aria-hidden /> smart review</Badge>} />
          <div className="p-4 sm:p-5">
            <p className="text-base font-medium">{card.prompt}</p>
            <div className="mt-3 space-y-2">
              {card.options.map((option, index) => (
                <button key={index} onClick={() => !revealed && setSelected(index)} disabled={revealed}
                  className={cx('flex w-full items-start gap-2 rounded-lg border p-2.5 text-left text-sm',
                    revealed && index === card.answer ? 'border-good/40 bg-good-soft text-good' : revealed && index === selected ? 'border-bad/40 bg-bad-soft text-bad' : selected === index ? 'border-brand bg-brand-soft' : 'border-ink/12 hover:border-ink/30')}>
                  <span className="font-mono text-xs">{String.fromCharCode(65 + index)}</span><span className="flex-1">{option}</span>
                </button>
              ))}
            </div>
            {!revealed ? (
              <Button variant="primary" className="mt-3" disabled={selected === null} onClick={() => setRevealed(true)}>Show answer</Button>
            ) : (
              <div className="mt-3 space-y-2">
                {card.explanation && <p className="rounded-lg bg-paper px-3 py-2 text-sm text-ink-600">{card.explanation}</p>}
                <p className="text-xs text-ink-400">How well did you recall this? Your rating sets the next interval.</p>
                <div className="flex flex-wrap gap-2">
                  {[{ label: 'Again', value: 1 }, { label: 'Hard', value: 3 }, { label: 'Good', value: 4 }, { label: 'Easy', value: 5 }].map(option => (
                    <Button key={option.value} size="sm" variant={option.value >= 4 ? 'primary' : 'ghost'} loading={busy} onClick={() => void rate(option.value)}>{option.label}</Button>
                  ))}
                </div>
              </div>
            )}
            <p className="mt-3 text-[11px] text-ink-400">Due {formatDate(card.dueAt, false)} · card {card.id.slice(-6)}</p>
          </div>
        </Card>
      )}
    </div>
  );
}
