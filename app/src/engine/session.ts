/**
 * Runs one lesson. Mistakes go to the back of the queue (no global hearts);
 * the progress bar counts solved exercises and never moves backwards.
 * Test-outs have 3 hearts and no re-queue; so does any lesson in hardcore mode
 * (hearts, re-queue kept).
 */
import { checkAnswer, isGraded, isListening, type CheckContext, type CheckResult, type Exercise, type Response } from './exercises';
import type { Lesson } from './lesson';

export interface Attempt {
  exId: string;
  /** id of the original exercise (re-queued copies point back to it) */
  originalId: string;
  source: string;
  skill: string;
  kind: Exercise['kind'];
  kcs: string[];
  correct: boolean;
  verdict: CheckResult['verdict'];
  firstAttempt: boolean;
  hinted: boolean;
  production: boolean;
  review: boolean;
  ms: number;
  wrongKcs?: string[];
  given?: string;
  best?: string;
}

export interface Session {
  lesson: Lesson;
  queue: Exercise[];
  pos: number;
  attempts: Attempt[];
  solved: string[];
  hearts: number | null;
  status: 'active' | 'complete' | 'failed';
  combo: number;
  bestCombo: number;
  startedAt: number;
  /** listening exercises were dropped ("can't listen now") */
  listenSkipped: boolean;
}

export function startSession(lesson: Lesson, now: number, opts: { hardcore?: boolean } = {}): Session {
  return {
    lesson,
    queue: lesson.exercises.slice(),
    pos: 0,
    attempts: [],
    solved: [],
    hearts: lesson.hearts ?? (opts.hardcore ? 3 : null),
    status: lesson.exercises.length ? 'active' : 'complete',
    combo: 0,
    bestCombo: 0,
    startedAt: now,
    listenSkipped: false
  };
}

export function current(s: Session): Exercise | null {
  return s.status === 'active' ? s.queue[s.pos] ?? null : null;
}

const originalOf = (id: string) => id.replace(/~r\d+$/, '');

export function progress(s: Session): number {
  const total = s.lesson.exercises.filter((e) => !s.listenSkipped || !isListening(e)).length;
  return total ? Math.min(1, s.solved.length / total) : 1;
}

export interface AnswerMeta {
  hinted?: boolean;
  ms?: number;
}

export function answer(s: Session, resp: Response, ctx: CheckContext, meta: AnswerMeta = {}): { session: Session; result: CheckResult } {
  const ex = current(s);
  if (!ex) throw new Error('No active exercise');
  const result = checkAnswer(ex, resp, ctx);
  const originalId = originalOf(ex.id);
  const firstAttempt = !s.attempts.some((a) => a.originalId === originalId);
  const next: Session = { ...s, queue: s.queue.slice(), attempts: s.attempts.slice(), solved: s.solved.slice() };

  if (resp.kind === 'skip') {
    if (!s.lesson.requeue) throw new Error('Skipping is not allowed in this lesson');
    // drop every remaining listening exercise, as old Duolingo's "can't listen now" did
    const remaining = next.queue.slice(next.pos).filter((e) => !isListening(e));
    next.queue = next.queue.slice(0, next.pos).concat(remaining);
    next.listenSkipped = true;
    return { session: finishIfDone(next), result };
  }

  if (isGraded(ex)) {
    next.attempts.push({
      exId: ex.id, originalId, source: ex.source, skill: ex.skill, kind: ex.kind, kcs: ex.kcs,
      correct: result.correct, verdict: result.verdict, firstAttempt, hinted: !!meta.hinted,
      production: result.production, review: !!ex.review, ms: meta.ms ?? 0, wrongKcs: result.wrongKcs,
      given: resp.kind === 'text' ? resp.text : undefined, best: result.best
    });
  }

  if (result.correct) {
    if (!next.solved.includes(originalId)) next.solved.push(originalId);
    if (isGraded(ex)) { next.combo++; next.bestCombo = Math.max(next.bestCombo, next.combo); }
    next.pos++;
  } else {
    next.combo = 0;
    if (next.hearts != null) next.hearts--;
    if (next.hearts != null && next.hearts <= 0) {
      next.status = 'failed';
      return { session: next, result };
    }
    if (s.lesson.requeue) {
      const n = next.attempts.filter((a) => a.originalId === originalId).length;
      next.queue.push({ ...ex, id: `${originalId}~r${n}` });
    } else if (!next.solved.includes(originalId)) {
      // no re-queue: the exercise is spent
      next.solved.push(originalId);
    }
    next.pos++;
  }
  return { session: finishIfDone(next), result };
}

function finishIfDone(s: Session): Session {
  if (s.status === 'active' && s.pos >= s.queue.length) return { ...s, status: 'complete' };
  return s;
}

/** First-try accuracy over graded exercises (re-queued retries excluded). */
export function firstTryAccuracy(s: Session): number {
  const first = s.attempts.filter((a) => a.firstAttempt);
  if (!first.length) return 1;
  const ok = first.filter((a) => a.correct && !(a.wrongKcs && a.wrongKcs.length)).length;
  return ok / first.length;
}

export function isPerfect(s: Session): boolean {
  return s.attempts.length > 0 && s.attempts.every((a) => a.correct && !(a.wrongKcs && a.wrongKcs.length));
}
