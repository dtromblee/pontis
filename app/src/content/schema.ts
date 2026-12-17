/**
 * Content schema shared by the authoring tools (validate/build) and the app.
 *
 * Authored YAML lives in /content; the build step validates it with these
 * schemas, enriches it (lemma tagging, audio refs) and writes compiled JSON
 * to app/public/content/<lang>/.
 *
 * Answer syntax (see engine/grader/expand.ts):
 *   {a|b}   one of the alternatives
 *   [x]     optional
 *   (x)     optional (alias of [x], reads better for pro-drop pronouns)
 * Alternatives nest: "{Yo [ya] {he comido|comí}|Comí}".
 */
import { z } from 'zod';

export const Lang = z.enum(['es', 'fr']);
export type Lang = z.infer<typeof Lang>;

export const Cefr = z.enum(['A1', 'A2', 'B1', 'B2', 'C1']);
export type Cefr = z.infer<typeof Cefr>;

/* ------------------------------------------------------------------ cast */

export const Expression = z.enum(['neutral', 'happy', 'surprised', 'thinking']);

export const Character = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string(),
  shortName: z.string(),
  age: z.number().int().optional(),
  origin: z.string(),
  bio: z.string(),
  register: z.string(),
  teaches: z.array(z.string()),
  /** BCP-47 locale for TTS, or null for text-only characters. */
  voiceLocale: z.string().nullable(),
  /** Google voice name, filled after voices.list in M1. */
  voice: z.string().nullable().optional(),
  /** semitones, for kids rendered with an adult voice */
  voicePitch: z.number().optional(),
  textOnly: z.boolean().default(false),
  palette: z.object({ skin: z.string(), hair: z.string(), shirt: z.string(), accent: z.string() }),
  look: z.object({
    hair: z.enum(['bun', 'short', 'curly', 'long', 'bald', 'ponytail', 'afro', 'wavy', 'buzz']),
    glasses: z.boolean().default(false),
    beard: z.boolean().default(false),
    extra: z.string().optional()
  })
});
export type Character = z.infer<typeof Character>;

export const Cast = z.object({
  lang: Lang,
  setting: z.object({ name: z.string(), place: z.string(), premise: z.string() }),
  arc: z.record(z.string(), z.string()),
  characters: z.array(Character),
  /** names that are not characters (pets, places, brands): never flagged as unknown words */
  names: z.array(z.string()).default([])
});
export type Cast = z.infer<typeof Cast>;

/* ------------------------------------------------------------ curriculum */

export const GrammarPoint = z.object({
  id: z.string().regex(/^[a-z]{2}:g:[a-z0-9-]+$/),
  title: z.string(),
  cefr: Cefr,
  summary: z.string()
});
export type GrammarPoint = z.infer<typeof GrammarPoint>;

export const SkillPlan = z.object({
  id: z.string().regex(/^[a-z]{2}-(s[1-4]u\d{2}|b\d{2}|a1u\d{2})$/),
  title: z.string(),
  titleEn: z.string(),
  icon: z.string(),
  row: z.number().int(),
  grammar: z.array(z.string()),
  domains: z.array(z.string()),
  functions: z.array(z.string()),
  pronunciation: z.array(z.string()).default([]),
  culture: z.array(z.string()).default([]),
  characters: z.array(z.string()),
  storyBeat: z.string(),
  lemmaTarget: z.number().int(),
  /** bonus skills are bought in the shop */
  bonus: z.boolean().default(false),
  price: z.number().int().optional()
});
export type SkillPlan = z.infer<typeof SkillPlan>;

export const SectionPlan = z.object({
  id: z.string().regex(/^s[0-4]$|^bonus$/),
  title: z.string(),
  titleEn: z.string(),
  cefr: z.string(),
  canDo: z.array(z.string()),
  skills: z.array(SkillPlan)
});
export type SectionPlan = z.infer<typeof SectionPlan>;

