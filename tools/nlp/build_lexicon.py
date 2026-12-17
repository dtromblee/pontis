#!/usr/bin/env python3
"""Build content/lexicon/{es,fr}/lemmas.yaml from open frequency and dictionary data.

Sources (downloaded by tools/nlp/fetch_sources.sh into tools/nlp/.cache/):
  - hermitdave/FrequencyWords (OpenSubtitles 2018, CC-BY-SA 4.0): es_50k, fr_50k
  - doozan/spanish_data (Wiktionary CC-BY-SA; frequency.csv built on FrequencyWords):
      es-en.data (glosses, gender), frequency.csv (lemma, POS, forms)
  - Vuizur/Wiktionary-Dictionaries (Wiktionary CC-BY-SA): French-English TSV (forms, POS, glosses)
  - FreeDict fra-eng (GPL): French noun gender
  - spaCy lookups (MIT): French form -> lemma
  - wordfreq (multi-corpus, CC-BY-SA): second frequency opinion, to balance subtitle bias

Ranking: score = mean(log10 subtitle lemma freq, log10 wordfreq lemma freq).
CEFR prior by rank; skills override `intro` when they teach a lemma.

Usage: tools/nlp/.venv/bin/python -I tools/nlp/build_lexicon.py
"""
from __future__ import annotations

import gzip
import html
import json
import math
import os
import re
import sys
from collections import defaultdict

from wordfreq import word_frequency

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CACHE = os.path.join(ROOT, 'tools', 'nlp', '.cache')
OUT = os.path.join(ROOT, 'content', 'lexicon')
TOP_N = 6000
KNOWN_N = 700

POS_MAP_ES = {
    'n': 'noun', 'v': 'verb', 'adj': 'adj', 'adv': 'adv', 'pron': 'pron', 'determiner': 'det',
    'art': 'det', 'prep': 'prep', 'conj': 'conj', 'interj': 'interj', 'num': 'num',
    'contraction': 'prep', 'phrase': 'phrase',
}
POS_MAP_FR = {
    'noun': 'noun', 'verb': 'verb', 'adj': 'adj', 'adv': 'adv', 'pron': 'pron', 'det': 'det',
    'article': 'det', 'prep': 'prep', 'conj': 'conj', 'intj': 'interj', 'interj': 'interj',
    'num': 'num', 'phrase': 'phrase', 'contraction': 'prep', 'prep_phrase': 'phrase',
}

VULGAR = {
    'es': {'puta', 'puto', 'mierda', 'joder', 'coño', 'cabrón', 'pendejo', 'chingar', 'verga', 'culo',
           'maricón', 'gilipollas', 'carajo', 'chingada', 'hostia', 'polla', 'follar', 'cojones', 'pinche',
           'zorra', 'imbécil', 'marica', 'putear', 'cagar', 'mamón', 'joto', 'concha', 'boludo', 'pelotudo'},
    'fr': {'merde', 'putain', 'connard', 'salope', 'bordel', 'enculé', 'foutre', 'chier', 'bite', 'couille',
           'conne', 'salaud', 'pute', 'enfoiré', 'niquer', 'baiser', 'cul', 'pédé', 'connerie', 'emmerder',
           'branler', 'chiant', 'bouffon', 'enculer', 'nique', 'batard', 'bâtard'},
}

