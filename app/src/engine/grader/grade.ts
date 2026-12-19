import { expandPattern } from './expand';
import { osaDistance } from './distance';
import { stripAccents, tokenize, type GradeLang } from './normalize';

export type Verdict = 'correct' | 'accent' | 'typo' | 'wrong';
export type Mark = 'ok' | 'accent' | 'typo' | 'wrong' | 'missing' | 'extra';

export interface TokenMark {
  /** the expected token (or the learner's token for "extra") */
  t: string;
  /** what the learner typed at this position, if anything */
  got?: string;
  mark: Mark;
}

export interface GradeResult {
  verdict: Verdict;
  /** the accepted answer closest to the input, in display form */
  best: string;
  marks: TokenMark[];
}

export interface GraderContext {
  lang: GradeLang;
  /** every real word form in the language (lowercase); blocks "typos" that are real words */
  realWords?: Set<string>;
  strictAccents?: boolean;
}

export interface AnswerSet {
  lang: GradeLang;
  display: string[];
  tokens: string[][];
  exact: Set<string>;
}

export function compileAnswers(patterns: string[], lang: GradeLang, cap = 4000): AnswerSet {
  const display: string[] = [];
  const tokens: string[][] = [];
  const exact = new Set<string>();
  for (const p of patterns) {
    for (const s of expandPattern(p, cap)) {
      const toks = tokenize(s, lang);
      const key = toks.join(' ');
      if (!key || exact.has(key)) continue;
      exact.add(key);
      display.push(s);
      tokens.push(toks);
      // spoken French drops the ne of a negation ("je sais pas"): accept it, show the written form
      if (lang === 'fr') {
        const casual = dropNe(toks);
        const ck = casual?.join(' ');
        if (casual && ck && !exact.has(ck)) { exact.add(ck); display.push(s); tokens.push(casual); }
      }
      if (display.length >= cap) break;
    }
  }
  return { lang, display, tokens, exact };
}

const FR_NEG = new Set(['pas', 'jamais', 'rien', 'plus', 'personne', 'guère', 'aucun', 'aucune']);
function dropNe(toks: string[]): string[] | null {
  const i = toks.findIndex((t, k) => (t === 'ne' || t === "n'") && toks.slice(k + 1, k + 5).some((x) => FR_NEG.has(x)));
  return i < 0 ? null : [...toks.slice(0, i), ...toks.slice(i + 1)];
}

type Op = { kind: 'eq' | 'accent' | 'typo' | 'sub' | 'ins' | 'del'; e?: string; g?: string };

// Spanish "tilde diacrítica": the accent tells apart two words that sound the same (qué/que, él/el).
// Leaving it off is a spelling slip, so it gets the accent nudge, not a fail. Accents that change the
// sound (está/esta, habló/hablo, papá/papa; French parlé/parle) make a different word and stay errors.
const ES_DIACRITIC = new Set([
  'él', 'tú', 'mí', 'té', 'sé', 'dé', 'sí', 'más', 'qué', 'cómo', 'dónde', 'cuándo', 'quién', 'quiénes',
  'cuál', 'cuáles', 'cuánto', 'cuánta', 'cuántos', 'cuántas', 'adónde', 'sólo', 'aún',
  'éste', 'ésta', 'éstos', 'éstas', 'ése', 'ésa', 'ésos', 'ésas', 'aquél', 'aquélla', 'aquéllos', 'aquéllas'
]);

// French accents that only tell apart two words that sound the same (où/ou, à/a, là/la, sûr/sur)
const FR_DIACRITIC = new Set(['à', 'où', 'là', 'çà', 'dû', 'sûr', 'sûre', 'sûrs', 'sûres', 'mûr', 'mûre', 'mûrs', 'mûres']);

