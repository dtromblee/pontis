/**
 * Content build: YAML (content/) → JSON the app loads (app/public/content/).
 *
 *   tsx tools/content/build.ts           build both languages
 *   tsx tools/content/build.ts --check   validate only (no files written)
 *   tsx tools/content/build.ts es        one language
 *
 * Besides compiling, this is where the course's promises are enforced:
 *  - every word in every sentence is either assumed A1 knowledge, taught by a
 *    prerequisite skill, or taught by this skill in this batch or earlier
 *  - "wrong" options are really wrong (not accepted by the answer patterns) and
 *    "also correct" options are really accepted
 *  - every taught word is recycled in several sentences
 */
import { contextGloss } from './glosses';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Cast, CompiledCourse, CompiledItem, CompiledLexicon, CompiledSkill, CompiledToken, CompiledWord, CourseSkillRef,
  Drill, Inventory, Item, KcId, Lang, Lemma, NewWord, Pos, Skill, SkillPlan, Story
} from '../../app/src/content/schema.ts';
import { compileAnswers, countExpansions, PatternError, tokenize, normalizeText } from '../../app/src/engine/grader/index.ts';
import { clozeAccepts } from '../../app/src/engine/lesson.ts';
import { ContentError, LANGS, ROOT, loadCast, loadInventory, loadLexicon, loadSkills, loadStories, readYaml } from './load.ts';

export interface Report {
  errors: string[];
  warnings: string[];
  stats: Record<string, unknown>;
}

const OUT = path.join(ROOT, 'app', 'public', 'content');
const AUDIO_DIR = path.join(ROOT, 'app', 'public', 'audio');
const MANIFEST_DIR = path.join(ROOT, 'tools', 'audio', 'manifest');

const ELISIONS: Record<string, string> = {
  "j'": 'je', "l'": 'le', "d'": 'de', "qu'": 'que', "n'": 'ne', "s'": 'se', "m'": 'me', "t'": 'te', "c'": 'ce',
  "jusqu'": 'jusque', "lorsqu'": 'lorsque', "puisqu'": 'puisque', "quoiqu'": 'quoique'
};

export const wordKc = (lang: Lang, lemma: string) => `${lang}:w:${lemma}`;
export const chunkKc = (lang: Lang, lemma: string) =>
  `${lang}:c:${normalizeText(lemma, lang).replace(/[' ]+/g, '-').replace(/[^\p{L}\p{N}-]/gu, '')}`;

/* ---------------------------------------------------------------- display tokens */

/** Split a sentence into display tokens: words, punctuation, French elisions. */
// French pronoun suffixes joined by hyphens: voulez-vous, est-ce, a-t-il, donne-le-moi
const FR_HYPHEN_SUFFIX = /^(.*?\p{L})(-t)?-(je|tu|il|elle|on|nous|vous|ils|elles|ce|moi|toi|le|la|les|lui|leur|y|en|ci|là)$/iu;

