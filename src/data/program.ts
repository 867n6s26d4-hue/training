import { METCONS } from './metcons';
import { CORE_FLOWS, EXTRA_EXERCISES, FLOWS, CORE_SLOTS, SHOULDER_FLOWS, SHOULDER_SLOTS } from './extras';
import { LIFT_EXERCISES, LIFT_PAIRS, LIFT_SLOTS } from './lifting';
import { flowSeconds } from '../logic/timerPlan';
import type { DayDef, DayId, ExerciseDef, HiitSpec, SlotDef, StrengthItem } from '../types';

export const EXERCISES: Record<string, ExerciseDef> = {
  ...EXTRA_EXERCISES,
  ...LIFT_EXERCISES,
  // Baslyft
  squat: { id: 'squat', name: 'Knäböj', note: 'Frontböj (clean till axlarna) eller bakböj', kind: 'barbell' },
  dbsquat: {
    id: 'dbsquat',
    name: 'Hantelknäböj',
    note: 'En hantel per axel, eller hantlar hållna vid axlarna. Vikt per hantel',
    kind: 'dumbbell',
  },
  bench: { id: 'bench', name: 'Bänkpress', note: 'Skivstång. Utan spotter: kör hantelpress', kind: 'barbell' },
  dbbench: { id: 'dbbench', name: 'Hantelbänkpress', note: 'Vikt per hantel', kind: 'dumbbell' },
  deadlift: { id: 'deadlift', name: 'Marklyft', note: 'Skivstång från golv, neutral rygg', kind: 'barbell' },
  sumo: { id: 'sumo', name: 'Sumomarklyft', note: 'Bred stans, tårna utåt, skivstång från golv', kind: 'barbell' },
  chins: {
    id: 'chins',
    name: 'Chins',
    note: 'Mål 3–6 reps per set. Minus = bandassistans, plus = extra vikt',
    kind: 'weighted-bodyweight',
  },
  supchins: {
    id: 'supchins',
    name: 'Chins underhandsgrepp',
    note: 'Handflatorna mot dig. Minus = bandassistans, plus = extra vikt',
    kind: 'weighted-bodyweight',
  },
  ringchins: {
    id: 'ringchins',
    name: 'Ringchins',
    note: 'Ringarna i stången, vrid handlederna utåt i toppen. Minus = band, plus = vikt',
    kind: 'weighted-bodyweight',
  },
  rdl: { id: 'rdl', name: 'Rumänskt marklyft', note: 'Skivstång, lätt böjda knän, rak rygg', kind: 'barbell' },
  singlerdl: {
    id: 'singlerdl',
    name: 'Enbens rumänskt marklyft',
    note: 'Hantlar, stöd med fingrarna mot något vid behov. Vikt per hantel',
    kind: 'dumbbell',
    repsSuffix: '/ben',
  },
  // Komplement: rygg
  ringrow: {
    id: 'ringrow',
    name: 'Ringrodd',
    note: 'Fötterna framför kroppen, svårare = mer horisontell',
    kind: 'bodyweight',
  },
  dbrow: { id: 'dbrow', name: 'Hantelrodd, en arm', note: 'Stöd mot bänken. Vikt per hantel', kind: 'dumbbell', repsSuffix: '/arm' },
  bandrow: { id: 'bandrow', name: 'Bandrodd', note: 'Bandet fäst i dörren. Skriv bandfärg', kind: 'bodyweight' },
  // Komplement: press
  inclinepress: {
    id: 'inclinepress',
    name: 'Lutande hantelpress',
    note: 'Bänken uppställd ca 30–45°. Vikt per hantel',
    kind: 'dumbbell',
  },
  floorpress: { id: 'floorpress', name: 'Hantelpress på golvet', note: 'Ligg på golvet, armbågar mot golvet. Vikt per hantel', kind: 'dumbbell' },
  ringpushup: { id: 'ringpushup', name: 'Armhävningar på ringar', note: 'Lägre ringar eller fötterna högre = svårare', kind: 'bodyweight' },
  // Komplement: ben
  bulgarian: {
    id: 'bulgarian',
    name: 'Bulgarisk utfallsböj',
    note: 'Hantlar, bakre foten på bänken. Vikt per hantel',
    kind: 'dumbbell',
    repsSuffix: '/ben',
  },
  lunge: { id: 'lunge', name: 'Baklänges utfall', note: 'Hantlar. Vikt per hantel', kind: 'dumbbell', repsSuffix: '/ben' },
  stepup: { id: 'stepup', name: 'Step-up på bänk', note: 'Hantlar, tryck med främre benet. Vikt per hantel', kind: 'dumbbell', repsSuffix: '/ben' },
  // Komplement: triceps
  dips: { id: 'dips', name: 'Dips', note: 'Ringar eller bänkdips', kind: 'bodyweight' },
  bandpushdown: { id: 'bandpushdown', name: 'Triceps-pushdown med band', note: 'Bandet fäst högt i dörren. Skriv bandfärg', kind: 'bodyweight' },
  skull: { id: 'skull', name: 'Liggande tricepspress', note: 'Hantlar, liggande på bänken. Vikt per hantel', kind: 'dumbbell' },
};

