import manifestFile from '../scripts/voice-manifest.json';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { evaluateProgression, plannedReps, deloadSets, fmtKg } from '../src/logic/progression';
import { platesPerSide, parsePlates } from '../src/logic/plates';
import {
  buildEmomPlan,
  buildIntervalPlan,
  buildAmrapPlan,
  buildE2momPlan,
  buildFortimePlan,
  fmtElapsed,
  buildRestPlan,
  stateAt,
  fmtClock,
} from '../src/logic/timerPlan';
import { TimerEngine } from '../src/logic/timerEngine';
import { voiceManifest } from '../src/logic/voiceManifest';
import { clipsForTitle } from '../src/logic/voice';
import type { SoundId } from '../src/logic/timerPlan';
import type { SetLog, StrengthItem } from '../src/types';
import { DAYS, EXERCISES, hiitMinutes, hiitPool, hiitResultText, hiitTitleFor, restText, targetText } from '../src/data/program';
import { METCONS } from '../src/data/metcons';

const squat: StrengthItem = {
  exerciseId: 'squat', sets: 4, repsMin: 5, repsMax: 5, restSec: 150, progression: { kind: 'weight', inc: 5 },
};
const incline: StrengthItem = {
  exerciseId: 'inclinepress', sets: 3, repsMin: 8, repsMax: 10, restSec: 120, progression: { kind: 'weight', inc: 2.5 },
};
const ring: StrengthItem = {
  exerciseId: 'ringrow', sets: 3, repsMin: 8, repsMax: 10, restSec: 90, progression: { kind: 'reps' },
};
const mk = (w: number | null, reps: number[], done = true): SetLog[] => reps.map((r) => ({ weight: w, reps: r, done }));

describe('progression', () => {
  it('höjer vikten när alla set når topp-reps', () => {
    const r = evaluateProgression(squat, { weight: 100, failStreak: 0 }, mk(100, [5, 5, 5, 5]));
    expect(r.weight).toBe(105);
    expect(r.change.reason).toBe('up');
  });
  it('första passet utan sparad vikt använder loggad vikt', () => {
    const r = evaluateProgression(squat, undefined, mk(60, [5, 5, 5, 5]));
    expect(r.weight).toBe(65);
  });
  it('behåller vikten vid missade reps första gången och sänker 10 % andra gången', () => {
    const a = evaluateProgression(squat, { weight: 100, failStreak: 0 }, mk(100, [5, 5, 4, 3]));
    expect(a.weight).toBe(100);
    expect(a.failStreak).toBe(1);
    const b = evaluateProgression(squat, { weight: 100, failStreak: 1 }, mk(100, [5, 4, 4, 3]));
    expect(b.weight).toBe(90);
    expect(b.change.reason).toBe('down');
    expect(b.failStreak).toBe(0);
  });
  it('ofullständigt pass ändrar ingenting och räknas inte som misslyckande', () => {
    const r = evaluateProgression(squat, { weight: 100, failStreak: 1 }, mk(100, [5, 5]));
    expect(r.weight).toBe(100);
    expect(r.failStreak).toBe(1);
    expect(r.change.reason).toBe('hold');
  });
  it('rep-intervall: behåll inom intervallet, höj vid topp', () => {
    expect(evaluateProgression(incline, { weight: 20, failStreak: 0 }, mk(20, [10, 9, 8])).weight).toBe(20);
    expect(evaluateProgression(incline, { weight: 20, failStreak: 0 }, mk(20, [10, 10, 10])).weight).toBe(22.5);
  });
  it('kroppsvikt: föreslår svårare variant vid topp-reps', () => {
    const r = evaluateProgression(ring, undefined, mk(null, [10, 10, 10]));
    expect(r.change.harder).toBe(true);
    expect(r.weight).toBeNull();
  });
  it('inga gjorda set => hoppas över', () => {
    const r = evaluateProgression(squat, { weight: 100, failStreak: 0 }, mk(100, [5, 5], false));
    expect(r.change.reason).toBe('skipped');
  });
  it('planerade reps och deload', () => {
    expect(plannedReps(squat, 100, undefined)).toBe(5);
    expect(plannedReps(incline, 20, undefined)).toBe(8);
    expect(plannedReps(incline, 20, { weight: 20, reps: 9, done: true })).toBe(9);
    expect(plannedReps(incline, 22.5, { weight: 20, reps: 10, done: true })).toBe(8);
    expect(deloadSets(4)).toBe(2);
    expect(deloadSets(3)).toBe(2);
    expect(deloadSets(1)).toBe(1);
    expect(fmtKg(22.5)).toBe('22,5');
  });
});

describe('skivräknare', () => {
  it('räknar skivor per sida', () => {
    expect(platesPerSide(100, 20, [25, 20, 15, 10, 5, 2.5, 1.25])).toEqual({ perSide: [25, 15], remainder: 0 });
    expect(platesPerSide(20, 20, [25])).toEqual({ perSide: [], remainder: 0 });
    expect(platesPerSide(62.5, 20, [20, 1.25]).perSide).toEqual([20, 1.25]);
  });
  it('rapporterar rest när vikten inte går att bygga', () => {
    expect(platesPerSide(61, 20, [20, 10, 5, 2.5]).remainder).toBeCloseTo(1);
  });
  it('tolkar skivlista', () => {
    expect(parsePlates('20, 10  5;2,5')).toEqual([20, 10, 5, 2.5]);
  });
});

