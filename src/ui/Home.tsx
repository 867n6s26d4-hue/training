import { useState } from 'preact/hooks';
import type { Session, Settings } from '../types';
import { getDay, getExercise } from '../data/program';
import { monthCount, sessionMinutes, sessionVolume, weekDays, weekStreak, weeklyCounts } from '../logic/stats';
import { useLive } from '../hooks';
import { db } from '../db';
import { GoalRing, WEEKDAYS, WEEK_GOAL } from './parts';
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

function BigFlame() {
  return (
    <svg class="d2-flame" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M12 2c1 3.500-1.500 5-3 7.200C7.600 11.300 7 12.700 7 14.500 7 17.500 9.200 20 12 20s5-2.500 5-5.500c0-1.800-.8-3.200-1.800-4.500-.3 1.400-1 2.200-2 2.500.6-3.800-.3-7.700-1.200-10.500z" />
      <path fill="#bde633" d="M12 19c-1.700 0-3-1.300-3-3 0-1.400 1.200-2.400 2-3.500.3 1 .9 1.500 1.600 1.700.4-.8.4-1.600.2-2.400 1.200 1 2.200 2.400 2.200 4.200 0 1.700-1.300 3-3 3z" />
    </svg>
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
  const weeks = weeklyCounts(done, now, 6);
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
  const pct = Math.round((Math.min(weekMain, WEEK_GOAL) / WEEK_GOAL) * 100);
  const hour = new Date(now).getHours();
  const greeting = hour < 10 ? 'God morgon' : hour < 18 ? 'God dag' : 'God kväll';
  const note = active
    ? 'Du har ett pass igång.'
    : remaining === 0
      ? 'Veckomålet är nått. Starkt jobbat.'
      : weekMain > 0
        ? `${remaining} ${remaining === 1 ? 'pass' : 'pass'} kvar till veckomålet.`
        : streak > 0
          ? 'Gör ett pass den här veckan för att hålla din streak.'
          : 'Gör ett pass för att starta en streak.';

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
          <BigFlame />
          <div class="d2-streak-txt">
            <span>Din streak</span>
            <b>
              {streak} {streak === 1 ? 'vecka' : 'veckor'}
            </b>
          </div>
          <div class="d2-dots" role="img" aria-label={`Veckans pass: ${days.map((d) => d.dayIds.length).join(', ')}`}>
            {days.map((d, i) => (
              <div key={i} class={'d2-day' + (d.today ? ' today' : '')}>
                <i class={d.dayIds.length ? (d.dayIds.length > 1 ? 'on two' : 'on') : ''}>{d.dayIds.length > 1 ? d.dayIds.length : ''}</i>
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
            <circle cx="100" cy="100" r="78" stroke="rgba(198,241,53,0.16)" />
            <circle cx="100" cy="100" r="60" stroke="rgba(198,241,53,0.13)" />
            <circle cx="100" cy="100" r="42" stroke="rgba(198,241,53,0.10)" />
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

      <section class="d2-pair" aria-label="Veckomål och resultat">
        <div class="d2-card lime">
          <h2>Veckomål</h2>
          <p>
            {Math.min(weekMain, WEEK_GOAL)}/{WEEK_GOAL} pass
          </p>
          <GoalRing count={weekMain} />
        </div>
        <div class="d2-card dark">
          <h2>Resultat</h2>
          <p>Senaste 6 veckorna</p>
          <div class="d2-grid" role="img" aria-label={`Pass per vecka: ${weeks.map((w) => w.count).join(', ')}`}>
            {weeks.map((w) => (
              <i key={w.start} class={w.count >= WEEK_GOAL ? 'full' : w.count > 0 ? 'some' : ''} title={`${w.count} pass`} />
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
        </section>
      )}
      </div>
    </div>
  );
}
