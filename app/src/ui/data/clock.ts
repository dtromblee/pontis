/**
 * The app's clock. Playtest builds can shift it (?clock=2026-03-01T09:00) so a
 * snapshot can be opened "later" and show decay, cracks and streak logic.
 */
import { dayKey } from '../../engine/gamify';

let offset = 0;

export function initClock(): void {
  if (!import.meta.env.DEV && !import.meta.env.VITE_PLAYTEST) return;
  const q = new URLSearchParams(location.search).get('clock');
  if (q) {
    const t = Date.parse(q);
    if (!Number.isNaN(t)) offset = t - Date.now();
  }
}

export const now = (): number => Date.now() + offset;
export const today = (): string => dayKey(new Date(now()));