describe('timerplaner', () => {
  it('EMOM 10 min: längd, segment och signaler', () => {
    const p = buildEmomPlan(10, ['a', 'b'], 5);
    expect(p.totalMs).toBe(605000);
    expect(p.segments.filter((s) => s.kind === 'minute')).toHaveLength(10);
    expect(p.segments[1].title).toBe('a');
    expect(p.segments[2].title).toBe('b');
    const gos = p.events.filter((e) => e.sound === 'go');
    expect(gos).toHaveLength(10);
    expect(p.events.filter((e) => e.sound === 'final')).toHaveLength(1);
    expect(p.events.filter((e) => e.sound === 'tick')).toHaveLength(3 + 9 * 3 + 3);
    expect(p.events[0].at).toBe(2000);
    for (let i = 1; i < p.events.length; i++) expect(p.events[i].at).toBeGreaterThanOrEqual(p.events[i - 1].at);
  });
  it('intervall 5 varv x 3 övningar 40/20 = 15 min plus lead-in, ingen vila efter sista', () => {
    const p = buildIntervalPlan(40, 20, 5, ['x', 'y', 'z'], 5);
    expect(p.totalMs).toBe(5000 + 15 * 40000 + 14 * 20000);
    expect(p.segments.filter((s) => s.kind === 'work')).toHaveLength(15);
    expect(p.segments.filter((s) => s.kind === 'rest')).toHaveLength(14);
    expect(p.segments[p.segments.length - 1].kind).toBe('work');
    expect(p.events.filter((e) => e.sound === 'go')).toHaveLength(15);
    expect(p.events.filter((e) => e.sound === 'rest')).toHaveLength(14);
    const atCounts = new Map<string, number>();
    p.events.forEach((e) => atCounts.set(e.at + e.sound, (atCounts.get(e.at + e.sound) ?? 0) + 1));
    expect([...atCounts.values()].every((c) => c === 1)).toBe(true);
  });
  it('AMRAP: halvtid, en minut kvar, nedräkning och slut', () => {
    const p = buildAmrapPlan(10, ['a'], 5);
    expect(p.totalMs).toBe(605000);
    expect(p.events.filter((e) => e.sound === 'warn').map((e) => e.at)).toEqual([305000, 545000]);
    expect(p.events[p.events.length - 1]).toEqual({ at: 605000, sound: 'final' });
  });
  it('vila: nedräkning bara om vilan är längre än 6 s', () => {
    expect(buildRestPlan(90).events.map((e) => e.sound)).toEqual(['tick', 'tick', 'tick', 'go']);
    expect(buildRestPlan(4).events.map((e) => e.sound)).toEqual(['go']);
  });
  it('stateAt och klocka', () => {
    const p = buildEmomPlan(2, ['a', 'b'], 5);
    expect(stateAt(p, 0).segment.kind).toBe('leadin');
    const s = stateAt(p, 5000 + 61000);
    expect(s.segment.title).toBe('b');
    expect(s.segRemainingMs).toBe(59000);
    expect(stateAt(p, 10 ** 9).done).toBe(true);
    expect(fmtClock(59001)).toBe('1:00');
    expect(fmtClock(0)).toBe('0:00');
  });
  it('programmet: baslyft och komplement är konsekventa', () => {
    for (const d of DAYS) {
      for (const slot of d.slots) {
        expect(slot.options.length).toBeGreaterThanOrEqual(2);
        for (const o of slot.options) expect(EXERCISES[o.exerciseId]).toBeDefined();
      }
      expect(d.slots.some((x) => x.role === 'main')).toBe(true);
    }
    // varje övnings-id används bara på ett ställe
    const all = DAYS.flatMap((d) => d.slots.flatMap((s) => s.options.map((o) => o.exerciseId)));
    expect(new Set(all).size).toBe(all.length);
    expect(targetText(4, 5, 5)).toBe('4 × 5');
    expect(targetText(3, 8, 10)).toBe('3 × 8–10');
    expect(restText(150)).toBe('2–3 min');
    expect(restText(90)).toBe('90 s');
    expect(restText(120)).toBe('2 min');
  });
});

describe('TimerEngine', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('spelar signaler i tid och avslutar', () => {
    const played: [number, SoundId][] = [];
    const t0 = Date.now();
    const eng = new TimerEngine((s) => played.push([Date.now() - t0, s]));
    let finished = false;
    eng.onFinish = () => (finished = true);
    eng.start(buildRestPlan(10));
    vi.advanceTimersByTime(10500);
    expect(played.map((p) => p[1])).toEqual(['tick', 'tick', 'tick', 'go']);
    expect(played.map((p) => p[0])).toEqual([7000, 8000, 9000, 10000]);
    expect(finished).toBe(true);
  });
  it('paus stoppar klockan och signalerna och återupptar rätt', () => {
    const played: SoundId[] = [];
    const eng = new TimerEngine((s) => played.push(s));
    eng.start(buildRestPlan(10));
    vi.advanceTimersByTime(5000);
    eng.pause();
    vi.advanceTimersByTime(60000);
    expect(played).toEqual([]);
    expect(eng.elapsed()).toBe(5000);
    eng.resume();
    vi.advanceTimersByTime(1900);
    expect(played).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(played).toEqual(['tick']);
    vi.advanceTimersByTime(3600);
    expect(played).toEqual(['tick', 'tick', 'tick', 'go']);
  });
  it('hoppar över signaler som blivit gamla (t.ex. efter bakgrundsläge)', () => {
    const played: SoundId[] = [];
    const eng = new TimerEngine((s) => played.push(s));
    eng.start(buildRestPlan(20));
    // simulera att JS fryst i 17,6 s: flytta klockan utan att köra timers
    vi.setSystemTime(Date.now() + 17600);
    vi.advanceTimersByTime(100);
    // tick vid 17 s är 0,7 s gammal och hoppas över, resten spelas
    vi.advanceTimersByTime(3000);
    expect(played).toEqual(['tick', 'tick', 'go']);
  });
  it('stop avbryter allt', () => {
    const played: SoundId[] = [];
    const eng = new TimerEngine((s) => played.push(s));
    eng.start(buildRestPlan(10));
    vi.advanceTimersByTime(6900);
    eng.stop();
    vi.advanceTimersByTime(20000);
    expect(played).toEqual([]);
  });
});

