import { ImageResponse } from 'next/og';

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = 'image/png';

const INK = '#0e0e0e';
const MARK = '#37f486';
const MUTED = '#a1a1a6';
// The app icon's six dots, laid out on its 1326×1232 grid.
const DOTS = [
  [434, 206],
  [891, 206],
  [206, 615],
  [1119, 615],
  [434, 1024],
  [891, 1024],
];

function Mark() {
  return (
    <svg height="44" viewBox="0 0 1326 1232" width="47">
      {DOTS.map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} fill={MARK} r="206" />
      ))}
    </svg>
  );
}

/** Cuts a line at a word before `max` characters so it never spills out of the card. */
export function clip(text: string, max = 150): string {
  if (text.length <= max) {
    return text;
  }
  return `${text.slice(0, text.lastIndexOf(' ', max)).replace(/[\s,;:.]+$/, '')}…`;
}

/** The share card every public page uses: the ink hero, the page's own title, the product line. */
export function ogImage(title: string, subtitle: string, locale: 'fr' | 'en' = 'fr') {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '72px 80px',
        background: INK,
        color: '#ffffff',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 34 }}>
        <Mark />
        SharpIt
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div
          style={{ fontSize: title.length > 70 ? 54 : 66, lineHeight: 1.08, letterSpacing: -1.5 }}
        >
          {clip(title, 110)}
        </div>
        <div style={{ fontSize: 30, color: MUTED, lineHeight: 1.3 }}>{clip(subtitle)}</div>
      </div>
      <div style={{ fontSize: 26, color: MUTED }}>
        {locale === 'en'
          ? 'sharpit.app · AI endurance coach for iPhone'
          : 'sharpit.app · Coach d’endurance par IA sur iPhone'}
      </div>
    </div>,
    OG_SIZE,
  );
}
