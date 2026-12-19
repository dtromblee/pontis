/**
 * The exercise model shared by the generator, the session runner, the UI and
 * the headless playtest CLI. Every exercise is plain data; `checkAnswer` is the
 * single place answers are judged.
 */
import type { CompiledToken, KcId } from '../content/schema';
import { compileAnswers, grade, isAccepted, tokenize, type AnswerSet, type GradeLang, type GraderContext, type TokenMark, type Verdict } from './grader';

export type HintMode = 'all' | 'new' | 'none';

export type ExerciseKind =
  | 'intro' | 'select-word' | 'match' | 'select' | 'mark-all' | 'bank' | 'listen-tap' | 'type'
  | 'dictation' | 'cloze-choose' | 'cloze-type' | 'chat' | 'transform' | 'spot-error' | 'minimal-pair' | 'register';

export type Dir = 't2e' | 'e2t';

interface Base {
  /** unique within the lesson */
  id: string;
  kind: ExerciseKind;
  /** knowledge components this exercise tests */
  kcs: KcId[];
  /** source item/drill/word id, for the Mistakes list and reports */
  source: string;
  /** skill the source belongs to */
  skill: string;
  /** true when this slot is a cross-skill review */
  review?: boolean;
  speaker?: string;
  /** authored explanation shown on the feedback panel */
  why?: string;
  hints: HintMode;
}

export interface IntroEx extends Base {
  kind: 'intro';
  word: string;
  en: string[];
  gender?: string;
  mem?: string;
  example?: string;
  exampleEn?: string;
  audio?: string;
  region?: string;
}
export interface SelectWordEx extends Base { kind: 'select-word'; word: string; audio?: string; options: string[]; answer: number }
export interface MatchEx extends Base { kind: 'match'; pairs: { t: string; en: string; kc: KcId; audio?: string }[] }
export interface SelectEx extends Base {
  kind: 'select'; dir: Dir; prompt: string; tokens?: CompiledToken[]; audio?: string; options: string[]; answer: number;
}
export interface MarkAllEx extends Base { kind: 'mark-all'; prompt: string; options: string[]; correct: number[] }
export interface BankEx extends Base {
  kind: 'bank'; dir: Dir; prompt: string; tokens?: CompiledToken[]; audio?: string; tiles: string[]; accept: string[];
  /** the learner may switch to typing (counts as production) */
  keyboardAllowed: boolean;
}
export interface ListenTapEx extends Base { kind: 'listen-tap'; text: string; en: string; audio?: string; tiles: string[]; accept: string[] }
export interface TypeEx extends Base { kind: 'type'; dir: Dir; prompt: string; tokens?: CompiledToken[]; audio?: string; accept: string[] }
export interface DictationEx extends Base { kind: 'dictation'; text: string; en: string; audio?: string; accept: string[] }
export interface ClozeChooseEx extends Base { kind: 'cloze-choose'; before: string; after: string; en: string; options: string[]; answer: number; full: string; audio?: string }
export interface ClozeTypeEx extends Base { kind: 'cloze-type'; before: string; after: string; en: string; accept: string[]; firstLetter?: string; full: string; audio?: string }
export interface ChatEx extends Base { kind: 'chat'; prompt: string; promptEn: string; audio?: string; options: string[]; answer: number; explain: string }
export interface TransformEx extends Base { kind: 'transform'; instruction: string; from: string; accept: string[] }
export interface SpotErrorEx extends Base { kind: 'spot-error'; words: string[]; wrong: number; fix: string; explain: string }
export interface MinimalPairEx extends Base { kind: 'minimal-pair'; say: string; audio?: string; options: string[]; answer: number }
export interface RegisterEx extends Base { kind: 'register'; instruction: string; options: string[]; answer: number; explain: string }

export type Exercise =
  | IntroEx | SelectWordEx | MatchEx | SelectEx | MarkAllEx | BankEx | ListenTapEx | TypeEx | DictationEx
  | ClozeChooseEx | ClozeTypeEx | ChatEx | TransformEx | SpotErrorEx | MinimalPairEx | RegisterEx;

/** Production exercises: the learner recalls and writes the form. */
export function isProduction(ex: Exercise, viaKeyboard = false): boolean {
  return ex.kind === 'type' || ex.kind === 'dictation' || ex.kind === 'cloze-type' || ex.kind === 'transform' ||
    (ex.kind === 'bank' && viaKeyboard);
}

export function isListening(ex: Exercise): boolean {
  return ex.kind === 'listen-tap' || ex.kind === 'dictation' || ex.kind === 'minimal-pair';
}

export function isGraded(ex: Exercise): boolean {
  return ex.kind !== 'intro';
}

/** Target language of the expected answer, for the grader. */
export function answerLang(ex: Exercise, lang: 'es' | 'fr'): GradeLang {
  if ((ex.kind === 'type' || ex.kind === 'bank') && ex.dir === 't2e') return 'en';
  return lang;
}

