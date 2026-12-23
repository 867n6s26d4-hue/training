import type { FlowStep, HiitSpec } from '../types';
import { MIDWAY, clipIds } from './voice';

export type SoundId = 'tick' | 'go' | 'rest' | 'warn' | 'final' | 'step' | 'none';
export interface TimerEvent {
  at: number;
  sound: SoundId;
  /** Röstklipp (id) som sägs i ordning ovanpå signalen. Används av flödespass. */
  say?: string[];
}
export type SegmentKind = 'leadin' | 'work' | 'rest' | 'minute' | 'amrap' | 'fortime' | 'flow';
export interface Segment {
  start: number;
  end: number;
  kind: SegmentKind;
  title: string;
  /** Liten text ovanför klockan, t.ex. "Steg 3 av 22" */
  label?: string;
  detail?: string;
  /** Rader att visa som lista (AMRAP, På tid) */
  lines?: string[];
  next?: string;
  /** Streckfigur (nyckel) och om den ska speglas, för rörlighetssteg */
  pose?: string;
  mirror?: boolean;
}
export interface Plan {
  kind: 'rest' | 'emom' | 'e2mom' | 'intervals' | 'amrap' | 'fortime' | 'flow';
  totalMs: number;
  events: TimerEvent[];
  segments: Segment[];
}

/** Nedräkning: tick 3, 2, 1 sekund före `boundary` */
function ticksBefore(boundary: number, minStart: number): TimerEvent[] {
  const out: TimerEvent[] = [];
  for (const s of [3000, 2000, 1000]) {
    const at = boundary - s;
    if (at > minStart) out.push({ at, sound: 'tick' });
  }
  return out;
}

function sortEvents(e: TimerEvent[]): TimerEvent[] {
  return e.sort((a, b) => a.at - b.at);
}

export function buildRestPlan(seconds: number): Plan {
  const total = Math.max(1, seconds) * 1000;
  const events: TimerEvent[] = [];
  if (seconds >= 6) events.push(...ticksBefore(total, 0));
  events.push({ at: total, sound: 'go' });
  return {
    kind: 'rest',
    totalMs: total,
    events: sortEvents(events),
    segments: [{ start: 0, end: total, kind: 'rest', title: 'Vila' }],
  };
}

export function buildEmomPlan(minutes: number, items: string[], leadInSec = 5): Plan {
  const L = leadInSec * 1000;
  const total = L + minutes * 60000;
  const segments: Segment[] = [];
  const events: TimerEvent[] = [];
  if (L > 0) {
    segments.push({ start: 0, end: L, kind: 'leadin', title: 'Gör dig redo', next: items[0] });
    events.push(...ticksBefore(L, 0));
  }
  events.push({ at: L, sound: 'go' });
  for (let i = 0; i < minutes; i++) {
    const start = L + i * 60000;
    segments.push({
      start,
      end: start + 60000,
      kind: 'minute',
      title: items[i % items.length],
      detail: `Minut ${i + 1} av ${minutes}`,
      next: i + 1 < minutes ? items[(i + 1) % items.length] : 'Klart',
    });
    if (i >= 1) {
      events.push(...ticksBefore(start, L));
      events.push({ at: start, sound: 'go' });
    }
  }
  events.push(...ticksBefore(total, L));
  events.push({ at: total, sound: 'final' });
  return { kind: 'emom', totalMs: total, events: sortEvents(events), segments };
}

