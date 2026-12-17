import { beforeAll, describe, expect, it } from 'vitest';
import { buildTree, findSkill, lessonsRequired, strengthBars } from './course';
import { course } from './__fixtures__/mini';
import { initSrs, review } from './srs';
import { newLangProgress, type LangProgress } from './types';

beforeAll(async () => { await initSrs(); });

const withLevels = (levels: Record<string, number>): LangProgress => {
  const lp = newLangProgress('es');
  for (const [id, level] of Object.entries(levels)) lp.skills[id] = { level, lessonsDone: 0, batchesIntroduced: 1, mastered: false };
  return lp;
};

describe('tree unlocks', () => {
  it('opens s0, s1 row 1 and bonus at the start; locks the rest', () => {
    const t = buildTree(course, newLangProgress('es'), 0);
    expect(t.map((s) => s.unlocked)).toEqual([true, true, false, true]);
    expect(findSkill(t, 'es-s1u01')!.status).toBe('open');
    expect(findSkill(t, 'es-s1u03')!.status).toBe('locked');
    expect(findSkill(t, 'es-s1u04')!.status).toBe('coming-soon');
    expect(findSkill(t, 'es-b01')!.status).toBe('unbought');
  });

  it('opens the next row only when every skill above has a crown', () => {
    expect(findSkill(buildTree(course, withLevels({ 'es-s1u01': 1 }), 0), 'es-s1u03')!.status).toBe('locked');
    expect(findSkill(buildTree(course, withLevels({ 'es-s1u01': 1, 'es-s1u02': 2 }), 0), 'es-s1u03')!.status).toBe('open');
  });

  it('ignores skills that are not authored yet when gating', () => {
    const t = buildTree(course, withLevels({ 'es-s1u01': 1, 'es-s1u02': 1, 'es-s1u03': 1 }), 0);
    expect(t[1]!.complete).toBe(true);
    expect(t[2]!.unlocked).toBe(true);
  });

  it('a passed checkpoint opens the section and the next one', () => {
    const lp = newLangProgress('es');
    lp.checkpointsPassed.push('es-cp1');
    const t = buildTree(course, lp, 0);
    expect(findSkill(t, 'es-s1u03')!.status).toBe('open');
    expect(t[2]!.unlocked).toBe(true);
  });

  it('bonus skills open once bought', () => {
    const lp = newLangProgress('es');
    lp.purchases.push('es-b01');
    expect(findSkill(buildTree(course, lp, 0), 'es-b01')!.status).toBe('open');
  });
});

describe('levels and strength', () => {
  it('lesson counts per crown', () => {
    expect(lessonsRequired(0, 5)).toBe(5);
    expect(lessonsRequired(1, 5)).toBe(3);
    expect(lessonsRequired(4, 5)).toBe(3);
    expect(lessonsRequired(5, 5)).toBe(1);
  });

  it('bars and cracks follow retrievability', () => {
    expect(strengthBars(null)).toBe(0);
    expect(strengthBars(0.95)).toBe(4);
    expect(strengthBars(0.85)).toBe(3);
    expect(strengthBars(0.6)).toBe(1);
    const lp = withLevels({ 'es-s1u01': 2 });
    const day = 86_400_000;
    const T0 = Date.UTC(2026, 0, 1);
    for (const k of course.sections[1]!.skills[0]!.kcs) lp.kcs[k] = { card: review(undefined, 3, T0), seen: 1, wrong: 0, introducedAt: T0 };
    const fresh = findSkill(buildTree(course, lp, T0 + day), 'es-s1u01')!;
    expect(fresh.bars).toBe(4);
    expect(fresh.cracked).toBe(false);
    const old = findSkill(buildTree(course, lp, T0 + 60 * day), 'es-s1u01')!;
    expect(old.cracked).toBe(true);
    expect(old.level).toBe(2); // crowns are never taken away
  });
});
