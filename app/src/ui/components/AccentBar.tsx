import type { Lang } from '../../content/schema';

const KEYS: Record<Lang, string[]> = {
  es: ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡'],
  fr: ['é', 'è', 'ê', 'à', 'â', 'ç', 'ô', 'î', 'û', 'ù', 'ï', 'ë', 'œ', '«', '»']
};

/** Inserts a special character at the caret of the given input. */
export function AccentBar({ lang, target }: { lang: Lang; target: () => HTMLInputElement | HTMLTextAreaElement | null }) {
  const insert = (ch: string, upper: boolean) => {
    const el = target();
    if (!el) return;
    const c = upper ? ch.toLocaleUpperCase(lang) : ch;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set;
    setter?.call(el, el.value.slice(0, start) + c + el.value.slice(end));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.focus();
    el.setSelectionRange(start + c.length, start + c.length);
  };
  return (
    <div className="accent-bar" aria-label="Special characters">
      {KEYS[lang].map((k) => (
        <button key={k} type="button" onMouseDown={(e) => e.preventDefault()} onClick={(e) => insert(k, e.shiftKey)} title={`Insert ${k} (shift for capital)`}>{k}</button>
      ))}
    </div>
  );
}
