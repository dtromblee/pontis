/**
 * Applies a finished lesson to the learner state: per-KC FSRS reviews, skill
 * crowns, XP, coins and the Mistakes list.
 */
import type { CompiledSkill, KcId } from '../content/schema';
import { COINS, XP, awardXp, type GameEvent } from './gamify';
import { lessonsRequired, MAX_CROWNS } from './course';
import type { Lesson } from './lesson';
import { firstTryAccuracy, isPerfect, type Attempt, type Session } from './session';
import { gradeFor, review, Rating, type AttemptSummary, type Grade } from './srs';
import { skillProgress, type DayKey, type KcState, type LangProgress, type Profile } from './types';

export interface LessonSummary {
  xp: number;
  accuracy: number;
  perfect: boolean;
  passed: boolean;
  timeMs: number;
  newWords: number;
  reviewedKcs: number;
  levelBefore: number;
  levelAfter: number;
  mastered: boolean;
  bestCombo: number;
  wrong: { source: string; given?: string; best?: string }[];
}

const MAX_MISTAKES = 50;

/** Response time under which an answer counts as fluent (for Easy). */
function fastEnough(a: Attempt): boolean {
  if (!a.ms) return false;
  if (a.production) return a.ms < 2500 + 220 * (a.best?.length ?? 20);
  return a.ms < 5000;
}

export function summarizeKcs(attempts: Attempt[], introduced: KcId[]): Map<KcId, AttemptSummary> {
  const out = new Map<KcId, AttemptSummary>();
  const touch = (k: KcId) => {
    let s = out.get(k);
    if (!s) { s = { firstTryCorrect: true, hinted: false, sloppy: false, produced: false, fast: true }; out.set(k, s); }
    return s;
  };
  const counted = new Map<KcId, number>();
  for (const a of attempts) {
    if (a.verdict === 'skipped') continue;
    for (const k of a.kcs) {
      const s = touch(k);
      counted.set(k, (counted.get(k) ?? 0) + 1);
      if (a.firstAttempt) {
        const missed = !a.correct || (a.wrongKcs?.includes(k) ?? false);
        if (missed) s.firstTryCorrect = false;
        if (a.hinted) s.hinted = true;
        if (a.verdict === 'accent' || a.verdict === 'typo') s.sloppy = true;
        if (a.production && a.correct) s.produced = true;
        if (!fastEnough(a)) s.fast = false;
      }
    }
  }
  // words seen on an intro card but never tested in this lesson: seen, not proven
  for (const k of introduced) if (!counted.has(k)) { const s = touch(k); s.hinted = true; s.fast = false; }
  return out;
}

export interface CompleteInput {
  profile: Profile;
  lp: LangProgress;
  session: Session;
  skill?: CompiledSkill;
  now: number;
  today: DayKey;
}

export interface CompleteOutput {
  profile: Profile;
  lp: LangProgress;
  summary: LessonSummary;
  events: GameEvent[];
}