const w = (inc: number) => ({ kind: 'weight', inc }) as const;
const reps = { kind: 'reps' } as const;

function item(
  exerciseId: string,
  sets: number,
  repsMin: number,
  repsMax: number,
  restSec: number,
  progression: StrengthItem['progression'],
  targetLabel?: string,
): StrengthItem {
  return { exerciseId, sets, repsMin, repsMax, restSec, progression, targetLabel };
}

const chinItem = (id: string) => item(id, 4, 3, 6, 150, w(2.5), '4 × max');

const slotsA: SlotDef[] = [
  { slot: 'squat', role: 'main', options: [item('squat', 4, 5, 5, 150, w(5)), item('dbsquat', 4, 8, 8, 120, w(2.5))] },
  { slot: 'bench', role: 'main', options: [item('bench', 4, 5, 5, 150, w(2.5)), item('dbbench', 4, 6, 8, 150, w(2.5))] },
  {
    slot: 'row',
    role: 'accessory',
    options: [item('ringrow', 3, 8, 10, 90, reps), item('dbrow', 3, 8, 10, 90, w(2.5)), item('bandrow', 3, 12, 15, 90, reps)],
  },
];
const slotsB: SlotDef[] = [
  { slot: 'deadlift', role: 'main', options: [item('deadlift', 4, 5, 5, 150, w(5)), item('sumo', 4, 5, 5, 150, w(5))] },
  {
    slot: 'press',
    role: 'accessory',
    options: [item('inclinepress', 3, 8, 10, 120, w(2.5)), item('floorpress', 3, 8, 10, 120, w(2.5)), item('ringpushup', 3, 8, 12, 90, reps)],
  },
  {
    slot: 'legs',
    role: 'accessory',
    options: [item('bulgarian', 3, 8, 8, 90, w(2.5)), item('lunge', 3, 8, 8, 90, w(2.5)), item('stepup', 3, 8, 8, 90, w(2.5))],
  },
];
const slotsC: SlotDef[] = [
  { slot: 'chins', role: 'main', options: [chinItem('chins'), chinItem('supchins'), chinItem('ringchins')] },
  {
    slot: 'tri',
    role: 'accessory',
    options: [item('dips', 3, 8, 10, 90, reps), item('bandpushdown', 3, 12, 15, 90, reps), item('skull', 3, 10, 12, 90, w(2.5))],
  },
  { slot: 'rdl', role: 'main', options: [item('rdl', 3, 8, 8, 120, w(5)), item('singlerdl', 3, 8, 8, 120, w(2.5))] },
];

