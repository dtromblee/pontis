# Pontis

A Spanish and French course from mid-beginner (A2) to advanced intermediate (B1+/B2), built on what tree-era Duolingo
did well:
- a skill tree you choose your way through, with crown levels and test-outs
- Tips & notes
- typed answers with generous, rule-based grading
- an honest FSRS memory model per word and grammar point
- no ads, no hearts or energy gating, nothing for sale

An installable offline web app (React + TypeScript PWA). Progress is stored locally (IndexedDB) and can be exported or
imported as JSON. There is no backend and no live AI: all content is written by hand and graded by rules.

- Design and full plan: [`docs/design.md`](docs/design.md)
- Beta tester guide: [`docs/beta.md`](docs/beta.md)
- Latest antagonist review: [`playtests/reports/beta-review.md`](playtests/reports/beta-review.md)

## Develop

```sh
pnpm install
pnpm content:build        # content/*.yaml → app/public/content/*.json (fails on any content error)
pnpm dev                  # http://localhost:5173
```

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests: grader, FSRS, lesson generator, gamification, planning |
| `pnpm playtest:answers` | Answer cases in `playtests/regressions/` through the real grader |
| `pnpm playtest:simulate es --errors 0.2` | Headless learner plays every skill from test-out to mastery. Writes `playtests/out/state-es.json`, which you can import in Settings to get an advanced profile |
| `pnpm e2e` | Real-browser run on a playtest build: lessons, practice, stories, phone layout, backups. Screenshots in `playtests/out/e2e/` (needs Playwright and Chromium, and the simulate state files) |
| `pnpm build` | Production build into `dist/` |

## Content

- `content/skills/<lang>/*.yaml`: Tips (markdown), sentences, accepted-answer patterns (`(optional)`, `{a|b}`,
  `[a|b]`), "why" notes, speakers.
- `content/stories/<lang>/*.yaml`: voiced stories with inline challenges.
- `content/lexicon/<lang>/`: lemma lists built from frequency data (see `docs/data-sources.md`).
- `content/cast/<lang>.yaml`: the characters.

## Deploy

On each push to `main`, `.github/workflows/deploy.yml` runs the checks and publishes to GitHub Pages. In the repo
settings, set **Pages → Source: GitHub Actions** once.

## Licence

Three parts, each under its own terms (see [`LICENSE`](LICENSE)):

- **Software** (`app/src/`, `tools/`, build config): MIT.
- **Course content** (sentences, Tips, stories, characters, curriculum; `content/skills|stories|cast|curriculum`, `docs/`, `playtests/`): all rights reserved. You may read it and study with it, but not republish or adapt it.
- **Word lists** (`content/lexicon/`): CC-BY-SA 4.0, derived from the open sources credited in [`docs/data-sources.md`](docs/data-sources.md).
