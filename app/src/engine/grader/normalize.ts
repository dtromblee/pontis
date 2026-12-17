/**
 * Answer normalization. Both the learner's input and every accepted answer go
 * through the same pipeline, so comparisons are like-for-like.
 */
export type GradeLang = 'es' | 'fr' | 'en';

const APOSTROPHES = /[\u2019\u2018\u02BC\u00B4`]/g;
// punctuation we ignore entirely (hyphens become spaces separately)
const PUNCT = /[¿¡«»“”"„…\.,;:!\?\(\)\[\]\u2013\u2014\/]/g;

const EN_CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am', "you're": 'you are', "he's": 'he is', "she's": 'she is', "it's": 'it is',
  "that's": 'that is', "what's": 'what is', "where's": 'where is', "who's": 'who is', "there's": 'there is',
  "here's": 'here is', "how's": 'how is', "let's": 'let us', "we're": 'we are', "they're": 'they are',
  "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have',
  "i'd": 'i would', "you'd": 'you would', "he'd": 'he would', "she'd": 'she would', "we'd": 'we would',
  "they'd": 'they would', "it'd": 'it would', "i'll": 'i will', "you'll": 'you will', "he'll": 'he will',
  "she'll": 'she will', "it'll": 'it will', "we'll": 'we will', "they'll": 'they will', "that'll": 'that will',
  "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not', "don't": 'do not',
  "doesn't": 'does not', "didn't": 'did not', "can't": 'cannot', "couldn't": 'could not', "won't": 'will not',
  "wouldn't": 'would not', "shouldn't": 'should not', "haven't": 'have not', "hasn't": 'has not',
  "hadn't": 'had not', "mustn't": 'must not', "needn't": 'need not', "ain't": 'is not',
  "y'all": 'you all', "gonna": 'going to', "wanna": 'want to', 'ok': 'okay'
};

const EN_SPELLING: Record<string, string> = {
  colour: 'color', colours: 'colors', favourite: 'favorite', favourites: 'favorites', centre: 'center',
  theatre: 'theater', neighbour: 'neighbor', neighbours: 'neighbors', neighbourhood: 'neighborhood',
  flavour: 'flavor', flavours: 'flavors', organise: 'organize', organised: 'organized', realise: 'realize',
  realised: 'realized', apologise: 'apologize', travelling: 'traveling', travelled: 'traveled',
  traveller: 'traveler', cancelled: 'canceled', grey: 'gray', mum: 'mom', mummy: 'mommy', programme: 'program',
  metre: 'meter', metres: 'meters', kilometre: 'kilometer', litre: 'liter', cheque: 'check', jewellery: 'jewelry',
  practise: 'practice', licence: 'license', defence: 'defense', humour: 'humor', behaviour: 'behavior',
  labour: 'labor', honour: 'honor', rumour: 'rumor', harbour: 'harbor', analyse: 'analyze', recognise: 'recognize',
  pyjamas: 'pajamas', aeroplane: 'airplane', storey: 'story', tyre: 'tire', mould: 'mold', plough: 'plow'
};

const EN_NUMBERS: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16',
  seventeen: '17', eighteen: '18', nineteen: '19', twenty: '20', thirty: '30', forty: '40', fifty: '50',
  sixty: '60', seventy: '70', eighty: '80', ninety: '90', hundred: '100'
};

export function stripAccents(s: string): string {
  // keep ñ distinct from n: decompose, drop combining marks except the tilde on n
  return s
    .normalize('NFD')
    .replace(/n\u0303/g, '\u0000')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0000/g, 'ñ')
    .normalize('NFC');
}

/** Lowercase, unify apostrophes, drop punctuation, split French elisions, collapse spaces. */
export function normalizeText(text: string, lang: GradeLang): string {
  let s = text.normalize('NFC').replace(APOSTROPHES, "'");
  s = s.toLocaleLowerCase(lang === 'en' ? 'en' : lang);
  s = s.replace(PUNCT, ' ');
  // hyphens: treat as spaces (peut-être ~ peut être, est-ce ~ est ce)
  s = s.replace(/(\p{L})-(?=\p{L})/gu, '$1 ').replace(/-/g, ' ');
  if (lang === 'fr') {
    // split elisions: j'ai -> j' ai ; aujourd'hui -> aujourd' hui (consistent on both sides)
    s = s.replace(/(\p{L})'(?=\p{L})/gu, "$1' ");
  }
  s = s.replace(/'(?=\s|$)/g, lang === 'fr' ? "'" : '');
  return s.replace(/\s+/g, ' ').trim();
}

export function tokenize(text: string, lang: GradeLang): string[] {
  const norm = normalizeText(text, lang);
  if (!norm) return [];
  let toks = norm.split(' ');
  if (lang === 'en') {
    const out: string[] = [];
    for (const t of toks) {
      const exp = EN_CONTRACTIONS[t];
      if (exp) out.push(...exp.split(' '));
      else out.push(t.endsWith("'s") ? t : t);
    }
    toks = [];
    for (let i = 0; i < out.length; i++) {
      const t = out[i]!;
      if (t === 'can' && out[i + 1] === 'not') { toks.push('cannot'); i++; continue; }
      toks.push(EN_NUMBERS[t] ?? EN_SPELLING[t] ?? t);
    }
  }
  return toks;
}

export function normalizeForCompare(text: string, lang: GradeLang): string {
  return tokenize(text, lang).join(' ');
}