export const Inventory = z.object({
  lang: Lang,
  entryAssumes: z.array(z.string()),
  grammar: z.array(GrammarPoint),
  domains: z.array(z.object({ id: z.string(), title: z.string() })),
  functions: z.array(z.object({ id: z.string(), title: z.string() })),
  sections: z.array(SectionPlan)
});
export type Inventory = z.infer<typeof Inventory>;

/* --------------------------------------------------------------- lexicon */

export const Pos = z.enum([
  'noun', 'verb', 'adj', 'adv', 'pron', 'det', 'prep', 'conj', 'interj', 'num', 'phrase'
]);
export type Pos = z.infer<typeof Pos>;

export const Lemma = z.object({
  /** lemma, with #pos suffix only when needed to disambiguate (e.g. "como#adv") */
  id: z.string(),
  pos: Pos,
  gender: z.enum(['m', 'f', 'mf']).optional(),
  /** dictionary glosses (Wiktionary-derived); authored skill words carry their own */
  en: z.array(z.string()).default([]),
  cefr: Cefr,
  rank: z.number().int().optional(),
  /** frequency score: mean log10 frequency across subtitles and wordfreq */
  score: z.number().optional(),
  vulgar: z.boolean().optional(),
  /** skill that introduces it; "known" = assumed A1 entry knowledge; "receptive" = stories/cloze only */
  intro: z.string(),
  domains: z.array(z.string()).default([]),
  forms: z.array(z.string()).default([]),
  note: z.string().optional(),
  region: z.string().optional()
});
export type Lemma = z.infer<typeof Lemma>;

/* ---------------------------------------------------------------- skills */

export const NewWord = z.object({
  /** lexicon lemma id */
  lemma: z.string(),
  /** the surface form shown on the intro card (defaults to the lemma) */
  show: z.string().optional(),
  en: z.array(z.string()).min(1),
  batch: z.number().int().min(1),
  /** a memory hook, Memrise-style */
  mem: z.string().optional(),
  example: z.string().optional(),
  exampleEn: z.string().optional(),
  /** used in match-pairs/gender-sort only if it has a clean 1:1 gloss */
  pairable: z.boolean().default(true),
  gender: z.enum(['m', 'f', 'mf']).optional(),
  region: z.string().optional(),
  /** inflected forms, needed when the lemma is not in the frequency lexicon */
  forms: z.array(z.string()).default([]),
  /** an already-known lemma re-presented for its forms (not counted as new) */
  focus: z.boolean().default(false),
  /** a compact paradigm shown on the intro card, e.g. "quiero · quieres · quiere · queremos · quieren" */
  table: z.string().optional(),
  part: Pos.optional()
});
export type NewWord = z.infer<typeof NewWord>;

/** A sentence item: the workhorse. Most exercise types are derived from it. */
export const Item = z.object({
  id: z.string(),
  /** target-language canonical sentence */
  t: z.string(),
  /** English canonical translation */
  en: z.string(),
  /** accepted target-language answers (alternation syntax); canonical is always accepted */
  acceptT: z.array(z.string()).default([]),
  /** accepted English answers (alternation syntax); canonical is always accepted */
  acceptEn: z.array(z.string()).default([]),
  speaker: z.string(),
  batch: z.number().int().min(1),
  /** grammar KCs this item exercises (lemma KCs are tagged automatically) */
  grammar: z.array(z.string()).default([]),
  /** extra lemma KCs to tag explicitly (for ambiguous forms) */
  lemmas: z.array(z.string()).default([]),
  /** word(s) to blank in cloze/choose-form; must occur in t */
  cloze: z.string().optional(),
  /** distractors for cloze/choose-form (wrong forms) */
  clozeWrong: z.array(z.string()).default([]),
  /** definitely-wrong translations for "mark all correct" / "select translation" */
  wrongT: z.array(z.string()).default([]),
  wrongEn: z.array(z.string()).default([]),
  /** extra correct target sentences shown as valid options in "mark all correct" */
  altT: z.array(z.string()).default([]),
  /** the authored "Why?" note */
  why: z.string().optional(),
  /** per-token hover hint overrides: surface form -> gloss */
  hints: z.record(z.string(), z.string()).default({}),
  /** restrict which exercise types may use this item */
  only: z.array(z.string()).optional(),
  /** exclude exercise types for this item */
  not: z.array(z.string()).default([]),
  /** minimum crown level at which this item appears */
  minLevel: z.number().int().min(0).max(5).default(0),
  region: z.string().optional(),
  /** English is ambiguous between tú/usted etc.; generate alternates */
  addressee: z.enum(['tu', 'usted', 'any']).optional()
});
export type Item = z.infer<typeof Item>;

