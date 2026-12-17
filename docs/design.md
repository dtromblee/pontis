# Pontis: a Spanish and French course built on what tree-era Duolingo did well

*Working title. "Pontis" is Latin for "of the bridge". Easy to rename.*

## Context

The goal is a Duolingo-style course for **Spanish and French** that takes a learner from **mid-beginner (A1 done or early A2, ~700 words)** to **advanced intermediate (B1+ to low B2, ~3,900 lemmas exposed and ~2,900 productive)**. It should keep what made 2014–2021 "tree era" Duolingo work and drop what users report as its decline:
- the 2022 linear path, which took away the choice of what to learn next
- hearts and then Energy gating practice
- ads and gems
- unreviewed AI-generated content
- Tips and sentence discussions disappearing

It should also borrow the best exercise and progression ideas from other apps. The plan covers the cast, an exhaustive curriculum inventory to build and test against, the gamification spec, and an antagonistic test user who plays a snapshot of every level and pushes back hard.

**Decisions already made by you:** installable offline web app (PWA). Audio is pre-generated with Google Cloud neural voices, one voice per character. **No live AI in the app**: all content is pre-written and graded by rules. Spanish is Latin American first, with Spain forms taught for recognition. French is France French, with Québec and Belgian notes.

**Defaults I chose (change any of them):** local-first, single user, progress in IndexedDB, export/import to a JSON file, no backend and no accounts. Hosting on GitHub Pages. Original visual identity: no owl, no Duolingo green, no Duolingo characters or sounds.

---

## 1. Product principles (the "anti-enshittification" contract)

| Keep or restore from tree-era Duolingo | Fix | Borrow from other apps | Never |
|---|---|---|---|
| Skill **tree** with rows, free choice inside a row, checkpoints, **test-out** | Mistakes are re-queued in the lesson; **no global hearts or Energy**. An optional "hardcore" mode gives 3 hearts per lesson, as old desktop Duolingo did | **Clozemaster**: cloze sprints on a large sentence bank, mastery % by frequency band | Ads, paywalls, real-money currency |
| **Crown levels 0–5** with rising difficulty, plus a free mastery challenge | Every lesson mixes in **20–25% due reviews** across skills (old Duo was siloed) | **Kwiziq**: dictation and a **grammar knowledge map** | Leagues with demotion, streak-shaming notifications, fake urgency |
| **Strength bars and "cracked" skills**, from a real memory model | **FSRS** scheduler (beats SM-2 on 99.6% of collections in the open benchmark) instead of Leitner or half-life regression | **Pimsleur**: hands-free "commute mode" anticipation drills | Selling XP boosts or streak repairs |
| **Tips & Notes** on every skill, word-by-word **hover hints** | Huge accepted-answer sets plus typo and accent tolerance; a "my answer should be accepted" report | **Babbel/Busuu**: dialogue-first lessons and guided writing with model answers | A forced linear path |
| **Typed translation** both ways, "mark all correct translations" | Sentence discussions (needs a server) are replaced by an authored "Why?" note on every tricky sentence | **Lingvist/LingQ/Dreaming Spanish**: honest counters (words known, input hours) | Unreviewed generated content |
| **Stories tab** with character voices | Honest CEFR estimate from checkpoint results, not marketing | **Memrise (classic)**: memory hooks ("mems") for hard words | Gating learning behind the shop |
| Coin **shop**: streak freeze, double-or-nothing, **bonus skills**, cosmetics | Timed practice is free and never gated | **Language Transfer**: cognate-pattern mini-lessons (‑tion→‑ción/‑tion) | |
| **Language level 1–25** from XP, daily goal tiers, achievements, Words list | | **Anki-style** honest due counts | |

---

## 2. Learning model

**Structure per language:** an A1 refresher and placement → **4 sections** (A2, B1.1, B1.2, B2.1) × **12 skills** = 48 core skills, plus 8 bonus skills. A **checkpoint exam** ends each section.

**Crown levels per skill:**
- **L0→1 "Learn"** (4–6 lessons): introduce about 7 knowledge components (KCs) per lesson, mostly recognition with light production.
- **L1→2 … L4→5 "Deepen"** (3 lessons each): the recognition share falls and the production share rises (50% → 70%). Typing replaces word banks, dictation and transforms are added, and hints shrink.
- **L5 "Mastery"** (1 challenge, free): no hints, typing only, listening included, 90% to pass, gold border.
- About 18 lessons per skill at about 4 minutes each. That comes to roughly 90–110 hours of in-app work per language. The app will say honestly that B2 also needs outside input hours, and it tracks them.

