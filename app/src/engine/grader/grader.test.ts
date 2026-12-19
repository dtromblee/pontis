import { describe, expect, it } from 'vitest';
import { compileAnswers, expandPattern, grade, normalizeForCompare, osaDistance, countExpansions, type GraderContext } from './index';

const es: GraderContext = { lang: 'es', realWords: new Set(['esta', 'está', 'hablo', 'habló', 'comí', 'comió', 'como', 'cómo', 'si', 'sí', 'el', 'él', 'tu', 'tú', 'quiero', 'quiere', 'mi', 'mí']) };
const fr: GraderContext = { lang: 'fr', realWords: new Set(['a', 'à', 'ou', 'où', 'du', 'dû', 'la', 'là', 'parle', 'parlé', 'sur', 'sûr']) };
const en: GraderContext = { lang: 'en' };

describe('expandPattern', () => {
  it('expands alternatives and optionals', () => {
    const out = expandPattern('(Yo) {he comido|comí} [una|la] manzana');
    expect(out[0]).toBe('Yo he comido una manzana');
    expect([...out].sort()).toEqual([
      'Yo he comido una manzana', 'Yo he comido la manzana', 'Yo he comido manzana',
      'Yo comí una manzana', 'Yo comí la manzana', 'Yo comí manzana',
      'he comido una manzana', 'he comido la manzana', 'he comido manzana',
      'comí una manzana', 'comí la manzana', 'comí manzana'
    ].sort());
  });
  it('handles nesting and empty alternatives', () => {
    expect(expandPattern('{¿{Quieres|Quiere usted} café?|¿Un café?}')).toEqual(['¿Quieres café?', '¿Quiere usted café?', '¿Un café?']);
    expect(expandPattern('Sí{, claro|}.')).toEqual(['Sí, claro.', 'Sí.']);
  });
  it('counts without expanding', () => {
    expect(countExpansions('{a|b|c} [d] {e|f}')).toBe(12);
  });
  it('throws on bad syntax', () => {
    expect(() => expandPattern('{a|b')).toThrow();
    expect(() => expandPattern('a]')).toThrow();
  });
});

describe('normalize', () => {
  it('ignores case, punctuation and inverted marks', () => {
    expect(normalizeForCompare('¿Quieres un café?', 'es')).toBe('quieres un café');
  });
  it('unifies apostrophes and splits French elisions', () => {
    expect(normalizeForCompare('J’ai faim !', 'fr')).toBe("j' ai faim");
    expect(normalizeForCompare("Aujourd'hui", 'fr')).toBe("aujourd' hui");
  });
  it('treats hyphens as spaces', () => {
    expect(normalizeForCompare('Est-ce que tu viens ?', 'fr')).toBe('est ce que tu viens');
  });
  it('expands English contractions and unifies spellings and numbers', () => {
    expect(normalizeForCompare("I don't want it, it's my favourite colour", 'en')).toBe('i do not want it it is my favorite color');
    expect(normalizeForCompare('I have two cats', 'en')).toBe(normalizeForCompare('I have 2 cats', 'en'));
    expect(normalizeForCompare("I can't", 'en')).toBe(normalizeForCompare('I can not', 'en'));
    expect(normalizeForCompare('at seven forty-five', 'en')).toBe(normalizeForCompare('at 7:45', 'en'));
  });
  it('folds Spanish number words to digits but keeps articles', () => {
    expect(normalizeForCompare('Me levanto a las seis', 'es')).toBe('me levanto a las 6');
    expect(normalizeForCompare('Tengo treinta y cinco años', 'es')).toBe('tengo 35 años');
    expect(normalizeForCompare('veintidós', 'es')).toBe('22');
    expect(normalizeForCompare('cuarenta y una mesas', 'es')).toBe('41 mesas');
    expect(normalizeForCompare('dos y tres', 'es')).toBe('2 y 3');
    expect(normalizeForCompare('una toalla', 'es')).not.toBe(normalizeForCompare('un toalla', 'es'));
  });
  it('folds French number words, including 70–99 and Belgian forms', () => {
    const n = (s: string) => normalizeForCompare(s, 'fr');
    expect(n('dix-sept')).toBe('17');
    expect(n('vingt et un')).toBe('21');
    expect(n('soixante-dix')).toBe('70');
    expect(n('soixante et onze')).toBe('71');
    expect(n('soixante-douze')).toBe('72');
    expect(n('soixante-dix-neuf')).toBe('79');
    expect(n('quatre-vingts')).toBe('80');
    expect(n('quatre-vingt-un')).toBe('81');
    expect(n('quatre-vingt-dix')).toBe('90');
    expect(n('quatre-vingt-onze')).toBe('91');
    expect(n('quatre-vingt-dix-sept')).toBe('97');
    expect(n('septante-deux')).toBe('72');
    expect(n('nonante et un')).toBe('91');
    expect(n('quatre chats')).toBe('4 chats');
    expect(n('un chat')).not.toBe(n('une chat'));
  });
});