export function buildIntervalPlan(
  workSec: number,
  restSec: number,
  rounds: number,
  items: string[],
  leadInSec = 5,
): Plan {
  const L = leadInSec * 1000;
  const segments: Segment[] = [];
  const events: TimerEvent[] = [];
  const seq: { kind: 'work' | 'rest'; title: string; detail: string; dur: number; next: string }[] = [];
  for (let r = 0; r < rounds; r++) {
    for (let j = 0; j < items.length; j++) {
      const last = r === rounds - 1 && j === items.length - 1;
      seq.push({
        kind: 'work',
        title: items[j],
        detail: `Varv ${r + 1} av ${rounds} · övning ${j + 1} av ${items.length}`,
        dur: workSec * 1000,
        next: last ? 'Klart' : restSec > 0 ? 'Vila' : items[(j + 1) % items.length],
      });
      if (!last && restSec > 0) {
        seq.push({
          kind: 'rest',
          title: 'Vila',
          detail: `Varv ${r + 1} av ${rounds}`,
          dur: restSec * 1000,
          next: items[(j + 1) % items.length],
        });
      }
    }
  }
  if (L > 0) {
    segments.push({ start: 0, end: L, kind: 'leadin', title: 'Gör dig redo', next: items[0] });
    events.push(...ticksBefore(L, 0));
  }
  let t = L;
  seq.forEach((s, i) => {
    segments.push({ start: t, end: t + s.dur, kind: s.kind, title: s.title, detail: s.detail, next: s.next });
    if (i > 0) events.push(...ticksBefore(t, t - seq[i - 1].dur));
    events.push({ at: t, sound: s.kind === 'work' ? 'go' : 'rest' });
    t += s.dur;
  });
  events.push(...ticksBefore(t, t - seq[seq.length - 1].dur));
  events.push({ at: t, sound: 'final' });
  return { kind: 'intervals', totalMs: t, events: sortEvents(events), segments };
}

export function buildAmrapPlan(minutes: number, items: string[], leadInSec = 5): Plan {
  const L = leadInSec * 1000;
  const dur = minutes * 60000;
  const total = L + dur;
  const segments: Segment[] = [];
  const events: TimerEvent[] = [];
  if (L > 0) {
    segments.push({ start: 0, end: L, kind: 'leadin', title: 'Gör dig redo', next: items[0] });
    events.push(...ticksBefore(L, 0));
  }
  events.push({ at: L, sound: 'go' });
  segments.push({
    start: L,
    end: total,
    kind: 'amrap',
    title: 'Så många varv som möjligt',
    lines: items,
    next: 'Klart',
  });
  if (minutes >= 6) events.push({ at: L + dur / 2, sound: 'warn' });
  if (minutes >= 3) events.push({ at: total - 60000, sound: 'warn' });
  events.push(...ticksBefore(total, L));
  events.push({ at: total, sound: 'final' });
  return { kind: 'amrap', totalMs: total, events: sortEvents(events), segments };
}

/** Varannan minut: ett block per två minuter, raderna roterar */
export function buildE2momPlan(minutes: number, items: string[], leadInSec = 5): Plan {
  const L = leadInSec * 1000;
  const blocks = Math.max(1, Math.floor(minutes / 2));
  const total = L + blocks * 120000;
  const segments: Segment[] = [];
  const events: TimerEvent[] = [];
  if (L > 0) {
    segments.push({ start: 0, end: L, kind: 'leadin', title: 'Gör dig redo', next: items[0] });
    events.push(...ticksBefore(L, 0));
  }
  events.push({ at: L, sound: 'go' });
  for (let i = 0; i < blocks; i++) {
    const start = L + i * 120000;
    segments.push({
      start,
      end: start + 120000,
      kind: 'minute',
      title: items[i % items.length],
      detail: `Block ${i + 1} av ${blocks} · vila resten av de två minuterna`,
      next: i + 1 < blocks ? items[(i + 1) % items.length] : 'Klart',
    });
    if (i >= 1) {
      events.push(...ticksBefore(start, start - 120000));
      events.push({ at: start, sound: 'go' });
    }
  }
  events.push(...ticksBefore(total, total - 120000));
  events.push({ at: total, sound: 'final' });
  return { kind: 'e2mom', totalMs: total, events: sortEvents(events), segments };
}

