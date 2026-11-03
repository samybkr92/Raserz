// Raserz UI kit: the building blocks every menu screen is made of (styles in src/ui/rz.css).
import React from 'react';
import type { GameEngine } from '../game/engine';
import { GameIcon } from './Icons';

const BASE = (import.meta.env.BASE_URL ?? './') as string;
/** URL of a file in public/ (relative base, so the build runs from any path). */
export const art = (path: string): string => `${BASE}${path}`;

/** A track / car / mode image as a CSS background, with a fallback tint while it loads or if it is missing. */
export const bg = (path: string | null, tint = '#15161a'): React.CSSProperties =>
  path ? { backgroundImage: `url(${art(path)})`, backgroundColor: tint } : { backgroundColor: tint };

export const hexColor = (n: number): string => '#' + n.toString(16).padStart(6, '0');

/** Track thumbnails that exist in public/ui/tracks (the rest show a tint until rendered). */
const TRACK_ART = new Set([
  'algiers', 'autobahn', 'cape', 'colosseum', 'costa-brava', 'dubai', 'fiesta', 'jungle', 'london', 'marrakech',
  'outback', 'pharaohs', 'rio', 'riviera', 'riyadh', 'rocky', 'santorini', 'simien', 'steppe', 'tokyo',
]);
export const trackArt = (id: string): string | null => (TRACK_ART.has(id) ? `ui/tracks/${id}.webp` : null);

export const Brand: React.FC<{ onClick?: () => void }> = ({ onClick }) => (
  <button type="button" className="rz-brand" onClick={onClick} aria-label="Raserz">
    RASER<b>Z</b>
  </button>
);

export const Wallet: React.FC<{ engine: GameEngine }> = ({ engine }) => (
  <div className="rz-wallet" aria-label="Wallet">
    <span><GameIcon name="coin" className="w-4 h-4" />{engine.profile.coins.toLocaleString()}</span>
    <i />
    <span><GameIcon name="gem" className="w-4 h-4 rz-red" />{engine.profile.gold.toLocaleString()}</span>
  </div>
);

export const IconButton: React.FC<{ icon: string; label: string; onClick: () => void }> = ({ icon, label, onClick }) => (
  <button type="button" className="rz-icon-btn" onClick={onClick} aria-label={label} title={label}>
    <GameIcon name={icon} className="w-4 h-4" />
  </button>
);

/** Screen header: back, eyebrow + title on the left; wallet and extra actions on the right. */
export const Header: React.FC<{
  engine: GameEngine;
  eyebrow?: string;
  title?: string;
  back?: boolean;
  right?: React.ReactNode;
}> = ({ engine, eyebrow, title, back = true, right }) => (
  <header className="rz-header">
    <div className="rz-row" style={{ gap: 16 }}>
      {back && <IconButton icon="back" label="Back" onClick={() => engine.back()} />}
      <div className="rz-col" style={{ gap: 6 }}>
        {eyebrow && <span className="rz-eyebrow">{eyebrow}</span>}
        {title && <h1 className="rz-h1">{title}</h1>}
      </div>
    </div>
    <div className="rz-row">
      {right}
      <Wallet engine={engine} />
    </div>
  </header>
);

export const Button: React.FC<{
  kind?: 'primary' | 'light' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  icon?: string;
  disabled?: boolean;
  onClick?: () => void;
  testId?: string;
  children: React.ReactNode;
}> = ({ kind = 'ghost', size = 'md', block, icon, disabled, onClick, testId, children }) => (
  <button
    type="button"
    data-testid={testId}
    className={`rz-btn ${kind === 'ghost' ? '' : kind} ${size === 'md' ? '' : size} ${block ? 'block' : ''}`}
    disabled={disabled}
    onClick={onClick}
  >
    {icon && <GameIcon name={icon} className="w-5 h-5" />}
    {children}
  </button>
);

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="rz-tabs" role="tablist">
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={o.id === value} className={`rz-tab ${o.id === value ? 'on' : ''}`} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, tall }: {
  value: T;
  options: { id: T; label: React.ReactNode; sub?: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  tall?: boolean;
}) {
  return (
    <div className={`rz-seg ${tall ? 'tall' : ''}`}>
      {options.map((o) => (
        <button key={String(o.id)} type="button" disabled={o.disabled} className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
          {o.sub && <small>{o.sub}</small>}
        </button>
      ))}
    </div>
  );
}

export const Field: React.FC<{ label: string; children: React.ReactNode; aside?: React.ReactNode }> = ({ label, children, aside }) => (
  <div className="rz-col" style={{ gap: 8 }}>
    <div className="rz-spread"><span className="rz-eyebrow">{label}</span>{aside}</div>
    {children}
  </div>
);

/** A 0..1 stat bar with its value. */
export const Stat: React.FC<{ label: string; value: number; text?: string }> = ({ label, value, text }) => (
  <div className="rz-stat">
    <div className="l"><span>{label}</span><b>{text ?? Math.round(value * 100)}</b></div>
    <div className="rz-bar"><i style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} /></div>
  </div>
);

export const Pips: React.FC<{ n: number; of: number }> = ({ n, of }) => (
  <div className="rz-pips">{Array.from({ length: of }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</div>
);

export const Tag: React.FC<{ kind?: 'solid' | 'red' | 'redsolid'; children: React.ReactNode }> = ({ kind, children }) => (
  <span className={`rz-tag ${kind ?? ''}`}>{children}</span>
);

export const Dot: React.FC<{ color: number | string }> = ({ color }) => (
  <span className="rz-dot" style={{ background: typeof color === 'number' ? hexColor(color) : color }} />
);

/** Big image tile for menus, tracks and chapters. */
export const Tile: React.FC<{
  title: string;
  caption?: string;
  eyebrow?: React.ReactNode;
  corner?: React.ReactNode;
  image?: string | null;
  tint?: string;
  on?: boolean;
  hero?: boolean;
  locked?: boolean;
  testId?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  onDoubleClick?: () => void;
}> = ({ title, caption, eyebrow, corner, image, tint, on, hero, locked, testId, style, onClick, onDoubleClick }) => (
  <button
    type="button"
    data-testid={testId}
    className={`rz-tile ${on ? 'on' : ''} ${hero ? 'hero' : ''} ${locked ? 'locked' : ''}`}
    style={{ ...bg(image ?? null, tint), ...style }}
    onClick={locked ? undefined : onClick}
    onDoubleClick={locked ? undefined : onDoubleClick}
  >
    {(eyebrow || corner) && (
      <span className="rz-tile-top">
        <span className="rz-eyebrow" style={{ color: hero ? 'rgba(255,255,255,0.85)' : undefined }}>{eyebrow}</span>
        {corner}
      </span>
    )}
    <span className="t">{title}</span>
    {caption && <span className="c">{caption}</span>}
  </button>
);

export const KeyHints: React.FC<{ engine: GameEngine; hints: [string, string][] }> = ({ engine, hints }) => (
  <div className="rz-keys">
    {hints.map(([k, label]) => (
      <span key={label}><kbd>{engine.input.padConnected ? padKey(engine, k) : k}</kbd>{label}</span>
    ))}
  </div>
);

function padKey(engine: GameEngine, k: string): string {
  const l = engine.input.labels as unknown as Record<string, string>;
  if (k === 'ENTER') return l.confirm ?? 'A';
  if (k === 'ESC') return l.back ?? 'B';
  return k;
}
