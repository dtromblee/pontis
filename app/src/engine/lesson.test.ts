import { beforeAll, describe, expect, it } from 'vitest';
import { canonicalResponse, isProduction, type Exercise } from './exercises';
import { generateLesson, knowledgeOf, type LessonRequest } from './lesson';
import { lexicon, skill0, skill1 } from './__fixtures__/mini';
import { initSrs, review } from './srs';
import { newLangProgress, type LangProgress } from './types';
import { answer, startSession } from './session';

beforeAll(async () => { await initSrs(); });

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);

/** learner who studied the refresher skill 10 days ago (so it is due) and batch 1 of skill1 */
function learner(batchesDone: number): LangProgress {
  const lp = newLangProgress('es');
  for (const k of skill0.kcs) lp.kcs[k] = { card: review(undefined, 3, T0), seen: 1, wrong: 0, introducedAt: T0 };
  for (const w of skill1.words.filter((w) => w.batch <= batchesDone)) lp.kcs[w.kc] = { card: review(undefined, 3, T0 + 5 * DAY), seen: 1, wrong: 0, introducedAt: T0 + 5 * DAY };
  if (batchesDone) lp.kcs['es:g:present-stem-e-ie'] = { card: review(undefined, 3, T0 + 5 * DAY), seen: 1, wrong: 0, introducedAt: T0 + 5 * DAY };
  lp.skills['es-a1u01'] = { level: 1, lessonsDone: 0, batchesIntroduced: 1, mastered: false };
  return lp;
}

function req(over: Partial<LessonRequest>): LessonRequest {
  return {
    kind: 'deepen', lang: 'es', skill: skill1, level: 1, batchesIntroduced: 2, lp: learner(2), lexicon,
    now: T0 + 20 * DAY, seed: 1, reviewSkills: [skill0, skill1], properNouns: new Set(), ...over
  };
}

/** walk the lesson in order, checking each exercise only tests KCs known at that moment */
function assertNoUntaught(lesson: ReturnType<typeof generateLesson>, lp: LangProgress) {
  const know = knowledgeOf(lp, lexicon);
  const introducedGrammar = lesson.introduced.filter((k) => k.includes(':g:'));
  for (const g of introducedGrammar) know.add(g);
  for (const ex of lesson.exercises) {
    if (ex.kind === 'intro') { for (const k of ex.kcs) know.add(k); continue; }
    for (const k of ex.kcs) expect(know.known(k), `${ex.id} tests untaught ${k}`).toBe(true);
  }
}

const graded = (l: { exercises: Exercise[] }) => l.exercises.filter((e) => e.kind !== 'intro');

describe('learn lessons (level 0)', () => {
  it('introduce the batch with intro cards before testing it', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const lp = learner(0);
      const l = generateLesson(req({ kind: 'learn', level: 0, batch: 1, batchesIntroduced: 0, lp, seed }));
      expect(l.exercises.filter((e) => e.kind === 'intro').length).toBe(6);
      expect(l.introduced).toContain('es:w:querer');
      assertNoUntaught(l, lp);
      // nothing from batch 2
      expect(l.exercises.some((e) => e.kcs.includes('es:w:dormir'))).toBe(false);
      // recognition-heavy: no dictation, transform or spot-error
      expect(l.exercises.some((e) => ['dictation', 'transform', 'spot-error'].includes(e.kind))).toBe(false);
      expect(graded(l).length).toBeGreaterThanOrEqual(12);
    }
  });

  it('the second batch may use batch-1 words but introduces only batch-2 words', () => {
    const lp = learner(1);
    const l = generateLesson(req({ kind: 'learn', level: 0, batch: 2, batchesIntroduced: 1, lp, seed: 7 }));
    const intros = l.exercises.filter((e) => e.kind === 'intro').map((e) => e.kcs[0]);
    expect(intros.sort()).toEqual(skill1.words.filter((w) => w.batch === 2).map((w) => w.kc).sort());
    assertNoUntaught(l, lp);
  });
});