# very frequent forms whose dictionary headword would otherwise win over the verb/function word
FR_OVERRIDES = {
    'est': 'être', 'suis': 'être', 'es': 'être', 'sommes': 'être', 'êtes': 'être', 'sont': 'être', 'été': 'être',
    'était': 'être', 'étais': 'être', 'sera': 'être', 'soit': 'être', 'fut': 'être',
    'a': 'avoir', 'ai': 'avoir', 'as': 'avoir', 'avons': 'avoir', 'avez': 'avoir', 'ont': 'avoir', 'eu': 'avoir',
    'avait': 'avoir', 'aura': 'avoir', 'vais': 'aller', 'vas': 'aller', 'va': 'aller', 'allons': 'aller',
    'allez': 'aller', 'vont': 'aller', 'fait': 'faire', 'fais': 'faire', 'dit': 'dire', 'dis': 'dire',
    'peut': 'pouvoir', 'peux': 'pouvoir', 'veux': 'vouloir', 'veut': 'vouloir', 'sais': 'savoir', 'sait': 'savoir',
    'vu': 'voir', 'vois': 'voir', 'voit': 'voir', 'pas': 'pas', 'son': 'son', 'sa': 'son', 'ses': 'son',
    'la': 'le', 'les': 'le', "l'": 'le', 'du': 'du', 'des': 'un', 'mes': 'mon', 'ma': 'mon', 'tes': 'ton',
    'ta': 'ton', 'nos': 'notre', 'vos': 'votre', 'leurs': 'leur', 'devrais': 'devoir', 'dois': 'devoir',
    'doit': 'devoir', 'suivre': 'suivre', 'mal': 'mal', 'bien': 'bien', 'fils': 'fils', 'tous': 'tout',
    'toute': 'tout', 'toutes': 'tout', 'nous': 'nous', 'moi': 'moi', 'toi': 'toi', 'été#noun': 'été',
}

SKIP_GLOSS = re.compile(r'\b(archaic|obsolete|rare|dated|nonstandard|misspelling|eye dialect|pronunciation spelling)\b', re.I)


def log10(x: float) -> float:
    return math.log10(x) if x > 0 else -12.0


def clean_gloss(g: str) -> str:
    g = html.unescape(re.sub(r'<[^>]+>', '', g))
    g = re.sub(r'\s*\((?:[^()]*)\)\s*', ' ', g).strip()  # drop leading qualifiers "(colloquial) …"
    g = re.sub(r'\s+', ' ', g).strip(' ;,.')
    return g


def pick_glosses(glosses: list[str], n: int = 3) -> list[str]:
    out: list[str] = []
    for raw in glosses:
        if SKIP_GLOSS.search(raw):
            continue
        g = clean_gloss(raw)
        if not g or len(g) > 60 or g in out:
            continue
        out.append(g)
        if len(out) >= n:
            break
    return out


def band(rank: int) -> str:
    if rank <= KNOWN_N:
        return 'A1'
    if rank <= 1600:
        return 'A2'
    if rank <= 2900:
        return 'B1'
    if rank <= 4500:
        return 'B2'
    return 'C1'


# --------------------------------------------------------------------- Spanish

def parse_doozan(path: str):
    """headword -> list of {pos, g, glosses}"""
    entries: dict[str, list[dict]] = defaultdict(list)
    head = None
    cur = None
    with open(path, encoding='utf8') as f:
        for line in f:
            line = line.rstrip('\n')
            if line == '_____':
                head, cur = None, None
                continue
            if head is None:
                head = line
                continue
            if line.startswith('pos: '):
                cur = {'pos': line[5:].strip(), 'g': None, 'glosses': []}
                entries[head].append(cur)
            elif cur is not None and line.startswith('  g: '):
                cur['g'] = line[5:].strip()
            elif cur is not None and line.startswith('  gloss: '):
                cur['glosses'].append(line[9:].strip())
    return entries


FORM_OF = re.compile(r'^(plural|feminine plural|masculine plural|alternative form|apocopic form|inflection|'
                     r'first-person|second-person|third-person|gerund|past participle|misspelling|obsolete)', re.I)
ES_SPLIT_APOCOPE = {'muy', 'mi', 'tu', 'su', 'mis', 'tus', 'sus'}


def real_entry(entries: list[dict], pos_set=None):
    for e in entries:
        if pos_set and POS_MAP_ES.get(e['pos']) not in pos_set:
            continue
        if e['glosses'] and not FORM_OF.match(e['glosses'][0]):
            return e
    return None


