import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { api, ApiError, clearSession, getBaseUrl } from '../api';
import { colors, radius } from '../theme';
import type { User } from '../types';
import { Avatar, Badge, Button, Card, CardHead, Field, Header, Notice, Row, Screen, T } from '../ui';

type Profile = { grade: string; exam: string; language: string; subjects: string[] };

export default function SettingsScreen({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [name, setName] = useState(user.name);
  const [grade, setGrade] = useState('');
  const [exam, setExam] = useState('');
  const [subjects, setSubjects] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get<{ profile: Profile | null }>('/api/bootstrap')
      .then(result => {
        if (result.profile) {
          setGrade(result.profile.grade ?? '');
          setExam(result.profile.exam ?? '');
          setSubjects((result.profile.subjects ?? []).join(', '));
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  async function save() {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      await api.put('/api/profile', {
        name: name.trim(),
        grade: grade.trim(),
        exam: exam.trim(),
        language: 'English',
        subjects: subjects.split(',').map(value => value.trim()).filter(Boolean),
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }

  function signOut() {
    Alert.alert('Sign out?', 'You will need your password to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => { void clearSession().then(onSignOut); } },
    ]);
  }

  return (
    <Screen>
      <Header eyebrow="Account" title="Settings" subtitle="Your account, profile and connection." right={<Badge tone="brand">{user.role.charAt(0).toUpperCase() + user.role.slice(1)}</Badge>} />
      {error ? <Notice>{error}</Notice> : null}
      {saved ? <Notice tone="success">Profile saved.</Notice> : null}

      <Card>
        <Row style={{ gap: 12 }}>
          <Avatar name={user.name} size={48} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T variant="h3" numberOfLines={1}>{user.name}</T>
            <T variant="small" numberOfLines={1}>{user.email}</T>
            <Row style={{ marginTop: 4, gap: 4 }}>
              <Ionicons name="server-outline" size={12} color={colors.inkSoft} />
              <T variant="small" style={{ fontSize: 11, flex: 1 }} numberOfLines={1}>{getBaseUrl()}</T>
            </Row>
          </View>
        </Row>
      </Card>

      <Card>
        <CardHead title="Profile" subtitle="Used for greetings, recommendations and result sheets." />
        <Field label="Full name" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label="Grade / year" value={grade} onChangeText={setGrade} placeholder="Grade 10" />
        <Field label="Exam target" value={exam} onChangeText={setExam} placeholder="CBSE 2027" />
        <Field label="Subjects" value={subjects} onChangeText={setSubjects} placeholder="Mathematics, Physics" hint="Separate subjects with commas." />
        <Button title="Save profile" onPress={() => void save()} loading={saving} disabled={loading} />
      </Card>

      <Card>
        <CardHead title="About" subtitle="Learnova mobile · version 2.0.0" />
        <Row style={{ alignItems: 'flex-start', gap: 8, backgroundColor: colors.paper, borderRadius: radius.sm, padding: 10 }}>
          <Ionicons name="shield-checkmark-outline" size={16} color={colors.inkSoft} />
          <T variant="small" style={{ flex: 1, fontSize: 12 }}>
            Answers and grading are enforced by the server. Offline attempts are not supported; keep a connection while an assessment is open.
          </T>
        </Row>
        <View style={{ marginTop: 12 }}>
          <Button title="Sign out" variant="danger" onPress={signOut} />
        </View>
      </Card>
    </Screen>
  );
}
