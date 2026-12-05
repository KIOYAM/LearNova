import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api } from '../api';
import { formatDate } from '../format';
import { colors, radius, space } from '../theme';
import type { ReviewCard } from '../types';
import { Badge, Button, Card, CardHead, Empty, Header, Loader, Notice, Progress, Row, Screen, T } from '../ui';

const RATINGS = [
  { label: 'Again', value: 1 },
  { label: 'Hard', value: 3 },
  { label: 'Good', value: 4 },
  { label: 'Easy', value: 5 },
];

export default function ReviewScreen() {
  const [cards, setCards] = useState<ReviewCard[]>([]);
  const [dueCount, setDueCount] = useState(0);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.get<{ dueCount: number; reviews: ReviewCard[] }>('/api/reviews');
      setCards(result.reviews);
      setDueCount(result.dueCount);
      setIndex(0);
      setSelected(null);
      setRevealed(false);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load review cards.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function rate(card: ReviewCard, quality: number) {
    setSaving(true);
    try {
      const result = await api.post<{ intervalDays: number }>('/api/reviews/answer', { reviewId: card.id, quality });
      setRevealed(false);
      setSelected(null);
      setIndex(value => value + 1);
      setError('');
      if (result.intervalDays > 0) setDueCount(value => Math.max(0, value - 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this rating.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Screen><Loader label="Loading your review queue…" /></Screen>;

  const card = cards[index];

  return (
    <Screen onRefresh={load} refreshing={loading}>
      <Header
        title="Study review"
        subtitle="Smart review schedules questions you got wrong, spaced over time."
        right={<Badge tone="brand">{dueCount} due</Badge>}
      />
      {error ? <Notice>{error}</Notice> : null}

      {!card ? (
        <Empty
          title={cards.length === 0 ? 'Nothing due right now' : 'Queue complete'}
          hint={cards.length === 0 ? 'Questions you miss in an assessment enter this queue automatically. Completed cards return when their interval is due.' : 'Come back when the next card is due.'}
          action={<Button title="Refresh queue" variant="soft" onPress={() => void load()} />}
        />
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <T variant="small">{index + 1} of {cards.length} in this session</T>
            <T variant="small" style={{ fontSize: 12 }}>{dueCount} due now · SM-2 spacing</T>
          </Row>
          <Progress value={cards.length ? (index / cards.length) * 100 : 0} />

          <Card style={{ marginTop: space.md }}>
            <CardHead
              title={card.chapter || 'General'}
              subtitle={card.difficulty + ' · due ' + formatDate(card.dueAt, false)}
              action={<Badge tone="brand">Smart review</Badge>}
            />
            <T variant="h3" style={{ lineHeight: 24, fontSize: 17 }}>{card.prompt}</T>
            <View style={{ marginTop: 12, gap: 6 }}>
              {card.options.map((option, optionIndex) => {
                const isAnswer = revealed && optionIndex === card.answer;
                const isWrong = revealed && optionIndex === selected && optionIndex !== card.answer;
                const isChosen = !revealed && optionIndex === selected;
                return (
                  <Pressable
                    key={optionIndex}
                    onPress={() => { if (!revealed) setSelected(optionIndex); }}
                    disabled={revealed}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: isChosen || isAnswer }}
                    style={[
                      styles.option,
                      isAnswer ? styles.optionGood : isWrong ? styles.optionBad : isChosen ? styles.optionChosen : null,
                    ]}
                  >
                    <View style={[styles.letter, isAnswer ? { backgroundColor: colors.good, borderColor: colors.good } : isWrong ? { backgroundColor: colors.bad, borderColor: colors.bad } : isChosen ? { backgroundColor: colors.brand, borderColor: colors.brand } : null]}>
                      {isAnswer
                        ? <Ionicons name="checkmark" size={14} color={colors.white} />
                        : isWrong
                          ? <Ionicons name="close" size={14} color={colors.white} />
                          : <T variant="small" style={{ fontSize: 11, fontWeight: '700', color: isChosen ? colors.white : colors.inkSoft }}>{String.fromCharCode(65 + optionIndex)}</T>}
                    </View>
                    <T variant="small" style={{ flex: 1, color: colors.ink, fontSize: 14, lineHeight: 20 }}>{option}</T>
                  </Pressable>
                );
              })}
            </View>

            {!revealed ? (
              <Button
                title="Show answer"
                onPress={() => setRevealed(true)}
                disabled={selected === null}
                style={{ marginTop: 14 }}
              />
            ) : (
              <View style={{ marginTop: 14 }}>
                {card.explanation ? (
                  <T variant="small" style={{ backgroundColor: colors.paper, padding: 10, borderRadius: radius.sm, color: colors.ink, marginBottom: 12 }}>{card.explanation}</T>
                ) : null}
                <T variant="small" style={{ fontSize: 12, marginBottom: 8 }}>How well did you recall this? Your rating sets the next interval.</T>
                <View style={styles.ratingRow}>
                  {RATINGS.map(option => (
                    <Pressable
                      key={option.value}
                      onPress={() => void rate(card, option.value)}
                      disabled={saving}
                      accessibilityRole="button"
                      style={[
                        styles.rating,
                        option.value >= 4 ? styles.ratingPrimary : null,
                        option.value === 1 ? styles.ratingAgain : null,
                      ]}
                    >
                      <T variant="small" style={{ fontSize: 13, fontWeight: '700', color: option.value >= 4 ? colors.white : option.value === 1 ? colors.bad : colors.ink }}>{option.label}</T>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: 9, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: radius.md, paddingHorizontal: 11, paddingVertical: 10 },
  optionChosen: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  optionGood: { borderColor: 'rgba(15,157,88,0.4)', backgroundColor: colors.goodSoft },
  optionBad: { borderColor: 'rgba(229,72,77,0.4)', backgroundColor: colors.badSoft },
  letter: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(11,11,20,0.2)', alignItems: 'center', justifyContent: 'center' },
  ratingRow: { flexDirection: 'row', gap: 6 },
  rating: { flex: 1, paddingVertical: 11, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, alignItems: 'center' },
  ratingPrimary: { backgroundColor: colors.brand, borderColor: colors.brand },
  ratingAgain: { backgroundColor: colors.badSoft, borderColor: 'rgba(229,72,77,0.3)' },
});
