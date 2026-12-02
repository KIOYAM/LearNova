/** Consecutive active-day streak from real submission timestamps. */
export function streakFromDates(dates: Array<string | null | undefined>): number {
  const days = new Set(
    dates
      .filter((value): value is string => Boolean(value))
      .map(value => {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? null : date.toDateString();
      })
      .filter((value): value is string => Boolean(value)),
  );
  if (!days.size) return 0;
  const cursor = new Date();
  if (!days.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(cursor.toDateString())) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function todayLabel(): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
}
