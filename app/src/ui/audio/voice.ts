/**
 * Plays a line: the pre-generated neural-voice clip when it exists, otherwise
 * the browser's speech synthesis (so the app works before the audio build and
 * offline on devices with local voices). Slow mode keeps the pitch.
 */
import type { Cast, Lang } from '../../content/schema';
import { audioUrl } from '../data/content';

export interface Speakable {
  audio?: string;
  text: string;
  lang: Lang;
  speaker?: string;
}

let el: HTMLAudioElement | null = null;
let cast: Partial<Record<Lang, Cast>> = {};

export function setCast(lang: Lang, c: Cast): void {
  cast = { ...cast, [lang]: c };
}

export function stopAudio(): void {
  if (el) { el.pause(); el = null; }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

export function hasSpeech(): boolean {
  return 'speechSynthesis' in window;
}

export function speak(s: Speakable, opts: { slow?: boolean } = {}): Promise<void> {
  stopAudio();
  const rate = opts.slow ? 0.72 : 1;
  if (s.audio) {
    return new Promise((resolve) => {
      const a = new Audio(audioUrl(s.audio!));
      a.playbackRate = rate;
      (a as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
      a.onended = () => resolve();
      a.onerror = () => { el = null; void synth(s, rate).then(resolve); };
      el = a;
      a.play().catch(() => { void synth(s, rate).then(resolve); });
    });
  }
  return synth(s, rate);
}

const PREFERRED: Record<string, string[]> = {
  'es-US': ['es-MX', 'es-US', 'es-419', 'es'],
  'es-ES': ['es-ES', 'es'],
  'fr-FR': ['fr-FR', 'fr'],
  'fr-CA': ['fr-CA', 'fr-FR', 'fr']
};

function pickVoice(locale: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  for (const want of PREFERRED[locale] ?? [locale]) {
    const exact = voices.filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(want.toLowerCase()));
    // prefer higher-quality local voices when the platform labels them
    const good = exact.find((v) => /natural|premium|enhanced|neural/i.test(v.name)) ?? exact.find((v) => v.localService) ?? exact[0];
    if (good) return good;
  }
  return undefined;
}

function synth(s: Speakable, rate: number): Promise<void> {
  if (!hasSpeech()) return Promise.resolve();
  const ch = cast[s.lang]?.characters.find((c) => c.id === (s.speaker ?? 'narrator'));
  const locale = ch?.voiceLocale ?? (s.lang === 'es' ? 'es-US' : 'fr-FR');
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(s.text);
    u.lang = (PREFERRED[locale] ?? [locale])[0]!;
    const v = pickVoice(locale);
    if (v) u.voice = v;
    u.rate = rate * 0.95;
    // children are an adult voice pitched up; give each adult a slight tilt so speakers differ
    const semis = ch?.voicePitch ?? 0;
    const tilt = ch ? ((hash(ch.id) % 5) - 2) * 0.04 : 0;
    u.pitch = Math.max(0.5, Math.min(2, 1 + semis * 0.09 + tilt));
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    u.onend = finish;
    u.onerror = finish;
    setTimeout(finish, 1500 + s.text.length * 120);
    window.speechSynthesis.speak(u);
  });
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
