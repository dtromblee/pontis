/**
 * End-to-end checks in a real browser against the production build
 * (`vite preview`). Plays lessons and a story through the UI the way a
 * learner would, keyboard-first, and saves screenshots for review.
 *
 *   pnpm e2e        (builds a playtest build, starts and stops its own preview server)
 *   E2E_URL=http://localhost:5173 pnpm e2e   (against a running dev server)
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright';

const ROOT = path.resolve(import.meta.dirname, '../..');
const OUT = path.join(ROOT, 'playtests/out/e2e');
const require = createRequire(import.meta.url);
function loadPlaywright(): typeof import('playwright') {
  for (const p of ['playwright', '/opt/node-tools/node_modules/playwright']) {
    try { return require(p) as typeof import('playwright'); } catch { /* next */ }
  }
  throw new Error('Playwright is not available. Install it, or run where it is preinstalled.');
}

interface Ex { kind: string; id: string; pairs?: { t: string; en: string }[] }
interface Hook { ex: Ex; answer: { kind: string; index?: number; indices?: number[]; text?: string }; checked: { correct: boolean; best?: string } | null; status?: string }

const failures: string[] = [];
const fail = (m: string) => { failures.push(m); console.log(`  ✗ ${m}`); };
const ok = (m: string) => console.log(`  ✓ ${m}`);

async function newPage(browser: Browser, opts: Parameters<Browser['newContext']>[0] = {}): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => fail(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) fail(`console error: ${m.text()}`); });
  return { ctx, page };
}

async function onboard(page: Page, base: string, lang: 'es' | 'fr') {
  await page.goto(base);
  await page.getByText('What do you want to learn?').waitFor();
  await page.getByRole('button', { name: lang === 'es' ? /Spanish/ : /French/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: /Regular/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Start learning' }).click();
  await page.locator('.node').first().waitFor();
}

/** Answers the current exercise through the UI (keyboard where the app supports it). Returns false when the lesson is over. */
async function answerOne(page: Page, shots: Set<string>, tag: string, wrong = false): Promise<boolean> {
  if (await page.locator('.complete h1').count()) return false;
  const st = await page.evaluate(() => (window as unknown as { __pontisLesson?: Hook }).__pontisLesson ?? null) as Hook | null;
  if (!st) { await page.waitForTimeout(150); return true; }
  const { ex, answer } = st;
  const shoot = async (suffix: string) => {
    const key = `${tag}-${ex.kind}-${suffix}`;
    if (shots.has(key)) return;
    shots.add(key);
    await page.screenshot({ path: path.join(OUT, `${key}.png`) });
  };
  await shoot('a');
  if (ex.kind === 'intro') { await page.keyboard.press('Enter'); await page.waitForTimeout(120); return true; }
  if (ex.kind === 'match') {
    for (const p of ex.pairs ?? []) {
      await page.locator('.match .col').nth(0).getByRole('button', { name: p.t, exact: false }).first().click();
      await page.locator('.match .col').nth(1).getByRole('button', { name: p.en, exact: false }).first().click();
    }
    await page.waitForTimeout(700);
    return true;
  }
  if (wrong) {
    if (answer.kind === 'choice') await page.keyboard.press(String(((answer.index ?? 0) + 1) % 3 + 1));
    else if (answer.kind === 'multi') await page.keyboard.press('1');
    else await fillText(page, ex.kind, 'xyz qqq');
  } else if (answer.kind === 'choice') await page.keyboard.press(String((answer.index ?? 0) + 1));
  else if (answer.kind === 'multi') for (const i of answer.indices ?? []) await page.keyboard.press(String(i + 1));
  else if (answer.kind === 'text') await fillText(page, ex.kind, answer.text ?? '');
  await page.waitForTimeout(80);
  await shoot('b');
  await page.keyboard.press('Enter'); // check
  await page.waitForTimeout(150);
  const after = await page.evaluate(() => (window as unknown as { __pontisLesson?: Hook }).__pontisLesson ?? null) as Hook | null;
  if (!wrong && after?.checked && !after.checked.correct) fail(`${tag}: correct answer marked wrong (${ex.id}: ${JSON.stringify(answer)} → ${after.checked.best})`);
  if (wrong && after?.checked?.correct) fail(`${tag}: wrong answer accepted (${ex.id})`);
  await shoot(wrong ? 'wrong' : 'c');
  await page.keyboard.press('Enter'); // continue
  await page.waitForTimeout(150);
  return true;
}

async function fillText(page: Page, kind: string, text: string) {
  if (kind === 'bank') {
    await page.getByRole('button', { name: 'Use keyboard' }).click();
    await page.locator('textarea').fill(text);
  } else if (kind === 'listen-tap') {
    const words = text.replace(/[¿¡.,!?;:«»]/g, ' ').split(/\s+/).filter(Boolean);
    for (const w of words) {
      const tiles = page.locator('.tiles .tile:not([disabled])');
      const n = await tiles.count();
      let hit = false;
      for (let i = 0; i < n; i++) {
        const t = tiles.nth(i);
        if (((await t.textContent()) ?? '').trim().toLowerCase() === w.toLowerCase()) { await t.click(); hit = true; break; }
      }
      if (!hit && !/^xyz|qqq$/.test(w)) fail(`listen-tap: no tile "${w}"`);
      if (!hit) { await tiles.first().click(); }
    }
  } else if (kind === 'cloze-type') await page.locator('.inline-input').fill(text);
  else await page.locator('textarea').fill(text);
}

async function playLesson(page: Page, tag: string, shots: Set<string>, opts: { wrongEvery?: number } = {}) {
  let n = 0;
  for (let guard = 0; guard < 120; guard++) {
    const wrong = !!opts.wrongEvery && n > 0 && n % opts.wrongEvery === 0;
    if (!(await answerOne(page, shots, tag, wrong))) break;
    n++;
  }
  try {
    await page.locator('.complete h1').waitFor({ timeout: 10000 });
  } catch (e) {
    await page.screenshot({ path: path.join(OUT, `${tag}-STUCK.png`) });
    const st = await page.evaluate(() => (window as unknown as { __pontisLesson?: Hook }).__pontisLesson ?? null);
    console.log('  stuck state:', JSON.stringify(st)?.slice(0, 800));
    throw e;
  }
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, `${tag}-complete.png`) });
  return n;
}

