import { beforeAll, describe, expect, it } from 'vitest';
import { canonicalResponse, type Exercise } from './exercises';
import { generateLesson, type Lesson } from './lesson';
import { answer, current, firstTryAccuracy, progress, startSession } from './session';
import { completeLesson } from './complete';
import { lexicon, skill1 } from './__fixtures__/mini';
import { initSrs, review } from './srs';
import { newLangProgress, newProfile, type Profile } from './types';

beforeAll(async () => { await initSrs(); });

const T0 = Date.UTC(2026, 0, 1);
function studied() {
  const lp = newLangProgress('es');
  for (const k of skill1.kcs) lp.kcs[k] = { card: review(undefined, 3, T0), seen: 1, wrong: 0, introducedAt: T0 };
  return lp;
}

const wrongResponse = (ex: Exercise) =>
  ex.kind === 'type' || ex.kind === 'bank' || ex.kind === 'dictation' || ex.kind === 'listen-tap' || ex.kind === 'cloze-type' || ex.kind === 'transform'
    ? { kind: 'text' as const, text: 'zzz qqq' }
    : ex.kind === 'mark-all' ? { kind: 'multi' as const, indices: [] }
    : ex.kind === 'match' ? { kind: 'match' as const, mismatched: [ex.kcs[0]!] }
    : { kind: 'choice' as const, index: ex.kind === 'spot-error' ? (ex.wrong + 1) % ex.words.length : ('answer' in ex ? ((ex.answer as number) + 1) % 3 : 0) };

function learnLesson(seed = 1): Lesson {
  return generateLesson({ kind: 'learn', lang: 'es', skill: skill1, level: 0, batch: 1, batchesIntroduced: 0, lp: newLangProgress('es'), lexicon, now: T0, seed });
}

describe('session', () => {
  it('re-queues a mistake at the end and the progress bar never goes back', () => {
    const l = learnLesson();
    let s = startSession(l, T0);
    let last = 0;
    let missedOnce = false;
    while (current(s)) {
      const ex = current(s)!;
      const wrong = !missedOnce && ex.kind !== 'intro' && ex.kind !== 'match';
      if (wrong) missedOnce = true;
      const before = s.queue.length;
      ({ session: s } = answer(s, wrong ? wrongResponse(ex) : canonicalResponse(ex), { lang: 'es' }));
      if (wrong) {
        expect(s.queue.length).toBe(before + 1);
        expect(s.queue[s.queue.length - 1]!.id).toMatch(/~r1$/);
      }
      expect(progress(s)).toBeGreaterThanOrEqual(last);
      last = progress(s);
    }
    expect(s.status).toBe('complete');
    expect(progress(s)).toBe(1);
    expect(firstTryAccuracy(s)).toBeLessThan(1);
  });

  it('test-outs fail on the third mistake', () => {
    const l = generateLesson({ kind: 'test-out', lang: 'es', skill: skill1, level: 0, lp: newLangProgress('es'), lexicon, now: T0, seed: 5 });
    let s = startSession(l, T0);
    for (let i = 0; i < 3; i++) ({ session: s } = answer(s, wrongResponse(current(s)!), { lang: 'es' }));
    expect(s.status).toBe('failed');
  });

  it('"can\'t listen now" drops the remaining listening exercises', () => {
    const l = generateLesson({ kind: 'deepen', lang: 'es', skill: skill1, level: 3, batchesIntroduced: 2, lp: studied(), lexicon, now: T0 + 86_400_000, seed: 11 });
    let s = startSession(l, T0);
    ({ session: s } = answer(s, { kind: 'skip', reason: 'cant-listen' }, { lang: 'es' }));
    expect(s.queue.slice(s.pos).some((e) => ['dictation', 'listen-tap', 'minimal-pair'].includes(e.kind))).toBe(false);
    expect(s.listenSkipped).toBe(true);
  });
});

describe('completing lessons', () => {
  it('learn lessons introduce batches, then award the first crown with coins', () => {
    let profile: Profile = { ...newProfile(T0), dailyGoal: 20 };
    let lp = newLangProgress('es');
    for (const batch of [1, 2]) {
      const l = generateLesson({ kind: 'learn', lang: 'es', skill: skill1, level: 0, batch, batchesIntroduced: batch - 1, lp, lexicon, now: T0, seed: batch });
      let s = startSession(l, T0);
      while (current(s)) ({ session: s } = answer(s, canonicalResponse(current(s)!), { lang: 'es' }, { ms: 3000 }));
      const out = completeLesson({ profile, lp, session: s, skill: skill1, now: T0 + 60_000, today: '2026-05-01' });
      profile = out.profile; lp = out.lp;
      expect(out.summary.perfect).toBe(true);
      expect(out.summary.xp).toBe(12);
    }
    expect(lp.skills['es-s1u01']!.level).toBe(1);
    expect(lp.skills['es-s1u01']!.batchesIntroduced).toBe(2);
    for (const w of skill1.words) expect(lp.kcs[w.kc]?.card.reps, w.kc).toBeGreaterThan(0);
    // goal 20 met on the second lesson (+2), perfect lessons (+1 each), level-up (+5)
    expect(profile.coins).toBe(2 + 1 + 1 + 5);
    expect(profile.streak.count).toBe(1);
  });

  it('mistakes are recorded and graded Again', () => {
    const lp = newLangProgress('es');
    const l = learnLesson(3);
    let s = startSession(l, T0);
    let missed: Exercise | null = null;
    while (current(s)) {
      const ex = current(s)!;
      const miss = !missed && (ex.kind === 'select' || ex.kind === 'bank');
      if (miss) missed = ex;
      ({ session: s } = answer(s, miss ? wrongResponse(ex) : canonicalResponse(ex), { lang: 'es' }));
    }
    const out = completeLesson({ profile: newProfile(T0), lp, session: s, skill: skill1, now: T0 + 1000, today: '2026-05-01' });
    expect(missed).not.toBeNull();
    expect(out.lp.mistakes).toContain(missed!.source);
    expect(out.summary.perfect).toBe(false);
    expect(out.summary.xp).toBe(10);
    const k = missed!.kcs.find((k) => k.startsWith('es:w:querer') || k.startsWith('es:w:pensar') || k.startsWith('es:w:cerrar') || k.startsWith('es:w:empezar'));
    if (k) expect(out.lp.kcs[k]!.wrong).toBe(1);
  });
});
