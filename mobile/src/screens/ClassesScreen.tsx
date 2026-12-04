import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { api, ApiError, downloadMaterial } from '../api';
import { formatDate, size } from '../format';
import { colors, radius, space } from '../theme';
import type { ClassroomDetail, ClassroomSummary, TestResults, User } from '../types';
import { Badge, Button, Card, Empty, Field, Header, Loader, Notice, Row, Screen, T } from '../ui';

async function shareMaterial(materialId: string, fileName: string, mimeType: string) {
  try {
    const uri = await downloadMaterial(materialId, fileName, mimeType);
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType, dialogTitle: fileName });
    } else {
      Alert.alert('Downloaded', 'The file was saved at ' + uri);
    }
  } catch (err) {
    Alert.alert('Download failed', err instanceof Error ? err.message : 'Please retry.');
  }
}

export function ClassesScreen({ user, onOpenClass }: { user: User; onOpenClass: (id: string) => void }) {
  const [classrooms, setClassrooms] = useState<ClassroomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.get<{ classrooms: ClassroomSummary[] }>('/api/classrooms');
      setClassrooms(result.classrooms);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load classrooms.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function create() {
    if (name.trim().length < 2) { Alert.alert('Name required', 'Give the classroom a name.'); return; }
    setSaving(true);
    try {
      await api.post('/api/classrooms', { name: name.trim(), subject: subject.trim(), description: '' });
      setName(''); setSubject(''); setCreating(false);
      await load();
    } catch (err) {
      Alert.alert('Could not create classroom', err instanceof Error ? err.message : 'Please retry.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen onRefresh={load} refreshing={loading}>
      <Header title="Classrooms" subtitle="Students, shared materials and assessments." right={user.role !== 'student' ? <Badge tone="brand">{user.role}</Badge> : undefined} />
      {error ? <Notice>{error}</Notice> : null}

      {user.role !== 'student' ? (
        creating ? (
          <Card>
            <Field label="Classroom name" value={name} onChangeText={setName} placeholder="Grade 11 — Physics" />
            <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="Physics" />
            <Row style={{ gap: 10 }}>
              <Button title="Cancel" variant="ghost" onPress={() => setCreating(false)} style={{ flex: 1 }} />
              <Button title="Create" onPress={() => void create()} loading={saving} style={{ flex: 1 }} />
            </Row>
          </Card>
        ) : (
          <Button title="New classroom" variant="soft" onPress={() => setCreating(true)} style={{ marginBottom: space.md }} />
        )
      ) : null}

      {loading && classrooms.length === 0 ? <Loader /> : classrooms.length === 0 ? (
        <Empty title="No classrooms yet" hint={user.role === 'student' ? 'Your teacher’s invitations appear here once you accept them.' : 'Create a classroom to invite students.'} />
      ) : classrooms.map(room => (
        <Pressable key={room.id} onPress={() => onOpenClass(room.id)} accessibilityRole="button">
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="h3" style={{ flex: 1 }}>{room.name}</T>
              <Badge tone={room.archived ? 'neutral' : 'brand'}>{room.archived ? 'Archived' : room.subject || 'General'}</Badge>
            </Row>
            {room.description ? <T variant="small" style={{ marginTop: 3 }} numberOfLines={2}>{room.description}</T> : null}
            <T variant="small" style={{ marginTop: 4 }}>{room.students} students · {room.materials} materials · {room.tests} assessments</T>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

export function ClassDetailScreen({ id, user, onBack }: { id: string; user: User; onBack: () => void }) {
  const [detail, setDetail] = useState<ClassroomDetail | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [inviting, setInviting] = useState(false);
  const [tests, setTests] = useState<Array<{ id: string; title: string; phase?: string; submissions?: number }>>([]);
  const [resultsFor, setResultsFor] = useState<{ testId: string; title: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.get<ClassroomDetail>('/api/classrooms/' + id);
      setDetail(result);
      setError('');
      if (user.role !== 'student') {
        const all = await api.get<{ tests: Array<{ id: string; title: string; classroom_id: string; phase?: string; submissions?: number }> }>('/api/tests');
        setTests(all.tests.filter(test => test.classroom_id === id));
      }
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load this classroom.');
    } finally {
      setLoading(false);
    }
  }, [id, user.role]);

  useEffect(() => { void load(); }, [load]);

  async function invite() {
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const result = await api.post<{ path: string; invitation?: { token: string } }>('/api/classrooms/' + id + '/invitations', { email: inviteEmail.trim(), roomId: null });
      const link = result.path ?? ('/invite/' + result.invitation?.token);
      setInviteLink(link);
      setInviteEmail('');
      await load();
    } catch (err) {
      Alert.alert('Invitation failed', err instanceof Error ? err.message : 'Please retry.');
    } finally {
      setInviting(false);
    }
  }

  if (resultsFor) {
    return <TestResultsScreen testId={resultsFor.testId} title={resultsFor.title} onBack={() => setResultsFor(null)} />;
  }

  return (
    <Screen onRefresh={load} refreshing={loading}>
      <Header title={detail?.classroom.name ?? 'Classroom'} subtitle={detail?.classroom.subject || undefined} onBack={onBack} />
      {error ? <Notice>{error}</Notice> : null}
      {!detail && loading ? <Loader /> : null}

      {detail ? (
        <>
          <T variant="tiny" style={styles.section}>Participants · {detail.members.length}</T>
          <Card>
            {detail.members.length === 0 ? <T variant="small">No members yet.</T> : detail.members.map(member => (
              <Row key={member.id} style={{ justifyContent: 'space-between', paddingVertical: 5 }}>
                <View style={{ flex: 1 }}>
                  <T variant="small" style={{ color: colors.ink, fontWeight: '600' }}>{member.name}</T>
                  <T variant="small" style={{ fontSize: 11 }}>{member.email}{member.room ? ' · ' + member.room : ''}</T>
                </View>
                <Badge tone={member.role === 'teacher' ? 'brand' : 'neutral'}>{member.role}</Badge>
              </Row>
            ))}
          </Card>

          {detail.classroom.canManage ? (
            <>
              <T variant="tiny" style={styles.section}>Invite a student</T>
              <Card>
                <Field label="Email" value={inviteEmail} onChangeText={setInviteEmail} autoCapitalize="none" keyboardType="email-address" placeholder="student@school.edu" />
                <Button title="Create invitation link" onPress={() => void invite()} loading={inviting} />
                {inviteLink ? (
                  <>
                    <T variant="small" style={{ marginTop: 10 }}>Share this link with the invited address:</T>
                    <T variant="small" style={{ color: colors.brand, fontWeight: '600' }}>{inviteLink}</T>
                    <Button title="Share link" variant="soft" onPress={() => void Share.share({ message: 'Join ' + detail.classroom.name + ' on Learnova: ' + inviteLink })} style={{ marginTop: 8 }} />
                  </>
                ) : null}
                {detail.invitations.length > 0 ? (
                  <T variant="small" style={{ marginTop: 10, color: colors.inkFaint }}>
                    {detail.invitations.filter(item => item.status === 'pending').length} pending · {detail.invitations.length} total invitations
                  </T>
                ) : null}
              </Card>
            </>
          ) : null}

          <T variant="tiny" style={styles.section}>Shared materials · {detail.materials.length}</T>
          {detail.materials.length === 0 ? <Empty title="No shared materials" hint="Teachers share files from the Materials library." /> : detail.materials.map(material => (
            <Card key={material.share_id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <T variant="h3" numberOfLines={2}>{material.title}</T>
                  <T variant="small" style={{ marginTop: 2 }}>{material.file_name} · {size(material.size)}</T>
                </View>
              </Row>
              <Button title="Open / share file" variant="soft" onPress={() => void shareMaterial(material.id, material.file_name, material.mime_type)} style={{ marginTop: 10 }} />
            </Card>
          ))}

          <T variant="tiny" style={styles.section}>Assessments</T>
          {(() => {
            const rows = user.role === 'student'
              ? detail.tests.map(test => ({ id: test.id, title: test.title, phase: test.published_at ? (test.closed_at ? 'closed' : 'live') : 'draft', submissions: test.submissions }))
              : tests.map(test => ({ id: test.id, title: test.title, phase: test.phase, submissions: test.submissions }));
            if (rows.length === 0) return <Empty title="No assessments yet" hint="Publish one from the web workspace." />;
            return rows.map(test => (
              <Card key={test.id}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T variant="h3" style={{ flex: 1 }}>{test.title}</T>
                  <Badge tone={test.phase === 'live' ? 'good' : test.phase === 'scheduled' ? 'brand' : 'neutral'}>{test.phase ?? 'draft'}</Badge>
                </Row>
                {user.role !== 'student' ? (
                  <Button title="View results" variant="soft" onPress={() => setResultsFor({ testId: test.id, title: test.title })} style={{ marginTop: 10 }} />
                ) : null}
              </Card>
            ));
          })()}
        </>
      ) : null}
    </Screen>
  );
}

export function TestResultsScreen({ testId, title, onBack }: { testId: string; title: string; onBack: () => void }) {
  const [data, setData] = useState<TestResults | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get<TestResults>('/api/tests/' + testId + '/results').then(setData).catch(err => setError(err instanceof Error ? err.message : 'Could not load results.'));
  }, [testId]);

  return (
    <Screen>
      <Header title={title} subtitle="Server-graded results" onBack={onBack} />
      {error ? <Notice>{error}</Notice> : null}
      {!data && !error ? <Loader /> : null}
      {data ? (
        <>
          <T variant="tiny" style={styles.section}>Submitted · {data.attempts.length}</T>
          {data.attempts.length === 0 ? <Empty title="No submissions yet" /> : data.attempts.map(attempt => (
            <Card key={attempt.id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <T variant="h3">{attempt.name}</T>
                  <T variant="small" style={{ marginTop: 2 }}>{attempt.status} · {formatDate(attempt.submitted_at)}</T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T variant="h3">{attempt.score}/{attempt.max_score}</T>
                  <T variant="small">{attempt.accuracy}%</T>
                </View>
              </Row>
            </Card>
          ))}
          {data.notAttempted.length > 0 ? (
            <>
              <T variant="tiny" style={styles.section}>Not attempted · {data.notAttempted.length}</T>
              <Card>
                {data.notAttempted.map(student => (
                  <Row key={student.id} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                    <T variant="small" style={{ color: colors.ink }}>{student.name}</T>
                    <T variant="small" style={{ fontSize: 11 }}>{student.email}</T>
                  </Row>
                ))}
              </Card>
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space.lg, marginBottom: space.sm, color: colors.inkFaint },
  option: { borderRadius: radius.md },
});
