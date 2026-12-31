import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AppDB,
  deloadSuggested,
  exportAll,
  finishSession,
  getSettings,
  importAll,
  listDoneSessions,
  saveSession,
  startSession,
  suggestNextDay,
  useDb,
  getActiveSession,
  setDeload,
  swapAccessory,
  swapHiit,
  loadStates,
  lastDoneSets,
} from '../src/db';

let n = 0;
beforeEach(() => {
  useDb(new AppDB('test-' + n++));
});

async function completeAll(id: number, weights: Record<string, number>, repsOverride?: Record<string, number[]>) {
  const s = (await getActiveSession())!;
  expect(s.id).toBe(id);
  for (const ex of s.strength) {
    ex.sets.forEach((set, i) => {
      if (ex.exerciseId in weights) set.weight = weights[ex.exerciseId];
      const o = repsOverride?.[ex.exerciseId];
      if (o) set.reps = o[i] ?? set.reps;
      set.done = true;
    });
  }
  await saveSession(s);
}

describe('pass och progression', () => {
  it('första passet har tomma vikter, sedan förvalda och progression efter slutfört pass', async () => {
    const s1 = await startSession('A', 1000);
    expect(s1.strength[0].sets).toHaveLength(4);
    expect(s1.strength[0].sets[0].weight).toBeNull();
    expect(s1.strength[0].sets[0].reps).toBe(5);
    await completeAll(s1.id!, { squat: 60, bench: 40 }, { ringrow: [10, 10, 10] });
    const done = await finishSession(s1.id!, 2000);
    expect(done.status).toBe('done');
    expect(done.changes?.find((c) => c.exerciseId === 'squat')).toMatchObject({ from: 60, to: 65, reason: 'up' });
    expect(done.changes?.find((c) => c.exerciseId === 'ringrow')?.harder).toBe(true);

    const s2 = await startSession('A', 3000);
    expect(s2.strength[0].sets[0].weight).toBe(65);
    expect(s2.strength[1].sets[0].weight).toBe(42.5);
  });

  it('startSession återanvänder ett pågående pass', async () => {
    const a = await startSession('B', 1000);
    const b = await startSession('A', 2000);
    expect(b.id).toBe(a.id);
    expect(b.dayId).toBe('B');
  });

  it('nästa pass roterar A → B → C → A', async () => {
    expect(await suggestNextDay()).toBe('A');
    for (const [day, next] of [['A', 'B'], ['B', 'C'], ['C', 'A']] as const) {
      const s = await startSession(day, Date.now());
      await completeAll(s.id!, {});
      await finishSession(s.id!);
      expect(await suggestNextDay()).toBe(next);
    }
  });

  it('komplementövningar och HIIT roterar medan baslyften ligger fast inom blocket', async () => {
    const ids = async (day: 'A' | 'B' | 'C') => {
      const s = await startSession(day, Date.now());
      const r = { items: s.items.map((i) => i.exerciseId), hiit: s.hiitSpec!.name, hiitKind: s.hiitSpec!.kind };
      await completeAll(s.id!, {});
      await finishSession(s.id!);
      return r;
    };
    const a1 = await ids('A');
    const a2 = await ids('A');
    const a3 = await ids('A');
    const a4 = await ids('A');
    expect(a1.items).toEqual(['squat', 'bench', 'ringrow']);
    expect(a2.items).toEqual(['squat', 'bench', 'dbrow']);
    expect(a3.items).toEqual(['squat', 'bench', 'bandrow']);
    expect(a4.items).toEqual(a1.items);
    expect(new Set([a1.hiit, a2.hiit, a3.hiit, a4.hiit]).size).toBe(4);
    expect(a1.hiitKind).not.toBe(a2.hiitKind);
    expect(a2.hiitKind).not.toBe(a3.hiitKind);
    // pass B påverkas inte av hur många A som gjorts
    expect((await ids('B')).items).toEqual(['deadlift', 'inclinepress', 'bulgarian']);
  });

  it('deload gäller tre pass, ger färre set utan progression, och byter block när den är klar', async () => {
    await setDeload(true);
    for (const day of ['A', 'B', 'C'] as const) {
      const before = await getSettings();
      expect(before.blockIndex).toBe(0);
      const s = await startSession(day, 5000);
      expect(s.deload).toBe(true);
      expect(s.strength[0].sets.length).toBeLessThan(s.items[0].sets);
      await completeAll(s.id!, { squat: 100, deadlift: 100, chins: 0 });
      const done = await finishSession(s.id!, 6000);
      expect(done.changes?.every((c) => c.reason === 'skipped')).toBe(true);
    }
    const after = await getSettings();
    expect(after.deloadRemaining).toBe(0);
    expect(after.blockIndex).toBe(1);
    expect(after.lastDeloadAt).toBe(6000);
    // ingen progression från deload
    expect((await loadStates()).squat).toBeUndefined();
    // nytt block: andra baslyft, normalt pass
    const a = await startSession('A', 7000);
    expect(a.deload).toBe(false);
    expect(a.block).toBe(1);
    expect(a.items.map((i) => i.exerciseId).slice(0, 2)).toEqual(['dbsquat', 'dbbench']);
    await completeAll(a.id!, {});
    await finishSession(a.id!);
    const c = await startSession('C', 8000);
    expect(c.items.map((i) => i.exerciseId)).toEqual(['supchins', expect.any(String), 'singlerdl']);
  });

  it('avbruten deload (ångra) byter inte block', async () => {
    await setDeload(true);
    await setDeload(false);
    expect((await getSettings()).deloadRemaining).toBe(0);
    expect((await getSettings()).blockIndex).toBe(0);
  });

  it('byta komplementövning och HIIT i ett pågående pass', async () => {
    const s = await startSession('B', 1000);
    expect(s.items[1].exerciseId).toBe('inclinepress');
    const states = await loadStates();
    const last = await lastDoneSets();
    const s2 = swapAccessory(s, 1, states, last);
    expect(s2.items[1].exerciseId).toBe('floorpress');
    expect(s2.strength[1].exerciseId).toBe('floorpress');
    // baslyft kan inte bytas
    expect(swapAccessory(s, 0, states, last)).toBe(s);
    // inte efter att ett set är klart
    s2.strength[1].sets[0].done = true;
    expect(swapAccessory(s2, 1, states, last)).toBe(s2);
    const h = swapHiit(s);
    expect(h.hiitVariant).toBe(1);
    expect(h.hiitSpec).not.toBe(s.hiitSpec);
    expect(swapHiit({ ...h, hiit: { kind: 'intervals', completed: true } })).toEqual({ ...h, hiit: { kind: 'intervals', completed: true } });
  });

  it('föreslår deload efter minst 5 veckor och 6 pass', async () => {
    const week = 7 * 24 * 3600 * 1000;
    for (let i = 0; i < 6; i++) {
      const s = await startSession('A', 1000 + i * week);
      await completeAll(s.id!, {});
      await finishSession(s.id!, 2000 + i * week);
    }
    expect(await deloadSuggested(1000 + 4 * week)).toBe(false);
    expect(await deloadSuggested(1000 + 6 * week)).toBe(true);
  });
});

