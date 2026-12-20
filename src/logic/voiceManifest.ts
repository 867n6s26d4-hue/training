import { CORE_FLOWS, FLOWS } from '../data/extras';
import { expandFlow } from './timerPlan';
import { FIXED_CLIPS, clipsForTitle } from './voice';
import type { Clip } from './voice';

/** Alla klipp som flödespassen kan be om, utan dubletter */
export function voiceManifest(): Clip[] {
  const byId = new Map<string, Clip>();
  FIXED_CLIPS.forEach((c) => byId.set(c.id, c));
  for (const spec of [...FLOWS, ...CORE_FLOWS]) {
    if (spec.kind !== 'flow') continue;
    for (const s of expandFlow(spec.steps)) clipsForTitle(s.title).forEach((c) => byId.set(c.id, c));
  }
  return [...byId.values()];
}