def split_es_rows(rows, dic):
    """Split feminine nouns (madre, hija) and key apocopes (muy, su) into their own lemmas,
    and add frequent headwords missing from the lemma list (e.g. "no")."""
    out = []
    covered: set[str] = set()
    for count, lemma, pos, flags, usage in rows:
        keep_parts = []
        for part in usage.split('|'):
            if ':' not in part:
                continue
            c, form = part.split(':', 1)
            split = False
            if form != lemma and pos == 'n':
                e = real_entry(dic.get(form, []), {'noun'})
                le = real_entry(dic.get(lemma, []), {'noun'})
                if e and le and e.get('g') and le.get('g') and e['g'][0] != le['g'][0]:
                    split = True
            if form in ES_SPLIT_APOCOPE and form != lemma:
                split = True
            if split:
                spos = 'determiner' if form in {'mi', 'tu', 'su', 'mis', 'tus', 'sus'} else ('adv' if form == 'muy' else pos)
                out.append((int(c), form, spos, flags, f'{c}:{form}'))
            else:
                keep_parts.append(part)
            covered.add(form)
        covered.add(lemma)
        if keep_parts:
            kc = sum(int(p.split(':', 1)[0]) for p in keep_parts)
            out.append((kc if kc else count, lemma, pos, flags, '|'.join(keep_parts)))
    # frequent headwords that the lemma list never mentions
    with open(os.path.join(CACHE, 'es_50k.txt'), encoding='utf8') as f:
        for i, line in enumerate(f):
            if i > 12000:
                break
            form, c = line.rsplit(' ', 1)
            if form in covered:
                continue
            e = real_entry(dic.get(form, []))
            if e and e['pos'] in POS_MAP_ES and e['pos'] != 'prop':
                out.append((int(c), form, e['pos'], '', f'{c}:{form}'))
                covered.add(form)
    # merge apocope plurals into singular rows (mis -> mi)
    merged: dict[tuple, list] = {}
    for count, lemma, pos, flags, usage in out:
        key = ({'mis': 'mi', 'tus': 'tu', 'sus': 'su'}.get(lemma, lemma), pos)
        if key in merged:
            m = merged[key]
            m[0] += count
            m[4] += '|' + usage
        else:
            merged[key] = [count, key[0], pos, flags, usage]
    return [tuple(v) for v in merged.values()]


def build_es():
    freq_rows = []
    with open(os.path.join(CACHE, 'es-frequency.csv'), encoding='utf8') as f:
        next(f)
        for line in f:
            parts = line.rstrip('\n').split(',', 4)
            if len(parts) < 5:
                continue
            count, lemma, pos, flags, usage = parts
            freq_rows.append((int(count), lemma, pos, flags, usage))
    total = sum(r[0] for r in freq_rows)
    dic = parse_doozan(os.path.join(CACHE, 'es-en.data'))
    freq_rows = split_es_rows(freq_rows, dic)

    out = []
    seen_ids: dict[str, int] = {}
    for count, lemma, pos, flags, usage in freq_rows:
        if 'NOUSAGE' in flags or pos not in POS_MAP_ES:
            continue
        if not re.fullmatch(r"[a-záéíóúüñ][a-záéíóúüñ\- ]*", lemma):
            continue
        p = POS_MAP_ES[pos]
        forms = []
        wf = 0.0
        for part in usage.split('|'):
            if ':' not in part:
                continue
            c, form = part.split(':', 1)
            c = int(c)
            fw = word_frequency(form, 'es')
            if c >= 30 or fw > 1e-7:
                forms.append(form)
            wf += fw
        sub = count / total
        score = 0.5 * log10(sub) + 0.5 * log10(wf)
        dentries = [e for e in dic.get(lemma, []) if POS_MAP_ES.get(e['pos']) == p] or dic.get(lemma, [])
        glosses = pick_glosses([g for e in dentries for g in e['glosses']])
        gender = None
        if p == 'noun':
            gs = {e['g'] for e in dentries if e.get('g')}
            if gs & {'m'} and gs & {'f'} or gs & {'mf', 'mfbysense', 'm-f'}:
                gender = 'mf'
            elif 'm' in gs or 'm-p' in gs:
                gender = 'm'
            elif 'f' in gs or 'f-p' in gs:
                gender = 'f'
        out.append({
            'lemma': lemma, 'pos': p, 'gender': gender, 'en': glosses, 'score': score,
            'forms': sorted(set(forms) - {lemma}), 'vulgar': lemma in VULGAR['es'],
            'dup': 'DUPLICATE' in flags,
        })
    return finalize('es', out)


