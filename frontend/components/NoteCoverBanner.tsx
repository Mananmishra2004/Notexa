export const NOTE_BACKGROUND_PRESETS = [
  { id: 'white', label: 'Pure White', color: '#ffffff', border: '#e2e8f0', frame: '#cbd5e1', darkText: true },
  { id: 'ivory', label: 'Warm Paper', color: '#fdfbf7', border: '#e6dfd1', frame: '#d6ccb8', darkText: true },
  { id: 'butter', label: 'Soft Amber', color: '#fef9c3', border: '#fde047', frame: '#facc15', darkText: true },
  { id: 'rose', label: 'Blush Rose', color: '#fce7f3', border: '#f9a8d4', frame: '#fb7185', darkText: true },
  { id: 'sky', label: 'Sky Mist', color: '#e0f2fe', border: '#7dd3fc', frame: '#38bdf8', darkText: true },
  { id: 'sage', label: 'Sage Mint', color: '#dcfce7', border: '#86efac', frame: '#4ade80', darkText: true },
  { id: 'lavender', label: 'Lavender', color: '#ede9fe', border: '#c4b5fd', frame: '#a78bfa', darkText: true },
  { id: 'peach', label: 'Soft Peach', color: '#ffedd5', border: '#fdba74', frame: '#fb923c', darkText: true },
  { id: 'slate', label: 'Slate Dusk', color: '#1e293b', border: '#334155', frame: '#475569', darkText: false },
  { id: 'midnight', label: 'Midnight Ink', color: '#0f172a', border: '#1e293b', frame: '#334155', darkText: false },
];

export function getPresetBorderForHex(hex?: string): string | undefined {
  if (!hex) return undefined;
  const match = NOTE_BACKGROUND_PRESETS.find((p) => p.color.toLowerCase() === hex.toLowerCase());
  return match?.frame;
}

export function isDarkHex(hex?: string): boolean {
  if (!hex || !hex.startsWith('#')) return false;
  const clean = hex.slice(1);
  if (clean.length !== 6) return false;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.5;
}

const PALETTES = [
  ['#2563eb', '#60a5fa', '#dbeafe', '#1e3a8a'],
  ['#0d9488', '#5eead4', '#ccfbf1', '#115e59'],
  ['#e11d48', '#fda4af', '#ffe4e6', '#881337'],
  ['#d97706', '#fcd34d', '#fef3c7', '#78350f'],
  ['#7c3aed', '#c4b5fd', '#ede9fe', '#4c1d95'],
  ['#774D78', '#AF8EB1', '#B7D0CC', '#F1E3C4'],
];

export function NoteCoverBanner({ index = 0 }: { index?: number }) {
  const pal = PALETTES[index % PALETTES.length];
  const variant = index % 3;

  return (
    <svg
      viewBox="0 0 320 64"
      className="w-full h-14 rounded-xl overflow-hidden block"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <rect width="320" height="64" fill={pal[2]} />
      {variant === 0 && (
        <>
          <rect x="0" y="0" width="68" height="64" fill={pal[0]} />
          <circle cx="100" cy="32" r="32" fill={pal[1]} />
          <path d="M132 0 L196 0 L196 64 Z" fill={pal[3]} />
          <rect x="206" y="12" width="40" height="40" rx="20" fill={pal[0]} />
          <path d="M254 64 L288 0 L320 64 Z" fill={pal[1]} />
          <rect x="288" y="0" width="32" height="32" fill={pal[3]} opacity="0.8" />
        </>
      )}
      {variant === 1 && (
        <>
          <circle cx="32" cy="32" r="32" fill={pal[3]} />
          <rect x="64" y="0" width="64" height="64" fill={pal[1]} />
          <circle cx="96" cy="32" r="18" fill={pal[0]} />
          <path d="M128 64 L160 0 L192 64 Z" fill={pal[0]} />
          <rect x="192" y="0" width="64" height="32" fill={pal[3]} />
          <rect x="192" y="32" width="64" height="32" fill={pal[1]} />
          <circle cx="288" cy="32" r="24" fill={pal[0]} />
        </>
      )}
      {variant === 2 && (
        <>
          <path d="M0 0 L72 0 L0 64 Z" fill={pal[0]} />
          <path d="M72 0 L72 64 L0 64 Z" fill={pal[1]} />
          <rect x="72" y="0" width="56" height="64" fill={pal[3]} />
          <circle cx="160" cy="32" r="26" fill={pal[0]} />
          <rect x="196" y="8" width="48" height="48" rx="12" fill={pal[1]} />
          <path d="M256 0 L320 0 L320 64 L256 64 Z" fill={pal[3]} opacity="0.85" />
          <circle cx="288" cy="32" r="14" fill={pal[2]} />
        </>
      )}
    </svg>
  );
}
