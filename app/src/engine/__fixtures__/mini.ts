/** A tiny hand-made compiled course used by the engine tests. */
import type { CompiledCourse, CompiledItem, CompiledLexicon, CompiledSkill, CompiledWord, CourseSkillRef } from '../../content/schema';

const known = ['yo', 'tú', 'él', 'ella', 'el', 'la', 'un', 'una', 'de', 'en', 'y', 'no', 'es', 'ser', 'estar', 'tener', 'casa', 'a', 'mi', 'por', 'la mañana'];

export const lexicon: CompiledLexicon = { forms: {}, lemmas: {} };
function addLemma(id: string, intro: string, forms: string[], en: string[] = [id]) {
  const kc = `es:w:${id}`;
  lexicon.lemmas[kc] = { id, pos: 'verb', en, cefr: 'A1', intro, forms };
  for (const f of [id, ...forms]) (lexicon.forms[f.toLowerCase()] ??= []).push(kc);
  return kc;
}
for (const k of known) addLemma(k, 'known', []);
const kc = (w: string) => `es:w:${w}`;

function word(lemma: string, en: string, batch: number, forms: string[] = []): CompiledWord {
  addLemma(lemma, 'es-s1u01', forms, [en]);
  return { lemma, en: [en], batch, pairable: true, forms, focus: false, kc: kc(lemma) };
}

function item(id: string, t: string, en: string, batch: number, lemmas: string[], extra: Partial<CompiledItem> = {}): CompiledItem {
  return {
    id, t, en, acceptT: [], acceptEn: [], speaker: 'chela', batch, grammar: ['es:g:present-stem-e-ie'], lemmas: [],
    clozeWrong: [], wrongT: [], wrongEn: [], altT: [], hints: undefined as never, not: [], minLevel: 0,
    kcs: [...lemmas.map(kc), 'es:g:present-stem-e-ie'], newKcs: [], tokens: t.split(' ').map((s) => ({ s })),
    ...extra
  } as CompiledItem;
}

const words1 = [
  word('querer', 'to want', 1, ['quiero', 'quieres', 'quiere', 'queremos']),
  word('pensar', 'to think', 1, ['pienso', 'piensas', 'piensa']),
  word('empezar', 'to start', 1, ['empiezo', 'empieza']),
  word('cerrar', 'to close', 1, ['cierro', 'cierra']),
  word('puerta', 'door', 1),
  word('clase', 'class', 1)
];
const words2 = [
  word('poder', 'to be able to', 2, ['puedo', 'puedes', 'puede']),
  word('dormir', 'to sleep', 2, ['duermo', 'duermes', 'duerme']),
  word('volver', 'to return', 2, ['vuelvo', 'vuelve']),
  word('temprano', 'early', 2),
  word('tarde', 'late', 2),
  word('noche', 'night', 2)
];

const items: CompiledItem[] = [
  item('i01', 'Quiero una casa.', 'I want a house.', 1, ['querer', 'una', 'casa'], { acceptEn: ['I {want|would like} a house.'], wrongT: ['Quieres una casa.', 'Quiere una casa.'], wrongEn: ['You want a house.'], cloze: 'Quiero', clozeWrong: ['Quero', 'Quiere'] }),
  item('i02', 'Ella piensa en la clase.', 'She is thinking about the class.', 1, ['ella', 'pensar', 'en', 'la', 'clase'], { acceptEn: ['She {thinks|is thinking} about the class.'], wrongT: ['Ella pensa en la clase.', 'Ella piensas en la clase.'] }),
  item('i03', 'La clase empieza.', 'The class starts.', 1, ['la', 'clase', 'empezar'], { acceptEn: ['The class {starts|begins|is starting|is beginning}.'], cloze: 'empieza', clozeWrong: ['empeza', 'empiezo'] }),
  item('i04', 'Yo cierro la puerta.', 'I close the door.', 1, ['yo', 'cerrar', 'la', 'puerta'], { acceptT: ['(Yo) cierro la puerta.'], acceptEn: ['I {close|shut|am closing|am shutting} the door.'], wrongT: ['Yo cerro la puerta.', 'Yo cierra la puerta.'] }),
  item('i05', '¿Tú quieres la puerta?', 'Do you want the door?', 1, ['tú', 'querer', 'la', 'puerta']),
  item('i06', 'Él cierra la clase.', 'He closes the class.', 1, ['él', 'cerrar', 'la', 'clase']),
  item('i07', 'No pienso en la casa.', "I'm not thinking about the house.", 1, ['no', 'pensar', 'en', 'la', 'casa']),
  item('i08', 'Empiezo la clase.', 'I start the class.', 1, ['empezar', 'la', 'clase']),
  item('i09', 'Puedo dormir en la casa.', 'I can sleep in the house.', 2, ['poder', 'dormir', 'en', 'la', 'casa'], { acceptT: ['(Yo) puedo dormir en {la|mi} casa.'], cloze: 'Puedo', clozeWrong: ['Podo', 'Puede'] }),
  item('i10', 'Duermo temprano.', 'I sleep early.', 2, ['dormir', 'temprano'], { acceptEn: ['I {sleep|go to sleep|go to bed} early.'] }),
  item('i11', 'Ella vuelve tarde.', 'She comes back late.', 2, ['ella', 'volver', 'tarde'], { acceptEn: ['She {comes back|returns|gets back|is coming back} late.'], wrongT: ['Ella volve tarde.', 'Ella vuelvo tarde.'] }),
  item('i12', 'No puedo dormir de noche.', "I can't sleep at night.", 2, ['no', 'poder', 'dormir', 'de', 'noche']),
  item('i13', 'Vuelvo a la casa.', 'I return to the house.', 2, ['volver', 'a', 'la', 'casa']),
  item('i14', 'Él duerme tarde.', 'He sleeps late.', 2, ['él', 'dormir', 'tarde']),
  item('i15', 'Quiero volver temprano.', 'I want to come back early.', 2, ['querer', 'volver', 'temprano']),
  item('i16', 'Pienso que la clase empieza tarde.', 'I think the class starts late.', 2, ['pensar', 'la', 'clase', 'empezar', 'tarde'], { minLevel: 2 })
];

