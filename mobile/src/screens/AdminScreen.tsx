import { useCallback, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { api } from '../api';
import { countLabel } from '../format';
import type { AdminOverview, AdminUser } from '../types';
import { Avatar, Badge, Button, Card, Empty, Header, Loader, Notice, Row, Screen, SearchField, SectionTitle, Stat, T } from '../ui';

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default function AdminScreen() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (search = '') => {
    setLoading(true);
    try {
      const [people, summary] = await Promise.all([
        api.get<{ users: AdminUser[] }>('/api/admin/users' + (search ? '?q=' + encodeURIComponent(search) : '')),
        api.get<AdminOverview>('/api/admin/overview'),
      ]);
      setUsers(people.users);
      setOverview(summary);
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
      <Header eyebrow="Platform administration" title="Accounts" subtitle="Role changes take effect on the server immediately. Suspending an account revokes its sessions." right={<Badge tone="warn">Admin</Badge>} />
      {error ? <Notice>{error}</Notice> : null}

      {overview ? (
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
          <Stat label="Accounts" value={overview.users.total} note={overview.users.suspended + ' suspended'} icon="people-outline" />
          <Stat label="Classrooms" value={overview.classrooms} note={overview.tests + ' assessments'} icon="school-outline" />
        </View>
      ) : null}

      <SearchField value={query} onChangeText={setQuery} placeholder="Search by name or email" />
      <Row style={{ marginBottom: 4, gap: 8 }}>
        <Button title="Search" variant="soft" onPress={() => void load(query)} style={{ flex: 1 }} />
        <Button title="Clear" variant="ghost" onPress={() => { setQuery(''); void load(''); }} style={{ flex: 1 }} />
      </Row>

      <SectionTitle title="People" subtitle={users.length + (users.length === 1 ? ' account' : ' accounts')} />
      {loading && users.length === 0 ? <Loader /> : users.length === 0 ? <Empty title="No accounts match" hint="Try a different name or email." /> : users.map(user => (
        <Card key={user.id}>
          <Row style={{ alignItems: 'flex-start', gap: 12 }}>
            <Avatar name={user.name} size={40} tone={user.role === 'admin' ? 'warn' : user.role === 'teacher' ? 'brand' : 'neutral'} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T variant="h3" numberOfLines={1}>{user.name}</T>
              <T variant="small" numberOfLines={1}>{user.email}</T>
              <T variant="small" style={{ marginTop: 2, fontSize: 11 }}>{countLabel(user.classrooms, 'classroom')} · {countLabel(user.attempts, 'attempt')}</T>
              {user.role === 'teacher' ? (
                <T variant="small" style={{ marginTop: 2, fontSize: 11 }}>
                  Student seats: {user.student_limit === null ? 'Plan default' : user.student_limit}
                </T>
              ) : null}
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Badge tone={user.role === 'admin' ? 'warn' : user.role === 'teacher' ? 'brand' : 'neutral'}>{titleCase(user.role)}</Badge>
              <Badge tone={user.status === 'active' ? 'good' : 'bad'}>{titleCase(user.status)}</Badge>
            </View>
          </Row>
          <Row style={{ marginTop: 12, gap: 8 }}>
            <Button title="Change role" variant="soft" onPress={() => changeRole(user)} style={{ flex: 1 }} />
            <Button title={user.status === 'active' ? 'Suspend' : 'Reactivate'} variant={user.status === 'active' ? 'danger' : 'ghost'} onPress={() => toggleStatus(user)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
