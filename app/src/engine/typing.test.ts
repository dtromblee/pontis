import { describe, expect, it } from 'vitest';
import { buildAccentIndex, smartType, type AccentIndex } from './typing';
import type { GradeLang } from './grader/normalize';

const es = buildAccentIndex(['mañana', 'teléfono', 'esta', 'está', 'qué', 'que', 'sí', 'si', 'café', 'cafe', 'año', 'canción']);
const fr = buildAccentIndex(['école', 'très', 'où', 'ou', 'à', 'a', 'été', 'déjà', 'élève']);

/** Type `s` one character at a time, applying smart fixes like the text box does. */
function typeAll(s: string, lang: GradeLang, idx?: AccentIndex): string {
  let text = '';
  for (const ch of s) {
    const next = text + ch;
    const r = smartType(text, next, next.length, lang, idx);
    text = r ? r.text : next;
  }
  return text;
}

describe('accent index', () => {
  it('maps unambiguous words and drops ambiguous ones', () => {
    expect(es.get('manana')).toBe('mañana');
    expect(es.get('telefono')).toBe('teléfono');
    expect(es.has('esta')).toBe(false); // esta is itself a word
    expect(es.has('que')).toBe(false);
    expect(es.has('cafe')).toBe(false); // listed unaccented too
    expect(fr.get('ecole')).toBe('école');
    expect(fr.has('ou')).toBe(false);
  });
});

describe('smart typing', () => {
  it('restores accents on finished words, keeping case', () => {
    expect(typeAll('Manana llamo por telefono.', 'es', es)).toBe('Mañana llamo por teléfono.');
    expect(typeAll("Je vais a l'ecole, tres tot", 'fr', fr)).toBe("Je vais a l'école, très tot");
  });
  it('leaves ambiguous words and the word being typed alone', () => {
    expect(typeAll('esta si', 'es', es)).toBe('esta si');
    expect(typeAll('manana', 'es', es)).toBe('manana');
  });
  it('adds Spanish opening marks per sentence', () => {
    expect(typeAll('Hola. Que tal?', 'es', es)).toBe('Hola. ¿Que tal?');
    expect(typeAll('Que bien!', 'es', es)).toBe('¡Que bien!');
    expect(typeAll('¿Que tal?', 'es', es)).toBe('¿Que tal?');
  });
  it('spaces French high punctuation and makes guillemets', () => {
    expect(typeAll('Tu viens?', 'fr', fr)).toBe('Tu viens\u00a0?');
    expect(typeAll('Tu viens ?', 'fr', fr)).toBe('Tu viens\u00a0?');
    expect(typeAll('Il dit "oui".', 'fr', fr)).toBe('Il dit «\u00a0oui\u00a0».');
    expect(typeAll('À 9:30', 'fr', fr)).toBe('À 9:30');
  });
  it('capitalizes a lone English i', () => {
    expect(typeAll('i think i am', 'en')).toBe('I think I am');
    expect(typeAll('it is mine', 'en')).toBe('it is mine');
  });
  it('ignores pastes and deletions', () => {
    expect(smartType('', 'manana ', 7, 'es', es)).toBeNull();
    expect(smartType('manana ', 'manana', 6, 'es', es)).toBeNull();
  });
});