import { estimateMinutes } from '../src/data/program';
import { STREAK_TRAIN_IDS } from '../src/logic/stats';
describe('metcon-banken', () => {
  it('har unika id:n och minst 20 pass i alla fem format', () => {
    const ids = METCONS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(METCONS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(METCONS.map((m) => m.spec.kind))).toEqual(new Set(['fortime', 'amrap', 'emom', 'e2mom', 'intervals']));
  });
  it('varje pass har längd 8–20 min, jämn E2MOM och rader', () => {
    for (const m of METCONS) {
      const mins = hiitMinutes(m.spec);
      expect(mins, m.id).toBeGreaterThanOrEqual(8);
      expect(mins, m.id).toBeLessThanOrEqual(20);
      expect(m.spec.items.length, m.id).toBeGreaterThan(0);
      expect(m.spec.name, m.id).toBeTruthy();
      if (m.spec.kind === 'e2mom') expect(m.spec.minutes % (2 * m.spec.items.length), m.id).toBe(0);
    }
  });
  it('passar utrustningen: inga lyft över huvudet, ingen löpning eller maskin', () => {
    const forbidden = /thruster|över huvud|överhuvud|snatch|handstå|löp|hopprep|double under|box jump|wall ball|roddmaskin|\bpress över\b|pistol/i;
    for (const m of METCONS) for (const it of m.spec.items) expect(it, m.id).not.toMatch(forbidden);
  });
  it('varje passdag får en pool med minst 8 pass och blandade format, och undviker krockar', () => {
    for (const d of DAYS) {
      const pool = hiitPool(d.id);
      expect(pool.length, d.id).toBeGreaterThanOrEqual(8);
      expect(new Set(pool.map((p) => p.kind)).size, d.id).toBe(5);
      // de första fem passen har fem olika format
      expect(new Set(pool.slice(0, 5).map((p) => p.kind)).size, d.id).toBe(5);
      for (const m of METCONS) if (m.avoid?.includes(d.id)) expect(pool, m.id).not.toContain(m.spec);
    }
  });
  it('titlar och resultattext', () => {
    expect(hiitTitleFor({ kind: 'e2mom', minutes: 16, items: ['x'] })).toBe('E2MOM 16 min');
    expect(hiitTitleFor({ kind: 'fortime', capMinutes: 10, items: ['x'] })).toBe('På tid · max 10 min');
    expect(hiitResultText({ timeSec: 522 })).toBe('8:42');
    expect(hiitResultText({ timeSec: 600, capped: true, rounds: 2 })).toBe('10:00 (tidsgräns) 2 varv');
    expect(hiitResultText({ rounds: 7 })).toBe('7 varv');
  });
});

describe('E2MOM och På tid', () => {
  it('E2MOM 8 min: fyra block om två minuter, raderna växlar, signal vid varje blockstart', () => {
    const p = buildE2momPlan(8, ['a', 'b'], 5);
    expect(p.totalMs).toBe(5000 + 8 * 60000);
    const blocks = p.segments.filter((x) => x.kind === 'minute');
    expect(blocks.map((x) => x.title)).toEqual(['a', 'b', 'a', 'b']);
    expect(blocks.every((x) => x.end - x.start === 120000)).toBe(true);
    const go = p.events.filter((e) => e.sound === 'go').map((e) => e.at);
    expect(go).toEqual([5000, 125000, 245000, 365000]);
    expect(p.events.filter((e) => e.sound === 'final').map((e) => e.at)).toEqual([p.totalMs]);
    expect(stateAt(p, 130000).segment.detail).toContain('Block 2 av 4');
  });
  it('På tid: ett segment med tidsgräns, varning halvvägs och en minut kvar', () => {
    const p = buildFortimePlan(10, ['a', 'b'], 'Fran', 5);
    expect(p.kind).toBe('fortime');
    expect(p.totalMs).toBe(5000 + 600000);
    const seg = p.segments.find((x) => x.kind === 'fortime')!;
    expect(seg.lines).toEqual(['a', 'b']);
    expect(seg.title).toBe('Fran');
    expect(p.events.filter((e) => e.sound === 'warn').map((e) => e.at)).toEqual([305000, 545000]);
    expect(p.events.at(-1)).toEqual({ at: p.totalMs, sound: 'final' });
  });
  it('fmtElapsed avrundar nedåt', () => {
    expect(fmtElapsed(59999)).toBe('0:59');
    expect(fmtElapsed(61000)).toBe('1:01');
    expect(fmtElapsed(-5)).toBe('0:00');
  });
});

describe('passlängd', () => {
  it('räknar 3 min uppvärmning + 22 min styrka + HIIT-passets längd', () => {
    const [A] = DAYS;
    expect(estimateMinutes(A, { kind: 'emom', minutes: 10, items: ['x'] })).toBe(35);
    expect(estimateMinutes(A, { kind: 'intervals', workSec: 40, restSec: 20, rounds: 5, items: ['a', 'b', 'c'] })).toBe(40);
    expect(estimateMinutes(A, { kind: 'fortime', capMinutes: 15, items: ['x'] })).toBe(37);
    for (const d of DAYS) expect(estimateMinutes(d)).toBeGreaterThanOrEqual(30);
  });
});

import { weekStart, streakWeeks, recentWeeksDone, streakStatus, weekDays, sessionMinutes, sessionVolume, weeklyCounts, isoWeek, monthCount } from '../src/logic/stats';
import { describeItem } from '../src/logic/preview';
import type { PlanItem } from '../src/types';

