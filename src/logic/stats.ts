/** Måndag 00:00 lokal tid för veckan som `ms` ligger i */
export function weekStart(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

function addDays(ms: number, n: number): number {
  const d = new Date(ms);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

/** Antal veckor i rad med minst ett avslutat pass. Pågående vecka utan pass bryter inte serien. */
export function weekStreak(sessionTimes: number[], now: number): number {
  const weeks = new Set(sessionTimes.map(weekStart));
  let w = weekStart(now);
  if (!weeks.has(w)) w = addDays(w, -7);
  let n = 0;
  while (weeks.has(w)) {
    n++;
    w = addDays(w, -7);
  }
  return n;
}

export interface WeekDay {
  start: number;
  today: boolean;
  /** Passtyp för första avslutade passet den dagen */
  dayId?: string;
  /** Passtyp för alla avslutade pass den dagen, i tidsordning (tom om inga pass) */
  dayIds: string[];
}

/** Måndag till söndag för veckan som `now` ligger i, med avslutade pass utplacerade */
export function weekDays(sessions: { startedAt: number; dayId: string }[], now: number): WeekDay[] {
  const ws = weekStart(now);
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => {
    const start = addDays(ws, i);
    const end = addDays(start, 1);
    const hits = sessions
      .filter((s) => s.startedAt >= start && s.startedAt < end)
      .sort((a, b) => a.startedAt - b.startedAt);
    return { start, today: start === todayStart.getTime(), dayId: hits[0]?.dayId, dayIds: hits.map((h) => h.dayId) };
  });
}

/** Passets längd i minuter. Glömda pass (över 3 h) kapas så att de inte förvränger summan. */
export function sessionMinutes(s: { startedAt: number; endedAt?: number }): number {
  if (!s.endedAt || s.endedAt <= s.startedAt) return 0;
  return Math.min(180, Math.round((s.endedAt - s.startedAt) / 60000));
}

/** Lyft volym i kg: vikt × reps för avklarade set med vikt. Tidshåll och kroppsvikt har ingen vikt och räknas inte. */
export function sessionVolume(s: { strength: { sets: { weight: number | null; reps: number | null; done: boolean }[] }[] }): number {
  let v = 0;
  for (const ex of s.strength) for (const set of ex.sets) if (set.done && set.weight && set.reps) v += set.weight * set.reps;
  return Math.round(v);
}

/** Antal pass per vecka för de senaste `n` veckorna, äldst först. Sista posten är innevarande vecka. */
export function weeklyCounts(sessions: { startedAt: number }[], now: number, n = 8): { start: number; count: number }[] {
  const ws = weekStart(now);
  return Array.from({ length: n }, (_, i) => {
    const start = addDays(ws, -7 * (n - 1 - i));
    const end = addDays(start, 7);
    return { start, count: sessions.filter((s) => s.startedAt >= start && s.startedAt < end).length };
  });
}

/** ISO-veckonummer */
export function isoWeek(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const jan4 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d.getTime() - jan4.getTime()) / 86400000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}

/** Pass som startade i samma kalendermånad som `now` */
export function monthCount(sessions: { startedAt: number }[], now: number): number {
  const n = new Date(now);
  return sessions.filter((s) => {
    const d = new Date(s.startedAt);
    return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth();
  }).length;
}