export const skill1: CompiledSkill = {
  id: 'es-s1u01', lang: 'es', title: 'Presente irregular', titleEn: 'Irregular present', icon: 'bolt', tips: '# Tips',
  words: [...words1, ...words2], items,
  drills: [
    { id: 'd01', type: 'chat', batch: 1, grammar: [], lemmas: [], minLevel: 0, prompt: '¿Quieres café?', promptEn: 'Do you want coffee?', options: ['Sí, quiero.', 'Sí, quieres.', 'Sí, quiere.'], answer: 0, explain: 'yo form', kcs: [kc('querer')] },
    { id: 'd02', type: 'transform', batch: 2, grammar: [], lemmas: [], minLevel: 1, instruction: 'Change to yo', from: 'Ella duerme.', to: ['(Yo) duermo.'], kcs: [kc('dormir')] },
    { id: 'd03', type: 'form', batch: 1, grammar: [], lemmas: [], minLevel: 0, sentence: 'Yo ___ la puerta.', en: 'I close the door.', answer: 'cierro', wrong: ['cerro', 'cierra'], accept: [], kcs: [kc('cerrar')] },
    { id: 'd04', type: 'spot-error', batch: 2, grammar: [], lemmas: [], minLevel: 1, sentence: 'Yo *podo* dormir.', fix: 'Yo puedo dormir.', explain: 'o→ue', kcs: [kc('poder'), kc('dormir')] }
  ],
  scene: [], batches: 2,
  kcs: [...words1, ...words2].map((w) => w.kc).concat('es:g:present-stem-e-ie')
};

// a second, earlier-studied skill used as the review pool
const wordsR = [word('comer', 'to eat', 1, ['como', 'come']), word('beber', 'to drink', 1, ['bebo', 'bebe']), word('agua', 'water', 1), word('pan', 'bread', 1)];
for (const w of wordsR) lexicon.lemmas[w.kc]!.intro = 'es-a1u01';
export const skill0: CompiledSkill = {
  id: 'es-a1u01', lang: 'es', title: 'Repaso', titleEn: 'Refresher', icon: 'leaf', tips: '', words: wordsR,
  items: [
    item('r01', 'Como pan.', 'I eat bread.', 1, ['comer', 'pan'], { grammar: [], kcs: [kc('comer'), kc('pan')] }),
    item('r02', 'Ella bebe agua.', 'She drinks water.', 1, ['ella', 'beber', 'agua'], { grammar: [], kcs: [kc('ella'), kc('beber'), kc('agua')] }),
    item('r03', 'Bebo agua en la casa.', 'I drink water in the house.', 1, ['beber', 'agua', 'en', 'la', 'casa'], { grammar: [], kcs: [kc('beber'), kc('agua'), kc('en'), kc('la'), kc('casa')] }),
    item('r04', 'Él come pan.', 'He eats bread.', 1, ['él', 'comer', 'pan'], { grammar: [], kcs: [kc('él'), kc('comer'), kc('pan')] }),
    item('r05', 'No como en la casa.', "I don't eat in the house.", 1, ['no', 'comer'], { grammar: [], kcs: [kc('no'), kc('comer'), kc('en'), kc('la'), kc('casa')] })
  ],
  drills: [], scene: [], batches: 1, kcs: wordsR.map((w) => w.kc)
};

function ref(s: CompiledSkill, row: number, section: string, available = true): CourseSkillRef {
  return { id: s.id, title: s.title, titleEn: s.titleEn, icon: s.icon, row, section, grammar: [], characters: [], bonus: false, available, batches: s.batches, wordCount: s.words.length, kcs: s.kcs };
}

const stub = (id: string, row: number, section: string, available = true): CourseSkillRef =>
  ({ id, title: id, titleEn: id, icon: 'x', row, section, grammar: [], characters: [], bonus: false, available, batches: 1, wordCount: 0, kcs: [] });

export const course: CompiledCourse = {
  lang: 'es', version: 'test',
  sections: [
    { id: 's0', title: 'Repaso', titleEn: 'Refresher', cefr: 'A1', canDo: [], skills: [ref(skill0, 1, 's0')] },
    { id: 's1', title: 'Vida diaria', titleEn: 'Daily life', cefr: 'A2', canDo: [], skills: [ref(skill1, 1, 's1'), stub('es-s1u02', 1, 's1'), stub('es-s1u03', 2, 's1'), stub('es-s1u04', 3, 's1', false)] },
    { id: 's2', title: 'Historias', titleEn: 'Stories', cefr: 'B1', canDo: [], skills: [stub('es-s2u01', 1, 's2')] },
    { id: 'bonus', title: 'Bonus', titleEn: 'Bonus', cefr: 'A2', canDo: [], skills: [{ ...stub('es-b01', 1, 'bonus'), bonus: true, price: 30 }] }
  ],
  grammar: [], cast: { lang: 'es', setting: '', arc: {}, characters: [] } as never, stories: []
};