**Knowledge components (KCs):** every lemma, multiword chunk and grammar point is a KC with its own FSRS card (`ts-fsrs`). Each exercise is tagged with the KCs it tests. The rating comes from the result: correct, no hint, fast → Good/Easy; hint used or typo → Hard; wrong → Again. **Skill strength** is the weighted mean retrievability of its KCs: 4 bars (>.9, >.8, >.7, >.55), and the skill **cracks** below .75. Crowns are never taken away.

**Lesson generator** (pure TS, deterministic with a seed):
- picks the exercise-type mix for the crown level
- only ever tests KCs already introduced
- interleaves due reviews
- re-queues mistakes at the end
- adapts lightly: over 90% rolling accuracy removes word banks and hints sooner, under 70% adds recognition items

**Placement:** a 25-item adaptive test that recommends a start point. Row and skill **test-outs** are always available.

**Grading engine (no AI):**
- Answers are written in compact alternation syntax, e.g. `(Yo) {he comido|comí} [una|la] manzana`, and expanded with a cap.
- Normalization: case, punctuation, apostrophe styles, optional ¿¡, spacing, French « » and spaced punctuation.
- Spanish: pro-drop is accepted. Both languages accept tú/usted/ustedes/vosotros and tu/vous wherever the English is ambiguous. French accepts inversion, est-ce que and intonation questions.
- A missing accent is accepted with a nudge when the accent doesn't change the sound: diacritic pairs such as qué/que, él/el, sí/si, à/a, où/ou, sûr/sur, plus any accent where the accentless form isn't a real word. It is an **error** when the accent changes the sound and so makes a different word (está/esta, habló/hablo, parlé/parle). A "strict accents" setting turns every nudge into an error. *(Revised during M1: the first draft failed si/sí and a/à outright, which punished keyboard slips, not grammar.)*
- Number words and digits are interchangeable in all three languages (*a las 6*, *soixante-dix-sept* = 77). Articles (un/una/une) never fold, so gender errors still count. A dropped French apostrophe (*qu est ce que*) still counts as the elision.
- Typos: Damerau-Levenshtein distance ≤1 on words of 5+ letters, but never when the result is another real form in the lexicon (comí vs comió).
- The wrong-answer panel shows the closest accepted answer with the difference highlighted, the "Why?" note, and a "Report: my answer should be accepted" button.

---

## 3. Exercise catalog (22 types)

**Recognition:**
1. Match pairs
2. Word-bank translate, both directions
3. Listen and tap
4. Select the correct translation
5. **Mark all correct translations** (checkboxes, as on old Duolingo)
6. Choose the form (conjugation or agreement)
7. Complete the chat (choose the pragmatically right reply)
8. Minimal-pair listening (pero/perro, dessus/dessous, beau/bon)
9. Gender sort (quick game)

**Production:**
10. Typed translation into the target language
11. Typed translation into English
12. **Dictation** (listen and type, with a 0.75× button that keeps pitch)
13. Cloze typing (optional first-letter hint)
14. Conjugation gym (verb × tense × person, timed)
15. **Transform** (tense change, tú→usted, active→passive, direct→reported speech)
16. Chunk assembly with distractors (pronoun order: *se lo*, *je le lui ai donné*)
17. **Spot the error**
18. Register choice (most formal or most casual equivalent)
19. Speak and shadow: browser speech recognition, **opt-in and clearly labelled** because it uses the browser's online service, with record-and-compare as the fallback

**Comprehension and output:**
20. Listening comprehension (dialogues and podcast clips)
21. Reading comprehension (true/false, MCQ, ordering)
22. **Guided writing**: a prompt with required elements. Rule checks cover word count, required connectors and structures (lemma/regex patterns), and spelling (`nspell` with es/fr dictionaries). Then two model answers (B1 and B2) and a self-assessment checklist.

**Other modes:**
- **Stories**: about 10 per section per language, voiced, with inline challenges.
- **Podcast and radio episodes**: longer B1+ listening, 3 per section from S2 on.
- **Practice hub**: Strengthen (weakest KCs), Mistakes, Timed (30 s + 7 s per correct answer, up to 20 XP), Conjugation gym, Dictation, Cloze sprint over an extended bank of about 3k sentences, Commute mode (audio-only Pimsleur-style).
- **Words list** with strength bars, all forms, audio and filters.
- **Grammar map** (Kwiziq-style, mastery per grammar KC).

---

## 4. Gamification spec

