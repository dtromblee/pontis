import { useEffect } from 'react';
import { useApp } from './data/store';
import { useRoute, href, type Route } from './router';
import { today } from './data/clock';
import { levelInfo } from '../engine/gamify';
import { setCast } from './audio/voice';
import { setSfxEnabled } from './audio/sfx';
import { TreeScreen } from './screens/Tree';
import { LessonScreen } from './screens/Lesson';
import { TipsScreen } from './screens/Tips';
import { StoriesScreen } from './screens/Stories';
import { StoryPlayer } from './screens/StoryPlayer';
import { PracticeScreen } from './screens/Practice';
import { ProfileScreen } from './screens/Profile';
import { ShopScreen } from './screens/Shop';
import { SettingsScreen } from './screens/Settings';
import { Onboarding } from './screens/Onboarding';
import { OpeningNews } from './screens/OpeningNews';

export function App() {
  const { ready, error, init, profile, ctx, toast } = useApp();
  const route = useRoute();

  useEffect(() => { void init(); }, [init]);
  useEffect(() => { if (ctx) setCast(ctx.lang, ctx.course.cast); }, [ctx]);
  useEffect(() => { if (profile) setSfxEnabled(profile.settings.sound); }, [profile?.settings.sound]); // eslint-disable-line react-hooks/exhaustive-deps

  // theme, language accent and motion preference on <html>
  useEffect(() => {
    if (!profile) return;
    const el = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const t = profile.settings.theme === 'system' ? (mq.matches ? 'dark' : 'light') : profile.settings.theme;
      el.dataset.theme = t;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#121827' : '#fbf7f0');
    };
    apply();
    el.dataset.lang = profile.activeLang;
    el.dataset.motion = profile.settings.reducedMotion ? 'reduced' : 'full';
    el.lang = 'en';
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [profile]);

  if (error) {
    return (
      <div className="onboard">
        <h1>Something went wrong</h1>
        <p>{error}</p>
        <p className="muted small">If the course content is missing, run <code>pnpm content:build</code> and reload.</p>
        <button className="btn" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
  if (!ready || !ctx) return <div className="onboard center muted" aria-busy>Loading…</div>;
  if (!profile.onboarded) return <Onboarding />;

  const full = route.parts[0] === 'lesson' || route.parts[0] === 'story';
  return (
    <>
      {full ? <FullScreen route={route} /> : <Shell route={route} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function FullScreen({ route }: { route: Route }) {
  if (route.parts[0] === 'lesson') return <LessonScreen route={route} />;
  return <StoryPlayer id={route.parts[1] ?? ''} />;
}

const TABS = [
  { path: '/', glyph: '🌳', label: 'Learn' },
  { path: '/stories', glyph: '📖', label: 'Stories' },
  { path: '/practice', glyph: '🏋️', label: 'Practice' },
  { path: '/profile', glyph: '🧭', label: 'Profile' },
  { path: '/shop', glyph: '🛍️', label: 'Shop' }
];

function Shell({ route }: { route: Route }) {
  const { profile, progress, setLang } = useApp();
  const lp = progress[profile.activeLang];
  const todayXp = profile.xpByDay[today()] ?? 0;
  const metToday = profile.goalDays.includes(today());
  const lvl = levelInfo(lp.xp);
  const page = route.parts[0] ?? '';
  return (
    <div className="app">
      <header className="topbar">
        <a href={href('/')} className="brand" style={{ textDecoration: 'none' }}><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" />Pontis<span className="beta-badge">beta</span></a>
        <span className="spacer" />
        <div className="lang-pick" role="group" aria-label="Course">
          <button aria-pressed={profile.activeLang === 'es'} onClick={() => void setLang('es')} title="Spanish">ES</button>
          <button aria-pressed={profile.activeLang === 'fr'} onClick={() => void setLang('fr')} title="French">FR</button>
        </div>
        <a className={`stat streak ${metToday ? 'hot' : 'cold'}`} href={href('/profile')} title={`${profile.streak.count}-day streak · ${todayXp}/${profile.dailyGoal} XP today`} style={{ textDecoration: 'none' }}>
          <span className="glyph" aria-hidden>🔥</span>{profile.streak.count}
          <span className="sr-only">day streak</span>
        </a>
        <a className="stat coins" href={href('/shop')} title={`${profile.coins} coins`} style={{ textDecoration: 'none' }}>
          <span className="glyph" aria-hidden>🪙</span>{profile.coins}<span className="sr-only">coins</span>
        </a>
        <a className="stat" href={href('/profile')} title={`${profile.activeLang === 'es' ? 'Spanish' : 'French'} level ${lvl.level}`} style={{ textDecoration: 'none' }}>
          <span className="glyph" aria-hidden>⭐</span>{lvl.level}<span className="sr-only">language level</span>
        </a>
        <a className="icon-btn" href={href('/settings')} aria-label="Settings" title="Settings" style={{ textDecoration: 'none' }}>⚙️</a>
      </header>
      <OpeningNews />
      <main className="main">
        {page === '' && <TreeScreen />}
        {page === 'tips' && <TipsScreen id={route.parts[1] ?? ''} />}
        {page === 'stories' && <StoriesScreen />}
        {page === 'practice' && <PracticeScreen />}
        {page === 'profile' && <ProfileScreen />}
        {page === 'shop' && <ShopScreen />}
        {page === 'settings' && <SettingsScreen />}
      </main>
      <nav className="tabbar" aria-label="Main">
        {TABS.map((t) => {
          const active = t.path === '/' ? page === '' || page === 'tips' : page === t.path.slice(1);
          return (
            <a key={t.path} href={href(t.path)} aria-current={active ? 'page' : undefined}>
              <span className="glyph" aria-hidden>{t.glyph}</span>{t.label}
            </a>
          );
        })}
      </nav>
    </div>
  );
}