describe('osaDistance', () => {
  it('counts transpositions as one edit', () => {
    expect(osaDistance('quiero', 'qiuero')).toBe(1);
    expect(osaDistance('casa', 'cosa')).toBe(1);
    expect(osaDistance('abc', 'abc')).toBe(0);
  });
});

describe('grade (Spanish)', () => {
  const ans = compileAnswers(['¿{Quieres|Quiere usted|Quiere} [un] café?'], 'es');
  it('accepts exact and alternative answers', () => {
    expect(grade('quieres un café', ans, es).verdict).toBe('correct');
    expect(grade('¿Quiere usted un café?', ans, es).verdict).toBe('correct');
    expect(grade('Quieres café', ans, es).verdict).toBe('correct');
  });
  it('accepts a missing accent with a nudge when no real word is created', () => {
    const r = grade('quieres un cafe', ans, es);
    expect(r.verdict).toBe('accent');
    expect(r.marks.find((m) => m.mark === 'accent')?.t).toBe('café');
  });
  it('rejects accent errors that make a different real word', () => {
    const a = compileAnswers(['Ella está en casa.'], 'es');
    expect(grade('ella esta en casa', a, es).verdict).toBe('wrong');
    const b = compileAnswers(['Ayer habló con Chela.'], 'es');
    expect(grade('ayer hablo con chela', b, es).verdict).toBe('wrong');
  });
  it('strict accents turns nudges into errors', () => {
    expect(grade('quieres un cafe', ans, { ...es, strictAccents: true }).verdict).toBe('wrong');
  });
  it('forgives one-letter typos on longer words but not real-word swaps', () => {
    const a = compileAnswers(['Prefiero el pescado.'], 'es');
    expect(grade('prefeiro el pescado', a, es).verdict).toBe('typo');
    const b = compileAnswers(['Ayer comí tacos.'], 'es');
    expect(grade('ayer comió tacos', b, es).verdict).toBe('wrong');
  });
  it('does not forgive typos on short words', () => {
    const a = compileAnswers(['Quiero un té.'], 'es');
    expect(grade('quiero un te', a, es).verdict).toBe('accent');
    expect(grade('quiero una té', a, es).verdict).toBe('wrong');
  });
  it('reports missing and extra words', () => {
    const a = compileAnswers(['Chela quiere un café.'], 'es');
    const r = grade('Chela quiere café negro', a, es);
    expect(r.verdict).toBe('wrong');
    expect(r.marks.map((m) => m.mark)).toContain('extra');
  });
  it('returns the closest accepted answer for display', () => {
    const a = compileAnswers(['{Ellos|Ellas} [ya] {comieron|han comido}.'], 'es');
    expect(grade('ellos ya han comida', a, es).best).toBe('Ellos ya han comido.');
  });
});

describe('grade (digits)', () => {
  it('accepts digits for number words in Spanish answers', () => {
    const a = compileAnswers(['Me despierto a las seis.'], 'es');
    expect(grade('me despierto a las 6', a, { lang: 'es' }).verdict).toBe('correct');
  });
});

describe('grade (Spanish diacritic tildes)', () => {
  const ctx: GraderContext = { lang: 'es', realWords: new Set(['que', 'qué', 'esta', 'está', 'el', 'él', 'hablo', 'habló', 'levantes', 'levantas']) };
  it('nudges a missing diacritic tilde instead of failing it', () => {
    expect(grade('a que hora te levantas', compileAnswers(['¿A qué hora te levantas?'], 'es'), ctx).verdict).toBe('accent');
    expect(grade('el es mi hermano', compileAnswers(['Él es mi hermano.'], 'es'), ctx).verdict).toBe('accent');
  });
  it('still fails accents that change the word', () => {
    expect(grade('la casa esta aqui', compileAnswers(['La casa está aquí.'], 'es'), ctx).verdict).toBe('wrong');
    expect(grade('ayer hablo con ella', compileAnswers(['Ayer habló con ella.'], 'es'), ctx).verdict).toBe('wrong');
  });
  it('does not call a real word a typo', () => {
    expect(grade('a qué hora te levantes', compileAnswers(['¿A qué hora te levantas?'], 'es'), ctx).verdict).toBe('wrong');
  });
  it('fails diacritic slips too when strict accents is on', () => {
    expect(grade('a que hora te levantas', compileAnswers(['¿A qué hora te levantas?'], 'es'), { ...ctx, strictAccents: true }).verdict).toBe('wrong');
  });
});

