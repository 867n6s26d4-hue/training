import { useState } from 'preact/hooks';
import type { Session, Settings } from '../types';
import { getDay, getExercise } from '../data/program';
import { isoWeek, monthCount, sessionMinutes, sessionVolume, weekDays, weekStreak, weeklyCounts } from '../logic/stats';
import { useLive } from '../hooks';
import { db } from '../db';
import { Flame, GoalRing, HomeBg, WEEK_GOAL, WeekStrip } from './parts';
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

/** Startsidan: översikt och statistik, med Träna som väg vidare till passväljaren */
export function Home({ active, done, next, deloadSuggested, settings, onTrain, onResume, onDiscardActive, onSetDeload }: Props) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const now = Date.now();
  const stateRows = useLive(() => db.exerciseState.toArray(), []);
  const days = weekDays(done, now);
  const streak = weekStreak(done.map((s) => s.startedAt), now);
  const weekMain = days.flatMap((d) => d.dayIds).filter((id) => id === 'A' || id === 'B' || id === 'C').length;
  const ws = days[0].start;
  const thisWeek = done.filter((s) => s.startedAt >= ws);
  const weekMin = thisWeek.reduce((a, s) => a + sessionMinutes(s), 0);
  const weekVol = thisWeek.reduce((a, s) => a + sessionVolume(s), 0);
  const month = monthCount(done, now);
  const weeks = weeklyCounts(done, now, 8);
  const peak = Math.max(WEEK_GOAL, ...weeks.map((w) => w.count));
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
  const remaining = Math.max(0, WEEK_GOAL - weekMain);
  const headline = active
    ? 'Du har ett pass igång'
    : remaining === 0
      ? 'Veckomålet är nått'
      : remaining === 1
        ? 'Ett pass kvar den här veckan'
        : `${remaining} pass kvar den här veckan`;

  return (
    <div class="screen home">
      <HomeBg />
      <header class="h-top">
        <div>
          <div class="h-date">{cap(dateFmt.format(now))}</div>
          <div class="h-brand">Garagepasset</div>
        </div>
        {streak > 0 && (
          <span class="h-streak">
            <Flame />
            {streak === 1 ? '1 vecka i rad' : `${streak} veckor i rad`}
          </span>
        )}
      </header>

      <section class="d-hero">
        <div class="d-hero-top">
          <GoalRing count={weekMain} />
          <div class="d-hero-txt">
            <h1>{headline}</h1>
            <p>{active ? getDay(active.dayId).title : `Föreslaget: ${nextDay.title}`}</p>
          </div>
        </div>
        <WeekStrip days={days} />
        <button class="h-cta" onClick={() => (active ? onResume() : onTrain())}>
          <span>{active ? 'Fortsätt passet' : 'Träna'}</span>
          <span class="h-cta-go" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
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
      </section>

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

      <section class="d-tiles" aria-label="Statistik">
        <Tile label="Pass totalt" v={String(done.length)} />
        <Tile label="Den här månaden" v={String(month)} u="pass" />
        <Tile label="Tid i veckan" v={dur.v} u={dur.u} />
        <Tile label="Lyft i veckan" v={vol.v} u={vol.u} />
      </section>

      <section class="d-card" aria-label="Pass per vecka, senaste åtta veckorna">
        <h2>Pass per vecka</h2>
        <div class="d-bars">
          {weeks.map((w, i) => (
            <div class={'d-bar' + (i === weeks.length - 1 ? ' now' : '')} key={w.start}>
              <span class="d-bar-n tnum">{w.count > 0 ? w.count : ''}</span>
              <div class="d-bar-track">
                <i style={{ height: `${(w.count / peak) * 100}%` }} />
              </div>
              <span class="d-bar-w tnum">v{isoWeek(w.start)}</span>
            </div>
          ))}
        </div>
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
        </section>
      )}
    </div>
  );
}
