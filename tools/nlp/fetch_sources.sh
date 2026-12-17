#!/usr/bin/env bash
# Download the open data the lexicon builder needs into tools/nlp/.cache/.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .cache
RAW=https://raw.githubusercontent.com
get() { [ -s ".cache/$2" ] || curl -sSfL -o ".cache/$2" "$1"; }
get "$RAW/hermitdave/FrequencyWords/master/content/2018/es/es_50k.txt" es_50k.txt
get "$RAW/hermitdave/FrequencyWords/master/content/2018/fr/fr_50k.txt" fr_50k.txt
get "$RAW/doozan/spanish_data/master/es-en.data" es-en.data
get "$RAW/doozan/spanish_data/master/frequency.csv" es-frequency.csv
get "$RAW/Vuizur/Wiktionary-Dictionaries/master/French-English%20Wiktionary%20dictionary.tsv" fr-en-wikt.tsv
get "$RAW/freedict/fd-dictionaries/master/fra-eng/fra-eng.tei" fra-eng.tei
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q spacy-lookups-data wordfreq
LK=$(.venv/bin/python -c "import spacy_lookups_data,os;print(os.path.join(os.path.dirname(spacy_lookups_data.__file__),'data'))")
cp -n "$LK/fr_lemma_lookup.json.gz" "$LK/es_lemma_lookup.json.gz" .cache/
echo "sources ready in tools/nlp/.cache"