describe('deepen lessons', () => {
  it('never test untaught KCs, across many seeds and levels', () => {
    for (let level = 1; level <= 4; level++) for (let seed = 1; seed <= 30; seed++) {
      const r = req({ level, seed });
      assertNoUntaught(generateLesson(r), r.lp);
    }
  });

  it('mix in ~20–25% cross-skill review when something is due', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const l = generateLesson(req({ seed }));
      const g = graded(l);
      const share = g.filter((e) => e.review).length / g.length;
      expect(share).toBeGreaterThanOrEqual(0.15);
      expect(share).toBeLessThanOrEqual(0.27);
      expect(g.filter((e) => e.review).every((e) => e.skill === 'es-a1u01')).toBe(true);
      // reviews are not bunched at the very start
      expect(l.exercises.slice(0, 2).some((e) => e.review)).toBe(false);
    }
  });

  it('skip review when nothing is due', () => {
    const l = generateLesson(req({ now: T0 + 2 * DAY, seed: 3 }));
    expect(graded(l).some((e) => e.review)).toBe(false);
  });

  it('use an item at most twice and never back to back', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const l = generateLesson(req({ seed, level: 2 }));
      const counts = new Map<string, number>();
      let prev = '';
      for (const e of l.exercises) {
        counts.set(e.source, (counts.get(e.source) ?? 0) + 1);
        expect(e.source, `seed ${seed}`).not.toBe(prev);
        prev = e.source;
      }
      for (const [, n] of counts) expect(n).toBeLessThanOrEqual(2);
    }
  });

  it('shift toward production as crowns rise', () => {
    const share = (level: number) => {
      let p = 0, n = 0;
      for (let seed = 1; seed <= 40; seed++) {
        for (const e of graded(generateLesson(req({ level, seed, reviewSkills: [] })))) { n++; if (isProduction(e)) p++; }
      }
      return p / n;
    };
    const s1 = share(1), s2 = share(2), s4 = share(4);
    expect(s1).toBeLessThan(s2);
    expect(s2).toBeLessThan(s4);
    expect(s4).toBeGreaterThan(0.6);
  });

  it('respect minLevel and "can\'t listen now"', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const l1 = generateLesson(req({ level: 1, seed }));
      expect(l1.exercises.some((e) => e.source === 'i16')).toBe(false);
      const quiet = generateLesson(req({ level: 3, seed, listenOff: true }));
      expect(quiet.exercises.some((e) => ['listen-tap', 'dictation', 'minimal-pair'].includes(e.kind))).toBe(false);
    }
  });
});

describe('mastery and test-out', () => {
  it('mastery is typing-only, hint-free and has no review', () => {
    const l = generateLesson(req({ kind: 'mastery', level: 5, seed: 4 }));
    expect(graded(l).every((e) => isProduction(e))).toBe(true);
    expect(l.exercises.every((e) => e.hints === 'none' && !e.review)).toBe(true);
    expect(l.passMark).toBe(0.9);
    expect(l.requeue).toBe(false);
  });

  it('test-out covers the whole skill with 3 hearts', () => {
    const lp = learner(0);
    const l = generateLesson(req({ kind: 'test-out', level: 0, lp, batchesIntroduced: 0, seed: 2 }));
    expect(l.hearts).toBe(3);
    expect(l.exercises.some((e) => e.kcs.includes('es:w:dormir'))).toBe(true);
    expect(l.exercises.every((e) => e.kind !== 'intro')).toBe(true);
  });
});

describe('canonical answers are accepted by the checker', () => {
  it('for every exercise in many lessons', () => {
    for (let level = 0; level <= 5; level++) for (let seed = 1; seed <= 15; seed++) {
      const r = level === 0 ? req({ kind: 'learn', level: 0, batch: 1, batchesIntroduced: 0, lp: learner(0), seed })
        : level === 5 ? req({ kind: 'mastery', level: 5, seed }) : req({ level, seed });
      const l = generateLesson(r);
      let s = startSession(l, 0);
      for (const ex of l.exercises) {
        const out = answer(s, canonicalResponse(ex), { lang: 'es' });
        expect(out.result.correct, `${ex.id} (${ex.kind}) rejected its own answer`).toBe(true);
        s = out.session;
      }
      expect(s.status).toBe('complete');
    }
  });
});

describe('determinism', () => {
  it('same seed, same lesson', () => {
    const a = generateLesson(req({ seed: 99 }));
    const b = generateLesson(req({ seed: 99 }));
    expect(a.exercises.map((e) => e.id)).toEqual(b.exercises.map((e) => e.id));
  });
});
