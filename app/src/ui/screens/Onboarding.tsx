import { useState } from 'react';
import type { Lang } from '../../content/schema';
import { DAILY_GOALS } from '../../engine/gamify';
import type { DailyGoal } from '../../engine/types';
import { useApp } from '../data/store';

export function Onboarding() {
  const { profile, updateProfile, setLang } = useApp();
  const [step, setStep] = useState(0);
  const [lang, setL] = useState<Lang>(profile.activeLang);
  const [goal, setGoal] = useState<DailyGoal>(profile.dailyGoal);
  const [name, setName] = useState(profile.name);

  const finish = async () => {
    await setLang(lang);
    updateProfile((p) => ({ ...p, activeLang: lang, dailyGoal: goal, name: name.trim(), onboarded: true }));
  };

  return (
    <div className="onboard">
      <div className="brand" style={{ marginBottom: '1.5rem' }}><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width={36} height={36} />Pontis</div>
      {step === 0 && (
        <>
          <h1>What do you want to learn?</h1>
          <p className="muted">Both courses start where a finished beginner course leaves off (about A1) and go to a solid B1, edging into B2. You can switch at any time.</p>
          <button className="big-choice" aria-pressed={lang === 'es'} onClick={() => setL('es')}>
            <span className="flag" aria-hidden>🌮</span>
            <span><b>Spanish</b><br /><span className="muted small">Mexico City first, with Spain and the Río de la Plata along the way</span></span>
          </button>
          <button className="big-choice" aria-pressed={lang === 'fr'} onClick={() => setL('fr')}>
            <span className="flag" aria-hidden>🥐</span>
            <span><b>French</b><br /><span className="muted small">Lyon first, with Québec, Belgium and West Africa along the way</span></span>
          </button>
          <button className="btn primary wide" onClick={() => setStep(1)}>Continue</button>
        </>
      )}
      {step === 1 && (
        <>
          <h1>Pick a daily goal</h1>
          <p className="muted">A lesson is about 10 XP. Meeting your goal keeps your streak going. You can change it later, and nothing nags you if you miss a day.</p>
          {DAILY_GOALS.map((g) => (
            <button key={g.goal} className="big-choice" aria-pressed={goal === g.goal} onClick={() => setGoal(g.goal)}>
              <span style={{ flex: 1 }}><b>{g.label}</b></span>
              <span className="muted">{g.goal} XP a day · about {Math.round(g.goal / 10) * 4} min</span>
            </button>
          ))}
          <div className="row"><button className="btn" onClick={() => setStep(0)}>Back</button><button className="btn primary" style={{ flex: 1 }} onClick={() => setStep(2)}>Continue</button></div>
        </>
      )}
      {step === 2 && (
        <>
          <h1>One last thing</h1>
          <p className="muted">Your progress stays on this device. Nothing is sent anywhere, and there's no account. You can export a backup from Settings.</p>
          <label className="stack" style={{ display: 'block', marginBottom: '1.2rem' }}>
            <span>What should we call you? <span className="muted small">(optional)</span></span>
            <input className="textarea" style={{ minHeight: 0 }} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" />
          </label>
          <p className="muted small">Already know some {lang === 'es' ? 'Spanish' : 'French'} beyond A1? Every skill has a <b>test out</b> button, and each section has a checkpoint you can take straight away.</p>
          <div className="row"><button className="btn" onClick={() => setStep(1)}>Back</button><button className="btn primary" style={{ flex: 1 }} onClick={() => void finish()}>Start learning</button></div>
        </>
      )}
    </div>
  );
}
