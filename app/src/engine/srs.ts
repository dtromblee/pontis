/**
 * FSRS wrapper. Every knowledge component (lemma, chunk or grammar point) has a
 * card. Cards are stored as plain JSON (dates as epoch ms) in the learner state.
 */
import { DefaultScheduler, Rating } from 'ts-fsrs';

export { Rating };
export type Grade = 1 | 2 | 3 | 4; // Again | Hard | Good | Easy

export interface StoredCard {
  stability: number;
  stabilityFast: number;
  difficulty: number;
  state: number;
  scheduleStatus: string;
  dueAt: number;
  lastReviewAt: number | null;
  cardId: string;
  reps: number;
  lapses: number;
  scheduledDays: number;
  learningStep: number;
  [k: string]: unknown;
}

// The scheduler's generic types are very deep; we keep a narrow surface here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyScheduler = any;
let scheduler: AnyScheduler | null = null;
let pending: Promise<AnyScheduler> | null = null;

export const DESIRED_RETENTION = 0.9;

export async function initSrs(): Promise<void> {
  if (scheduler) return;
  pending ??= DefaultScheduler({ desiredRetention: DESIRED_RETENTION, enableFuzz: false, maximumInterval: 365 });
  scheduler = await pending;
}

function s(): AnyScheduler {
  if (!scheduler) throw new Error('initSrs() must be awaited before using the scheduler');
  return scheduler;
}

function toStored(card: Record<string, unknown>): StoredCard {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(card)) out[k] = v instanceof Date ? v.getTime() : v;
  return out as StoredCard;
}

function revive(card: StoredCard): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(card)) out[k] = k.endsWith('At') && typeof v === 'number' ? new Date(v) : v;
  return out;
}

export function newCard(now: number): StoredCard {
  return toStored(s().newCard({ now: new Date(now) }));
}

export function review(card: StoredCard | undefined, grade: Grade, now: number): StoredCard {
  const base = card ? revive(card) : s().newCard({ now: new Date(now) });
  const r = s().review({ card: base, grade, now: new Date(now) });
  return toStored(r.card);
}

/** Probability of recall right now (1 for cards never reviewed is meaningless; returns 0). */
export function retrievability(card: StoredCard | undefined, now: number): number {
  if (!card || card.lastReviewAt == null || card.reps === 0) return 0;
  const c = revive(card);
  const elapsed = s().chrono.difference(c.lastReviewAt, new Date(now));
  const r = s().model.forgettingCurve(c, Math.max(0, elapsed));
  return Number.isFinite(r) ? Math.max(0, Math.min(1, r)) : 0;
}

/**
 * Schedule-relative memory strength for display (strength bars, cracks,
 * "weakest words"). FSRS-7's forgetting curve is long-tailed, so raw
 * retrievability barely moves for weeks; instead we measure how far past its
 * scheduled interval a card is: 0.9 at the due date, 0.81 at twice the
 * interval, ~0.73 at three times. Mature cards (long intervals) stay strong
 * longer, as they should.
 */
export function freshness(card: StoredCard | undefined, now: number): number {
  if (!card || card.lastReviewAt == null || card.reps === 0) return 0;
  const interval = Math.max(60_000, card.dueAt - card.lastReviewAt);
  const x = Math.max(0, now - card.lastReviewAt) / interval;
  return Math.pow(DESIRED_RETENTION, x);
}

export function isDue(card: StoredCard | undefined, now: number): boolean {
  return !!card && card.reps > 0 && card.dueAt <= now;
}

export interface AttemptSummary {
  /** first attempt on any exercise tagged with this KC was accepted */
  firstTryCorrect: boolean;
  /** used a hover hint or the "show answer" in any exercise tagged with this KC */
  hinted: boolean;
  /** accepted with a typo or accent nudge */
  sloppy: boolean;
  /** a production exercise (typing/dictation) was answered correctly first try */
  produced: boolean;
  /** median response time was quick for its exercise type */
  fast: boolean;
}

/** Map a lesson's outcomes for one KC to an FSRS grade. */
export function gradeFor(a: AttemptSummary): Grade {
  if (!a.firstTryCorrect) return Rating.Again as Grade;
  if (a.hinted || a.sloppy) return Rating.Hard as Grade;
  if (a.produced && a.fast) return Rating.Easy as Grade;
  return Rating.Good as Grade;
}
