# Inés review: beta snapshot (Section 1, units 1–2, both languages)

Reviewer persona: `.claude/agents/ines-antagonist.md`. Inputs:
- `pnpm playtest:simulate` (es and fr, 20% error model, seed 7): ~1,180 exercises each, test-out through mastery
- `pnpm e2e` screenshots
- Tips and stories
- 85 hand-written answer cases (`playtests/regressions/`), run with `pnpm playtest:answers`

## Findings

| # | Severity | Category | Evidence | Fix | Status |
|---|---|---|---|---|---|
| 1 | major | acceptance | Into-Spanish items accepted only the authored wording: *deliciosa* for *rica*, *sé cómo hacer*, *sobre la mesa*, *ducha* for *regadera*, *estoy calentando*, *me quedo dormido*, *ratito*, *abuelita* were all rejected | Widened `acceptT` on those items. Cases kept as regressions | fixed |
| 2 | major | acceptance | French dropped-*ne* negation (*Je sais pas*) was rejected, though Théo speaks exactly like this | Grader accepts a dropped *ne* before pas/jamais/rien/plus/personne/aucun, and shows the written form as the solution. Unit-tested | fixed |
| 3 | major | feel / honesty | A wrong typed answer (pure garbage) got the header **"Casi."** / **"Presque."** ("almost") (`es-practice-transform-wrong.png`) | Neutral, kind lines instead: *No pasa nada. / ¡Ánimo! / Pas grave. / Courage !* | fixed |
| 4 | minor | acceptance | *encore* vs *toujours* for "still" | Both accepted on the flagged item. A wider sweep is a beta task | partly |
| 5 | minor | content | Select-meaning distractors are sometimes too easy (`phone-lesson.png`: "Hello! Where are you from?" against a sentence about Saturdays) | Prefer distractors that share words with the prompt (generator change) | open |
| 6 | minor | audio | No recorded voices yet: the browser's built-in voices are used. They vary a lot by device, and the kid characters' pitch shift sounds odd on some | Generate Google neural voices (`tools/audio`) once the API key is provided | open |
| 7 | nit | product | The streak-reset notice after an import of an old backup reads correctly and isn't guilt-tripping | none | ok |
| 8 | nit | accents | *ou/où* and *a/à* get the accent nudge, not a fail. That's a deliberate choice (same sound), consistent with Spanish *tilde diacrítica*. **Strict accents** turns it into an error | none | by design |

**Would I open it tomorrow?** Yes, for the honest counters, the free choice in the tree, and the Tips, which are better
than old Duolingo's. I'd stop after a week if typed answers keep getting rejected, so finding 1 is a standing job. Every
beta "should be accepted" report should become a case in `playtests/regressions/`.

## Scores (1–5)

| Dimension | Score | Dimension | Score |
|---|---|---|---|
| linguistic accuracy | 4 | audio | 2 (system voices only) |
| answer acceptance | 4 (after fixes) | feel | 4 |
| difficulty fit | 4 | old-Duo fidelity | 4 |
| sequencing | 4 | respect (no manipulation) | 5 |
| variety and fatigue | 4 | clarity | 4 |

Mean 3.9. **Gate: passes for a closed beta of Section 1, units 1–2.** Audio is the weakest area.
