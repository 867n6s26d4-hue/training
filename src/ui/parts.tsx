import type { DayId } from '../types';
import type { WeekDay } from '../logic/stats';

export const WEEKDAYS = ['M', 'T', 'O', 'T', 'F', 'L', 'S'];
/** Antal pass i A → B → C-rotationen per vecka. Extrapassen räknas inte mot målet. */
export const WEEK_GOAL = 3;

/** Fast bakgrundslager bakom startsidan och passväljaren */
export function HomeBg() {
  return (
    <div class="h-bg" aria-hidden="true">
      <svg class="h-bg-rings" viewBox="0 0 200 200" fill="none">
        <circle cx="100" cy="100" r="96" stroke="rgba(198,241,53,0.16)" stroke-width="1.5" />
        <circle cx="100" cy="100" r="78" stroke="rgba(198,241,53,0.12)" stroke-width="1" />
        <circle cx="100" cy="100" r="60" stroke="rgba(198,241,53,0.10)" stroke-width="1" />
        <circle cx="100" cy="100" r="42" stroke="rgba(198,241,53,0.08)" stroke-width="1" />
        <circle cx="100" cy="100" r="24" stroke="rgba(198,241,53,0.07)" stroke-width="1" />
      </svg>
    </div>
  );
}

/** Sju dagar med en pill per pass. Dagar med flera pass delas upp. */
export function WeekStrip({ days }: { days: WeekDay[] }) {
  return (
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
  );
}

/** Ikoner till extrapassen, ritade för 24 × 24 */
export function ExtraIcon({ id }: { id: DayId }) {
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
  if (id === 'R')
    return (
      <svg {...common}>
        <rect x="6" y="4" width="12" height="16" rx="4" />
        <path d="M12 4v16M6 9.5h12M6 14.500h12" />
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

export function Flame() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2c1 3.5-1.500 5-3 7.200C7.600 11.300 7 12.700 7 14.500 7 17.500 9.200 20 12 20s5-2.500 5-5.500c0-1.800-.800-3.200-1.800-4.500-.300 1.400-1 2.200-2 2.500.600-3.800-.300-7.700-1.200-10.500z" />
    </svg>
  );
}

/** Tre segment, ett per pass i veckomålet. Fyllda segment ritas upp en gång när sidan visas. */
export function GoalRing({ count, total = WEEK_GOAL, unit = 'pass' }: { count: number; total?: number; unit?: string }) {
  const R = 36;
  const C = 44;
  const gap = total > 4 ? 9 : 16;
  const arc = (i: number) => {
    const a0 = ((-90 + i * (360 / total) + gap / 2) * Math.PI) / 180;
    const a1 = ((-90 + (i + 1) * (360 / total) - gap / 2) * Math.PI) / 180;
    const p = (a: number) => `${(C + R * Math.cos(a)).toFixed(2)} ${(C + R * Math.sin(a)).toFixed(2)}`;
    return `M ${p(a0)} A ${R} ${R} 0 0 1 ${p(a1)}`;
  };
  return (
    <div class="h-ring" role="img" aria-label={`${count} av ${total} ${unit} den här veckan`}>
      <svg viewBox="0 0 88 88" width="88" height="88">
        {Array.from({ length: total }, (_, i) => (
          <path key={'t' + i} d={arc(i)} class="h-ring-track" pathLength={1} />
        ))}
        {Array.from({ length: Math.min(count, total) }, (_, i) => (
          <path key={'f' + i} d={arc(i)} class="h-ring-fill" pathLength={1} style={{ animationDelay: `${120 + i * 140}ms` }} />
        ))}
      </svg>
      <div class="h-ring-mid">
        <b class="tnum">{count}</b>
        <span>av {total}</span>
      </div>
    </div>
  );
}