export const DAYS: DayDef[] = [
  {
    id: 'A',
    title: 'Ben + bröst + rygg',
    focus: 'Knäböj, bänkpress, rodd',
    warmup: 'Lätta set av knäböjen (t.ex. 2×5 med tom stång och 50 %), armcirklar, några bandrodd.',
    slots: slotsA,
    superset: [['bench', 'row']],
    finisher: 'hiit',
  },
  {
    id: 'B',
    title: 'Marklyft + ben + press',
    focus: 'Marklyft, press, enbensböj',
    warmup: 'Lätta set marklyft (tom stång, sedan 50 %), höftmobilitet, 10 gobletböj med lätt hantel.',
    slots: slotsB,
    superset: [['press', 'legs']],
    finisher: 'hiit',
  },
  {
    id: 'C',
    title: 'Drag + baksida lår + triceps',
    focus: 'Chins, rumänskt marklyft, triceps',
    warmup: 'Hänga i stången 2×20 s, 8 skulderblads-chins (scapula pull), lätta set rumänskt marklyft.',
    slots: slotsC,
    superset: [['chins', 'tri']],
    finisher: 'hiit',
  },
];

/** Extrapass utanför A → B → C-cykeln */
export const EXTRA_DAYS: DayDef[] = [
  {
    id: 'M',
    name: 'Rörlighet',
    extra: true,
    title: 'Rörlighet',
    focus: 'Höfter, bröstrygg, axlar och vader',
    warmup: '',
    slots: [],
    finisher: 'flow',
  },
  {
    id: 'S',
    name: 'Axlar',
    extra: true,
    title: 'Axlar och axelrörlighet',
    focus: 'Rotatorkuff, skulderblad och rörlighet på mage',
    warmup: 'Armcirklar, 10 bandspridningar och 5 katt–ko.',
    slots: SHOULDER_SLOTS,
    finisher: 'flow',
    strengthMin: 12,
  },
  {
    id: 'R',
    name: 'Core',
    extra: true,
    title: 'Core',
    focus: 'Planka, antirotation och häng',
    warmup: '5 katt–ko och några lugna dead bug.',
    slots: CORE_SLOTS,
    finisher: 'none',
    strengthMin: 13,
  },
  {
    id: 'L',
    name: 'Tyngdlyftning',
    extra: true,
    title: 'Tyngdlyftning',
    focus: 'Power clean, drag och frontböj. Inget över huvudet',
    warmup: 'Tom stång: 2×5 marklyft, 2×5 hang power clean och 5 hoppande axelryckningar. Höftöppnare och armcirklar.',
    slots: LIFT_SLOTS,
    superset: LIFT_PAIRS,
    finisher: 'none',
    strengthMin: 40,
  },
  {
    id: 'K',
    name: 'Dagligt bål',
    extra: true,
    title: 'Dagligt bålpass',
    focus: 'Fem bålövningar på tid, med fasta set och reps',
    warmup: '',
    slots: [],
    finisher: 'flow',
  },
];

/** Alla pass: rotationen A, B, C och extrapassen */
export const ALL_DAYS: DayDef[] = [...DAYS, ...EXTRA_DAYS];

export function getDay(id: DayId): DayDef {
  const d = ALL_DAYS.find((x) => x.id === id);
  if (!d) throw new Error('Okänt pass: ' + id);
  return d;
}

export function getExercise(id: string): ExerciseDef {
  const e = EXERCISES[id];
  if (!e) throw new Error('Okänd övning: ' + id);
  return e;
}

export function getSlot(dayId: DayId, slot: string): SlotDef {
  const s = getDay(dayId).slots.find((x) => x.slot === slot);
  if (!s) throw new Error(`Okänd plats: ${dayId}/${slot}`);
  return s;
}

/** Baslyft väljs efter block, komplement efter hur många pass av den här sorten som gjorts */
export function pickOption(slot: SlotDef, block: number, rotation: number): { item: StrengthItem; variant: number } {
  const n = slot.options.length;
  const variant = (slot.role === 'main' ? block : rotation) % n;
  return { item: slot.options[variant], variant };
}

const KIND_ORDER: HiitSpec['kind'][] = ['fortime', 'amrap', 'emom', 'e2mom', 'intervals'];

/**
 * HIIT-poolen för en passdag: hela banken minus pass som krockar med dagens baslyft.
 * Ordningen varvar format (på tid, AMRAP, EMOM, E2MOM, intervaller) så att två pass i rad sällan har samma format.
 */
