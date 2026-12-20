import type { DayDef, DayId, Session, Settings } from '../types';
import { ExtraIcon, HomeBg } from './parts';
import { DAYS, EXTRA_DAYS, estimateMinutes } from '../data/program';

interface Props {
  done: Session[];
  next: DayId;
  settings: Settings;
  onStart: (day: DayId) => void;
  onBack: () => void;
}

/** Passväljaren: alla pass som lika stora knappar. Föreslaget pass är fyllt i lime, övriga är mörka. */
export function Pick({ next, settings, onStart, onBack }: Props) {
  const deload = settings.deloadRemaining > 0;
  const all: DayDef[] = [...DAYS, ...EXTRA_DAYS];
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

      <div class="pk-list">
        {all.map((d) => {
          const suggested = d.id === next;
          const mins = estimateMinutes(d);
          return (
            <button
              key={d.id}
              class={'pk-btn' + (suggested ? ' suggested' : '')}
              onClick={() => onStart(d.id)}
              aria-label={`Starta ${d.extra ? d.name : `pass ${d.id}: ${d.title}`}, ca ${mins} min${suggested ? ', föreslaget' : ''}`}
            >
              <span class="pk-badge" aria-hidden="true">
                {d.extra ? <ExtraIcon id={d.id} /> : <b>{d.id}</b>}
              </span>
              <span class="pk-txt">
                <b>{d.extra ? d.name : d.title}</b>
                <small>
                  {suggested ? 'Föreslaget · ' : ''}ca {mins} min{suggested && deload ? ' · Deload' : ''}
                </small>
              </span>
              <svg class="pk-go" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}