export function displayTokens(text: string, lang: Lang, isWord?: (w: string) => boolean): { s: string; p?: boolean; j?: boolean }[] {
  const out: { s: string; p?: boolean; j?: boolean }[] = [];
  const re = /([\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*['’]?)|([^\s\p{L}\p{N}]+)/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[2]) { out.push({ s: m[2], p: true }); continue; }
    let w = m[1]!.replace(/’/g, "'");
    if (lang === 'fr') {
      // l'homme → l' + homme ; aujourd'hui stays whole
      const el = /^((?:jusqu|lorsqu|puisqu|quoiqu|[jldnsmtc]|qu)')(\p{L}.*)$/iu.exec(w);
      // s'il / s'ils elide si, not se: keep them whole (they are lexicon entries)
      if (el && w.toLowerCase() !== "aujourd'hui" && !/^s'ils?$/i.test(w)) { out.push({ s: el[1]!, j: true }); w = el[2]!; }
      // peel pronoun suffixes off the right unless the whole compound is a word (rendez-vous, celui-ci)
      const suffixes: string[] = [];
      let m2: RegExpExecArray | null;
      while (w.includes('-') && !(isWord?.(w.toLowerCase()) ?? false) && (m2 = FR_HYPHEN_SUFFIX.exec(w))) {
        suffixes.unshift(`${m2[2] ?? ''}-${m2[3]}`);
        w = m2[1]!;
      }
      if (suffixes.length) {
        out.push({ s: w, j: true });
        suffixes.forEach((sf, k) => out.push(k < suffixes.length - 1 ? { s: sf, j: true } : { s: sf }));
        continue;
      }
    }
    out.push({ s: w });
  }
  return out;
}

/* ---------------------------------------------------------------- lexicon */

interface LexEntry {
  id: string;
  pos: Pos;
  en: string[];
  gender?: string;
  cefr: Lemma['cefr'];
  rank: number;
  intro: string;
  forms: string[];
}

function shortGloss(en: string[] | undefined): string | undefined {
  const g = en?.[0];
  if (!g) return undefined;
  return g.replace(/\([^)]*\)/g, '').split(/[;,]/)[0]!.trim() || undefined;
}

class Lexicon {
  entries = new Map<string, LexEntry>();
  forms = new Map<string, Set<string>>();

  constructor(lemmas: Lemma[]) {
    for (const l of lemmas) this.add({ id: l.id, pos: l.pos, en: l.en, gender: l.gender, cefr: l.cefr, rank: l.rank ?? 99999, intro: l.intro, forms: l.forms });
  }

  add(e: LexEntry) {
    this.entries.set(e.id, e);
    const bare = e.id.replace(/#.*$/, '');
    for (const f of [bare, ...e.forms]) this.addForm(f, e.id);
  }

  dropForm(f: string, id: string) {
    const k = f.toLowerCase();
    const e = this.entries.get(id);
    if (e) e.forms = e.forms.filter((x) => x.toLowerCase() !== k);
    const s = this.forms.get(k);
    if (s) { s.delete(id); if (!s.size) this.forms.delete(k); }
  }

  addForm(f: string, id: string) {
    const k = f.toLowerCase();
    let s = this.forms.get(k);
    if (!s) { s = new Set(); this.forms.set(k, s); }
    s.add(id);
  }

  candidates(surface: string, lang: Lang): string[] {
    let k = surface.toLowerCase().replace(/’/g, "'");
    if (lang === 'fr') k = k.replace(/^(-t)?-/, '');
    if (lang === 'fr' && ELISIONS[k]) k = ELISIONS[k]!;
    return [...(this.forms.get(k) ?? [])];
  }
}

function applyOverrides(lang: Lang, lex: Lexicon) {
  const f = path.join(ROOT, 'content', 'lexicon', lang, 'overrides.yaml');
  // French verb tables from the generator include compound tenses, so "ai", "a", "suis" turn up as
  // forms of partir, passer, sortir… Only avoir and être own their forms.
  if (lang === 'fr') {
    const aux = new Set<string>(['avoir', 'être']);
    for (const id of ['avoir', 'être']) for (const fm of lex.entries.get(id)?.forms ?? []) aux.add(fm.toLowerCase());
    for (const e of lex.entries.values()) {
      if (e.pos !== 'verb' || e.id === 'avoir' || e.id === 'être') continue;
      for (const fm of [...e.forms]) if (aux.has(fm.toLowerCase()) && fm.toLowerCase() !== e.id) lex.dropForm(fm, e.id);
    }
  }
  if (!fs.existsSync(f)) return;
  const o = (readYaml(f) ?? {}) as {
    known?: string[]; forms?: Record<string, string[]>; dropForms?: Record<string, string[]>;
    add?: { id: string; pos: Pos; en: string[]; gender?: string; forms?: string[] }[];
  };
  // core words the frequency sources lost (e.g. Spanish "a", "sí"): assumed known
  for (const a of o.add ?? []) {
    if (lex.entries.has(a.id)) continue;
    lex.add({ id: a.id, pos: a.pos, en: a.en, gender: a.gender, cefr: 'A1', rank: 0, intro: 'known', forms: a.forms ?? [] });
  }
  for (const id of o.known ?? []) {
    const e = lex.entries.get(id);
    if (e) e.intro = 'known';
    else throw new ContentError(`overrides.yaml (${lang}): known word "${id}" is not in the lexicon; use add:`);
  }
  for (const [id, forms] of Object.entries(o.forms ?? {})) {
    const e = lex.entries.get(id);
    if (!e) continue;
    for (const fm of forms) {
      if (!e.forms.includes(fm)) e.forms.push(fm);
      lex.addForm(fm, id);
    }
  }
  // generator noise: forms that belong to another word (souvenir ← "de", nièce ← "neveu")
  for (const [id, forms] of Object.entries(o.dropForms ?? {})) {
    if (!lex.entries.has(id)) throw new ContentError(`overrides.yaml (${lang}): dropForms lemma "${id}" is not in the lexicon`);
    for (const fm of forms) lex.dropForm(fm, id);
  }
}

/* ---------------------------------------------------------------- course order */

interface PlanRef { plan: SkillPlan; section: string; index: number }

function courseOrder(inv: Inventory): PlanRef[] {
  const out: PlanRef[] = [];
  let i = 0;
  for (const sec of inv.sections) for (const p of sec.skills) out.push({ plan: p, section: sec.id, index: i++ });
  return out;
}

/** Skills that are guaranteed done before `id` is unlocked. */
function prerequisites(order: PlanRef[], id: string): Set<string> {
  const me = order.find((o) => o.plan.id === id);
  const out = new Set<string>();
  if (!me) return out;
  const core = (s: string) => /^s[1-4]$/.test(s);
  for (const o of order) {
    if (o.plan.id === id) continue;
    if (me.section === 'bonus') {
      // bonus skills can be bought any time after Section 1 opens: only s0/s1 rows above
      continue;
    }
    if (core(me.section) && core(o.section) && o.section < me.section) out.add(o.plan.id);
    if (o.section === me.section && o.plan.row < me.plan.row) out.add(o.plan.id);
  }
  return out;
}

/* ---------------------------------------------------------------- audio */

function voiceKey(cast: Cast, speaker: string | undefined): { voice: string; pitch: number; locale: string } | null {
  const c = cast.characters.find((x) => x.id === (speaker ?? 'narrator')) ?? cast.characters.find((x) => x.id === 'narrator');
  if (!c || c.textOnly || !c.voiceLocale) return null;
  return { voice: c.voice ?? `${c.voiceLocale}:unassigned`, pitch: c.voicePitch ?? 0, locale: c.voiceLocale };
}

interface Clip { id: string; text: string; voice: string; pitch: number; locale: string }

function clipFor(lang: Lang, cast: Cast, speaker: string | undefined, text: string, clips: Map<string, Clip>): string | undefined {
  const v = voiceKey(cast, speaker);
  if (!v) return undefined;
  const id = crypto.createHash('sha1').update(`${v.voice}|${v.pitch}|${text}`).digest('hex').slice(0, 16);
  clips.set(id, { id, text, ...v });
  const rel = `audio/${lang}/${id}.mp3`;
  return fs.existsSync(path.join(AUDIO_DIR, lang, `${id}.mp3`)) ? rel : undefined;
}

/* ---------------------------------------------------------------- the build */

interface LangBuild {
  course: CompiledCourse;
  skills: CompiledSkill[];
  stories: (Story & { compiled: unknown })[];
  lexicon: CompiledLexicon;
  clips: Clip[];
}

export function buildLang(lang: Lang, report: Report): LangBuild {
  const err = (m: string) => report.errors.push(`${lang}: ${m}`);
  const warn = (m: string) => report.warnings.push(`${lang}: ${m}`);
  const inv = loadInventory(lang);
  const cast = loadCast(lang);
  const lex = new Lexicon(loadLexicon(lang));
  applyOverrides(lang, lex);
  const order = courseOrder(inv);
  const planById = new Map(order.map((o) => [o.plan.id, o]));
  const grammarIds = new Set(inv.grammar.map((g) => g.id));
  // A1 grammar is the course's entry assumption: allowed (and reviewable) everywhere
  const entryGrammar = inv.grammar.filter((g) => g.cefr === 'A1').map((g) => g.id);
  const speakers = new Set(cast.characters.map((c) => c.id));
  const textOnly = new Set(cast.characters.filter((c) => c.textOnly).map((c) => c.id));
  const properNouns = new Set<string>();
  for (const c of cast.characters) for (const part of [c.name, c.shortName ?? '']) for (const w of part.split(/[\s"“”]+/)) if (w) properNouns.add(w);
  for (const n of cast.names) for (const w of n.split(/\s+/)) if (w) properNouns.add(w);
  const clips = new Map<string, Clip>();

  const loaded = loadSkills(lang);
  const authored = new Map<string, { file: string; skill: Skill }>();
  for (const l of loaded) {
    if (l.skill.lang !== lang) err(`${l.file}: lang mismatch`);
    if (!planById.has(l.skill.id)) { err(`${l.skill.id}: not in the inventory`); continue; }
    if (authored.has(l.skill.id)) err(`${l.skill.id}: authored twice`);
    authored.set(l.skill.id, l);
  }

  /* 1. register taught words in the lexicon (in course order) */
  const taughtBy = new Map<KcId, { skill: string; batch: number; word: NewWord; chunk: boolean }>();
  for (const o of order) {
    const a = authored.get(o.plan.id);
    if (!a) continue;
    for (const [list, chunk] of [[a.skill.words, false], [a.skill.chunks, true]] as const) {
      for (const w of list) {
        const kc = chunk ? chunkKc(lang, w.lemma) : wordKc(lang, w.lemma);
        const prev = taughtBy.get(kc);
        if (prev && !w.focus) err(`${o.plan.id}: "${w.lemma}" is already taught by ${prev.skill}`);
        if (!prev || !w.focus) taughtBy.set(kc, { skill: o.plan.id, batch: w.batch, word: w, chunk });
        if (chunk) continue;
        const existing = lex.entries.get(w.lemma);
        if (existing) {
          if (existing.intro === 'known' && !w.focus) warn(`${o.plan.id}: "${w.lemma}" is assumed A1 knowledge; mark it focus: true or pick a new word`);
          if (!w.focus || existing.intro !== 'known') existing.intro = o.plan.id;
          for (const f of w.forms) { if (!existing.forms.includes(f)) existing.forms.push(f); lex.addForm(f, w.lemma); }
          if (w.show) lex.addForm(w.show, w.lemma);
          if (!existing.en.length) existing.en = w.en;
        } else {
          if (w.focus) err(`${o.plan.id}: focus word "${w.lemma}" is not in the lexicon`);
          lex.add({ id: w.lemma, pos: w.part ?? 'noun', en: w.en, gender: w.gender, cefr: o.section === 's1' ? 'A2' : o.section === 's4' ? 'B2' : 'B1', rank: 99999, intro: o.plan.id, forms: w.forms });
          if (w.show) lex.addForm(w.show, w.lemma);
        }
      }
    }
  }

  /** May this KC appear in skill S at batch b? */
  const allowed = (kc: KcId, skillId: string, batch: number, prereq: Set<string>): boolean => {
    if (isKnown(kc)) return true; // includes focus words, which stay assumed knowledge
    const t = taughtBy.get(kc);
    if (t) return t.skill === skillId ? t.batch <= batch : prereq.has(t.skill);
    return false;
  };
  const isKnown = (kc: KcId): boolean => {
    const id = kc.replace(/^[a-z]{2}:w:/, '');
    return lex.entries.get(id)?.intro === 'known';
  };

  /* 2. tokenizer with KC tagging */
  const isWord = (w: string) => lex.forms.has(w);
  const glossLex = {
    isVerb: (w: string) => lex.candidates(w, lang).some((c) => lex.entries.get(c)?.pos === 'verb' && !['el', 'la', 'le', 'de'].includes(c)) &&
      !lex.candidates(w, lang).some((c) => ['noun', 'adj', 'det', 'num'].includes(lex.entries.get(c)?.pos ?? ''))
  };
  const tagTokens = (
    text: string, ctx: { skillId: string; prereq: Set<string>; prefer: string[]; hints: Record<string, string>; where: string; batch: number; warnUnknown: boolean }
  ): { tokens: CompiledToken[]; kcs: KcId[] } => {
    const raw = displayTokens(text, lang, isWord);
    const tokens: CompiledToken[] = raw.map((r) => ({ ...r }));
    const kcs: KcId[] = [];
    // taught chunks first: their words are covered by the chunk's KC
    const covered = new Set<number>();
    for (const [kc, t] of taughtBy) {
      if (!t.chunk) continue;
      const surfaces = [t.word.lemma, t.word.show, ...t.word.forms].filter(Boolean) as string[];
      for (const sf of surfaces) {
        const words = displayTokens(sf, lang, isWord).filter((x) => !x.p).map((x) => x.s.toLowerCase());
        for (let i = 0; i + words.length <= tokens.length; i++) {
          if (!words.every((w, j) => !tokens[i + j]!.p && tokens[i + j]!.s.toLowerCase() === w)) continue;
          if (!allowed(kc, ctx.skillId, ctx.batch, ctx.prereq)) {
            err(`${ctx.where}: chunk "${t.word.lemma}" is untaught at batch ${ctx.batch} (taught by ${t.skill} batch ${t.batch})`);
          }
          for (let j = 0; j < words.length; j++) covered.add(i + j);
          tokens[i]!.span = words.length;
          tokens[i]!.g = t.word.en[0];
          tokens[i]!.l = t.word.lemma;
          if (!kcs.includes(kc)) kcs.push(kc);
        }
      }
    }
    raw.forEach((r, i) => {
      if (r.p) return;
      const surface = r.s;
      if (/^\d+([.,:]\d+)?$/.test(surface)) return;
      const cands = lex.candidates(surface, lang);
      const tok = tokens[i]!;
      const hint = ctx.hints[surface] ?? ctx.hints[surface.toLowerCase()];
      // inside a chunk, a word only gets its own KC when it is already allowed on its own
      if (covered.has(i)) {
        const own = cands.map((c) => wordKc(lang, c)).find((k) => allowed(k, ctx.skillId, ctx.batch, ctx.prereq));
        if (own) { tok.k = own; if (!kcs.includes(own)) kcs.push(own); }
        return;
      }
      if (!cands.length) {
        const capital = surface[0] !== surface[0]!.toLowerCase();
        if (hint) { tok.g = hint; return; }
        if (properNouns.has(surface) || (capital && i > 0)) return;
        if (capital && i === 0 && properNouns.has(surface)) return;
        if (ctx.warnUnknown) err(`${ctx.where}: "${surface}" is not in the lexicon and not taught (add it to words, or give a hint)`);
        return;
      }
      const score = (id: string) => {
        const kc = wordKc(lang, id);
        let s = 0;
        if (ctx.prefer.includes(id)) s += 1000;
        const t = taughtBy.get(kc);
        if (t?.skill === ctx.skillId) s += 300;
        else if (t && ctx.prereq.has(t.skill)) s += 200;
        if (isKnown(kc)) s += 100;
        if (id.replace(/#.*$/, '') === surface.toLowerCase()) s += 20;
        s -= Math.min(99, (lex.entries.get(id)?.rank ?? 99999) / 1000);
        return s;
      };
      const ranked = cands.slice().sort((a, b) => score(b) - score(a));
      const pick = ranked[0]!;
      const kc = wordKc(lang, pick);
      // ambiguity only matters when a non-assumed lemma is in play and the author didn't say
      const contenders = ranked.filter((c) => !isKnown(wordKc(lang, c)));
      if (contenders.length && ranked.length > 1 && !ctx.prefer.some((p) => cands.includes(p)) && score(ranked[0]!) - score(ranked[1]!) < 100) {
        report.warnings.push(`${lang}: ${ctx.where}: "${surface}" could be ${ranked.slice(0, 3).join(' / ')}; tagged ${pick} (set lemmas: [...] to choose)`);
      }
      // a newly taught lemma beating a known lemma of another part of speech (baño: bañarse vs el baño)
      const pickPos = lex.entries.get(pick)?.pos;
      if (!ctx.prefer.some((p) => cands.includes(p)) && taughtBy.get(kc)?.skill === ctx.skillId) {
        const rival = ranked.find((c) => c !== pick && isKnown(wordKc(lang, c)) && lex.entries.get(c)?.pos !== pickPos);
        if (rival) report.warnings.push(`${lang}: ${ctx.where}: "${surface}" tagged as new ${pick} (${pickPos}) over known ${rival} (${lex.entries.get(rival)?.pos}); set lemmas: [...] to confirm`);
      }
      tok.k = kc;
      const t = taughtBy.get(kc);
      tok.g = hint ?? (t ? t.word.en[0] : shortGloss(lex.entries.get(pick)?.en));
      tok.l = pick.replace(/#.*$/, '');
      if (!kcs.includes(kc)) kcs.push(kc);
    });
    // function words: contextual glosses instead of dictionary senses
    tokens.forEach((tok, i) => {
      if (tok.p || !tok.k || tok.span || covered.has(i)) return;
      if (ctx.hints[tok.s] ?? ctx.hints[tok.s.toLowerCase()]) return;
      const r = contextGloss(lang, tokens, i, glossLex);
      if (!r) return;
      tok.g = r.g;
      if (r.l) tok.l = r.l;
      if (r.k && lex.entries.has(r.k.split(':w:')[1]!) && tok.k !== r.k) {
        const old = tok.k;
        tok.k = r.k;
        if (!tokens.some((t) => t.k === old)) { const at = kcs.indexOf(old); if (at >= 0) kcs.splice(at, 1); }
        if (!kcs.includes(r.k)) kcs.push(r.k);
      }
    });
    // phrase hints: "por favor": "please"
    for (const [phrase, gloss] of Object.entries(ctx.hints)) {
      if (!phrase.includes(' ')) continue;
      const words = displayTokens(phrase, lang, isWord).map((t) => t.s.toLowerCase());
      for (let i = 0; i + words.length <= tokens.length; i++) {
        if (words.every((w, j) => tokens[i + j]!.s.toLowerCase() === w)) { tokens[i]!.span = words.length; tokens[i]!.g = gloss; break; }
      }
    }
    return { tokens, kcs };
  };

  const checkPatterns = (patterns: string[], where: string) => {
    for (const p of patterns) {
      try {
        const n = countExpansions(p);
        if (n > 4000) err(`${where}: pattern expands to ${n} answers (max 4000): ${p}`);
      } catch (e) {
        if (e instanceof PatternError) err(`${where}: bad pattern "${p}": ${e.message}`);
        else throw e;
      }
    }
  };

  /* 3. compile each authored skill */
  const compiledSkills: CompiledSkill[] = [];
  for (const o of order) {
    const a = authored.get(o.plan.id);
    if (!a) continue;
    const sk = a.skill;
    const where = (x: string) => `${sk.id}/${x}`;
    const prereq = prerequisites(order, sk.id);
    const allowedGrammar = new Set<string>([...entryGrammar, ...o.plan.grammar]);
    for (const p of prereq) for (const g of planById.get(p)?.plan.grammar ?? []) allowedGrammar.add(g);
    const batches = Math.max(1, ...sk.words.map((w) => w.batch), ...sk.chunks.map((w) => w.batch));
    if (!sk.tips.trim()) err(`${sk.id}: Tips & Notes are empty`);

    // words
    const words: CompiledWord[] = [];
    for (const w of [...sk.words, ...sk.chunks]) {
      const chunk = sk.chunks.includes(w);
      const kc = chunk ? chunkKc(lang, w.lemma) : wordKc(lang, w.lemma);
      words.push({
        ...w, kc,
        audio: clipFor(lang, cast, 'narrator', w.show ?? w.lemma.replace(/#.*$/, ''), clips),
        exampleAudio: w.example ? clipFor(lang, cast, 'narrator', w.example, clips) : undefined
      });
    }
    for (let b = 1; b <= batches; b++) {
      const n = words.filter((w) => w.batch === b).length;
      if (n === 0) err(`${sk.id}: batch ${b} introduces no words`);
      const items = sk.items.filter((i) => i.batch === b).length;
      if (items < 5) err(`${sk.id}: batch ${b} has only ${items} sentences (need ≥5)`);
    }

    // items
    const ids = new Set<string>();
    const items: CompiledItem[] = [];
    const usage = new Map<KcId, number>();
    for (const it of sk.items) {
      const w = where(it.id);
      if (ids.has(it.id)) err(`${w}: duplicate id`);
      ids.add(it.id);
      if (!speakers.has(it.speaker)) err(`${w}: unknown speaker ${it.speaker}`);
      if (it.batch > batches) err(`${w}: batch ${it.batch} > skill batches ${batches}`);
      for (const g of it.grammar) {
        if (!grammarIds.has(g)) err(`${w}: unknown grammar ${g}`);
        else if (!allowedGrammar.has(g)) err(`${w}: grammar ${g} is not taught yet at ${sk.id}`);
      }
      checkPatterns([it.t, ...it.acceptT], `${w} acceptT`);
      checkPatterns([it.en, ...it.acceptEn], `${w} acceptEn`);
      const { tokens, kcs } = tagTokens(it.t, { skillId: sk.id, prereq, prefer: it.lemmas, hints: it.hints, where: w, batch: it.batch, warnUnknown: true });
      for (const l of it.lemmas) { const k = wordKc(lang, l); if (!kcs.includes(k)) { if (lex.entries.has(l)) kcs.push(k); else err(`${w}: lemmas: unknown lemma ${l}`); } }
      for (const k of kcs) {
        if (!allowed(k, sk.id, it.batch, prereq)) {
          const t = taughtBy.get(k);
          err(`${w}: "${k.replace(/^.*?:[wc]:/, '')}" is untaught at batch ${it.batch}${t ? ` (taught by ${t.skill} batch ${t.batch})` : ''}: "${it.t}"`);
        }
        usage.set(k, (usage.get(k) ?? 0) + 1);
      }
      // wrong options must be wrong; alternative options must be right
      try {
        const accT = compileAnswers([it.t, ...it.acceptT], lang);
        const accEn = compileAnswers([it.en, ...it.acceptEn], 'en');
        for (const x of it.wrongT) if (accT.exact.has(tokenize(x, lang).join(' '))) err(`${w}: wrongT "${x}" is accepted by acceptT`);
        for (const x of it.wrongEn) if (accEn.exact.has(tokenize(x, 'en').join(' '))) err(`${w}: wrongEn "${x}" is accepted by acceptEn`);
        for (const x of it.altT) if (!accT.exact.has(tokenize(x, lang).join(' '))) err(`${w}: altT "${x}" is not accepted by acceptT`);
      } catch (e) { if (!(e instanceof PatternError)) throw e; }
      if (it.cloze) {
        if (!it.t.includes(it.cloze)) err(`${w}: cloze "${it.cloze}" not found in "${it.t}"`);
        const acc = clozeAccepts({ ...it, kcs: [], newKcs: [], tokens: [] } as unknown as CompiledItem, lang).map((x) => normalizeText(x, lang));
        for (const x of it.clozeWrong) if (acc.includes(normalizeText(x, lang))) err(`${w}: clozeWrong "${x}" is an accepted filler`);
      }
      if (it.wrongT.length === 1 && it.altT.length === 0) warn(`${w}: mark-all needs ≥2 wrongT (or 1 wrongT + 1 altT)`);
      const not = [...it.not];
      if (textOnly.has(it.speaker)) for (const k of ['listen-tap', 'dictation']) if (!not.includes(k)) not.push(k);
      const newKcs = kcs.filter((k) => taughtBy.get(k)?.skill === sk.id);
      items.push({
        ...it, id: `${sk.id}.${it.id}`, not, acceptT: it.acceptT, acceptEn: it.acceptEn, kcs: [...kcs, ...it.grammar.filter((g) => !kcs.includes(g))], newKcs, tokens,
        audio: clipFor(lang, cast, it.speaker, it.t, clips)
      });
    }

    // drills
    const drills: CompiledSkill['drills'] = [];
    for (const d of sk.drills) {
      const w = where(d.id);
      if (ids.has(d.id)) err(`${w}: duplicate id`);
      ids.add(d.id);
      const texts = drillTexts(d);
      const kcs: KcId[] = [];
      for (const t of texts) for (const k of tagTokens(t, { skillId: sk.id, prereq, prefer: d.lemmas, hints: {}, where: w, batch: d.batch, warnUnknown: true }).kcs) if (!kcs.includes(k)) kcs.push(k);
      for (const k of kcs) if (!allowed(k, sk.id, d.batch, prereq)) err(`${w}: "${k.replace(/^.*?:[wc]:/, '')}" is untaught at batch ${d.batch}`);
      for (const g of d.grammar) if (!allowedGrammar.has(g)) err(`${w}: grammar ${g} not taught yet`);
      if ('answer' in d && 'options' in d && typeof d.answer === 'number' && d.answer >= d.options.length) err(`${w}: answer index out of range`);
      if (d.type === 'spot-error' && (d.sentence.match(/\*[^*]+\*/g)?.length ?? 0) !== 1) err(`${w}: spot-error needs exactly one *wrong* token`);
      if (d.type === 'form' && !d.sentence.includes('___')) err(`${w}: form drill needs ___`);
      if (d.type === 'transform') checkPatterns(d.to, w);
      const audioText = d.type === 'chat' ? d.prompt : d.type === 'minimal-pair' ? d.say : undefined;
      drills.push({ ...d, id: `${sk.id}.${d.id}`, kcs: [...kcs, ...d.grammar], audio: audioText ? clipFor(lang, cast, d.speaker ?? (d.type === 'minimal-pair' ? 'narrator' : undefined), audioText, clips) : undefined } as CompiledSkill['drills'][number]);
    }

    // recycling: each taught word in ≥3 sentences
    for (const wd of words) {
      const n = usage.get(wd.kc) ?? 0;
      if (n === 0) err(`${sk.id}: "${wd.lemma}" is taught but never used in a sentence`);
      else if (n < 3) warn(`${sk.id}: "${wd.lemma}" appears in only ${n} sentence(s); aim for ≥3`);
    }
    // pairable glosses must be unambiguous inside a batch
    for (let b = 1; b <= batches; b++) {
      const seen = new Map<string, string>();
      for (const wd of words.filter((x) => x.batch === b && x.pairable)) {
        const g = wd.en[0]!.toLowerCase();
        if (seen.has(g)) warn(`${sk.id}: batch ${b}: "${wd.lemma}" and "${seen.get(g)}" share the gloss "${g}"`);
        seen.set(g, wd.lemma);
      }
    }

    const scene = sk.scene.map((l) => ({ ...l, audio: clipFor(lang, cast, l.speaker, l.t, clips) }));
    for (const l of sk.scene) if (!speakers.has(l.speaker)) err(`${sk.id}/scene: unknown speaker ${l.speaker}`);

    compiledSkills.push({
      id: sk.id, lang, title: o.plan.title, titleEn: o.plan.titleEn, icon: o.plan.icon, tips: sk.tips,
      words, items, drills, scene, batches,
      kcs: [...new Set([...words.map((w) => w.kc), ...o.plan.grammar])]
    });
    report.stats[sk.id] = { words: sk.words.length, newWords: sk.words.filter((w) => !w.focus).length, chunks: sk.chunks.length, items: items.length, drills: drills.length, batches };
  }

  /* 4. stories */
  const stories: LangBuild['stories'] = [];
  for (const { story } of loadStories(lang)) {
    const w = `story ${story.id}`;
    const after = planById.get(story.unlockAfter);
    if (!after) { err(`${w}: unlockAfter ${story.unlockAfter} is not a skill`); continue; }
    const prereq = prerequisites(order, story.unlockAfter);
    prereq.add(story.unlockAfter);
    for (const c of story.characters) if (!speakers.has(c)) err(`${w}: unknown character ${c}`);
    let lineIdx = 0;
    const steps = story.steps.map((st) => {
      if ('line' in st) {
        const l = st.line;
        if (!speakers.has(l.speaker)) err(`${w}: unknown speaker ${l.speaker}`);
        const { tokens, kcs } = tagTokens(l.t, { skillId: '__story__', prereq, prefer: l.lemmas, hints: l.hints, where: `${w} line ${lineIdx}`, batch: 99, warnUnknown: true });
        // stories may stretch a little, but every unknown word needs a hint
        for (const k of kcs) {
          if (!allowed(k, '__story__', 99, prereq)) {
            const tok = tokens.find((t) => t.k === k);
            if (!tok || !(l.hints[tok.s] ?? l.hints[tok.s.toLowerCase()])) err(`${w} line ${lineIdx}: "${tok?.s ?? k}" is untaught here; add a hint`);
          }
        }
        lineIdx++;
        return { line: { ...l, tokens, kcs, audio: clipFor(lang, cast, l.speaker, l.t, clips) } };
      }
      const c = st.challenge;
      if ((c.kind === 'mcq' || c.kind === 'what-next') && c.answer >= c.options.length) err(`${w}: challenge answer out of range`);
      if (c.kind === 'tap-heard') {
        const target = story.steps.filter((x) => 'line' in x)[c.line];
        if (!target || !('line' in target)) err(`${w}: tap-heard points at line ${c.line}, which does not exist`);
        else if (c.line >= lineIdx) err(`${w}: tap-heard replays line ${c.line} before the learner has heard it`);
        else {
          const toks = target.line.t.toLocaleLowerCase(lang).split(/[^\p{L}\p{N}'’-]+/u).filter(Boolean);
          let at = -1;
          for (const word of c.words) {
            const i = toks.indexOf(word.toLocaleLowerCase(lang), at + 1);
            if (i < 0) { err(`${w}: tap-heard word "${word}" is not in line ${c.line} (in order): "${target.line.t}"`); break; }
            at = i;
          }
          for (const d of c.distractors) if (toks.includes(d.toLocaleLowerCase(lang))) err(`${w}: tap-heard distractor "${d}" occurs in the line itself`);
        }
      }
      return { challenge: c };
    });
    stories.push({ ...story, compiled: { ...story, steps } });
  }

  /* 5. course */
  const course: CompiledCourse = {
    lang,
    version: new Date().toISOString().slice(0, 10),
    sections: inv.sections.map((sec) => ({
      id: sec.id, title: sec.title, titleEn: sec.titleEn, cefr: sec.cefr, canDo: sec.canDo ?? [],
      skills: sec.skills.map((p): CourseSkillRef => {
        const c = compiledSkills.find((s) => s.id === p.id);
        return {
          id: p.id, title: p.title, titleEn: p.titleEn, icon: p.icon, row: p.row, section: sec.id, grammar: p.grammar,
          characters: p.characters, bonus: p.bonus ?? sec.id === 'bonus', price: p.price, available: !!c,
          batches: c?.batches ?? 0, wordCount: c?.words.length ?? 0, kcs: c?.kcs ?? []
        };
      })
    })),
    grammar: inv.grammar,
    cast,
    stories: stories.map((s) => ({ id: s.id, title: s.title, titleEn: s.titleEn, section: s.section, unlockAfter: s.unlockAfter, cefr: s.cefr, available: true }))
  };

  /* 6. lexicon for the app: every form (typo protection) + lemma info */
  const lexOut: CompiledLexicon = { forms: {}, lemmas: {} };
  for (const [f, ids] of lex.forms) lexOut.forms[f] = [...ids].map((id) => wordKc(lang, id));
  for (const e of lex.entries.values()) {
    lexOut.lemmas[wordKc(lang, e.id)] = { id: e.id, pos: e.pos, en: e.en.slice(0, 3), gender: e.gender, cefr: e.cefr, intro: e.intro, forms: e.forms };
  }

  report.stats[`${lang}:properNouns`] = properNouns.size;
  return { course, skills: compiledSkills, stories, lexicon: lexOut, clips: [...clips.values()] };
}

function drillTexts(d: Drill): string[] {
  switch (d.type) {
    case 'chat': return [d.prompt, d.options[d.answer] ?? ''];
    case 'transform': return [d.from, d.to[0]!.replace(/[{}()[\]|]/g, ' ')];
    case 'spot-error': return [d.fix];
    case 'form': return [d.sentence.replace('___', d.answer)];
    case 'minimal-pair': return [d.say];
    case 'register': return [d.options[d.answer] ?? ''];
  }
}

/* ---------------------------------------------------------------- main */

function writeJson(file: string, data: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
}

export function build(langs: Lang[], write: boolean): Report {
  const report: Report = { errors: [], warnings: [], stats: {} };
  for (const lang of langs) {
    let b: LangBuild;
    try { b = buildLang(lang, report); } catch (e) {
      if (e instanceof ContentError) { report.errors.push(e.message); continue; }
      throw e;
    }
    if (!write) continue;
    const dir = path.join(OUT, lang);
    fs.rmSync(dir, { recursive: true, force: true });
    writeJson(path.join(dir, 'course.json'), b.course);
    writeJson(path.join(dir, 'lexicon.json'), b.lexicon);
    for (const s of b.skills) writeJson(path.join(dir, 'skills', `${s.id}.json`), s);
    for (const s of b.stories) writeJson(path.join(dir, 'stories', `${s.id}.json`), s.compiled);
    fs.mkdirSync(MANIFEST_DIR, { recursive: true });
    fs.writeFileSync(path.join(MANIFEST_DIR, `${lang}.json`), JSON.stringify(b.clips, null, 1));
    report.stats[`${lang}:clips`] = b.clips.length;
    report.stats[`${lang}:clipsMissing`] = b.clips.filter((c) => !fs.existsSync(path.join(AUDIO_DIR, lang, `${c.id}.mp3`))).length;
  }
  return report;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const quiet = args.includes('--quiet');
  const langs = (args.filter((a) => LANGS.includes(a as Lang)) as Lang[]);
  const r = build(langs.length ? langs : LANGS, !check);
  if (!quiet) for (const w of r.warnings) console.warn(`warn  ${w}`);
  for (const e of r.errors) console.error(`ERROR ${e}`);
  console.log(JSON.stringify(r.stats, null, 1));
  console.log(`${r.errors.length} error(s), ${r.warnings.length} warning(s)`);
  process.exit(r.errors.length ? 1 : 0);
}
