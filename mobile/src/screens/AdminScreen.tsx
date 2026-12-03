import { useCallback, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { api } from '../api';
import { colors } from '../theme';
import type { AdminOverview, AdminUser } from '../types';

type Limits = { defaultStudentLimit: number };
import { Badge, Button, Card, Field, Header, Loader, Notice, Row, Screen, Stat, T } from '../ui';

export default function AdminScreen() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (search = '') => {
    setLoading(true);
    try {
      const [people, summary, platformLimits] = await Promise.all([
        api.get<{ users: AdminUser[] }>('/api/admin/users' + (search ? '?q=' + encodeURIComponent(search) : '')),
        api.get<AdminOverview>('/api/admin/overview'),
        api.get<Limits>('/api/limits').catch(() => null),
      ]);
      setUsers(people.users);
      setOverview(summary);
      setLimits(platformLimits);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function patch(user: AdminUser, body: { role?: string; status?: string }) {
    try {
      await api.patch('/api/admin/users/' + user.id, body);
      await load(query);
    } catch (err) {
      Alert.alert('Change refused', err instanceof Error ? err.message : 'Please retry.');
    }
  }

  function changeRole(user: AdminUser) {
    Alert.alert('Change role for ' + user.name, 'Server rules keep at least one active administrator.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Student', onPress: () => void patch(user, { role: 'student' }) },
      { text: 'Teacher', onPress: () => void patch(user, { role: 'teacher' }) },
      { text: 'Admin', onPress: () => void patch(user, { role: 'admin' }) },
    ]);
  }

  function toggleStatus(user: AdminUser) {
    const suspend = user.status === 'active';
    Alert.alert(suspend ? 'Suspend ' + user.name + '?' : 'Reactivate ' + user.name + '?',
      suspend ? 'They will be signed out and cannot sign in until reactivated.' : 'They can sign in again immediately.', [
        { text: 'Cancel', style: 'cancel' },
        { text: suspend ? 'Suspend' : 'Reactivate', style: suspend ? 'destructive' : 'default', onPress: () => void patch(user, { status: suspend ? 'suspended' : 'active' }) },
      ]);
  }

  return (
    <Screen onRefresh={() => load(query)} refreshing={loading}>
      <Header title="Accounts" subtitle="Platform-wide user administration." right={<Badge tone="warn">Admin</Badge>} />
      {error ? <Notice>{error}</Notice> : null}
      {overview ? (
        <>
          <Row style={{ marginBottom: 12 }}>
            <Stat label="Accounts" value={overview.users.total} note={overview.users.suspended + ' suspended'} />
            <Stat label="Classrooms" value={overview.classrooms} note={overview.tests + ' assessments'} />
          </Row>
          {limits ? <T variant="small" style={{ marginBottom: 12, color: colors.inkFaint }}>Default student limit per teacher: {limits.defaultStudentLimit}</T> : null}
        </>
      ) : null}
      <Row style={{ marginBottom: 4 }}>
        <View style={{ flex: 1 }}>
          <Field label="Search accounts" value={query} onChangeText={setQuery} placeholder="name or email" autoCapitalize="none" onSubmitEditing={() => void load(query)} />
        </View>
      </Row>
      <Row style={{ marginBottom: 12 }}>
        <Button title="Search" variant="soft" onPress={() => void load(query)} style={{ flex: 1 }} />
        <Button title="Clear" variant="ghost" onPress={() => { setQuery(''); void load(''); }} style={{ flex: 1 }} />
      </Row>

      {loading && users.length === 0 ? <Loader /> : users.map(user => (
        <Card key={user.id}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T variant="h3">{user.name}</T>
              <T variant="small" style={{ marginTop: 2 }}>{user.email}</T>
              <T variant="small" style={{ marginTop: 2, color: colors.inkFaint }}>{user.classrooms} classrooms · {user.attempts} attempts</T>
              {user.role === 'teacher' ? (
                <T variant="small" style={{ marginTop: 2, color: colors.inkFaint }}>
                  Student seats: {user.student_limit ?? limits?.defaultStudentLimit ?? '—'}{user.student_limit === null ? ' (platform default)' : ' (override)'}
                </T>
              ) : null}
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Badge tone={user.role === 'admin' ? 'warn' : user.role === 'teacher' ? 'brand' : 'neutral'}>{user.role}</Badge>
              <Badge tone={user.status === 'active' ? 'good' : 'bad'}>{user.status}</Badge>
            </View>
          </Row>
          <Row style={{ marginTop: 10, gap: 8 }}>
            <Button title="Role" variant="soft" onPress={() => changeRole(user)} style={{ flex: 1 }} />
            <Button title={user.status === 'active' ? 'Suspend' : 'Reactivate'} variant={user.status === 'active' ? 'danger' : 'ghost'} onPress={() => toggleStatus(user)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
