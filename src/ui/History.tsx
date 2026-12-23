import { Fragment } from 'preact';
import { useState } from 'preact/hooks';
import type { Session } from '../types';
import { getDay, getExercise, hiitName, hiitResultText, hiitTitleFor } from '../data/program';
import { fmtKg } from '../logic/progression';
import { fmtDate, fmtDuration } from '../format';
import { Progress } from './Progress';

export type HistoryView = 'sessions' | 'exercises';

function exerciseLine(ex: Session['strength'][number]): string | null {
  const done = ex.sets.filter((s) => s.done);
  if (!done.length) return null;
  let def;
  try {
    def = getExercise(ex.exerciseId);
  } catch {
    return null; // övning som inte längre finns i programmet
  }
  const reps = done.map((s) => s.reps ?? 0).join('/');
  const w = done[0].weight;
  const parts = [def.name];
  if (def.kind !== 'bodyweight' && w !== null) parts.push(`${fmtKg(w)} kg`);
  parts.push(def.unit ? `${reps} s` : reps);
  if (ex.level) parts.push(`(${ex.level})`);
  return parts.join(' · ');
}

const monthFmt = new Intl.DateTimeFormat('sv-SE', { month: 'long', year: 'numeric' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const PAGE = 15;

interface Props {
  sessions: Session[];
  view: HistoryView;
  onView: (v: HistoryView) => void;
  onDelete: (id: number) => void;
}

export function History({ sessions, view, onView, onDelete }: Props) {
  const [shown, setShown] = useState(PAGE);
  const [confirm, setConfirm] = useState<number | null>(null);
  const page = sessions.slice(0, shown);
  let lastMonth = '';
  return (
    <div class="screen">
      <header class="topbar plain">
        <div class="brand">Historik</div>
      </header>
      <div class="seg" role="tablist" aria-label="Visa">
        {(
          [
            ['sessions', 'Pass'],
            ['exercises', 'Övningar'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={view === id} class={view === id ? 'on' : ''} onClick={() => onView(id)}>
            {label}
          </button>
        ))}
      </div>
      {view === 'exercises' && <Progress sessions={sessions} />}
      {view === 'sessions' && sessions.length === 0 && <p class="muted">Inga pass ännu. Det första passet du avslutar dyker upp här.</p>}
      {view === 'sessions' &&
        page.map((s) => {
          const month = cap(monthFmt.format(s.startedAt));
          const head = month !== lastMonth;
          lastMonth = month;
          const day = getDay(s.dayId);
          return (
            <Fragment key={s.id}>
              {head && <h2 class="h2">{month}</h2>}
              <section class="card">
                <div class="hist-head">
                  <div>
                    <b>
                      {day.name ?? `Pass ${s.dayId}`}
                      {day.name === day.title ? '' : ` · ${day.title}`}
                    </b>
                    <div class="muted small-text">
                      {fmtDate(s.startedAt)}
                      {s.endedAt ? ` · ${fmtDuration(s.endedAt - s.startedAt)}` : ''}
                    </div>
                  </div>
                  {s.deload && <span class="tag warn">Deload</span>}
                </div>
                <ul class="hist-list">
                  {s.strength.map((ex) => {
                    const l = exerciseLine(ex);
                    return l ? (
                      <li key={ex.exerciseId} class="tnum">
                        {l}
                      </li>
                    ) : null;
                  })}
                  {s.hiit?.completed && (
                    <li class="tnum">
                      {s.hiitSpec ? `${hiitName(s.hiitSpec)} · ${hiitTitleFor(s.hiitSpec)}` : 'HIIT'}
                      {hiitResultText(s.hiit) ? ` · ${hiitResultText(s.hiit)}` : ''}
                      {s.hiit.note ? ` · ${s.hiit.note}` : ''}
                    </li>
                  )}
                </ul>
                {confirm === s.id ? (
                  <div class="col gap">
                    <div class="small-text">Passet tas bort ur historik, streak och statistik. Arbetsvikterna ändras inte. Det går inte att ångra.</div>
                    <div class="row gap">
                      <button
                        class="btn danger small grow"
                        onClick={() => {
                          setConfirm(null);
                          if (s.id !== undefined) onDelete(s.id);
                        }}
                      >
                        Ta bort passet
                      </button>
                      <button class="btn small grow" onClick={() => setConfirm(null)}>
                        Behåll
                      </button>
                    </div>
                  </div>
                ) : (
                  <button class="btn ghost small swap" onClick={() => setConfirm(s.id ?? null)}>
                    Ta bort
                  </button>
                )}
              </section>
            </Fragment>
          );
        })}
      {view === 'sessions' && sessions.length > shown && (
        <button class="btn" onClick={() => setShown((n) => n + PAGE * 2)}>
          Visa fler ({sessions.length - shown} kvar)
        </button>
      )}
    </div>
  );
}
