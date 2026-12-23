import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ExerciseLog, ExerciseState, HiitLog, Session, SetLog, Settings } from '../types';
import { getDay, getExercise, hiitName, hiitPool, hiitResultText, hiitTitleFor, restText, targetText } from '../data/program';
import { fmtKg } from '../logic/progression';
import { nextSet, restAfterSet, supersetPairs } from '../logic/superset';
import { platesPerSide } from '../logic/plates';
import { warmupSets } from '../logic/records';
import { buildRestPlan, fmtClock } from '../logic/timerPlan';
import { engine } from '../timer';
import { unlockAudio } from '../audio';
import { keepScreenOn } from '../wakelock';
import { lastDoneSets, swapAccessory, swapHiit } from '../db';
import { fmtTime, parseNum } from '../format';
import { useInterval } from '../hooks';
import { TimerScreen } from './TimerScreen';

interface Props {
  session: Session;
  states: Record<string, ExerciseState | undefined>;
  settings: Settings;
  onChange: (update: (s: Session) => Session) => void;
  onFinish: () => void;
  onDiscard: () => void;
  onBack: () => void;
}

type Last = Record<string, { sets: SetLog[]; level?: string }>;

function lastText(last: { sets: SetLog[] } | undefined, kind: string): string | null {
  if (!last) return null;
  const done = last.sets.filter((s) => s.done);
  if (!done.length) return null;
  const reps = done.map((s) => s.reps ?? 0).join('/');
  const w = done[0].weight;
  if (kind === 'bodyweight') return reps;
  return `${fmtKg(w)} kg · ${reps}`;
}

