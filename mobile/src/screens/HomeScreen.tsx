import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { api, ApiError } from '../api';
import { formatDate, relative } from '../format';
import { colors, radius, space } from '../theme';
import type { AdminOverview, Assessment, ClassroomSummary, ProgressResponse, TestRow, User } from '../types';
import { Badge, Button, Card, Empty, Header, Loader, Notice, Progress, Row, Screen, Stat, T } from '../ui';

type Props = { user: User; onOpenAssessment: (assessmentId: string) => void; onOpenClass: (id: string) => void; onOpenReview: () => void; onOpenAdmin: () => void };

export default function HomeScreen({ user, onOpenAssessment, onOpenClass, onOpenReview, onOpenAdmin }: Props) {
  if (user.role === 'student') return <StudentHome user={user} onOpenAssessment={onOpenAssessment} onOpenReview={onOpenReview} />;
  if (user.role === 'teacher') return <TeacherHome user={user} onOpenClass={onOpenClass} />;
  return <AdminHome onOpenAdmin={onOpenAdmin} />;
}

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.get<T>(path));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not load this screen.');
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, loading, reload: load };
}

function StudentHome({ user, onOpenAssessment, onOpenReview }: { user: User; onOpenAssessment: (assessmentId: string) => void; onOpenReview: () => void }) {
  const assessments = useLoad<{ assessments: Assessment[] }>('/api/student/assessments');
  const progress = useLoad<ProgressResponse>('/api/student/progress');
  const list = assessments.data?.assessments ?? [];
  const live = list.filter(item => item.phase === 'live');
  const upcoming = list.filter(item => item.phase === 'scheduled');
  const summary = progress.data?.summary;

  async function open(assessment: Assessment) {
    const canStart = assessment.attemptsUsed < assessment.attemptLimit;
    if (assessment.lastAttemptId && (!canStart || assessment.lastAttemptStatus === 'in_progress')) {
      onOpenAssessment(assessment.lastAttemptId);
      return;
    }
    try {
      const started = await api.post<{ attempt: { id: string } }>('/api/student/tests/' + assessment.id + '/start');
      onOpenAssessment(started.attempt.id);
    } catch (err) {
      Alert.alert('Cannot start this assessment', err instanceof Error ? err.message : 'Please try again.');
    }
  }

  return (
    <Screen onRefresh={() => { void assessments.reload(); void progress.reload(); }} refreshing={assessments.loading || progress.loading}>
      <Header
        title={'Hello, ' + user.name.split(' ')[0]}
        subtitle="Your assessments, results and revision targets."
        right={<Badge tone="brand">Student</Badge>}
      />

      <Row style={styles.stats}>
        <Stat label="Available now" value={live.length} note="Open assessments" />
        <Stat label="Average" value={summary ? summary.average + '%' : '—'} note="Across submitted attempts" />
      </Row>
      <Row style={styles.stats}>
        <Stat label="XP earned" value={summary?.xp ?? 0} note="10 XP per correct answer" />
        <Stat label="Reviews due" value={summary?.dueReviews ?? 0} note="Tap Study review" />
      </Row>

      {assessments.error ? <Notice>{assessments.error}</Notice> : null}
      {assessments.loading && !assessments.data ? <Loader label="Loading assessments…" /> : null}

      <T variant="tiny" style={styles.sectionLabel}>AVAILABLE NOW</T>
      {live.length === 0 && !assessments.loading ? (
        <Empty title="Nothing is open right now" hint={upcoming.length ? 'Your next assessment opens ' + formatDate(upcoming[0].startAt) + '.' : 'Your teacher has not published a live assessment yet.'} />
      ) : null}
      {live.map(item => (
        <Card key={item.id}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="h3" style={{ flex: 1 }}>{item.title}</T>
            <Badge tone={item.mode === 'learning' ? 'brand' : 'warn'}>{item.mode === 'learning' ? 'Learning' : 'Test'}</Badge>
          </Row>
          <T variant="small" style={{ marginTop: 4 }}>{item.classroom} · {item.questionCount} questions · {item.durationMinutes} min</T>
          <T variant="small">Closes {formatDate(item.endAt)}</T>
          {item.attemptsUsed > 0 ? <T variant="small" style={{ marginTop: 4 }}>{item.attemptsUsed}/{item.attemptLimit} attempts used{item.bestScore !== null ? ' · best ' + Math.round(item.bestScore) + '%' : ''}</T> : null}
          <Button
            title={item.lastAttemptStatus === 'in_progress'
              ? 'Resume attempt'
              : item.attemptsUsed < item.attemptLimit
                ? (item.attemptsUsed > 0 ? 'New attempt' : 'Start assessment')
                : 'View result'}
            onPress={() => void open(item)}
            style={{ marginTop: 12 }}
          />
        </Card>
      ))}

      {upcoming.length > 0 ? (
        <>
          <T variant="tiny" style={styles.sectionLabel}>UPCOMING</T>
          {upcoming.map(item => (
            <Card key={item.id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="h3" style={{ flex: 1 }}>{item.title}</T>
                <Badge tone="brand">Scheduled</Badge>
              </Row>
              <T variant="small" style={{ marginTop: 4 }}>Opens {formatDate(item.startAt)} · closes {formatDate(item.endAt)}</T>
            </Card>
          ))}
        </>
      ) : null}

      <T variant="tiny" style={styles.sectionLabel}>REVISION TARGETS</T>
      <Card>
        {!summary?.recommended.length ? (
          <T variant="small">Complete an assessment to see topic-level recommendations.</T>
        ) : (
          summary.recommended.slice(0, 4).map(item => (
            <View key={item.chapter} style={{ marginBottom: 10 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="small" style={{ color: colors.ink, flex: 1 }}>{item.chapter}</T>
                <T variant="small" style={{ fontWeight: '700', color: item.accuracy < 50 ? colors.bad : colors.accent }}>{Math.round(item.accuracy)}%</T>
              </Row>
              <View style={{ marginTop: 4 }}><Progress value={item.accuracy} tone={item.accuracy < 50 ? 'bad' : 'brand'} /></View>
            </View>
          ))
        )}
        <Button title="Open study review" variant="soft" onPress={onOpenReview} style={{ marginTop: 6 }} />
      </Card>

      {progress.data?.attempts.length ? (
        <>
          <T variant="tiny" style={styles.sectionLabel}>RECENT RESULTS</T>
          {progress.data.attempts.slice(0, 3).map(attempt => (
            <Pressable key={attempt.id} onPress={() => onOpenAssessment(attempt.id)} accessibilityRole="button">
              <Card>
                <Row style={{ justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <T variant="h3">{attempt.title}</T>
                    <T variant="small">{attempt.correct_count}/{attempt.total} correct · {relative(attempt.submitted_at)}</T>
                  </View>
                  <Badge tone={attempt.accuracy >= 50 ? 'good' : 'warn'}>{Math.round(attempt.accuracy)}%</Badge>
                </Row>
              </Card>
            </Pressable>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

function TeacherHome({ user, onOpenClass }: { user: User; onOpenClass: (id: string) => void }) {
  const classrooms = useLoad<{ classrooms: ClassroomSummary[] }>('/api/classrooms');
  const tests = useLoad<{ tests: TestRow[] }>('/api/tests');
  const rooms = classrooms.data?.classrooms ?? [];
  const list = (tests.data?.tests ?? []).filter(test => test.phase !== 'draft').slice(0, 6);
  const students = rooms.reduce((sum, room) => sum + Number(room.students ?? 0), 0);
  const submissions = (tests.data?.tests ?? []).reduce((sum, test) => sum + Number(test.submissions ?? 0), 0);

  return (
    <Screen onRefresh={() => { void classrooms.reload(); void tests.reload(); }} refreshing={classrooms.loading || tests.loading}>
      <Header title={'Hello, ' + user.name.split(' ')[0]} subtitle="Your classrooms and latest assessment activity." right={<Badge tone="brand">Teacher</Badge>} />
      <Row style={styles.stats}>
        <Stat label="Classrooms" value={rooms.length} note={rooms.filter(room => !room.archived).length + ' active'} />
        <Stat label="Students" value={students} note="Across your classrooms" />
      </Row>
      <Row style={styles.stats}>
        <Stat label="Assessments" value={tests.data?.tests.length ?? 0} note={list.length + ' visible here'} />
        <Stat label="Submissions" value={submissions} note="All your assessments" />
      </Row>

      {classrooms.error ? <Notice>{classrooms.error}</Notice> : null}
      <T variant="tiny" style={styles.sectionLabel}>YOUR CLASSROOMS</T>
      {classrooms.loading && !classrooms.data ? <Loader /> : rooms.length === 0 ? (
        <Empty title="No classrooms yet" hint="Create a classroom, then invite students and share materials from the web workspace." />
      ) : rooms.map(room => (
        <Pressable key={room.id} onPress={() => onOpenClass(room.id)} accessibilityRole="button">
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="h3" style={{ flex: 1 }}>{room.name}</T>
              <Badge tone={room.archived ? 'neutral' : 'brand'}>{room.archived ? 'Archived' : room.subject || 'General'}</Badge>
            </Row>
            <T variant="small" style={{ marginTop: 4 }}>{room.students} students · {room.materials} materials · {room.tests} assessments</T>
          </Card>
        </Pressable>
      ))}

      <T variant="tiny" style={styles.sectionLabel}>ASSESSMENTS</T>
      {list.length === 0 ? <Empty title="Nothing published yet" hint="Publish assessments from the web workspace; results appear here." /> : list.map(test => (
        <Card key={test.id}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="h3" style={{ flex: 1 }}>{test.title}</T>
            <Badge tone={test.phase === 'live' ? 'good' : test.phase === 'scheduled' ? 'brand' : 'neutral'}>{test.phase}</Badge>
          </Row>
          <T variant="small" style={{ marginTop: 4 }}>{test.classroom} · {test.questions} questions · {test.submissions} submissions · updated {relative(test.updated_at)}</T>
        </Card>
      ))}
    </Screen>
  );
}

function AdminHome({ onOpenAdmin }: { onOpenAdmin: () => void }) {
  const overview = useLoad<AdminOverview>('/api/admin/overview');
  const data = overview.data;
  return (
    <Screen onRefresh={() => void overview.reload()} refreshing={overview.loading}>
      <Header title="Platform overview" subtitle="Operational health and account activity." right={<Badge tone="warn">Admin</Badge>} />
      {overview.error ? <Notice>{overview.error}</Notice> : null}
      {overview.loading && !data ? <Loader /> : data ? (
        <>
          <Row style={styles.stats}>
            <Stat label="Accounts" value={data.users.total} note={data.users.teachers + ' teachers · ' + data.users.students + ' students'} />
            <Stat label="Classrooms" value={data.classrooms} note={data.tests + ' assessments'} />
          </Row>
          <Row style={styles.stats}>
            <Stat label="Submissions" value={data.submissions} note={data.submissionsToday + ' in the last 24 h'} />
            <Stat label="Materials" value={data.materials.count} note="Metadata rows" />
          </Row>
          <T variant="tiny" style={styles.sectionLabel}>TOP CLASSROOMS</T>
          {data.topClassrooms.length === 0 ? <Empty title="No classrooms yet" /> : data.topClassrooms.map(room => (
            <Card key={room.id}>
              <T variant="h3">{room.name}</T>
              <T variant="small" style={{ marginTop: 2 }}>{room.owner} · {room.students} students · {room.attempts} submissions</T>
            </Card>
          ))}
          <Button title="Manage accounts" variant="soft" onPress={onOpenAdmin} style={{ marginTop: 6 }} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: { marginBottom: space.md, alignItems: 'stretch' },
  sectionLabel: { marginTop: space.lg, marginBottom: space.sm, color: colors.inkFaint },
});
