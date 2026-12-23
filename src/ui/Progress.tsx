import { useMemo, useState } from 'preact/hooks';
import type { ExerciseDef, Session } from '../types';
import { EXERCISES } from '../data/program';
import { fmtKg } from '../logic/progression';
import { bestE1rm, exerciseHistory, isWeighted, type ExercisePoint } from '../logic/records';

const dayFmt = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short' });
const longFmt = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' });

/** Värdet i klartext: "60 kg", "+5 kg", "kroppsvikt", "12 reps" eller "45 s" */
export function valueText(def: ExerciseDef, v: number): string {
  if (def.kind === 'bodyweight') return `${v} ${def.unit ? 's' : 'reps'}`;
  if (def.kind === 'weighted-bodyweight') return v === 0 ? 'kroppsvikt' : `${v > 0 ? '+' : '−'}${fmtKg(Math.abs(v))} kg`;
  return `${fmtKg(v)} kg`;
}

function deltaText(def: ExerciseDef, d: number): string {
  const sign = d > 0 ? '+' : d < 0 ? '−' : '±';
  return `${sign}${fmtKg(Math.abs(d))} ${def.kind === 'bodyweight' ? (def.unit ? 's' : 'reps') : 'kg'}`;
}

function setsText(def: ExerciseDef, p: ExercisePoint): string {
  const reps = p.reps.join('/') + (def.unit ? ' s' : '');
  return p.weight === null ? reps : `${valueText(def, p.weight)} · ${reps}`;
}

