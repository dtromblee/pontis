/**
 * Lesson generator. Pure and deterministic for a given seed.
 *
 * Invariants (tested):
 *  - never tests a KC the learner hasn't met (introduced earlier, assumed A1
 *    knowledge, or introduced by an intro card earlier in this very lesson)
 *  - 20–25% of graded slots are cross-skill reviews when anything is due
 *  - an item is used at most twice per lesson, never twice in a row
 *  - difficulty follows the crown level: recognition → production
 */
import type { CompiledItem, CompiledLexicon, CompiledSkill, CompiledWord, KcId } from '../content/schema';
import { compileAnswers, expandPattern, normalizeText, tokenize, type GradeLang } from './grader';
import type {
  BankEx, ChatEx, ClozeChooseEx, ClozeTypeEx, DictationEx, Exercise, HintMode, IntroEx, ListenTapEx, MarkAllEx,
  MatchEx, MinimalPairEx, RegisterEx, SelectEx, SelectWordEx, SpotErrorEx, TransformEx, TypeEx
} from './exercises';
import { sentenceTiles } from './exercises';
import { makeRng, shuffle, type Rng } from './rng';
import { freshness } from './srs';
import type { LangProgress } from './types';

export type LessonKind = 'learn' | 'deepen' | 'mastery' | 'practice' | 'review' | 'mistakes' | 'test-out';

/** Slot types the planner chooses between (one exercise kind + direction). */
export type SlotType =
  | 'select-t2e' | 'select-e2t' | 'mark-all' | 'bank-t2e' | 'bank-e2t' | 'listen-tap' | 'type-t2e' | 'type-e2t'
  | 'dictation' | 'cloze-choose' | 'cloze-type' | 'chat' | 'transform' | 'spot-error' | 'minimal-pair' | 'register' | 'match';

type Mix = Partial<Record<SlotType, number>>;

/** Relative weights per crown level. Level 5 = mastery challenge (typing only). */
export const LEVEL_MIX: Mix[] = [
  { 'select-t2e': 2, 'select-e2t': 1.5, 'bank-t2e': 3, 'bank-e2t': 2.2, 'listen-tap': 2, 'mark-all': 1, 'cloze-choose': 1.6, chat: 1, 'type-t2e': 1, 'type-e2t': 0.5, 'minimal-pair': 0.5, register: 0.3 },
  { 'select-t2e': 0.8, 'select-e2t': 0.8, 'bank-t2e': 2, 'bank-e2t': 2.5, 'listen-tap': 2, 'mark-all': 1, 'cloze-choose': 1.5, chat: 1, 'type-t2e': 2, 'type-e2t': 2, dictation: 1, 'cloze-type': 0.8, transform: 0.6, 'spot-error': 0.5, 'minimal-pair': 0.5, register: 0.5, match: 0.4 },
  { 'select-e2t': 0.5, 'bank-t2e': 1, 'bank-e2t': 1.5, 'listen-tap': 1.5, 'mark-all': 0.8, 'cloze-choose': 1, chat: 0.8, 'type-t2e': 2, 'type-e2t': 3, dictation: 1.5, 'cloze-type': 1.5, transform: 1.2, 'spot-error': 0.8, 'minimal-pair': 0.4, register: 0.5 },
  { 'bank-e2t': 0.8, 'listen-tap': 1, 'mark-all': 0.5, 'cloze-choose': 0.6, chat: 0.6, 'type-t2e': 2, 'type-e2t': 3.5, dictation: 2, 'cloze-type': 2, transform: 1.5, 'spot-error': 1, register: 0.5, 'minimal-pair': 0.3 },
  { 'listen-tap': 0.5, 'cloze-choose': 0.3, chat: 0.4, 'type-t2e': 2, 'type-e2t': 4, dictation: 2.5, 'cloze-type': 2, transform: 2, 'spot-error': 1, register: 0.4 },
  { 'type-t2e': 2, 'type-e2t': 4, dictation: 2.5, 'cloze-type': 2, transform: 2 }
];

/** Reviews favour retrieval: mostly production, some listening. Gentler while the learner is new to the skill. */
const REVIEW_MIX: Mix = { 'type-e2t': 3, 'type-t2e': 2, 'bank-e2t': 1.5, 'listen-tap': 1.5, dictation: 1, 'cloze-type': 1, 'cloze-choose': 0.8 };
const REVIEW_MIX_EASY: Mix = { 'type-e2t': 1.5, 'type-t2e': 1.5, 'bank-e2t': 2, 'bank-t2e': 1, 'listen-tap': 2, 'cloze-choose': 1.5, 'select-e2t': 1 };

