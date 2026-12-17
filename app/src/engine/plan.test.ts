import { describe, expect, it } from 'vitest';
import { completeStory, nextLesson, practiceLesson, STORY_REPLAY_XP } from './plan';
import { XP } from './gamify';
import { newLangProgress, newProfile } from './types';

const sp = (level: number, lessonsDone = 0, batchesIntroduced = 0, mastered = false) => ({ level, lessonsDone, batchesIntroduced, mastered });

describe('nextLesson', () => {
  it('walks through the learn batches at level 0', () => {
    expect(nextLesson(sp(0), 6)).toMatchObject({ kind: 'learn', batch: 1, label: 'Lesson 1 of 6' });
    expect(nextLesson(sp(0, 2, 2), 6)).toMatchObject({ kind: 'learn', batch: 3, label: 'Lesson 3 of 6' });
    // never asks for a batch past the end
    expect(nextLesson(sp(0, 6, 6), 6)).toMatchObject({ kind: 'learn', batch: 6 });
  });

  it('deepens at levels 1–4, then offers the mastery challenge, then practice', () => {
    expect(nextLesson(sp(1, 0, 6), 6)).toMatchObject({ kind: 'deepen', level: 1, label: 'Level 2 · lesson 1 of 3' });
    expect(nextLesson(sp(4, 2, 6), 6)).toMatchObject({ kind: 'deepen', level: 4, label: 'Level 5 · lesson 3 of 3' });
    expect(nextLesson(sp(5, 0, 6), 6)).toMatchObject({ kind: 'mastery', level: 5 });
    expect(nextLesson(sp(5, 0, 6, true), 6)).toMatchObject({ kind: 'practice', level: 4 });
  });

  it('practice never runs at level 0 or above level 4', () => {
    expect(practiceLesson(sp(0, 1, 1), 6).level).toBe(1);
    expect(practiceLesson(sp(0, 1, 1), 6).batchesIntroduced).toBe(1);
    expect(practiceLesson(sp(5, 0, 6), 6).level).toBe(4);
  });
});

describe('completeStory', () => {
  const base = () => ({ profile: newProfile(0), lp: newLangProgress('es'), storyId: 'es-s1-st01', lines: 20, challengesRight: 6, challenges: 7, today: '2026-01-05', now: 1 });

  it('pays full story XP once, then a small replay amount', () => {
    const first = completeStory({ ...base(), elapsedMs: 4 * 60000 });
    expect(first.firstTime).toBe(true);
    expect(first.xp).toBe(XP.story(20));
    const again = completeStory({ ...base(), profile: first.profile, lp: first.lp, elapsedMs: 4 * 60000 });
    expect(again.firstTime).toBe(false);
    expect(again.xp).toBe(STORY_REPLAY_XP);
    expect(again.lp.xp).toBe(XP.story(20) + STORY_REPLAY_XP);
  });

  it('caps input time at a slow read so leaving a story open does not farm hours', () => {
    const r = completeStory({ ...base(), elapsedMs: 3 * 3600000 });
    expect(r.lp.inputMinutes).toBe(10);
  });
});
