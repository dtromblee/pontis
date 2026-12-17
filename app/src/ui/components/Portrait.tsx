/**
 * Flat SVG portraits built from each character's palette and look, with four
 * expressions. Hand-drawn shapes, no external art.
 */
import type { Character } from '../../content/schema';

export type Expression = 'neutral' | 'happy' | 'surprised' | 'thinking';

export function Portrait({ ch, size = 72, expression = 'neutral', title }: { ch?: Character; size?: number; expression?: Expression; title?: string }) {
  if (!ch || ch.id === 'narrator') return <NarratorMark size={size} />;
  const { skin, hair, shirt, accent } = ch.palette;
  const look = ch.look;
  const shade = mix(skin, '#000000', 0.18);
  const hairDark = mix(hair, '#000000', 0.2);
  return (
    <svg className="portrait" width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={title ?? ch.shortName}>
      <defs>
        <clipPath id={`clip-${ch.id}`}><circle cx="50" cy="50" r="48" /></clipPath>
      </defs>
      <circle cx="50" cy="50" r="48" fill={mix(accent, '#ffffff', 0.55)} />
      <g clipPath={`url(#clip-${ch.id})`}>
        {/* hair that sits behind the head */}
        {look.hair === 'long' && <path d="M27 44 C 24 70, 26 86, 30 96 L 70 96 C 74 86, 76 70, 73 44 Z" fill={hair} />}
        {look.hair === 'afro' && <circle cx="50" cy="40" r="30" fill={hair} />}
        {look.hair === 'ponytail' && <ellipse cx="73" cy="52" rx="8" ry="17" fill={hairDark} transform="rotate(18 73 52)" />}
        {look.hair === 'bun' && <circle cx="50" cy="17" r="10" fill={hair} />}
        {/* shoulders and neck */}
        <path d="M12 104 C 14 80, 32 72, 50 72 C 68 72, 86 80, 88 104 Z" fill={shirt} />
        <path d="M42 62 L 42 74 C 46 78, 54 78, 58 74 L 58 62 Z" fill={shade} />
        <path d="M40 74 L 50 84 L 60 74" fill="none" stroke={mix(shirt, '#000000', 0.25)} strokeWidth="2" />
        {/* ears + head */}
        <ellipse cx="29.5" cy="48" rx="4" ry="6" fill={shade} />
        <ellipse cx="70.5" cy="48" rx="4" ry="6" fill={shade} />
        <ellipse cx="50" cy="46" rx="20.5" ry="23.5" fill={skin} />
        {look.beard && <path d="M30 48 C 31 64, 40 71, 50 71 C 60 71, 69 64, 70 48 C 66 58, 60 61, 50 61 C 40 61, 34 58, 30 48 Z" fill={hair} opacity="0.92" />}
        <Hair kind={look.hair} color={hair} />
        <Face expression={expression} skin={skin} beard={look.beard} />
        {look.glasses && (
          <g fill="none" stroke="#2a2a2a" strokeWidth="1.8">
            <circle cx="41.5" cy="46" r="6.2" fill="rgba(255,255,255,0.18)" />
            <circle cx="58.5" cy="46" r="6.2" fill="rgba(255,255,255,0.18)" />
            <path d="M47.7 46 L 52.3 46 M 35.3 45 L 30.5 43.5 M 64.7 45 L 69.5 43.5" />
          </g>
        )}
        {look.extra === 'headphones' && (
          <g>
            <path d="M27 50 C 25 22, 75 22, 73 50" fill="none" stroke="#222" strokeWidth="4" />
            <rect x="22" y="44" width="9" height="15" rx="4" fill="#222" />
            <rect x="69" y="44" width="9" height="15" rx="4" fill="#222" />
            <rect x="24" y="47" width="4" height="9" rx="2" fill={accent} />
          </g>
        )}
        {look.extra === 'hairclip' && <rect x="58" y="27" width="10" height="4" rx="2" fill={accent} transform="rotate(-20 63 29)" />}
      </g>
    </svg>
  );
}