describe('veckostatistik', () => {
  const d = (y: number, m: number, day: number, h = 12) => new Date(y, m - 1, day, h).getTime();
  it('veckan börjar på måndag', () => {
    expect(weekStart(d(2026, 10, 15))).toBe(d(2026, 10, 12, 0));
    expect(weekStart(d(2026, 10, 18, 23))).toBe(d(2026, 10, 12, 0));
    expect(weekStart(d(2026, 10, 19, 0))).toBe(d(2026, 10, 19, 0));
  });
  it('streak: tre träningsdagar och tre rörlighetsdagar per vecka, max ett av varje per dag', () => {
    const wk = (mon: number) => [
      { startedAt: d(2026, 10, mon), dayId: 'A' },
      { startedAt: d(2026, 10, mon + 1), dayId: 'B' },
      { startedAt: d(2026, 10, mon + 2), dayId: 'C' },
      { startedAt: d(2026, 10, mon), dayId: 'M' },
      { startedAt: d(2026, 10, mon + 1), dayId: 'M' },
      { startedAt: d(2026, 10, mon + 3), dayId: 'M' },
    ];
    const all = [...wk(5), ...wk(12)];
    expect(streakWeeks(all, d(2026, 10, 15))).toBe(2);
    // två träningspass samma dag räknas som en dag
    const dup = [
      { startedAt: d(2026, 10, 12, 8), dayId: 'A' },
      { startedAt: d(2026, 10, 12, 18), dayId: 'B' },
      { startedAt: d(2026, 10, 13), dayId: 'C' },
      { startedAt: d(2026, 10, 12), dayId: 'M' },
      { startedAt: d(2026, 10, 13), dayId: 'M' },
      { startedAt: d(2026, 10, 14), dayId: 'M' },
    ];
    expect(streakWeeks(dup, d(2026, 10, 15))).toBe(0);
    // pågående vecka bryter inte serien, men en saknad vecka gör det
    expect(streakWeeks(wk(5), d(2026, 10, 15))).toBe(1);
    expect(streakWeeks(wk(5), d(2026, 10, 22))).toBe(0);
    expect(streakWeeks([], d(2026, 10, 15))).toBe(0);
    // bål och bara rörlighet utan träning räknas inte
    expect(streakWeeks([{ startedAt: d(2026, 10, 12), dayId: 'K' }], d(2026, 10, 15))).toBe(0);
  });
  it('streakStatus: vad som saknas och om det går att nå', () => {
    const ss = [
      { startedAt: d(2026, 10, 12), dayId: 'A' },
      { startedAt: d(2026, 10, 13), dayId: 'M' },
    ];
    const onThu = streakStatus(ss, d(2026, 10, 15)); // torsdag, 4 dagar kvar inklusive idag
    expect(onThu.train).toMatchObject({ done: 1, left: 2, daysLeft: 4, ok: true });
    expect(onThu.mobility).toMatchObject({ done: 1, left: 2, daysLeft: 4, ok: true });
    expect(onThu.achievable).toBe(true);
    const onSat = streakStatus(ss, d(2026, 10, 17)); // lördag, 2 dagar kvar
    expect(onSat.train.daysLeft).toBe(2);
    expect(onSat.achievable).toBe(true);
    const onSun = streakStatus(ss, d(2026, 10, 18));
    expect(onSun.train.daysLeft).toBe(1);
    expect(onSun.achievable).toBe(false);
    // idag redan gjort räknas inte som en ledig dag
    const done = streakStatus([...ss, { startedAt: d(2026, 10, 18, 7), dayId: 'B' }], d(2026, 10, 18, 20));
    expect(done.train.daysLeft).toBe(0);
  });
  it('veckodagar med pass och idag', () => {
    const days = weekDays(
      [
        { startedAt: d(2026, 10, 12, 18), dayId: 'A' },
        { startedAt: d(2026, 10, 14, 7), dayId: 'B' },
      ],
      d(2026, 10, 15),
    );
    expect(days).toHaveLength(7);
    expect(days.map((x) => x.dayId)).toEqual(['A', undefined, 'B', undefined, undefined, undefined, undefined]);
    expect(days.findIndex((x) => x.today)).toBe(3);
  });
  it('flera pass samma dag samlas i tidsordning', () => {
    const days = weekDays(
      [
        { startedAt: d(2026, 10, 14, 19), dayId: 'K' },
        { startedAt: d(2026, 10, 14, 7), dayId: 'M' },
        { startedAt: d(2026, 10, 12, 18), dayId: 'A' },
      ],
      d(2026, 10, 15),
    );
    expect(days[2].dayIds).toEqual(['M', 'K']);
    expect(days[2].dayId).toBe('M');
    expect(days[0].dayIds).toEqual(['A']);
    expect(days[1].dayIds).toEqual([]);
  });
});

describe('förhandsvisning', () => {
  const squat: PlanItem = { exerciseId: 'squat', sets: 4, repsMin: 5, repsMax: 5, restSec: 150, progression: { kind: 'weight', inc: 5 }, slot: 'squat', role: 'main' };
  const log = (w: number | null) => ({ exerciseId: 'squat', sets: [{ weight: w, reps: 5, done: false }] });
  it('visar uppgång mot förra passet', () => {
    expect(describeItem(squat, log(85), { sets: [{ weight: 80, reps: 5, done: true }] })).toMatchObject({ weight: '80 → 85 kg', up: true });
    expect(describeItem(squat, log(85), { sets: [{ weight: 85, reps: 5, done: true }] })).toMatchObject({ weight: '85 kg', up: false });
    expect(describeItem(squat, log(null), undefined)).toMatchObject({ weight: 'ange vikt' });
  });
});

import { nextSet, restAfterSet, supersetPairs } from '../src/logic/superset';
import { ALL_DAYS, EXTRA_DAYS } from '../src/data/program';
import { CORE_FLOWS, FLOWS, SHOULDER_FLOWS } from '../src/data/extras';
import { MOTION, POSES } from '../src/data/poses';
import { buildFlowPlan, expandFlow, flowSeconds } from '../src/logic/timerPlan';

describe('superset', () => {
  it('varje passdag med superset har par av intilliggande slots', () => {
    for (const d of ALL_DAYS) {
      for (const [x, y] of d.superset ?? []) {
        const a = d.slots.findIndex((s) => s.slot === x);
        const b = d.slots.findIndex((s) => s.slot === y);
        expect(a, d.id).toBeGreaterThanOrEqual(0);
        expect(b, d.id).toBeGreaterThanOrEqual(0);
        expect(Math.abs(a - b), d.id).toBe(1);
      }
    }
    expect(DAYS.map((d) => d.superset)).toEqual([[['bench', 'row']], [['press', 'legs']], [['chins', 'tri']]]);
    expect(EXTRA_DAYS.find((d) => d.id === 'S')!.superset).toBeUndefined();
  });
  const items = [{ slot: 'squat', restSec: 150 }, { slot: 'bench', restSec: 150 }, { slot: 'row', restSec: 90 }];
  it('hittar paren oavsett ordning', () => {
    expect(supersetPairs(items, [['bench', 'row']])).toEqual([[1, 2]]);
    expect(supersetPairs(items, [['row', 'bench']])).toEqual([[1, 2]]);
    expect(supersetPairs(items, [['bench', 'okänd']])).toEqual([]);
    expect(supersetPairs(items, undefined)).toEqual([]);
  });
  it('vila: ingen efter första övningen, längsta efter andra, vanlig vila utanför paren', () => {
    const counts = [4, 4, 3];
    const pairs: [number, number][] = [[1, 2]];
    expect(restAfterSet(items, counts, pairs, 0, 0)).toBe(150);
    expect(restAfterSet(items, counts, pairs, 1, 0)).toBe(0);
    expect(restAfterSet(items, counts, pairs, 2, 0)).toBe(150);
    // varv 4: rodd saknar set, bänkpress vilar som vanligt
    expect(restAfterSet(items, counts, pairs, 1, 3)).toBe(150);
    expect(restAfterSet(items, counts, [], 2, 1)).toBe(90);
  });
  it('nästa set går övning för övning och varv för varv i superset, över flera par', () => {
    const mk = (done: boolean[]) => ({ exerciseId: 'x', sets: done.map((d) => ({ weight: 1, reps: 1, done: d })) });
    const pairs: [number, number][] = [[1, 2]];
    expect(nextSet([mk([false]), mk([false, false]), mk([false, false])], pairs)).toEqual({ i: 0, j: 0 });
    expect(nextSet([mk([true]), mk([false, false]), mk([false, false])], pairs)).toEqual({ i: 1, j: 0 });
    expect(nextSet([mk([true]), mk([true, false]), mk([false, false])], pairs)).toEqual({ i: 2, j: 0 });
    expect(nextSet([mk([true]), mk([true, false]), mk([true, false])], pairs)).toEqual({ i: 1, j: 1 });
    expect(nextSet([mk([true]), mk([true]), mk([true])], pairs)).toBeNull();
    const two: [number, number][] = [[0, 1], [2, 3]];
    expect(nextSet([mk([true]), mk([true]), mk([false]), mk([false])], two)).toEqual({ i: 2, j: 0 });
  });
});

