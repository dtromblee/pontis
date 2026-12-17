import { buyFreeze, buyItem, MAX_FREEZES, PRICES, startWager } from '../../engine/gamify';
import { useApp, useLp } from '../data/store';
import { today } from '../data/clock';

export const COSMETICS = [
  { id: 'frame-azulejo', glyph: '🟦', name: 'Azulejo frame', desc: 'Blue-and-white tile border for your profile.', price: 30 },
  { id: 'frame-soie', glyph: '🟪', name: 'Canut silk frame', desc: 'A woven silk border, Croix-Rousse style.', price: 30 },
  { id: 'theme-papel-picado', glyph: '🎏', name: 'Papel picado tree', desc: 'Festive paper banners over the skill tree.', price: 50 }
];

export function ShopScreen() {
  const { ctx, profile, updateProfile, commit, showToast } = useApp();
  const lp = useLp();
  if (!ctx) return null;
  const bonus = ctx.course.sections.find((s) => s.id === 'bonus')?.skills ?? [];

  const doFreeze = () => {
    const r = buyFreeze(profile);
    if (!r.ok) return showToast(r.reason);
    updateProfile(() => r.profile);
    showToast('Streak freeze equipped. It’s used automatically on a day you miss.');
  };
  const doWager = () => {
    const r = startWager(profile, today());
    if (!r.ok) return showToast(r.reason);
    updateProfile(() => r.profile);
    showToast('Wager on: meet your goal 7 days in a row to win 10 coins.');
  };
  const doBuy = (id: string, price: number, name: string) => {
    const r = buyItem(profile, lp, id, price);
    if (!r.ok) return showToast(r.reason);
    commit(r.profile, r.lang);
    showToast(`${name}: yours.`);
  };

  return (
    <div className="stack">
      <div className="row"><h1 className="spacer" style={{ margin: 0 }}>Shop</h1><span className="stat coins" style={{ fontSize: '1.2rem' }}>🪙 {profile.coins}</span></div>
      <p className="muted">Coins are earned, never bought: 5 per crown, 2 per daily goal, 1 per perfect lesson, plus streak milestones. Nothing here is needed to learn.</p>

      <h2>Streak</h2>
      <div className="shop-item">
        <span className="glyph" aria-hidden>🧊</span>
        <div className="info"><b>Streak freeze</b><span className="muted small">Covers one missed day automatically. You hold {profile.streak.freezes}/{MAX_FREEZES}.</span></div>
        <button className="btn gold sm" disabled={profile.streak.freezes >= MAX_FREEZES || profile.coins < PRICES.freeze} onClick={doFreeze}>🪙 {PRICES.freeze}</button>
      </div>
      <div className="shop-item">
        <span className="glyph" aria-hidden>🎲</span>
        <div className="info"><b>Double or nothing</b><span className="muted small">{profile.streak.wager ? `Running: day ${Math.max(0, profile.streak.count - profile.streak.wager.startCount)} of 7.` : 'Bet 5 coins on a 7-day run of daily goals; win 10.'}</span></div>
        <button className="btn gold sm" disabled={!!profile.streak.wager || profile.coins < PRICES.wager} onClick={doWager}>🪙 {PRICES.wager}</button>
      </div>

      <h2>Bonus skills</h2>
      {bonus.map((b) => {
        const owned = lp.purchases.includes(b.id);
        return (
          <div className="shop-item" key={b.id}>
            <span className="glyph" aria-hidden>{b.icon}</span>
            <div className="info"><b>{b.title}</b><span className="muted small">{b.titleEn}{b.available ? '' : ' · being written'}</span></div>
            <button className="btn gold sm" disabled={owned || !b.available || profile.coins < (b.price ?? 30)} onClick={() => doBuy(b.id, b.price ?? 30, b.title)}>{owned ? 'Owned' : b.available ? `🪙 ${b.price ?? 30}` : 'Soon'}</button>
          </div>
        );
      })}

      <h2>Cosmetics</h2>
      {COSMETICS.map((c) => {
        const owned = profile.cosmetics.includes(c.id);
        return (
          <div className="shop-item" key={c.id}>
            <span className="glyph" aria-hidden>{c.glyph}</span>
            <div className="info"><b>{c.name}</b><span className="muted small">{c.desc}</span></div>
            <button className="btn gold sm" disabled={owned || profile.coins < c.price} onClick={() => doBuy(c.id, c.price, c.name)}>{owned ? 'Owned' : `🪙 ${c.price}`}</button>
          </div>
        );
      })}
    </div>
  );
}