describe('extrapass utanför A → B → C', () => {
  it('rörlighet och axlar + core påverkar inte nästa pass i cykeln', async () => {
    const a = await startSession('A', 1000);
    await completeAll(a.id!, {});
    await finishSession(a.id!, 2000);
    expect(await suggestNextDay()).toBe('B');
    for (const extra of ['S', 'R', 'M', 'L', 'K'] as const) {
      const e = await startSession(extra, 3000);
      await completeAll(e.id!, {});
      await finishSession(e.id!, 4000);
      expect(await suggestNextDay()).toBe('B');
    }
    // och rotationen fortsätter som vanligt
    const b = await startSession('B', 5000);
    await completeAll(b.id!, {});
    await finishSession(b.id!, 6000);
    expect(await suggestNextDay()).toBe('C');
  });

  it('axlar har tre övningar och avslutas med axelrörlighet, core har tre utan flöde, och rörlighet har ett flöde utan styrka', async () => {
    const r = await startSession('R', 500);
    expect(r.items.map((x) => x.slot)).toEqual(['plank', 'antirot', 'hang']);
    expect(r.hiitSpec).toBeUndefined();
    await completeAll(r.id!, {});
    await finishSession(r.id!, 900);
    const s = await startSession('S', 1000);
    expect(s.items).toHaveLength(3);
    expect(s.hiitSpec?.kind).toBe('flow');
    expect(s.hiitSpec?.name).toBe('Axelrörlighet');
    expect(s.strength.every((e) => e.sets.length === 3)).toBe(true);
    expect(swapHiit(s)).toBe(s);
    await completeAll(s.id!, {});
    await finishSession(s.id!, 2000);
    const m = await startSession('M', 3000);
    expect(m.items).toHaveLength(0);
    expect(m.hiitSpec?.kind).toBe('flow');
  });

  it('rörlighetsflödena roterar mellan passen och kan bytas', async () => {
    const names: (string | undefined)[] = [];
    for (let i = 0; i < 3; i++) {
      const m = await startSession('M', 1000 + i);
      names.push(m.hiitSpec?.name);
      const act = (await getActiveSession())!;
      act.hiit = { kind: 'flow', completed: true };
      await saveSession(act);
      await finishSession(m.id!, 2000 + i);
    }
    expect(new Set(names).size).toBe(3);
    const m4 = await startSession('M', 9000);
    expect(m4.hiitSpec?.name).toBe(names[0]);
    expect(swapHiit(m4).hiitSpec?.name).toBe(names[1]);
  });

  it('deload gäller inte extrapass och räknas inte ner av dem', async () => {
    await setDeload(true);
    const s = await startSession('S', 1000);
    expect(s.deload).toBe(false);
    expect(s.strength.every((e) => e.sets.length === 3)).toBe(true);
    await completeAll(s.id!, {});
    await finishSession(s.id!, 2000);
    expect((await getSettings()).deloadRemaining).toBe(3);
  });

  it('axelövningar får egen progression, och tidshåll ger svårare variant på toppen', async () => {
    const s = await startSession('S', 1000);
    await completeAll(s.id!, { erside: 2.5 });
    const done = await finishSession(s.id!, 2000);
    expect(done.changes?.find((c) => c.exerciseId === 'erside')).toMatchObject({ reason: 'hold' });
    const r = await startSession('R', 3000);
    await completeAll(r.id!, {}, { plank: [60, 60, 60] });
    const doneR = await finishSession(r.id!, 4000);
    expect(doneR.changes?.find((c) => c.exerciseId === 'plank')?.harder).toBe(true);
    const states = await loadStates();
    expect(states.erside?.weight).toBe(2.5);
  });

  it('deloadförslaget räknar bara pass i cykeln', async () => {
    for (let i = 0; i < 5; i++) {
      const s = await startSession('A', 1000 + i);
      await completeAll(s.id!, {});
      await finishSession(s.id!, 2000 + i);
    }
    for (let i = 0; i < 3; i++) {
      const s = await startSession('S', 3000 + i);
      await completeAll(s.id!, {});
      await finishSession(s.id!, 4000 + i);
    }
    const later = Date.now() + 8 * 7 * 24 * 3600 * 1000;
    expect(await deloadSuggested(later)).toBe(false);
    const s = await startSession('B', 5000);
    await completeAll(s.id!, {});
    await finishSession(s.id!, 6000);
    expect(await deloadSuggested(later)).toBe(true);
  });
});