async function noHorizontalScroll(page: Page, where: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (over > 2) fail(`${where}: page scrolls sideways by ${over}px on this screen`);
}

async function run(base: string) {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const pw = loadPlaywright();
  const browser = await pw.chromium.launch();
  const shots = new Set<string>();

  console.log('1. Spanish: onboarding and a first lesson, keyboard only, with some mistakes');
  {
    const { ctx, page } = await newPage(browser);
    await onboard(page, base, 'es');
    await page.screenshot({ path: path.join(OUT, 'es-tree-new.png'), fullPage: true });
    await page.locator('.node').first().click();
    await page.locator('.sheet .btn.primary').click();
    const n = await playLesson(page, 'es-learn', shots, { wrongEvery: 6 });
    ok(`played ${n} exercises`);
    const crowns = await page.getByText(/Total XP/).count();
    if (!crowns) fail('lesson complete screen missing'); else ok('lesson complete screen');
    await page.keyboard.press('Enter');
    await page.locator('.node').first().waitFor();
    const ring = await page.locator('.node .ring').count();
    if (!ring) fail('tree shows no lesson progress after a lesson'); else ok('tree shows progress');
    // reload: progress persists in IndexedDB
    await page.reload();
    await page.locator('.node .ring').first().waitFor({ timeout: 5000 }).then(() => ok('progress survives a reload'), () => fail('progress lost on reload'));
    await ctx.close();
  }

  console.log('2. Imported advanced learner: crowns on the tree, a practice lesson with production exercises, stories');
  for (const lang of ['es', 'fr'] as const) {
    const state = path.join(ROOT, `playtests/out/state-${lang}.json`);
    if (!fs.existsSync(state)) { fail(`missing ${state}; run pnpm playtest:simulate first`); continue; }
    const { ctx, page } = await newPage(browser);
    await onboard(page, base, lang);
    await page.goto(`${base}#/settings`);
    page.once('dialog', (d) => void d.accept());
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Import backup' }).click()]);
    await chooser.setFiles(state);
    await page.waitForEvent('load');
    await page.goto(`${base}#/`);
    await page.locator('.node .crown, .node .disc.gold').first().waitFor({ timeout: 8000 }).then(() => ok(`${lang}: import restored crowns`), () => fail(`${lang}: import did not restore crowns`));
    await page.screenshot({ path: path.join(OUT, `${lang}-tree-advanced.png`), fullPage: true });
    await page.locator('.node').first().click();
    await page.getByRole('button', { name: /Practice/ }).first().click();
    const n = await playLesson(page, `${lang}-practice`, shots, { wrongEvery: 5 });
    ok(`${lang}: practice lesson, ${n} exercises`);
    await page.keyboard.press('Enter');
    // tips
    await page.goto(`${base}#/tips/${lang}-s1u02`);
    await page.locator('.md h2, .md h3').first().waitFor().then(() => ok(`${lang}: tips render`), () => fail(`${lang}: tips did not render`));
    if (await page.locator('.md table').count() === 0) fail(`${lang}: tips have no tables`);
    await page.screenshot({ path: path.join(OUT, `${lang}-tips.png`), fullPage: true });
    // story
    await page.goto(`${base}#/stories`);
    await page.locator('.story-card:not([disabled])').first().click();
    await playStory(page, lang);
    await ctx.close();
  }

  console.log('3. Phone screen: tree, lesson and story fit without sideways scrolling');
  {
    const { ctx, page } = await newPage(browser, { ...pw.devices['iPhone 13'] });
    await onboard(page, base, 'fr');
    await noHorizontalScroll(page, 'tree');
    await page.screenshot({ path: path.join(OUT, 'phone-tree.png') });
    await page.locator('.node').first().click();
    await page.screenshot({ path: path.join(OUT, 'phone-sheet.png') });
    await page.locator('.sheet .btn.primary').click();
    for (let i = 0; i < 8; i++) {
      await answerOne(page, shots, 'phone', false);
      await noHorizontalScroll(page, `lesson step ${i}`);
    }
    await page.screenshot({ path: path.join(OUT, 'phone-lesson.png') });
    ok('phone layout checked');
    await ctx.close();
  }

  console.log('4. Export, erase, import round trip');
  {
    const { ctx, page } = await newPage(browser, { acceptDownloads: true });
    await onboard(page, base, 'es');
    await page.goto(`${base}#/settings`);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()]);
    const file = path.join(OUT, 'roundtrip.json');
    await dl.saveAs(file);
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { app?: string; state?: { profile?: { onboarded?: boolean } } };
    if (data.app !== 'pontis' || !data.state?.profile?.onboarded) fail('export file is malformed'); else ok('export file written');
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Erase everything' }).click();
    await page.waitForEvent('load');
    await page.getByText('What do you want to learn?').waitFor().then(() => ok('erase returns to onboarding'), () => fail('erase did not reset'));
    await ctx.close();
  }

  await browser.close();
}