describe('extrapass: axlar och core', () => {
  const S = EXTRA_DAYS.find((d) => d.id === 'S')!;
  const R = EXTRA_DAYS.find((d) => d.id === 'R')!;
  it('core är ett eget pass med tre övningar utan flöde, och båda passen är högst 20 min', () => {
    expect(R.slots.map((x) => x.slot)).toEqual(['plank', 'antirot', 'hang']);
    expect(R.finisher).toBe('none');
    expect(hiitPool('R')).toEqual([]);
    for (const slot of R.slots) for (const o of slot.options) expect(EXERCISES[o.exerciseId], o.exerciseId).toBeDefined();
    expect(estimateMinutes(S)).toBeLessThanOrEqual(20);
    expect(estimateMinutes(R)).toBeLessThanOrEqual(20);
    expect(STREAK_TRAIN_IDS).toContain('R');
  });
  it('axlar har tre slots, avslutas med axelrörlighet, och övningar som finns', () => {
    expect(S.slots.map((x) => x.slot)).toEqual(['cuff', 'rear', 'scap']);
    expect(S.finisher).toBe('flow');
    expect(S.extra).toBe(true);
    for (const slot of S.slots) for (const o of slot.options) expect(EXERCISES[o.exerciseId], o.exerciseId).toBeDefined();
    expect(hiitPool('S')).toBe(SHOULDER_FLOWS);
  });
  it('axelrörligheten har sex steg med instruktion och bild, utan redskap, och tar 4–6 min', () => {
    const f = SHOULDER_FLOWS[0];
    if (f.kind !== 'flow') throw new Error('fel typ');
    expect(f.steps).toHaveLength(6);
    for (const st of f.steps) {
      expect(st.cue.length, st.name).toBeGreaterThan(30);
      expect(st.cue.toLowerCase(), st.name).not.toMatch(/bok|böcker/);
      const pose = POSES[st.pose ?? ''];
      expect(pose, `bild saknas för ${st.name}`).toBeTruthy();
      // Rörelsens slutläge måste ha lika många punkter som grundposen, annars hackar animationen
      for (const [i, pts] of Object.entries(MOTION[st.pose!]?.parts ?? {})) expect(pts.length, st.name).toBe(pose.parts[Number(i)].p.length);
    }
    const min = flowSeconds(f.steps) / 60;
    expect(min).toBeGreaterThanOrEqual(4);
    expect(min).toBeLessThanOrEqual(6);
  });
  it('tidshåll anges i sekunder och inga övningar kräver lyft över huvudet', () => {
    expect(targetText(3, 30, 60, undefined, 'sek')).toBe('3 × 30–60 s');
    expect(EXERCISES.plank.unit).toBe('sek');
    const text = S.slots.flatMap((sl) => sl.options.map((o) => EXERCISES[o.exerciseId].name + ' ' + (EXERCISES[o.exerciseId].note ?? ''))).join(' ');
    expect(text).not.toMatch(/över huvud|överhuvud|thruster|snatch/i);
  });
  it('passlängden ligger på 20–35 min', () => {
    expect(estimateMinutes(S)).toBeGreaterThanOrEqual(20);
    expect(estimateMinutes(S)).toBeLessThanOrEqual(35);
  });
});

describe('extrapass: rörlighet', () => {
  it('flödena är 12–20 min och har instruktioner på varje steg', () => {
    expect(FLOWS.length).toBeGreaterThanOrEqual(3);
    for (const f of FLOWS) {
      expect(f.kind).toBe('flow');
      if (f.kind !== 'flow') continue;
      const min = flowSeconds(f.steps) / 60;
      expect(min, f.name).toBeGreaterThanOrEqual(12);
      expect(min, f.name).toBeLessThanOrEqual(20);
      for (const st of f.steps) {
        expect(st.cue.length, st.name).toBeGreaterThan(10);
        expect(st.sec, st.name).toBeGreaterThanOrEqual(30);
        expect(st.pose && POSES[st.pose], `bild saknas för ${st.name}`).toBeTruthy();
      }
      expect(f.items).toHaveLength(f.steps.length);
    }
    expect(hiitPool('M')).toBe(FLOWS);
    expect(estimateMinutes(EXTRA_DAYS.find((d) => d.id === 'M')!)).toBeGreaterThanOrEqual(12);
  });
  it('flödessegmenten bär bild, och höger sida speglas', () => {
    const f = FLOWS.find((x) => x.kind === 'flow')!;
    if (f.kind !== 'flow') return;
    const plan = buildFlowPlan(f.steps);
    const flowSegs = plan.segments.filter((x) => x.kind === 'flow');
    expect(flowSegs.every((x) => !!x.pose)).toBe(true);
    expect(flowSegs.some((x) => x.title.endsWith('höger') && x.mirror)).toBe(true);
    expect(flowSegs.some((x) => x.title.endsWith('vänster') && x.mirror)).toBe(false);
    expect(plan.segments[0].pose).toBe(flowSegs[0].pose);
  });
  it('rörelsens slutlägen matchar grundposernas delar och punktantal', () => {
    for (const [k, m] of Object.entries(MOTION)) {
      expect(POSES[k], k).toBeTruthy();
      for (const [i, pts] of Object.entries(m.parts)) {
        expect(POSES[k].parts[Number(i)]?.p.length, `${k} del ${i}`).toBe(pts.length);
      }
    }
    // Alla flödessteg utom slutvilan ska ha en rörelse
    const missing = Object.keys(POSES).filter((k) => k !== 'rest' && !MOTION[k]);
    expect(missing).toEqual([]);
  });
  it('steg per sida delas i vänster och höger', () => {
    const flat = expandFlow([
      { name: 'A', cue: 'x', sec: 30 },
      { name: 'B', cue: 'y', sec: 45, perSide: true },
    ]);
    expect(flat.map((x) => x.title)).toEqual(['A', 'B · vänster', 'B · höger']);
    expect(flowSeconds([{ name: 'B', cue: 'y', sec: 45, perSide: true }])).toBe(95);
    expect(flowSeconds([{ name: 'B', cue: 'y', sec: 45, perSide: true }], 0)).toBe(90);
  });
  it('flödesplanen har ett segment per steg, mjuk signal vid varje byte och slutsignal', () => {
    const p = buildFlowPlan(
      [
        { name: 'A', cue: 'x', sec: 30 },
        { name: 'B', cue: 'y', sec: 45, perSide: true },
      ],
      5,
    );
    expect(p.kind).toBe('flow');
    expect(p.totalMs).toBe(5000 + (30 + 90) * 1000 + 2 * 5000);
    const flow = p.segments.filter((x) => x.kind === 'flow');
    expect(flow.map((x) => x.label)).toEqual(['Steg 1 av 3', 'Steg 2 av 3', 'Steg 3 av 3']);
    expect(flow[0].next).toBe('B · vänster');
    expect(flow[2].next).toBe('Klart');
    // Steg: 5–35 s, paus 35–40, steg 40–85, paus 85–90, steg 90–135
    expect(p.events.filter((e) => e.sound === 'step').map((e) => e.at)).toEqual([5000, 40000, 90000]);
    expect(p.events.filter((e) => e.sound === 'rest').map((e) => e.at)).toEqual([35000, 85000]);
    const pauses = p.segments.filter((x) => x.kind === 'rest');
    expect(pauses.map((x) => [x.start, x.end, x.label, x.title])).toEqual([
      [35000, 40000, 'Byt ställning', 'B · vänster'],
      [85000, 90000, 'Byt ställning', 'B · höger'],
    ]);
    expect(p.segments.filter((x) => x.kind === 'flow').map((x) => [x.start, x.end])).toEqual([
      [5000, 35000],
      [40000, 85000],
      [90000, 135000],
    ]);
    // Kort pip 5 s före varje stegbyte (och före slutet)
    expect(p.events.filter((e) => e.sound === 'tick' && e.at > 5000).map((e) => e.at)).toEqual([30000, 80000, 130000]);
    expect(p.events.at(-1)).toMatchObject({ at: p.totalMs, sound: 'final' });
    expect(stateAt(p, 38000).segment.title).toBe('B · vänster');
    expect(stateAt(p, 38000).segment.kind).toBe('rest');
    expect(stateAt(p, 45000).segment.kind).toBe('flow');
    expect(buildFlowPlan([{ name: 'A', cue: 'x', sec: 30 }, { name: 'B', cue: 'y', sec: 30 }], 5, 0).totalMs).toBe(65000);
  });
});

