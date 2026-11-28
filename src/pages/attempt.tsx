import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2, Clock3, Flag, Info, MinusCircle, RefreshCw, Send, ShieldCheck, X, XCircle,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useRouter } from '../lib/router';
import type { AttemptPayload, ResultPayload } from '../lib/types';
import { Badge, Button, Card, CardHead, Empty, Modal, ProgressBar, Spinner, Stat, cx, formatClock, useToast } from '../ui';

type Loaded = { submitted: true; result: ResultPayload } | (AttemptPayload & { submitted?: false });

export default function AttemptPage({ id }: { id: string }) {
  const { navigate } = useRouter();
  const { notify } = useToast();
  const loaded = useAsync(() => api.get<Loaded>('/api/student/attempts/' + id), [id]);
  const [result, setResult] = useState<ResultPayload | null>(null);
  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<Record<string, { correct: boolean; correctAnswer: number; explanation: string }>>({});
  const [remaining, setRemaining] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [saving, setSaving] = useState(false);
  const autoSubmitted = useRef(false);

  const payload = loaded.data && !loaded.data.submitted ? (loaded.data as AttemptPayload) : null;
  const initialResult = loaded.data && loaded.data.submitted ? (loaded.data as { result: ResultPayload }).result : null;
  // Derive from the server payload until the countdown starts, so a fresh attempt can never be
  // treated as expired before its remaining time has been read.
  const left = remaining ?? payload?.remainingSeconds ?? 0;

  useEffect(() => {
    if (!payload) return;
    setAnswers(payload.answers ?? {});
    setFeedback(payload.feedback ?? {});
    setRemaining(payload.remainingSeconds ?? 0);
  }, [payload]);

  const submit = useCallback(async (automatic = false) => {
    if (submitting) return;
    setSubmitting(true);
    setConfirmSubmit(false);
    try {
      const response = await api.post<{ result: ResultPayload }>('/api/student/attempts/' + id + '/submit', { answers });
      setResult(response.result);
      notify(automatic ? 'Time is up — your attempt was submitted.' : 'Submitted. Your result is ready.', automatic ? 'info' : 'success');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  }, [answers, id, notify, submitting]);

  useEffect(() => {
    if (!payload || result) return;
    setRemaining(payload.remainingSeconds ?? 0);
    const timer = window.setInterval(() => {
      setRemaining(value => Math.max(0, (value ?? payload.remainingSeconds ?? 0) - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [payload, result]);

  useEffect(() => {
    if (!payload || result || left > 0) return;
    if (!autoSubmitted.current) { autoSubmitted.current = true; void submit(true); }
  }, [payload, left, result, submit]);

  async function choose(questionId: string, choice: number) {
    if (saving || result) return;
    setAnswers(old => ({ ...old, [questionId]: choice }));
    setSaving(true);
    try {
      const response = await api.post<{ feedback: { correct: boolean; correctAnswer: number; explanation: string } | null; timeUp?: boolean; result?: ResultPayload }>(
        '/api/student/attempts/' + id + '/answer', { questionId, choice });
      if (response.result) setResult(response.result);
      else if (response.feedback) setFeedback(old => ({ ...old, [questionId]: response.feedback! }));
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (loaded.loading && !loaded.data) return <Spinner label="Opening your attempt…" />;
  if (loaded.error) return <Empty title="Attempt unavailable" hint={loaded.error} action={<Button onClick={() => navigate('/assessments')}>Back to assessments</Button>} />;
  if (!loaded.data) return null;

  if (result || initialResult) {
    return <ResultView result={(result ?? initialResult)!} />;
  }
  if (!payload) return <Spinner />;

  const questions = payload.questions;
  const question = questions[current];
  const answered = Object.keys(answers).length;
  const selected = question ? answers[question.id] : undefined;
  const shown = question ? feedback[question.id] : undefined;
  const urgent = left < 120;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button onClick={() => navigate('/assessments')} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Assessments
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={payload.test.mode === 'learning' ? 'brand' : 'warn'}>{payload.test.mode === 'learning' ? 'Learning mode' : 'Demo/Test mode'}</Badge>
          <span className={cx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold tabular-nums',
            urgent ? 'border-bad/30 bg-bad-soft text-bad' : 'border-ink/15 bg-white text-ink')}>
            <Clock3 className="h-3.5 w-3.5" aria-hidden /> {formatClock(left)}
          </span>
        </div>
      </div>

      <div>
        <h1 className="text-2xl sm:text-3xl">{payload.test.title}</h1>
        <p className="mt-1 text-sm text-ink-500">
          Question {current + 1} of {questions.length} · attempt {payload.attempt.attemptNumber} · {payload.test.mode === 'learning' ? 'instant feedback after each answer' : 'answers stay hidden until submission'}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_240px]">
        <div className="space-y-3">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">{question.chapter || 'General'}</Badge>
              <Badge tone="neutral">{question.marks} mark{question.marks > 1 ? 's' : ''}</Badge>
              <Badge tone="neutral">{question.difficulty}</Badge>
            </div>
            <p className="mt-3 text-base font-medium leading-relaxed text-ink sm:text-lg" id={'q-' + question.id}>{question.prompt}</p>

            <div className="mt-4 space-y-2" role="radiogroup" aria-labelledby={'q-' + question.id}>
              {question.options.map((option, index) => {
                const chosen = selected === index;
                const isCorrectOption = shown && shown.correctAnswer === index;
                const isWrongChoice = shown && chosen && !shown.correct;
                return (
                  <button key={index} role="radio" aria-checked={chosen} onClick={() => void choose(question.id, index)} disabled={saving || Boolean(shown)}
                    className={cx('flex w-full items-start gap-3 rounded-xl border p-3 text-left text-sm transition',
                      isCorrectOption ? 'border-good/40 bg-good-soft' : isWrongChoice ? 'border-bad/40 bg-bad-soft' : chosen ? 'border-brand bg-brand-soft' : 'border-ink/12 bg-white hover:border-ink/30')}>
                    <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold',
                      isCorrectOption ? 'border-good bg-good text-white' : isWrongChoice ? 'border-bad bg-bad text-white' : chosen ? 'border-brand bg-brand text-white' : 'border-ink/20 text-ink-500')}>
                      {isCorrectOption ? <Check className="h-3.5 w-3.5" aria-hidden /> : isWrongChoice ? <X className="h-3.5 w-3.5" aria-hidden /> : String.fromCharCode(65 + index)}
                    </span>
                    <span className="flex-1 pt-0.5">{option}</span>
                    {chosen && !shown && <span className="pt-0.5 text-[11px] font-semibold text-brand">Selected</span>}
                  </button>
                );
              })}
            </div>

            {shown && (
              <div className={cx('mt-4 rounded-xl border p-3 text-sm', shown.correct ? 'border-good/30 bg-good-soft text-good' : 'border-bad/30 bg-bad-soft text-bad')} role="status">
                <p className="flex items-center gap-1.5 font-semibold">
                  {shown.correct ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <XCircle className="h-4 w-4" aria-hidden />}
                  {shown.correct ? 'Correct' : 'Not quite — the correct answer is “' + question.options[shown.correctAnswer] + '”'}
                </p>
                {shown.explanation && <p className="mt-1 text-ink-700">{shown.explanation}</p>}
              </div>
            )}

            {payload.test.mode === 'test' && (
              <p className="mt-4 flex items-start gap-1.5 rounded-lg bg-paper px-3 py-2 text-xs text-ink-500">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                Demo/Test Mode: correctness, correct answers and explanations are never sent to this page during the attempt.
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <Button onClick={() => setCurrent(value => Math.max(0, value - 1))} disabled={current === 0}><ArrowLeft className="h-4 w-4" aria-hidden /> Previous</Button>
              <div className="flex gap-2">
                {payload.test.mode === 'learning' && shown && current < questions.length - 1 && (
                  <Button variant="subtle" onClick={() => setCurrent(value => value + 1)}>Next question <ArrowRight className="h-4 w-4" aria-hidden /></Button>
                )}
                <Button onClick={() => setCurrent(value => Math.min(questions.length - 1, value + 1))} disabled={current === questions.length - 1}>
                  Next <ArrowRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-500">{answered} of {questions.length} answered</p>
            <Button variant="primary" onClick={() => setConfirmSubmit(true)} loading={submitting}>
              <Flag className="h-4 w-4" aria-hidden /> Submit assessment
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          <Card className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Questions</p>
            <div className="mt-2 grid grid-cols-6 gap-1.5 lg:grid-cols-5" role="group" aria-label="Question navigator">
              {questions.map((item, index) => {
                const isAnswered = answers[item.id] !== undefined;
                return (
                  <button key={item.id} onClick={() => setCurrent(index)} aria-label={'Question ' + (index + 1) + (isAnswered ? ', answered' : ', not answered')}
                    className={cx('flex h-8 items-center justify-center rounded-md border text-xs font-semibold transition',
                      index === current ? 'border-brand bg-brand text-white' : isAnswered ? 'border-brand/30 bg-brand-soft text-brand' : 'border-ink/15 bg-white text-ink-500 hover:border-ink/35')}>
                    {index + 1}
                  </button>
                );
              })}
            </div>
            <div className="mt-3"><ProgressBar value={answered / questions.length * 100} label="Answered questions" /></div>
            <p className="mt-2 text-[11px] text-ink-400">Answers save automatically. Submitting is final.</p>
          </Card>
          <Card className="p-4 text-xs text-ink-500">
            <p className="flex items-center gap-1.5 font-semibold text-ink"><Send className="h-3.5 w-3.5" aria-hidden /> Server-timed</p>
            <p className="mt-1">The timer uses the server's expiry for this attempt. Refreshing keeps your saved answers, and a closed window auto-submits what you have answered.</p>
          </Card>
        </div>
      </div>

      <Modal open={confirmSubmit} onClose={() => setConfirmSubmit(false)} title="Submit this assessment?"
        footer={<><Button onClick={() => setConfirmSubmit(false)}>Keep working</Button><Button variant="primary" loading={submitting} onClick={() => void submit(false)}>Submit now</Button></>}>
        <p className="text-sm text-ink-600">You answered <strong>{answered}</strong> of <strong>{questions.length}</strong> questions.
          {answered < questions.length && ' Unanswered questions score zero.'} Grading happens on the server and cannot be changed after submission.</p>
      </Modal>
    </div>
  );
}

function ResultView({ result }: { result: ResultPayload }) {
  const { navigate } = useRouter();
  const attempt = result.attempt;
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">Result</p>
        <h1 className="mt-1 text-2xl sm:text-3xl">{attempt.title}</h1>
        <p className="mt-1 text-sm text-ink-500">{attempt.mode === 'learning' ? 'Learning mode' : 'Demo/Test mode'} · submitted {attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleString() : ''}</p>
      </div>

      <Card className="overflow-hidden">
        <div className="bg-ink px-5 py-5 text-white">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-white/50">Score</p>
              <p className="font-display text-4xl">{attempt.score}<span className="text-xl text-white/60">/{attempt.maxScore}</span></p>
            </div>
            <div className="text-right">
              <Badge tone={attempt.passed ? 'good' : 'warn'}>{attempt.passed ? 'Pass mark reached' : 'Below pass mark'}</Badge>
              <p className="mt-2 font-display text-2xl">{attempt.accuracy}%<span className="ml-1 text-xs font-sans uppercase tracking-wider text-white/50">accuracy</span></p>
            </div>
          </div>
          <div className="mt-4"><ProgressBar value={attempt.accuracy} tone={attempt.accuracy >= 50 ? 'good' : 'bad'} label="Accuracy" /></div>
        </div>
        <div className="grid grid-cols-2 divide-x divide-ink/10 sm:grid-cols-4">
          <div className="p-4 text-center"><p className="font-display text-2xl text-good">{attempt.correct}</p><p className="text-[11px] uppercase tracking-wider text-ink-400">Correct</p></div>
          <div className="p-4 text-center"><p className="font-display text-2xl text-bad">{attempt.wrong}</p><p className="text-[11px] uppercase tracking-wider text-ink-400">Incorrect</p></div>
          <div className="p-4 text-center"><p className="font-display text-2xl text-ink-500">{attempt.unanswered}</p><p className="text-[11px] uppercase tracking-wider text-ink-400">Unanswered</p></div>
          <div className="p-4 text-center"><p className="font-display text-2xl">{Math.max(1, Math.round(attempt.durationSeconds / 60))}<span className="ml-0.5 text-xs font-sans text-ink-400">min</span></p><p className="text-[11px] uppercase tracking-wider text-ink-400">Time taken</p></div>
        </div>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => navigate('/assessments')}>Back to assessments</Button>
        <Button onClick={() => navigate('/tools')}><RefreshCw className="h-4 w-4" aria-hidden /> Review weak topics</Button>
      </div>

      {result.review ? (
        <Card>
          <CardHead title="Question review" subtitle="Your answer, the correct answer and the explanation" />
          <div className="divide-y divide-ink/5">
            {result.review.map((item, index) => {
              const correct = item.yourAnswer !== null && item.yourAnswer === item.correctAnswer;
              return (
                <div key={item.id} className="p-4 sm:p-5">
                  <div className="flex items-start gap-2">
                    <span className={cx('mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white', correct ? 'bg-good' : item.yourAnswer === null ? 'bg-ink-400' : 'bg-bad')}>
                      {correct ? <Check className="h-3.5 w-3.5" aria-hidden /> : item.yourAnswer === null ? <MinusCircle className="h-3.5 w-3.5" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">{index + 1}. {item.prompt}</p>
                      <p className="mt-1 text-[11px] uppercase tracking-wider text-ink-400">{item.chapter}</p>
                      <ul className="mt-2 space-y-1 text-sm">
                        {item.options.map((option, optionIndex) => (
                          <li key={optionIndex} className={cx('flex items-start gap-2 rounded-md px-2 py-1',
                            optionIndex === item.correctAnswer ? 'bg-good-soft text-good' : optionIndex === item.yourAnswer ? 'bg-bad-soft text-bad' : 'text-ink-600')}>
                            <span className="font-mono text-xs">{String.fromCharCode(65 + optionIndex)}</span>
                            <span className="flex-1">{option}</span>
                            {optionIndex === item.correctAnswer && <span className="text-[10px] font-semibold uppercase">Correct</span>}
                            {optionIndex === item.yourAnswer && optionIndex !== item.correctAnswer && <span className="text-[10px] font-semibold uppercase">Your answer</span>}
                          </li>
                        ))}
                      </ul>
                      {item.explanation && <p className="mt-2 rounded-lg bg-paper px-3 py-2 text-xs text-ink-600"><strong className="font-semibold">Why:</strong> {item.explanation}</p>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : (
        <Card className="flex items-start gap-2 p-4 text-sm text-ink-500">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold text-ink">Detailed answers are not released yet</p>
            <p className="mt-0.5">{result.releaseHint ?? 'Your teacher controls when correct answers and explanations become visible.'}</p>
          </div>
        </Card>
      )}
    </div>
  );
}
