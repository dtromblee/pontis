import { create } from 'zustand';
import type { Lang } from '../../content/schema';
import { reconcileStreak, type GameEvent } from '../../engine/gamify';
import { initSrs } from '../../engine/srs';
import type { LangProgress, Profile, Settings } from '../../engine/types';
import { loadLangContext, type LangContext } from './content';
import { loadState, saveProfile, saveProgress } from './db';
import { initClock, now, today } from './clock';

export interface AppState {
  ready: boolean;
  error: string | null;
  profile: Profile;
  progress: Record<Lang, LangProgress>;
  ctx: LangContext | null;
  toast: string | null;
  /** streak news from opening the app (freeze used, streak lost) */
  openingEvents: GameEvent[];
  init(): Promise<void>;
  setLang(lang: Lang): Promise<void>;
  updateProfile(fn: (p: Profile) => Profile): void;
  updateSettings(patch: Partial<Settings>): void;
  commit(profile: Profile, lp: LangProgress): void;
  showToast(msg: string): void;
  dismissOpening(): void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  error: null,
  profile: null as unknown as Profile,
  progress: null as unknown as Record<Lang, LangProgress>,
  ctx: null,
  toast: null,
  openingEvents: [],

  async init() {
    try {
      initClock();
      await initSrs();
      const saved = await loadState(now());
      const rec = reconcileStreak(saved.profile, today());
      const profile = rec.profile;
      if (rec.events.length) await saveProfile(profile);
      const ctx = await loadLangContext(profile.activeLang);
      set({ ready: true, profile, progress: saved.progress, ctx, openingEvents: rec.events });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
    }
  },

  async setLang(lang) {
    const ctx = await loadLangContext(lang);
    const profile = { ...get().profile, activeLang: lang };
    set({ ctx, profile });
    void saveProfile(profile);
  },

  updateProfile(fn) {
    const profile = fn(get().profile);
    set({ profile });
    void saveProfile(profile);
  },

  updateSettings(patch) {
    get().updateProfile((p) => ({ ...p, settings: { ...p.settings, ...patch } }));
  },

  commit(profile, lp) {
    set({ profile, progress: { ...get().progress, [lp.lang]: lp } });
    void saveProfile(profile);
    void saveProgress(lp);
  },

  showToast(msg) {
    clearTimeout(toastTimer);
    set({ toast: msg });
    toastTimer = setTimeout(() => set({ toast: null }), 3200);
  },

  dismissOpening() {
    set({ openingEvents: [] });
  }
}));

/** The active language's progress. */
export function useLp(): LangProgress {
  return useApp((s) => s.progress[s.profile.activeLang]);
}
