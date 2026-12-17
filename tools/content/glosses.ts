/**
 * Hover glosses for function words, chosen from context. The lexicon's
 * dictionary senses are wrong in sentences ("la" glossed as "she", "me" as
 * "first-person singular pronoun…"), so these replace them unless an item
 * gives its own hint.
 */
import type { CompiledToken, Lang } from '../../app/src/content/schema';

export interface GlossLex {
  /** true when this surface form can be a verb */
  isVerb(surface: string): boolean;
}

type Rule = { g: string; l?: string; k?: string };
const art = (lang: Lang, l: string): Rule => ({ g: 'the', l, k: `${lang}:w:${l}` });

const ES: Record<string, Rule> = {
  me: { g: 'me, to me, myself' }, te: { g: 'you, to you, yourself' }, nos: { g: 'us, to us, ourselves' },
  os: { g: 'you all, yourselves (Spain)' }, se: { g: 'himself, herself, themselves, yourself (usted)' },
  le: { g: 'to him, to her, to you (usted)' }, les: { g: 'to them, to you all' },
  un: { g: 'a, an', l: 'uno' }, una: { g: 'a, an', l: 'uno' }, unos: { g: 'some', l: 'uno' }, unas: { g: 'some', l: 'uno' },
  yo: { g: 'I' }, tú: { g: 'you' }, él: { g: 'he, him' }, ella: { g: 'she, her' },
  del: { g: 'of the, from the' }, al: { g: 'to the' }, de: { g: 'of, from' }, a: { g: 'to, at' }
};
const ES_PRON: Record<string, string> = { la: 'her, it', las: 'them (f.)', lo: 'him, it', los: 'them' };

const FR: Record<string, Rule> = {
  me: { g: 'me, to me, myself' }, "m'": { g: 'me, to me, myself', l: 'me' },
  te: { g: 'you, to you, yourself' }, "t'": { g: 'you, to you, yourself', l: 'te' },
  se: { g: 'himself, herself, themselves' }, "s'": { g: 'himself, herself, themselves', l: 'se' },
  de: { g: 'of, from' }, "d'": { g: 'of, from', l: 'de' }, du: { g: 'of the; some' }, des: { g: 'some; of the' },
  au: { g: 'to the, at the' }, aux: { g: 'to the, at the' },
  un: { g: 'a, an' }, une: { g: 'a, an' }, on: { g: 'we, people, one' },
  il: { g: 'he, it' }, ils: { g: 'they' }, elle: { g: 'she, it' }, elles: { g: 'they (f.)' },
  je: { g: 'I' }, "j'": { g: 'I', l: 'je' }, ne: { g: '(not)' }, "n'": { g: '(not)', l: 'ne' },
  y: { g: 'there' }, café: { g: 'coffee, café' }
};
const FR_PRON: Record<string, string> = { le: 'him, it', la: 'her, it', les: 'them', "l'": 'him, her, it' };

export function contextGloss(lang: Lang, tokens: CompiledToken[], i: number, lex: GlossLex): Rule | null {
  const s = tokens[i]!.s.toLowerCase().replace('’', "'");
  const next = tokens.slice(i + 1).find((t) => !t.p);
  const nextIsVerb = !!next && !tokens[i + 1]?.p && lex.isVerb(next.s.toLowerCase());
  if (lang === 'es') {
    if (s === 'lo' && next?.s.toLowerCase() === 'que') return { g: 'what (lo que)' };
    if (s in ES_PRON) return nextIsVerb ? { g: ES_PRON[s]! } : art('es', 'el');
    if (s === 'el') return art('es', 'el');
    return ES[s] ?? null;
  }
  // French object pronouns sit after a subject pronoun or ne: "je le vois", "il ne la prend pas"
  const prev = tokens.slice(0, i).reverse().find((t) => !t.p)?.s.toLowerCase().replace('’', "'");
  const afterSubject = !!prev && /^(je|j'|tu|il|elle|on|nous|vous|ils|elles|ne|n'|me|m'|te|t'|se|s')$/.test(prev);
  if (s === 'en') return nextIsVerb && afterSubject ? { g: 'some, of it, of them' } : { g: 'in, to; by' };
  if (s in FR_PRON) return nextIsVerb && afterSubject ? { g: FR_PRON[s]! } : art('fr', 'le');
  return FR[s] ?? null;
}
