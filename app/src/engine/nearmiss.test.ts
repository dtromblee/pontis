import { describe, expect, it } from 'vitest';
import { checkAnswer, nearMiss, type Exercise } from './exercises';

const typeEx = (accept: string[]): Exercise => ({
  kind: 'type', id: 't1', source: 'x', skill: 's', kcs: [], prompt: 'p', accept, dir: 'to-target', hints: 'full'
} as unknown as Exercise);
const ctx = { lang: 'es' as const, realWords: new Set(['como', 'comí', 'come', 'la', 'sopa', 'pruebo', 'pruebe', 'mañana', 'el', 'a', 'mercado', 'voy']) };
const miss = (accept: string[], text: string) => {
  const ex = typeEx(accept);
  return nearMiss(ex, checkAnswer(ex, { kind: 'text', text }, ctx));
};

describe('almost there', () => {
  it('spots the right words in the wrong order', () => {
    expect(miss(['Voy al mercado mañana.'], 'Mañana voy mercado al')?.kind).toBe('order');
  });
  it('spots a wrong ending and flags only that word', () => {
    const m = miss(['Pruebo la sopa.'], 'Pruebe la sopa');
    expect(m?.kind).toBe('ending');
    expect(m?.pieces.filter((p) => p.flag).map((p) => p.text)).toEqual(['pruebe']);
  });
  it('spots a missing word in a longer sentence', () => {
    expect(miss(['Voy al mercado mañana.'], 'Voy mercado mañana')?.kind).toBe('missing');
  });
  it('gives no second try for answers that are far off, or already right', () => {
    expect(miss(['Pruebo la sopa.'], 'Hola')).toBeNull();
    expect(miss(['Pruebo la sopa.'], 'Pruebo la sopa')).toBeNull();
  });
});

describe('almost there in French', () => {
  it('treats an elided word as one word', () => {
    const ex = typeEx(["Je ne m'endors pas, j'ai peur du noir."]);
    const r = checkAnswer(ex, { kind: 'text', text: "Je ne pas, j'ai peur du noir." }, { lang: 'fr' });
    expect(nearMiss(ex, r)?.kind).toBe('missing');
  });
});
