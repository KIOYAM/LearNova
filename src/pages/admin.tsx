import { useEffect, useState } from 'react';
import {
  Activity, BookOpen, Library, Search, Settings as SettingsIcon, ShieldAlert, ShieldCheck, Users,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import type { AdminBook, AdminSetting } from '../lib/types';
import { Badge, Button, Card, CardHead, Empty, Input, Modal, Pager, Select, Spinner, Tabs, Stat, TableScrollHint, formatDate, plural, relative, useToast } from '../ui';

type AdminUser = {
  id: string; email: string; name: string; role: string; status: string; created_at: string;
  profession: string; organization: string; last_login_at: string | null; student_limit: number | null;
  classrooms: number; attempts: number; active_sessions: number;
};

type Overview = {
  users: { total: number; admins: number; teachers: number; students: number; suspended: number };
  classrooms: number; materials: { count: number; bytes: number }; tests: number; submissions: number; submissionsToday: number;
  books: { total: number; published: number };
  activeSessions: number;
  recentAudit: Array<{ id: string; action: string; entity_type: string; entity_id: string; detail: string; created_at: string; actor: string | null }>;
  topClassrooms: Array<{ id: string; name: string; owner: string; students: number; attempts: number }>;
};

type AccountPage = { users: AdminUser[]; page: number; pages: number; total: number; pageSize: number };
type AuditPage = { events: Array<{ id: string; action: string; entity_type: string; entity_id: string; detail: string; created_at: string; actor: string | null }>; page: number; pages: number; total: number };
/** One page of a single account's audit events (the drill-down modal's activity list). */
type UserEvents = { events: Array<{ id: string; action: string; entity_type: string; entity_id: string; detail: string; created_at: string }>; page: number; pages: number; total: number };
type BookPage = { books: AdminBook[]; page: number; pages: number; total: number };
type UserDetail = {
  user: AdminUser;
  capacity: { limit: number; override: number | null; used: number; pending: number; remaining: number; source: string } | null;
  sessions: Array<{ id: string; created_at: string; expires_at: string; active: boolean }>;
  classrooms: Array<{ id: string; name: string; students: number; created_at: string }>;
};

type UserEventsPage = UserEvents | null;

/** JSON settings (profession categories) are edited as a comma-separated list. */
function displayValue(setting: AdminSetting): string {
  if (setting.kind !== 'json') return setting.value;
  try {
    const parsed = JSON.parse(setting.value);
    return Array.isArray(parsed) ? parsed.join(', ') : setting.value;
  } catch {
    return setting.value;
  }
}

/**
 * Per-teacher seat editor. Empty means "inherit the platform default", which is why the
 * value is sent as null rather than 0.
 */
function LimitEditor({ user, busy, onSave }: { user: AdminUser; busy: boolean; onSave: (value: number | null) => void }) {
  const [value, setValue] = useState(user.student_limit === null ? '' : String(user.student_limit));
  useEffect(() => {
    setValue(user.student_limit === null ? '' : String(user.student_limit));
  }, [user.student_limit]);
  return (
    <div className="flex items-center gap-1">
      <Input aria-label={'Student limit for ' + user.name} type="number" min={1} placeholder="Default" value={value}
        onChange={event => setValue(event.target.value)} className="h-8 w-20 py-1 text-xs" />
      <Button size="sm" loading={busy} onClick={() => onSave(value.trim() ? Number(value) : null)}>Save</Button>
    </div>
  );
}

type BillingPlan = {
  id: string; name: string; code: string; price: number; currency: string;
  billingPeriod: 'monthly' | 'quarterly' | 'yearly'; maxClassrooms: number; maxStudentsPerClassroom: number;
  tagline: string; active: boolean; highlight: boolean;
};
type BillingPayment = {
  id: string; user: string; email: string; kind: 'subscription' | 'book'; item: string | null;
  amount: number; currency: string; status: string; provider: string; created_at: string;
};
type BillingTeacher = {
  id: string; name: string; email: string; status: string | null; ends_at: string | null;
  plan: string | null; plan_id: string | null; subscription_id: string | null;
};

/**
 * Billing console: plans, teacher subscriptions and payment reconciliation.
 * Prices and caps are edited here and read from subscription_plans everywhere else.
 */
function BillingAdmin() {
  const { notify } = useToast();
  const plans = useAsync(() => api.get<{ plans: BillingPlan[] }>('/api/admin/plans'), []);
  const payments = useAsync(() => api.get<{ payments: BillingPayment[]; totals: { paid: number; pending: number } }>('/api/admin/payments'), []);
  const teachers = useAsync(() => api.get<{ teachers: BillingTeacher[] }>('/api/admin/subscriptions'), []);
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState<BillingPlan | null>(null);
  const [draft, setDraft] = useState({ price: '', maxClassrooms: '', maxStudentsPerClassroom: '', tagline: '' });
  const [assigning, setAssigning] = useState<BillingTeacher | null>(null);
  const [assignPlan, setAssignPlan] = useState('');
  const [months, setMonths] = useState(1);

  function openPlan(plan: BillingPlan) {
    setEditing(plan);
    setDraft({
      price: String(plan.price), maxClassrooms: String(plan.maxClassrooms),
      maxStudentsPerClassroom: String(plan.maxStudentsPerClassroom), tagline: plan.tagline,
    });
  }

  async function savePlan() {
    if (!editing) return;
    setBusy(editing.id);
    try {
      await api.patch('/api/admin/plans/' + editing.id, {
        price: Number(draft.price),
        maxClassrooms: Number(draft.maxClassrooms),
        maxStudentsPerClassroom: Number(draft.maxStudentsPerClassroom),
        tagline: draft.tagline,
      });
      notify('Plan updated.', 'success');
      setEditing(null);
      await plans.reload();
      await teachers.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  }

  async function confirmPayment(payment: BillingPayment) {
    setBusy(payment.id);
    try {
      await api.post('/api/admin/payments/' + payment.id + '/confirm');
      notify('Payment confirmed and applied.', 'success');
      await payments.reload();
      await teachers.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  }

  async function assignPlanToTeacher() {
    if (!assigning || !assignPlan) return;
    setBusy(assigning.id);
    try {
      await api.post('/api/admin/subscriptions', { userId: assigning.id, planId: assignPlan, months });
      notify('Plan activated for ' + assigning.name + '.', 'success');
      setAssigning(null);
      await teachers.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy('');
    }
  }

  const planList = plans.data?.plans ?? [];

  return (
    <div className="space-y-4">
      <Card>
        <CardHead title="Subscription plans" subtitle="Prices and limits shown on the pricing page are read from here" />
        {plans.loading && !plans.data ? <Spinner /> : (
          <div className="overflow-x-auto p-2 sm:p-3">
            <table className="table-base min-w-[720px]">
              <thead><tr><th>Plan</th><th>Price</th><th>Classrooms</th><th>Students / classroom</th><th>State</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {planList.map(plan => (
                  <tr key={plan.id}>
                    <td>
                      <p className="font-medium">{plan.name}</p>
                      <p className="text-[11px] text-ink-400">{plan.code} · {plan.tagline}</p>
                    </td>
                    <td className="text-xs">{plan.currency} {plan.price} <span className="text-ink-400">/ {plan.billingPeriod}</span></td>
                    <td className="text-xs">{plan.maxClassrooms || 'Unlimited'}</td>
                    <td className="text-xs">{plan.maxStudentsPerClassroom || 'Unlimited'}</td>
                    <td><Badge tone={plan.active ? 'good' : 'neutral'}>{plan.active ? 'active' : 'hidden'}</Badge></td>
                    <td className="text-right">
                      <Button size="sm" onClick={() => openPlan(plan)}>Edit</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHead title="Teacher subscriptions" subtitle="Assign or extend a plan after a bank/UPI transfer" />
        {teachers.loading && !teachers.data ? <Spinner /> : (
          <div className="overflow-x-auto p-2 sm:p-3">
            <table className="table-base min-w-[680px]">
              <thead><tr><th>Teacher</th><th>Plan</th><th>Status</th><th>Renews</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {(teachers.data?.teachers ?? []).map(teacher => (
                  <tr key={teacher.id}>
                    <td>
                      <p className="font-medium">{teacher.name}</p>
                      <p className="text-[11px] text-ink-400">{teacher.email}</p>
                    </td>
                    <td className="text-xs">{teacher.plan ?? 'Free allowance'}</td>
                    <td className="text-xs">{teacher.status ?? 'trial'}</td>
                    <td className="text-xs">{teacher.ends_at ? formatDate(teacher.ends_at, false) : '—'}</td>
                    <td className="text-right">
                      <Button size="sm" loading={busy === teacher.id} onClick={() => { setAssigning(teacher); setAssignPlan(teacher.plan_id ?? planList[0]?.id ?? ''); setMonths(1); }}>
                        Assign plan
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHead title="Payments" subtitle={payments.data ? payments.data.totals.paid + ' collected · ' + payments.data.totals.pending + ' pending confirmation' : 'Reconciliation'} />
        {payments.loading && !payments.data ? <Spinner /> : (payments.data?.payments.length ?? 0) === 0 ? (
          <div className="p-4"><Empty title="No payments yet" hint="Checkout attempts from the pricing page appear here." /></div>
        ) : (
          <div className="overflow-x-auto p-2 sm:p-3">
            <table className="table-base min-w-[720px]">
              <thead><tr><th>Reference</th><th>Account</th><th>Item</th><th>Amount</th><th>Status</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {(payments.data?.payments ?? []).map(payment => (
                  <tr key={payment.id}>
                    <td className="font-mono text-[11px]">{payment.id.slice(0, 14)}…</td>
                    <td className="text-xs">{payment.user}<span className="block text-[10px] text-ink-400">{payment.email}</span></td>
                    <td className="text-xs">{payment.item ?? payment.kind}</td>
                    <td className="text-xs">{payment.currency} {payment.amount}</td>
                    <td><Badge tone={payment.status === 'paid' ? 'good' : payment.status === 'pending' ? 'warn' : 'neutral'}>{payment.status}</Badge></td>
                    <td className="text-right">
                      {payment.status === 'pending' && (
                        <Button size="sm" variant="primary" loading={busy === payment.id} onClick={() => void confirmPayment(payment)}>Confirm</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={'Edit ' + (editing?.name ?? 'plan')}
        footer={<><Button onClick={() => setEditing(null)}>Cancel</Button><Button variant="primary" loading={busy === editing?.id} onClick={() => void savePlan()}>Save plan</Button></>}>
        {editing && (
          <div className="space-y-3">
            <label className="block text-[12px] font-bold text-ink-500">Tagline<Input value={draft.tagline} onChange={event => setDraft(old => ({ ...old, tagline: event.target.value }))} /></label>
            <label className="block text-[12px] font-bold text-ink-500">Price ({editing.currency})<Input type="number" min={0} value={draft.price} onChange={event => setDraft(old => ({ ...old, price: event.target.value }))} /></label>
            <label className="block text-[12px] font-bold text-ink-500">Classrooms (0 = unlimited)<Input type="number" min={0} value={draft.maxClassrooms} onChange={event => setDraft(old => ({ ...old, maxClassrooms: event.target.value }))} /></label>
            <label className="block text-[12px] font-bold text-ink-500">Students per classroom (0 = unlimited)<Input type="number" min={0} value={draft.maxStudentsPerClassroom} onChange={event => setDraft(old => ({ ...old, maxStudentsPerClassroom: event.target.value }))} /></label>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(assigning)} onClose={() => setAssigning(null)} title={'Assign a plan · ' + (assigning?.name ?? '')}
        footer={<><Button onClick={() => setAssigning(null)}>Cancel</Button><Button variant="primary" loading={busy === assigning?.id} onClick={() => void assignPlanToTeacher()}>Activate</Button></>}>
        <div className="space-y-3">
          <label className="block text-[12px] font-bold text-ink-500">Plan
            <Select value={assignPlan} onChange={event => setAssignPlan(event.target.value)}>
              {planList.map(plan => <option key={plan.id} value={plan.id}>{plan.name} · {plan.currency} {plan.price}</option>)}
            </Select>
          </label>
          <label className="block text-[12px] font-bold text-ink-500">Months
            <Input type="number" min={1} max={36} value={months} onChange={event => setMonths(Math.max(1, Number(event.target.value) || 1))} />
          </label>
        </div>
      </Modal>
    </div>
  );
}

export default function AdminPage() {
  const { notify } = useToast();
  const [tab, setTab] = useState('users');

  // Accounts: server-side filters and paging replace the old silent LIMIT 200.
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [accountPage, setAccountPage] = useState(1);
  const [busyId, setBusyId] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  // The modal's activity list is paged separately so older events stay reachable.
  const [eventPage, setEventPage] = useState(1);

  // Books queue and audit paging.
  const [bookStatus, setBookStatus] = useState('all');
  const [bookPage, setBookPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);

  const overview = useAsync(() => api.get<Overview>('/api/admin/overview'), []);
  const users = useAsync(() => {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (roleFilter) params.set('role', roleFilter);
    if (statusFilter) params.set('status', statusFilter);
    params.set('page', String(accountPage));
    return api.get<AccountPage>('/api/admin/users?' + params.toString());
  }, [query, roleFilter, statusFilter, accountPage]);
  const detail = useAsync(() => (detailId ? api.get<UserDetail>('/api/admin/users/' + detailId) : Promise.resolve(null)), [detailId]);
  const events = useAsync<UserEventsPage>(() => (detailId ? api.get<UserEvents>('/api/admin/users/' + detailId + '/events?page=' + eventPage) : Promise.resolve(null)), [detailId, eventPage]);
  const audit = useAsync(() => api.get<AuditPage>('/api/admin/audit?page=' + auditPage), [auditPage]);
  const settings = useAsync(() => api.get<{ settings: AdminSetting[] }>('/api/admin/settings'), []);
  const books = useAsync(() => api.get<BookPage>('/api/admin/books?status=' + bookStatus + '&page=' + bookPage), [bookStatus, bookPage]);

  const [draft, setDraft] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!settings.data) return;
    setDraft(Object.fromEntries(settings.data.settings.map(setting => [setting.key, displayValue(setting)])));
  }, [settings.data]);

  async function update(user: AdminUser, patch: Record<string, unknown>) {
    setBusyId(user.id);
    try {
      await api.patch('/api/admin/users/' + user.id, patch);
      notify('Account updated.', 'success');
      await users.reload();
      await overview.reload();
      if (detailId === user.id) await detail.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusyId('');
    }
  }

  async function saveSettings() {
    if (!settings.data) return;
    // Only changed values are sent so a stale form cannot overwrite another field.
    const values: Record<string, unknown> = {};
    for (const setting of settings.data.settings) {
      const next = draft[setting.key] ?? displayValue(setting);
      if (next === displayValue(setting)) continue;
      values[setting.key] = setting.kind === 'json'
        ? next.split(',').map(item => item.trim()).filter(Boolean)
        : next;
    }
    if (!Object.keys(values).length) {
      notify('No setting changes to save.', 'info');
      return;
    }
    try {
      await api.put('/api/admin/settings', { values });
      notify('Platform settings saved.', 'success');
      await settings.reload();
      await overview.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  }

  async function toggleBook(book: AdminBook, published: boolean, visibility?: string) {
    setBusyId(book.id);
    try {
      await api.post('/api/admin/books/' + book.id + '/publish', { published, visibility: visibility ?? book.visibility });
      notify(published ? 'Book published to ' + (visibility ?? book.visibility) + '.' : 'Book unpublished.', 'success');
      await books.reload();
      await overview.reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusyId('');
    }
  }

  const data = overview.data;

  return (
    <div className="space-y-5">
      <header>
        <p className="text-xs font-semibold text-ink-400">Platform administration</p>
        <h1 className="mt-1 text-3xl">Users &amp; operations</h1>
        <p className="mt-1 text-sm text-ink-500">Role changes take effect on the server immediately. Suspending an account revokes its sessions.</p>
      </header>

      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Total accounts" value={data.users.total} note={data.users.suspended + ' suspended'} icon={<Users className="h-4 w-4" />} />
          <Stat label="Teachers" value={data.users.teachers} note={plural(data.users.admins, 'platform admin')} icon={<ShieldCheck className="h-4 w-4" />} />
          <Stat label="Students" value={data.users.students} note={plural(data.classrooms, 'classroom')} icon={<Users className="h-4 w-4" />} />
          <Stat label="Live sessions" value={data.activeSessions} note={plural(data.submissions, 'submission')} icon={<Activity className="h-4 w-4" />} />
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[
        { id: 'users', label: 'Accounts' },
        { id: 'settings', label: 'Settings' },
        { id: 'books', label: 'Book queue' },
        { id: 'billing', label: 'Billing' },
        { id: 'audit', label: 'Audit log' },
      ]} />

      {tab === 'billing' && <BillingAdmin />}

      {tab === 'users' && (
        <Card>
          <CardHead title="Accounts" subtitle={(users.data?.total ?? 0) + ' matching accounts · every page is read from the database'}
            action={<div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-400" aria-hidden />
                <Input value={query} onChange={event => { setQuery(event.target.value); setAccountPage(1); }} placeholder="Search users" aria-label="Search users" className="h-9 w-44 pl-8" />
              </div>
              <Select aria-label="Filter by role" value={roleFilter} className="h-9 w-auto py-1 text-xs"
                onChange={event => { setRoleFilter(event.target.value); setAccountPage(1); }}>
                <option value="">All roles</option>
                <option value="student">Student</option>
                <option value="teacher">Teacher</option>
                <option value="admin">Platform admin</option>
              </Select>
              <Select aria-label="Filter by status" value={statusFilter} className="h-9 w-auto py-1 text-xs"
                onChange={event => { setStatusFilter(event.target.value); setAccountPage(1); }}>
                <option value="">Any status</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </Select>
            </div>} />
          <TableScrollHint />
          <div className="overflow-x-auto">
            <table className="table-base min-w-[860px]">
              <thead><tr><th>Account</th><th>Role</th><th>Status</th><th>Student seats</th><th>Last sign-in</th><th className="text-right">Actions</th></tr></thead>
              <tbody>
                {users.loading && !users.data ? <tr><td colSpan={6}><Spinner /></td></tr> : (users.data?.users ?? []).map(user => (
                  <tr key={user.id}>
                    <td>
                      <button onClick={() => { setDetailId(user.id); setEventPage(1); }} className="text-left font-medium text-ink hover:text-brand">{user.name}</button>
                      <p className="text-xs text-ink-400">{user.email}</p>
                      <p className="text-[11px] text-ink-400">
                        {user.profession ? user.profession + ' · ' : ''}{plural(user.classrooms, 'classroom')} · {plural(user.attempts, 'submission')}
                        {user.active_sessions > 0 ? ' · ' + user.active_sessions + ' live' : ''}
                      </p>
                    </td>
                    <td>
                      <Select aria-label={'Role for ' + user.name} value={user.role} className="min-w-[120px] py-1 text-xs" disabled={busyId === user.id}
                        onChange={event => void update(user, { role: event.target.value })}>
                        <option value="student">Student</option>
                        <option value="teacher">Teacher</option>
                        <option value="admin">Platform admin</option>
                      </Select>
                    </td>
                    <td><Badge tone={user.status === 'active' ? 'good' : 'bad'}>{user.status}</Badge></td>
                    <td>
                      {user.role === 'teacher'
                        ? <LimitEditor user={user} busy={busyId === user.id} onSave={value => void update(user, { studentLimit: value })} />
                        : <span className="text-xs text-ink-400">—</span>}
                    </td>
                    <td className="text-xs text-ink-500">{user.last_login_at ? relative(user.last_login_at) : 'Never'}</td>
                    <td className="text-right">
                      <Button size="sm" variant={user.status === 'active' ? 'danger' : 'ghost'} loading={busyId === user.id}
                        onClick={() => void update(user, { status: user.status === 'active' ? 'suspended' : 'active' })}>
                        {user.status === 'active' ? <><ShieldAlert className="h-3.5 w-3.5" aria-hidden /> Suspend</> : 'Reactivate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {users.data && <Pager page={users.data.page} pages={users.data.pages} onPage={setAccountPage} />}
        </Card>
      )}

      {tab === 'settings' && (
        <Card>
          <CardHead title="Platform settings" subtitle="Every limit used by the app; changes apply on the next request"
            action={<Button variant="primary" onClick={() => void saveSettings()} disabled={settings.loading}>Save changes</Button>} />
          <div className="space-y-3 p-4 sm:p-5">
            {settings.loading && !settings.data ? <Spinner /> : (
              (settings.data?.settings ?? []).map(setting => (
                <div key={setting.key} className="grid gap-1.5 rounded-xl border border-ink/[0.07] p-3 sm:grid-cols-[1fr_240px] sm:items-center sm:gap-4">
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold">{setting.label}</p>
                    <p className="text-[11px] leading-snug text-ink-400">{setting.description}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-ink-300">{setting.key}</p>
                  </div>
                  <div>
                    <Input aria-label={setting.label} type={setting.kind === 'number' ? 'number' : 'text'}
                      min={setting.min ?? undefined} max={setting.max ?? undefined}
                      value={draft[setting.key] ?? displayValue(setting)}
                      onChange={event => setDraft(old => ({ ...old, [setting.key]: event.target.value }))} />
                    {(setting.min !== null || setting.max !== null) && (
                      <p className="mt-1 text-[10px] text-ink-400">Allowed range: {setting.min ?? '—'} to {setting.max ?? '—'}</p>
                    )}
                    {setting.kind === 'json' && <p className="mt-1 text-[10px] text-ink-400">Comma-separated values.</p>}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      {tab === 'books' && (
        <Card>
          <CardHead title="Book catalogue" subtitle="Publish to teachers (platform catalog) or to the owner's students"
            action={<Select aria-label="Filter books" value={bookStatus} className="h-9 w-auto py-1 text-xs"
              onChange={event => { setBookStatus(event.target.value); setBookPage(1); }}>
              <option value="all">All books</option>
              <option value="published">Published</option>
              <option value="draft">Unpublished</option>
            </Select>} />
          {books.loading && !books.data ? <Spinner /> : (books.data?.books.length ?? 0) === 0 ? (
            <div className="p-4"><Empty icon={<Library className="h-7 w-7" />} title="No books here yet" hint="Books appear once an administrator or teacher imports one." /></div>
          ) : (
            <>
              <TableScrollHint />
              <div className="overflow-x-auto">
                <table className="table-base min-w-[820px]">
                <thead><tr><th>Book</th><th>Owner</th><th>Sections</th><th>Questions</th><th>Audience</th><th>State</th><th className="text-right">Actions</th></tr></thead>
                <tbody>
                  {books.data!.books.map(book => (
                    <tr key={book.id}>
                      <td>
                        <p className="font-medium">{book.title}</p>
                        <p className="text-[11px] text-ink-400">{book.subject || 'General'} · {book.grade || 'Any grade'} · added {formatDate(book.created_at, false)}</p>
                      </td>
                      <td className="text-xs text-ink-500">{book.owner}<span className="block text-[10px] text-ink-300">{book.owner_role}</span></td>
                      <td className="text-xs">{book.section_count}</td>
                      <td className="text-xs">{book.questions}</td>
                      <td>
                        <Select aria-label={'Audience for ' + book.title} value={book.visibility === 'private' ? 'teachers' : book.visibility}
                          className="min-w-[110px] py-1 text-xs" disabled={busyId === book.id}
                          onChange={event => void toggleBook(book, true, event.target.value)}>
                          <option value="teachers">Teachers</option>
                          <option value="students">Students</option>
                          <option value="all">All students</option>
                        </Select>
                      </td>
                      <td><Badge tone={book.publish_status === 'published' ? 'good' : 'neutral'}>{book.publish_status}</Badge></td>
                      <td className="text-right">
                        <Button size="sm" variant={book.publish_status === 'published' ? 'danger' : 'primary'} loading={busyId === book.id}
                          onClick={() => void toggleBook(book, book.publish_status !== 'published')}>
                          {book.publish_status === 'published' ? 'Unpublish' : <><BookOpen className="h-3.5 w-3.5" aria-hidden /> Publish</>}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                </table>
              </div>
            </>
          )}
          {books.data && <Pager page={books.data.page} pages={books.data.pages} onPage={setBookPage} />}
        </Card>
      )}

      {tab === 'audit' && (
        <Card>
          <CardHead title="Audit log" subtitle="Security-relevant actions; passwords and API keys are never recorded" />
          <div className="p-2 sm:p-3">
            {audit.loading && !audit.data ? <Spinner /> : (audit.data?.events.length ?? 0) === 0 ? (
              <Empty title="No audit events" hint="Account, classroom, material and assessment actions will appear here." />
            ) : (
              <ul className="divide-y divide-ink/5">
                {audit.data!.events.map(event => (
                  <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 px-2 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] text-brand">{event.action}</p>
                      <p className="truncate text-xs text-ink-500">{event.actor ?? 'system'} · {event.entity_type}{event.detail ? ' · ' + event.detail : ''}</p>
                    </div>
                    <span className="text-[11px] text-ink-400">{relative(event.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {audit.data && <Pager page={audit.data.page} pages={audit.data.pages} onPage={setAuditPage} />}
        </Card>
      )}

      <Modal open={Boolean(detailId)} onClose={() => setDetailId(null)} title="Account detail" wide>
        {detail.loading && !detail.data ? <Spinner /> : !detail.data ? (
          <p className="text-sm text-bad">{detail.error || 'Account could not be loaded.'}</p>
        ) : (
          <div className="space-y-4">
            <div>
              <p className="text-[16px] font-extrabold">{detail.data.user.name}</p>
              <p className="text-[13px] text-ink-500">{detail.data.user.email}</p>
              <p className="mt-1 text-[12px] text-ink-400">
                {detail.data.user.role} · joined {formatDate(detail.data.user.created_at, false)} · last sign-in {detail.data.user.last_login_at ? relative(detail.data.user.last_login_at) : 'never'}
              </p>
              {(detail.data.user.profession || detail.data.user.organization) && (
                <p className="mt-1 text-[12px] text-ink-400">{[detail.data.user.profession, detail.data.user.organization].filter(Boolean).join(' · ')}</p>
              )}
            </div>

            {detail.data.capacity && (
              <div className="rounded-xl border border-ink/[0.07] p-3">
                <p className="text-[12px] font-extrabold text-ink-400">Student licence</p>
                <p className="mt-1 text-sm">
                  <span className="font-bold">{detail.data.capacity.used}</span> of{' '}
                  <span className="font-bold">{detail.data.capacity.limit}</span> seats used
                  {detail.data.capacity.override !== null ? ' · individual override' : ' · platform default'}
                </p>
                <p className="text-[11px] text-ink-400">{detail.data.capacity.pending} pending invitation(s) · {detail.data.capacity.remaining} seat(s) free</p>
              </div>
            )}

            <div>
              <p className="mb-1.5 text-[12px] font-extrabold text-ink-400">Sessions</p>
              {detail.data.sessions.length === 0 ? <p className="text-sm text-ink-400">No sessions.</p> : (
                <ul className="space-y-1.5">
                  {detail.data.sessions.map(session => (
                    <li key={session.id} className="flex items-center justify-between rounded-lg border border-ink/10 px-3 py-2 text-xs">
                      <span>Started {relative(session.created_at)}</span>
                      <Badge tone={session.active ? 'good' : 'neutral'}>{session.active ? 'active' : 'expired'}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="mb-1.5 text-[12px] font-extrabold text-ink-400">Classrooms</p>
              {detail.data.classrooms.length === 0 ? <p className="text-sm text-ink-400">Not a classroom owner.</p> : (
                <ul className="space-y-1.5">
                  {detail.data.classrooms.map(classroom => (
                    <li key={classroom.id} className="flex items-center justify-between rounded-lg border border-ink/10 px-3 py-2 text-sm">
                      <span>{classroom.name}</span><span className="text-xs text-ink-400">{classroom.students} students</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-extrabold text-ink-400">
                <SettingsIcon className="h-3.5 w-3.5" aria-hidden /> Recent activity
              </p>
              {events.loading && !events.data ? <Spinner label="Loading activity…" /> : events.error ? (
                <p className="text-sm text-bad">{events.error}</p>
              ) : (events.data?.events.length ?? 0) === 0 ? (
                <p className="text-sm text-ink-400">No recorded actions.</p>
              ) : (
                <>
                  <ul className="divide-y divide-ink/5">
                    {events.data!.events.map(event => (
                      <li key={event.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                        <span className="font-mono text-[11px] text-brand">{event.action}</span>
                        <span className="text-ink-400">{relative(event.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                  <Pager page={events.data!.page} pages={events.data!.pages} onPage={setEventPage} />
                </>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