/* --------------------------------------------------------------- responses */

export type Response =
  | { kind: 'seen' }
  | { kind: 'choice'; index: number }
  | { kind: 'multi'; indices: number[] }
  | { kind: 'text'; text: string; viaKeyboard?: boolean }
  | { kind: 'match'; mismatched: KcId[] }
  | { kind: 'skip'; reason: 'cant-listen' };

export interface CheckResult {
  correct: boolean;
  verdict: Verdict | 'skipped';
  /** shown as "Correct solution" / "Another correct solution" / "You have a typo" */
  best?: string;
  marks?: TokenMark[];
  /** for choice exercises, the right index (or indices) */
  answer?: number | number[];
  /** KCs the learner got wrong inside a multi-part exercise (match) */
  wrongKcs?: KcId[];
  production: boolean;
}

const answerCache = new WeakMap<object, AnswerSet>();
function answersFor(ex: object, patterns: string[], lang: GradeLang): AnswerSet {
  let a = answerCache.get(ex);
  if (!a) { a = compileAnswers(patterns, lang); answerCache.set(ex, a); }
  return a;
}

export interface CheckContext {
  lang: 'es' | 'fr';
  realWords?: Set<string>;
  strictAccents?: boolean;
}

function textResult(ex: Exercise, patterns: string[], text: string, glang: GradeLang, c: CheckContext, exactOnly: boolean, production: boolean): CheckResult {
  const answers = answersFor(ex, patterns, glang);
  const gctx: GraderContext = { lang: glang, realWords: glang === 'en' ? undefined : c.realWords, strictAccents: c.strictAccents };
  const r = grade(text, answers, gctx);
  if (exactOnly && r.verdict !== 'correct') return { correct: false, verdict: 'wrong', best: r.best, marks: r.marks, production };
  return { correct: isAccepted(r.verdict), verdict: r.verdict, best: r.best, marks: r.marks, production };
}

export function checkAnswer(ex: Exercise, resp: Response, c: CheckContext): CheckResult {
  if (resp.kind === 'skip') return { correct: true, verdict: 'skipped', production: false };
  switch (ex.kind) {
    case 'intro':
      return { correct: true, verdict: 'correct', production: false };
    case 'select-word': case 'select': case 'cloze-choose': case 'chat': case 'minimal-pair': case 'register': {
      const idx = resp.kind === 'choice' ? resp.index : -1;
      const ok = idx === ex.answer;
      const best = ex.kind === 'cloze-choose' ? ex.full : ex.options[ex.answer];
      return { correct: ok, verdict: ok ? 'correct' : 'wrong', answer: ex.answer, best, production: false };
    }
    case 'spot-error': {
      const idx = resp.kind === 'choice' ? resp.index : -1;
      const ok = idx === ex.wrong;
      return { correct: ok, verdict: ok ? 'correct' : 'wrong', answer: ex.wrong, best: ex.fix, production: false };
    }
    case 'mark-all': {
      const got = resp.kind === 'multi' ? [...new Set(resp.indices)].sort() : [];
      const want = [...ex.correct].sort();
      const ok = got.length === want.length && got.every((v, i) => v === want[i]);
      return { correct: ok, verdict: ok ? 'correct' : 'wrong', answer: ex.correct, production: false };
    }
    case 'match': {
      const wrong = resp.kind === 'match' ? resp.mismatched : [];
      // a match board is always finished; mismatches count against those words only
      return { correct: true, verdict: 'correct', wrongKcs: wrong, production: false };
    }
    case 'bank': {
      const text = resp.kind === 'text' ? resp.text : '';
      const glang = answerLang(ex, c.lang);
      const viaKb = resp.kind === 'text' && !!resp.viaKeyboard && ex.keyboardAllowed;
      return textResult(ex, ex.accept, text, glang, c, !viaKb, viaKb);
    }
    case 'listen-tap':
      return textResult(ex, ex.accept, resp.kind === 'text' ? resp.text : '', c.lang, c, true, false);
    case 'type':
      return textResult(ex, ex.accept, resp.kind === 'text' ? resp.text : '', answerLang(ex, c.lang), c, false, true);
    case 'dictation':
      return textResult(ex, ex.accept, resp.kind === 'text' ? resp.text : '', c.lang, c, false, true);
    case 'transform':
      return textResult(ex, ex.accept, resp.kind === 'text' ? resp.text : '', c.lang, c, false, true);
    case 'cloze-type': {
      const r = textResult(ex, ex.accept, resp.kind === 'text' ? resp.text : '', c.lang, c, false, true);
      return { ...r, best: r.correct ? r.best : ex.full };
    }
  }
}

