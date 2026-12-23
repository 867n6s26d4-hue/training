import type { Session, Settings } from '../types';
import { EXERCISES, getDay, getExercise } from '../data/program';
import { fmtKg } from '../logic/progression';
import { sessionRecords } from '../logic/records';
import { STREAK_MOBILITY_GOAL, STREAK_TRAIN_GOAL, sessionMinutes, sessionVolume, streakStatus } from '../logic/stats';
import { valueText } from './Progress';

const nf = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 1 });

interface Props {
  session: Session;
  /** Alla avslutade pass, för rekord och veckans streak */
  done: Session[];
  settings: Settings;
  onClose: () => void;
}

export function Summary({ session, done, settings, onClose }: Props) {
  const all = done.some((s) => s.id === session.id) ? done : [session, ...done];
  const records = sessionRecords(session, all, (id) => EXERCISES[id]);
  const sets = session.strength.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);
  const vol = sessionVolume(session);
  const min = sessionMinutes(session);
  const counted = settings.statsFrom ? all.filter((s) => s.startedAt >= settings.statsFrom) : all;
  const st = streakStatus(counted, session.endedAt ?? Date.now());
  const changes = session.changes ?? [];
  return (
    <div class="screen">
      <header class="topbar plain">
        <div class="brand">Bra jobbat</div>
      </header>
      <section class="card hero">
        <div class="hero-title">{getDay(session.dayId).name ?? `Pass ${session.dayId}`} sparat</div>
        <div class="muted">
          {getDay(session.dayId).title}
          {session.deload ? ' · deload' : ''}
        </div>
        <div class="sum-tiles tnum">
          <div>
            <b>{min < 1 ? '< 1' : min}</b>
            <span>min</span>
          </div>
          {sets > 0 && (
            <div>
              <b>{sets}</b>
              <span>set</span>
            </div>
          )}
          {vol > 0 && (
            <div>
              <b>{vol >= 1000 ? nf.format(vol / 1000) : vol}</b>
              <span>{vol >= 1000 ? 'ton lyft' : 'kg lyft'}</span>
            </div>
          )}
        </div>
      </section>

      {records.length > 0 && (
        <>
          <h2 class="h2">Nya rekord</h2>
          <section class="card rec">
            {records.map((r) => {
              const def = getExercise(r.exerciseId);
              const unit = def.unit ? 's' : 'reps';
              return (
                <div class="sum-row" key={r.exerciseId}>
                  <div>{def.name}</div>
                  <div class="ok-text tnum">
                    {r.kind === 'weight'
                      ? `${valueText(def, r.value)} (förr ${valueText(def, r.prev)})`
                      : `${r.value} ${unit}${r.atWeight !== undefined ? ` på ${valueText(def, r.atWeight)}` : ''} (förr ${r.prev})`}
                  </div>
                </div>
              );
            })}
          </section>
        </>
      )}

      <h2 class="h2">Veckans streak</h2>
      <section class="card">
        <div class="sum-row">
          <div>Träning</div>
          <div class={'tnum ' + (st.train.left === 0 ? 'ok-text' : 'muted')}>
            {Math.min(st.train.done, STREAK_TRAIN_GOAL)} av {STREAK_TRAIN_GOAL} dagar
          </div>
        </div>
        <div class="sum-row">
          <div>Rörlighet</div>
          <div class={'tnum ' + (st.mobility.left === 0 ? 'ok-text' : 'muted')}>
            {Math.min(st.mobility.done, STREAK_MOBILITY_GOAL)} av {STREAK_MOBILITY_GOAL} dagar
          </div>
        </div>
        {st.complete && <div class="ok-text small-text">Veckan är klar. Streaken håller.</div>}
      </section>

      {changes.length > 0 && <h2 class="h2">Nästa gång</h2>}
      {changes.length > 0 && (
        <section class="card">
          {changes.map((c) => {
            const def = getExercise(c.exerciseId);
            let text: string;
            let cls = 'muted';
            if (c.reason === 'up' && c.harder) {
              text = 'Alla set på toppen. Prova en svårare variant.';
              cls = 'ok-text';
            } else if (c.reason === 'up') {
              text = `${fmtKg(c.from)} → ${fmtKg(c.to)} kg`;
              cls = 'ok-text';
            } else if (c.reason === 'down') {
              text = `${fmtKg(c.from)} → ${fmtKg(c.to)} kg (två pass i rad under målet)`;
              cls = 'warn-text';
            } else if (c.reason === 'skipped') {
              text = session.deload ? 'Ingen progression (deload)' : 'Inga set loggade';
            } else {
              text = c.to === null ? 'Behåll' : `Behåll ${fmtKg(c.to)} kg`;
            }
            return (
              <div class="sum-row" key={c.exerciseId}>
                <div>{def.name}</div>
                <div class={cls}>{text}</div>
              </div>
            );
          })}
        </section>
      )}
      <button class="btn primary xl" onClick={onClose}>
        Klar
      </button>
    </div>
  );
}
