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

// Spanish and French number words fold to digits, so "a las 6" matches "a las seis".
// un/una/uno/une are left alone on purpose: as articles they carry gender, and folding them
// would let "un toalla" pass as "una toalla".
const ES_UNITS: Record<string, number> = {
  cero: 0, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciséis: 16, diecisiete: 17, dieciocho: 18,
  diecinueve: 19, veinte: 20, veintiuno: 21, veintiún: 21, veintiuna: 21, veintidós: 22, veintitrés: 23,
  veinticuatro: 24, veinticinco: 25, veintiséis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, cien: 100
};
const ES_TENS: Record<string, number> = {
  treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90
};
const FR_WORDS: Record<string, number> = {
  zéro: 0, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11,
  douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40,
  cinquante: 50, soixante: 60, septante: 70, huitante: 80, octante: 80, nonante: 90, cent: 100
};

function foldEs(toks: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i]!;
    const tens = ES_TENS[t];
    if (tens !== undefined) {
      // treinta y cinco -> 35 ; "y" only joins a tens word to a unit 1–9 (uno/una count here)
      const u = toks[i + 2];
      const unit = u === 'uno' || u === 'una' || u === 'un' ? 1 : u !== undefined ? ES_UNITS[u] : undefined;
      if (toks[i + 1] === 'y' && unit !== undefined && unit >= 1 && unit <= 9) {
        out.push(String(tens + unit));
        i += 2;
        continue;
      }
      out.push(String(tens));
      continue;
    }
    const v = ES_UNITS[t];
    out.push(v !== undefined ? String(v) : t);
  }
  return out;
}

function foldFr(toks: string[]): string[] {
  const val = (t: string | undefined) => (t === undefined ? undefined : FR_WORDS[t]);
  const out: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    let v = val(toks[i]);
    if (v === undefined) { out.push(toks[i]!); continue; }
    let j = i + 1;
    // quatre vingt(s) = 80
    if (v === 4 && (toks[j] === 'vingt' || toks[j] === 'vingts')) { v = 80; j++; }
    if (v >= 20 && v <= 90 && v % 10 === 0) {
      const a = toks[j], b = toks[j + 1];
      if (a === 'et' && (b === 'un' || b === 'une') && v !== 80) { v += 1; j += 2; }
      else if (a === 'et' && b === 'onze' && v === 60) { v += 11; j += 2; }
      else if (a === 'un' && v === 80) { v += 1; j++; }
      else {
        // soixante and quatre-vingt take 2–16 (soixante-douze, quatre-vingt-dix); the rest take 2–9
        const n = val(a);
        const max = v === 60 || v === 80 ? 16 : 9;
        if (n !== undefined && n >= 2 && n <= max) {
          v += n; j++;
          const c = val(toks[j]);
          if (n === 10 && c !== undefined && c >= 7 && c <= 9) { v += c; j++; }
        }
      }
    } else if (v === 10) {
      const c = val(toks[j]);
      if (c !== undefined && c >= 7 && c <= 9) { v += c; j++; }
    }
    out.push(String(v));
    i = j - 1;
  }
  return out;
}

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
    // a dropped apostrophe ("qu est ce que", "m aider") is still an elision: no French word is a lone consonant
    s = s.replace(/(^|\s)(qu|jusqu|lorsqu|puisqu|[jldnsmtc])\s+(?=[aeiouyhàâäéèêëîïôöùûüœæ])/gu, "$1$2' ");
  }
  s = s.replace(/'(?=\s|$)/g, lang === 'fr' ? "'" : '');
  return s.replace(/\s+/g, ' ').trim();
}

export function tokenize(text: string, lang: GradeLang): string[] {
  const norm = normalizeText(text, lang);
  if (!norm) return [];
  let toks = norm.split(' ');
  if (lang === 'en') {
    // accents only show up on names and loanwords in English (Doña, café): never an error
    toks = toks.map((t) => stripAccents(t).replace(/ñ/g, 'n'));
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
    // forty five -> 45 (hyphens are already spaces)
    for (let i = 0; i + 1 < toks.length; i++) {
      const tens = Number(toks[i]), unit = Number(toks[i + 1]);
      if (/^[2-9]0$/.test(toks[i]!) && /^[1-9]$/.test(toks[i + 1]!)) toks.splice(i, 2, String(tens + unit));
    }
  } else {
    toks = lang === 'es' ? foldEs(toks) : foldFr(toks);
  }
  return toks;
}

export function normalizeForCompare(text: string, lang: GradeLang): string {
  return tokenize(text, lang).join(' ');
}