function Hair({ kind, color }: { kind: Character['look']['hair']; color: string }) {
  switch (kind) {
    case 'short':
      return <path d="M29 44 C 27 26, 38 19, 51 19 C 64 19, 74 27, 71 44 C 67 34, 60 30, 50 31 C 41 31, 33 35, 29 44 Z" fill={color} />;
    case 'buzz':
      return <path d="M30 41 C 30 27, 40 21, 50 21 C 61 21, 71 27, 70 41 C 64 33, 57 30, 50 30 C 43 30, 36 33, 30 41 Z" fill={color} opacity="0.85" />;
    case 'bun':
    case 'ponytail':
      return <path d="M29 46 C 26 27, 38 20, 50 20 C 63 20, 75 27, 71 46 C 69 36, 62 29, 50 29 C 39 29, 31 36, 29 46 Z" fill={color} />;
    case 'long':
      return <path d="M28 50 C 24 28, 37 19, 50 19 C 64 19, 77 28, 72 50 C 70 38, 64 30, 52 29 C 44 33, 36 38, 28 50 Z" fill={color} />;
    case 'wavy':
      return <path d="M28 46 C 25 27, 38 18, 51 19 C 64 19, 76 27, 72 46 C 70 40, 67 36, 63 37 C 60 32, 55 31, 52 34 C 48 30, 42 31, 40 35 C 35 34, 31 39, 28 46 Z" fill={color} />;
    case 'curly':
      return (
        <g fill={color}>
          {[[33, 34], [39, 27], [47, 23], [55, 23], [63, 27], [68, 34], [30, 42], [71, 42]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="7.5" />)}
        </g>
      );
    case 'afro':
      return <path d="M30 44 C 30 32, 39 27, 50 27 C 61 27, 70 32, 70 44 C 66 37, 58 34, 50 34 C 42 34, 34 37, 30 44 Z" fill={color} />;
    case 'bald':
      return (
        <g fill={color}>
          <path d="M29.5 44 C 29 39, 31 35, 33 34 L 33 47 Z" />
          <path d="M70.5 44 C 71 39, 69 35, 67 34 L 67 47 Z" />
        </g>
      );
  }
}

function Face({ expression, skin, beard }: { expression: Expression; skin: string; beard: boolean }) {
  const ink = '#2b2118';
  const cheek = mix(skin, '#e05a5a', 0.25);
  const mouthY = beard ? 59 : 58;
  return (
    <g>
      {expression !== 'surprised' && <><circle cx="37" cy="53" r="3.2" fill={cheek} opacity="0.55" /><circle cx="63" cy="53" r="3.2" fill={cheek} opacity="0.55" /></>}
      {expression === 'happy' ? (
        <g fill="none" stroke={ink} strokeWidth="2.2" strokeLinecap="round">
          <path d="M38 47 Q 41.5 43.5 45 47" />
          <path d="M55 47 Q 58.5 43.5 62 47" />
        </g>
      ) : expression === 'surprised' ? (
        <g fill={ink}><circle cx="41.5" cy="46" r="2.8" /><circle cx="58.5" cy="46" r="2.8" /></g>
      ) : expression === 'thinking' ? (
        <g fill={ink}><circle cx="43" cy="44.5" r="2.3" /><circle cx="60" cy="44.5" r="2.3" /></g>
      ) : (
        <g fill={ink}><circle cx="41.5" cy="46" r="2.3" /><circle cx="58.5" cy="46" r="2.3" /></g>
      )}
      <g fill="none" stroke={ink} strokeWidth="1.8" strokeLinecap="round">
        {expression === 'surprised' && <><path d="M36 39 Q 41.5 35.5 46 38.5" /><path d="M54 38.5 Q 58.5 35.5 64 39" /></>}
        {expression === 'thinking' && <><path d="M37 40 L 46 39" /><path d="M54 37.5 Q 59 35.5 64 38" /></>}
      </g>
      {expression === 'happy' && <path d={`M41 ${mouthY - 2} Q 50 ${mouthY + 7} 59 ${mouthY - 2} Z`} fill={ink} />}
      {expression === 'neutral' && <path d={`M44 ${mouthY} Q 50 ${mouthY + 3} 56 ${mouthY}`} fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" />}
      {expression === 'surprised' && <ellipse cx="50" cy={mouthY + 1} rx="3.6" ry="4.4" fill={ink} />}
      {expression === 'thinking' && <path d={`M45 ${mouthY + 1} Q 51 ${mouthY - 1} 56 ${mouthY + 1.5}`} fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" />}
    </g>
  );
}

function NarratorMark({ size }: { size: number }) {
  return (
    <svg className="portrait" width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Narrator">
      <circle cx="50" cy="50" r="48" fill="var(--paper-2)" stroke="var(--line)" strokeWidth="2" />
      <path d="M22 36 C 32 32, 42 33, 50 39 C 58 33, 68 32, 78 36 L 78 70 C 68 66, 58 67, 50 73 C 42 67, 32 66, 22 70 Z" fill="var(--card)" stroke="var(--ink-2)" strokeWidth="3" strokeLinejoin="round" />
      <path d="M50 39 L 50 73" stroke="var(--ink-2)" strokeWidth="3" />
    </svg>
  );
}

/** Mix two #rrggbb colours. */
export function mix(a: string, b: string, t: number): string {
  const pa = parse(a), pb = parse(b);
  const c = pa.map((v, i) => Math.round(v + (pb[i]! - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
function parse(h: string): [number, number, number] {
  const s = h.replace('#', '');
  const f = s.length === 3 ? s.split('').map((x) => x + x).join('') : s;
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
}