export const HINTS_BY_LEVEL: HintMode[] = ['all', 'all', 'all', 'new', 'new', 'none'];

export interface ReviewSource {
  skill: CompiledSkill;
}

export interface LessonRequest {
  kind: LessonKind;
  lang: 'es' | 'fr';
  /** the skill being played (absent for global review/mistakes) */
  skill?: CompiledSkill;
  /** crown level the lesson is at (0..5) */
  level: number;
  /** learn lessons: batch to introduce (1-based) */
  batch?: number;
  /** highest batch already introduced for the skill */
  batchesIntroduced?: number;
  lp: LangProgress;
  lexicon: CompiledLexicon;
  now: number;
  seed: number;
  /** compiled skills the learner has started, for cross-skill review */
  reviewSkills?: CompiledSkill[];
  /** mistakes practice: source ids to revisit */
  mistakeIds?: string[];
  /** proper nouns (cast names, places) that keep their capital letter on tiles */
  properNouns?: Set<string>;
  listenOff?: boolean;
  /** rolling first-try accuracy over recent lessons (adapts the mix) */
  recentAccuracy?: number;
  /** graded exercises to aim for (default 15) */
  length?: number;
}

export interface Lesson {
  kind: LessonKind;
  skill?: string;
  level: number;
  batch?: number;
  exercises: Exercise[];
  /** KCs introduced by intro cards in this lesson */
  introduced: KcId[];
  /** mistakes are re-queued (false for test-outs and mastery) */
  requeue: boolean;
  /** hearts for test-outs (null = unlimited) */
  hearts: number | null;
  /** pass mark on first-try accuracy (0 = always passes) */
  passMark: number;
  seed: number;
}

/* -------------------------------------------------------------- knowledge */

export interface Knowledge {
  known(kc: KcId): boolean;
}

export function knowledgeOf(lp: LangProgress, lex: CompiledLexicon, extra: Iterable<KcId> = []): Knowledge & { add(k: KcId): void } {
  const added = new Set<KcId>(extra);
  return {
    known(kc) {
      if (added.has(kc) || lp.kcs[kc]) return true;
      return lex.lemmas[kc]?.intro === 'known';
    },
    add(k) { added.add(k); }
  };
}

/* ---------------------------------------------------------------- helpers */

function weightedPick<T extends string>(rng: Rng, weights: Partial<Record<T, number>>, exclude: Set<T>): T | null {
  const entries = (Object.entries(weights) as [T, number][]).filter(([k, w]) => w > 0 && !exclude.has(k));
  const total = entries.reduce((a, [, w]) => a + w, 0);
  if (total <= 0) return null;
  let r = rng() * total;
  for (const [k, w] of entries) { r -= w; if (r <= 0) return k; }
  return entries[entries.length - 1]![0];
}

function itemAllows(item: CompiledItem, ex: string): boolean {
  if (item.not?.includes(ex)) return false;
  if (item.only && item.only.length && !item.only.includes(ex)) return false;
  return true;
}

const slotKind = (s: SlotType) => s.replace(/-(t2e|e2t)$/, '');

function wordCount(s: string): number {
  return sentenceTiles(s, 'en').length;
}

function supports(item: CompiledItem, slot: SlotType, opts: { listenOff?: boolean; pool: CompiledItem[] }): boolean {
  const k = slotKind(slot);
  if (!itemAllows(item, k) && !itemAllows(item, slot)) return false;
  const n = wordCount(item.t);
  switch (slot) {
    case 'select-t2e': return item.wrongEn.length >= 1 || opts.pool.length >= 3;
    case 'select-e2t': return item.wrongT.length >= 1 || opts.pool.length >= 3;
    case 'mark-all': return item.wrongT.length >= 2 || (item.wrongT.length >= 1 && item.altT.length >= 1);
    case 'bank-t2e': return wordCount(item.en) >= 2 && wordCount(item.en) <= 14;
    case 'bank-e2t': return n >= 2 && n <= 14;
    case 'listen-tap': return !opts.listenOff && n >= 2 && n <= 12;
    case 'dictation': return !opts.listenOff && n >= 2 && n <= 12;
    case 'type-t2e': case 'type-e2t': return true;
    case 'cloze-choose': return !!item.cloze && item.clozeWrong.length >= 1;
    case 'cloze-type': return !!item.cloze;
    default: return false;
  }
}