- **XP:** lesson 10 (+2 if perfect); story 14–18; practice 10; timed practice 1 per correct answer (max 20); test-out or checkpoint 20; mastery challenge 20. No multipliers, nothing for sale.
- **Daily goal:** Casual 10, Regular 20, Serious 30, Intense 50. The streak extends when the daily goal is met. A calendar heatmap shows the history.
- **Streak:** up to 2 **streak freezes** held at once. **Double-or-nothing** wager: 5 coins in, 10 back after 7 straight days. No streak repair, no guilt copy. One optional reminder notification at a time you choose.
- **Coins** (earned only): +5 per skill level-up, +2 per daily goal, +1 per perfect lesson, streak milestones (7/14/30/50/100/365 days). **Shop:** streak freeze 10, wager 5, **bonus skills** 30 each, cosmetics 20–50 (app themes, avatar frames, character "postcards").
- **Language level 1–25:** XP needed for level L is 40·(L−1)² (L10 = 3,240, L25 = 23,040 ≈ the full course plus healthy review). It shows on the profile, as on old Duolingo.
- **Achievements:** original, passport-stamp themed. Streak (*Llama/Flamme*), total XP, words learned, perfect lessons, crowns, mastery golds, stories, input hours, checkpoint stamps per section.
- **Feel:**
  - Original synthesized WebAudio sounds (correct/wrong/complete/level-up) and Android haptics.
  - Keyboard-first on desktop: Enter to check, 1–9 to pick options, an accent bar (á é í ó ú ñ ü ¿ ¡ / é è ê à â ç ô û ù ï ë œ « »).
  - A lesson progress bar, a combo glow (visual only), and the character's portrait reacting to each answer with a short line in the target language.
  - The lesson-complete screen counts up XP, accuracy, time and new words, and fills the daily ring.
  - Settings include "can't listen now" and "can't speak now" (each lasts 1 hour).

---

## 5. Cast and story world

Each language has a home base, a season-long story arc that carries the grammar, and characters whose **speech register is a teaching tool**. Every character gets a distinct Google voice; voice IDs are confirmed with `voices.list` in M1. Characters with accents TTS can't render (Argentine, Belgian) appear **only in text**, as texts and emails, and that's part of who they are. Portraits are hand-built flat SVGs with 4 expressions each (neutral, happy, surprised, thinking).

### Spanish: *La Fonda de Chela*, Colonia Roma, Mexico City
| Character | Who | Register and teaching role | Voice |
|---|---|---|---|
| **Graciela "Chela" Ríos**, 68 | Runs the family fonda (small restaurant); storyteller | usted, *refranes*, imperfect and preterite narratives, food vocabulary | es-US, mature female |
| **Valeria Ríos**, 27 | Architect who quit to save the fonda | Plans and goals: future, conditional, *ojalá*, business and work vocabulary | es-US female |
| **Mateo Kuri**, 16 | Valeria's cousin, gamer, Lebanese-Mexican | Slang (*neta, chido, qué onda*), texting, informal tú; leads the Slang bonus skill | es-US young male |
| **Sofi Kuri**, 8 | Mateo's sister | Simple questions and commands; A2 dialogues | es-US, pitch raised |
| **Álvaro Sanz**, 34 | Madrid chef doing a stint at the fonda | **Spain Spanish**: vosotros, *vale, guay, coche/ordenador*, ceceo; contrast humor | es-ES male |
| **Lucía Bermúdez**, 41 | Colombian journalist, hosts the podcast *Voces del Barrio* | Interviews, reported speech, opinions and debate (B1–B2) | es-US female |
| **Don Ernesto Paredes**, 75 | Retired history teacher, Chela's chess rival | Formal, wordy: subjunctive, passives, history | es-US mature male |
| **Camila Ferreyra** | Valeria's cousin in Buenos Aires, **text only** | Voseo, *che*, Río de la Plata recognition | none |
| *Chicharrón* | The fonda's cat | Running gag | none |

**Arc:**
- **S1 (A2):** the learner arrives; daily life at the fonda; "what happened yesterday".
- **S2 (B1.1):** a box of old letters reveals Chela's youth in Oaxaca and a lost mole recipe. Imperfect vs preterite, plans. Álvaro arrives.
- **S3 (B1.2):** a rent hike threatens the fonda. Subjunctive for wishes, advice and doubt; the podcast covers the neighborhood; a trip to Oaxaca.
- **S4 (B2.1):** *si hubiéramos…*; debates on tradition vs change; a cooking contest in Madrid; a formal letter to the alcaldía; resolution.

