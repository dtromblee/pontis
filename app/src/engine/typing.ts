/**
 * Smart typing: language-aware fixes applied as the learner types, the way a phone keyboard set to
 * Spanish or French would. Pure functions; the UI calls smartType on every single-character insertion.
 *
 * - Accents: when a word is finished (space or punctuation) and it is not a real word, but exactly one
 *   real word matches it once accents are ignored, the accented word replaces it (manana → mañana,
 *   telefono → teléfono, ecole → école). Ambiguous words are left alone (esta/está, ou/où).
 * - Spanish: typing ? or ! at the end of a sentence adds the opening ¿ or ¡ at its start.
 * - French: a no-break space goes before ? ! : ; and « », and " becomes « or ».
 * - English: a lone "i" becomes "I".
 */
import type { GradeLang } from './grader/normalize';

export type AccentIndex = Map<string, string>;

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Real words that happen to look like a missing accent (papa "potato" vs papá, the vs thé). */
const KEEP: Record<string, string[]> = { es: ['papa', 'mama', 'ano', 'sabana', 'secretaria', 'practica', 'esta', 'este'], fr: ['the', 'a', 'ou', 'la', 'du', 'sur', 'mur'] };

/**
 * Unaccented form → the only real accented form it can be. Pass the lexicon's form → lemma ids map:
 * an unaccented spelling listed only as an alias of the accented word's lemmas (tambien → también) is not a
 * word of its own, but one with lemmas of its own (numero, "I number", vs número) is, and is left alone.
 * Forms with two accented readings (eleve: élève, élevé) are dropped.
 */
export function buildAccentIndex(forms: Record<string, string[]> | Iterable<string>, lang?: GradeLang): AccentIndex {
  const map: Record<string, string[]> = {};
  if (Array.isArray(forms) || forms instanceof Set) { for (const w of forms as Iterable<string>) map[w] = [w]; }
  else Object.assign(map, forms as Record<string, string[]>);
  const keep = new Set(lang ? KEEP[lang] ?? [] : []);
  const accented = new Map<string, Set<string>>(); // folded → accented spellings
  for (const w of Object.keys(map)) {
    const lw = w.toLowerCase();
    const f = fold(lw);
    if (f === lw || !/^[\p{L}'-]+$/u.test(lw)) continue;
    let set = accented.get(f);
    if (!set) accented.set(f, (set = new Set()));
    set.add(lw);
  }
  const out: AccentIndex = new Map();
  for (const [f, spellings] of accented) {
    if (spellings.size !== 1 || keep.has(f)) continue;
    const target = [...spellings][0]!;
    const plain = map[f];
    // the lexicon's own headword is unaccented (examen, joven): the accented spelling is the mistake
    if ((map[target] ?? []).some((l) => l.slice(l.lastIndexOf(':') + 1) === f)) continue;
    if (plain) {
      // the plain spelling is fine as long as it only stands for the accented word's lemmas
      const targetLemmas = new Set(map[target] ?? []);
      if (!plain.every((l) => targetLemmas.has(l))) continue;
    }
    out.set(f, target);
  }
  return out;
}

export interface SmartResult {
  text: string;
  caret: number;
  /** what was changed, to show the learner (and undo on Backspace) */
  fix?: { from: string; to: string; before: string; beforeCaret: number };
}

const NBSP = '\u00a0';
const WORD_END = /[\s.,;:!?¿¡«»"…)]/u;

function matchCase(src: string, word: string): string {
  if (src === src.toUpperCase() && src.length > 1) return word.toUpperCase();
  if (src[0] && src[0] === src[0].toUpperCase()) return word[0]!.toUpperCase() + word.slice(1);
  return word;
}

/**
 * Apply smart fixes after the learner inserted one character. `prev` is the text before, `next` after,
 * `caret` the caret position in `next` (just after the inserted character). Returns null when nothing changes.
 */
export function smartType(prev: string, next: string, caret: number, lang: GradeLang, accents?: AccentIndex): SmartResult | null {
  if (next.length !== prev.length + 1) return null;
  const ch = next[caret - 1];
  if (ch === undefined) return null;
  let text = next;
  let pos = caret;
  const fixes: string[] = [];
  let from = '';
  let to = '';

  // 1. accents on the word just finished
  if (accents && lang !== 'en' && WORD_END.test(ch)) {
    const before = text.slice(0, pos - 1);
    const m = /([\p{L}]+)$/u.exec(before);
    if (m) {
      const word = m[1]!;
      // French elision: only look at what follows the apostrophe (l'ecole → l'école)
      const hit = accents.get(word.toLowerCase());
      if (hit && fold(word) === word.toLowerCase()) {
        const fixed = matchCase(word, hit);
        const start = before.length - word.length;
        text = text.slice(0, start) + fixed + text.slice(start + word.length);
        pos += fixed.length - word.length;
        fixes.push('accent');
        from = word; to = fixed;
      }
    }
  }

  // 2. punctuation
  if (lang === 'es' && (ch === '?' || ch === '!')) {
    const open = ch === '?' ? '¿' : '¡';
    const upto = text.slice(0, pos - 1);
    // the sentence starts after the last . ! ? (or the start of the text)
    let s = 0;
    for (let i = upto.length - 1; i >= 0; i--) { if ('.!?…'.includes(upto[i]!)) { s = i + 1; break; } }
    while (s < upto.length && /\s/.test(upto[s]!)) s++;
    const sentence = upto.slice(s);
    if (sentence.trim() && !sentence.includes(open)) {
      text = text.slice(0, s) + open + text.slice(s);
      pos += 1;
      fixes.push('open');
      if (!from) { from = ch; to = `${open}…${ch}`; }
    }
  }
  if (lang === 'fr') {
    if ('?!:;'.includes(ch) && pos >= 2) {
      const left = text[pos - 2]!;
      if (left === ' ') { text = text.slice(0, pos - 2) + NBSP + text.slice(pos - 1); fixes.push('space'); }
      else if (left !== NBSP && left !== '\u202f' && !'?!:;'.includes(left) && !(ch === ':' && /\d/.test(left))) {
        text = text.slice(0, pos - 1) + NBSP + text.slice(pos - 1);
        pos += 1;
        fixes.push('space');
      }
    } else if (ch === '"' || ch === '«' || ch === '»') {
      const left = text.slice(0, pos - 1);
      const opens = (left.match(/«/g) ?? []).length;
      const closes = (left.match(/»/g) ?? []).length;
      const opening = ch === '«' || (ch === '"' && opens <= closes);
      const q = opening ? `«${NBSP}` : `${NBSP}»`;
      const trimmed = opening ? left : left.replace(/ $/, '');
      text = trimmed + q + text.slice(pos);
      pos = trimmed.length + q.length;
      fixes.push('quote');
    }
  }
  if (lang === 'en' && WORD_END.test(ch)) {
    const before = text.slice(0, pos - 1);
    if (/(^|[\s"(])i$/.test(before)) {
      text = before.slice(0, -1) + 'I' + text.slice(pos - 1);
      fixes.push('i');
    }
  }

  if (!fixes.length) return null;
  return { text, caret: pos, fix: from ? { from, to, before: next, beforeCaret: caret } : { from: '', to: '', before: next, beforeCaret: caret } };
}
