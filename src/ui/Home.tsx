import { useState } from 'preact/hooks';
import type { DayId, Session, Settings } from '../types';
import { DAYS, EXTRA_DAYS, estimateMinutes, getDay, hiitTitleFor } from '../data/program';
import { describeItem } from '../logic/preview';
import { weekDays, weekStreak } from '../logic/stats';
import { useLive } from '../hooks';
import { lastDoneSets, previewNext } from '../db';

interface Props {
  active: Session | undefined;
  done: Session[];
  next: DayId;
  deloadSuggested: boolean;
  settings: Settings;
  onStart: (day: DayId) => void;
  onResume: () => void;
  /** Kastar det pågående passet (utan att logga det) */
  onDiscardActive: () => void;
  onSetDeload: (on: boolean) => void;
}

const WEEKDAYS = ['M', 'T', 'O', 'T', 'F', 'L', 'S'];
/** Antal pass i A → B → C-rotationen per vecka. Extrapassen räknas inte mot målet. */
const WEEK_GOAL = 3;
const dateFmt = new Intl.DateTimeFormat('sv-SE', { weekday: 'long', day: 'numeric', month: 'long' });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Ikoner till extrapassen, ritade för 24 × 24 */
function ExtraIcon({ id }: { id: DayId }) {
  const common = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true } as const;
  if (id === 'M')
    return (
      <svg {...common}>
        <path d="M3 9c3-4 6-4 9 0s6 4 9 0M3 15c3-4 6-4 9 0s6 4 9 0" />
      </svg>
    );
  if (id === 'L')
    return (
      <svg {...common}>
        <path d="M2.5 12h19M5.5 7v10M8.5 9v6M15.5 9v6M18.5 7v10" />
      </svg>
    );
  if (id === 'K')
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" stroke-dasharray="11 6" />
        <circle cx="12" cy="12" r="2.5" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M4 10c0-3 3-5 8-5s8 2 8 5M12 5v14M7 19h10" />
    </svg>
  );
}

function Flame() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2c1 3.5-1.500 5-3 7.200C7.600 11.300 7 12.700 7 14.500 7 17.500 9.200 20 12 20s5-2.500 5-5.500c0-1.800-.800-3.200-1.800-4.500-.300 1.400-1 2.200-2 2.500.600-3.800-.300-7.700-1.200-10.500z" />
    </svg>
  );
}

/** Tre segment, ett per pass i veckomålet. Fyllda segment ritas upp en gång när sidan visas. */
function GoalRing({ count }: { count: number }) {
  const R = 36;
  const C = 44;
  const gap = 16;
  const arc = (i: number) => {
    const a0 = ((-90 + i * (360 / WEEK_GOAL) + gap / 2) * Math.PI) / 180;
    const a1 = ((-90 + (i + 1) * (360 / WEEK_GOAL) - gap / 2) * Math.PI) / 180;
    const p = (a: number) => `${(C + R * Math.cos(a)).toFixed(2)} ${(C + R * Math.sin(a)).toFixed(2)}`;
    return `M ${p(a0)} A ${R} ${R} 0 0 1 ${p(a1)}`;
  };
  return (
    <div class="h-ring" role="img" aria-label={`${count} av ${WEEK_GOAL} pass den här veckan`}>
      <svg viewBox="0 0 88 88" width="88" height="88">
        {Array.from({ length: WEEK_GOAL }, (_, i) => (
          <path key={'t' + i} d={arc(i)} class="h-ring-track" pathLength={1} />
        ))}
        {Array.from({ length: Math.min(count, WEEK_GOAL) }, (_, i) => (
          <path key={'f' + i} d={arc(i)} class="h-ring-fill" pathLength={1} style={{ animationDelay: `${120 + i * 140}ms` }} />
        ))}
      </svg>
      <div class="h-ring-mid">
        <b class="tnum">{count}</b>
        <span>av {WEEK_GOAL}</span>
      </div>
    </div>
  );
}