# ---------------------------------------------------------------------- French

def parse_vuizur(path: str):
    """lemma -> {pos: [glosses]}, forms; and form -> {lemmas}"""
    lemmas: dict[str, dict] = {}
    form_index: dict[str, set[str]] = defaultdict(set)
    sec = re.compile(r'<i>([^<]+)</i><br><ol>(.*?)</ol>')
    li = re.compile(r'<li>(.*?)</li>')
    with open(path, encoding='utf8') as f:
        for line in f:
            if '\t' not in line:
                continue
            heads, body = line.rstrip('\n').split('\t', 1)
            names = heads.split('|')
            lemma = names[0]
            if not re.fullmatch(r"[a-zàâæçéèêëîïôœùûüÿ][a-zàâæçéèêëîïôœùûüÿ'\- ]*", lemma):
                continue
            forms = [x for x in names[1:] if ' ' not in x and '+' not in x]
            pos_gl: dict[str, list[str]] = {}
            for m in sec.finditer(body):
                pos = m.group(1).strip()
                pos_gl.setdefault(pos, []).extend(li.findall(m.group(2)))
            if not pos_gl:
                continue
            e = lemmas.setdefault(lemma, {'pos': {}, 'forms': set()})
            for k, v in pos_gl.items():
                e['pos'].setdefault(k, []).extend(v)
            e['forms'].update(forms)
            form_index[lemma].add(lemma)
            for fm in forms:
                form_index[fm].add(lemma)
    return lemmas, form_index


def parse_freedict_gender(path: str) -> dict[str, str]:
    out: dict[str, str] = {}
    text = open(path, encoding='utf8').read()
    for m in re.finditer(r'<entry>(.*?)</entry>', text, re.S):
        e = m.group(1)
        o = re.search(r'<orth>([^<]+)</orth>', e)
        g = re.search(r'<gen>(masc|fem)</gen>', e)
        if o and g:
            out.setdefault(o.group(1).strip(), 'm' if g.group(1) == 'masc' else 'f')
    return out