function drillSlot(type: string): SlotType | null {
  switch (type) {
    case 'chat': return 'chat';
    case 'transform': return 'transform';
    case 'spot-error': return 'spot-error';
    case 'minimal-pair': return 'minimal-pair';
    case 'register': return 'register';
    case 'form': return null; // forms serve both cloze slots
    default: return null;
  }
}

function lowerFirst(tile: string, proper: Set<string>, lang: GradeLang): string {
  // English I, I'm, I'll, I've, I'd stay capital
  if (lang === 'en' && /^I(['’](m|ll|ve|d))?$/.test(tile)) return tile;
  if (proper.has(tile)) return tile;
  return tile.charAt(0).toLocaleLowerCase(lang) + tile.slice(1);
}

function tilesFor(sentence: string, lang: GradeLang, proper: Set<string>): string[] {
  const t = sentenceTiles(sentence, lang);
  if (t.length) t[0] = lowerFirst(t[0]!, proper, lang);
  return t;
}

/** Split "Ella ___ en casa." / item.cloze into before/after around the blank. */
function splitCloze(t: string, cloze: string): { before: string; after: string } | null {
  const idx = t.indexOf(cloze);
  if (idx < 0) return null;
  return { before: t.slice(0, idx), after: t.slice(idx + cloze.length) };
}

/** Accepted fillers for a cloze: the canonical word plus any slot fillers implied by acceptT. */
export function clozeAccepts(item: CompiledItem, lang: GradeLang): string[] {
  const parts = item.cloze ? splitCloze(item.t, item.cloze) : null;
  if (!parts || !item.cloze) return [];
  const out = new Set<string>([item.cloze]);
  const before = normalizeText(parts.before, lang);
  const after = normalizeText(parts.after, lang);
  for (const p of item.acceptT) {
    for (const s of expandPattern(p, 200)) {
      const n = normalizeText(s, lang);
      if ((before === '' || n.startsWith(before + ' ') || n === before) && (after === '' || n.endsWith(' ' + after) || n === after)) {
        const mid = n.slice(before ? before.length : 0, after ? n.length - after.length : n.length).trim();
        if (mid && mid.split(' ').length <= item.cloze.split(/\s+/).length + 1) out.add(mid);
      }
    }
  }
  return [...out];
}

/* ------------------------------------------------------------- distractors */

function distractorTiles(
  answerTiles: string[], lang: GradeLang, pool: string[], lex: CompiledLexicon | null, kcs: KcId[],
  rng: Rng, n: number, hard: boolean
): string[] {
  const have = new Set(answerTiles.map((t) => t.toLocaleLowerCase(lang)));
  const out: string[] = [];
  const push = (w: string) => {
    const key = w.toLocaleLowerCase(lang);
    if (!w || have.has(key) || out.some((o) => o.toLocaleLowerCase(lang) === key)) return;
    out.push(w);
  };
  if (lex && hard) {
    // other forms of the same lemmas are the most instructive distractors (comí → comió)
    const forms: string[] = [];
    for (const k of kcs) for (const f of lex.lemmas[k]?.forms ?? []) forms.push(f);
    for (const f of shuffle(rng, forms)) { if (out.length >= Math.ceil(n / 2)) break; push(f); }
  }
  for (const w of shuffle(rng, pool)) { if (out.length >= n) break; push(w); }
  return out;
}

/* --------------------------------------------------------------- builders */

interface Ctx {
  req: LessonRequest;
  rng: Rng;
  hints: HintMode;
  proper: Set<string>;
  lang: 'es' | 'fr';
  /** words from the skill's sentences, for distractors */
  tPool: string[];
  enPool: string[];
  items: CompiledItem[];
}

function base(item: { id: string; speaker?: string; why?: string }, kcs: KcId[], skill: string, kind: Exercise['kind'], hints: HintMode, review?: boolean) {
  return { id: `${item.id}#${kind}`, kind, kcs, source: item.id, skill, speaker: item.speaker, why: item.why, hints, review: review || undefined };
}

function buildFromItem(ctx: Ctx, item: CompiledItem, skill: string, slot: SlotType, review = false): Exercise | null {
  const { rng, lang } = ctx;
  const hints = review ? 'new' : ctx.hints;
  const accT = [item.t, ...item.acceptT];
  const accEn = [item.en, ...item.acceptEn];
  const level = ctx.req.level;
  const others = ctx.items.filter((o) => o.id !== item.id);
  switch (slot) {
    case 'select-t2e': {
      const wrong = item.wrongEn.length ? shuffle(rng, item.wrongEn).slice(0, 2) : shuffle(rng, others.map((o) => o.en)).slice(0, 2);
      if (wrong.length < 1) return null;
      const options = shuffle(rng, [item.en, ...wrong]);
      const ex: SelectEx = { ...base(item, item.kcs, skill, 'select', hints, review), kind: 'select', dir: 't2e', prompt: item.t, tokens: item.tokens, audio: item.audio, options, answer: options.indexOf(item.en) };
      ex.id += '-t2e';
      return ex;
    }
    case 'select-e2t': {
      const wrong = item.wrongT.length ? shuffle(rng, item.wrongT).slice(0, 2) : shuffle(rng, others.map((o) => o.t)).slice(0, 2);
      if (wrong.length < 1) return null;
      const options = shuffle(rng, [item.t, ...wrong]);
      const ex: SelectEx = { ...base(item, item.kcs, skill, 'select', hints, review), kind: 'select', dir: 'e2t', prompt: item.en, options, answer: options.indexOf(item.t) };
      ex.id += '-e2t';
      return ex;
    }
    case 'mark-all': {
      const correct = [item.t, ...shuffle(rng, item.altT).slice(0, 1)];
      const wrong = shuffle(rng, item.wrongT).slice(0, 3 - correct.length + (correct.length > 1 ? 1 : 0));
      const options = shuffle(rng, [...correct, ...wrong]);
      const ex: MarkAllEx = { ...base(item, item.kcs, skill, 'mark-all', hints, review), kind: 'mark-all', prompt: item.en, options, correct: correct.map((c) => options.indexOf(c)) };
      return ex;
    }
    case 'bank-t2e': {
      const answer = tilesFor(item.en, 'en', ctx.proper);
      const extra = distractorTiles(answer, 'en', ctx.enPool, null, [], rng, Math.min(5, Math.max(3, Math.round(answer.length * 0.6))), false);
      const ex: BankEx = {
        ...base(item, item.kcs, skill, 'bank', hints, review), kind: 'bank', dir: 't2e', prompt: item.t, tokens: item.tokens, audio: item.audio,
        tiles: shuffle(rng, [...answer, ...extra]), accept: accEn, keyboardAllowed: true
      };
      ex.id += '-t2e';
      return ex;
    }
    case 'bank-e2t': {
      const answer = tilesFor(item.t, lang, ctx.proper);
      const extra = distractorTiles(answer, lang, ctx.tPool, ctx.req.lexicon, item.kcs, rng, Math.min(5, Math.max(3, Math.round(answer.length * 0.6))), level >= 1);
      const ex: BankEx = {
        ...base(item, item.kcs, skill, 'bank', hints, review), kind: 'bank', dir: 'e2t', prompt: item.en,
        tiles: shuffle(rng, [...answer, ...extra]), accept: accT, keyboardAllowed: true
      };
      ex.id += '-e2t';
      return ex;
    }
    case 'listen-tap': {
      const answer = tilesFor(item.t, lang, ctx.proper);
      const extra = distractorTiles(answer, lang, ctx.tPool, ctx.req.lexicon, item.kcs, rng, Math.min(4, Math.max(2, Math.round(answer.length * 0.5))), level >= 2);
      const ex: ListenTapEx = { ...base(item, item.kcs, skill, 'listen-tap', hints, review), kind: 'listen-tap', text: item.t, en: item.en, audio: item.audio, tiles: shuffle(rng, [...answer, ...extra]), accept: [item.t] };
      return ex;
    }
    case 'type-t2e': {
      const ex: TypeEx = { ...base(item, item.kcs, skill, 'type', hints, review), kind: 'type', dir: 't2e', prompt: item.t, tokens: item.tokens, audio: item.audio, accept: accEn };
      ex.id += '-t2e';
      return ex;
    }
    case 'type-e2t': {
      const ex: TypeEx = { ...base(item, item.kcs, skill, 'type', hints, review), kind: 'type', dir: 'e2t', prompt: item.en, accept: accT };
      ex.id += '-e2t';
      return ex;
    }
    case 'dictation': {
      const ex: DictationEx = { ...base(item, item.kcs, skill, 'dictation', hints, review), kind: 'dictation', text: item.t, en: item.en, audio: item.audio, accept: [item.t] };
      return ex;
    }
    case 'cloze-choose': {
      if (!item.cloze) return null;
      const parts = splitCloze(item.t, item.cloze);
      if (!parts) return null;
      const options = shuffle(rng, [item.cloze, ...shuffle(rng, item.clozeWrong).slice(0, 3)]);
      const ex: ClozeChooseEx = { ...base(item, item.kcs, skill, 'cloze-choose', hints, review), kind: 'cloze-choose', ...parts, en: item.en, options, answer: options.indexOf(item.cloze), full: item.t, audio: item.audio };
      return ex;
    }
    case 'cloze-type': {
      if (!item.cloze) return null;
      const parts = splitCloze(item.t, item.cloze);
      if (!parts) return null;
      const ex: ClozeTypeEx = {
        ...base(item, item.kcs, skill, 'cloze-type', hints, review), kind: 'cloze-type', ...parts, en: item.en,
        accept: clozeAccepts(item, lang), firstLetter: level <= 3 && !review ? item.cloze.charAt(0) : undefined, full: item.t, audio: item.audio
      };
      return ex;
    }
    default:
      return null;
  }
}

type CompiledDrill = CompiledSkill['drills'][number];

function buildFromDrill(ctx: Ctx, d: CompiledDrill, skill: string, slot: SlotType): Exercise | null {
  const { rng } = ctx;
  const hints = ctx.hints;
  const b = (kind: Exercise['kind']) => base({ id: d.id, speaker: d.speaker, why: d.why }, d.kcs, skill, kind, hints);
  switch (d.type) {
    case 'chat': {
      const order = shuffle(rng, d.options.map((_, i) => i));
      const ex: ChatEx = { ...b('chat'), kind: 'chat', prompt: d.prompt, promptEn: d.promptEn, audio: d.audio, options: order.map((i) => d.options[i]!), answer: order.indexOf(d.answer), explain: d.explain };
      return ex;
    }
    case 'transform': {
      const ex: TransformEx = { ...b('transform'), kind: 'transform', instruction: d.instruction, from: d.from, accept: d.to };
      return ex;
    }
    case 'spot-error': {
      const words = d.sentence.split(/\s+/);
      const wrong = words.findIndex((w) => /\*.+\*/.test(w));
      if (wrong < 0) return null;
      const ex: SpotErrorEx = { ...b('spot-error'), kind: 'spot-error', words: words.map((w) => w.replace(/\*/g, '')), wrong, fix: d.fix, explain: d.explain };
      return ex;
    }
    case 'minimal-pair': {
      if (ctx.req.listenOff) return null;
      const order = shuffle(rng, d.options.map((_, i) => i));
      const ex: MinimalPairEx = { ...b('minimal-pair'), kind: 'minimal-pair', say: d.say, audio: d.audio, options: order.map((i) => d.options[i]!), answer: order.indexOf(d.answer) };
      return ex;
    }
    case 'register': {
      const order = shuffle(rng, d.options.map((_, i) => i));
      const ex: RegisterEx = { ...b('register'), kind: 'register', instruction: d.instruction, options: order.map((i) => d.options[i]!), answer: order.indexOf(d.answer), explain: d.explain };
      return ex;
    }
    case 'form': {
      const [before, after] = d.sentence.split('___') as [string, string | undefined];
      if (after === undefined) return null;
      if (slot === 'cloze-type') {
        const ex: ClozeTypeEx = {
          ...b('cloze-type'), kind: 'cloze-type', before, after, en: d.en, accept: [d.answer, ...d.accept],
          firstLetter: ctx.req.level <= 3 ? d.answer.charAt(0) : undefined, full: before + d.answer + after
        };
        return ex;
      }
      const options = shuffle(rng, [d.answer, ...shuffle(rng, d.wrong).slice(0, 3)]);
      const ex: ClozeChooseEx = { ...b('cloze-choose'), kind: 'cloze-choose', before, after, en: d.en, options, answer: options.indexOf(d.answer), full: before + d.answer + after };
      return ex;
    }
  }
}

function introCard(w: CompiledWord, skill: string): IntroEx {
  return {
    id: `${w.kc}#intro`, kind: 'intro', kcs: [w.kc], source: w.kc, skill, hints: 'all',
    word: w.show ?? w.lemma.replace(/#.*$/, ''), en: w.en, gender: w.gender, mem: w.mem, example: w.example, exampleEn: w.exampleEn,
    audio: w.audio, region: w.region
  };
}

function selectWord(rng: Rng, w: CompiledWord, pool: CompiledWord[], skill: string): SelectWordEx | null {
  const wrong = shuffle(rng, pool.filter((p) => p.kc !== w.kc && p.en[0] !== w.en[0])).slice(0, 2).map((p) => p.en[0]!);
  if (wrong.length < 2) return null;
  const options = shuffle(rng, [w.en[0]!, ...wrong]);
  return {
    id: `${w.kc}#select-word`, kind: 'select-word', kcs: [w.kc], source: w.kc, skill, hints: 'all',
    word: w.show ?? w.lemma.replace(/#.*$/, ''), audio: w.audio, options, answer: options.indexOf(w.en[0]!)
  };
}

function matchBoard(rng: Rng, words: CompiledWord[], skill: string, id: string): MatchEx | null {
  const usable = words.filter((w) => w.pairable && w.en.length);
  // avoid two pairs with the same English (would be ambiguous)
  const seen = new Set<string>();
  const pairs: MatchEx['pairs'] = [];
  for (const w of shuffle(rng, usable)) {
    const en = w.en[0]!;
    if (seen.has(en.toLowerCase())) continue;
    seen.add(en.toLowerCase());
    pairs.push({ t: w.show ?? w.lemma.replace(/#.*$/, ''), en, kc: w.kc, audio: w.audio });
    if (pairs.length >= 5) break;
  }
  if (pairs.length < 3) return null;
  return { id: `${id}#match`, kind: 'match', kcs: pairs.map((p) => p.kc), source: id, skill, hints: 'all', pairs };
}

/* -------------------------------------------------------------- the plan */

function adaptMix(mix: Mix, acc: number | undefined): Mix {
  if (acc == null) return mix;
  const out: Mix = { ...mix };
  const scale = (pred: (s: SlotType) => boolean, f: number) => {
    for (const k of Object.keys(out) as SlotType[]) if (pred(k)) out[k] = (out[k] ?? 0) * f;
  };
  if (acc > 0.9) { scale((s) => s.startsWith('bank') || s.startsWith('select'), 0.6); scale((s) => s.startsWith('type') || s === 'cloze-type', 1.25); }
  if (acc < 0.7) { scale((s) => s.startsWith('bank') || s.startsWith('select') || s === 'cloze-choose', 1.3); scale((s) => s.startsWith('type') || s === 'dictation', 0.75); }
  return out;
}

function usageKey(ex: Exercise): string {
  return ex.source;
}

/** KC weakness: 1 - R, new or unknown KCs count as weak. */
function weakness(kcs: KcId[], lp: LangProgress, now: number): number {
  if (!kcs.length) return 0.5;
  let s = 0;
  for (const k of kcs) {
    const st = lp.kcs[k];
    s += st && st.card.reps > 0 ? 1 - freshness(st.card, now) : 0.6;
  }
  return s / kcs.length;
}

export function generateLesson(req: LessonRequest): Lesson {
  const rng = makeRng(req.seed);
  const level = Math.max(0, Math.min(5, req.level));
  const kind = req.kind;
  const lang = req.lang;
  const proper = req.properNouns ?? new Set<string>();
  const skill = req.skill;
  const know = knowledgeOf(req.lp, req.lexicon);
  const introduced: KcId[] = [];
  const exercises: Exercise[] = [];
  const uses = new Map<string, number>();
  const target = req.length ?? (kind === 'mastery' || kind === 'test-out' ? 16 : 15);

  // the batch limit: learn lessons see up to their batch; later levels see all
  const maxBatch = kind === 'learn' ? (req.batch ?? 1) : kind === 'test-out' ? Infinity : Math.max(1, req.batchesIntroduced ?? skill?.batches ?? 1);

  // grammar KCs of the skill count as introduced by its Tips from the first lesson
  if (skill && (kind === 'learn' || kind === 'test-out')) {
    for (const it of skill.items) for (const g of it.grammar) if (!know.known(g)) { know.add(g); if (!introduced.includes(g)) introduced.push(g); }
  }
  if (skill && kind === 'test-out') for (const w of [...skill.words]) know.add(w.kc);

  const hints: HintMode = kind === 'test-out' || kind === 'mastery' ? 'none' : HINTS_BY_LEVEL[level]!;
  const items = skill ? skill.items.filter((i) => i.batch <= maxBatch && i.minLevel <= Math.max(level, kind === 'test-out' ? 3 : level)) : [];
  const ctx: Ctx = {
    req, rng, hints, proper, lang, items,
    tPool: [...new Set(items.flatMap((i) => tilesFor(i.t, lang, proper)))],
    enPool: [...new Set(items.flatMap((i) => tilesFor(i.en, 'en', proper)))]
  };

  /* 1. intro block for learn lessons: cards in pairs, each pair followed by a quick check */
  let newWords: CompiledWord[] = [];
  if (skill && kind === 'learn') {
    newWords = skill.words.filter((w) => w.batch === (req.batch ?? 1) && !req.lp.kcs[w.kc]);
    const pool = skill.words.filter((w) => w.batch <= (req.batch ?? 1));
    for (let i = 0; i < newWords.length; i += 2) {
      const pair = newWords.slice(i, i + 2);
      for (const w of pair) { exercises.push(introCard(w, skill.id)); know.add(w.kc); introduced.push(w.kc); }
      const quiz = pair[Math.floor(rng() * pair.length)]!;
      const sw = selectWord(rng, quiz, pool, skill.id);
      if (sw) exercises.push(sw);
      // then a sentence that uses the newest words, when one exists
      {
        const fresh = items.filter((it) => it.kcs.every((k) => know.known(k)) && it.kcs.some((k) => pair.some((w) => w.kc === k)));
        const it = fresh[Math.floor(rng() * fresh.length)];
        if (it) {
          const ex = buildFromItem(ctx, it, skill.id, rng() < 0.5 ? 'select-t2e' : 'bank-t2e');
          if (ex) { exercises.push(ex); uses.set(it.id, 1); }
        }
      }
    }
    const board = matchBoard(rng, newWords.length >= 3 ? newWords : pool, skill.id, `${skill.id}-b${req.batch ?? 1}`);
    if (board) exercises.push(board);
  }

  /* 2. how many review slots */
  const graded = () => exercises.filter((e) => e.kind !== 'intro').length;
  const reviewCandidates = collectReviews(req, know);
  const wantReview = kind === 'mastery' || kind === 'test-out' ? 0
    : kind === 'review' || kind === 'mistakes' ? target
    : Math.min(reviewCandidates.length, Math.round(target * 0.22));
  const skillSlots = kind === 'learn' ? Math.max(6, target - wantReview - graded()) : Math.max(0, target - wantReview);

  /* 3. skill slots */
  if (skill && skillSlots > 0) {
    const mix = adaptMix(kind === 'test-out' ? LEVEL_MIX[3]! : kind === 'practice' ? LEVEL_MIX[Math.min(level, 4)]! : LEVEL_MIX[level]!, req.recentAccuracy);
    const drills = skill.drills.filter((d) => d.batch <= maxBatch && d.minLevel <= level && d.kcs.every((k) => know.known(k)));
    const usableItems = items.filter((it) => it.kcs.every((k) => know.known(k)));
    let lastSource = exercises[exercises.length - 1]?.source;
    let lastKind: string | undefined;
    let kindRun = 0;
    let guard = 0;
    let added = 0;
    while (added < skillSlots && guard++ < skillSlots * 30) {
      const exclude = new Set<SlotType>();
      if (kindRun >= 2 && lastKind) for (const s of Object.keys(mix) as SlotType[]) if (slotKind(s) === lastKind) exclude.add(s);
      const slot = weightedPick(rng, mix, exclude);
      if (!slot) break;
      let ex: Exercise | null = null;
      if (slot === 'match') {
        const learned = skill.words.filter((w) => know.known(w.kc));
        if ((uses.get(`${skill.id}-m`) ?? 0) < 1) ex = matchBoard(rng, learned, skill.id, `${skill.id}-m`);
      } else {
        const dSlot = (d: CompiledDrill) => drillSlot(d.type) === slot || (d.type === 'form' && (slot === 'cloze-choose' || slot === 'cloze-type'));
        const drillCands = drills.filter((d) => dSlot(d) && (uses.get(d.id) ?? 0) < 1 && d.id !== lastSource);
        const itemCands = usableItems.filter((it) => supports(it, slot, { listenOff: req.listenOff, pool: usableItems }) && (uses.get(it.id) ?? 0) < 2 && it.id !== lastSource);
        const useDrill = drillCands.length > 0 && (itemCands.length === 0 || rng() < 0.5);
        if (useDrill) {
          ex = buildFromDrill(ctx, drillCands[Math.floor(rng() * drillCands.length)]!, skill.id, slot);
        } else if (itemCands.length) {
          // prefer least-used, then newest batch (learn) or weakest KCs (deepen)
          const scored = itemCands.map((it) => ({
            it,
            s: -(uses.get(it.id) ?? 0) * 2 +
              (kind === 'learn' ? (it.batch === req.batch ? 1 : 0) : weakness(it.kcs, req.lp, req.now)) +
              rng() * 0.6
          })).sort((a, b) => b.s - a.s);
          ex = buildFromItem(ctx, scored[0]!.it, skill.id, slot);
        }
      }
      if (!ex) continue;
      if (exercises.some((e) => e.id === ex!.id)) continue;
      exercises.push(ex);
      uses.set(usageKey(ex), (uses.get(usageKey(ex)) ?? 0) + 1);
      if (ex.kind === 'match') uses.set(`${skill.id}-m`, 1);
      kindRun = ex.kind === lastKind ? kindRun + 1 : 1;
      lastKind = ex.kind;
      lastSource = ex.source;
      added++;
    }
  }

  /* 4. review slots, spread through the second two-thirds of the lesson */
  const reviews: Exercise[] = [];
  const reviewMix = adaptMix(level <= 1 && kind !== 'review' && kind !== 'mistakes' ? REVIEW_MIX_EASY : REVIEW_MIX, req.recentAccuracy);
  const usedReview = new Set<string>();
  for (const cand of reviewCandidates) {
    if (reviews.length >= wantReview) break;
    if (usedReview.has(cand.item.id)) continue;
    const reviewCtx: Ctx = { ...ctx, items: cand.skill.items, hints: 'new', req: { ...req, level: Math.max(2, level) } };
    const exclude = new Set<SlotType>();
    let ex: Exercise | null = null;
    for (let tries = 0; tries < 6 && !ex; tries++) {
      const slot = weightedPick(rng, reviewMix, exclude);
      if (!slot) break;
      exclude.add(slot);
      if (!supports(cand.item, slot, { listenOff: req.listenOff, pool: cand.skill.items })) continue;
      ex = buildFromItem(reviewCtx, cand.item, cand.skill.id, slot, true);
    }
    if (ex) { reviews.push(ex); usedReview.add(cand.item.id); }
  }
  if (kind === 'review' || kind === 'mistakes') {
    exercises.push(...reviews);
  } else if (reviews.length) {
    const n = exercises.length;
    const start = Math.max(2, Math.floor(n / 3));
    const positions = reviews.map((_, i) => start + Math.floor(((i + 1) * (n - start)) / (reviews.length + 1)));
    for (let i = reviews.length - 1; i >= 0; i--) exercises.splice(positions[i]!, 0, reviews[i]!);
  }

  return {
    kind, skill: skill?.id, level, batch: req.batch, exercises, introduced,
    requeue: kind !== 'mastery' && kind !== 'test-out',
    hearts: kind === 'test-out' ? 3 : null,
    passMark: kind === 'mastery' ? 0.9 : 0,
    seed: req.seed
  };
}

interface ReviewCand { item: CompiledItem; skill: CompiledSkill; score: number }

/**
 * Review candidates: items from other started skills whose KCs are all known,
 * ranked by how much they are needed (due/low retrievability first).
 */
export function collectReviews(req: LessonRequest, know: Knowledge): ReviewCand[] {
  const out: ReviewCand[] = [];
  const mistakes = req.kind === 'mistakes' ? new Set(req.mistakeIds ?? []) : null;
  for (const sk of req.reviewSkills ?? []) {
    if (req.kind !== 'review' && req.kind !== 'mistakes' && sk.id === req.skill?.id) continue;
    for (const it of sk.items) {
      if (mistakes && !mistakes.has(it.id)) continue;
      if (!it.kcs.length || !it.kcs.every((k) => know.known(k))) continue;
      // only items whose skill KCs have actually been studied (not just assumed known)
      if (!it.kcs.some((k) => req.lp.kcs[k])) continue;
      let minR = 1;
      let due = 0;
      for (const k of it.kcs) {
        const st = req.lp.kcs[k];
        if (!st) continue;
        const r = freshness(st.card, req.now);
        minR = Math.min(minR, r);
        if (st.card.dueAt <= req.now) due++;
      }
      if (!mistakes && due === 0 && minR > 0.9) continue; // nothing to gain
      out.push({ item: it, skill: sk, score: (1 - minR) + due * 0.1 });
    }
  }
  const rng = makeRng(req.seed ^ 0x5bd1e995);
  // rank, then spread across skills
  out.sort((a, b) => b.score - a.score || rng() - 0.5);
  const bySkill = new Map<string, number>();
  return out.filter((c) => {
    const n = bySkill.get(c.skill.id) ?? 0;
    bySkill.set(c.skill.id, n + 1);
    return n < 3 || req.kind === 'review' || req.kind === 'mistakes';
  });
}

/** Expose for tests: all accepted target answers for an item. */
export function acceptedTarget(item: CompiledItem, lang: GradeLang): string[] {
  return compileAnswers([item.t, ...item.acceptT], lang).display;
}

export { tokenize };
