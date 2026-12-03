import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, ClipboardList, Eye, FileText, Lock, Plus, Send, Sparkles, Trash2, Unlock, X } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useRouter } from '../lib/router';
import type { Book, BuilderQuestion, BuilderTest, Question, TeacherAttemptDetail } from '../lib/types';
import {
  Badge, Button, Card, CardHead, Empty, Field, Input, Modal, Select, Spinner, Stat, Tabs, Textarea,
  TableScrollHint, cx, formatDate, phaseTone, plural, useToast,
} from '../ui';

function toLocalInput(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}
function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default function BuilderPage({ id }: { id: string }) {
  const { navigate } = useRouter();
  const { notify } = useToast();
  const builder = useAsync(() => api.get<BuilderTest>('/api/tests/' + id), [id]);
  const bank = useAsync(() => api.get<{ questions: Question[] }>('/api/questions?status=approved'), []);
  const books = useAsync(() => api.get<{ books: Book[] }>('/api/books'), []);
  const results = useAsync(() => api.get<{
    attempts: Array<{ id: string; name: string; email: string; status: string; score: number; max_score: number; accuracy: number; correct_count: number; wrong_count: number; unanswered_count: number; submitted_at: string | null }>;
    questionStats: Array<{ question_id: string; prompt: string; answered: number; correct: number }>;
    notAttempted: Array<{ id: string; name: string; email: string }>;
  }>('/api/tests/' + id + '/results'), [id]);

  const [tab, setTab] = useState('questions');
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const [bookFilter, setBookFilter] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [preview, setPreview] = useState(false);
  const [previewData, setPreviewData] = useState<{ questions: Array<{ id: string; prompt: string; options: string[]; answer: number; explanation: string }> } | null>(null);
  // Per-student drill-down: ownership-gated server endpoint, loaded on demand.
  const [reviewId, setReviewId] = useState<string | null>(null);
  const review = useAsync(
    () => (reviewId ? api.get<TeacherAttemptDetail>('/api/tests/' + id + '/attempts/' + reviewId) : Promise.resolve(null)),
    [reviewId, id],
  );
  const [form, setForm] = useState({
    title: '', description: '', mode: 'test' as 'test' | 'learning',
    startAt: '', endAt: '', durationMinutes: 30, attemptLimit: 1, passMark: 40,
    revealPolicy: 'after_end' as 'immediate' | 'after_end' | 'manual' | 'never',
    showReview: true, shuffle: false, lateEntry: true, randomizeOptions: false,
    // Recurring schedule + difficulty mix. Persisted on the test row and applied when
    // publishing (recurrence) or generating questions (mix).
    recurrence: 'none' as 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly',
    recurrenceUntil: '',
    difficultyMix: { Easy: 0, Medium: 0, Hard: 0 } as Record<'Easy' | 'Medium' | 'Hard', number>,
  });

  const test = builder.data?.test;
  const questions = builder.data?.questions ?? [];

  useEffect(() => {
    if (!test) return;
    setForm({
      title: test.title, description: test.description, mode: test.mode,
      startAt: toLocalInput(test.start_at), endAt: toLocalInput(test.end_at),
      durationMinutes: test.duration_minutes, attemptLimit: test.attempt_limit, passMark: test.pass_mark,
      revealPolicy: test.reveal_policy, showReview: Boolean(test.show_review),
      shuffle: Boolean(test.shuffle), lateEntry: Boolean(test.late_entry),
      randomizeOptions: Boolean(test.randomize_options),
      recurrence: (test.recurrence ?? 'none') as typeof form.recurrence,
      recurrenceUntil: toLocalInput(test.recurrence_until ?? null),
      difficultyMix: (() => {
        try {
          const parsed = JSON.parse(test.difficulty_mix || '{}') as Record<string, unknown>;
          return {
            Easy: Math.max(0, Number(parsed.Easy) || 0),
            Medium: Math.max(0, Number(parsed.Medium) || 0),
            Hard: Math.max(0, Number(parsed.Hard) || 0),
          };
        } catch {
          return { Easy: 0, Medium: 0, Hard: 0 };
        }
      })(),
    });
  }, [test]);

  const payload = useMemo(() => ({
    title: form.title, description: form.description, mode: form.mode,
    startAt: fromLocalInput(form.startAt), endAt: fromLocalInput(form.endAt),
    durationMinutes: Number(form.durationMinutes), attemptLimit: Number(form.attemptLimit),
    passMark: Number(form.passMark), revealPolicy: form.revealPolicy,
    showReview: form.showReview, shuffle: form.shuffle, lateEntry: form.lateEntry,
    randomizeOptions: form.randomizeOptions, recurrence: form.recurrence,
    recurrenceUntil: fromLocalInput(form.recurrenceUntil),
    difficultyMix: form.difficultyMix,
  }), [form]);

  async function save(quiet = false) {
    setBusy(true);
    try {
      await api.patch('/api/tests/' + id, payload);
      if (!quiet) notify('Assessment settings saved.', 'success');
      await builder.reload();
      return true;
    } catch (err) {
      notify(errorMessage(err), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    setBusy(true);
    try {
      await api.patch('/api/tests/' + id, payload);
      await api.post('/api/tests/' + id + '/publish', payload);
      notify('Assessment published. Students can now see it on their schedule.', 'success');
      await builder.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function addQuestions() {
    if (!chosen.length) return;
    setBusy(true);
    try {
      await api.post('/api/tests/' + id + '/questions', { questionIds: chosen });
      notify(chosen.length + ' question' + (chosen.length > 1 ? 's' : '') + ' added.', 'success');
      setChosen([]);
      setPicker(false);
      await builder.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function removeQuestion(questionId: string) {
    if (!window.confirm('Remove this question from the assessment?')) return;
    setBusy(true);
    try {
      await api.delete('/api/tests/' + id + '/questions/' + questionId);
      await builder.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function openPreview() {
    try {
      const data = await api.get<{ questions: Array<{ id: string; prompt: string; options: string[]; answer: number; explanation: string }> }>('/api/tests/' + id + '/preview');
      setPreviewData(data);
      setPreview(true);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  }

  if (builder.loading && !builder.data) return <Spinner label="Opening the builder…" />;
  if (builder.error) return <Empty title="Assessment unavailable" hint={builder.error} action={<Button onClick={() => navigate('/assessments')}>Back</Button>} />;
  if (!test) return null;

  const existing = new Set(questions.map(question => question.id));
  const available = (bank.data?.questions ?? []).filter(question => !existing.has(question.id) && (!bookFilter || question.bookId === bookFilter));
  const canEdit = !test.closed_at;
  const marks = questions.reduce((sum, question) => sum + Number(question.marks), 0);

  return (
    <div className="space-y-5">
      <button onClick={() => navigate('/classrooms/' + test.classroom_id)} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {builder.data?.classroom?.name ?? 'Classroom'}
      </button>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl">{test.title}</h1>
            <Badge tone={phaseTone(test.phase)}>{test.phase}</Badge>
            <Badge tone={test.mode === 'learning' ? 'brand' : 'warn'}>{test.mode === 'learning' ? 'Learning mode' : 'Demo/Test mode'}</Badge>
          </div>
          <p className="mt-1 text-sm text-ink-500">
            {builder.data?.classroom?.name} · {plural(questions.length, 'question')} · {plural(marks, 'mark')} ·{' '}
            {plural(builder.data?.attempts.filter(attempt => attempt.status === 'submitted').length ?? 0, 'submission')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={openPreview} disabled={!questions.length}><Eye className="h-4 w-4" aria-hidden /> Preview</Button>
          {!test.closed_at && !test.published_at && <Button variant="primary" loading={busy} onClick={publish} disabled={!questions.length}><Send className="h-4 w-4" aria-hidden /> Publish</Button>}
          {test.published_at && !test.closed_at && (
            <Button variant="ghost" loading={busy} onClick={async () => {
              if (!window.confirm('Close this assessment? In-progress attempts are submitted for grading.')) return;
              try { await api.post('/api/tests/' + id + '/close'); notify('Assessment closed.', 'success'); await builder.reload(); }
              catch (err) { notify(errorMessage(err), 'error'); }
            }}><Lock className="h-4 w-4" aria-hidden /> Close</Button>
          )}
        </div>
      </header>

      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'questions', label: 'Questions', count: questions.length },
        { id: 'settings', label: 'Settings & schedule' },
        { id: 'results', label: 'Results', count: results.data?.attempts.filter(attempt => attempt.status === 'submitted').length },
      ]} />

      {tab === 'questions' && (
        <div className="space-y-3">
          {questions.length === 0 ? (
            <Empty icon={<ClipboardList className="h-8 w-8" />} title="No questions yet"
              hint="Add approved questions from your question bank. Generated questions must be reviewed and approved first."
              action={<Button variant="primary" onClick={() => setPicker(true)}><Plus className="h-4 w-4" aria-hidden /> Add questions</Button>} />
          ) : (
            <Card>
              <CardHead title="Question order" subtitle="Students see these in order unless shuffling is enabled"
                action={canEdit ? <Button size="sm" variant="primary" onClick={() => setPicker(true)}><Plus className="h-3.5 w-3.5" aria-hidden /> Add</Button> : undefined} />
              <ol className="divide-y divide-ink/5">
                {questions.map((question: BuilderQuestion) => (
                  <li key={question.id} className="flex items-start gap-3 p-4">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-paper text-xs font-bold text-ink-500">{question.position}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink">{question.prompt}</p>
                      <p className="mt-1 text-[11px] text-ink-400">{question.chapter} · {question.difficulty} · {question.marks} mark{question.marks > 1 ? 's' : ''}</p>
                      <p className="mt-1 text-xs text-good">Answer: {question.options[question.answer]}</p>
                    </div>
                    {canEdit && <Button size="sm" variant="danger" onClick={() => void removeQuestion(question.id)}><Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove</Button>}
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>
      )}

      {tab === 'settings' && (
        <div className="space-y-4">
          <Card>
            <CardHead title="Assessment configuration" subtitle={canEdit ? 'Changes apply to future attempts' : 'This assessment is closed and read-only'} />
            <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <Field label="Title" htmlFor="b-title" className="sm:col-span-2"><Input id="b-title" value={form.title} onChange={event => setForm(old => ({ ...old, title: event.target.value }))} disabled={!canEdit} /></Field>
              <Field label="Instructions for students" htmlFor="b-desc" className="sm:col-span-2"><Textarea id="b-desc" value={form.description} onChange={event => setForm(old => ({ ...old, description: event.target.value }))} disabled={!canEdit} /></Field>
              <Field label="Assessment mode" htmlFor="b-mode" hint="Learning mode reveals correctness after each answer; Demo/Test mode never does during the attempt.">
                <Select id="b-mode" value={form.mode} onChange={event => setForm(old => ({ ...old, mode: event.target.value as 'test' | 'learning' }))} disabled={!canEdit || (builder.data?.attempts.filter(attempt => attempt.status === 'submitted').length ?? 0) > 0}>
                  <option value="test">Demo/Test mode</option>
                  <option value="learning">Learning mode</option>
                </Select>
              </Field>
              <Field label="Answer release" htmlFor="b-reveal" hint="When students may see correct answers and explanations.">
                <Select id="b-reveal" value={form.revealPolicy} onChange={event => setForm(old => ({ ...old, revealPolicy: event.target.value as typeof form.revealPolicy }))} disabled={!canEdit}>
                  <option value="after_end">After the assessment closes</option>
                  <option value="immediate">Immediately after submission</option>
                  <option value="manual">Only when I release them</option>
                  <option value="never">Never release answers</option>
                </Select>
              </Field>
              <Field label="Starts" htmlFor="b-start"><Input id="b-start" type="datetime-local" value={form.startAt} onChange={event => setForm(old => ({ ...old, startAt: event.target.value }))} disabled={!canEdit} /></Field>
              <Field label="Ends" htmlFor="b-end"><Input id="b-end" type="datetime-local" value={form.endAt} onChange={event => setForm(old => ({ ...old, endAt: event.target.value }))} disabled={!canEdit} /></Field>
              <Field label="Repeat schedule" htmlFor="b-recurrence" hint="Repeating assessments are created on publish, one session per occurrence.">
                <Select id="b-recurrence" value={form.recurrence} onChange={event => setForm(old => ({ ...old, recurrence: event.target.value as typeof form.recurrence }))} disabled={!canEdit}>
                  <option value="none">One-off</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every two weeks</option>
                  <option value="monthly">Monthly</option>
                </Select>
              </Field>
              <Field label="Repeat until" htmlFor="b-recurrence-until">
                <Input id="b-recurrence-until" type="datetime-local" value={form.recurrenceUntil} onChange={event => setForm(old => ({ ...old, recurrenceUntil: event.target.value }))} disabled={!canEdit || form.recurrence === 'none'} />
              </Field>
              <Field label="Duration (minutes)" htmlFor="b-duration"><Input id="b-duration" type="number" min={1} max={600} value={form.durationMinutes} onChange={event => setForm(old => ({ ...old, durationMinutes: Number(event.target.value) }))} disabled={!canEdit} /></Field>
              <Field label="Allowed attempts" htmlFor="b-attempts"><Input id="b-attempts" type="number" min={1} max={10} value={form.attemptLimit} onChange={event => setForm(old => ({ ...old, attemptLimit: Number(event.target.value) }))} disabled={!canEdit} /></Field>
              <Field label="Pass mark (%)" htmlFor="b-pass"><Input id="b-pass" type="number" min={0} max={100} value={form.passMark} onChange={event => setForm(old => ({ ...old, passMark: Number(event.target.value) }))} disabled={!canEdit} /></Field>
              <Field label="Difficulty mix" htmlFor="b-mix-easy" className="sm:col-span-2" hint="Weights, not percentages: the generator splits the requested batch across the three levels. Leave all at zero to use the default medium difficulty.">
                <div className="grid grid-cols-3 gap-2">
                  {(['Easy', 'Medium', 'Hard'] as const).map(level => (
                    <label key={level} className="space-y-1 text-[11px] font-bold text-ink-500">
                      <span>{level}</span>
                      <Input
                        id={'b-mix-' + level.toLowerCase()}
                        type="number"
                        min={0}
                        max={100}
                        value={form.difficultyMix[level]}
                        onChange={event => setForm(old => ({ ...old, difficultyMix: { ...old.difficultyMix, [level]: Math.max(0, Number(event.target.value) || 0) } }))}
                        disabled={!canEdit}
                      />
                    </label>
                  ))}
                </div>
              </Field>
              <div className="space-y-2 sm:col-span-2">
                {[
                  { key: 'showReview' as const, label: 'Show question-by-question review after release' },
                  { key: 'shuffle' as const, label: 'Shuffle question order for each attempt' },
                  { key: 'randomizeOptions' as const, label: 'Shuffle answer options too' },
                  { key: 'lateEntry' as const, label: 'Allow late entry after the start time' },
                ].map(item => (
                  <label key={item.key} className="flex items-center gap-2 text-sm text-ink-600">
                    <input type="checkbox" checked={form[item.key]} onChange={event => setForm(old => ({ ...old, [item.key]: event.target.checked }))} disabled={!canEdit} className="h-4 w-4 rounded border-ink/30" />
                    {item.label}
                  </label>
                ))}
              </div>
            </div>
            {canEdit && (
              <div className="flex flex-wrap justify-end gap-2 border-t border-ink/10 px-4 py-3 sm:px-5">
                <Button loading={busy} onClick={() => void save()}><CheckCircle2 className="h-4 w-4" aria-hidden /> Save settings</Button>
                {!test.published_at && <Button variant="primary" loading={busy} onClick={publish} disabled={!questions.length}><Send className="h-4 w-4" aria-hidden /> Save & publish</Button>}
              </div>
            )}
          </Card>

          {test.published_at && (
            <Card className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">Answer release</p>
                  <p className="text-xs text-ink-500">{test.answers_released_at ? 'Released ' + formatDate(test.answers_released_at) : test.reveal_policy === 'manual' ? 'Manual — release when you are ready.' : 'Controlled by the configured policy.'}</p>
                </div>
                <Button onClick={async () => {
                  try { await api.post('/api/tests/' + id + '/release'); notify('Answers released to students.', 'success'); await builder.reload(); }
                  catch (err) { notify(errorMessage(err), 'error'); }
                }}><Unlock className="h-4 w-4" aria-hidden /> Release answers now</Button>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === 'results' && (
        <div className="space-y-4">
          {results.loading && !results.data ? <Spinner /> : !results.data ? (
            <p className="text-sm text-bad">{results.error}</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Submissions" value={results.data.attempts.filter(attempt => attempt.status === 'submitted').length} />
                <Stat label="Average" value={results.data.attempts.length ? Math.round(results.data.attempts.reduce((sum, attempt) => sum + Number(attempt.accuracy), 0) / results.data.attempts.length) + '%' : '—'} />
                <Stat label="Passed" value={results.data.attempts.filter(attempt => attempt.status === 'submitted' && (attempt.max_score ? Math.round(attempt.score / attempt.max_score * 100) >= test.pass_mark : false)).length} note={'Pass mark ' + test.pass_mark + '%'} />
                <Stat label="Not attempted" value={results.data.notAttempted.length} />
              </div>

              <Card>
                <CardHead title="Student results" subtitle="Calculated from saved server-side grades" />
                <TableScrollHint />
                <div className="overflow-x-auto">
                  <table className="table-base min-w-[680px]">
                    <thead><tr><th>Student</th><th>Score</th><th>Correct</th><th>Wrong</th><th>Unanswered</th><th>Accuracy</th><th>Submitted</th><th className="text-right">Review</th></tr></thead>
                    <tbody>
                      {results.data.attempts.length === 0 ? (
                        <tr><td colSpan={8} className="text-center text-sm text-ink-400">No attempts yet.</td></tr>
                      ) : results.data.attempts.map(attempt => (
                        <tr key={attempt.id}>
                          <td><p className="font-medium">{attempt.name}</p><p className="text-xs text-ink-400">{attempt.email}</p></td>
                          <td className="font-semibold">{attempt.score}/{attempt.max_score}</td>
                          <td className="text-good">{attempt.correct_count}</td>
                          <td className="text-bad">{attempt.wrong_count}</td>
                          <td className="text-ink-400">{attempt.unanswered_count}</td>
                          <td>{attempt.accuracy}%</td>
                          <td className="text-xs text-ink-400">{attempt.submitted_at ? formatDate(attempt.submitted_at) : 'In progress'}</td>
                          <td className="text-right">
                            <Button size="sm" onClick={() => setReviewId(attempt.id)}><Eye className="h-3.5 w-3.5" aria-hidden /> Review</Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHead title="Question difficulty" subtitle="Correct vs answered across all attempts" />
                  <div className="p-4 sm:p-5">
                    {results.data.questionStats.length === 0 ? <p className="text-sm text-ink-400">No answer data yet.</p> : (
                      <ul className="space-y-3">
                        {results.data.questionStats.map(stat => {
                          const rate = stat.answered ? Math.round((stat.correct / stat.answered) * 100) : 0;
                          return (
                            <li key={stat.question_id}>
                              <p className="line-clamp-2 text-sm">{stat.prompt}</p>
                              <div className="mt-1 flex items-center gap-2 text-xs text-ink-400">
                                <span className={rate >= 60 ? 'font-semibold text-good' : 'font-semibold text-bad'}>{rate}% correct</span>
                                <span>{stat.correct}/{stat.answered} answered</span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </Card>
                <Card>
                  <CardHead title="Not attempted" subtitle="Enrolled students without a submission" />
                  <div className="p-4 sm:p-5">
                    {results.data.notAttempted.length === 0 ? <p className="text-sm text-ink-400">Every enrolled student has submitted.</p> : (
                      <ul className="space-y-2">
                        {results.data.notAttempted.map(student => (
                          <li key={student.id} className="flex items-center justify-between gap-2 rounded-lg border border-ink/10 p-2.5 text-sm">
                            <span>{student.name}</span><span className="text-xs text-ink-400">{student.email}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </Card>
              </div>
            </>
          )}
        </div>
      )}

      {/* Per-student review: chosen options, correct answers and explanations. */}
      <Modal open={Boolean(reviewId)} onClose={() => setReviewId(null)} wide
        title={review.data ? 'Review · ' + review.data.attempt.name : 'Attempt review'}
        footer={<Button onClick={() => setReviewId(null)}>Close</Button>}>
        {review.loading && !review.data ? <Spinner /> : !review.data ? (
          <p className="text-sm text-bad">{review.error || 'This attempt could not be loaded.'}</p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-paper px-3 py-2"><p className="text-[10px] font-bold text-ink-400">Score</p><p className="text-[15px] font-extrabold">{review.data.attempt.score}/{review.data.attempt.maxScore}</p></div>
              <div className="rounded-xl bg-paper px-3 py-2"><p className="text-[10px] font-bold text-ink-400">Accuracy</p><p className="text-[15px] font-extrabold">{review.data.attempt.accuracy}%</p></div>
              <div className="rounded-xl bg-paper px-3 py-2"><p className="text-[10px] font-bold text-ink-400">Correct</p><p className="text-[15px] font-extrabold text-good">{review.data.attempt.correct}</p></div>
              <div className="rounded-xl bg-paper px-3 py-2"><p className="text-[10px] font-bold text-ink-400">Unanswered</p><p className="text-[15px] font-extrabold text-ink-400">{review.data.attempt.unanswered}</p></div>
            </div>
            <p className="text-[12px] text-ink-400">
              {review.data.attempt.email} · attempt {review.data.attempt.attemptNumber} · {review.data.attempt.submittedAt ? formatDate(review.data.attempt.submittedAt) : 'not submitted'}
            </p>
            <ul className="space-y-3">
              {review.data.questions.map(question => (
                <li key={question.id} className="rounded-xl border border-ink/10 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 text-sm font-semibold">{question.position}. {question.prompt}</p>
                    <Badge tone={question.isCorrect === null ? 'neutral' : question.isCorrect ? 'good' : 'bad'}>
                      {question.isCorrect === null ? 'unanswered' : question.isCorrect ? 'correct' : 'wrong'}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-400">{question.chapter} · {question.difficulty} · {question.marks} mark{question.marks === 1 ? '' : 's'}</p>
                  <ul className="mt-2 space-y-1">
                    {question.options.map((option, optionIndex) => {
                      const isCorrect = optionIndex === question.correctAnswer;
                      const isChosen = optionIndex === question.chosenAnswer;
                      return (
                        <li key={optionIndex} className={cx(
                          'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px]',
                          isCorrect ? 'border-good/40 bg-good-soft/60' : isChosen ? 'border-bad/40 bg-bad-soft/50' : 'border-ink/10',
                        )}>
                          <span className="font-bold text-ink-400">{String.fromCharCode(65 + optionIndex)}</span>
                          <span className="flex-1">{option}</span>
                          {isChosen && <Badge tone={isCorrect ? 'good' : 'bad'}>chosen</Badge>}
                          {isCorrect && !isChosen && <Badge tone="good">correct</Badge>}
                        </li>
                      );
                    })}
                  </ul>
                  {question.explanation && (
                    <p className="mt-2 rounded-lg bg-paper px-2.5 py-1.5 text-[12px] text-ink-500">
                      <span className="font-bold text-ink">Why: </span>{question.explanation}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>

      <Modal open={picker} onClose={() => setPicker(false)} title="Add approved questions" wide
        footer={<><Button onClick={() => setPicker(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={addQuestions} disabled={!chosen.length}>Add {chosen.length || ''} question{chosen.length === 1 ? '' : 's'}</Button></>}>
        <div className="space-y-3">
          <Field label="Filter by book">
            <Select value={bookFilter} onChange={event => setBookFilter(event.target.value)}>
              <option value="">All books</option>
              {(books.data?.books ?? []).map(book => <option key={book.id} value={book.id}>{book.title}</option>)}
            </Select>
          </Field>
          <div className="rounded-lg border border-ink/10">
            {available.length === 0 ? (
              <p className="p-4 text-sm text-ink-400">No approved questions available. Generate questions from a book and approve them in the question bank.</p>
            ) : (
              <ul className="max-h-72 divide-y divide-ink/5 overflow-y-auto scroll-thin">
                {available.map(question => {
                  const checked = chosen.includes(question.id);
                  return (
                    <li key={question.id}>
                      <label className={cx('flex cursor-pointer items-start gap-2 p-3 text-sm', checked && 'bg-brand-soft/50')}>
                        <input type="checkbox" checked={checked} onChange={event => setChosen(old => event.target.checked ? [...old, question.id] : old.filter(id => id !== question.id))} className="mt-0.5 h-4 w-4 rounded border-ink/30" />
                        <span className="flex-1">
                          <span className="block font-medium text-ink">{question.prompt}</span>
                          <span className="mt-0.5 block text-[11px] text-ink-400">{question.chapter} · {question.difficulty}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <p className="text-xs text-ink-400"><Sparkles className="mr-1 inline h-3 w-3" aria-hidden />Only approved questions can be published to students.</p>
        </div>
      </Modal>

      <Modal open={preview} onClose={() => setPreview(false)} title="Preview as a student" wide
        footer={<Button variant="primary" onClick={() => setPreview(false)}>Close preview</Button>}>
        <p className="mb-3 rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent">Teacher preview — answer keys are shown here only because you own this assessment. Students never receive them.</p>
        <div className="space-y-3">
          {(previewData?.questions ?? []).map((question, index) => (
            <div key={question.id} className="rounded-lg border border-ink/10 p-3">
              <p className="text-sm font-medium">{index + 1}. {question.prompt}</p>
              <ul className="mt-2 space-y-1 text-sm">
                {question.options.map((option, optionIndex) => (
                  <li key={optionIndex} className={cx('rounded px-2 py-1', optionIndex === question.answer ? 'bg-good-soft text-good' : 'text-ink-600')}>
                    {String.fromCharCode(65 + optionIndex)}. {option}
                  </li>
                ))}
              </ul>
              {question.explanation && <p className="mt-1 text-xs text-ink-500">{question.explanation}</p>}
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