def build_fr():
    lookup = json.load(gzip.open(os.path.join(CACHE, 'fr_lemma_lookup.json.gz'), 'rt', encoding='utf8'))
    wikt, form_index = parse_vuizur(os.path.join(CACHE, 'fr-en-wikt.tsv'))
    genders = parse_freedict_gender(os.path.join(CACHE, 'fra-eng.tei'))
    counts: dict[str, int] = defaultdict(int)
    wfs: dict[str, float] = defaultdict(float)
    total = 0
    with open(os.path.join(CACHE, 'fr_50k.txt'), encoding='utf8') as f:
        for line in f:
            form, c = line.rsplit(' ', 1)
            c = int(c)
            total += c
            cands = form_index.get(form, set())
            lem = FR_OVERRIDES.get(form) or lookup.get(form)
            if isinstance(lem, list):
                lem = next((x for x in lem if x in wikt), lem[0] if lem else None)
            if lem and lem in wikt:
                target = lem
            elif form in wikt:
                target = form
            elif len(cands) == 1:
                target = next(iter(cands))
            elif cands:
                # prefer verb lemmas for ambiguous inflected forms, then shortest
                target = sorted(cands, key=lambda l: ('verb' not in wikt[l]['pos'], len(l)))[0]
            else:
                continue
            counts[target] += c
            wfs[target] += word_frequency(form, 'fr')
    out = []
    for lemma, c in counts.items():
        e = wikt[lemma]
        pos_order = [p for p in e['pos'] if p not in ('name', 'proper noun', 'prop', 'symbol', 'letter', 'abbrev', 'suffix', 'prefix', 'character')]
        if not pos_order:
            continue
        primary = pos_order[0]
        if 'verb' in pos_order and re.search(r'(er|ir|re|oir)$', lemma):
            primary = 'verb'
        elif len(lemma) <= 4:
            prio = ['det', 'article', 'pron', 'prep', 'conj', 'adv', 'verb', 'adj', 'noun']
            ranked = sorted(pos_order, key=lambda x: prio.index(x) if x in prio else 99)
            primary = ranked[0]
        p = POS_MAP_FR.get(primary)
        if not p:
            continue
        glosses = pick_glosses(e['pos'][primary])
        score = 0.5 * log10(c / total) + 0.5 * log10(wfs[lemma])
        out.append({
            'lemma': lemma, 'pos': p, 'gender': genders.get(lemma) if p == 'noun' else None,
            'en': glosses, 'score': score,
            'forms': sorted(f for f in e['forms'] if f != lemma and len(f) < 30),
            'vulgar': lemma in VULGAR['fr'], 'dup': False,
        })
    return finalize('fr', out)


# --------------------------------------------------------------------- shared

FREQ_KNOWN_N = 450

# hand fixes: (pos, glosses) to override, or None to drop a junk entry
OVERRIDES = {
    'es': {
        'él': ('pron', ['he', 'him', 'it']), 'se': ('pron', ['himself, herself, itself', 'oneself', '(reflexive/impersonal pronoun)']),
        'su': ('det', ['his, her, its', 'their', 'your (usted/ustedes)']), 'mi': ('det', ['my']), 'tu': ('det', ['your (tú)']),
        'muy': ('adv', ['very']), 'así': ('adv', ['like this, like that', 'so, thus']), 'sí#pron': None,
        'mismo': ('adj', ['same', 'self (myself, yourself…)']), 'ni': ('conj', ['nor, not even', 'neither … nor']),
        'intentar': ('verb', ['to try, to attempt']), 'estado': ('noun', ['state, condition', 'state (country)']),
        'preocupar': ('verb', ['to worry']), 'compañía': ('noun', ['company', 'companionship']),
        'vos': ('pron', ['you (informal, Río de la Plata and Central America)']), 'riesgo': ('noun', ['risk']),
        'mía': None, 'tardar': ('verb', ['to take (time)', 'to be late']), 'apuesta': ('noun', ['bet']),
        'contactar': ('verb', ['to contact']), 'beneficiar': ('verb', ['to benefit']),
    },
    'fr': {
        'pas': ('adv', ['not (ne … pas)']), 'en': ('pron', ['of it, of them, some', 'from there']), 'lui': ('pron', ['him', 'to him, to her']),
        'y': ('pron', ['there', 'to it, about it']), 'attendre': ('verb', ['to wait (for)']), 'a-t-il': None, 'puis-je': None,
        'état': ('noun', ['state, condition']), 'près': ('adv', ['near, close (près de)']), 'hier': ('adv', ['yesterday']),
        'tien': ('pron', ['yours (le tien)']), 'abord': ('adv', ["d'abord: first, at first"]), 'papa': ('noun', ['dad']),
        'hors': ('prep', ['out of, outside (hors de)']), 'crime': ('noun', ['crime']), 'dame': ('noun', ['lady']),
        'euh': ('interj', ['um, er']), 'mien': ('pron', ['mine (le mien)']), 'vit': None, 'urgence': ('noun', ['emergency', 'urgency']),
        'rare': ('adj', ['rare']), 'auprès': ('prep', ['auprès de: with, next to, to']), 'martin': None, 'avril': ('noun', ['April']),
        'chère': None, 'vive': None, 'sien': ('pron', ['his, hers (le sien)']), 'centre-ville': ('noun', ['city centre, downtown']),
        'los': None, 'for': None, 'quart': ('noun', ['quarter']), 'coupé': None, 'logement': ('noun', ['housing, accommodation']),
    },
}