export function Workout({ session, states, settings, onChange, onFinish, onDiscard, onBack }: Props) {
  const day = getDay(session.dayId);
  const hiit = session.hiitSpec;
  const hiitTitle = hiit ? hiitName(hiit) : '';
  const [last, setLast] = useState<Last>({});
  const [hiitOpen, setHiitOpen] = useState(false);
  const [confirm, setConfirm] = useState<'finish' | 'discard' | null>(null);
  const [restDone, setRestDone] = useState(false);

  useEffect(() => {
    void lastDoneSets().then(setLast);
    void keepScreenOn();
  }, []);

  // Vilotimerns klar-läge visas en kort stund. Registreras om när timerskärmen stängs, eftersom den tar över onFinish.
  useEffect(() => {
    if (hiitOpen) return;
    // En vila som löpte ut medan timerskärmen var öppen ska inte ligga kvar på 0:00
    if (engine.plan?.kind === 'rest' && engine.isFinished) engine.stop();
    const fn = () => {
      if (engine.plan?.kind === 'rest') {
        setRestDone(true);
        setTimeout(() => {
          if (engine.isFinished) engine.stop();
          setRestDone(false);
        }, 2500);
      }
    };
    engine.onFinish = fn;
    return () => {
      if (engine.onFinish === fn) engine.onFinish = null;
    };
  }, [hiitOpen]);

  const restActive = !hiitOpen && engine.plan?.kind === 'rest';
  useInterval(!!restActive, 200);

  const startRest = (sec: number) => {
    void unlockAudio(settings.audioSession);
    setRestDone(false);
    engine.start(buildRestPlan(sec));
  };

  const updateEx = (i: number, fn: (ex: ExerciseLog) => ExerciseLog) =>
    onChange((s) => ({ ...s, strength: s.strength.map((ex, k) => (k === i ? fn(ex) : ex)) }));

  const setSet = (i: number, j: number, patch: Partial<SetLog>) =>
    updateEx(i, (ex) => ({ ...ex, sets: ex.sets.map((x, k) => (k === j ? { ...x, ...patch } : x)) }));

  const setWeight = (i: number, j: number, w: number | null) =>
    updateEx(i, (ex) => {
      const old = ex.sets[j].weight;
      return {
        ...ex,
        sets: ex.sets.map((x, k) => {
          if (k === j) return { ...x, weight: w };
          if (k > j && !x.done && x.weight === old) return { ...x, weight: w };
          return x;
        }),
      };
    });

  const pairs = supersetPairs(session.items, day.superset);

  const toggleDone = (i: number, j: number) => {
    const ex = session.strength[i];
    const nowDone = !ex.sets[j].done;
    setSet(i, j, { done: nowDone });
    if (!nowDone) return;
    const allDone = session.strength.every((e, a) => e.sets.every((x, b) => (a === i && b === j) || x.done));
    const rest = restAfterSet(session.items, session.strength.map((e) => e.sets.length), pairs, i, j);
    if (allDone) void unlockAudio(settings.audioSession);
    else if (rest > 0) startRest(rest);
  };

  const totalSets = useMemo(() => session.strength.reduce((n, e) => n + e.sets.length, 0), [session]);
  const doneSets = useMemo(() => session.strength.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0), [session]);

  const openHiit = () => {
    void unlockAudio(settings.audioSession);
    setHiitOpen(true);
  };

  const closeHiit = (result: HiitLog | null) => {
    setHiitOpen(false);
    if (result) onChange((s) => ({ ...s, hiit: result }));
  };

  if (hiitOpen && hiit) {
    return <TimerScreen
        title={hiitTitle}
        spec={hiit}
        leadInSec={settings.leadInSec}
        onClose={closeHiit}
        onHome={() => {
          closeHiit(null);
          onBack();
        }}
      />;
  }

  const restState = engine.plan?.kind === 'rest' ? engine : null;
  const restRemaining = restState && engine.plan ? Math.max(0, engine.plan.totalMs - engine.elapsed()) : 0;

  return (
    <div class="screen workout">
      <header class="topbar">
        <button class="btn ghost small" onClick={onBack}>
          ‹ Hem
        </button>
        <div class="topbar-title">
          {day.name ?? `Pass ${day.id}`}
          {!day.extra && <span class="tag">Block {session.block + 1}</span>}
          {session.deload && <span class="tag warn">Deload</span>}
        </div>
        <Elapsed since={session.startedAt} />
      </header>

      <h1 class="h1">{day.title}</h1>
      <p class="muted">{day.focus}</p>

      {day.warmup && (
        <div class="callout">
          <b>Uppvärmning ca 3 min:</b> {day.warmup}
        </div>
      )}
      {session.deload && (
        <div class="callout warn">
          Deload-pass: färre set (ca 60 % volym), samma vikt. Ingen progression räknas för det här passet.
        </div>
      )}

      {session.items.length > 0 && <h2 class="h2">{day.finisher === 'none' ? 'Styrka' : 'Del 1 · Styrka'}</h2>}
      {(() => {
        const next = nextSet(session.strength, pairs);
        const exHead = (i: number, badge?: string) => {
          const item = session.items[i];
          const def = getExercise(item.exerciseId);
          const ex = session.strength[i];
          const st = states[item.exerciseId];
          const topWeight = ex.sets.find((x) => !x.done)?.weight ?? ex.sets[0]?.weight ?? null;
          const plates =
            def.kind === 'barbell' && topWeight !== null && topWeight > settings.barWeight
              ? platesPerSide(topWeight, settings.barWeight, settings.plates)
              : null;
          const lt = lastText(last[item.exerciseId], def.kind);
          // Förslag på uppvärmningsset för baslyft med skivstång, tills första setet är klart
          const warm =
            item.role === 'main' && def.kind === 'barbell' && topWeight !== null && !ex.sets.some((x) => x.done)
              ? warmupSets(topWeight, settings.barWeight)
              : [];
          return (
            <>
              <div class="ex-head">
                <div>
                  <div class="ex-name">
                    {badge && <span class="ss-badge">{badge}</span>}
                    {def.name}
                  </div>
                  {def.note && <div class="muted small-text">{def.note}</div>}
                </div>
                <div class="ex-target">
                  <div class="tnum">{targetText(ex.sets.length, item.repsMin, item.repsMax, session.deload ? undefined : item.targetLabel, def.unit)}</div>
                  {!badge && <div class="muted small-text">vila {restText(item.restSec)}</div>}
                </div>
              </div>
              {item.role === 'accessory' && !ex.sets.some((x) => x.done) && (
                <button class="btn ghost small swap" onClick={() => onChange((s) => swapAccessory(s, i, states, last))}>
                  Byt övning
                </button>
              )}
              {lt && <div class="muted small-text">Förra gången: {lt}</div>}
              {st?.suggestHarder && <div class="hint">Alla set på toppen förra gången. Dags för en svårare variant.</div>}
              {warm.length > 0 && (
                <div class="warmups tnum">
                  Uppvärmningsset: {warm.map((x) => `${fmtKg(x.weight)} × ${x.reps}`).join(' · ')}
                </div>
              )}
              {plates && (
                <div class="plates tnum">
                  Skivor per sida: {plates.perSide.length ? plates.perSide.map(fmtKg).join(' + ') : 'bara stången'}
                  {plates.remainder > 0 && <span class="warn-text"> (saknar {fmtKg(plates.remainder)} kg)</span>}
                </div>
              )}
              {(def.kind === 'bodyweight' || def.kind === 'weighted-bodyweight') && (
                <input
                  class="text-input"
                  placeholder={def.kind === 'bodyweight' ? 'Nivå (ringhöjd, bandfärg, variant)' : 'Variant (t.ex. band)'}
                  value={ex.level ?? ''}
                  onInput={(e) => updateEx(i, (x) => ({ ...x, level: (e.currentTarget as HTMLInputElement).value }))}
                />
              )}
            </>
          );
        };
        const setRow = (i: number, j: number, label?: string) => {
          const def = getExercise(session.items[i].exerciseId);
          const set = session.strength[i].sets[j];
          const isNext = next?.i === i && next.j === j;
          return (
            <div class={'set-row' + (set.done ? ' done' : '') + (isNext ? ' next' : '')} key={`${i}-${j}`}>
              <div class="set-no tnum">{label ?? j + 1}</div>
              {def.kind !== 'bodyweight' && (
                <Stepper
                  label={def.kind === 'weighted-bodyweight' ? 'kg extra' : def.kind === 'dumbbell' ? 'kg/hantel' : 'kg'}
                  value={set.weight}
                  step={2.5}
                  allowNegative={def.kind === 'weighted-bodyweight'}
                  decimals
                  onChange={(v) => setWeight(i, j, v)}
                />
              )}
              <Stepper
                label={def.unit ? `sek${def.repsSuffix ?? ''}` : def.repsSuffix ? `rep${def.repsSuffix}` : 'reps'}
                value={set.reps}
                step={1}
                onChange={(v) => setSet(i, j, { reps: v })}
              />
              <button
                class={'check' + (set.done ? ' on' : '')}
                aria-label={set.done ? 'Ångra klart' : 'Markera klart'}
                aria-pressed={set.done}
                onClick={() => toggleDone(i, j)}
              >
                ✓
              </button>
            </div>
          );
        };

        const blocks: preact.JSX.Element[] = [];
        for (let i = 0; i < session.items.length; i++) {
          const pair = pairs.find((p) => p[0] === i);
          if (pair) {
            const [a, b] = pair;
            const rounds = Math.max(session.strength[a].sets.length, session.strength[b].sets.length);
            const restSec = Math.max(session.items[a].restSec, session.items[b].restSec);
            blocks.push(
              <section class="card ex superset" key={`superset-${a}`}>
                <div class="ss-title">
                  <span class="tag ok">Superset</span>
                  <span class="muted small-text">växla mellan övningarna · vila {restText(restSec)} efter paret</span>
                </div>
                {exHead(a, 'A')}
                <div class="ss-sep" />
                {exHead(b, 'B')}
                <div class="sets">
                  {Array.from({ length: rounds }, (_, j) => (
                    <div class="ss-round" key={j}>
                      <div class="muted small-text ss-round-label">Varv {j + 1}</div>
                      {[a, b].map((x, k) => (j < session.strength[x].sets.length ? setRow(x, j, k === 0 ? 'A' : 'B') : null))}
                    </div>
                  ))}
                </div>
              </section>,
            );
            i = b;
            continue;
          }
          blocks.push(
            <section class="card ex" key={session.items[i].exerciseId}>
              {exHead(i)}
              <div class="sets">{session.strength[i].sets.map((_, j) => setRow(i, j))}</div>
            </section>,
          );
        }
        return blocks;
      })()}

      {hiit && (
        <>
          <h2 class="h2">
            {hiit.kind === 'flow' ? (session.dayId === 'K' ? 'Bålpass på tid' : session.items.length ? 'Del 2 · Rörlighet' : 'Rörlighetsflöde') : 'Del 2 · Högintensivt'}
          </h2>
          <section class="card hiit">
            <div class="ex-name">{hiitTitle}</div>
            <div class="muted small-text">
              {hiitTitleFor(hiit)}
              {hiit.kind === 'fortime' && hiit.rounds && hiit.rounds > 1 ? ` · ${hiit.rounds} varv` : ''}
            </div>
            {hiit.note && <div class="muted small-text">{hiit.note}</div>}
            <ol class="hiit-list">
              {hiit.items.map((it, k) => (
                <li key={k}>{it}</li>
              ))}
            </ol>
            {hiit.kind === 'intervals' && (
              <div class="muted small-text">
                {hiit.rounds} varv × {hiit.items.length} övningar, {hiit.workSec} s arbete / {hiit.restSec} s vila (ca{' '}
                {Math.round((hiit.rounds * hiit.items.length * (hiit.workSec + hiit.restSec) - hiit.restSec) / 60)} min)
              </div>
            )}
            {session.hiit ? (
              <div class="result-line">
                <span class="tag ok">Klar</span>
                <span> {hiitResultText(session.hiit)}</span>
                {session.hiit.note && <span class="muted"> · {session.hiit.note}</span>}
                <button class="btn ghost small" onClick={openHiit}>
                  Kör igen
                </button>
              </div>
            ) : (
              <button class="btn primary xl" onClick={openHiit}>
                {hiit.kind === 'flow' ? 'Starta flödet' : `Starta ${{ emom: 'EMOM', e2mom: 'E2MOM', amrap: 'AMRAP', fortime: 'På tid', intervals: 'intervaller' }[hiit.kind]}`}
              </button>
            )}
            {!session.hiit && hiitPool(session.dayId).length > 1 && (
              <button class="btn ghost small swap" onClick={() => onChange((s) => swapHiit(s))}>
                Byt upplägg
              </button>
            )}
          </section>
        </>
      )}

      <div class="finish">
        <div class="muted tnum">
          {totalSets > 0 && `${doneSets} av ${totalSets} set klara`}
          {totalSets > 0 && session.hiit ? ' · ' : ''}
          {session.hiit ? (hiit?.kind === 'flow' ? 'Flöde klart' : 'HIIT klar') : ''}
        </div>
        {confirm === 'finish' ? (
          <div class="row gap">
            <button class="btn primary grow" onClick={onFinish}>
              Ja, avsluta
            </button>
            <button class="btn grow" onClick={() => setConfirm(null)}>
              Tillbaka
            </button>
          </div>
        ) : confirm === 'discard' ? (
          <div class="row gap">
            <button class="btn danger grow" onClick={onDiscard}>
              Ja, släng passet
            </button>
            <button class="btn grow" onClick={() => setConfirm(null)}>
              Behåll
            </button>
          </div>
        ) : (
          <div class="row gap">
            <button
              class="btn primary grow xl"
              onClick={() => (doneSets < totalSets ? setConfirm('finish') : onFinish())}
            >
              Avsluta pass
            </button>
            <button class="btn ghost" onClick={() => setConfirm('discard')}>
              Släng
            </button>
          </div>
        )}
        {confirm === 'finish' && doneSets < totalSets && (
          <div class="warn-text small-text">{totalSets - doneSets} set är inte markerade som klara. De räknas inte i progressionen.</div>
        )}
      </div>

      {(restState || restDone) && (
        <div class={'rest-bar' + (restDone ? ' ready' : '')} role="status">
          {restDone ? (
            <div class="rest-label">Redo för nästa set</div>
          ) : (
            <>
              <div class="rest-clock tnum">{fmtClock(restRemaining)}</div>
              <div class="rest-label">Vila</div>
              <button
                class="btn small"
                onClick={() => {
                  const remaining = engine.plan ? Math.max(0, engine.plan.totalMs - engine.elapsed()) : 0;
                  startRest(Math.round(remaining / 1000) + 15);
                }}
              >
                +15 s
              </button>
              <button class="btn small" onClick={() => engine.stop()}>
                Hoppa över
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Passets längd hittills, t.ex. "12 min". Uppdateras själv så att resten av passvyn slipper ritas om. */
function Elapsed({ since }: { since: number }) {
  useInterval(true, 15000);
  const min = Math.max(0, Math.floor((Date.now() - since) / 60000));
  return (
    <div class="muted tnum" title={`Startade ${fmtTime(since)}`}>
      {min < 180 ? `${min} min` : fmtTime(since)}
    </div>
  );
}

interface StepperProps {
  label: string;
  value: number | null;
  step: number;
  decimals?: boolean;
  allowNegative?: boolean;
  onChange: (v: number | null) => void;
}

function Stepper({ label, value, step, decimals, allowNegative, onChange }: StepperProps) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value === null ? '' : fmtKg(value));
  const bump = (d: number) => {
    const base = value ?? 0;
    let n = Math.round((base + d) * 100) / 100;
    if (!allowNegative && n < 0) n = 0;
    onChange(n);
    setText(null);
  };
  return (
    <div class="stepper">
      <button class="step" onClick={() => bump(-step)} aria-label={`Minska ${label}`}>
        −
      </button>
      <div class="stepper-mid">
        <input
          class="num-input tnum"
          inputMode={decimals ? 'decimal' : 'numeric'}
          value={shown}
          placeholder="–"
          onFocus={(e) => (e.currentTarget as HTMLInputElement).select()}
          onInput={(e) => {
            const t = (e.currentTarget as HTMLInputElement).value;
            setText(t);
            onChange(parseNum(t));
          }}
          onBlur={() => setText(null)}
          aria-label={label}
        />
        <div class="stepper-label">{label}</div>
      </div>
      <button class="step" onClick={() => bump(step)} aria-label={`Öka ${label}`}>
        +
      </button>
    </div>
  );
}