const DrillBase = z.object({
  id: z.string(),
  batch: z.number().int().min(1),
  grammar: z.array(z.string()).default([]),
  lemmas: z.array(z.string()).default([]),
  minLevel: z.number().int().min(0).max(5).default(0),
  why: z.string().optional(),
  speaker: z.string().optional()
});

export const ChatDrill = DrillBase.extend({
  type: z.literal('chat'),
  /** the line the character says */
  prompt: z.string(),
  promptEn: z.string(),
  options: z.array(z.string()).min(2).max(4),
  answer: z.number().int().min(0),
  explain: z.string()
});

export const TransformDrill = DrillBase.extend({
  type: z.literal('transform'),
  instruction: z.string(),
  from: z.string(),
  /** accepted answers, alternation syntax; first is canonical */
  to: z.array(z.string()).min(1)
});

export const ErrorDrill = DrillBase.extend({
  type: z.literal('spot-error'),
  /** sentence with one error; the wrong token is wrapped in *asterisks* */
  sentence: z.string(),
  fix: z.string(),
  explain: z.string()
});

export const FormDrill = DrillBase.extend({
  type: z.literal('form'),
  /** sentence with ___ for the blank */
  sentence: z.string(),
  en: z.string(),
  answer: z.string(),
  wrong: z.array(z.string()).min(1),
  /** accepted typed answers beyond `answer` */
  accept: z.array(z.string()).default([])
});

export const MinimalPairDrill = DrillBase.extend({
  type: z.literal('minimal-pair'),
  /** the word or phrase that is spoken */
  say: z.string(),
  options: z.array(z.string()).min(2).max(4),
  answer: z.number().int().min(0)
});

export const RegisterDrill = DrillBase.extend({
  type: z.literal('register'),
  instruction: z.string(),
  options: z.array(z.string()).min(2).max(4),
  answer: z.number().int().min(0),
  explain: z.string()
});

export const Drill = z.discriminatedUnion('type', [
  ChatDrill, TransformDrill, ErrorDrill, FormDrill, MinimalPairDrill, RegisterDrill
]);
export type Drill = z.infer<typeof Drill>;

export const Skill = z.object({
  id: z.string(),
  lang: Lang,
  /** markdown; may include ::: blocks rendered as callouts */
  tips: z.string(),
  words: z.array(NewWord),
  chunks: z.array(NewWord).default([]),
  items: z.array(Item),
  drills: z.array(Drill).default([]),
  /** reusable answer fragments: "$FONDA" in acceptT/acceptEn/to expands to the value */
  macros: z.record(z.string(), z.string()).default({}),
  /** an optional short scene shown before the first lesson */
  scene: z.array(z.object({ speaker: z.string(), t: z.string(), en: z.string() })).default([])
});
export type Skill = z.infer<typeof Skill>;

/* --------------------------------------------------------------- stories */

export const StoryLine = z.object({
  speaker: z.string(),
  t: z.string(),
  en: z.string(),
  hints: z.record(z.string(), z.string()).default({}),
  /** lemma ids to prefer when a form is ambiguous (as on items) */
  lemmas: z.array(z.string()).default([])
});

