import { useState } from 'react';
import { Search, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { Badge, Button, Card, CardHead, Empty, Input, Select, Spinner, Tabs, Stat, formatDate, relative, useToast } from '../ui';

type AdminUser = { id: string; email: string; name: string; role: string; status: string; created_at: string; classrooms: number; attempts: number };
type Overview = {
  users: { total: number; admins: number; teachers: number; students: number; suspended: number };
  classrooms: number; materials: { count: number; bytes: number }; tests: number; submissions: number; submissionsToday: number;
  recentAudit: Array<{ id: string; action: string; entity_type: string; entity_id: string; detail: string; created_at: string; actor: string | null }>;
  topClassrooms: Array<{ id: string; name: string; owner: string; students: number; attempts: number }>;
};

export default function AdminPage() {
  const { notify } = useToast();
  const [tab, setTab] = useState('users');
  const [query, setQuery] = useState('');
  const users = useAsync(() => api.get<{ users: AdminUser[] }>('/api/admin/users' + (query ? '?q=' + encodeURIComponent(query) : '')), [query]);
  const overview = useAsync(() => api.get<Overview>('/api/admin/overview'), []);
  const audit = useAsync(() => api.get<{ events: Array<{ id: string; action: string; entity_type: string; detail: string; created_at: string; actor: string | null }> }>('/api/admin/audit'), []);
  const [busyId, setBusyId] = useState('');

  async function update(user: AdminUser, patch: Record<string, unknown>) {
    setBusyId(user.id);
    try {
      await api.patch('/api/admin/users/' + user.id, patch);
      notify('Account updated.', 'success');
      await users.reload();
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
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-400">Platform administration</p>
        <h1 className="mt-1 text-3xl">Users & operations</h1>
        <p className="mt-1 text-sm text-ink-500">Role changes take effect on the server immediately. Suspending an account revokes its sessions.</p>
      </header>

      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Total accounts" value={data.users.total} note={data.users.suspended + ' suspended'} icon={<Users className="h-4 w-4" />} />
          <Stat label="Teachers" value={data.users.teachers} note={data.users.admins + ' platform admins'} icon={<ShieldCheck className="h-4 w-4" />} />
          <Stat label="Students" value={data.users.students} note={data.classrooms + ' classrooms'} icon={<Users className="h-4 w-4" />} />
          <Stat label="Submissions" value={data.submissions} note={data.submissionsToday + ' in 24 h'} icon={<ShieldCheck className="h-4 w-4" />} />
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'users', label: 'Accounts' }, { id: 'audit', label: 'Audit log' }]} />

      {tab === 'users' && (
        <Card>
          <CardHead title="Accounts" subtitle="Search by name or email"
            action={<div className="flex gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-400" aria-hidden />
                <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search users" aria-label="Search users" className="h-9 w-44 pl-8" />
              </div>
            </div>} />
          <div className="overflow-x-auto">
            <table className="table-base min-w-[720px]">
              <thead><tr><th>Account</th><th>Role</th><th>Status</th><th>Activity</th><th>Joined</th><th className="text-right">Actions</th></tr></thead>
              <tbody>
                {users.loading && !users.data ? <tr><td colSpan={6}><Spinner /></td></tr> : (users.data?.users ?? []).map(user => (
                  <tr key={user.id}>
                    <td><p className="font-medium">{user.name}</p><p className="text-xs text-ink-400">{user.email}</p></td>
                    <td>
                      <Select aria-label={'Role for ' + user.name} value={user.role} className="min-w-[120px] py-1 text-xs" disabled={busyId === user.id}
                        onChange={event => void update(user, { role: event.target.value })}>
                        <option value="student">Student</option>
                        <option value="teacher">Teacher</option>
                        <option value="admin">Platform admin</option>
                      </Select>
                    </td>
                    <td><Badge tone={user.status === 'active' ? 'good' : 'bad'}>{user.status}</Badge></td>
                    <td className="text-xs text-ink-500">{user.classrooms} classrooms · {user.attempts} submissions</td>
                    <td className="text-xs text-ink-400">{formatDate(user.created_at, false)}</td>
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
        </Card>
      )}
    </div>
  );
}