describe('export och import', () => {
  it('rundtur bevarar data och vägrar trasiga filer utan att radera något', async () => {
    const s = await startSession('C', 1000);
    await completeAll(s.id!, { chins: 0, rdl: 50 });
    await finishSession(s.id!, 2000);
    const exp = JSON.parse(JSON.stringify(await exportAll()));
    expect(exp.sessions).toHaveLength(1);

    useDb(new AppDB('test-' + n++));
    expect((await listDoneSessions()).length).toBe(0);
    await importAll(exp);
    const back = await listDoneSessions();
    expect(back).toHaveLength(1);
    expect(back[0].changes?.length).toBe(3);

    await expect(importAll({ app: 'nåt annat' })).rejects.toThrow();
    await expect(importAll({ ...exp, sessions: [{ foo: 1 }] })).rejects.toThrow();
    expect((await listDoneSessions()).length).toBe(1);
  });
  it('extrapassen (M, S, L, K) följer med i en import', async () => {
    let t = 1000;
    for (const id of ['A', 'M', 'S', 'R', 'L', 'K'] as const) {
      const s = await startSession(id, t);
      await finishSession(s.id!, t + 500);
      t += 100000;
    }
    const exp = JSON.parse(JSON.stringify(await exportAll()));
    useDb(new AppDB('test-' + n++));
    await importAll(exp);
    expect((await listDoneSessions()).map((s) => s.dayId).sort()).toEqual(['A', 'K', 'L', 'M', 'R', 'S']);
    await expect(importAll({ ...exp, sessions: [{ ...exp.sessions[0], dayId: 'X' }] })).rejects.toThrow();
  });
});

describe('migrering: dagligt bål i äldre reps-format', () => {
  it('bygger om ett pågående pass så att det går att öppna, och lämnar avslutade pass orörda', async () => {
    const stores = { sessions: '++id, dayId, status, startedAt', exerciseState: 'exerciseId', settings: 'key' };
    const old = new Dexie('mig-' + n);
    old.version(2).stores(stores);
    const base = { dayId: 'K', deload: false, block: 0, hiitVariant: 0, variants: { k1: 0 } };
    const item = { exerciseId: 'kplank', sets: 2, repsMin: 60, repsMax: 60, restSec: 0, progression: { kind: 'fixed' }, slot: 'k1', role: 'main' };
    const log = { exerciseId: 'kplank', sets: [{ weight: null, reps: 60, done: true }] };
    await old.table('sessions').bulkAdd([
      { ...base, startedAt: 1, status: 'done', endedAt: 2, items: [item], strength: [log] },
      { ...base, startedAt: 3, status: 'active', items: [item], strength: [log] },
    ]);
    old.close();
    useDb(new AppDB('mig-' + n));
    const a = (await getActiveSession())!;
    expect(a.dayId).toBe('K');
    expect(a.items).toEqual([]);
    expect(a.strength).toEqual([]);
    expect(a.hiitSpec?.kind).toBe('flow');
    const done = await listDoneSessions();
    expect(done).toHaveLength(1);
    expect(done[0].items[0].exerciseId).toBe('kplank');
  });
});