export function hiitPool(dayId: DayId): HiitSpec[] {
  const finisher = getDay(dayId).finisher;
  if (finisher === 'none') return [];
  if (finisher === 'flow') return dayId === 'K' ? CORE_FLOWS : dayId === 'S' ? SHOULDER_FLOWS : FLOWS;
  const groups = KIND_ORDER.map((k) => METCONS.filter((m) => m.spec.kind === k && !m.avoid?.includes(dayId)).map((m) => m.spec));
  const out: HiitSpec[] = [];
  for (let i = 0; groups.some((g) => i < g.length); i++) for (const g of groups) if (i < g.length) out.push(g[i]);
  return out;
}

export function pickHiit(dayId: DayId, rotation: number): { spec: HiitSpec | undefined; variant: number } {
  const pool = hiitPool(dayId);
  if (!pool.length) return { spec: undefined, variant: 0 };
  const variant = rotation % pool.length;
  return { spec: pool[variant], variant };
}

/** Formatet och längden, t.ex. "AMRAP 12 min" */
export function hiitTitleFor(spec: HiitSpec): string {
  switch (spec.kind) {
    case 'emom':
      return `EMOM ${spec.minutes} min`;
    case 'e2mom':
      return `E2MOM ${spec.minutes} min`;
    case 'amrap':
      return `AMRAP ${spec.minutes} min`;
    case 'fortime':
      return `På tid · max ${spec.capMinutes} min`;
    case 'intervals':
      return `${spec.rounds} varv · ${spec.workSec}/${spec.restSec} s`;
    case 'flow':
      return `Flöde · ca ${Math.round(flowSeconds(spec.steps) / 60)} min`;
  }
}

/** Passets namn om det har ett, annars formatet */
export function hiitName(spec: HiitSpec): string {
  return spec.name ?? hiitTitleFor(spec);
}

/** Resultatet i klartext för historik och passvy, t.ex. "8:42" eller "7 varv" */
export function hiitResultText(log: { rounds?: number; timeSec?: number; capped?: boolean }): string {
  const parts: string[] = [];
  if (log.timeSec !== undefined) {
    parts.push(`${Math.floor(log.timeSec / 60)}:${String(Math.round(log.timeSec % 60)).padStart(2, '0')}`);
    if (log.capped) parts.push('(tidsgräns)');
  }
  if (log.rounds !== undefined) parts.push(`${log.rounds} varv`);
  return parts.join(' ');
}

/** Uppskattad längd i minuter. På tid räknas som ca 80 % av tidsgränsen */
export function hiitMinutes(h: HiitSpec): number {
  switch (h.kind) {
    case 'intervals':
      return (h.items.length * h.rounds * (h.workSec + h.restSec) - h.restSec) / 60;
    case 'fortime':
      return Math.round(h.capMinutes * 0.8);
    case 'flow':
      return flowSeconds(h.steps) / 60;
    default:
      return h.minutes;
  }
}

export function targetText(sets: number, repsMin: number, repsMax: number, label?: string, unit?: 'sek'): string {
  if (label) return label;
  const u = unit ? ' s' : '';
  return repsMin === repsMax ? `${sets} × ${repsMax}${u}` : `${sets} × ${repsMin}–${repsMax}${u}`;
}

export function restText(sec: number): string {
  if (sec >= 120 && sec % 60 === 30) return `${Math.floor(sec / 60)}–${Math.floor(sec / 60) + 1} min`;
  if (sec >= 120) return `${Math.round(sec / 60)} min`;
  return `${sec} s`;
}

/** Uppskattad passlängd i minuter: uppvärmning (3 min) + styrka (22 min om inget annat anges) + HIIT eller flöde */
export function estimateMinutes(day: DayDef, hiit?: HiitSpec): number {
  const warm = day.warmup ? 3 : 0;
  const strength = day.slots.length ? (day.strengthMin ?? 22) : 0;
  const spec = hiit ?? hiitPool(day.id)[0];
  return Math.round(warm + strength + (spec ? hiitMinutes(spec) : 0));
}