describe('grade (French slips)', () => {
  const ctx: GraderContext = { lang: 'fr', realWords: new Set(['a', 'à', 'ou', 'où', 'parle', 'parlé', 'la', 'là']) };
  it('reads a dropped apostrophe as an elision', () => {
    expect(normalizeForCompare("qu est ce que tu fais", 'fr')).toBe(normalizeForCompare("Qu'est-ce que tu fais ?", 'fr'));
    expect(normalizeForCompare('tu peux m aider', 'fr')).toBe(normalizeForCompare("Tu peux m'aider ?", 'fr'));
  });
  it('nudges a/à and ou/où instead of failing them', () => {
    expect(grade('il vient a midi', compileAnswers(['Il vient à midi.'], 'fr'), ctx).verdict).toBe('accent');
    expect(grade('tu sais ou est la gare', compileAnswers(['Tu sais où est la gare ?'], 'fr'), ctx).verdict).toBe('accent');
  });
  it('still fails accents that change the sound and the tense', () => {
    expect(grade("j'ai parle", compileAnswers(["J'ai parlé."], 'fr'), ctx).verdict).toBe('wrong');
  });
});

describe('grade (French)', () => {
  it('rejects a/à and ou/où confusions in strict-accents mode', () => {
    const strict = { ...fr, strictAccents: true };
    const a = compileAnswers(['Il va à Lyon.'], 'fr');
    expect(grade('il va a lyon', a, strict).verdict).toBe('wrong');
    const b = compileAnswers(['Où est la gare ?'], 'fr');
    expect(grade('ou est la gare', b, strict).verdict).toBe('wrong');
  });
  it('accepts all three question styles when listed, regardless of spacing before ?', () => {
    const a = compileAnswers(['{Tu viens ?|Est-ce que tu viens ?|Viens-tu ?}'], 'fr');
    expect(grade('Viens-tu?', a, fr).verdict).toBe('correct');
    expect(grade('est ce que tu viens', a, fr).verdict).toBe('correct');
  });
  it('accepts elision with any apostrophe', () => {
    const a = compileAnswers(["J'ai faim."], 'fr');
    expect(grade('J’ai faim', a, fr).verdict).toBe('correct');
  });
  it('nudges a missing accent that is not a real word', () => {
    const a = compileAnswers(['Le café est très bon.'], 'fr');
    expect(grade('le cafe est tres bon', a, fr).verdict).toBe('accent');
  });
});

describe('grade (English)', () => {
  it('accepts contractions and number forms', () => {
    const a = compileAnswers(["I don't have two dogs."], 'en');
    expect(grade('I do not have 2 dogs', a, en).verdict).toBe('correct');
  });
  it('forgives English typos on long words', () => {
    const a = compileAnswers(['The restaurant is closed.'], 'en');
    expect(grade('the restuarant is closed', a, en).verdict).toBe('typo');
  });
  it('ignores accents and tildes on names in English answers', () => {
    const a = compileAnswers(['Doña Chela makes café.'], 'en');
    expect(grade('Dona Chela makes cafe', a, en).verdict).toBe('correct');
  });
});

describe('spoken French negation', () => {
  const set = compileAnswers(["Je ne sais pas.", "Il n'aime jamais ça."], 'fr');
  it('accepts a dropped ne and shows the written form', () => {
    const r = grade('Je sais pas', set, fr);
    expect(r.verdict).toBe('correct');
    expect(r.best).toBe('Je ne sais pas.');
    expect(grade("Il aime jamais ça", set, fr).verdict).toBe('correct');
  });
  it('still needs the negation word itself', () => {
    expect(grade('Je ne sais', set, fr).verdict).toBe('wrong');
    expect(grade('Je sais', set, fr).verdict).toBe('wrong');
  });
});
