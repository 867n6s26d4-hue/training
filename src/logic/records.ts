import type { ExerciseDef, SetLog } from '../types';

/**
 * Utveckling och rekord per övning, räknat ur avslutade pass.
 * Viktövningar mäts i högsta vikt (och reps på den vikten), kroppsviktsövningar i bästa set (reps eller sekunder).
 */
interface SessionLike {
  id?: number;
  startedAt: number;
  deload?: boolean;
  strength: { exerciseId: string; sets: SetLog[]; level?: string }[];
}

export interface ExercisePoint {
  at: number;
  sessionId?: number;
  deload: boolean;
  /** Högsta vikt bland klara set. null för kroppsviktsövningar eller om ingen vikt angavs. */
  weight: number | null;
  /** Reps (eller sekunder) för klara set, i ordning */
  reps: number[];
  /** Flest reps i ett set på högsta vikten (viktövningar) eller i passets bästa set (kroppsvikt) */
  bestReps: number;
  /** Värdet som ritas i kurvan: vikt för viktövningar, bästa set annars */
  value: number;
  level?: string;
}

export const isWeighted = (def: Pick<ExerciseDef, 'kind'>): boolean => def.kind !== 'bodyweight';

export function pointFor(def: Pick<ExerciseDef, 'kind'>, s: SessionLike, sets: SetLog[], level?: string): ExercisePoint | null {
  const done = sets.filter((x) => x.done && x.reps !== null);
  if (!done.length) return null;
  const reps = done.map((x) => x.reps ?? 0);
  const base = { at: s.startedAt, sessionId: s.id, deload: !!s.deload, reps, level };
  if (isWeighted(def)) {
    const ws = done.filter((x) => x.weight !== null);
    if (!ws.length) return null;
    const weight = Math.max(...ws.map((x) => x.weight as number));
    const bestReps = Math.max(...ws.filter((x) => x.weight === weight).map((x) => x.reps ?? 0));
    return { ...base, weight, bestReps, value: weight };
  }
  const bestReps = Math.max(...reps);
  return { ...base, weight: null, bestReps, value: bestReps };
}

/** Alla pass där övningen loggats, äldst först */
export function exerciseHistory(def: ExerciseDef, sessions: SessionLike[]): ExercisePoint[] {
  const out: ExercisePoint[] = [];
  for (const s of sessions) {
    for (const ex of s.strength) {
      if (ex.exerciseId !== def.id) continue;
      const p = pointFor(def, s, ex.sets, ex.level);
      if (p) out.push(p);
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Beräknat maxlyft (Epley). Bara meningsfullt för låga reps, så över 10 reps ges inget värde. */
export function e1rm(weight: number, reps: number): number | null {
  if (weight <= 0 || reps < 1 || reps > 10) return null;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

/** Högsta beräknade maxlyft i historiken, avrundat till 0,5 kg */
export function bestE1rm(points: ExercisePoint[]): number | null {
  let best: number | null = null;
  for (const p of points) {
    if (p.weight === null) continue;
    const v = e1rm(p.weight, p.bestReps);
    if (v !== null && (best === null || v > best)) best = v;
  }
  return best === null ? null : Math.round(best * 2) / 2;
}

export interface RecordHit {
  exerciseId: string;
  /** weight: tyngre än någonsin. reps: fler reps (eller sekunder) än förut, på samma toppvikt eller i bästa set. */
  kind: 'weight' | 'reps';
  value: number;
  prev: number;
  /** Vikten som rep-rekordet gäller, för viktövningar */
  atWeight?: number;
}

/**
 * Rekord i ett pass jämfört med tidigare pass. Första gången en övning loggas räknas inte som rekord.
 * `exercises` slår upp övningens typ; okända övningar hoppas över.
 */
export function sessionRecords(
  session: SessionLike,
  earlier: SessionLike[],
  exercises: (id: string) => ExerciseDef | undefined,
): RecordHit[] {
  const before = earlier.filter((s) => s.startedAt < session.startedAt && s.id !== session.id);
  const out: RecordHit[] = [];
  for (const ex of session.strength) {
    const def = exercises(ex.exerciseId);
    if (!def) continue;
    const now = pointFor(def, session, ex.sets);
    if (!now) continue;
    const hist = exerciseHistory(def, before);
    if (!hist.length) continue;
    if (now.weight !== null) {
      const prevMax = Math.max(...hist.map((p) => p.weight ?? -Infinity));
      if (now.weight > prevMax) {
        out.push({ exerciseId: def.id, kind: 'weight', value: now.weight, prev: prevMax });
      } else if (now.weight === prevMax) {
        const prevReps = Math.max(...hist.filter((p) => p.weight === prevMax).map((p) => p.bestReps));
        if (now.bestReps > prevReps) out.push({ exerciseId: def.id, kind: 'reps', value: now.bestReps, prev: prevReps, atWeight: prevMax });
      }
    } else {
      const prev = Math.max(...hist.map((p) => p.bestReps));
      if (now.bestReps > prev) out.push({ exerciseId: def.id, kind: 'reps', value: now.bestReps, prev });
    }
  }
  return out;
}

/**
 * Uppvärmningsset inför ett baslyft med skivstång: tom stång, ungefär halva och tre fjärdedelar av arbetsvikten.
 * Avrundas till 2,5 kg. Lätta arbetsvikter (mindre än 20 kg över stången) får inga förslag.
 */
export function warmupSets(work: number, bar: number): { weight: number; reps: number }[] {
  if (!(work >= bar + 20)) return [];
  const r = (x: number) => Math.round(x / 2.5) * 2.5;
  const out = [{ weight: bar, reps: 8 }];
  for (const [f, reps] of [
    [0.5, 5],
    [0.75, 3],
  ] as const) {
    const w = r(work * f);
    if (w > out[out.length - 1].weight && w < work) out.push({ weight: w, reps });
  }
  return out;
}

const DAY_MS = 86400000;

/**
 * Dags att påminna om säkerhetskopia? All data ligger lokalt i telefonen.
 * Aldrig exporterat: efter 10 pass. Annars: över 30 dagar sedan senaste export och minst ett nytt pass sedan dess.
 */
export function backupDue(sessions: { startedAt: number }[], lastExportAt: number | null, now: number): boolean {
  if (lastExportAt === null) return sessions.length >= 10;
  return now - lastExportAt > 30 * DAY_MS && sessions.some((s) => s.startedAt > lastExportAt);
}
