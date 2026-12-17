/**
 * Which lesson a skill offers next, and how a story is credited. Shared by the
 * app and the headless playtest CLI so both play the course the same way.
 */
import { lessonsRequired, MAX_CROWNS } from './course';
import { XP, awardXp, type GameEvent } from './gamify';
import type { LessonKind } from './lesson';
import type { DayKey, LangProgress, Profile, SkillProgress } from './types';

export interface LessonPlan {
  kind: LessonKind;
  /** crown level the lesson is generated at */
  level: number;
  batch?: number;
  batchesIntroduced: number;
  /** "Lesson 2 of 6", "Level 3 · lesson 1 of 3", "Mastery challenge" */
  label: string;
}

/** The lesson the big Start button plays. */
export function nextLesson(sp: SkillProgress, batches: number): LessonPlan {
  const n = Math.max(1, batches);
  if (sp.level <= 0) {
    const batch = Math.min(n, sp.batchesIntroduced + 1);
    return { kind: 'learn', level: 0, batch, batchesIntroduced: sp.batchesIntroduced, label: `Lesson ${Math.min(sp.lessonsDone + 1, n)} of ${n}` };
  }
  if (sp.level < MAX_CROWNS) {
    const need = lessonsRequired(sp.level, n);
    return { kind: 'deepen', level: sp.level, batchesIntroduced: n, label: `Level ${sp.level + 1} · lesson ${sp.lessonsDone + 1} of ${need}` };
  }
  if (!sp.mastered) return { kind: 'mastery', level: MAX_CROWNS, batchesIntroduced: n, label: 'Mastery challenge' };
  return practiceLesson(sp, batches);
}

/** "Practice" on a skill: strengthens without advancing crowns. */
export function practiceLesson(sp: SkillProgress, batches: number): LessonPlan {
  return { kind: 'practice', level: Math.max(1, Math.min(sp.level, 4)), batchesIntroduced: Math.max(1, Math.max(sp.batchesIntroduced, sp.level > 0 ? batches : 0)), label: 'Practice' };
}

/** Test out of level 0 (or of the whole row via a checkpoint). */
export function testOutLesson(batches: number): LessonPlan {
  return { kind: 'test-out', level: 3, batchesIntroduced: batches, label: 'Test out' };
}

/* ----------------------------------------------------------------- stories */

/** XP for replaying a story you've finished (kept low so stories can't be farmed). */
export const STORY_REPLAY_XP = 5;

export interface StoryResult {
  profile: Profile;
  lp: LangProgress;
  xp: number;
  firstTime: boolean;
  events: GameEvent[];
}

export function completeStory(input: {
  profile: Profile; lp: LangProgress; storyId: string; lines: number; challengesRight: number; challenges: number;
  elapsedMs: number; today: DayKey; now: number;
}): StoryResult {
  const { profile, lp, storyId, lines, today, now } = input;
  const firstTime = !lp.storiesDone[storyId];
  const xp = firstTime ? XP.story(lines) : STORY_REPLAY_XP;
  // input time: what was actually spent, but never more than a slow read of every line
  const minutes = Math.min(input.elapsedMs / 60000, lines * 0.5);
  const next: LangProgress = {
    ...lp,
    storiesDone: { ...lp.storiesDone, [storyId]: firstTime ? now : lp.storiesDone[storyId]! },
    inputMinutes: Math.round((lp.inputMinutes + Math.max(0, minutes)) * 10) / 10
  };
  const awarded = awardXp(profile, next, xp, today);
  return { profile: awarded.profile, lp: awarded.lang, xp, firstTime, events: awarded.events };
}
