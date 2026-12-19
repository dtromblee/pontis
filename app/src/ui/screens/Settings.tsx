import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../../engine/types';
import { useApp } from '../data/store';
import { exportAll, importAll, listReports, parseExport, wipeAll, type Report } from '../data/db';
import { now } from '../data/clock';

export function SettingsScreen() {
  const { profile, progress, updateSettings, showToast } = useApp();
  const s = profile.settings;
  const file = useRef<HTMLInputElement>(null);
  const [reports, setReports] = useState<Report[]>([]);
  useEffect(() => { void listReports().then(setReports); }, []);
  const listenOff = s.listenOffUntil > now();
  const [notes, setNotes] = useState(() => localStorage.getItem('pontis-beta-notes') ?? '');
  useEffect(() => { localStorage.setItem('pontis-beta-notes', notes); }, [notes]);

  const feedbackText = () => {
    const langs = Object.values(progress).filter(Boolean).map((lp) => {
      const skills = Object.entries(lp!.skills).map(([id, sp]) => `${id}:${sp.level}${sp.mastered ? '★' : ''}`).join(' ');
      return `${lp!.lang}: ${lp!.xp} XP, stories ${Object.keys(lp!.storiesDone).length}, skills ${skills || 'none'}`;
    });
    return [
      '# Pontis beta feedback',
      `build: ${__PONTIS_BUILD__} · content ${useApp.getState().ctx?.course.version ?? '?'}`,
      `device: ${navigator.userAgent}`,
      `screen: ${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x · ${matchMedia('(display-mode: standalone)').matches ? 'installed app' : 'browser tab'}`,
      `voices: ${typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices().filter((v) => /^(es|fr)/.test(v.lang)).length : 0} es/fr system voices`,
      `streak: ${profile.streak.count} · goal ${profile.dailyGoal}`,
      ...langs,
      '',
      '## Notes',
      notes.trim() || '(none)',
      '',
      `## Answer reports (${reports.length})`,
      ...reports.map((r) => `- [${r.lang} ${r.source} ${r.kind}] ${r.prompt} — wrote "${r.given}"${r.expected ? ` (expected "${r.expected}")` : ''}`)
    ].join('\n');
  };
  const copyFeedback = async () => {
    const text = feedbackText();
    try { await navigator.clipboard.writeText(text); showToast('Feedback copied. Paste it into an email or message to the developer.'); }
    catch {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
      a.download = 'pontis-feedback.txt';
      a.click();
      showToast('Saved pontis-feedback.txt. Send that file to the developer.');
    }
  };

  const toggle = (key: keyof Settings, title: string, desc: string) => (
    <label className="setting">
      <div className="info"><b>{title}</b><div className="d">{desc}</div></div>
      <input type="checkbox" className="switch" checked={!!s[key]} onChange={(e) => updateSettings({ [key]: e.target.checked } as Partial<Settings>)} />
    </label>
  );

  const doExport = async () => {
    const blob = await exportAll({ profile, progress });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pontis-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const doImport = async (f: File) => {
    try {
      const data = parseExport(await f.text());
      if (!confirm('Replace everything on this device with this backup?')) return;
      await importAll(data);
      location.reload();
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not read that file.'); }
  };

  return (
    <div>
      <h1>Settings</h1>
      <div className="card">
        <h2>Lessons</h2>
        {toggle('sound', 'Sound effects', 'Short chimes for right and wrong answers.')}
        {toggle('smartTyping', 'Smart typing', 'Fix accents on words that can only be spelled one way (manana → mañana), add ¿ and ¡, and space French punctuation as you type. Backspace undoes a fix.')}
        {toggle('strictAccents', 'Strict accents', 'Count every missing or wrong accent as a mistake, not just a note.')}
        {toggle('hardcore', 'Hardcore mode', 'Three hearts per lesson, like old desktop Duolingo. Off by default; practice is never limited.')}
        <label className="setting">
          <div className="info"><b>Can’t listen now</b><div className="d">{listenOff ? `Listening exercises are off until ${new Date(s.listenOffUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : 'Turn off listening exercises for an hour.'}</div></div>
          <input type="checkbox" className="switch" checked={listenOff} onChange={(e) => updateSettings({ listenOffUntil: e.target.checked ? now() + 3600_000 : 0 })} />
        </label>
      </div>

      <div className="card" style={{ marginTop: '1rem' }}>
        <h2>Appearance</h2>
        <div className="setting">
          <div className="info"><b>Theme</b></div>
          <div className="seg" role="group" aria-label="Theme">
            {(['system', 'light', 'dark'] as const).map((t) => <button key={t} aria-pressed={s.theme === t} onClick={() => updateSettings({ theme: t })}>{t[0]!.toUpperCase() + t.slice(1)}</button>)}
          </div>
        </div>
        {toggle('reducedMotion', 'Reduce motion', 'Turn off slides and bounces.')}
      </div>

      <div className="card" style={{ marginTop: '1rem' }}>
        <h2>Your data</h2>
        <p className="small muted">Everything is stored on this device only. Export a backup to move to another device or browser.</p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn sm" onClick={() => void doExport()}>Export backup</button>
          <button className="btn sm" onClick={() => file.current?.click()}>Import backup</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void doImport(f); e.target.value = ''; }} />
          <span className="spacer" />
          <button className="btn sm bad" onClick={async () => { if (confirm('Erase all progress on this device? This cannot be undone.')) { await wipeAll(); location.reload(); } }}>Erase everything</button>
        </div>
      </div>

      <div className="card" style={{ marginTop: '1rem' }}>
        <h2>Answer reports</h2>
        <p className="small muted">Answers you reported as “should be accepted”. They’re included in exports so they can be reviewed.</p>
        {reports.length === 0 ? <p className="small">None yet.</p> : (
          <ul className="small" style={{ paddingLeft: '1.2rem' }}>
            {reports.slice(0, 30).map((r) => <li key={r.id}><span className="muted">{r.prompt}</span> — you wrote <b>{r.given}</b>{r.expected ? <> (expected <i>{r.expected}</i>)</> : null}</li>)}
          </ul>
        )}
      </div>

      <div className="card" style={{ marginTop: '1rem' }} id="feedback">
        <h2>Beta feedback</h2>
        <p className="small muted">Jot down anything odd: wrong translations, answers that should count, confusing screens, things you loved. Notes stay on this device until you copy them. Nothing is sent anywhere automatically.</p>
        <textarea className="textbox" rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Lesson 3 of La rutina: “me baño” wasn’t accepted for “I take a bath”." aria-label="Feedback notes" />
        <div className="row" style={{ marginTop: '.6rem' }}>
          <button className="btn sm primary" onClick={() => void copyFeedback()}>Copy feedback for the developer</button>
        </div>
      </div>

      <p className="muted small center" style={{ marginTop: '1.5rem' }}>Pontis beta · build {__PONTIS_BUILD__} · content version {useApp.getState().ctx?.course.version}</p>
    </div>
  );
}
