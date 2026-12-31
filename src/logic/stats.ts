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

/** Pass som räknas som träning respektive rörlighet för veckans streak */
export const STREAK_TRAIN_IDS = ['A', 'B', 'C', 'S', 'R', 'L'];
export const STREAK_MOBILITY_IDS = ['M'];
/** Streaken hålls om veckan har minst så här många dagar med varje sort. Max ett pass av varje sort räknas per dag. */
export const STREAK_TRAIN_GOAL = 3;
export const STREAK_MOBILITY_GOAL = 3;

export interface WeekCounts {
  /** Dagar (måndag först) med minst ett träningspass */
  trainDays: boolean[];
  /** Dagar (måndag först) med minst ett rörlighetspass */
  mobilityDays: boolean[];
  train: number;
  mobility: number;
}

/** Vad som räknas mot streaken för veckan som börjar `ws` */
export function weekCounts(sessions: { startedAt: number; dayId: string }[], ws: number): WeekCounts {
  const trainDays: boolean[] = [];
  const mobilityDays: boolean[] = [];
  for (let i = 0; i < 7; i++) {
    const start = addDays(ws, i);
    const end = addDays(start, 1);
    const day = sessions.filter((s) => s.startedAt >= start && s.startedAt < end);
    trainDays.push(day.some((s) => STREAK_TRAIN_IDS.includes(s.dayId)));
    mobilityDays.push(day.some((s) => STREAK_MOBILITY_IDS.includes(s.dayId)));
  }
  return { trainDays, mobilityDays, train: trainDays.filter(Boolean).length, mobility: mobilityDays.filter(Boolean).length };
}

export function weekComplete(c: WeekCounts): boolean {
  return c.train >= STREAK_TRAIN_GOAL && c.mobility >= STREAK_MOBILITY_GOAL;
}

/**
 * Antal veckor i rad som uppfyller kraven. Innevarande vecka räknas när den är klar,
 * men bryter inte serien så länge den pågår.
 */
export function streakWeeks(sessions: { startedAt: number; dayId: string }[], now: number): number {
  let w = weekStart(now);
  if (!weekComplete(weekCounts(sessions, w))) w = addDays(w, -7);
  let n = 0;
  const first = sessions.reduce((m, s) => Math.min(m, s.startedAt), Infinity);
  while (w + 7 * 86400000 > first && weekComplete(weekCounts(sessions, w))) {
    n++;
    w = addDays(w, -7);
  }
  return n;
}

/**
 * Antal klarade veckor av de `n` senaste (standard 3), för flamman på startsidan.
 * Fönstret slutar vid innevarande vecka när den är klar, annars vid förra veckan,
 * så en pågående vecka sänker aldrig flamman.
 */
export function recentWeeksDone(sessions: { startedAt: number; dayId: string }[], now: number, n = 3): number {
  let w = weekStart(now);
  if (!weekComplete(weekCounts(sessions, w))) w = addDays(w, -7);
  let k = 0;
  for (let i = 0; i < n; i++) if (weekComplete(weekCounts(sessions, addDays(w, -7 * i)))) k++;
  return k;
}

export interface StreakNeed {
  done: number;
  goal: number;
  /** Hur många fler dagar som krävs */
  left: number;
  /** Dagar kvar i veckan som kan ge ett pass av sorten (idag räknas om det inte redan är gjort) */
  daysLeft: number;
  ok: boolean;
}

export interface StreakStatus {
  train: StreakNeed;
  mobility: StreakNeed;
  complete: boolean;
  /** Går det fortfarande att nå båda kraven den här veckan? */
  achievable: boolean;
  counts: WeekCounts;
}

export function streakStatus(sessions: { startedAt: number; dayId: string }[], now: number): StreakStatus {
  const ws = weekStart(now);
  const c = weekCounts(sessions, ws);
  const today = Math.min(6, Math.max(0, Math.floor((new Date(now).setHours(0, 0, 0, 0) - ws) / 86400000 + 0.5)));
  const need = (days: boolean[], done: number, goal: number): StreakNeed => {
    const daysLeft = 6 - today + (days[today] ? 0 : 1);
    const left = Math.max(0, goal - done);
    return { done, goal, left, daysLeft, ok: left <= daysLeft };
  };
  const train = need(c.trainDays, c.train, STREAK_TRAIN_GOAL);
  const mobility = need(c.mobilityDays, c.mobility, STREAK_MOBILITY_GOAL);
  return { train, mobility, complete: weekComplete(c), achievable: train.ok && mobility.ok, counts: c };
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