async function playStory(page: Page, lang: string) {
  for (let guard = 0; guard < 80; guard++) {
    if (await page.getByText('Story complete!').count()) break;
    const challenge = page.locator('.story-challenge').last();
    const blocked = await page.locator('.story-foot .btn.primary[disabled]').count();
    if (blocked && await challenge.count()) {
      // mcq / what-next: try options until one sticks
      const opts = challenge.locator('.choice:not([disabled])');
      if (await challenge.locator('.match').count()) {
        const left = challenge.locator('.match .col').nth(0).locator('button');
        const right = challenge.locator('.match .col').nth(1).locator('button');
        const n = await left.count();
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            if (await left.nth(i).isDisabled()) break;
            await left.nth(i).click();
            if (await right.nth(j).isDisabled()) continue;
            await right.nth(j).click();
            await page.waitForTimeout(60);
          }
        }
      } else if (await challenge.locator('.tiles').count()) {
        const tiles = challenge.locator('.tile');
        for (let k = 0; k < 6 && await page.locator('.story-foot .btn.primary[disabled]').count(); k++) {
          const n = await tiles.count();
          for (let i = 0; i < n; i++) { if (!(await tiles.nth(i).isDisabled())) await tiles.nth(i).click(); }
        }
      } else {
        const n = await opts.count();
        for (let i = 0; i < n && await page.locator('.story-foot .btn.primary[disabled]').count(); i++) await challenge.locator('.choice:not([disabled])').first().click();
      }
      await page.waitForTimeout(100);
      if (await page.locator('.story-foot .btn.primary[disabled]').count()) { fail(`${lang}: stuck on a story challenge`); break; }
    }
    await page.locator('.story-foot .btn.primary').click();
    await page.waitForTimeout(120);
  }
  await page.getByText('Story complete!').waitFor({ timeout: 5000 }).then(() => ok(`${lang}: story completed`), () => fail(`${lang}: story did not complete`));
  await page.screenshot({ path: path.join(OUT, `${lang}-story-complete.png`) });
}

async function main() {
  let server: ChildProcess | null = null;
  let base = process.env.E2E_URL;
  if (!base) {
    const port = 4319;
    server = spawn(path.join(ROOT, 'node_modules/.bin/vite'), ['preview', '--config', 'app/vite.config.ts', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, PONTIS_OUT: 'dist-playtest' }, detached: true });
    base = `http://localhost:${port}/`;
    for (let i = 0; i < 50; i++) { try { if ((await fetch(base)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 200)); }
  }
  try { await run(base); } finally { if (server?.pid) { try { process.kill(-server.pid, 'SIGTERM'); } catch { server.kill(); } } }
  console.log(failures.length ? `\n${failures.length} failure(s)` : '\nAll end-to-end checks passed');
  process.exitCode = failures.length ? 1 : 0;
}

void main();