### French: *Le Chat qui Lit*, Croix-Rousse, Lyon
| Character | Who | Register and teaching role | Voice |
|---|---|---|---|
| **Hélène Garnier**, 62 | Ex-teacher, owns the bookshop-café; descended from silk workers (*canuts*) | vous, exacting grammar; imparfait and passé composé narratives; **passé simple** recognition through her books | fr-FR mature female |
| **Théo Garnier**, 24 | Her nephew, sound engineer, runs the community radio *Les Pentes* | Casual speech: dropped *ne*, *on* for *nous*, light verlan (*relou, chelou, ouf*); interviews | fr-FR young male |
| **Awa Diop**, 29 | PhD student in urban ecology from Dakar, co-hosts the radio show | Precise argument, environment and society (B2); notes on African French | fr-FR female |
| **Julien Marchetti**, 38 | Chef at the bouchon next door, from Marseille | Cooking imperatives, southern expressions (*peuchère, fada*), humor | fr-FR male |
| **Chloé Tremblay**, 31 | Montréal game-studio exchange worker | **Québec French**: *-tu* questions, *char, magasiner, fin de semaine, souper* | fr-CA female |
| **Margaux Garnier**, 10 | Hélène's granddaughter | Simple questions, homework (A2) | fr-FR, pitch raised |
| **M. Bertrand Lacombe**, 58 | Property manager (*syndic*) and town-hall bureaucrat | Administrative French, formal letters, polite conditional, passive | fr-FR mature male |
| **Bastien Willems** | Brussels pen pal, **text and email only** | *septante/nonante*, Belgian vocabulary | none |
| *Gnafron* | The bookshop cat (named after the Guignol puppet character) | Running gag | none |

