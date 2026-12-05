import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { api, ApiError } from '../api';
import { clock } from '../format';
import { colors, radius, space } from '../theme';
import type { AttemptPayload, ResultPayload } from '../types';
import { Badge, Button, Card, Header, Loader, Notice, Progress, Row, Screen, T } from '../ui';

type Loaded = AttemptPayload | { submitted: true; result: ResultPayload };
type Feedback = { correct: boolean; correctAnswer: number; explanation: string };

export default function AttemptScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ResultPayload | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [remaining, setRemaining] = useState<number | null>(null);
  const [current, setCurrent] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const autoSubmitted = useRef(false);

  const load = useCallback(async () => {
    try {
      const payload = await api.get<Loaded>('/api/student/attempts/' + id);
      setData(payload);
      if ('submitted' in payload) setResult(payload.result);
      else {
        setAnswers(payload.answers ?? {});
        setFeedback(payload.feedback ?? {});
        setRemaining(payload.remainingSeconds ?? 0);
      }
      setError('');
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'This attempt could not be opened.');
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const payload = data && !('submitted' in data) ? data : null;
  // Use the server's remaining time until the countdown takes over, so a fresh attempt is never
  // auto-submitted before its window has been read.
  const left = remaining ?? payload?.remainingSeconds ?? 0;

  const submit = useCallback(async (automatic: boolean) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const response = await api.post<{ result: ResultPayload }>('/api/student/attempts/' + id + '/submit', { answers });
      setResult(response.result);
      Alert.alert(automatic ? 'Time is up' : 'Submitted', automatic ? 'Your saved answers were submitted automatically.' : 'Your result is ready.');
    } catch (err) {
      Alert.alert('Could not submit', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  }, [answers, id, submitting]);

  useEffect(() => {
    if (!payload || result) return;
    setRemaining(payload.remainingSeconds ?? 0);
    const timer = setInterval(() => {
      setRemaining(value => Math.max(0, (value ?? payload.remainingSeconds ?? 0) - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [payload, result]);

  useEffect(() => {
    if (!payload || result || left > 0) return;
    if (!autoSubmitted.current) { autoSubmitted.current = true; void submit(true); }
  }, [payload, left, result, submit]);

  async function choose(questionId: string, choice: number) {
    if (saving || result) return;
    setAnswers(old => ({ ...old, [questionId]: choice }));
    setSaving(true);
    try {
      const response = await api.post<{ feedback: Feedback | null; result?: ResultPayload; timeUp?: boolean }>(
        '/api/student/attempts/' + id + '/answer', { questionId, choice });
      if (response.result) setResult(response.result);
      else if (response.feedback) setFeedback(old => ({ ...old, [questionId]: response.feedback! }));
    } catch (err) {
      Alert.alert('Answer not saved', err instanceof Error ? err.message : 'Check your connection and retry.');
    } finally {
      setSaving(false);
    }
  }

  function confirmSubmit() {
    if (!payload) return;
    const answered = Object.keys(answers).length;
    Alert.alert('Submit this assessment?', 'You answered ' + answered + ' of ' + payload.questions.length + ' questions.' + (answered < payload.questions.length ? ' Unanswered questions score zero.' : '') + ' Grading happens on the server and cannot be changed after submission.',
      [{ text: 'Keep working', style: 'cancel' }, { text: 'Submit now', style: 'destructive', onPress: () => void submit(false) }]);
  }

  if (error) return <Screen><Header title="Attempt unavailable" onBack={onBack} /><Notice>{error}</Notice><Button title="Back to assessments" onPress={onBack} /></Screen>;
  if (!data) return <Screen><Loader label="Opening your attempt…" /></Screen>;
  if (result) return <ResultView result={result} onBack={onBack} />;
  if (!payload) return <Screen><Loader /></Screen>;

  const questions = payload.questions;
  const question = questions[current];
  const selected = answers[question.id];
  const shown = feedback[question.id];
  const answered = Object.keys(answers).length;
  const urgent = left < 120;
  const learning = payload.test.mode === 'learning';

  return (
    <Screen>
      <Header
        title={payload.test.title}
        subtitle={'Question ' + (current + 1) + ' of ' + questions.length + ' · attempt ' + payload.attempt.attemptNumber + ' · ' + (learning ? 'instant feedback after each answer' : 'answers stay hidden until submission')}
        onBack={onBack}
        right={<Badge tone={learning ? 'brand' : 'warn'}>{learning ? 'Learning mode' : 'Demo/Test mode'}</Badge>}
      />

      <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
        <View style={[styles.timer, urgent ? styles.timerUrgent : null]}>
          <Ionicons name="time-outline" size={15} color={urgent ? colors.bad : colors.ink} />
          <T variant="small" style={{ color: urgent ? colors.bad : colors.ink, fontWeight: '700' }}>{clock(left)}</T>
        </View>
        <T variant="small">{answered} of {questions.length} answered</T>
      </Row>
      <Progress value={(answered / questions.length) * 100} />

      <Card style={{ marginTop: space.md }}>
        <Row style={{ flexWrap: 'wrap' }}>
          <Badge label={question.chapter || 'General'} />
          <Badge label={question.marks + (question.marks > 1 ? ' marks' : ' mark')} />
          <Badge label={question.difficulty} />
        </Row>
        <T variant="h3" style={{ marginTop: 12, lineHeight: 24, fontSize: 17 }}>{question.prompt}</T>

        <View style={{ marginTop: 14, gap: 8 }}>
          {question.options.map((option, index) => {
            const chosen = selected === index;
            const correctOption = shown && shown.correctAnswer === index;
            const wrongChoice = shown && chosen && !shown.correct;
            return (
              <Pressable
                key={index}
                onPress={() => void choose(question.id, index)}
                disabled={saving || Boolean(shown)}
                accessibilityRole="radio"
                accessibilityState={{ checked: chosen, disabled: Boolean(shown) }}
                style={[styles.option, correctOption ? styles.optionGood : wrongChoice ? styles.optionBad : chosen ? styles.optionChosen : null]}
              >
                <View style={[styles.letter, correctOption ? { backgroundColor: colors.good, borderColor: colors.good } : wrongChoice ? { backgroundColor: colors.bad, borderColor: colors.bad } : chosen ? { backgroundColor: colors.brand, borderColor: colors.brand } : null]}>
                  {correctOption
                    ? <Ionicons name="checkmark" size={15} color={colors.white} />
                    : wrongChoice
                      ? <Ionicons name="close" size={15} color={colors.white} />
                      : <T variant="small" style={{ color: chosen ? colors.white : colors.inkSoft, fontWeight: '700', fontSize: 12 }}>{String.fromCharCode(65 + index)}</T>}
                </View>
                <T variant="small" style={{ flex: 1, color: colors.ink, fontSize: 14, lineHeight: 20 }}>{option}</T>
                {chosen && !shown ? <T variant="tiny" style={{ color: colors.brand, fontSize: 11 }}>Selected</T> : null}
              </Pressable>
            );
          })}
        </View>

        {shown ? (
          <View style={[styles.feedback, { backgroundColor: shown.correct ? colors.goodSoft : colors.badSoft }]}>
            <Row style={{ gap: 5 }}>
              <Ionicons name={shown.correct ? 'checkmark-circle' : 'close-circle'} size={16} color={shown.correct ? colors.good : colors.bad} />
              <T variant="small" style={{ color: shown.correct ? colors.good : colors.bad, fontWeight: '700', flex: 1 }}>
                {shown.correct ? 'Correct' : 'Not quite — the correct answer is “' + question.options[shown.correctAnswer] + '”'}
              </T>
            </Row>
            {shown.explanation ? <T variant="small" style={{ color: colors.ink, marginTop: 4 }}>{shown.explanation}</T> : null}
          </View>
        ) : null}

        {!learning ? (
          <Row style={styles.serverNote}>
            <Ionicons name="shield-checkmark-outline" size={15} color={colors.inkSoft} />
            <T variant="small" style={{ flex: 1, fontSize: 12 }}>Demo/Test mode: correctness, correct answers and explanations are never sent to this page during the attempt.</T>
          </Row>
        ) : null}
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <T variant="tiny" style={{ color: colors.ink }}>Questions</T>
          <T variant="tiny">{answered} of {questions.length} answered</T>
        </Row>
        <View style={styles.navigator}>
          {questions.map((item, index) => {
            const isAnswered = answers[item.id] !== undefined;
            return (
              <Pressable
                key={item.id}
                onPress={() => setCurrent(index)}
                accessibilityLabel={'Question ' + (index + 1) + (isAnswered ? ', answered' : ', not answered')}
                style={[styles.navCell, index === current ? styles.navCurrent : isAnswered ? styles.navAnswered : null]}
              >
                <T variant="small" style={{ fontWeight: '700', fontSize: 12, color: index === current ? colors.white : isAnswered ? colors.brand : colors.inkSoft }}>{index + 1}</T>
              </Pressable>
            );
          })}
        </View>
        <View style={{ marginTop: 12 }}><Progress value={(answered / questions.length) * 100} /></View>
        <T variant="small" style={{ marginTop: 8, fontSize: 12 }}>Answers save automatically. Submitting is final.</T>
      </Card>

      <Row style={{ marginTop: space.sm, gap: 10 }}>
        <Button title="Previous" variant="ghost" onPress={() => setCurrent(value => Math.max(0, value - 1))} disabled={current === 0} style={{ flex: 1 }} />
        <Button title="Next" variant="ghost" onPress={() => setCurrent(value => Math.min(questions.length - 1, value + 1))} disabled={current === questions.length - 1} style={{ flex: 1 }} />
      </Row>
      {saving ? <T variant="small" style={{ textAlign: 'center', marginTop: 8 }}>Saving answer…</T> : null}
      <Button title="Submit assessment" onPress={confirmSubmit} loading={submitting} style={{ marginTop: 10 }} />
    </Screen>
  );
}

function ResultView({ result, onBack }: { result: ResultPayload; onBack: () => void }) {
  const attempt = result.attempt;
  return (
    <Screen>
      <Header
        eyebrow="Result"
        title={attempt.title}
        subtitle={(attempt.mode === 'learning' ? 'Learning mode' : 'Demo/Test mode') + ' · submitted ' + (attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleString() : '')}
        onBack={onBack}
      />
      <Card style={{ backgroundColor: colors.ink, borderColor: colors.ink }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View>
            <T variant="tiny" style={{ color: 'rgba(255,255,255,0.55)' }}>Score</T>
            <T style={{ fontSize: 40, fontWeight: '700', color: colors.white, letterSpacing: -1 }}>
              {attempt.score}<T style={{ fontSize: 18, color: 'rgba(255,255,255,0.6)' }}>/{attempt.maxScore}</T>
            </T>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Badge tone={attempt.passed ? 'good' : 'warn'}>{attempt.passed ? 'Passed' : 'Below pass mark'}</Badge>
            <T style={{ fontSize: 24, fontWeight: '700', color: colors.white, marginTop: 6 }}>{attempt.accuracy}%</T>
          </View>
        </Row>
        <View style={{ marginTop: 14 }}><Progress value={attempt.accuracy} tone={attempt.accuracy >= 50 ? 'good' : 'bad'} /></View>
        <Row style={{ marginTop: 16, justifyContent: 'space-between' }}>
          <Row style={{ gap: 4 }}><Ionicons name="checkmark" size={15} color="#4FD08A" /><T variant="small" style={{ color: 'rgba(255,255,255,0.8)' }}>{attempt.correct}</T></Row>
          <Row style={{ gap: 4 }}><Ionicons name="close" size={15} color="#FF8B8F" /><T variant="small" style={{ color: 'rgba(255,255,255,0.8)' }}>{attempt.wrong}</T></Row>
          <Row style={{ gap: 4 }}><Ionicons name="remove" size={15} color="rgba(255,255,255,0.6)" /><T variant="small" style={{ color: 'rgba(255,255,255,0.8)' }}>{attempt.unanswered}</T></Row>
          <Row style={{ gap: 4 }}><Ionicons name="time-outline" size={14} color="rgba(255,255,255,0.6)" /><T variant="small" style={{ color: 'rgba(255,255,255,0.8)' }}>{Math.max(1, Math.round(attempt.durationSeconds / 60))} min</T></Row>
        </Row>
      </Card>

      <Button title="Back to assessments" onPress={onBack} />

      {result.review ? (
        <>
          <T variant="h2" style={{ marginTop: space.xl, marginBottom: space.sm }}>Question review</T>
          {result.review.map((item, index) => {
            const correct = item.yourAnswer !== null && item.yourAnswer === item.correctAnswer;
            return (
              <Card key={item.id}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <T variant="h3" style={{ flex: 1, lineHeight: 22 }}>{index + 1}. {item.prompt}</T>
                  <Badge tone={correct ? 'good' : item.yourAnswer === null ? 'neutral' : 'bad'}>{correct ? 'Correct' : item.yourAnswer === null ? 'Skipped' : 'Wrong'}</Badge>
                </Row>
                <View style={{ marginTop: 10, gap: 5 }}>
                  {item.options.map((option, optionIndex) => (
                    <View key={optionIndex} style={[styles.reviewOption, optionIndex === item.correctAnswer ? { backgroundColor: colors.goodSoft } : optionIndex === item.yourAnswer ? { backgroundColor: colors.badSoft } : null]}>
                      <T variant="small" style={{ fontWeight: '700', color: colors.inkSoft, width: 14 }}>{String.fromCharCode(65 + optionIndex)}</T>
                      <T variant="small" style={{ flex: 1, color: colors.ink }}>{option}</T>
                      {optionIndex === item.correctAnswer ? <Ionicons name="checkmark" size={14} color={colors.good} /> : optionIndex === item.yourAnswer ? <Ionicons name="close" size={14} color={colors.bad} /> : null}
                    </View>
                  ))}
                </View>
                {item.explanation ? <T variant="small" style={{ marginTop: 8, backgroundColor: colors.paper, padding: 10, borderRadius: radius.sm }}>{item.explanation}</T> : null}
              </Card>
            );
          })}
        </>
      ) : (
        <Card style={{ marginTop: space.md }}>
          <T variant="h3">Answers not released yet</T>
          <T variant="small" style={{ marginTop: 4 }}>{result.releaseHint ?? 'Your teacher controls when correct answers and explanations become visible.'}</T>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  timer: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  timerUrgent: { borderColor: 'rgba(229,72,77,0.35)', backgroundColor: colors.badSoft },
  option: { flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: radius.md, padding: 12 },
  optionChosen: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  optionGood: { borderColor: 'rgba(15,157,88,0.4)', backgroundColor: colors.goodSoft },
  optionBad: { borderColor: 'rgba(229,72,77,0.4)', backgroundColor: colors.badSoft },
  letter: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: 'rgba(11,11,20,0.2)', alignItems: 'center', justifyContent: 'center' },
  feedback: { marginTop: 14, borderRadius: radius.md, padding: 11 },
  serverNote: { marginTop: 12, alignItems: 'flex-start', backgroundColor: colors.paper, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  navigator: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  navCell: { width: 40, height: 36, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  navCurrent: { backgroundColor: colors.brand, borderColor: colors.brand },
  navAnswered: { backgroundColor: colors.brandSoft, borderColor: 'rgba(11,87,255,0.3)' },
  reviewOption: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingVertical: 6, paddingHorizontal: 9, borderRadius: radius.sm },
});