export function Home({ active, done, next, deloadSuggested, settings, onStart, onResume, onDiscardActive, onSetDeload }: Props) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const now = Date.now();
  const heroDay = active ? active.dayId : next;
  const day = getDay(heroDay);
  const preview = useLive(() => previewNext(heroDay), [heroDay, done.length, settings.blockIndex, settings.deloadRemaining]);
  const last = useLive(lastDoneSets, [done.length]);
  const streak = weekStreak(done.map((s) => s.startedAt), now);
  const days = weekDays(done, now);
  const trainedToday = days.some((d) => d.today && d.dayId);
  const rows = preview?.items.map((it, i) => describeItem(it, preview.strength[i], last?.[it.exerciseId]));
  const weekMain = days.flatMap((d) => d.dayIds).filter((id) => id === 'A' || id === 'B' || id === 'C').length;
  const deload = active ? active.deload : settings.deloadRemaining > 0;

  // Tredje nyckeltalet: övningar i styrkedelen, annars antal steg i ett flöde
  const hiit = preview?.hiitSpec;
  let moments = preview?.items.length ?? 0;
  let momentLabel = 'övningar';
  if (moments === 0 && hiit?.kind === 'flow') {
    moments = hiit.items.length;
    momentLabel = 'steg';
  }
  const kick = active ? 'Pågående pass' : trainedToday ? 'Nästa pass' : 'Dagens pass';

  return (
    <div class="screen home">
      <div class="h-bg" aria-hidden="true">
        <svg class="h-bg-rings" viewBox="0 0 200 200" fill="none">
          <circle cx="100" cy="100" r="96" stroke="rgba(198,241,53,0.16)" stroke-width="1.5" />
          <circle cx="100" cy="100" r="78" stroke="rgba(198,241,53,0.12)" stroke-width="1" />
          <circle cx="100" cy="100" r="60" stroke="rgba(198,241,53,0.10)" stroke-width="1" />
          <circle cx="100" cy="100" r="42" stroke="rgba(198,241,53,0.08)" stroke-width="1" />
          <circle cx="100" cy="100" r="24" stroke="rgba(198,241,53,0.07)" stroke-width="1" />
        </svg>
      </div>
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

      <section class="h-hero">
        <svg class="h-plate" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="97" class="pr pr1" />
          <circle cx="100" cy="100" r="80" class="pr pr2" />
          <circle cx="100" cy="100" r="63" class="pr pr3" />
          <circle cx="100" cy="100" r="46" class="pr pr4" />
          <defs>
            <mask id="plate-letter" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">
              <text x="100" y="138" text-anchor="middle" class="h-plate-glyph" fill="#fff" stroke="#fff" stroke-width="4.5" stroke-linejoin="round">
                {day.id}
              </text>
              <text x="100" y="138" text-anchor="middle" class="h-plate-glyph" fill="#000">
                {day.id}
              </text>
            </mask>
          </defs>
          <rect width="200" height="200" class="h-plate-letter" mask="url(#plate-letter)" />
        </svg>

        <div class="h-head">
          <div class={'h-kick' + (active ? ' live' : '')}>
            {active && <i aria-hidden="true" />}
            {kick}
            {deload && <span class="h-deload">Deload</span>}
          </div>
          <h1 class="h-name">{day.title}</h1>
        </div>

        <dl class="h-stats">
          <div>
            <dt>min</dt>
            <dd class="tnum">{estimateMinutes(day, preview?.hiitSpec)}</dd>
          </div>
          {!day.extra && (
            <div>
              <dt>block</dt>
              <dd class="tnum">{(active ? active.block : settings.blockIndex) + 1}</dd>
            </div>
          )}
          {moments > 0 && (
            <div>
              <dt>{momentLabel}</dt>
              <dd class="tnum">{moments}</dd>
            </div>
          )}
        </dl>

        {!active && rows && preview && (
          <p class="h-lifts">
            {[...rows.map((r) => r.name), ...(preview.hiitSpec ? [preview.hiitSpec.name ?? hiitTitleFor(preview.hiitSpec)] : [])].join('  ·  ')}
          </p>
        )}

        <button class="h-cta" onClick={() => (active ? onResume() : onStart(heroDay))}>
          <span>{active ? 'Fortsätt passet' : `Starta pass ${day.id}`}</span>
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

      <section class="h-week" aria-label="Veckans pass">
        <GoalRing count={weekMain} />
        <div class="h-strip">
          {days.map((d, i) => (
            <div class={'h-day' + (d.today ? ' today' : '')} key={i}>
              <span>{WEEKDAYS[i]}</span>
              <div class={'h-pill' + (d.dayIds.length ? ' done' : '')} role={d.dayIds.length ? 'img' : undefined} aria-label={d.dayIds.length ? `${d.dayIds.length} pass: ${d.dayIds.join(', ')}` : undefined}>
                {d.dayIds.slice(0, 3).map((id, k) => (
                  <b key={k}>{id}</b>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {!active && (
        <section class="h-more">
          <h2>Andra pass</h2>
          <div class="h-abc">
            {DAYS.map((d) => (
              <button key={d.id} onClick={() => onStart(d.id)} aria-label={`Starta pass ${d.id}: ${d.title}`} title={d.title}>
                <b>{d.id}</b>
                <span class="tnum">ca {estimateMinutes(d)} min</span>
              </button>
            ))}
          </div>
          <div class="h-extras">
            {EXTRA_DAYS.map((d) => (
              <button key={d.id} onClick={() => onStart(d.id)} aria-label={`Starta ${d.name}: ${d.focus}, ca ${estimateMinutes(d)} min`} title={`${d.name}, ca ${estimateMinutes(d)} min`}>
                <i>
                  <ExtraIcon id={d.id} />
                </i>
                <b>{d.name}</b>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
