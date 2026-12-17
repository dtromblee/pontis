/**
 * Local-first storage. Everything lives in IndexedDB on this device; export
 * and import move it between devices as one JSON file. No server, no account.
 */
import Dexie, { type Table } from 'dexie';
import type { Lang } from '../../content/schema';
import { newLangProgress, newProfile, type LangProgress, type Profile } from '../../engine/types';

interface Kv { key: string; value: unknown }
export interface Report {
  id?: number;
  createdAt: number;
  lang: Lang;
  source: string;
  kind: string;
  prompt: string;
  given: string;
  expected?: string;
  note?: string;
}

class PontisDb extends Dexie {
  kv!: Table<Kv, string>;
  reports!: Table<Report, number>;
  constructor() {
    super('pontis');
    this.version(1).stores({ kv: 'key', reports: '++id, createdAt' });
  }
}

export const db = new PontisDb();

export interface SavedState {
  profile: Profile;
  progress: Record<Lang, LangProgress>;
}

export async function loadState(now: number): Promise<SavedState> {
  const [p, es, fr] = await Promise.all([db.kv.get('profile'), db.kv.get('progress:es'), db.kv.get('progress:fr')]);
  const profile = migrateProfile((p?.value as Profile | undefined) ?? newProfile(now));
  return {
    profile,
    progress: {
      es: { ...newLangProgress('es'), ...((es?.value as LangProgress | undefined) ?? {}) },
      fr: { ...newLangProgress('fr'), ...((fr?.value as LangProgress | undefined) ?? {}) }
    }
  };
}

function migrateProfile(p: Profile): Profile {
  const fresh = newProfile(p.createdAt ?? Date.now());
  return { ...fresh, ...p, settings: { ...fresh.settings, ...p.settings }, streak: { ...fresh.streak, ...p.streak } };
}

export async function saveProfile(p: Profile): Promise<void> {
  await db.kv.put({ key: 'profile', value: p });
}

export async function saveProgress(lp: LangProgress): Promise<void> {
  await db.kv.put({ key: `progress:${lp.lang}`, value: lp });
}

export async function addReport(r: Report): Promise<void> {
  await db.reports.add(r);
}

export async function listReports(): Promise<Report[]> {
  return db.reports.orderBy('createdAt').reverse().toArray();
}

/* --------------------------------------------------------- export/import */

export interface ExportFile {
  app: 'pontis';
  format: 1;
  exportedAt: string;
  state: SavedState;
  reports: Report[];
}

export async function exportAll(state: SavedState): Promise<Blob> {
  const file: ExportFile = { app: 'pontis', format: 1, exportedAt: new Date().toISOString(), state, reports: await listReports() };
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export function parseExport(text: string): ExportFile {
  const data = JSON.parse(text) as Partial<ExportFile>;
  if (data.app !== 'pontis' || data.format !== 1 || !data.state?.profile || !data.state.progress) {
    throw new Error('This file is not a Pontis export.');
  }
  return data as ExportFile;
}

export async function importAll(file: ExportFile): Promise<void> {
  await db.transaction('rw', db.kv, db.reports, async () => {
    await db.kv.clear();
    await db.kv.put({ key: 'profile', value: file.state.profile });
    for (const lang of ['es', 'fr'] as const) {
      const lp = file.state.progress[lang];
      if (lp) await db.kv.put({ key: `progress:${lang}`, value: lp });
    }
    await db.reports.clear();
    if (file.reports?.length) await db.reports.bulkAdd(file.reports.map(({ id: _id, ...r }) => r));
  });
}

export async function wipeAll(): Promise<void> {
  await db.transaction('rw', db.kv, db.reports, async () => {
    await db.kv.clear();
    await db.reports.clear();
  });
}