export const StoryChallenge = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('mcq'),
    prompt: z.string(),
    options: z.array(z.string()).min(2).max(4),
    answer: z.number().int().min(0),
    explain: z.string().optional()
  }),
  z.object({
    kind: z.literal('what-next'),
    prompt: z.string(),
    options: z.array(z.string()).min(2).max(4),
    answer: z.number().int().min(0)
  }),
  z.object({
    kind: z.literal('tap-heard'),
    /** index of the line (within lines) whose audio is replayed */
    line: z.number().int().min(0),
    /** the missing words that must be tapped in order */
    words: z.array(z.string()).min(1),
    distractors: z.array(z.string()).default([])
  }),
  z.object({
    kind: z.literal('match'),
    pairs: z.array(z.tuple([z.string(), z.string()])).min(3).max(6)
  })
]);

export const StoryStep = z.union([
  z.object({ line: StoryLine }),
  z.object({ challenge: StoryChallenge })
]);

export const Story = z.object({
  id: z.string(),
  lang: Lang,
  title: z.string(),
  titleEn: z.string(),
  section: z.string(),
  unlockAfter: z.string(),
  cefr: Cefr,
  characters: z.array(z.string()),
  steps: z.array(StoryStep).min(4)
});
export type Story = z.infer<typeof Story>;

/* ------------------------------------------------------- compiled output */

export type KcId = string;

export interface CompiledToken {
  /** surface text, including punctuation tokens */
  s: string;
  /** lemma KC id if it is a word */
  k?: KcId;
  /** hover gloss */
  g?: string;
  /** dictionary form shown with the gloss (querer for quiero) */
  l?: string;
  /** a phrase hint starts here and covers this many tokens */
  span?: number;
  /** no space between this token and the next (French elision: l' + homme) */
  j?: boolean;
  /** punctuation */
  p?: boolean;
}

export interface CompiledItem extends Omit<Item, 'acceptT' | 'acceptEn' | 'hints'> {
  acceptT: string[];
  acceptEn: string[];
  kcs: KcId[];
  /** KCs first introduced by this skill (the generator weights these) */
  newKcs: KcId[];
  tokens: CompiledToken[];
  audio?: string;
}

export interface CompiledWord extends NewWord {
  kc: KcId;
  audio?: string;
  exampleAudio?: string;
}

export interface CompiledSkill {
  id: string;
  lang: Lang;
  title: string;
  titleEn: string;
  icon: string;
  tips: string;
  words: CompiledWord[];
  items: CompiledItem[];
  drills: (Drill & { kcs: KcId[]; audio?: string })[];
  scene: { speaker: string; t: string; en: string; audio?: string }[];
  batches: number;
  kcs: KcId[];
}

export interface CourseSkillRef {
  id: string;
  title: string;
  titleEn: string;
  icon: string;
  row: number;
  section: string;
  grammar: string[];
  characters: string[];
  bonus: boolean;
  price?: number;
  /** false when the skill is planned but its content isn't authored yet */
  available: boolean;
  batches: number;
  wordCount: number;
  /** KCs this skill introduces (for strength bars without loading the skill) */
  kcs: KcId[];
}

export interface CompiledCourse {
  lang: Lang;
  version: string;
  sections: {
    id: string;
    title: string;
    titleEn: string;
    cefr: string;
    canDo: string[];
    skills: CourseSkillRef[];
  }[];
  grammar: GrammarPoint[];
  cast: Cast;
  stories: { id: string; title: string; titleEn: string; section: string; unlockAfter: string; cefr: Cefr; available: boolean }[];
}

export interface CompiledLexicon {
  /** surface form (lowercased) -> lemma KC ids */
  forms: Record<string, KcId[]>;
  /** lemma KC id -> entry */
  lemmas: Record<KcId, { id: string; pos: Pos; en: string[]; gender?: string; cefr: Cefr; intro: string; forms: string[] }>;
}
