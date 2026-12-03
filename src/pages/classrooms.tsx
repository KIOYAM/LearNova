import { useState } from 'react';
import {
  ArrowLeft, Archive, BookOpen, CheckCircle2, ClipboardList, Copy, Clock3, DoorOpen, FileText, Plus, School, Trash2, UserPlus, Users, X,
} from 'lucide-react';
import { ApiError, api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { useRouter } from '../lib/router';
import { useUser } from '../lib/user';
import type { ClassroomDetail, ClassroomSummary, ClassroomTest, Invitation, Member, Room } from '../lib/types';
import {
  Badge, Button, Card, CardHead, Empty, Field, Input, Modal, ProgressBar, Select, Spinner, Stat, Tabs, Textarea,
  TableScrollHint, formatBytes, formatDate, phaseTone, useToast,
} from '../ui';

export default function ClassroomsPage() {
  const user = useUser();
  const { navigate } = useRouter();
  const { notify } = useToast();
  const classrooms = useAsync(() => api.get<{ classrooms: ClassroomSummary[] }>('/api/classrooms'), []);
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      await api.post('/api/classrooms', { name, subject, description });
      setCreating(false);
      setName(''); setSubject(''); setDescription('');
      notify('Classroom created.', 'success');
      await classrooms.reload();
    } catch (err) {
      // 402 = plan limit reached. Send the teacher to the pricing page instead of only
      // showing the raw server message.
      if (err instanceof ApiError && err.status === 402) {
        notify(err.message, 'info');
        setCreating(false);
        navigate('/plans');
        return;
      }
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  const all = classrooms.data?.classrooms ?? [];
  const list = all.filter(room => showArchived || !room.archived);
  const canCreate = user.role !== 'student';

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-400">{canCreate ? 'Teaching' : 'Learning'}</p>
          <h1 className="mt-1 text-3xl">Classrooms</h1>
          <p className="mt-1 text-sm text-ink-500">{canCreate ? 'Create classrooms, organise rooms and invite your students.' : 'Classrooms you are enrolled in.'}</p>
        </div>
        <div className="flex items-center gap-2">
          {all.some(room => room.archived) && (
            <label className="flex items-center gap-2 text-xs font-medium text-ink-500">
              <input type="checkbox" checked={showArchived} onChange={event => setShowArchived(event.target.checked)} className="h-4 w-4 rounded border-ink/30" />
              Show archived
            </label>
          )}
          {canCreate && <Button variant="primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" aria-hidden /> New classroom</Button>}
        </div>
      </header>

      {classrooms.loading && !classrooms.data ? <Spinner /> : classrooms.error ? (
        <p className="text-sm text-bad">{classrooms.error}</p>
      ) : list.length === 0 ? (
        <Empty icon={<School className="h-8 w-8" />} title={canCreate ? 'No classrooms yet' : 'You are not enrolled yet'}
          hint={canCreate ? 'Create a classroom, add rooms and invite students with an expiring invitation link.' : 'Ask your teacher for an invitation link to join a classroom.'}
          action={canCreate ? <Button variant="primary" onClick={() => setCreating(true)}>Create classroom</Button> : undefined} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map(room => (
            <button key={room.id} onClick={() => navigate('/classrooms/' + room.id)} className="card group p-4 text-left transition hover:border-brand/40">
              <div className="flex items-start justify-between gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-soft text-brand"><School className="h-4 w-4" /></span>
                {room.archived ? <Badge tone="neutral">Archived</Badge> : <Badge tone="brand">{room.role === 'teacher' ? 'Owner' : room.subject || 'Classroom'}</Badge>}
              </div>
              <p className="mt-3 font-display text-lg leading-snug text-ink group-hover:text-brand">{room.name}</p>
              <p className="mt-1 line-clamp-2 text-xs text-ink-500">{room.description || 'No description yet.'}</p>
              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-400">
                <span>{room.students} students</span><span>{room.rooms} rooms</span><span>{room.materials} materials</span><span>{room.tests} assessments</span>
              </div>
            </button>
          ))}
        </div>
      )}

      <Modal open={creating} onClose={() => setCreating(false)} title="Create a classroom"
        footer={<><Button onClick={() => setCreating(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={create} disabled={name.trim().length < 2}>Create classroom</Button></>}>
        <div className="space-y-3">
          <Field label="Classroom name" htmlFor="class-name"><Input id="class-name" value={name} onChange={event => setName(event.target.value)} placeholder="Grade 10 — Mathematics" /></Field>
          <Field label="Subject" htmlFor="class-subject" hint="Optional, shown on the classroom card."><Input id="class-subject" value={subject} onChange={event => setSubject(event.target.value)} placeholder="Mathematics" /></Field>
          <Field label="Description" htmlFor="class-desc"><Textarea id="class-desc" value={description} onChange={event => setDescription(event.target.value)} placeholder="What this classroom covers this term." /></Field>
        </div>
      </Modal>
    </div>
  );
}

type Analytics = {
  students: Array<{ id: string; name: string; email: string; room: string | null; attempts: number; avg: number | null; best: number | null; last: string | null }>;
  tests: Array<{ id: string; title: string; submissions: number; avg: number | null; pass: number }>;
  weakQuestions: Array<{ id: string; prompt: string; wrong: number; total: number }>;
  isTeacher: boolean;
};

export function ClassroomPage({ id }: { id: string }) {
  const { navigate } = useRouter();
  const { notify } = useToast();
  const detail = useAsync(() => api.get<ClassroomDetail>('/api/classrooms/' + id), [id]);
  const analytics = useAsync(() => api.get<Analytics>('/api/classrooms/' + id + '/analytics'), [id]);
  const [tab, setTab] = useState('overview');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRoom, setInviteRoom] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [newRoom, setNewRoom] = useState('');
  const [creatingTest, setCreatingTest] = useState(false);
  const [testTitle, setTestTitle] = useState('');
  const [testMode, setTestMode] = useState<'test' | 'learning'>('test');

  const data = detail.data;
  const canManage = Boolean(data?.classroom.canManage);

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await action();
      notify(message, 'success');
      await detail.reload();
      await analytics.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function saveClassroom() {
    await run(() => api.patch('/api/classrooms/' + id, { name, description }), 'Classroom updated.');
    setEditing(false);
  }

  async function addRoom() {
    if (newRoom.trim().length < 2) return;
    await run(() => api.post('/api/classrooms/' + id + '/rooms', { name: newRoom }), 'Room added.');
    setNewRoom('');
  }

  async function invite() {
    if (!inviteEmail.trim()) return;
    setBusy(true);
    try {
      const result = await api.post<{ path: string }>('/api/classrooms/' + id + '/invitations', { email: inviteEmail, roomId: inviteRoom || null });
      const link = window.location.origin + result.path;
      setInviteLink(link);
      setInviteEmail('');
      setInviteRoom('');
      notify('Invitation created. Share the link with the student.', 'success');
      await detail.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function createTest() {
    if (testTitle.trim().length < 2) return;
    setBusy(true);
    try {
      const result = await api.post<{ test: { id: string } }>('/api/tests', { classroomId: id, title: testTitle, mode: testMode });
      setCreatingTest(false);
      setTestTitle('');
      navigate('/tests/' + result.test.id);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (detail.loading && !data) return <Spinner label="Opening classroom…" />;
  if (detail.error) return <Empty title="Classroom unavailable" hint={detail.error} action={<Button onClick={() => navigate('/classrooms')}>Back to classrooms</Button>} />;
  if (!data) return null;

  const stats = analytics.data;

  return (
    <div className="space-y-5">
      <button onClick={() => navigate('/classrooms')} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> All classrooms
      </button>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl">{data.classroom.name}</h1>
            {data.classroom.archived ? <Badge tone="neutral">Archived</Badge> : <Badge tone="brand">{data.classroom.subject || 'General'}</Badge>}
          </div>
          <p className="mt-1 max-w-2xl text-sm text-ink-500">{data.classroom.description || 'No description yet.'}</p>
          <p className="mt-1 text-xs text-ink-400">Created {formatDate(data.classroom.created_at, false)} · {data.members.length} participants</p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => { setName(data.classroom.name); setDescription(data.classroom.description); setEditing(true); }}>Edit</Button>
            <Button onClick={() => run(() => api.patch('/api/classrooms/' + id, { archived: !data.classroom.archived }), data.classroom.archived ? 'Classroom restored.' : 'Classroom archived.')} loading={busy}>
              <Archive className="h-4 w-4" aria-hidden /> {data.classroom.archived ? 'Restore' : 'Archive'}
            </Button>
            <Button variant="danger" onClick={() => {
              if (!window.confirm('Delete this classroom? This permanently removes its rooms, shares and invitations. Classrooms with submitted assessments must be archived instead.')) return;
              void run(() => api.delete('/api/classrooms/' + id), 'Classroom deleted.').then(() => navigate('/classrooms'));
            }}><Trash2 className="h-4 w-4" aria-hidden /> Delete</Button>
          </div>
        )}
      </header>

      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'participants', label: 'Participants', count: data.members.length },
        { id: 'materials', label: 'Materials', count: data.materials.length },
        { id: 'assessments', label: 'Assessments', count: data.tests.length },
      ]} />

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Students" value={data.members.filter(member => member.role === 'student').length} note={`${data.rooms.length} rooms`} icon={<Users className="h-4 w-4" />} />
            <Stat label="Shared materials" value={data.materials.length} note="Only these files are visible to students" icon={<FileText className="h-4 w-4" />} />
            <Stat label="Assessments" value={data.tests.length} note={`${data.tests.filter(test => test.published_at).length} published`} icon={<ClipboardList className="h-4 w-4" />} />
            <Stat label="Submissions" value={data.tests.reduce((sum, test) => sum + Number(test.submissions), 0)} note="Server-graded attempts" icon={<CheckCircle2 className="h-4 w-4" />} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHead title="Rooms" subtitle="Rooms group students inside this classroom" />
              <div className="p-4 sm:p-5">
                {data.rooms.length === 0 ? <p className="text-sm text-ink-400">No rooms yet.</p> : (
                  <ul className="space-y-2">
                    {data.rooms.map(room => <RoomRow key={room.id} room={room} canManage={canManage} onChanged={() => detail.reload()} />)}
                  </ul>
                )}
                {canManage && (
                  <div className="mt-3 flex gap-2">
                    <Input value={newRoom} onChange={event => setNewRoom(event.target.value)} placeholder="New room name" aria-label="New room name" />
                    <Button variant="primary" onClick={addRoom} loading={busy} disabled={newRoom.trim().length < 2}><Plus className="h-4 w-4" aria-hidden /> Add</Button>
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <CardHead title="Class performance" subtitle={canManage ? 'Average accuracy across submitted attempts' : 'Your performance in this classroom'} />
              <div className="p-4 sm:p-5">
                {analytics.loading && !stats ? <Spinner /> : !stats ? <p className="text-sm text-bad">{analytics.error}</p> : stats.students.length === 0 ? (
                  <p className="text-sm text-ink-400">No students to report yet.</p>
                ) : (
                  <ul className="space-y-3">
                    {stats.students.map(student => (
                      <li key={student.id}>
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="truncate font-medium">{student.name}{student.room ? <span className="text-ink-400"> · {student.room}</span> : null}</span>
                          <span className="shrink-0 font-semibold text-ink">{student.avg === null ? 'No attempts' : Math.round(Number(student.avg)) + '%'}</span>
                        </div>
                        <div className="mt-1.5"><ProgressBar value={Number(student.avg ?? 0)} tone={Number(student.avg ?? 0) >= 60 ? 'good' : 'bad'} label={student.name + ' accuracy'} /></div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          </div>

          {canManage && stats && stats.weakQuestions.length > 0 && (
            <Card>
              <CardHead title="Questions to revisit" subtitle="Ranked by wrong-answer rate across submissions" />
              <div className="p-4 sm:p-5">
                <ul className="space-y-2">
                  {stats.weakQuestions.map(question => (
                    <li key={question.id} className="flex items-start justify-between gap-3 rounded-lg border border-ink/10 p-2.5">
                      <p className="line-clamp-2 text-sm">{question.prompt}</p>
                      <Badge tone="warn">{question.wrong}/{question.total} wrong</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === 'participants' && (
        <div className="space-y-4">
          {canManage && (
            <Card>
              <CardHead title="Invite a student"
                subtitle={data.studentCapacity
                  ? data.studentCapacity.used + ' of ' + data.studentCapacity.limit + ' student seats used'
                    + (data.studentCapacity.pending ? ' · ' + data.studentCapacity.pending + ' pending' : '')
                    + ' · invitations expire after 7 days'
                  : 'Invitations expire after 7 days and only work for the invited email'} />
              {data.studentCapacity && data.studentCapacity.remaining <= 0 && (
                <p className="mx-4 mt-3 rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent sm:mx-5">
                  All student seats are in use. Remove a student or ask the platform administrator to raise your limit.
                </p>
              )}
              <div className="grid gap-3 p-4 sm:grid-cols-[1fr_180px_auto] sm:p-5">
                <Field label="Student email" htmlFor="invite-email"><Input id="invite-email" type="email" value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} placeholder="student@school.edu" /></Field>
                <Field label="Room (optional)" htmlFor="invite-room">
                  <Select id="invite-room" value={inviteRoom} onChange={event => setInviteRoom(event.target.value)}>
                    <option value="">No room</option>
                    {data.rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
                  </Select>
                </Field>
                <div className="flex items-end"><Button variant="primary" loading={busy} disabled={!inviteEmail.trim() || (data.studentCapacity?.remaining ?? 1) <= 0} onClick={invite}><UserPlus className="h-4 w-4" aria-hidden /> Create invite</Button></div>
              </div>
              {inviteLink && (
                <div className="mx-4 mb-4 rounded-lg border border-good/25 bg-good-soft px-3 py-2 text-sm text-good sm:mx-5">
                  <p className="font-semibold">Invitation link ready</p>
                  <div className="mt-1 flex items-center gap-2">
                    <code className="block flex-1 break-all text-xs">{inviteLink}</code>
                    <Button size="sm" variant="ghost" onClick={() => { void navigator.clipboard?.writeText(inviteLink); notify('Link copied.', 'success'); }}><Copy className="h-3.5 w-3.5" aria-hidden /> Copy</Button>
                  </div>
                </div>
              )}
            </Card>
          )}

          <Card>
            <CardHead title="Participants" subtitle={canManage ? 'Assign rooms and remove access when needed' : 'People in this classroom'} />
            <TableScrollHint />
            <div className="overflow-x-auto">
              <table className="table-base min-w-[560px]">
                <thead><tr><th>Name</th><th>Role</th><th>Room</th><th>Joined</th>{canManage && <th className="text-right">Actions</th>}</tr></thead>
                <tbody>
                  {data.members.map(member => (
                    <tr key={member.id}>
                      <td><p className="font-medium">{member.name}</p><p className="text-xs text-ink-400">{member.email}</p></td>
                      <td><Badge tone={member.role === 'teacher' ? 'brand' : 'neutral'}>{member.role}</Badge></td>
                      <td>
                        {canManage && member.user_id !== data.classroom.owner_id ? (
                          <Select aria-label={'Room for ' + member.name} value={member.room_id ?? ''} className="min-w-[140px] py-1 text-xs"
                            onChange={event => void run(() => api.patch('/api/classrooms/' + id + '/members/' + member.user_id, { roomId: event.target.value || null }), 'Room updated.')}>
                            <option value="">No room</option>
                            {data.rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}
                          </Select>
                        ) : <span className="text-sm text-ink-500">{member.room ?? '—'}</span>}
                      </td>
                      <td className="text-xs text-ink-400">{formatDate(member.joined_at, false)}</td>
                      {canManage && (
                        <td className="text-right">
                          {member.user_id !== data.classroom.owner_id && (
                            <Button size="sm" variant="danger" onClick={() => {
                              if (!window.confirm('Remove ' + member.name + ' from this classroom? Their submitted attempts for this classroom will also be removed.')) return;
                              void run(() => api.delete('/api/classrooms/' + id + '/members/' + member.user_id), 'Participant removed.');
                            }}>Remove</Button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {canManage && data.invitations.length > 0 && (
            <Card>
              <CardHead title="Invitations" subtitle="Pending and accepted invitation links" />
              <TableScrollHint />
              <div className="overflow-x-auto">
                <table className="table-base min-w-[520px]">
                  <thead><tr><th>Email</th><th>Status</th><th>Expires</th><th className="text-right">Actions</th></tr></thead>
                  <tbody>
                    {data.invitations.map(invite => (
                      <tr key={invite.id}>
                        <td className="text-sm">{invite.email}</td>
                        <td><Badge tone={invite.status === 'accepted' ? 'good' : invite.status === 'pending' ? 'warn' : 'neutral'}>{invite.status}</Badge></td>
                        <td className="text-xs text-ink-400">{formatDate(invite.expires_at)}</td>
                        <td className="text-right">
                          {invite.status === 'pending' && (
                            <div className="flex justify-end gap-1">
                              <Button size="sm" onClick={() => { void navigator.clipboard?.writeText(window.location.origin + '/invite/' + invite.token); notify('Invite link copied.', 'success'); }}>Copy link</Button>
                              <Button size="sm" variant="danger" onClick={() => void run(() => api.delete('/api/invitations/' + invite.id), 'Invitation revoked.')}>Revoke</Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === 'materials' && (
        <Card>
          <CardHead title="Shared with this classroom" subtitle="Only these selected materials are visible to students"
            action={canManage ? <Button size="sm" onClick={() => navigate('/materials')}>Manage library</Button> : undefined} />
          <div className="p-4 sm:p-5">
            {data.materials.length === 0 ? (
              <Empty icon={<BookOpen className="h-7 w-7" />} title="No material shared yet" hint="Open your personal library, select a file and share it with this classroom." />
            ) : (
              <ul className="space-y-2">
                {data.materials.map(material => (
                  <li key={material.share_id} className="flex flex-wrap items-center gap-3 rounded-lg border border-ink/10 p-3">
                    <FileText className="h-4 w-4 shrink-0 text-ink-400" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{material.title}</p>
                      <p className="text-xs text-ink-400">{material.file_name} · {formatBytes(material.size)} · shared {formatDate(material.shared_at, false)}</p>
                    </div>
                    <a className="link text-sm" href={'/api/materials/' + material.id + '/download?inline=1'} target="_blank" rel="noreferrer">Open</a>
                    {canManage && (
                      <Button size="sm" variant="danger" onClick={() => void run(() => api.delete('/api/shares/' + material.share_id), 'Share revoked. The original file is untouched.')}>Revoke</Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      )}

      {tab === 'assessments' && (
        <Card>
          <CardHead title="Assessments" subtitle="Mode, schedule and answer release are enforced by the server"
            action={canManage ? <Button size="sm" variant="primary" onClick={() => setCreatingTest(true)}><Plus className="h-3.5 w-3.5" aria-hidden /> New assessment</Button> : undefined} />
          <div className="p-4 sm:p-5">
            {data.tests.length === 0 ? (
              <Empty icon={<ClipboardList className="h-7 w-7" />} title="No assessments yet"
                hint={canManage ? 'Create a draft, add approved questions and publish it with a schedule.' : 'Your teacher has not published an assessment for this classroom.'} />
            ) : (
              <div className="space-y-2">
                {data.tests.map(test => <TestRow key={test.id} test={test} canManage={canManage} onOpen={() => navigate('/tests/' + test.id)} />)}
              </div>
            )}
          </div>
        </Card>
      )}

      <Modal open={editing} onClose={() => setEditing(false)} title="Edit classroom"
        footer={<><Button onClick={() => setEditing(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={saveClassroom}>Save changes</Button></>}>
        <div className="space-y-3">
          <Field label="Classroom name" htmlFor="edit-name"><Input id="edit-name" value={name} onChange={event => setName(event.target.value)} /></Field>
          <Field label="Description" htmlFor="edit-desc"><Textarea id="edit-desc" value={description} onChange={event => setDescription(event.target.value)} /></Field>
        </div>
      </Modal>

      <Modal open={creatingTest} onClose={() => setCreatingTest(false)} title="Create an assessment"
        footer={<><Button onClick={() => setCreatingTest(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={createTest} disabled={testTitle.trim().length < 2}>Create draft</Button></>}>
        <div className="space-y-3">
          <Field label="Assessment title" htmlFor="test-title"><Input id="test-title" value={testTitle} onChange={event => setTestTitle(event.target.value)} placeholder="Algebra Unit Test 1" /></Field>
          <Field label="Assessment mode" htmlFor="test-mode" hint="Learning mode gives instant feedback; Demo/Test mode never reveals answers during the attempt.">
            <Select id="test-mode" value={testMode} onChange={event => setTestMode(event.target.value as 'test' | 'learning')}>
              <option value="test">Demo/Test mode</option>
              <option value="learning">Learning mode</option>
            </Select>
          </Field>
        </div>
      </Modal>
    </div>
  );
}

function RoomRow({ room, canManage, onChanged }: { room: Room; canManage: boolean; onChanged: () => void }) {
  const { notify } = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(room.name);
  async function save() {
    try {
      await api.patch('/api/rooms/' + room.id, { name });
      setEditing(false);
      notify('Room renamed.', 'success');
      onChanged();
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  }
  if (editing) {
    return (
      <li className="flex gap-2">
        <Input value={name} onChange={event => setName(event.target.value)} aria-label="Room name" />
        <Button size="sm" variant="primary" onClick={save}>Save</Button>
        <Button size="sm" onClick={() => setEditing(false)}>Cancel</Button>
      </li>
    );
  }
  return (
    <li className="flex items-center justify-between gap-2 rounded-lg border border-ink/10 p-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <DoorOpen className="h-4 w-4 shrink-0 text-ink-400" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{room.name}</p>
          <p className="text-[11px] text-ink-400">{room.members} students</p>
        </div>
      </div>
      {canManage && (
        <div className="flex gap-1">
          <Button size="sm" onClick={() => { setName(room.name); setEditing(true); }}>Rename</Button>
          <Button size="sm" variant="danger" onClick={async () => {
            if (!window.confirm('Delete room “' + room.name + '”? Students stay in the classroom without a room.')) return;
            try {
              await api.delete('/api/rooms/' + room.id);
              notify('Room deleted.', 'success');
              onChanged();
            } catch (err) { notify(errorMessage(err), 'error'); }
          }}><X className="h-3.5 w-3.5" aria-hidden /></Button>
        </div>
      )}
    </li>
  );
}

function TestRow({ test, canManage, onOpen }: { test: ClassroomTest; canManage: boolean; onOpen: () => void }) {
  const phase = test.closed_at ? 'closed' : !test.published_at ? 'draft' : test.start_at && Date.now() < Date.parse(test.start_at) ? 'scheduled' : test.end_at && Date.now() > Date.parse(test.end_at) ? 'closed' : 'live';
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-ink/10 p-3">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-paper text-ink-500"><ClipboardList className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-semibold">{test.title}</p>
          <Badge tone={phaseTone(phase)}>{phase}</Badge>
          <Badge tone={test.mode === 'learning' ? 'brand' : 'warn'}>{test.mode === 'learning' ? 'Learning' : 'Test'}</Badge>
        </div>
        <p className="mt-0.5 text-xs text-ink-400">{test.questions} questions · {test.submissions} submissions · {test.duration_minutes} min · {test.attempt_limit} attempt{test.attempt_limit > 1 ? 's' : ''}</p>
        {test.start_at && <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-400"><Clock3 className="h-3 w-3" aria-hidden /> {formatDate(test.start_at)} → {formatDate(test.end_at)}</p>}
      </div>
      {canManage && <Button size="sm" onClick={onOpen}>Manage</Button>}
    </div>
  );
}
