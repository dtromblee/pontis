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

describe('grade (French)', () => {
  it('rejects a/à and ou/où confusions', () => {
    const a = compileAnswers(['Il va à Lyon.'], 'fr');
    expect(grade('il va a lyon', a, fr).verdict).toBe('wrong');
    const b = compileAnswers(['Où est la gare ?'], 'fr');
    expect(grade('ou est la gare', b, fr).verdict).toBe('wrong');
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
});