describe('extrapass: tyngdlyftning', () => {
  const L = EXTRA_DAYS.find((d) => d.id === 'L')!;
  it('finns som extrapass med övningar som finns, utan HIIT', () => {
    expect(L.extra).toBe(true);
    expect(L.finisher).toBe('none');
    expect(hiitPool('L')).toEqual([]);
    for (const slot of L.slots) for (const o of slot.options) expect(EXERCISES[o.exerciseId], o.exerciseId).toBeDefined();
  });
  it('inget lyft går över huvudet (takhöjd ca 2 m)', () => {
    const lifts = L.slots.flatMap((sl) => sl.options.map((o) => EXERCISES[o.exerciseId]));
    for (const e of lifts) expect(e.name, e.id).not.toMatch(/press|stöt|jerk|thruster|overhead|ryck(?!drag|ning)/i);
    for (const e of lifts.filter((x) => x.id.match(/clean|pull|squat/))) {
      if (e.id.match(/clean|snatchpull/)) expect(e.note, e.id).toMatch(/över huvudet|axlarna|bröstet|axeln/);
    }
  });
  it('superset-paret ligger intill varandra och passlängden är rimlig', () => {
    expect(L.superset).toEqual([['post', 'core']]);
    const names = L.slots.map((x) => x.slot);
    expect(names.indexOf('core') - names.indexOf('post')).toBe(1);
    expect(estimateMinutes(L)).toBeGreaterThanOrEqual(35);
    expect(estimateMinutes(L)).toBeLessThanOrEqual(50);
  });
});

describe('extrapass: dagligt bålpass', () => {
  const K = EXTRA_DAYS.find((d) => d.id === 'K')!;
  const spec = CORE_FLOWS[0];
  it('är ett tidsstyrt flöde utan styrkedel, och ingår inte i rotationen', () => {
    expect(K.extra).toBe(true);
    expect(K.slots).toHaveLength(0);
    expect(K.finisher).toBe('flow');
    expect(hiitPool('K')).toBe(CORE_FLOWS);
    expect(CORE_FLOWS).toHaveLength(1);
    expect(hiitPool('M')).toBe(FLOWS);
  });
  it('har föreskrivna övningar, set och uppskattade tider per set', () => {
    if (spec.kind !== 'flow') throw new Error('flöde väntat');
    const steps = expandFlow(spec.steps);
    expect(steps.map((x) => [x.title, x.sec])).toEqual([
      // varv 1
      ['Plankan · set 1 av 2', 60],
      ['Diagonallyft · set 1 av 2', 45],
      ['Pilates simning nivå 3 · set 1 av 3', 40],
      ['Höftlyft nivå 2 · set 1 av 2', 40],
      ['Liggande dead bug · set 1 av 2', 40],
      // varv 2
      ['Plankan · set 2 av 2', 60],
      ['Diagonallyft · set 2 av 2', 45],
      ['Pilates simning nivå 3 · set 2 av 3', 40],
      ['Höftlyft nivå 2 · set 2 av 2', 40],
      ['Liggande dead bug · set 2 av 2', 40],
      // varv 3, bara simning
      ['Pilates simning nivå 3 · set 3 av 3', 40],
    ]);
    for (const x of steps) expect(x.cue.length).toBeGreaterThan(10);
  });
  it('samma övning kommer aldrig två gånger i rad, och alla övningar tas innan en upprepas', () => {
    if (spec.kind !== 'flow') throw new Error('flöde väntat');
    const names = expandFlow(spec.steps).map((x) => x.title.split(' · ')[0]);
    names.forEach((n, i) => {
      if (i > 0) expect(n, `steg ${i + 1}`).not.toBe(names[i - 1]);
    });
    // inom ett varv (fem steg i taget) är alla övningar olika
    expect(new Set(names.slice(0, 5)).size).toBe(5);
    expect(new Set(names.slice(5, 10)).size).toBe(5);
  });
  it('tar ca 9 min inklusive 5 s paus mellan seten', () => {
    if (spec.kind !== 'flow') throw new Error('flöde väntat');
    expect(flowSeconds(spec.steps)).toBe(490 + 10 * 5);
    expect(estimateMinutes(K)).toBe(9);
    const plan = buildFlowPlan(spec.steps);
    expect(plan.totalMs).toBe(5000 + 540 * 1000);
    expect(plan.segments.filter((x) => x.kind === 'rest')).toHaveLength(10);
  });
});