/** På tid: klockan går upp till tidsgränsen. Passet avslutas av användaren när allt är gjort. */
export function buildFortimePlan(capMinutes: number, items: string[], name = 'På tid', leadInSec = 5): Plan {
  const L = leadInSec * 1000;
  const dur = capMinutes * 60000;
  const total = L + dur;
  const segments: Segment[] = [];
  const events: TimerEvent[] = [];
  if (L > 0) {
    segments.push({ start: 0, end: L, kind: 'leadin', title: 'Gör dig redo', next: name });
    events.push(...ticksBefore(L, 0));
  }
  events.push({ at: L, sound: 'go' });
  segments.push({
    start: L,
    end: total,
    kind: 'fortime',
    title: name,
    detail: `Tidsgräns ${capMinutes} min`,
    lines: items,
    next: 'Klart',
  });
  if (capMinutes >= 6) events.push({ at: L + dur / 2, sound: 'warn' });
  if (capMinutes >= 3) events.push({ at: total - 60000, sound: 'warn' });
  events.push(...ticksBefore(total, L));
  events.push({ at: total, sound: 'final' });
  return { kind: 'fortime', totalMs: total, events: sortEvents(events), segments };
}

/** Steg med per-sida-steg uppdelade i vänster och höger */
export function expandFlow(steps: FlowStep[]): { title: string; cue: string; sec: number; pose?: string; mirror?: boolean }[] {
  return steps.flatMap((s) =>
    s.perSide
      ? [
          { title: `${s.name} · vänster`, cue: s.cue, sec: s.sec, pose: s.pose },
          { title: `${s.name} · höger`, cue: s.cue, sec: s.sec, pose: s.pose, mirror: true },
        ]
      : [{ title: s.name, cue: s.cue, sec: s.sec, pose: s.pose }],
  );
}

/** Tid för att byta ställning mellan två flödessteg */
export const FLOW_TRANSITION_SEC = 5;

export function flowSeconds(steps: FlowStep[], transitionSec = FLOW_TRANSITION_SEC): number {
  const flat = expandFlow(steps);
  return flat.reduce((n, x) => n + x.sec, 0) + Math.max(0, flat.length - 1) * transitionSec;
}

/**
 * Rörlighetsflöde: steg av olika längd, med några sekunders paus ("Byt ställning") emellan.
 * Ljud: kort pip 5 s före stegets slut, mjuk ton när pausen börjar, tvåtonssignal ('step') när nästa steg startar.
 */
export function buildFlowPlan(steps: FlowStep[], leadInSec = 5, transitionSec = FLOW_TRANSITION_SEC): Plan {
  const L = leadInSec * 1000;
  const flat = expandFlow(steps);
  const segments: Segment[] = [];
  const events: TimerEvent[] = [];
  if (L > 0) {
    segments.push({ start: 0, end: L, kind: 'leadin', title: 'Gör dig redo', next: flat[0]?.title, pose: flat[0]?.pose, mirror: flat[0]?.mirror });
    events.push(...ticksBefore(L, 0));
    if (flat[0]) events.push({ at: 0, sound: 'none', say: ['ready', 'first', ...clipIds(flat[0].title)] });
  }
  let t = L;
  flat.forEach((x, i) => {
    // Kort paus innan varje steg utom det första, så man hinner byta ställning
    if (i > 0 && transitionSec > 0) {
      segments.push({
        start: t,
        end: t + transitionSec * 1000,
        kind: 'rest',
        label: 'Byt ställning',
        title: x.title,
        detail: x.cue,
        pose: x.pose,
        mirror: x.mirror,
      });
      const prev = flat[i - 1].title;
      const secondSide = prev.endsWith(' · vänster') && x.title.endsWith(' · höger');
      events.push({ at: t, sound: 'rest', say: secondSide ? ['switch-side'] : ['next', ...clipIds(x.title)] });
      t += transitionSec * 1000;
    }
    segments.push({
      start: t,
      end: t + x.sec * 1000,
      kind: 'flow',
      label: `Steg ${i + 1} av ${flat.length}`,
      title: x.title,
      detail: x.cue,
      pose: x.pose,
      mirror: x.mirror,
      next: i + 1 < flat.length ? flat[i + 1].title : 'Klart',
    });
    events.push({ at: t, sound: 'step' });
    // Kort pip när 5 s återstår, så man hinner förbereda bytet (hoppas över för mycket korta steg)
    if (x.sec >= 10) events.push({ at: t + x.sec * 1000 - 5000, sound: 'tick', say: ['five'] });
    if (x.sec >= 40) events.push({ at: t + (x.sec * 1000) / 2, sound: 'none', say: [MIDWAY[i % MIDWAY.length]] });
    t += x.sec * 1000;
  });
  events.push({ at: t, sound: 'final', say: ['done'] });
  return { kind: 'flow', totalMs: t, events: sortEvents(events), segments };
}

