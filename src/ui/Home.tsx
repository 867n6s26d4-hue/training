import { useState } from 'preact/hooks';
import type { Session, Settings } from '../types';
import { getDay, getExercise } from '../data/program';
import { STREAK_MOBILITY_GOAL, STREAK_TRAIN_GOAL, monthCount, recentWeeksDone, sessionMinutes, sessionVolume, streakStatus, streakWeeks, weekComplete, weekCounts, weekDays } from '../logic/stats';
import { useLive } from '../hooks';
import { db } from '../db';
import { GoalRing, WEEKDAYS } from './parts';
import { backupDue } from '../logic/records';
import type { DayId } from '../types';

interface Props {
  active: Session | undefined;
  done: Session[];
  next: DayId;
  deloadSuggested: boolean;
  settings: Settings;
  /** Öppnar passväljaren */
  onTrain: () => void;
  onResume: () => void;
  /** Kastar det pågående passet (utan att logga det) */
  onDiscardActive: () => void;
  onSetDeload: (on: boolean) => void;
  /** En ny version av appen är hämtad */
  updateReady: boolean;
  onUpdate: () => void;
  onOpenSettings: () => void;
  /** Öppnar Historik → Övningar */
  onOpenProgress: () => void;
}

const dateFmt = new Intl.DateTimeFormat('sv-SE', { weekday: 'long', day: 'numeric', month: 'long' });
const shortFmt = new Intl.DateTimeFormat('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const nf = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 1 });

function fmtDuration(min: number): { v: string; u: string } {
  if (min < 60) return { v: String(min), u: 'min' };
  const h = Math.floor(min / 60);
  const m = min % 60;
  return { v: `${h}:${String(m).padStart(2, '0')}`, u: 'tim' };
}

function fmtVolume(kg: number): { v: string; u: string } {
  if (kg >= 1000) return { v: nf.format(kg / 1000), u: 'ton' };
  return { v: String(kg), u: 'kg' };
}

function Tile({ label, v, u }: { label: string; v: string; u?: string }) {
  return (
    <div class="d-tile">
      <span class="d-tile-l">{label}</span>
      <b class="tnum">
        {v}
        {u && <small>{u}</small>}
      </b>
    </div>
  );
}

const FLAME_BODY = 'M12 2c1 3.500-1.500 5-3 7.200C7.600 11.300 7 12.700 7 14.500 7 17.500 9.200 20 12 20s5-2.500 5-5.500c0-1.800-.8-3.200-1.800-4.500-.3 1.400-1 2.200-2 2.500.6-3.800-.3-7.700-1.200-10.500z';
const FLAME_CORE = 'M12 19c-1.700 0-3-1.300-3-3 0-1.400 1.200-2.400 2-3.500.3 1 .9 1.500 1.600 1.700.4-.8.4-1.600.2-2.400 1.200 1 2.200 2.400 2.200 4.200 0 1.700-1.300 3-3 3z';

/** Flamman fylls underifrån i eldfärg: en tredjedel per klarad vecka av de tre senaste */
function BigFlame({ weeks }: { weeks: number }) {
  const k = Math.max(0, Math.min(3, weeks));
  const y = 20 - (18 * k) / 3; // flamman sträcker sig från y=2 till y=20
  return (
    <svg class="d2-flame" viewBox="0 0 24 24" role="img" aria-label={`${k} av de 3 senaste veckorna klarade`}>
      <defs>
        <linearGradient id="flame-fire" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color="#ff3d1f" />
          <stop offset="0.55" stop-color="#ff7a14" />
          <stop offset="1" stop-color="#ffc21a" />
        </linearGradient>
        <clipPath id="flame-fill">
          <rect x="0" y={y} width="24" height={24 - y} />
        </clipPath>
      </defs>
      <path d={FLAME_BODY} fill="rgba(16,21,10,0.2)" />
      <path d={FLAME_CORE} fill="rgba(16,21,10,0.12)" />
      {k > 0 && (
        <g clip-path="url(#flame-fill)">
          <path d={FLAME_BODY} fill="url(#flame-fire)" />
          <path d={FLAME_CORE} fill="#ffe27a" />
        </g>
      )}
      <path d={FLAME_BODY} fill="none" stroke="rgba(16,21,10,0.55)" stroke-width="0.6" stroke-linejoin="round" />
    </svg>
  );
}

function NeedRow({ label, kind, need }: { label: string; kind: 'train' | 'mob'; need: { done: number; goal: number; ok: boolean } }) {
  const met = need.done >= need.goal;
  return (
    <div class={'d2-need-row' + (met ? ' met' : !need.ok ? ' bad' : '')}>
      <span class="d2-need-l">
        <i class={'d2-shape ' + kind} aria-hidden="true" />
        {label}
      </span>
      <div class="d2-need-bar" role="img" aria-label={`${label}: ${need.done} av ${need.goal} dagar`}>
        {Array.from({ length: need.goal }, (_, i) => (
          <b key={i} class={i < need.done ? 'on' : ''} />
        ))}
      </div>
      <span class="d2-need-n tnum">
        {Math.min(need.done, need.goal)}/{need.goal}
      </span>
    </div>
  );
}

/** Startsidan: översikt och statistik, med Träna som väg vidare till passväljaren */
export function Home({ active, done: doneAll, next, deloadSuggested, settings, onTrain, onResume, onDiscardActive, onSetDeload, updateReady, onUpdate, onOpenSettings, onOpenProgress }: Props) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const now = Date.now();
  // Efter en nollställning räknas bara pass från och med den
  const done = settings.statsFrom ? doneAll.filter((s) => s.startedAt >= settings.statsFrom) : doneAll;
  const stateRows = useLive(() => db.exerciseState.toArray(), []);
  const days = weekDays(done, now);
  const streak = streakWeeks(done, now);
  const flameWeeks = recentWeeksDone(done, now, 3);
  const st = streakStatus(done, now);
  const ws = days[0].start;
  const thisWeek = done.filter((s) => s.startedAt >= ws);
  const weekMin = thisWeek.reduce((a, s) => a + sessionMinutes(s), 0);
  const weekVol = thisWeek.reduce((a, s) => a + sessionVolume(s), 0);
  const month = monthCount(done, now);
  const weeks = Array.from({ length: 6 }, (_, k) => {
    const start = new Date(ws);
    start.setDate(start.getDate() - 7 * (5 - k));
    return { start: start.getTime(), c: weekCounts(done, start.getTime()) };
  });
  const recent = [...done].sort((a, b) => b.startedAt - a.startedAt).slice(0, 3);
  const dur = fmtDuration(weekMin);
  const vol = fmtVolume(weekVol);

  const weights: { name: string; kg: number }[] = [];
  for (const r of stateRows ?? []) {
    if (!r.weight || r.weight <= 0) continue;
    try {
      weights.push({ name: getExercise(r.exerciseId).name, kg: r.weight });
    } catch {
      /* övning som inte längre finns */
    }
  }
  weights.sort((a, b) => b.kg - a.kg);
  const top = weights.slice(0, 4);

  const nextDay = getDay(next);
  const steps = Math.min(st.train.done, STREAK_TRAIN_GOAL) + Math.min(st.mobility.done, STREAK_MOBILITY_GOAL);
  const totalSteps = STREAK_TRAIN_GOAL + STREAK_MOBILITY_GOAL;
  const pct = Math.round((steps / totalSteps) * 100);
  const hour = new Date(now).getHours();
  const greeting = hour < 10 ? 'God morgon' : hour < 18 ? 'God dag' : 'God kväll';
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const missing = [st.train.left > 0 && plural(st.train.left, 'träningspass', 'träningspass'), st.mobility.left > 0 && plural(st.mobility.left, 'rörlighetspass', 'rörlighetspass')].filter(Boolean).join(' och ');
  const note = active
    ? 'Du har ett pass igång.'
    : st.complete
      ? 'Streaken är säkrad den här veckan.'
      : !st.achievable
        ? 'Streaken går inte att rädda den här veckan.'
        : `Kvar för streaken: ${missing}.`;

  return (
    <div class="screen home d2">
      <header class="d2-head">
        <div class="d2-top">
          <div>
            <h1>{greeting}</h1>
            <div class="d2-date">{cap(dateFmt.format(now))}</div>
          </div>
        </div>
        <div class="d2-streak">
          <BigFlame weeks={flameWeeks} />
          <div class="d2-streak-txt">
            <span>Din streak</span>
            <b>
              {streak} {streak === 1 ? 'vecka' : 'veckor'}
            </b>
          </div>
          <div class="d2-dots" role="img" aria-label={`Träning ${st.train.done} av ${STREAK_TRAIN_GOAL}, rörlighet ${st.mobility.done} av ${STREAK_MOBILITY_GOAL} den här veckan`}>
            {days.map((d, i) => (
              <div key={i} class={'d2-day' + (d.today ? ' today' : '')}>
                <i class={st.counts.trainDays[i] ? 'on' : ''} />
                <i class={'mob' + (st.counts.mobilityDays[i] ? ' on' : '')} />
                <span>{WEEKDAYS[i]}</span>
              </div>
            ))}
          </div>
        </div>
        <p class="d2-note">{note}</p>
        <div class="d2-prog" aria-hidden="true">
          <div>
            <i style={{ width: `${pct}%` }} />
          </div>
          <span class="tnum">{pct}%</span>
        </div>
      </header>

      <div class="d2-sheet">
        <button class={'d2-train' + (active ? ' live' : '')} onClick={() => (active ? onResume() : onTrain())}>
          <svg class="d2-train-art" viewBox="0 0 200 200" fill="none" aria-hidden="true">
            <circle cx="100" cy="100" r="96" stroke="rgba(198,241,53,0.20)" stroke-width="1.5" />
            <circle cx="100" cy="100" r="78" stroke="rgba(95,134,255,0.45)" stroke-width="1.5" />
            <circle cx="100" cy="100" r="60" stroke="rgba(198,241,53,0.13)" />
            <circle cx="100" cy="100" r="42" stroke="rgba(95,134,255,0.3)" />
          </svg>
          <span class="d2-train-go" aria-hidden="true">
            {active ? (
              <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.500 4.640A1 1 0 0 0 8 5.500z" />
              </svg>
            ) : (
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M2.500 12h19M5.500 7v10M8.500 9v6M15.500 9v6M18.500 7v10" />
              </svg>
            )}
          </span>
          <span class="d2-train-txt">
            <b>{active ? 'Fortsätt passet' : 'Träna'}</b>
            <small>{active ? getDay(active.dayId).title : `Välj pass. Föreslaget: ${nextDay.title}`}</small>
          </span>
        </button>
        {active &&
          (confirmDiscard ? (
            <div class="row gap">
              <button class="btn danger grow" onClick={onDiscardActive}>
                Släng passet
              </button>
              <button class="btn grow" onClick={() => setConfirmDiscard(false)}>
                Behåll
              </button>
            </div>
          ) : (
            <button class="h-link" onClick={() => setConfirmDiscard(true)}>
              Släng pågående pass
            </button>
          ))}

      {!active && updateReady && (
        <section class="callout">
          En ny version av appen är hämtad.
          <button class="btn small" onClick={onUpdate}>
            Uppdatera nu
          </button>
        </section>
      )}
      {!active && backupDue(doneAll, settings.lastExportAt, now) && (
        <section class="callout warn">
          {settings.lastExportAt === null
            ? 'Ingen säkerhetskopia är gjord härifrån än. All träning ligger bara i telefonen.'
            : 'Det har gått över en månad sedan senaste säkerhetskopia.'}
          <button class="btn small" onClick={onOpenSettings}>
            Till Inställningar → Exportera
          </button>
        </section>
      )}
      {!active && deloadSuggested && (
        <section class="callout warn">
          Det har gått minst fem veckor sedan senaste deload. Ett lättare pass med färre set ger återhämtning.
          <button class="btn small" onClick={() => onSetDeload(true)}>
            Starta deload (3 pass)
          </button>
        </section>
      )}
      {!active && settings.deloadRemaining > 0 && (
        <section class="callout">
          Deload pågår: {settings.deloadRemaining} pass kvar. När den är klar byts baslyften till nästa block.
          <button class="btn small" onClick={() => onSetDeload(false)}>
            Ångra
          </button>
        </section>
      )}

      <section class="d2-need" aria-label="Krav för veckans streak">
        <h2>Veckans streak</h2>
        <NeedRow label="Träning" kind="train" need={st.train} />
        <NeedRow label="Rörlighet" kind="mob" need={st.mobility} />
        <p class="d2-need-foot">
          {st.complete
            ? 'Klart för veckan.'
            : st.achievable
              ? 'Ett pass av varje sort per dag räknas. Träning är A, B, C, Axlar och Tyngdlyftning.'
              : 'Det räcker inte med dagar kvar. Nästa vecka börjar en ny chans.'}
        </p>
      </section>

      <section class="d2-pair" aria-label="Veckomål och resultat">
        <div class="d2-card lime">
          <h2>Streak</h2>
          <p>
            {steps}/{totalSteps} steg
          </p>
          <GoalRing count={steps} total={totalSteps} unit="steg" />
        </div>
        <div class="d2-card dark">
          <h2>Resultat</h2>
          <p>Veckor som höll streaken</p>
          <div class="d2-grid" role="img" aria-label={`Veckor som höll streaken: ${weeks.map((w) => (weekComplete(w.c) ? 'ja' : 'nej')).join(', ')}`}>
            {weeks.map((w) => (
              <i key={w.start} class={weekComplete(w.c) ? 'full' : w.c.train + w.c.mobility > 0 ? 'some' : ''} title={`Träning ${w.c.train}, rörlighet ${w.c.mobility}`} />
            ))}
          </div>
        </div>
      </section>

      <section class="d-tiles" aria-label="Statistik">
        <Tile label="Pass totalt" v={String(done.length)} />
        <Tile label="Den här månaden" v={String(month)} u="pass" />
        <Tile label="Tid i veckan" v={dur.v} u={dur.u} />
        <Tile label="Lyft i veckan" v={vol.v} u={vol.u} />
      </section>

      {recent.length > 0 && (
        <section class="d-card" aria-label="Senaste pass">
          <h2>Senaste pass</h2>
          <ul class="d-recent">
            {recent.map((s) => (
              <li key={s.id}>
                <b class="d-recent-id">{s.dayId}</b>
                <span class="d-recent-t">
                  <span>{getDay(s.dayId).title}</span>
                  <small>{cap(shortFmt.format(s.startedAt))}</small>
                </span>
                <span class="d-recent-m tnum">{sessionMinutes(s)} min</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {top.length > 0 && (
        <section class="d-card" aria-label="Arbetsvikter">
          <h2>Arbetsvikter</h2>
          <ul class="d-weights">
            {top.map((w) => (
              <li key={w.name}>
                <span>{w.name}</span>
                <b class="tnum">{nf.format(w.kg)} kg</b>
              </li>
            ))}
          </ul>
          <button class="d-more" onClick={onOpenProgress}>
            Visa utveckling per övning ›
          </button>
        </section>
      )}
      </div>
    </div>
  );
}