function tokenRelation(expected: string, got: string, ctx: GraderContext): 'eq' | 'accent' | 'typo' | 'sub' {
  if (expected === got) return 'eq';
  const isReal = (w: string) => ctx.realWords?.has(w) ?? false;
  if (stripAccents(expected) === stripAccents(got)) {
    if (ctx.strictAccents) return 'sub';
    if (ctx.lang === 'es' && (ES_DIACRITIC.has(expected) || ES_DIACRITIC.has(got))) return 'accent';
    if (ctx.lang === 'fr' && (FR_DIACRITIC.has(expected) || FR_DIACRITIC.has(got))) return 'accent';
    // a different real word that only differs by accents (esta/está, hablo/habló, a/à) is an error
    if (isReal(got)) return 'sub';
    return 'accent';
  }
  const len = expected.length;
  const allowed = len >= 9 ? 2 : len >= 5 ? 1 : 0;
  if (allowed > 0 && !isReal(got)) {
    const d = osaDistance(stripAccents(expected), stripAccents(got), allowed);
    if (d <= allowed) return 'typo';
  }
  return 'sub';
}

const COST = { eq: 0, accent: 0.1, typo: 0.3, sub: 1.1, ins: 1, del: 1 } as const;

function align(exp: string[], got: string[], ctx: GraderContext): { cost: number; ops: Op[] } {
  const n = exp.length, m = got.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const rel: ('eq' | 'accent' | 'typo' | 'sub')[][] = Array.from({ length: n }, () => new Array(m));
  for (let i = 0; i <= n; i++) dp[i]![0] = i;
  for (let j = 0; j <= m; j++) dp[0]![j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const r = tokenRelation(exp[i - 1]!, got[j - 1]!, ctx);
      rel[i - 1]![j - 1] = r;
      dp[i]![j] = Math.min(dp[i - 1]![j - 1]! + COST[r], dp[i - 1]![j]! + COST.del, dp[i]![j - 1]! + COST.ins);
    }
  }
  const ops: Op[] = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const r = rel[i - 1]![j - 1]!;
      if (Math.abs(dp[i]![j]! - (dp[i - 1]![j - 1]! + COST[r])) < 1e-9) {
        ops.push({ kind: r, e: exp[i - 1], g: got[j - 1] });
        i--; j--;
        continue;
      }
    }
    if (i > 0 && Math.abs(dp[i]![j]! - (dp[i - 1]![j]! + COST.del)) < 1e-9) {
      ops.push({ kind: 'del', e: exp[i - 1] });
      i--;
      continue;
    }
    ops.push({ kind: 'ins', g: got[j - 1] });
    j--;
  }
  ops.reverse();
  return { cost: dp[n]![m]!, ops };
}

export function grade(input: string, answers: AnswerSet, ctx: GraderContext): GradeResult {
  const got = tokenize(input, ctx.lang);
  const key = got.join(' ');
  if (answers.exact.has(key)) {
    const idx = answers.tokens.findIndex((t) => t.join(' ') === key);
    return { verdict: 'correct', best: answers.display[idx] ?? answers.display[0] ?? '', marks: got.map((t) => ({ t, mark: 'ok' })) };
  }
  let bestIdx = 0;
  let best: { cost: number; ops: Op[] } | null = null;
  for (let k = 0; k < answers.tokens.length; k++) {
    const exp = answers.tokens[k]!;
    if (best && Math.abs(exp.length - got.length) > best.cost) continue;
    const a = align(exp, got, ctx);
    if (!best || a.cost < best.cost) { best = a; bestIdx = k; }
    if (best.cost < 0.05) break;
  }
  if (!best) return { verdict: 'wrong', best: answers.display[0] ?? '', marks: [] };
  const marks: TokenMark[] = best.ops.map((op) => {
    switch (op.kind) {
      case 'eq': return { t: op.e!, got: op.g, mark: 'ok' };
      case 'accent': return { t: op.e!, got: op.g, mark: 'accent' };
      case 'typo': return { t: op.e!, got: op.g, mark: 'typo' };
      case 'sub': return { t: op.e!, got: op.g, mark: 'wrong' };
      case 'del': return { t: op.e!, mark: 'missing' };
      case 'ins': return { t: op.g!, got: op.g, mark: 'extra' };
    }
  });
  const hard = best.ops.some((o) => o.kind === 'sub' || o.kind === 'ins' || o.kind === 'del');
  const verdict: Verdict = hard || got.length === 0 ? 'wrong' : best.ops.some((o) => o.kind === 'typo') ? 'typo' : 'accent';
  return { verdict, best: answers.display[bestIdx] ?? '', marks };
}

export function isAccepted(v: Verdict): boolean {
  return v !== 'wrong';
}