/**
 * Mål (ms) för att hoppa ett steg framåt eller bakåt i ett flöde.
 * Framåt: under nedräkning eller "Byt ställning" startar steget direkt. Under ett steg: till nästa stegs
 * "Byt ställning", så att namnet hinner sägas. Från sista steget: till slutet.
 * Bakåt: börjar om steget om det pågått mer än 3 s, annars till föregående steg.
 */
export function flowJump(plan: Plan, elapsedMs: number, dir: 1 | -1): number {
  const segs = plan.segments;
  const flows = segs.map((s, i) => ({ s, i })).filter((x) => x.s.kind === 'flow');
  if (!flows.length) return elapsedMs;
  // Ankare: där ett steg "börjar" för den som hoppar dit (pausen före steget om den finns)
  const anchor = (k: number): number => {
    const { s, i } = flows[k];
    const before = segs[i - 1];
    return before && before.kind === 'rest' ? before.start : s.start;
  };
  const e = Math.min(plan.totalMs, Math.max(0, elapsedMs));
  // Steget som pågår, eller det som pausen/nedräkningen leder fram till
  let k = flows.findIndex((x) => e < x.s.end);
  if (k < 0) k = flows.length - 1;
  const cur = flows[k].s;
  const inStep = e >= cur.start;
  if (dir === 1) {
    if (!inStep) return cur.start; // hoppa över väntan
    return k + 1 < flows.length ? anchor(k + 1) : plan.totalMs;
  }
  if (inStep && e - cur.start > 3000) return cur.start;
  return k > 0 ? anchor(k - 1) : inStep ? cur.start : 0;
}

export function buildHiitPlan(spec: HiitSpec, leadInSec = 5): Plan {
  switch (spec.kind) {
    case 'emom':
      return buildEmomPlan(spec.minutes, spec.items, leadInSec);
    case 'intervals':
      return buildIntervalPlan(spec.workSec, spec.restSec, spec.rounds, spec.items, leadInSec);
    case 'amrap':
      return buildAmrapPlan(spec.minutes, spec.items, leadInSec);
    case 'e2mom':
      return buildE2momPlan(spec.minutes, spec.items, leadInSec);
    case 'flow':
      return buildFlowPlan(spec.steps, leadInSec);
    case 'fortime':
      return buildFortimePlan(spec.capMinutes, spec.items, spec.name, leadInSec);
  }
}

export interface PlanState {
  done: boolean;
  segIndex: number;
  segment: Segment;
  segRemainingMs: number;
  totalRemainingMs: number;
  /** 0..1 över hela planen */
  progress: number;
}

export function stateAt(plan: Plan, elapsedMs: number): PlanState {
  const e = Math.max(0, elapsedMs);
  const done = e >= plan.totalMs;
  let idx = plan.segments.findIndex((s) => e >= s.start && e < s.end);
  if (idx < 0) idx = plan.segments.length - 1;
  const seg = plan.segments[idx];
  return {
    done,
    segIndex: idx,
    segment: seg,
    segRemainingMs: Math.max(0, seg.end - e),
    totalRemainingMs: Math.max(0, plan.totalMs - e),
    progress: Math.min(1, e / plan.totalMs),
  };
}

export function fmtClock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

/** Uppräknande klocka (avrundas nedåt) */
export function fmtElapsed(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
