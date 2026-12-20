import type { DayId, Session, Settings } from '../types';
import { ExtraIcon, HomeBg } from './parts';
import { DAYS, EXTRA_DAYS, estimateMinutes, getDay, hiitTitleFor } from '../data/program';
import { describeItem } from '../logic/preview';
import { weekDays } from '../logic/stats';
import { useLive } from '../hooks';
import { lastDoneSets, previewNext } from '../db';

interface Props {
  done: Session[];
  next: DayId;
  settings: Settings;
  onStart: (day: DayId) => void;
  onBack: () => void;
}

/** Passväljaren: föreslaget pass överst, sedan övriga pass. Nås med Träna på startsidan. */
export function Pick({ done, next, settings, onStart, onBack }: Props) {
  const now = Date.now();
  const day = getDay(next);
  const preview = useLive(() => previewNext(next), [next, done.length, settings.blockIndex, settings.deloadRemaining]);
  const last = useLive(lastDoneSets, [done.length]);
  const trainedToday = weekDays(done, now).some((d) => d.today && d.dayId);
  const rows = preview?.items.map((it, i) => describeItem(it, preview.strength[i], last?.[it.exerciseId]));
  const deload = settings.deloadRemaining > 0;

  const hiit = preview?.hiitSpec;
  let moments = preview?.items.length ?? 0;
  let momentLabel = 'övningar';
  if (moments === 0 && hiit?.kind === 'flow') {
    moments = hiit.items.length;
    momentLabel = 'steg';
  }
  const kick = trainedToday ? 'Föreslås härnäst' : 'Föreslaget idag';

  return (
    <div class="screen home">
      <HomeBg />
      <header class="h-top">
        <div>
          <button class="h-back" onClick={onBack} aria-label="Tillbaka till Hem">
            ‹ Hem
          </button>
          <div class="h-brand">Välj pass</div>
        </div>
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
          <div class="h-kick">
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
              <dd class="tnum">{settings.blockIndex + 1}</dd>
            </div>
          )}
          {moments > 0 && (
            <div>
              <dt>{momentLabel}</dt>
              <dd class="tnum">{moments}</dd>
            </div>
          )}
        </dl>

        {rows && preview && (
          <p class="h-lifts">
            {[...rows.map((r) => r.name), ...(preview.hiitSpec ? [preview.hiitSpec.name ?? hiitTitleFor(preview.hiitSpec)] : [])].join('  ·  ')}
          </p>
        )}

        <button class="h-cta" onClick={() => onStart(next)}>
          <span>Starta pass {day.id}</span>
          <span class="h-cta-go" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </span>
        </button>
      </section>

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
    </div>
  );
}
