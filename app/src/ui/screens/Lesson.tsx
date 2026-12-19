import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CompiledSkill } from '../../content/schema';
import { generateLesson, type LessonKind, type LessonRequest } from '../../engine/lesson';
import { answer as answerSession, current, progress, startSession, type Session } from '../../engine/session';
import { answerLang, answerPieces, canonicalResponse, checkAnswer, isListening, nearMiss, sameAnswer, type CheckResult, type Exercise, type NearMiss, type NearMissKind, type Response } from '../../engine/exercises';
import { compileAnswers } from '../../engine/grader';
import { completeLesson, type CompleteOutput } from '../../engine/complete';
import { nextLesson, practiceLesson, testOutLesson, type LessonPlan } from '../../engine/plan';
import { hashSeed } from '../../engine/rng';
import { freshness } from '../../engine/srs';
import { skillProgress } from '../../engine/types';
import { useApp, useLp } from '../data/store';
import { loadSkill, loadStartedSkills } from '../data/content';
import { addReport } from '../data/db';
import { now, today } from '../data/clock';
import { go, type Route } from '../router';
import { ExerciseView } from '../exercises/ExerciseView';
import type { ExEnv } from '../exercises/common';
import { speak, stopAudio } from '../audio/voice';
import { sfx, buzz } from '../audio/sfx';
import { CompleteScreen } from './Complete';

const PRAISE = {
  es: ['¡Muy bien!', '¡Eso!', '¡Perfecto!', '¡Excelente!', '¡Así se dice!', '¡Bien hecho!'],
  fr: ['Très bien !', 'Parfait !', 'Bravo !', 'C’est ça !', 'Impeccable !', 'Bien joué !']
};
const SOFT = { es: ['No pasa nada.', 'Otra vez al rato.', '¡Ánimo!'], fr: ['Pas grave.', 'On y reviendra.', 'Courage !'] };

interface Loaded { session: Session; skill?: CompiledSkill; plan: LessonPlan | null }

