import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ApiError } from '../api';
import { countLabel, formatDate, greeting, relative, streakFromDates, todayLabel } from '../format';
import { colors, radius, space } from '../theme';
import type { AdminOverview, Assessment, ClassroomSummary, ProgressResponse, TestRow, User } from '../types';
import { Badge, Button, Card, Empty, Header, IconTile, Loader, Notice, Progress, Row, Screen, SectionTitle, Stat, StatTile, T } from '../ui';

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
  const attempts = progress.data?.attempts ?? [];
  const streak = streakFromDates(attempts.map(item => item.submitted_at));
  const next = live[0] ?? upcoming[0] ?? null;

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
        eyebrow={todayLabel()}
        title={greeting() + ', ' + user.name.split(' ')[0]}
        right={<View style={styles.xpPill}><T variant="tiny" style={{ color: colors.ink }}>{summary ? summary.xp + ' XP' : 'Profile'}</T></View>}
      />

      <Pressable onPress={onOpenReview} accessibilityRole="button" style={styles.streakBanner}>
        <View style={styles.streakIcon}><Ionicons name="flame" size={20} color={colors.accent} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.streakEyebrow}>First for today</Text>
          <Text style={styles.streakTitle}>{streak > 0 ? 'Keep your ' + streak + '-day streak alive' : 'Start a streak'}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#B4693B" />
      </Pressable>

      <Pressable
        onPress={() => { if (next) void open(next); else onOpenReview(); }}
        accessibilityRole="button"
        style={styles.hero}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.heroEyebrow}>{next ? (live.length ? 'Open right now' : 'Coming up') : 'Daily read'}</Text>
          <Text style={styles.heroTitle} numberOfLines={3}>{next ? next.title : 'One calm read, every day'}</Text>
          <Text style={styles.heroMeta} numberOfLines={1}>
            {next ? next.classroom + ' · ' + countLabel(next.questionCount, 'question') + ' · ' + next.durationMinutes + ' min' : 'A short summary tuned to your ratings'}
          </Text>
          <View style={styles.heroCta}>
            <View style={styles.heroCtaInner}>
              <Text style={styles.heroCtaLabel}>{next ? (live.length ? 'Start now' : 'Preview') : 'Get it now'}</Text>
            </View>
            <Ionicons name="arrow-forward" size={16} color={colors.white} />
          </View>
        </View>
        {next ? <HeroCover title={next.title} eyebrow={next.classroom} /> : null}
      </Pressable>

      <View style={styles.tiles}>
        <StatTile label="Day streak" value={streak} icon="flame" tone="accent" />
        <StatTile label="XP earned" value={summary?.xp ?? 0} icon="flash" tone="sun" />
        <StatTile label="Accuracy" value={summary ? summary.average + '%' : '—'} icon="sparkles" tone="brand" />
      </View>

      {assessments.error ? <Notice>{assessments.error}</Notice> : null}
      {assessments.loading && !assessments.data ? <Loader label="Loading assessments…" /> : null}

      <SectionTitle title="Available now" subtitle={live.length ? live.length + (live.length === 1 ? ' assessment is open' : ' assessments are open') : 'Nothing open yet'} />
      {live.length === 0 && !assessments.loading ? (
        <Empty title="Nothing is open right now" hint={upcoming.length ? 'Your next assessment opens ' + formatDate(upcoming[0].startAt) + '.' : 'Your teacher has not published a live assessment yet.'} />
      ) : null}
      {live.map(item => (
        <Card key={item.id}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T variant="h3" numberOfLines={2}>{item.title}</T>
              <T variant="small" style={{ marginTop: 3 }}>{item.classroom} · {countLabel(item.questionCount, 'question')} · {item.durationMinutes} min</T>
              <T variant="small">Closes {formatDate(item.endAt)}</T>
            </View>
            <Badge tone={item.mode === 'learning' ? 'brand' : 'warn'}>{item.mode === 'learning' ? 'Learning' : 'Test'}</Badge>
          </Row>
          {item.attemptsUsed > 0 ? <T variant="small" style={{ marginTop: 6 }}>{item.attemptsUsed}/{item.attemptLimit} attempts used{item.bestScore !== null ? ' · best ' + Math.round(item.bestScore) + '%' : ''}</T> : null}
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
          <SectionTitle title="Upcoming" />
          {upcoming.map(item => (
            <Card key={item.id}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <T variant="h3" style={{ flex: 1 }} numberOfLines={2}>{item.title}</T>
                <Badge tone="brand">Scheduled</Badge>
              </Row>
              <T variant="small" style={{ marginTop: 4 }}>Opens {formatDate(item.startAt)} · closes {formatDate(item.endAt)}</T>
            </Card>
          ))}
        </>
      ) : null}

      <SectionTitle title="Revision targets" subtitle="Topics your recent answers struggled with" action="Review" onAction={onOpenReview} />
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

      {attempts.length > 0 ? (
        <>
          <SectionTitle title="Recent results" />
          {attempts.slice(0, 3).map(attempt => (
            <Pressable key={attempt.id} onPress={() => onOpenAssessment(attempt.id)} accessibilityRole="button">
              <Card>
                <Row style={{ justifyContent: 'space-between' }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T variant="h3" numberOfLines={1}>{attempt.title}</T>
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
  const published = (tests.data?.tests ?? []).filter(test => test.phase !== 'draft');
  const list = published.slice(0, 5);
  const live = published.filter(test => test.phase === 'live');
  const students = rooms.reduce((sum, room) => sum + Number(room.students ?? 0), 0);
  const submissions = list.reduce((sum, test) => sum + Number(test.submissions ?? 0), 0);

  return (
    <Screen onRefresh={() => { void classrooms.reload(); void tests.reload(); }} refreshing={classrooms.loading || tests.loading}>
      <Header eyebrow={todayLabel()} title={greeting() + ', ' + user.name.split(' ')[0]} subtitle="Run your classrooms, publish material and review learner performance." right={<Badge tone="brand">Teacher</Badge>} />

      <View style={styles.tiles2}>
        <Stat label="Classrooms" value={rooms.length} note={rooms.filter(room => !room.archived).length + ' active'} icon="school-outline" />
        <Stat label="Students" value={students} note="Across your classrooms" icon="people-outline" />
      </View>
      <View style={styles.tiles2}>
        <Stat label="Live assessments" value={live.length} note={list.length + ' published'} icon="clipboard-outline" />
        <Stat label="Submissions" value={submissions} note="On recent assessments" icon="checkmark-done-outline" />
      </View>

      {classrooms.error ? <Notice>{classrooms.error}</Notice> : null}
      <SectionTitle title="Your classrooms" subtitle={rooms.length ? rooms.length + ' in total' : undefined} />
      {classrooms.loading && !classrooms.data ? <Loader /> : rooms.length === 0 ? (
        <Empty title="No classrooms yet" hint="Create a classroom, then invite students and share materials from the web workspace." />
      ) : rooms.map(room => (
        <Pressable key={room.id} onPress={() => onOpenClass(room.id)} accessibilityRole="button">
          <Card>
            <Row style={{ alignItems: 'flex-start', gap: 12 }}>
              <IconTile icon="school-outline" tone={room.archived ? 'grape' : 'sky'} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <T variant="h3" style={{ flex: 1 }} numberOfLines={2}>{room.name}</T>
                  <Badge tone={room.archived ? 'neutral' : 'brand'}>{room.archived ? 'Archived' : room.subject || 'General'}</Badge>
                </Row>
                <T variant="small" style={{ marginTop: 3 }}>{countLabel(room.students, 'student')} · {countLabel(room.materials, 'material')} · {countLabel(room.tests, 'assessment')}</T>
              </View>
            </Row>
          </Card>
        </Pressable>
      ))}

      <SectionTitle title="Assessments" subtitle="Published and scheduled" />
      {list.length === 0 ? <Empty title="Nothing published yet" hint="Publish assessments from the web workspace; results appear here." /> : list.map(test => (
        <Card key={test.id}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <T variant="h3" style={{ flex: 1 }} numberOfLines={2}>{test.title}</T>
            <Badge tone={test.phase === 'live' ? 'good' : test.phase === 'scheduled' ? 'brand' : 'neutral'}>{test.phase}</Badge>
          </Row>
          <T variant="small" style={{ marginTop: 4 }}>{test.classroom} · {countLabel(test.questions, 'question')} · {countLabel(test.submissions, 'submission')} · updated {relative(test.updated_at)}</T>
        </Card>
      ))}
    </Screen>
  );
}

/**
 * A miniature of the web's book jacket: the "gems" art direction, drawn with
 * plain Views so the mobile bundle stays SVG-free.
 */
function HeroCover({ title, eyebrow }: { title: string; eyebrow: string }) {
  return (
    <View style={styles.heroCover} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.coverArt}>
        <View style={styles.coverSun} />
        <View style={styles.coverSunSmall} />
        <View style={styles.coverWaveBack} />
        <View style={styles.coverWave} />
        <View style={styles.coverGem} />
      </View>
      <View style={styles.coverText}>
        <Text style={styles.coverEyebrow} numberOfLines={2}>{eyebrow}</Text>
        <Text style={styles.coverTitle} numberOfLines={3}>{title}</Text>
      </View>
    </View>
  );
}

function AdminHome({ onOpenAdmin }: { onOpenAdmin: () => void }) {
  const overview = useLoad<AdminOverview>('/api/admin/overview');
  const data = overview.data;
  return (
    <Screen onRefresh={() => void overview.reload()} refreshing={overview.loading}>
      <Header eyebrow={todayLabel()} title="Platform overview" subtitle="Operational health, account activity and the audit trail." right={<Badge tone="warn">Admin</Badge>} />
      {overview.error ? <Notice>{overview.error}</Notice> : null}
      {overview.loading && !data ? <Loader /> : data ? (
        <>
          <View style={styles.tiles2}>
            <Stat label="Accounts" value={data.users.total} note={countLabel(data.users.admins, 'admin') + ' · ' + countLabel(data.users.teachers, 'teacher')} icon="people-outline" />
            <Stat label="Classrooms" value={data.classrooms} note={data.tests + ' assessments created'} icon="school-outline" />
          </View>
          <View style={styles.tiles2}>
            <Stat label="Submissions" value={data.submissions} note={data.submissionsToday + ' in the last 24 h'} icon="checkmark-done-outline" />
            <Stat label="Stored materials" value={data.materials.count} note="Metadata only; files in R2" icon="document-text-outline" />
          </View>
          <SectionTitle title="Most active classrooms" subtitle="By enrolled students" />
          {data.topClassrooms.length === 0 ? <Empty title="No classrooms yet" /> : data.topClassrooms.map(room => (
            <Card key={room.id}>
              <T variant="h3">{room.name}</T>
              <T variant="small" style={{ marginTop: 2 }}>{room.owner} · {countLabel(room.students, 'student')} · {countLabel(room.attempts, 'submission')}</T>
            </Card>
          ))}
          <Button title="Manage accounts" variant="soft" onPress={onOpenAdmin} style={{ marginTop: 6 }} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  xpPill: { backgroundColor: colors.white, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineSoft, paddingHorizontal: 11, paddingVertical: 6 },
  streakBanner: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: '#FDEFE1', borderWidth: 1, borderColor: '#F4D9BE', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12, marginBottom: space.md },
  streakIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center' },
  streakEyebrow: { fontSize: 10, fontWeight: '700', color: '#B4693B' },
  streakTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 1 },
  hero: { flexDirection: 'row', gap: 10, backgroundColor: colors.brand, borderRadius: radius.xl, padding: 20, paddingVertical: 22, marginBottom: space.md, overflow: 'hidden', minHeight: 192, alignItems: 'center' },
  heroEyebrow: { fontSize: 11, fontWeight: '800', color: 'rgba(255,255,255,0.7)', letterSpacing: 0.2 },
  heroTitle: { fontSize: 26, fontWeight: '800', color: colors.white, letterSpacing: -0.9, lineHeight: 28, marginTop: 6 },
  heroMeta: { fontSize: 13, color: 'rgba(255,255,255,0.7)', marginTop: 6, fontWeight: '500' },
  heroCta: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 3, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: radius.pill, padding: 4, paddingRight: 12, marginTop: 16 },
  heroCtaInner: { backgroundColor: colors.white, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  heroCtaLabel: { fontSize: 13, fontWeight: '800', color: colors.brand },
  heroCover: { width: 84, height: 112, borderRadius: 10, overflow: 'hidden', transform: [{ rotate: '8deg' }], marginRight: -4, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 6 },
  coverArt: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#FF5A1F' },
  coverSun: { position: 'absolute', top: 10, left: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFB067' },
  coverSunSmall: { position: 'absolute', top: 40, left: 34, width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFD9B5' },
  coverWaveBack: { position: 'absolute', bottom: -18, left: -26, width: 110, height: 54, borderRadius: 30, backgroundColor: '#0B3FC4', transform: [{ rotate: '-10deg' }] },
  coverWave: { position: 'absolute', bottom: -22, right: -34, width: 108, height: 58, borderRadius: 30, backgroundColor: '#0B57FF', transform: [{ rotate: '8deg' }] },
  coverGem: { position: 'absolute', bottom: 16, right: 14, width: 12, height: 12, backgroundColor: '#FFD43B', transform: [{ rotate: '45deg' }] },
  coverText: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'flex-end', padding: 8 },
  coverEyebrow: { fontSize: 6, fontWeight: '800', color: colors.white, letterSpacing: 0.7, textTransform: 'uppercase', lineHeight: 8, opacity: 0.9 },
  coverTitle: { fontSize: 10, fontWeight: '800', color: colors.white, lineHeight: 10.5, letterSpacing: -0.2, marginTop: 3 },
  tiles: { flexDirection: 'row', gap: 8, marginBottom: space.sm },
  tiles2: { flexDirection: 'row', gap: 8, marginBottom: space.sm },
});