function Spark({ values }: { values: number[] }) {
  const v = values.slice(-12);
  if (v.length < 2) return <svg class="pg-spark" viewBox="0 0 64 24" aria-hidden="true" />;
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const y = (x: number) => (hi === lo ? 12 : 21 - ((x - lo) / (hi - lo)) * 18);
  const x = (i: number) => 3 + (i * 58) / (v.length - 1);
  return (
    <svg class="pg-spark" viewBox="0 0 64 24" aria-hidden="true">
      <polyline points={v.map((n, i) => `${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(' ')} />
      <circle cx={x(v.length - 1)} cy={y(v[v.length - 1])} r="2.6" />
    </svg>
  );
}

/** Linjediagram för en övning. Tryck på en punkt för att se passet. */
function Chart({ def, points }: { def: ExerciseDef; points: ExercisePoint[] }) {
  const [sel, setSel] = useState(points.length - 1);
  const i = Math.min(sel, points.length - 1);
  const W = 320;
  const H = 168;
  const L = 40;
  const R = 12;
  const T = 12;
  const B = 24;
  const vals = points.map((p) => p.value);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi === lo) {
    hi += 1;
    lo -= 1;
  }
  const pad = (hi - lo) * 0.12;
  lo -= pad;
  hi += pad;
  const x = (k: number) => (points.length === 1 ? (L + W - R) / 2 : L + (k * (W - L - R)) / (points.length - 1));
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = [Math.max(...vals), (Math.max(...vals) + Math.min(...vals)) / 2, Math.min(...vals)].filter((t, k, a) => a.indexOf(t) === k);
  const p = points[i];
  return (
    <div class="pg-chart">
      <div class="pg-tip tnum" role="status">
        <b>{valueText(def, p.value)}</b>
        <span>
          {longFmt.format(p.at)}
          {p.weight !== null ? ` · ${p.reps.join('/')}${def.unit ? ' s' : ''}` : ''}
          {p.deload ? ' · deload' : ''}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Utveckling för ${def.name}: ${points.length} pass, från ${valueText(def, points[0].value)} till ${valueText(def, points[points.length - 1].value)}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line class="pg-grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} />
            <text class="pg-axis" x={L - 6} y={y(t) + 4} text-anchor="end">
              {fmtKg(Math.round(t * 10) / 10)}
            </text>
          </g>
        ))}
        <text class="pg-axis" x={L} y={H - 6}>
          {dayFmt.format(points[0].at)}
        </text>
        {points.length > 1 && (
          <text class="pg-axis" x={W - R} y={H - 6} text-anchor="end">
            {dayFmt.format(points[points.length - 1].at)}
          </text>
        )}
        <line class="pg-cross" x1={x(i)} x2={x(i)} y1={T} y2={H - B} />
        {points.length > 1 && <polyline class="pg-line" points={points.map((q, k) => `${x(k).toFixed(1)},${y(q.value).toFixed(1)}`).join(' ')} />}
        {points.map((q, k) => (
          <circle key={k} class={'pg-dot' + (k === i ? ' on' : '')} cx={x(k)} cy={y(q.value)} r={k === i ? 5 : points.length > 24 ? 2 : 3.5} />
        ))}
        {/* Tryckytor: en spalt per punkt, bredare än själva punkten */}
        {points.map((_, k) => {
          const w = points.length === 1 ? W - L - R : (W - L - R) / (points.length - 1);
          return <rect key={'h' + k} x={x(k) - w / 2} y={0} width={w} height={H} fill="transparent" onPointerDown={() => setSel(k)} onPointerEnter={() => setSel(k)} />;
        })}
      </svg>
    </div>
  );
}

interface Row {
  def: ExerciseDef;
  points: ExercisePoint[];
}

export function Progress({ sessions }: { sessions: Session[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const def of Object.values(EXERCISES)) {
      const points = exerciseHistory(def, sessions);
      if (points.length) out.push({ def, points });
    }
    return out.sort((a, b) => b.points[b.points.length - 1].at - a.points[a.points.length - 1].at);
  }, [sessions]);

  const row = open ? rows.find((r) => r.def.id === open) : undefined;
  if (row) {
    const { def, points } = row;
    const last = points[points.length - 1];
    const best = points.reduce((m, p) => (p.value > m.value ? p : m), points[0]);
    const max = isWeighted(def) && def.kind !== 'weighted-bodyweight' ? bestE1rm(points) : null;
    return (
      <>
        <button class="h-back" onClick={() => setOpen(null)}>
          ‹ Alla övningar
        </button>
        <h1 class="h1">{def.name}</h1>
        <section class="card">
          <Chart def={def} points={points} />
        </section>
        <section class="pg-stats">
          <div>
            <span>Senast</span>
            <b class="tnum">{valueText(def, last.value)}</b>
          </div>
          <div>
            <span>Bäst</span>
            <b class="tnum">{valueText(def, best.value)}</b>
          </div>
          <div>
            <span>{max !== null ? 'Beräknat max' : 'Pass'}</span>
            <b class="tnum">{max !== null ? `${fmtKg(max)} kg` : points.length}</b>
          </div>
        </section>
        {max !== null && <p class="muted small-text">Beräknat max är en uppskattning av ett maxlyft (Epleys formel) utifrån ditt bästa set med högst 10 reps.</p>}
        <h2 class="h2">Senaste pass</h2>
        <section class="card">
          <ul class="pg-log tnum">
            {[...points]
              .reverse()
              .slice(0, 12)
              .map((p) => (
                <li key={p.at}>
                  <span class="muted">{longFmt.format(p.at)}</span>
                  <span>
                    {setsText(def, p)}
                    {p.level ? ` (${p.level})` : ''}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      </>
    );
  }

  if (!rows.length) return <p class="muted">Ingen styrka loggad ännu. Kurvorna dyker upp när du avslutat ett pass med vikter eller reps.</p>;
  return (
    <ul class="pg-list">
      {rows.map(({ def, points }) => {
        const last = points[points.length - 1];
        const d = last.value - points[0].value;
        return (
          <li key={def.id}>
            <button onClick={() => setOpen(def.id)} aria-label={`${def.name}, senast ${valueText(def, last.value)}`}>
              <span class="pg-name">
                <b>{def.name}</b>
                <small>
                  {dayFmt.format(last.at)} · {points.length} pass
                </small>
              </span>
              <Spark values={points.map((p) => p.value)} />
              <span class="pg-val tnum">
                <b>{valueText(def, last.value)}</b>
                <small class={d > 0 ? 'up' : ''}>{points.length > 1 ? deltaText(def, d) : 'första'}</small>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
