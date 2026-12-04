import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../api';
import { colors, radius, space } from '../theme';
import type { ReviewCard } from '../types';
import { Badge, Button, Card, Empty, Header, Loader, Notice, Row, Screen, T } from '../ui';

export default function ReviewScreen() {
  const [cards, setCards] = useState<ReviewCard[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api.get<{ dueCount: number; reviews: ReviewCard[] }>('/api/reviews');
      setCards(result.reviews);
      setIndex(0);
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
      await api.post<{ intervalDays: number }>('/api/reviews/answer', { reviewId: card.id, quality });
      setRevealed(false);
      setIndex(value => value + 1);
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
      <Header title="Study review" subtitle="Smart review schedules questions you got wrong, spaced over time." />
      {error ? <Notice>{error}</Notice> : null}
      {!card ? (
        <Empty title={cards.length === 0 ? 'Nothing due right now' : 'Queue complete'} hint={cards.length === 0 ? 'Answer questions in an assessment and missed topics appear here on their due date.' : 'Come back when the next card is due.'} />
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
            <T variant="small">{index + 1} of {cards.length} due</T>
            <Badge tone="brand">{card.chapter || 'General'}</Badge>
          </Row>
          <Card>
            <T variant="h3" style={{ lineHeight: 24 }}>{card.prompt}</T>
            <View style={{ marginTop: 12, gap: 6 }}>
              {card.options.map((option, optionIndex) => {
                const isAnswer = revealed && optionIndex === card.answer;
                return (
                  <View key={optionIndex} style={{ flexDirection: 'row', gap: 8, padding: 8, borderRadius: radius.sm, backgroundColor: isAnswer ? colors.goodSoft : colors.paper }}>
                    <T variant="small" style={{ fontWeight: '700', color: colors.inkSoft }}>{String.fromCharCode(65 + optionIndex)}</T>
                    <T variant="small" style={{ flex: 1, color: colors.ink }}>{option}</T>
                  </View>
                );
              })}
            </View>
            {revealed && card.explanation ? (
              <T variant="small" style={{ marginTop: 10, color: colors.ink, backgroundColor: colors.brandSoft, padding: 8, borderRadius: radius.sm }}>{card.explanation}</T>
            ) : null}
          </Card>

          {!revealed ? (
            <Button title="Show answer" onPress={() => setRevealed(true)} />
          ) : (
            <>
              <T variant="small" style={{ textAlign: 'center', marginVertical: 8 }}>How well did you recall it?</T>
              <Row style={{ gap: 6 }}>
                {[1, 2, 3, 4, 5].map(quality => (
                  <Pressable key={quality} onPress={() => void rate(card, quality)} disabled={saving}
                    style={{ flex: 1, paddingVertical: 12, borderRadius: radius.md, alignItems: 'center', borderWidth: 1, borderColor: quality < 3 ? 'rgba(229,72,77,0.3)' : 'rgba(15,157,88,0.3)', backgroundColor: quality < 3 ? colors.badSoft : colors.goodSoft }}>
                    <T variant="small" style={{ fontWeight: '700', color: quality < 3 ? colors.bad : colors.good }}>{quality}</T>
                    <T variant="small" style={{ fontSize: 9, color: quality < 3 ? colors.bad : colors.good }}>{quality < 3 ? 'again' : quality === 3 ? 'hard' : 'good'}</T>
                  </Pressable>
                ))}
              </Row>
            </>
          )}
        </>
      )}
    </Screen>
  );
}
