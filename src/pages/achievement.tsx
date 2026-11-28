import { GraduationCap, Trophy } from 'lucide-react';
import { api } from '../lib/api';
import { useAsync } from '../lib/hooks';
import { Button, Card, Spinner, formatDate } from '../ui';

type Achievement = { kind: string; title: string; detail: string; score: number | null; createdAt: string };

export default function AchievementPage({ id }: { id: string }) {
  const { data, loading, error } = useAsync(() => api.get<{ achievement: Achievement }>('/api/public/achievements/' + encodeURIComponent(id)), [id]);
  const achievement = data?.achievement;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-ink px-4 py-10 text-white">
      <div className="mb-6 flex items-center gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand"><GraduationCap className="h-5 w-5" aria-hidden /></span>
        <div><p className="font-display text-xl">Learnova</p><p className="text-[10px] uppercase tracking-[0.2em] text-white/45">Shared achievement</p></div>
      </div>
      {loading && !achievement ? <Spinner label="Opening the achievement…" /> : error ? (
        <Card className="w-full max-w-md p-6 text-center">
          <p className="font-display text-xl text-ink">Link unavailable</p>
          <p className="mt-1 text-sm text-ink-500">{error}</p>
          <Button variant="primary" className="mt-4" onClick={() => { window.location.href = '/'; }}>Open Learnova</Button>
        </Card>
      ) : achievement && (
        <Card className="w-full max-w-md overflow-hidden">
          <div className="bg-gradient-to-br from-brand to-ink px-6 py-8 text-center text-white">
            <Trophy className="mx-auto h-10 w-10 text-accent" aria-hidden />
            <p className="mt-3 text-[11px] uppercase tracking-[0.2em] text-white/50">{achievement.kind}</p>
            <p className="mt-1 font-display text-2xl">{achievement.title}</p>
            {achievement.score !== null && <p className="mt-2 font-display text-4xl">{achievement.score}%</p>}
          </div>
          <div className="p-6 text-center">
            <p className="text-sm text-ink-600">{achievement.detail}</p>
            <p className="mt-3 text-[11px] text-ink-400">Shared {formatDate(achievement.createdAt)} · only this summary is public</p>
            <Button variant="primary" className="mt-4" onClick={() => { window.location.href = '/'; }}>Open Learnova</Button>
          </div>
        </Card>
      )}
    </div>
  );
}
