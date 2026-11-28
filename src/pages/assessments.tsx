import { useState } from 'react';
import { ArrowRight, CalendarClock, ClipboardList, Clock3, Play, RotateCcw, Target } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useRouter } from '../lib/router';
import { useUser } from '../lib/user';
import type { Assessment, TestRow } from '../lib/types';
import { Badge, Button, Card, CardHead, Empty, Spinner, formatDate, phaseTone, relative, useToast } from '../ui';

export default function AssessmentsPage() {
  const user = useUser();
  if (user.role === 'student') return <StudentAssessments />;
  return <TeacherAssessments />;
}

function StudentAssessments() {
  const { navigate } = useRouter();
  const { notify } = useToast();
  const { data, loading, error, reload } = useAsync(() => api.get<{ assessments: Assessment[] }>('/api/student/assessments'), []);
  const [starting, setStarting] = useState<string | null>(null);

  async function open(assessment: Assessment, fresh = false) {
    if (assessment.lastAttemptId && !fresh) { navigate('/attempts/' + assessment.lastAttemptId); return; }
    setStarting(assessment.id);
    try {
      const payload = await api.post<{ attempt: { id: string } }>('/api/student/tests/' + assessment.id + '/start');
      navigate('/attempts/' + payload.attempt.id);
    } catch (err) {
      notify(errorMessage(err), 'error');
      await reload();
    } finally {
      setStarting(null);
    }
  }

  const list = data?.assessments ?? [];
  const live = list.filter(item => item.phase === 'live');
  const scheduled = list.filter(item => item.phase === 'scheduled');
  const closed = list.filter(item => item.phase === 'closed');

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">Student</p>
        <h1 className="mt-1 text-3xl">Assessments</h1>
        <p className="mt-1 text-sm text-ink-500">Assigned to your classrooms. Start times, attempt limits and answer release are enforced by the server.</p>
      </header>

      {loading && !data ? <Spinner /> : error ? <p className="text-sm text-bad">{error}</p> : (
        <>
          <Card>
            <CardHead title="Open now" subtitle="You can start these assessments" />
            <div className="p-4 sm:p-5">
              {live.length === 0 ? (
                <Empty icon={<ClipboardList className="h-7 w-7" />} title="No assessment is open"
                  hint={scheduled.length ? 'The next one opens ' + formatDate(scheduled[0].startAt) + '.' : 'Check back when your teacher publishes one.'} />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {live.map(item => {
                    const remaining = item.attemptLimit - item.attemptsUsed;
                    const canStart = remaining > 0;
                    return (
                      <div key={item.id} className="rounded-xl border border-ink/10 bg-paper/50 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{item.title}</p>
                            <p className="text-xs text-ink-500">{item.classroom} · {item.teacher}</p>
                          </div>
                          <Badge tone={item.mode === 'learning' ? 'brand' : 'warn'}>{item.mode === 'learning' ? 'Learning' : 'Test'}</Badge>
                        </div>
                        {item.description && <p className="mt-2 line-clamp-2 text-xs text-ink-500">{item.description}</p>}
                        <dl className="mt-3 grid grid-cols-2 gap-y-1 text-[11px] text-ink-500">
                          <div className="flex items-center gap-1"><Target className="h-3 w-3" aria-hidden /> {item.questionCount} questions</div>
                          <div className="flex items-center gap-1"><Clock3 className="h-3 w-3" aria-hidden /> {item.durationMinutes} min</div>
                          <div className="flex items-center gap-1"><RotateCcw className="h-3 w-3" aria-hidden /> {item.attemptsUsed}/{item.attemptLimit} attempts</div>
                          <div className="flex items-center gap-1"><CalendarClock className="h-3 w-3" aria-hidden /> closes {formatDate(item.endAt, false)}</div>
                        </dl>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-ink-400">
                            {item.lastAttemptStatus === 'in_progress'
                              ? 'Attempt in progress — resume where you left off.'
                              : item.attemptsUsed > 0
                                ? item.attemptsUsed + ' of ' + item.attemptLimit + ' attempts used.'
                                : canStart ? 'Ready when you are.' : 'No attempts remaining.'}
                          </span>
                          <Button
                            variant="primary"
                            size="sm"
                            loading={starting === item.id}
                            disabled={!canStart && !item.lastAttemptId}
                            onClick={() => void open(item, canStart && item.lastAttemptStatus !== 'in_progress')}
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden />
                            {item.lastAttemptStatus === 'in_progress'
                              ? 'Resume'
                              : canStart ? (item.attemptsUsed > 0 ? 'New attempt' : 'Start') : 'View result'}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>

          {scheduled.length > 0 && (
            <Card>
              <CardHead title="Scheduled" subtitle="These cannot be started before their start time" />
              <div className="p-2 sm:p-3">
                <ul className="divide-y divide-ink/5">
                  {scheduled.map(item => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-2 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.title}</p>
                        <p className="text-xs text-ink-400">{item.classroom} · opens {formatDate(item.startAt)}</p>
                      </div>
                      <Badge tone={phaseTone(item.phase)}>{item.phase}</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          )}

          {closed.length > 0 && (
            <Card>
              <CardHead title="Closed" subtitle="You can reopen a submitted attempt to read your result" />
              <div className="p-2 sm:p-3">
                <ul className="divide-y divide-ink/5">
                  {closed.map(item => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-2 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{item.title}</p>
                        <p className="text-xs text-ink-400">{item.classroom} · closed {formatDate(item.endAt, false)}{item.bestScore !== null ? ' · best ' + item.bestScore + '%' : ''}</p>
                      </div>
                      <Button size="sm" disabled={!item.lastAttemptId} onClick={() => item.lastAttemptId && navigate('/attempts/' + item.lastAttemptId)}>View result</Button>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

function TeacherAssessments() {
  const { navigate } = useRouter();
  const { data, loading, error } = useAsync(() => api.get<{ tests: TestRow[] }>('/api/tests'), []);
  const list = data?.tests ?? [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">Teaching</p>
          <h1 className="mt-1 text-3xl">Assessments</h1>
          <p className="mt-1 text-sm text-ink-500">Drafts, schedules and results. Open a classroom to create a new assessment.</p>
        </div>
        <Button variant="primary" onClick={() => navigate('/classrooms')}>Choose a classroom <ArrowRight className="h-4 w-4" aria-hidden /></Button>
      </header>

      {loading && !data ? <Spinner /> : error ? <p className="text-sm text-bad">{error}</p> : list.length === 0 ? (
        <Empty icon={<ClipboardList className="h-8 w-8" />} title="No assessments yet"
          hint="Open a classroom, create a draft assessment, then add approved questions from your question bank."
          action={<Button variant="primary" onClick={() => navigate('/classrooms')}>Open classrooms</Button>} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map(test => (
            <button key={test.id} onClick={() => navigate('/tests/' + test.id)} className="card p-4 text-left transition hover:border-brand/40">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={phaseTone(test.phase)}>{test.phase}</Badge>
                <Badge tone={test.mode === 'learning' ? 'brand' : 'warn'}>{test.mode === 'learning' ? 'Learning mode' : 'Demo/Test mode'}</Badge>
              </div>
              <p className="mt-2 font-display text-lg leading-snug">{test.title}</p>
              <p className="text-xs text-ink-500">{test.classroom} · {test.questions} questions · {test.submissions} submissions</p>
              <p className="mt-1 text-[11px] text-ink-400">{test.start_at ? formatDate(test.start_at) + ' → ' + formatDate(test.end_at) : 'Schedule not set'} · updated {relative(test.updated_at)}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