def load_core(lang: str) -> set[str]:
    path = os.path.join(ROOT, 'content', 'curriculum', lang, 'a1-core.yaml')
    words: set[str] = set()
    for line in open(path, encoding='utf8'):
        if ':' in line and '[' in line and not line.lstrip().startswith('#'):
            body = line.split('[', 1)[1].rsplit(']', 1)[0]
            words.update(w.strip() for w in body.split(',') if w.strip())
    return words


def finalize(lang: str, rows: list[dict]):
    rows.sort(key=lambda r: -r['score'])
    core = load_core(lang)
    core_found: set[str] = set()
    ids: dict[str, dict] = {}
    result = []
    rank = 0
    ov = OVERRIDES.get(lang, {})
    for r in rows:
        lid = r['lemma']
        key = lid if lid in ov else (f"{lid}#{r['pos']}" if f"{lid}#{r['pos']}" in ov else None)
        if key is not None:
            if ov[key] is None:
                continue
            r['pos'], r['en'] = ov[key]
        if lid in ids:
            if r['pos'] == ids[lid]['pos']:
                continue
            lid = f"{r['lemma']}#{r['pos']}"
            if lid in ids:
                continue
        if not r['vulgar']:
            rank += 1
        entry = {
            'id': lid, 'pos': r['pos'],
            **({'gender': r['gender']} if r['gender'] else {}),
            'en': r['en'],
            'cefr': 'C1' if r['vulgar'] else band(rank),
            'rank': rank if not r['vulgar'] else None,
            'score': round(r['score'], 3),
            'intro': 'known' if (not r['vulgar'] and (rank <= FREQ_KNOWN_N or lid in core or (r['lemma'] in core and lid == r['lemma']))) else 'unassigned',
            'forms': r['forms'][:120],
            **({'vulgar': True} if r['vulgar'] else {}),
        }
        if entry['rank'] is None:
            del entry['rank']
        if entry['intro'] == 'known':
            entry['cefr'] = 'A1'
            core_found.add(lid)
        elif entry['cefr'] == 'A1':
            entry['cefr'] = 'A2'
        ids[lid] = entry
        result.append(entry)
        if rank >= TOP_N:
            break
    os.makedirs(os.path.join(OUT, lang), exist_ok=True)
    path = os.path.join(OUT, lang, 'lemmas.yaml')
    with open(path, 'w', encoding='utf8') as f:
        f.write(f'# Generated by tools/nlp/build_lexicon.py — top {TOP_N} {lang} lemmas by combined frequency.\n')
        f.write('# Data: OpenSubtitles (FrequencyWords, CC-BY-SA 4.0), wordfreq (CC-BY-SA 4.0), Wiktionary (CC-BY-SA).\n')
        f.write('# "intro" is a prior: known = assumed A1 entry knowledge; skills override it when they teach a lemma.\n')
        for e in result:
            f.write('- ' + json.dumps(e, ensure_ascii=False) + '\n')
    missing_core = sorted(w for w in core if w not in ids and w.split('#')[0] not in ids)
    known = sum(1 for e in result if e['intro'] == 'known')
    print(f'{lang}: known={known}; core words not in top {TOP_N}: {missing_core}')
    no_gloss = sum(1 for e in result if not e['en'])
    print(f'{lang}: wrote {len(result)} lemmas to {os.path.relpath(path, ROOT)}; {no_gloss} without gloss')
    return result


if __name__ == '__main__':
    langs = sys.argv[1:] or ['es', 'fr']
    if 'es' in langs:
        build_es()
    if 'fr' in langs:
        build_fr()