describe('flamman: klarade veckor av de tre senaste', () => {
  const mon = new Date(2026, 11, 21, 10).getTime(); // måndag v.52
  const day = 86400000;
  const fullWeek = (start: number) => [0, 1, 2].map((i) => ({ startedAt: start + i * day, dayId: 'A' })).concat([3, 4, 5].map((i) => ({ startedAt: start + i * day, dayId: 'M' })));
  it('räknar 0–3 klarade veckor', () => {
    expect(recentWeeksDone([], mon + day)).toBe(0);
    const w1 = fullWeek(mon - 7 * day);
    expect(recentWeeksDone(w1, mon + day)).toBe(1);
    const w2 = [...w1, ...fullWeek(mon - 14 * day)];
    expect(recentWeeksDone(w2, mon + day)).toBe(2);
    const w3 = [...w2, ...fullWeek(mon - 21 * day)];
    expect(recentWeeksDone(w3, mon + day)).toBe(3);
  });
  it('innevarande vecka räknas först när den är klar, och en pågående vecka sänker inget', () => {
    const past = [...fullWeek(mon - 7 * day), ...fullWeek(mon - 14 * day), ...fullWeek(mon - 21 * day)];
    expect(recentWeeksDone(past, mon + day)).toBe(3);
    // pågående vecka med ett pass ändrar ingenting
    expect(recentWeeksDone([...past, { startedAt: mon, dayId: 'A' }], mon + day)).toBe(3);
    // klar innevarande vecka tränger ut den äldsta: fortfarande 3
    expect(recentWeeksDone([...past, ...fullWeek(mon)], mon + 5 * day)).toBe(3);
    // luckor räknas inte: bara äldsta + innevarande klara
    expect(recentWeeksDone([...fullWeek(mon - 14 * day), ...fullWeek(mon)], mon + 5 * day)).toBe(2);
  });
});

describe('startsidans statistik', () => {
  const mon = new Date(2026, 11, 14, 10).getTime(); // måndag v.51
  const day = 86400000;
  it('sessionMinutes kapar glömda pass och ignorerar pass utan slut', () => {
    expect(sessionMinutes({ startedAt: 0, endedAt: 45 * 60000 })).toBe(45);
    expect(sessionMinutes({ startedAt: 0, endedAt: 10 * 3600000 })).toBe(180);
    expect(sessionMinutes({ startedAt: 0 })).toBe(0);
  });
  it('sessionVolume summerar bara avklarade set med vikt', () => {
    const v = sessionVolume({
      strength: [
        { sets: [{ weight: 100, reps: 5, done: true }, { weight: 100, reps: 5, done: false }, { weight: null, reps: 10, done: true }] },
        { sets: [{ weight: 20, reps: 10, done: true }] },
      ],
    });
    expect(v).toBe(700);
  });
  it('weeklyCounts ger åtta veckor, äldst först, sista är innevarande', () => {
    const w = weeklyCounts([{ startedAt: mon }, { startedAt: mon + day }, { startedAt: mon - 7 * day }], mon + 2 * day, 8);
    expect(w).toHaveLength(8);
    expect(w[7].count).toBe(2);
    expect(w[6].count).toBe(1);
    expect(w[0].count).toBe(0);
  });
  it('isoWeek och monthCount', () => {
    expect(isoWeek(mon)).toBe(51);
    expect(isoWeek(new Date(2026, 0, 1).getTime())).toBe(1);
    expect(monthCount([{ startedAt: mon }, { startedAt: mon - 20 * day }], mon)).toBe(1);
  });
});

describe('coachröst', () => {
  it('scripts/voice-manifest.json är i takt med koden', () => {
    expect(manifestFile).toEqual(voiceManifest());
  });
  it('alla klipp som flödesplanerna ber om finns i manifestet', () => {
    const have = new Set(voiceManifest().map((c) => c.id));
    for (const spec of [...FLOWS, ...CORE_FLOWS, ...SHOULDER_FLOWS]) {
      if (spec.kind !== 'flow') continue;
      const p = buildFlowPlan(spec.steps);
      for (const e of p.events) for (const id of e.say ?? []) expect(have.has(id), `${spec.name}: ${id}`).toBe(true);
    }
  });
  it('engelska övningsnamn sägs på engelska, svenska på svenska', () => {
    expect(clipsForTitle('Liggande dead bug · set 1 av 2').map((c) => [c.text, c.lang])).toEqual([
      ['Dead bug.', 'en'],
      ['Set ett av två.', 'sv'],
    ]);
    expect(clipsForTitle('Sleeper stretch · vänster')[0]).toMatchObject({ lang: 'en', text: 'Sleeper stretch.' });
    expect(clipsForTitle('Duva (liggande) · höger').map((c) => c.id)).toEqual(['n-duva-liggande', 'side-right']);
  });
  it('flödet säger nästa övning vid pausen, byt sida på andra sidan och halvvägs', () => {
    const p = buildFlowPlan([
      { name: 'Duva (liggande)', sec: 60, cue: '', perSide: true },
      { name: 'Slutvila', sec: 30, cue: '' },
    ]);
    const says = p.events.filter((e) => e.say).map((e) => e.say);
    expect(says[0]).toEqual(['ready', 'first', 'n-duva-liggande', 'side-left']);
    expect(says).toContainEqual(['switch-side']);
    expect(says).toContainEqual(['next', 'n-slutvila']);
    expect(says).toContainEqual(['half']);
    expect(says.at(-1)).toEqual(['done']);
  });
});

import { flowJump } from '../src/logic/timerPlan';
import { backupDue, bestE1rm, e1rm, exerciseHistory, sessionRecords, warmupSets } from '../src/logic/records';