**Arc:**
- **S1 (A2):** the learner volunteers at the bookshop and radio; routines, the bouchon, the city.
- **S2 (B1.1):** a silk-pattern book is found in the cellar and the traboules (Lyon's hidden passageways) mystery begins. Imparfait vs passé composé.
- **S3 (B1.2):** the building is up for sale. Subjonctif, a petition, radio debates, video calls with Montréal.
- **S4 (B2.1):** archive research (plus-que-parfait, conditionnel passé, reported speech); a live radio debate; a letter to the mairie; finale at the **Fête des Lumières**.

---

## 6. Curriculum inventory (what gets taught and tested)

**Sources it's built from:** Instituto Cervantes *Plan Curricular / Niveles de referencia* (grammar, functions, general and specific notions, A1–B2). France Éducation International *Inventaire linguistique des contenus clés des niveaux du CECRL*. Frequency lists: hermitdave/FrequencyWords (OpenSubtitles, CC-BY-SA 4.0) and `wordfreq`, lemmatized with spaCy. CEFR vocabulary-size research (Milton & Alexiou 2009; Milton 2010) gives rough targets.

**Lexicon targets per language:**

| | Count |
|---|---|
| Assumed known (A1 refresher) | ~700 lemmas |
| Taught for production in skills | ~2,200 |
| Receptive only (stories, podcasts, cloze sprint) | ~1,000 |
| Collocations and chunks | ~500 |
| Idioms and proverbs | ~150 |
| Authored sentence items | ~6–7k in skills + ~1.2k story lines + ~3k cloze bank |

**Coverage rules, checked by a script:**
- every target lemma is introduced exactly once
- it is recycled ≥4 times within 30 days of its introduction in the simulated sequence
- it appears in audio at least once
- no exercise tests a KC before it is introduced

**How the lemma list is built:**
1. Lemmatize the frequency lists and filter out names, subtitle noise and profanity (profanity is flagged into the slang bonus skill with warnings).
2. Merge with hand-authored domain seed lists from the PCIC and FEI notions, to catch essential low-frequency words (*fregadero/évier*).
3. Assign a CEFR band: frequency rank gives the prior, the domain level adjusts it.
4. Assign the introducing skill and the recycle points.
5. Output `content/lexicon/{lang}/lemmas.yaml`.

**Notional and thematic domains** (both languages; each skill draws from 1–3):
identity and description · family and relationships · housing and neighbors (renting, repairs) · routines and time · food, cooking and restaurants · shopping, money and clothes · health, body and medical visits · education · work, jobs and interviews · leisure, sport and culture (music, film, books) · travel, transport and lodging · city services (bank, post office, admin) · nature, weather, environment and climate · technology, internet and social media · media and news · society (housing, gentrification, migration, rights) · emotions, opinions and abstract ideas (success, change, values) · history and science (light) · celebrations and traditions.

**Functions (speech acts):** greet and introduce · ask for and give information · describe · narrate in the past · express likes and preferences · agree and disagree · give and justify opinions · advise and recommend · request, offer, invite, accept and refuse politely · complain · apologize · express feelings (joy, surprise, fear, regret) · hypothesize · plan and predict · instruct · compare · summarize and report · structure discourse · persuade · phone and email conventions.

**Pronunciation and listening:**
- **Spanish:** r/rr, b/v, soft d, pure vowels, stress and written-accent rules, sinalefa (vowels linking across words), seseo/ceceo, numbers by ear.
- **French:** nasal vowels, u/ou, é/è, silent letters, required vs forbidden liaison, enchaînement, élision, e muet, *soixante-dix/quatre-vingt-dix* by ear, homophonous verb endings (-er/-é/-ez/-ais).

**Pragmatics and culture:**
- **Spanish:** tú/usted, Mexican diminutives, *¿mande?*, *¿me regala…?*, meal times.
- **French:** tu/vous, la bise, meal rhythm, administrative politeness formulas.

### Spanish skill tree
*Entry assumes:* articles and gender, regular present, ser/estar basics, tener/ir/hacer, numbers, questions, possessives, hay, basic gustar.

- **S1, A2 "Vida diaria":**
  1. Present tense irregulars (stem changes, yo-go verbs)
  2. Reflexive verbs and routine
  3. Ser vs estar, extended (events, *listo/aburrido*)
  4. Food and the fonda; gustar-type verbs (*encantar, molestar, doler*)
  5. *ir a* + infinitive; time expressions
  6. Direct and indirect object pronouns
  7. Comparatives and superlatives, *-ísimo*
  8. Regular preterite and time markers
  9. Irregular preterite (ser/ir, hacer, tener, estar, poder, poner, decir, venir, querer, saber)
  10. The city: directions, transport, prepositions of place, affirmative tú commands
  11. *estar/seguir* + gerund; weather and clothes
  12. Obligation (*hay que, tener que, deber*); the doctor

  **Checkpoint 1**
- **S2, B1.1 "Historias":**
  - 13\. Imperfect
  - 14\. Preterite vs imperfect (*mientras/cuando*)
  - 15\. Double pronouns (*se lo*) and pronoun placement
  - 16\. Por vs para
  - 17\. Future, including the future of probability
  - 18\. Conditional (politeness, *yo que tú*)
  - 19\. Commands, affirmative and negative, tú/usted/ustedes, with pronouns (recipes)
  - 20\. Present perfect (Latin America vs Spain usage)
  - 21\. Relatives *que/quien/donde/lo que*
  - 22\. Indefinites and negatives (*alguien/nadie, alguno/ninguno, tampoco*)
  - 23\. Work and studies; periphrases (*acabar de, volver a, dejar de*)
  - 24\. Emotions and health (*ponerse/quedarse* + adjective)

  **Checkpoint 2**
- **S3, B1.2 "Cambios":**
  - 25\. Present subjunctive forms
  - 26\. Wishes (*querer que, ojalá*)
  - 27\. Influence (*recomendar, pedir, es importante que*)
  - 28\. Emotions (*me alegra que*)
  - 29\. Doubt and denial (*no creo que, quizás*)
  - 30\. Conjunctions (*para que, antes de que, cuando* + subjunctive, *aunque*)
  - 31\. Pluperfect
  - 32\. Future perfect and conditional perfect (light)
  - 33\. Reported speech with basic backshift
  - 34\. Impersonal *se*, *pasiva refleja*, passive with *ser*
  - 35\. Media and opinion; connectors (*sin embargo, además, por lo tanto*)
  - 36\. Travel problems and complaints; formal usted register

  **Checkpoint 3**
- **S4, B2.1 "Debates":**
  - 37\. Imperfect subjunctive (‑ra/‑se)
  - 38\. Type 2 *si* clauses
  - 39\. Type 3 and mixed *si* clauses, pluperfect subjunctive
  - 40\. *como si*; *ojalá* + past subjunctive
  - 41\. Advanced relatives (*el cual, cuyo, lo cual*, preposition + relative)
  - 42\. Subjunctive in relative clauses (*busco a alguien que sepa*); *-quiera*, *lo que sea*
  - 43\. Periphrases (*llevar/ir* + gerund, *ponerse a, estar a punto de*)
  - 44\. Verbs of change (*volverse, hacerse, convertirse en*)
  - 45\. Argument and concession (*no obstante, a pesar de que, puesto que, aunque* with indicative vs subjunctive)
  - 46\. Formal register: letters and complaints, nominalization, vosotros review
  - 47\. Advanced reported speech (*me pidió que* + past subjunctive, *preguntó si*)
  - 48\. Idioms and *refranes*

  **Checkpoint 4**
- **Bonus skills:** Mexican slang (Mateo) · Spain for travelers (Álvaro, active vosotros) · Voseo and Río de la Plata (Camila) · Día de Muertos and fiestas · Fútbol · Chela's *refranes* · Small talk and flirting · False friends.

### French skill tree
*Entry assumes:* articles, être/avoir, regular -er present, aller/faire, numbers, est-ce que, agreement basics, possessives, ne…pas, il y a.

- **S1, A2 "Le quotidien":**
  1. Present irregulars (venir, prendre, pouvoir, vouloir, devoir, savoir/connaître, mettre)
  2. Pronominal verbs and routine
  3. Partitives and quantities (*pas de*, *beaucoup de*); the bouchon
  4. *futur proche* and *passé récent*
  5. Questions: inversion, est-ce que, intonation, *quel/lequel*
  6. Direct object pronouns
  7. Indirect object pronouns (*lui/leur*) and their verbs
  8. Passé composé with avoir
  9. Passé composé with être, and agreement
  10. The city: directions, transport, *à/en/au/aux* with places, imperative
  11. Comparative and superlative (*meilleur/mieux*), adjective placement (BAGS)
  12. *il faut, devoir, pouvoir*; health (*avoir mal à*)

  **Checkpoint 1**
- **S2, B1.1 "Souvenirs":**
  - 13\. Imparfait
  - 14\. Imparfait vs passé composé
  - 15\. *y* and *en*
  - 16\. Double pronouns and imperative order (*donne-le-moi*)
  - 17\. Futur simple; *quand* + future
  - 18\. Conditional present
  - 19\. Relatives *qui/que/où/dont*
  - 20\. Advanced negation (*jamais, rien, personne, plus, que, aucun, ni…ni*)
  - 21\. Stressed and possessive pronouns, demonstratives (*celui-ci, ce que*)
  - 22\. Work and studies; *depuis/pendant/il y a*; *être en train de, se mettre à*
  - 23\. Adverbs in -ment; *tout/tous/chaque/plusieurs*
  - 24\. Emotions and relationships; reciprocal verbs, pronominal-verb agreement in the passé composé

  **Checkpoint 2**
- **S3, B1.2 "Changements":**
  - 25\. Subjunctive forms
  - 26\. Necessity and will (*il faut que, vouloir que*)
  - 27\. Emotions (*avoir peur que, regretter que*)
  - 28\. Doubt and opinion (*penser que* with indicative vs subjunctive)
  - 29\. Conjunctions (*pour que, avant que* with recognition of the expletive *ne*, *bien que, à moins que, jusqu'à ce que*) vs infinitive
  - 30\. Plus-que-parfait
  - 31\. Reported speech, present and past, with sequence of tenses
  - 32\. Passive, *on*, *se faire* + infinitive, pronominal passive
  - 33\. Media and opinion; connectors (*cependant, pourtant, alors que*)
  - 34\. Futur antérieur (light); conditionnel passé for regrets (*j'aurais dû*)
  - 35\. Gérondif and present participle
  - 36\. Administrative procedures: formal emails (*Je vous prie de…*), polite requests (Bertrand)

  **Checkpoint 3**
- **S4, B2.1 "Débats":**
  - 37\. Hypotheticals: *si* + imparfait, *si* + plus-que-parfait, mixed
  - 38\. Conditionnel passé, including the journalistic "reported, unconfirmed" use
  - 39\. Past subjunctive; subjunctive in relative clauses (*le seul qui, quelqu'un qui sache*)
  - 40\. Compound relatives (*lequel/auquel/duquel, ce dont, ce à quoi*)
  - 41\. Concession (*bien que, quoique, même si, malgré, avoir beau, tandis que*)
  - 42\. Cause and consequence (*puisque, étant donné que, faute de, si bien que, de sorte que*)
  - 43\. Causative *faire* and *laisser* + infinitive; verbs + à/de
  - 44\. Emphasis (*c'est…qui/que, ce qui…c'est*); nominalization
  - 45\. Advanced reported speech (questions, orders)
  - 46\. Register: casual, neutral, formal (*boulot, bagnole, fric*); verlan (Théo)
  - 47\. Passé simple (recognition)
  - 48\. Idioms (*poser un lapin, avoir le cafard, coûter les yeux de la tête*)

  **Checkpoint 4**
- **Bonus skills:** Québécois (Chloé) · Slang and verlan (Théo) · Belgium and Switzerland · Lyon food (Julien) · Fêtes (Fête des Lumières, Chandeleur) · False friends · Proverbs · African French (Awa).

**Checkpoints** use DELE/DELF-style tasks: listening MCQ, reading, grammar and vocabulary cloze, dictation, and self-scored guided writing. The result is a score report and an honest CEFR estimate per skill area.

---

## 7. Architecture

```
pontis/
  app/                      Vite + React + TypeScript PWA (vite-plugin-pwa/Workbox), Zustand, Dexie (IndexedDB), motion
    src/engine/             pure TS, no DOM: lesson-generator, grader/{normalize,expand,typo}, srs (ts-fsrs), xp, streak, coins, levels, placement
    src/exercises/          one component per exercise type (22)
    src/screens/            Tree, Lesson, LessonComplete, Tips, Stories, StoryPlayer, Practice, Words, GrammarMap, Profile, Shop, Settings, Checkpoint
    src/characters/         SVG portraits × 4 expressions
    src/audio/              clip player (playbackRate, preservesPitch), WebAudio SFX synth
    src/db/                 Dexie schema, export/import, problem-report queue
    src/dev/                snapshot seeding (?snapshot=es-s2u05), playtest/dev builds only
  content/
    cast/{es,fr}.yaml       bios, register, voice IDs
    curriculum/{es,fr}/inventory.yaml   grammar KCs, domains, functions, per-skill targets
    lexicon/{es,fr}/lemmas.yaml         lemma, POS, gender, gloss, CEFR, frequency rank, intro skill, forms
    skills/{es,fr}/s1-u01-*.yaml        tips (markdown), KCs, sentence items + accepted-answer syntax + "Why?" notes + speaker
    stories/{es,fr}/*.yaml, podcasts/{es,fr}/*.yaml
  tools/
    content/                validate (zod), build → app/public/content/*.json, coverage report
    nlp/ (python)           spaCy lemmatization, mlconjug3/verbecc conjugation tables (checked against hand-written irregulars), hunspell, LanguageTool (Maven Central jars)
    audio/generate.ts       Google TTS; clips named by hash of text + voice (idempotent); per-section offline packs
    playtest/               simulate.ts (fixture states), cli.ts (headless step protocol), snapshot.ts (Playwright screenshots + transcript)
  .claude/agents/ines-antagonist.md     the test user
  playtests/reports/{es,fr}/*.md, playtests/backlog.yaml, playtests/regressions/*.json
  docs/design.md (this plan, expanded), docs/research.md (sources)
```

**Audio:** about 1–1.5M characters in total. Chirp 3 HD is about $30 per million characters (Standard and Neural2 tiers are cheaper or have free tiers), so roughly $0–50 one-time, or covered by Google's new-account credit. Clips are mono MP3 around 32 kbps, about 200 MB total, downloaded per section for offline use. Kids' voices use a pitch-raised adult voice, which the test user will judge.

---

## 8. The antagonistic test user: **Inés Moreau-Guzmán**

**Persona:** 41. Born in Guadalajara, raised in Lyon from age 9, so she's fluent in Mexican Spanish and French and knows the Spain and Québec varieties well. A certified **DELE and DELF examiner** who teaches adult ELE/FLE classes. She kept a 1,400-day Duolingo streak through the tree era and **quit on purpose after the path redesign**, and now writes a cranky newsletter reviewing language apps. Her default assumption is that **every level is broken until proven otherwise**.

**Defined as:** a Claude Code subagent (`.claude/agents/ines-antagonist.md`) with the persona, the rubric, the rules of antagonism and the output schema. It runs the playtest tools through Bash, reads the screenshots and transcripts, and writes reports.

**Snapshots:**
- one per skill (`es-s2u05`, 96 in total)
- one per checkpoint (`es-cp2`, 8)
- onboarding and placement (`es-entry`, `fr-entry`)

`simulate.ts` builds each snapshot's learner state by "playing" every earlier lesson over simulated days with a realistic error model. That gives honest FSRS state, cracks and streaks. `snapshot.ts` loads the state in Chromium and screenshots the tree, Tips, one lesson at **each crown level L0–L5**, the lesson-complete screen, a story, practice, the Words list and the shop. It also dumps a full JSON transcript: prompts, options, accepted answers, audio refs, KCs.

**Per snapshot, three passes:**
1. **Learner at that level:** plays lessons through `playtest cli step --answer …` with knowledge limited to that point. She makes typical English-speaker errors at about 20% (gender, ser/estar, false friends, missing accents, pronoun order). She submits **at least 10 valid alternative answers** per lesson to test acceptance and **at least 3 exploits** (XP farming, skipping, gaming timed practice). She also logs fatigue (repeats per KC) and confusion.
2. **Examiner audit** of the whole transcript and the Tips: correctness, naturalness, register and region labels, translation accuracy, KC tested before it was taught, difficulty creep, and audio checks (file present, duration plausible; optional Google speech-to-text round trip).
3. **Product critic** from the screenshots: feel and polish, faithfulness to old Duolingo, clarity, and **any manipulative pattern, which is automatically a blocker**.

**Antagonism rules:**
- at least one finding per rubric dimension, or an argued "none"
- no praise without evidence
- name the top 3 "would make me quit" issues
- every finding comes with a concrete fix
- answer "would I open the app tomorrow, and why?"
- compare against her earlier report on the same snapshot to call out regressions

**Report** (`playtests/reports/{lang}/{snapshot}.md`): findings with severity (blocker, major, minor, nit), category, evidence (exercise ID and screenshot), and fix. Scores 1–5 on: **linguistic accuracy, answer acceptance, difficulty fit (i+1), sequencing, variety and fatigue, audio, feel, old-Duo fidelity, respect (no manipulation), clarity**. Accepted and rejected answer cases from her runs become **Vitest regression fixtures**.

**Gate:** a section ships only when accuracy and acceptance score ≥4, no blocker or major finding is open, the overall score is ≥3.5, and a re-run confirms the fixes.

---

## 9. Milestones

This is a multi-session build. Writing the content is the bulk of the work. I'll commit and push after every skill.

- **M0, foundations:** repo scaffold; content schemas; inventories; lemma lists built from the sources; cast files; `docs/design.md`.
- **M1, vertical slice:**
  - engine, grader and FSRS; tree, lesson, complete and Tips screens; XP, streak, coins and level
  - about 10 exercise types; 2 skills and 1 story per language with real audio
  - the playtest harness and Inés
  - **the first antagonist runs, then iterate on feel until the "feel" and "acceptance" scores are ≥4**
- **M2, Section 1 for both languages:** remaining exercise types, practice hub, Words list, Stories tab, checkpoint 1. Inés runs every skill.
- **M3 to M5, Sections 2 to 4:** same loop. Placement test, bonus skills, grammar map, podcasts, commute mode.
- **M6, polish:** offline packs, accessibility (screen reader labels, reduced motion), GitHub Pages deploy.

**Needed from you during execution:**
1. An empty GitHub repo for me to push to (I'll attach it with add_repo before the first push).
2. A Google Cloud TTS API key, which I'll ask for through the secure credential form, never in chat.
3. A sign-off on the app name.

---

## 10. Verification

- **Unit tests (Vitest):**
  - grader accept and reject suites per language, including the fixtures from Inés's runs
  - expansion syntax and typo-vs-real-form protection
  - FSRS rating mapping
  - XP, streak, freeze and wager logic, time-traveled across day boundaries and time zones
  - lesson-generator invariants: no untaught KC, review share 20–25%, mistakes re-queued
- **`pnpm content:check`:** schema, lemma coverage and recycling, hunspell and LanguageTool on every sentence, every item has audio and a speaker, Tips present for every skill.
- **Playwright end-to-end:** a keyboard-only lesson; a mobile viewport; the streak across simulated days; offline after a section pack downloads; the install manifest; an export/import round trip.
- **Playtests:** `pnpm playtest:snapshot es s1u03`, then an Inés report, then `pnpm playtest:gate es s1` to check the section's scores and open issues.
- **Manual:** you try the deployed URL on your phone and spot-check a sample of audio for each character.

## Research sources
- Duolingo, path redesign: https://blog.duolingo.com/new-duolingo-home-screen-design ; HLR: https://blog.duolingo.com/how-we-learn-how-you-learn , https://preview.aclanthology.org/fix_video/P16-1174.pdf
- Path and Energy criticism: https://duoplanet.com/duolingo-new-learning-path-review/ , https://cherishstudy.com/duolingos-new-learning-path/ , https://toptechguides.com/duolingo-energy-update-backlash/ , https://techcrunch.com/2025/04/30/duolingo-launches-148-courses-created-with-ai-after-sharing-plans-to-replace-contractors-with-ai
- Crowns (2018): https://techcrunch.com/2018/04/09/duolingo-adds-new-language-exercises-and-revamps-its-leveling-system ; lingots and shop: https://happilyevertravels.com/duolingo-gems-lingots/
- FSRS benchmark: https://expertium.github.io/Benchmark.html
- PCIC: https://cvc.cervantes.es/ensenanza/biblioteca_Ele/plan_curricular/indice.htm ; FEI CECRL inventory: https://france-education-international.fr/document/cecrl
- Frequency data: https://github.com/hermitdave/FrequencyWords ; vocabulary size: https://www.enl.auth.gr/gala/14th/Papers/English%20papers/Milton&Alexiou.pdf
- Input-hours roadmap: https://fluentu.com/blog/reviews/dreaming-spanish ; Clozemaster and Busuu: https://www.clozemaster.com/blog/clozemaster-vs-busuu/
- Google TTS pricing: https://cloud.google.com/text-to-speech/pricing ; LLM persona usability testing: https://arxiv.org/abs/2504.09407
