import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { api, ApiError, clearSession, getBaseUrl } from '../api';
import { colors } from '../theme';
import type { User } from '../types';
import { Badge, Button, Card, Field, Header, Notice, Row, Screen, T } from '../ui';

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
      <Header title="Settings" subtitle="Your account, profile and connection." right={<Badge tone="brand">{user.role}</Badge>} />
      {error ? <Notice>{error}</Notice> : null}
      {saved ? <Notice tone="success">Profile saved.</Notice> : null}

      <Card>
        <T variant="tiny" style={{ color: colors.inkFaint }}>SIGNED IN AS</T>
        <T variant="h3" style={{ marginTop: 2 }}>{user.email}</T>
        <T variant="small">Server: {getBaseUrl()}</T>
      </Card>

      <Card>
        <T variant="tiny" style={{ color: colors.inkFaint, marginBottom: 8 }}>PROFILE</T>
        <Field label="Full name" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label="Grade / year" value={grade} onChangeText={setGrade} placeholder="Grade 10" />
        <Field label="Exam target" value={exam} onChangeText={setExam} placeholder="CBSE 2027" />
        <Field label="Subjects" value={subjects} onChangeText={setSubjects} placeholder="Mathematics, Physics" hint="Separate subjects with commas." />
        <Button title="Save profile" onPress={() => void save()} loading={saving} disabled={loading} />
      </Card>

      <Card>
        <T variant="tiny" style={{ color: colors.inkFaint }}>ABOUT</T>
        <T variant="small" style={{ marginTop: 4 }}>
          Learnova mobile · answers and grading are enforced by the server. Offline attempts are not supported; keep a connection while an assessment is open.
        </T>
        <View style={{ marginTop: 10 }}>
          <Button title="Sign out" variant="danger" onPress={signOut} />
        </View>
      </Card>
    </Screen>
  );
}