/** For the playtest CLI and tests: a response that is accepted. */
export function canonicalResponse(ex: Exercise): Response {
  switch (ex.kind) {
    case 'intro': return { kind: 'seen' };
    case 'select-word': case 'select': case 'cloze-choose': case 'chat': case 'minimal-pair': case 'register':
      return { kind: 'choice', index: ex.answer };
    case 'spot-error': return { kind: 'choice', index: ex.wrong };
    case 'mark-all': return { kind: 'multi', indices: ex.correct };
    case 'match': return { kind: 'match', mismatched: [] };
    case 'bank': case 'listen-tap': case 'type': case 'dictation': case 'transform': case 'cloze-type':
      return { kind: 'text', text: firstAnswer(ex.accept) };
  }
}

function firstAnswer(patterns: string[]): string {
  const a = compileAnswers(patterns.slice(0, 1), 'en', 1);
  return a.display[0] ?? '';
}

/** Words of a sentence as tiles (punctuation removed, original case kept). */
export function sentenceTiles(s: string, lang: GradeLang): string[] {
  void lang;
  return s
    .replace(/[¿¡«»“”"„…\.,;:!\?\(\)\u2013\u2014]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function sameAnswer(a: string, b: string, lang: GradeLang): boolean {
  return tokenize(a, lang).join(' ') === tokenize(b, lang).join(' ');
}

/* ------------------------------------------------------------- almost there */

export type NearMissKind = 'order' | 'one-word' | 'ending' | 'missing' | 'extra' | 'two';

export interface NearMiss {
  kind: NearMissKind;
  /** the learner's answer split into pieces, with the ones to look at again flagged; gap = a word is missing here */
  pieces: { text: string; flag: boolean; gap?: boolean }[];
}

/** The learner's own answer, word by word, with the words that differ from the closest accepted answer flagged. */
export function answerPieces(marks: TokenMark[]): NearMiss['pieces'] {
  const out: NearMiss['pieces'] = [];
  for (const m of marks) {
    if (m.mark === 'missing') { if (!out.at(-1)?.gap) out.push({ text: '', flag: true, gap: true }); continue; }
    const text = m.mark === 'extra' ? m.t : m.got ?? m.t;
    const prev = out.at(-1);
    // glue French elisions back together for display: j' + ai → j'ai
    if (prev && !prev.gap && prev.text.endsWith("'")) { prev.text += text; prev.flag ||= m.mark === 'wrong' || m.mark === 'extra'; continue; }
    out.push({ text, flag: m.mark === 'wrong' || m.mark === 'extra' });
  }
  return out;
}

const TEXT_KINDS = new Set(['type', 'dictation', 'transform', 'cloze-type', 'bank', 'listen-tap']);

/** Common start of two words, for "right word, wrong ending" (como/comí, parle/parlez). */
function sharedStem(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/**
 * A wrong typed answer that is close enough to deserve one more try before it counts: the right words in the
 * wrong order, or one or two words off. Returns what to tell the learner without giving the answer away.
 */
export function nearMiss(ex: Exercise, result: CheckResult): NearMiss | null {
  if (result.correct || !TEXT_KINDS.has(ex.kind) || !result.marks?.length) return null;
  const marks = result.marks;
  const isHard = (m: TokenMark | undefined) => !!m && (m.mark === 'wrong' || m.mark === 'missing' || m.mark === 'extra');
  // an elided French word (m'endors, l'école) is two tokens but one word to the learner
  const hard = marks.filter((m, i) => isHard(m) && !(m.t.endsWith("'") && isHard(marks[i + 1]) && marks[i + 1]!.mark === m.mark));
  const expected = marks.filter((m) => m.mark !== 'extra').map((m) => m.t);
  const given = marks.filter((m) => m.mark !== 'missing').map((m) => (m.mark === 'extra' ? m.t : m.got ?? m.t));
  if (!given.length || !hard.length) return null;
  const pieces = answerPieces(marks);
  const norm = (a: string[]) => a.map((t) => t.toLowerCase()).sort().join(' ');
  if (expected.length > 1 && norm(expected) === norm(given)) {
    return { kind: 'order', pieces: given.map((t) => ({ text: t, flag: false })) };
  }
  const n = expected.length;
  const subs = hard.filter((m) => m.mark === 'wrong');
  if (hard.length === 1) {
    const m = hard[0]!;
    if (m.mark === 'wrong') {
      const stem = sharedStem(m.t.toLowerCase(), (m.got ?? '').toLowerCase());
      const ending = stem >= 3 && stem >= Math.min(m.t.length, (m.got ?? '').length) - 3;
      // a one-word answer gets a second try only when the stem was right
      if (!ending && n === 1) return null;
      return { kind: ending ? 'ending' : 'one-word', pieces };
    }
    if (n >= 3) return { kind: m.mark === 'missing' ? 'missing' : 'extra', pieces };
    return null;
  }
  if (hard.length === 2 && n >= 6 && subs.length >= 1) return { kind: 'two', pieces };
  return null;
}