export function completeLesson({ profile, lp, session, skill, now, today }: CompleteInput): CompleteOutput {
  const lesson: Lesson = session.lesson;
  const events: GameEvent[] = [];
  const failed = session.status === 'failed';
  const accuracy = firstTryAccuracy(session);
  const perfect = !failed && isPerfect(session);

  /* 1. memory model */
  const kcs: Record<string, KcState> = { ...lp.kcs };
  const summaries = summarizeKcs(session.attempts, lesson.introduced);
  let newWords = 0;
  for (const [k, sum] of summaries) {
    const prev = kcs[k];
    const grade: Grade = gradeFor(sum);
    kcs[k] = {
      card: review(prev?.card, grade, now),
      seen: (prev?.seen ?? 0) + 1,
      wrong: (prev?.wrong ?? 0) + (sum.firstTryCorrect ? 0 : 1),
      introducedAt: prev?.introducedAt ?? now
    };
  }
  // a passed test-out vouches for the skill's untested words (short first interval)
  if (lesson.kind === 'test-out' && !failed && skill) {
    for (const w of skill.words) {
      if (kcs[w.kc]) continue;
      kcs[w.kc] = { card: review(undefined, Rating.Hard as Grade, now), seen: 0, wrong: 0, introducedAt: now };
    }
  }

  // "new words" = words this lesson's intro cards taught, not assumed-known A1 words met for the first time
  newWords = lesson.introduced.filter((k) => !k.includes(':g:') && !lp.kcs[k]).length;

  /* 2. crowns */
  const skills = { ...lp.skills };
  let levelBefore = 0, levelAfter = 0, mastered = false, passed = !failed;
  let coins = 0;
  if (skill && lesson.skill) {
    const sp = { ...skillProgress(lp, lesson.skill) };
    levelBefore = sp.level;
    switch (lesson.kind) {
      case 'learn':
        if (failed) break;
        sp.batchesIntroduced = Math.max(sp.batchesIntroduced, lesson.batch ?? 1);
        sp.lessonsDone++;
        if (sp.level === 0 && sp.lessonsDone >= lessonsRequired(0, skill.batches)) { sp.level = 1; sp.lessonsDone = 0; }
        break;
      case 'deepen':
        if (!failed && sp.level >= 1 && sp.level < MAX_CROWNS) {
          sp.lessonsDone++;
          if (sp.lessonsDone >= lessonsRequired(sp.level, skill.batches)) { sp.level++; sp.lessonsDone = 0; }
        }
        break;
      case 'mastery':
        passed = !failed && accuracy >= lesson.passMark;
        if (passed && !sp.mastered) { sp.mastered = true; mastered = true; events.push({ type: 'mastered', skill: skill.id }); }
        break;
      case 'test-out':
        if (!failed) {
          sp.level = Math.max(sp.level, 1);
          sp.batchesIntroduced = skill.batches;
          sp.lessonsDone = sp.level === 1 && levelBefore === 0 ? 0 : sp.lessonsDone;
          sp.testedOut = true;
        }
        break;
      default:
        break;
    }
    sp.lastPracticedAt = now;
    levelAfter = sp.level;
    skills[lesson.skill] = sp;
    if (levelAfter > levelBefore) {
      const gained = levelAfter - levelBefore;
      coins += COINS.levelUp * gained;
      events.push({ type: 'level-up', skill: skill.id, level: levelAfter, coins: COINS.levelUp * gained });
    }
  }

  /* 3. mistakes list */
  const wrongNow = session.attempts.filter((a) => a.firstAttempt && (!a.correct || (a.wrongKcs?.length ?? 0) > 0)).map((a) => a.source);
  const rightNow = new Set(session.attempts.filter((a) => a.firstAttempt && a.correct && !(a.wrongKcs?.length)).map((a) => a.source));
  let mistakes = lp.mistakes.filter((m) => !(rightNow.has(m) && (lesson.kind === 'mistakes' || lesson.kind === 'review' || lesson.kind === 'practice')));
  for (const m of wrongNow) { mistakes = mistakes.filter((x) => x !== m); mistakes.push(m); }
  mistakes = mistakes.slice(-MAX_MISTAKES);

  /* 4. XP and coins */
  let xp = 0;
  if (lesson.kind === 'test-out') xp = failed ? 0 : XP.testOut;
  else if (lesson.kind === 'mastery') xp = passed ? XP.mastery : XP.practice;
  else if (failed) xp = 0;
  else if (lesson.kind === 'learn' || lesson.kind === 'deepen') xp = XP.lesson + (perfect ? XP.perfectBonus : 0);
  else xp = XP.practice;
  if (perfect && (lesson.kind === 'learn' || lesson.kind === 'deepen')) coins += COINS.perfect;

  let nextLp: LangProgress = {
    ...lp, kcs, skills, mistakes,
    lessonsCompleted: lp.lessonsCompleted + (failed ? 0 : 1),
    perfectLessons: lp.perfectLessons + (perfect ? 1 : 0)
  };
  let nextProfile: Profile = { ...profile, coins: profile.coins + coins };
  if (coins) events.push({ type: 'coins', amount: coins, reason: 'lesson' });
  const awarded = awardXp(nextProfile, nextLp, xp, today);
  nextProfile = awarded.profile;
  nextLp = awarded.lang;
  events.push(...awarded.events);

  const summary: LessonSummary = {
    xp, accuracy, perfect, passed, timeMs: Math.max(0, now - session.startedAt), newWords,
    reviewedKcs: summaries.size, levelBefore, levelAfter, mastered, bestCombo: session.bestCombo,
    wrong: session.attempts.filter((a) => a.firstAttempt && !a.correct).map((a) => ({ source: a.source, given: a.given, best: a.best }))
  };
  return { profile: nextProfile, lp: nextLp, summary, events };
}