export function LessonScreen({ route }: { route: Route }) {
  const { ctx, profile, progress: allProgress, commit, updateSettings, showToast } = useApp();
  const lp = useLp();
  const lang = profile.activeLang;
  const kindParam = route.parts[1] ?? '';
  const mode = route.query.get('mode') ?? 'next';

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [resp, setRespState] = useState<Response | null>(null);
  const respRef = useRef<Response | null>(null);
  const setResp = useCallback((r: Response | null) => { respRef.current = r; setRespState(r); }, []);
  const [checked, setChecked] = useState<{ result: CheckResult; next: Session; ex: Exercise; given?: string } | null>(null);
  const [done, setDone] = useState<CompleteOutput | null>(null);
  const hinted = useRef(false);
  const shownAt = useRef(now());
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [reported, setReported] = useState(false);
  // "almost there": one more try on a close typed answer before it counts
  const [almost, setAlmost] = useState<NearMiss | null>(null);
  const almostUsed = useRef(false);

  /* build the lesson once */
  useEffect(() => {
    if (!ctx) return;
    let cancelled = false;
    (async () => {
      try {
        const startedIds = Object.entries(lp.skills).filter(([, s]) => s.level > 0 || s.lessonsDone > 0).map(([id]) => id);
        const reviewSkills = await loadStartedSkills(lang, startedIds);
        let req: LessonRequest;
        let skill: CompiledSkill | undefined;
        let plan: LessonPlan | null = null;
        const base = { lang, lp, lexicon: ctx.lexicon, now: now(), reviewSkills, properNouns: ctx.properNouns, listenOff: profile.settings.listenOffUntil > now(), recentAccuracy: recentAccuracy() };
        if (kindParam === 'review' || kindParam === 'mistakes') {
          const kind: LessonKind = kindParam;
          req = { ...base, kind, level: 2, seed: hashSeed(kind, now()), mistakeIds: lp.mistakes };
        } else {
          skill = await loadSkill(lang, kindParam);
          const sp = skillProgress(lp, skill.id);
          plan = mode === 'practice' ? practiceLesson(sp, skill.batches) : mode === 'testout' ? testOutLesson(skill.batches) : nextLesson(sp, skill.batches);
          req = { ...base, kind: plan.kind, skill, level: plan.level, batch: plan.batch, batchesIntroduced: plan.batchesIntroduced, seed: hashSeed(skill.id, plan.kind, plan.level, sp.lessonsDone, now()) };
        }
        const lesson = generateLesson(req);
        if (!lesson.exercises.length) throw new Error(kindParam === 'mistakes' ? 'No mistakes to practice right now. Nice.' : 'Nothing is due for review yet. Come back after a day or two, or level up a skill.');
        const s = startSession(lesson, now(), { hardcore: profile.settings.hardcore });
        if (!cancelled) { setLoaded({ session: s, skill, plan }); setSession(s); shownAt.current = now(); }
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { cancelled = true; stopAudio(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, kindParam, mode]);

  function recentAccuracy(): number | undefined {
    return undefined; // rolling accuracy is tracked from M2's lesson history
  }

  const ex = session ? current(session) : null;
  const shown = checked?.ex ?? ex;

  const fresh = useCallback((kc: string) => {
    const st = lp.kcs[kc];
    return !st || st.card.reps === 0 || freshness(st.card, now()) < 0.9;
  }, [lp]);

  const finish = useCallback((s: Session) => {
    if (!loaded) return;
    const out = completeLesson({ profile: useApp.getState().profile, lp: useApp.getState().progress[lang], session: s, skill: loaded.skill, now: now(), today: today() });
    commit(out.profile, out.lp);
    if (out.summary.levelAfter > out.summary.levelBefore || out.summary.mastered) sfx.crown(); else if (s.status !== 'failed') sfx.complete();
    setDone(out);
  }, [loaded, lang, commit]);

  const check = useCallback(() => {
    const resp = respRef.current;
    if (!session || !ex || checked || !resp || !ctx) return;
    const ms = now() - shownAt.current;
    const cctx = { lang, realWords: ctx.realWords, strictAccents: profile.settings.strictAccents };
    if (resp.kind === 'text' && !almostUsed.current && resp.text.trim()) {
      const nm = nearMiss(ex, checkAnswer(ex, resp, cctx));
      if (nm) { almostUsed.current = true; setAlmost(nm); sfx.typo(); buzz(12); return; }
    }
    // a fix after "almost there" still counts, but rates as a hard recall
    const { session: next, result } = answerSession(session, resp, cctx, { hinted: hinted.current || almostUsed.current, ms });
    setAlmost(null);
    if (ex.kind === 'intro') { advance(next); return; }
    if (ex.kind === 'match') { advance(next); return; }
    const given = resp.kind === 'text' ? resp.text : undefined;
    setChecked({ result, next, ex, given });
    if (result.correct) {
      if (result.verdict === 'typo' || result.verdict === 'accent') sfx.typo(); else sfx.correct();
      buzz(12);
      // say the target sentence after a correct answer, as old Duolingo did
      const say = speakAfter(ex);
      if (say) void speak({ ...say, lang });
    } else {
      sfx.wrong();
      buzz([30, 40, 30]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, ex, checked, ctx, lang, profile.settings.strictAccents]);

  const advance = useCallback((next: Session) => {
    setChecked(null);
    setResp(null);
    setReported(false);
    setAlmost(null);
    almostUsed.current = false;
    hinted.current = false;
    shownAt.current = now();
    setSession(next);
    if (next.status !== 'active') finish(next);
  }, [finish]);

  const onContinue = useCallback(() => { if (checked) advance(checked.next); }, [checked, advance]);
  const submitNow = useCallback(() => { if (checked) onContinue(); else check(); }, [checked, onContinue, check]);
  // exercises call submit from timers and key handlers: always run the latest version
  const submitRef = useRef(submitNow);
  submitRef.current = submitNow;
  const submit = useCallback(() => submitRef.current(), []);

  const skip = () => {
    if (!ex || checked) return;
    const r: Response = ex.kind === 'mark-all' ? { kind: 'multi', indices: [] } : 'options' in ex || ex.kind === 'spot-error' ? { kind: 'choice', index: -1 } : { kind: 'text', text: '' };
    setResp(r);
    // check on the next tick with the skip response
    setTimeout(() => {
      if (!session || !ctx) return;
      const { session: next, result } = answerSession(session, r, { lang, realWords: ctx.realWords, strictAccents: profile.settings.strictAccents }, { hinted: true, ms: now() - shownAt.current });
      setChecked({ result, next, ex });
      sfx.wrong();
    }, 0);
  };

  const cantListen = () => {
    if (!session || !ctx || !ex || checked) return;
    updateSettings({ listenOffUntil: now() + 3600_000 });
    const { session: next } = answerSession(session, { kind: 'skip', reason: 'cant-listen' }, { lang });
    showToast('Listening exercises are off for an hour.');
    advance(next);
  };

  /* global keys: Enter checks/continues; Escape asks to quit */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === 'Enter' && !(t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT'))) {
        if (t?.tagName === 'BUTTON' && !checked && !(t.closest('.lesson-foot'))) return; // let focused option buttons work
        e.preventDefault();
        submit();
      }
      if (e.key === 'Escape') setConfirmQuit(true);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [submit, checked]);

  // playtest/dev builds: expose the current exercise and an accepted answer to automation
  useEffect(() => {
    if (!import.meta.env.DEV && !import.meta.env.VITE_PLAYTEST) return;
    (window as unknown as Record<string, unknown>).__pontisLesson = shown ? { ex: shown, answer: canonicalResponse(shown), checked: checked ? { correct: checked.result.correct, verdict: checked.result.verdict, best: checked.result.best } : null, status: session?.status, almost: almost?.kind ?? null } : null;
  }, [shown, checked, session, almost]);

  const env: ExEnv | null = useMemo(() => ctx && shown ? ({
    lang, cast: ctx.course.cast, locked: !!checked, result: checked?.result ?? null,
    hintMode: shown.hints, fresh, onHint: () => { hinted.current = true; }, submit,
    autoplay: profile.settings.listenOffUntil <= now() || !isListening(shown),
    smart: { on: profile.settings.smartTyping !== false, accents: profile.settings.strictAccents ? undefined : ctx.accents }
  }) : null, [ctx, shown, checked, lang, fresh, submit, profile.settings.listenOffUntil, profile.settings.smartTyping, profile.settings.strictAccents]);

  if (err) {
    return (
      <div className="complete">
        <p style={{ fontSize: '2.5rem' }} aria-hidden>🌱</p>
        <p>{err}</p>
        <button className="btn primary" onClick={() => go('/')}>Back to the tree</button>
      </div>
    );
  }
  if (done && loaded) return <CompleteScreen out={done} session={session!} skillTitle={loaded.skill?.title} lang={lang} onDone={() => go(loaded.skill ? '/' : '/practice')} />;
  if (!session || !shown || !env) return <div className="complete muted" aria-busy>Building your lesson…</div>;

  const pct = progress(checked?.next ?? session) * 100;
  const footClass = checked ? (checked.result.correct ? 'ok' : 'bad') : almost ? 'almost' : '';
  const listening = isListening(shown);

  return (
    <div className="lesson">
      <div className="lesson-top">
        <button className="icon-btn" onClick={() => setConfirmQuit(true)} aria-label="Quit lesson">✕</button>
        <div className={`progress${session.combo >= 5 ? ' combo' : ''}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(2, pct)}%` }} /></div>
        {session.hearts != null && <span className="hearts" aria-label={`${session.hearts} hearts left`}>♥ {checked?.next.hearts ?? session.hearts}</span>}
      </div>
      <div className="lesson-body" key={shown.id}>
        <ExerciseView ex={shown} env={env} onChange={setResp} />
      </div>
      <div className={`lesson-foot ${footClass}`}>
        <div className="inner">
          {checked ? (
            <>
              <Feedback checked={checked} lang={lang} reported={reported} onReport={async () => {
                await addReport({ createdAt: now(), lang, source: checked.ex.source, kind: checked.ex.kind, prompt: promptOf(checked.ex), given: checked.given ?? '', expected: checked.result.best });
                setReported(true);
                showToast('Thanks — saved. Reports are listed in Settings and included in exports.');
              }} />
              <button className={`btn ${checked.result.correct ? 'ok' : 'bad'}`} onClick={onContinue} autoFocus>Continue</button>
            </>
          ) : almost ? (
            <>
              <div className="feedback" role="status" aria-live="polite">
                <div className="head"><span aria-hidden>↻</span>{ALMOST_HEAD[lang]}</div>
                <div className="sol">{ALMOST_MSG[almost.kind]}</div>
                {almost.kind !== 'order' && <div className="sol small"><span className="muted">Your answer: </span><Pieces pieces={almost.pieces} lang={lang} /></div>}
              </div>
              <button className="btn" onClick={() => { almostUsed.current = true; check(); }}>Show answer</button>
              <button className="btn primary" disabled={!resp} onClick={check}>Check again</button>
            </>
          ) : (
            <>
              {shown.kind !== 'intro' && shown.kind !== 'match' && (
                listening && loaded?.session.lesson.requeue
                  ? <button className="btn ghost" onClick={cantListen}>Can’t listen now</button>
                  : <button className="btn" onClick={skip}>Skip</button>
              )}
              <span className="spacer" />
              {shown.kind !== 'match' && (
                <button className="btn primary" disabled={!resp} onClick={check}>{shown.kind === 'intro' ? 'Continue' : 'Check'}</button>
              )}
            </>
          )}
        </div>
      </div>
      {confirmQuit && (
        <div className="sheet-backdrop" onClick={() => setConfirmQuit(false)}>
          <div className="sheet" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Leave this lesson?</h2>
            <p className="muted">Your answers in this lesson won’t be saved.</p>
            <div className="actions">
              <button className="btn primary wide" onClick={() => setConfirmQuit(false)} autoFocus>Keep going</button>
              <button className="btn wide" onClick={() => { stopAudio(); go('/'); }}>Leave</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const ALMOST_HEAD = { es: '¡Casi!', fr: 'Presque !' };
const ALMOST_MSG: Record<NearMissKind, string> = {
  order: 'All the right words. The order needs a tweak.',
  'one-word': 'So close! One word isn’t right. Fix it and check again.',
  ending: 'Right word, wrong ending. Look at the highlighted word.',
  missing: 'Almost! A word is missing where the gap is.',
  extra: 'Almost! There’s one word too many.',
  two: 'Nearly there: two words need another look.'
};

/** The learner's own answer with the words to look at again highlighted (and gaps where a word is missing). */
function Pieces({ pieces, lang }: { pieces: NearMiss['pieces']; lang: string }) {
  return (
    <span lang={lang} className="pieces">
      {pieces.map((p, i) => p.gap
        ? <span key={i} className="gap" aria-label="missing word">▁▁</span>
        : <span key={i} className={p.flag ? 'flag' : undefined}>{p.text}</span>)}
    </span>
  );
}

function speakAfter(ex: Exercise): { text: string; audio?: string; speaker?: string } | null {
  switch (ex.kind) {
    case 'select': return ex.dir === 'e2t' ? { text: ex.options[ex.answer]!, speaker: ex.speaker } : null;
    case 'bank': case 'type': return ex.dir === 'e2t' ? { text: ex.accept[0]!.replace(/[{}()[\]|]/g, ''), speaker: ex.speaker } : null;
    case 'cloze-choose': case 'cloze-type': return { text: ex.full, audio: ex.audio, speaker: ex.speaker };
    default: return null;
  }
}

function promptOf(ex: Exercise): string {
  switch (ex.kind) {
    case 'select': case 'bank': case 'type': case 'mark-all': case 'chat': return ex.prompt;
    case 'listen-tap': case 'dictation': return ex.text;
    case 'cloze-choose': case 'cloze-type': return `${ex.before}___${ex.after}`;
    case 'transform': return `${ex.instruction}: ${ex.from}`;
    default: return ex.source;
  }
}

function Feedback({ checked, lang, reported, onReport }: { checked: { result: CheckResult; ex: Exercise; given?: string }; lang: 'es' | 'fr'; reported: boolean; onReport: () => void }) {
  const { result, ex, given } = checked;
  const pick = (arr: string[]) => arr[Math.abs(hashSeed(ex.id)) % arr.length]!;
  const why = ex.why ?? ('explain' in ex ? ex.explain : undefined);
  const textual = given != null;
  const skipped = textual ? given.trim() === '' : false;
  let head: string;
  let label: string | null = null;
  let shownSolution: string | undefined = result.best;
  if (result.correct) {
    if (result.verdict === 'typo') { head = 'You have a typo'; label = ''; }
    else if (result.verdict === 'accent') { head = 'Watch the accents'; label = ''; }
    else {
      head = pick(PRAISE[lang]);
      // like old Duolingo: when an alternative was accepted, show the main translation too
      const primary = primaryAnswer(ex, lang);
      if (textual && primary && !sameAnswer(given!, primary, answerLang(ex, lang))) { label = 'Another correct solution:'; shownSolution = primary; }
    }
  } else {
    head = skipped ? 'Here’s the answer' : pick(SOFT[lang]);
    label = textual && !skipped && result.marks?.length ? 'Closest correct answer:' : 'Correct solution:';
  }
  // show the learner's answer with the differences only when it was at least half right; for a miss it is noise
  const marks = result.marks ?? [];
  const expectedN = marks.filter((m) => m.mark !== 'extra').length;
  const matched = marks.filter((m) => m.mark === 'ok' || m.mark === 'accent' || m.mark === 'typo').length;
  const showMine = textual && !skipped && !result.correct && expectedN > 0 && matched / expectedN >= 0.5;
  if (label === 'Closest correct answer:' && !showMine) label = 'Correct solution:';
  return (
    <div className="feedback" role="status" aria-live="polite">
      <div className="head"><span aria-hidden>{result.correct ? '✓' : '✗'}</span>{head}</div>
      {label != null && shownSolution && (
        <div className="sol">
          {label && <span className="muted small">{label} </span>}
          {label === 'Another correct solution:' ? <span lang={lang}>{shownSolution}</span> : <Marked best={shownSolution} result={result} lang={lang} />}
        </div>
      )}
      {showMine && <div className="sol small"><span className="muted">You wrote: </span><Pieces pieces={answerPieces(result.marks!)} lang={lang} /></div>}
      {why && <div className="why">💡 {why}</div>}
      <div className="tools">
        {textual && !result.correct && !skipped && !reported && <button className="linkish" onClick={onReport}>Report: my answer should be accepted</button>}
        {reported && <span className="muted">Reported</span>}
      </div>
    </div>
  );
}

/** The first (main) accepted answer of a text exercise, for "Another correct solution". */
function primaryAnswer(ex: Exercise, lang: 'es' | 'fr'): string | undefined {
  if (ex.kind !== 'bank' && ex.kind !== 'type' && ex.kind !== 'dictation' && ex.kind !== 'transform') return undefined;
  return compileAnswers(ex.accept.slice(0, 1), answerLang(ex, lang), 1).display[0];
}

/** The solution with the words the learner missed highlighted. */
function Marked({ best, result, lang }: { best: string; result: CheckResult; lang: string }) {
  const marks = result.marks ?? [];
  const off = new Map<string, string>();
  for (const m of marks) if (m.mark !== 'ok' && m.mark !== 'extra') off.set(m.t, m.mark);
  if (!off.size) return <span lang={lang}>{best}</span>;
  const parts = best.split(/(\s+)/);
  return (
    <span lang={lang}>
      {parts.map((p, i) => {
        const key = p.toLocaleLowerCase().replace(/[¿¡«»“”".,;:!?…]/g, '').normalize('NFC');
        const m = off.get(key) ?? off.get(key.replace(/^(l|d|j|m|t|s|n|c|qu)['’]/, ''));
        if (!m) return <span key={i}>{p}</span>;
        return <span key={i} className={`mark-${m === 'wrong' ? 'sub' : m}`}>{p}</span>;
      })}
    </span>
  );
}