describe('hopp i flöden', () => {
  const steps = [
    { name: 'Ett', cue: '', sec: 30 },
    { name: 'Två', cue: '', sec: 30 },
    { name: 'Tre', cue: '', sec: 30 },
  ];
  // Nedräkning 0–5, Ett 5–35, paus 35–40, Två 40–70, paus 70–75, Tre 75–105
  const plan = buildFlowPlan(steps, 5, 5);

  it('framåt: hoppar över väntan, sedan till nästa stegs paus, och till slutet från sista steget', () => {
    expect(plan.totalMs).toBe(105000);
    expect(flowJump(plan, 2000, 1)).toBe(5000);
    expect(flowJump(plan, 10000, 1)).toBe(35000);
    expect(flowJump(plan, 37000, 1)).toBe(40000);
    expect(flowJump(plan, 50000, 1)).toBe(70000);
    expect(flowJump(plan, 80000, 1)).toBe(105000);
  });
  it('bakåt: börjar om steget efter 3 s, annars föregående steg', () => {
    expect(flowJump(plan, 50000, -1)).toBe(40000);
    expect(flowJump(plan, 41000, -1)).toBe(5000);
    expect(flowJump(plan, 37000, -1)).toBe(5000);
    expect(flowJump(plan, 72000, -1)).toBe(35000);
    expect(flowJump(plan, 6000, -1)).toBe(5000);
    expect(flowJump(plan, 2000, -1)).toBe(0);
  });

  describe('TimerEngine.seek', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    it('flyttar klockan, spelar bara signaler från målet och framåt, och fungerar under paus', () => {
      const played: SoundId[] = [];
      const eng = new TimerEngine((s) => played.push(s));
      let finished = false;
      eng.onFinish = () => (finished = true);
      eng.start(plan);
      vi.advanceTimersByTime(1000);
      eng.seek(40000);
      expect(eng.elapsed()).toBe(40000);
      vi.advanceTimersByTime(300);
      // Bara stegsignalen vid 40 s, inget av det som låg före
      expect(played).toEqual(['step']);
      eng.pause();
      eng.seek(75000);
      vi.advanceTimersByTime(5000);
      expect(eng.elapsed()).toBe(75000);
      expect(played).toEqual(['step']);
      eng.resume();
      vi.advanceTimersByTime(300);
      expect(played).toEqual(['step', 'step']);
      eng.seek(plan.totalMs);
      vi.advanceTimersByTime(500);
      expect(played[played.length - 1]).toBe('final');
      expect(finished).toBe(true);
    });
  });
});

describe('utveckling och rekord', () => {
  const bench = EXERCISES.bench;
  const ringrow = EXERCISES.ringrow;
  const ses = (id: number, at: number, exerciseId: string, sets: SetLog[]) => ({ id, startedAt: at, strength: [{ exerciseId, sets }] });
  const lookup = (id: string) => EXERCISES[id];

  it('historiken tar högsta vikt och bästa reps på den vikten, äldst först, och hoppar över pass utan klara set', () => {
    const h = exerciseHistory(bench, [
      ses(2, 200, 'bench', [...mk(60, [5, 4]), ...mk(55, [8])]),
      ses(1, 100, 'bench', mk(55, [5, 5, 5])),
      ses(3, 300, 'bench', mk(60, [5], false)),
    ]);
    expect(h.map((p) => [p.at, p.weight, p.bestReps])).toEqual([
      [100, 55, 5],
      [200, 60, 5],
    ]);
  });
  it('viktrekord, reprekord på samma toppvikt, och inget rekord första gången', () => {
    const s1 = ses(1, 100, 'bench', mk(55, [5, 5, 5]));
    const s2 = ses(2, 200, 'bench', mk(60, [4, 4, 3]));
    const s3 = ses(3, 300, 'bench', mk(60, [5, 4, 4]));
    const s4 = ses(4, 400, 'bench', mk(57.5, [5, 5, 5]));
    expect(sessionRecords(s1, [s1], lookup)).toEqual([]);
    expect(sessionRecords(s2, [s1, s2, s3], lookup)).toEqual([{ exerciseId: 'bench', kind: 'weight', value: 60, prev: 55 }]);
    expect(sessionRecords(s3, [s3, s2, s1], lookup)).toEqual([{ exerciseId: 'bench', kind: 'reps', value: 5, prev: 4, atWeight: 60 }]);
    expect(sessionRecords(s4, [s1, s2, s3, s4], lookup)).toEqual([]);
  });
  it('kroppsvikt: bästa set räknas', () => {
    const a = ses(1, 100, 'ringrow', mk(null, [8, 8, 7]));
    const b = ses(2, 200, 'ringrow', mk(null, [10, 8, 8]));
    expect(exerciseHistory(ringrow, [a, b]).map((p) => p.value)).toEqual([8, 10]);
    expect(sessionRecords(b, [a, b], lookup)).toEqual([{ exerciseId: 'ringrow', kind: 'reps', value: 10, prev: 8 }]);
  });
  it('beräknat max följer Epley och ges inte över 10 reps', () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(60, 5)).toBeCloseTo(70, 5);
    expect(e1rm(60, 12)).toBeNull();
    expect(bestE1rm(exerciseHistory(bench, [ses(1, 100, 'bench', mk(60, [5, 5])), ses(2, 200, 'bench', mk(62.5, [3]))]))).toBe(70);
  });
  it('uppvärmningsset: stång, halva och tre fjärdedelar, inga för lätta vikter', () => {
    expect(warmupSets(80, 20)).toEqual([
      { weight: 20, reps: 8 },
      { weight: 40, reps: 5 },
      { weight: 60, reps: 3 },
    ]);
    expect(warmupSets(35, 20)).toEqual([]);
    expect(warmupSets(40, 20)).toEqual([
      { weight: 20, reps: 8 },
      { weight: 30, reps: 3 },
    ]);
    for (const w of [40, 52.5, 67.5, 100, 142.5]) {
      const ws = warmupSets(w, 20);
      ws.forEach((x, i) => {
        expect(x.weight).toBeLessThan(w);
        expect(x.weight % 2.5).toBe(0);
        if (i) expect(x.weight).toBeGreaterThan(ws[i - 1].weight);
      });
    }
  });
  it('påminnelse om säkerhetskopia', () => {
    const day = 86400000;
    const ten = Array.from({ length: 10 }, (_, i) => ({ startedAt: i * day }));
    expect(backupDue(ten.slice(0, 9), null, 20 * day)).toBe(false);
    expect(backupDue(ten, null, 20 * day)).toBe(true);
    expect(backupDue(ten, 9.5 * day, 45 * day)).toBe(false); // inget nytt pass sedan exporten
    expect(backupDue([...ten, { startedAt: 12 * day }], 9.5 * day, 30 * day)).toBe(false);
    expect(backupDue([...ten, { startedAt: 12 * day }], 9.5 * day, 45 * day)).toBe(true);
  });
});
