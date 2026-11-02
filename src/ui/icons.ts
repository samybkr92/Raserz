// Game icon set and country flags as inline SVG (no emoji anywhere on screen).
// Icons: 24×24, filled shapes in currentColor with darker details; flags: 3:2 vector drawings.

const P = (d: string, fill = 'currentColor') => `<path d="${d}" fill="${fill}"/>`;
const C = (cx: number, cy: number, r: number, fill = 'currentColor') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
const R = (x: number, y: number, w: number, h: number, fill = 'currentColor', rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const S = (d: string, w = 2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const DK = 'rgba(0,0,0,0.35)';

function star(cx: number, cy: number, r: number, fill = 'currentColor', rot = -90): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = ((rot + i * 36) * Math.PI) / 180, rr = i % 2 ? r * 0.42 : r;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
}

const ICONS: Record<string, string> = {
  // ---- menus
  campaign: P('M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z') + P('M9 3v16M15 5v16', 'none') + S('M9 3.5v15.5M15 5v16', 1.4).replace('currentColor', DK) + C(15.5, 10, 2.6, 'currentColor') + P('M15.5 16l-2.2-4.4h4.4z', 'currentColor'),
  cup: P('M7 3h10v5a5 5 0 0 1-10 0z') + S('M7 5H4v1a3 3 0 0 0 3 3M17 5h3v1a3 3 0 0 1-3 3', 1.8) + R(11, 12, 2, 4) + R(7.5, 16, 9, 2.5, 'currentColor', 1) + R(6, 19, 12, 2.5, 'currentColor', 1),
  globe: C(12, 12, 9) + P('M8 6c2 1 1 3 3 3s2 2 1 3-3 0-3 2 1 3 0 4M15 4c-1 2 1 3 2 3s3 2 2 4M14 14c1 0 2 1 2 3', 'none') + S('M7.5 6.5c2 1.2 1 3 3 3s2 2 1 3-3 0-3 2 1 3 0 4.3M15 3.8c-1 2 1 3 2 3s2.6 1.6 2.4 3.6M13.5 14c1 0 2.3 1.2 2 3.4', 1.5).split('currentColor').join(DK),
  crown: P('M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z') + R(5, 19, 14, 2.5, 'currentColor', 1) + C(12, 13.5, 1.6, DK),
  league: R(3, 12, 5, 9) + R(9.5, 7, 5, 14) + R(16, 14, 5, 7) + star(12, 3.6, 2.4),
  flag: R(3, 3, 2, 18) + P('M5 4h15v10H5z', '#fff') + P('M5 4h3.75v2.5H5zM12.5 4h3.75v2.5H12.5zM8.75 6.5h3.75V9H8.75zM16.25 6.5H20V9h-3.75zM5 9h3.75v2.5H5zM12.5 9h3.75v2.5H12.5zM8.75 11.5h3.75V14H8.75zM16.25 11.5H20V14h-3.75z', '#111'),
  online: C(12, 17, 2.4) + S('M7.5 13.5a6.3 6.3 0 0 1 9 0M4.5 10.5a10.5 10.5 0 0 1 15 0M1.8 7.5a14.6 14.6 0 0 1 20.4 0', 2.2),
  paint: R(8, 8, 9, 13, 'currentColor', 2) + R(10, 4, 5, 4) + R(11, 2, 3, 2.5, DK) + R(8, 12, 9, 3, DK) + P('M4 3l1 1.6M3 7h2M4 11l1-1.6', 'none') + S('M3.5 3.5l1.2 1.4M2.8 7h2.2M3.5 10.6l1.2-1.4', 1.6),
  rims: C(12, 12, 10) + C(12, 12, 6.2, DK) + C(12, 12, 2.4) + S('M12 5.8v3.8M12 14.4v3.8M5.8 12h3.8M14.4 12h3.8M7.6 7.6l2.7 2.7M13.7 13.7l2.7 2.7M16.4 7.6l-2.7 2.7M10.3 13.7l-2.7 2.7', 1.8),
  livery: P('M2 15l3-6h9l4 3h3a1 1 0 0 1 1 1v3H2z') + C(7, 17, 2.6) + C(17, 17, 2.6) + C(7, 17, 1.1, DK) + C(17, 17, 1.1, DK) + P('M6 10h3l-2 4H4zM10 10h2l-2 4H8z', DK),
  underglow: P('M3 12l3-5h10l4 4h1v3H3z') + C(7, 14.5, 2) + C(17, 14.5, 2) + P('M4 18h16l-2 3H6z', 'currentColor') + P('M2 17h20', 'none'),
  drivers: P('M12 2.5a8.5 8.5 0 0 1 8.5 8.5v4.5a2 2 0 0 1-2 2H6a3.5 3.5 0 0 1-3.5-3.5V11A8.5 8.5 0 0 1 12 2.5z') + P('M5.5 9.5h10.8a2.2 2.2 0 0 1 2.2 2.2v.8a2 2 0 0 1-2 2H7.5a2 2 0 0 1-2-2z', '#000') + R(6, 19, 12, 2.6, 'currentColor', 1.3),
  shop: P('M2 3h3.5l2.6 11.5h11L21 6H6.4') + C(9, 19, 2) + C(17.5, 19, 2) + P('M7.2 7h12.5l-1.8 6H8.6z', DK),
  help: C(12, 12, 10) + P('M9.2 9.3a2.9 2.9 0 1 1 4 2.7c-.9.4-1.2.9-1.2 1.9v.6', 'none') + S('M9.2 9.3a2.9 2.9 0 1 1 4 2.7c-.9.4-1.2.9-1.2 1.9v.6', 2.2).replace('currentColor', '#000') + C(12, 17.4, 1.3, '#000'),
  settings: P('M10.3 2h3.4l.5 2.6 1.8.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.8 2.6.5v3.4l-2.6.5-.8 1.8 1.5 2.2-2.4 2.4-2.2-1.5-1.8.8-.5 2.6h-3.4l-.5-2.6-1.8-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.8L2 13.7v-3.4l2.6-.5.8-1.8-1.5-2.2 2.4-2.4 2.2 1.5 1.8-.8z') + C(12, 12, 3.4, '#000'),
  coin: C(12, 12, 10) + C(12, 12, 7.6, '#000') + C(12, 12, 6.2) + P('M12 7.6l1.4 2.9 3.2.4-2.3 2.2.6 3.2L12 14.8l-2.9 1.5.6-3.2-2.3-2.2 3.2-.4z', '#000'),
  gem: P('M7 3h10l5 6-10 12L2 9z') + P('M2 9h20', 'none') + S('M7 3l2.5 6L12 3l2.5 6L17 3M2 9h20M9.5 9L12 21l2.5-12', 1.1).replace('currentColor', '#000'),
  lock: R(5, 10, 14, 11, 'currentColor', 2) + S('M8 10V7a4 4 0 0 1 8 0v3', 2.4) + C(12, 15.5, 1.8, DK),
  check: P('M2.5 12.5l3-3 4.5 4.5 9-9 3 3-12 12z'),
  back: P('M15.5 3l3 3-6 6 6 6-3 3-9-9z'),
  next: P('M8.5 3l-3 3 6 6-6 6 3 3 9-9z'),
  play: P('M6 3l15 9-15 9z'),
  boss: P('M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z') + C(12, 14, 2, DK),
  elimination: P('M12 2a8 8 0 0 1 8 8c0 3-1.5 5-3.5 6v3a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2v-3C5.5 15 4 13 4 10a8 8 0 0 1 8-8z') + C(8.7, 10.5, 2.2, '#000') + C(15.3, 10.5, 2.2, '#000') + P('M12 13l1.3 2.4h-2.6z', '#000') + R(10.3, 18, 1.2, 3, '#000') + R(12.6, 18, 1.2, 3, '#000'),
  chrono: C(12, 13.5, 8.5) + R(10, 2, 4, 2.6, 'currentColor', 1) + R(11.2, 4, 1.6, 2) + C(12, 13.5, 6.4, '#000') + S('M12 13.5V9.2M12 13.5l3 2', 2),
  trophy: P('M7 3h10v5a5 5 0 0 1-10 0z') + S('M7 5H4v1a3 3 0 0 0 3 3M17 5h3v1a3 3 0 0 1-3 3', 1.8) + R(11, 12, 2, 4) + R(7, 17, 10, 4, 'currentColor', 1) + star(12, 7, 2.6, DK),
  star: star(12, 12.5, 10),
  bolt: P('M13.5 2L4 13.5h6.5L9 22l11-12.5h-6.5z'),
  gift: R(3, 9, 18, 4.5, 'currentColor', 1) + R(4.5, 13.5, 15, 8) + R(10.6, 9, 2.8, 12.5, DK) + P('M12 9c-2-4-6.5-5.5-6.8-3S9 9 12 9zM12 9c2-4 6.5-5.5 6.8-3S15 9 12 9z'),
  nitro: P('M9 2h6v3l2 2v13a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V7l2-2z') + R(7, 10, 10, 4, 'currentColor') + R(10, 2.6, 4, 1.6, DK),
  warning: P('M12 2l10.5 19h-21z') + R(10.8, 8.5, 2.4, 7, '#000', 1) + C(12, 18, 1.4, '#000'),
  harmony: star(12, 12, 10.5) + star(19, 4.5, 3) + star(4.5, 19.5, 2.4),
  drag: P('M9 11V4.5a1.8 1.8 0 0 1 3.6 0V10l5.6 1.2a2 2 0 0 1 1.6 2.3L18.6 21H9.2L5 15.4a1.8 1.8 0 0 1 2.7-2.3z') + S('M3 5l-1.5 1.5L3 8M21 5l1.5 1.5L21 8', 1.6),
  tilt: R(7, 2, 10, 20, 'currentColor', 2.5) + R(8.6, 4.6, 6.8, 13, '#000', 1) + S('M2 8a10 10 0 0 0 0 8M22 8a10 10 0 0 1 0 8', 1.8),
  sound: P('M3 9h4l5-4v14l-5-4H3z') + S('M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12', 2),
  mute: P('M3 9h4l5-4v14l-5-4H3z') + S('M15.5 9l5 6M20.5 9l-5 6', 2.2),
  install: P('M10.5 2h3v10.5l3.5-3.5 2.1 2.1L12 18.2l-7.1-7.1L7 9l3.5 3.5z') + R(3, 19, 18, 3, 'currentColor', 1),
  reset: S('M4.5 12a7.5 7.5 0 1 0 2.4-5.5', 2.6) + P('M3 3.5v6.5h6.5z'),
  host: R(3, 4, 18, 12, 'currentColor', 2) + R(5, 6, 14, 8, '#000') + R(9, 17, 6, 2) + R(6, 19.5, 12, 2, 'currentColor', 1) + C(12, 10, 2, 'currentColor'),
  join: P('M10 3h9a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-9v-3h8V6h-8z') + P('M2 10.5h9V7l5.5 5-5.5 5v-3.5H2z'),
  pause: R(5, 3, 5, 18, 'currentColor', 1.5) + R(14, 3, 5, 18, 'currentColor', 1.5),
  brake: P('M3 8h18v8H3z') + R(5, 10, 14, 4, '#000'),
  forward: P('M3 9h11V4l8 8-8 8v-5H3z'),
  reverse: P('M21 9H10V4l-8 8 8 8v-5h11z'),
  car: P('M2 15l3-6h9l4 3h3a1 1 0 0 1 1 1v3H2z') + C(7, 17, 2.6) + C(17, 17, 2.6) + C(7, 17, 1.1, DK) + C(17, 17, 1.1, DK) + P('M6.5 10h6.5l2 2H5.5z', DK),
  tuning: P('M14.7 3.3a5 5 0 0 0-6.6 6.2L2.5 15.1a2 2 0 0 0 0 2.8l3.6 3.6a2 2 0 0 0 2.8 0l5.6-5.6a5 5 0 0 0 6.2-6.6l-3.1 3.1-3.3-.8-.8-3.3z'),
  badge: P('M12 2l2.6 2 3.3-.3.9 3.2 2.9 1.6-1.1 3.1 1.1 3.1-2.9 1.6-.9 3.2-3.3-.3L12 22l-2.6-2-3.3.3-.9-3.2-2.9-1.6 1.1-3.1-1.1-3.1 2.9-1.6.9-3.2 3.3.3z') + star(12, 12, 5, DK),
  relic: C(12, 12, 10) + C(12, 12, 7.5, '#000') + S('M12 12V6.8M12 12l3.6 2.2', 2),
  // ---- power-up pods (zero yellow colors)
  'plasma-nitro': P('M12 2c1 4 6 5.5 6 11a6 6 0 0 1-12 0c0-3 2-4.5 2.5-7 1.5 1.5 1.5 3 1.5 3s2-2.5 2-7z', '#06b6d4') + P('M12 12c.6 2 3 2.7 3 5.4a3 3 0 0 1-6 0c0-1.6 1-2.2 1.3-3.5.7.7.8 1.5.8 1.5s.9-1.2.9-3.4z', '#e0f2fe'),
  'plasma-seeker': P('M20.5 3.5c-5 0-9 2.5-11.5 7l-3 .5-3 3 4 1 3 3 1 4 3-3 .5-3c4.5-2.5 7-6.5 7-11.5z', '#e8edf6') + C(15, 9, 2, '#38bdf8') + P('M5.5 16l-3 5.5 5.5-3z', '#f43f5e'),
  'gravity-well': S('M12 12m-1.6 0a1.6 1.6 0 1 0 3.2 0a3.6 3.6 0 1 0-7 1a5.6 5.6 0 1 0 10.4-3a7.6 7.6 0 1 0-12.2 8', 2.2).split('currentColor').join('#b48cff'),
  'reflect-aegis': P('M12 2l8.5 3v6.5c0 5-3.6 8.8-8.5 10.5-4.9-1.7-8.5-5.5-8.5-10.5V5z', '#38bdf8') + P('M12 5l5.5 2v4.5c0 3.4-2.3 6-5.5 7.3z', '#e0f2fe'),
  'pulse-mine': C(12, 13, 6.5, '#3a3f4a') + P('M12 2.5v4M12 19.5v2M3 13h3M18 13h3M5.6 6.6l2.3 2.3M16.1 17.1l1.6 1.6M18.4 6.6l-2.3 2.3M7.9 17.1l-1.6 1.6', 'none') + S('M12 3v3.6M3.5 13h3M17.5 13h3M5.9 6.9l2.2 2.2M18.1 6.9l-2.2 2.2', 2.2).split('currentColor').join('#3a3f4a') + C(12, 13, 2.3, '#f43f5e'),
  'kinetic-wave': star(12, 12, 10.5, '#38bdf8', -90) + star(12, 12, 5.5, '#e0f2fe', -72),
  'toxic-mist': P('M6.5 18.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 17.5 8a5.2 5.2 0 0 1 .5 10.5z', '#10b981') + C(9, 14, 1.4, '#065f46') + C(14.5, 13, 1.1, '#065f46'),
  'mag-tether': P('M4 3h5v8a3 3 0 0 0 6 0V3h5v8a8 8 0 0 1-16 0z', '#f43f5e') + R(4, 3, 5, 3.5, '#e8edf6') + R(15, 3, 5, 3.5, '#e8edf6'),
  'overload-bolt': P('M13.5 2L4 13.5h6.5L9 22l11-12.5h-6.5z', '#38bdf8'),
  'steel-spikes': P('M2 20l2.5-9L7 20zM7 20l2.5-12L12 20zM12 20l2.5-9L17 20zM17 20l2.5-12L22 20z', '#c8d0dc') + R(1.5, 19.5, 21, 2.5, '#6a7384'),
  'frost-cannon': S('M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5', 2.3).split('currentColor').join('#67e8f9'),
  'piston-ram': R(2, 9, 9, 6, '#8a94a6', 1) + R(11, 10.5, 6, 3, '#c8d0dc') + R(17, 6, 5, 12, '#f97316', 1),
  'mud-splat': P('M12 4c1.5 0 2 2 3 2.5s3-1 4 .5-1 2.5-.5 3.5 3 1 2.5 3-3 1-3.5 2.5 1 3.5-.5 4.5-3-1-4.5-1-2.5 2.5-4 1.5 0-2.5-1.5-3.5-3.5.5-4-1 2-2.5 1.5-3.5-2.5-1.5-1.5-3 2.5 0 3.5-1-1-3 .5-4 2.5.5 3.5-1z', '#6366f1'),
  'glider-booster': P('M12 9L1 14l3 1 8-3 8 3 3-1z', '#38bdf8') + P('M10.5 5h3l1 9h-5z', '#e8edf6') + P('M10.5 14h3l-1.5 6z', '#f43f5e'),
  'double-pod': R(2, 8, 11, 11, '#ec4899', 2) + R(11, 4, 11, 11, '#38bdf8', 2) + R(15.5, 4, 2, 11, DK),
  'slime-slick': P('M2 18c2-4 5-3 7-6s3-6 5-6 1 4 3 6 5 2 5 6-5 3-10 3-12 1-10-3z', '#14b8a6') + C(9, 15, 1.4, '#99f6e4') + C(15, 12, 1, '#99f6e4'),
  'hack-drone': P('M3 12.5c0-2 4-3.5 9-3.5s9 1.5 9 3.5-4 3.5-9 3.5-9-1.5-9-3.5z', '#8a94a6') + P('M7.5 9.5a4.5 4.5 0 0 1 9 0z', '#38bdf8') + C(7, 13, 1, '#f43f5e') + C(12, 13.8, 1, '#f43f5e') + C(17, 13, 1, '#f43f5e'),
  'concrete-barrier': R(2, 6, 9, 6, '#94a3b8') + R(13, 6, 9, 6, '#64748b') + R(2, 13, 5, 6, '#64748b') + R(8, 13, 9, 6, '#94a3b8') + R(18, 13, 4, 6, '#64748b'),
  'siphon-beam': R(6, 4, 12, 18, '#3a3f4a', 2) + R(10, 2, 4, 2.5, '#3a3f4a') + R(8, 13, 8, 7, '#10b981') + R(8, 6, 8, 6, '#20262f'),
  'parachute-trap': P('M2 11a10 9 0 0 1 20 0c-1.5-1-3-1-4 0-1.5-1-3-1-4 0-1-1-3-1-4 0-1-1-2.5-1-4 0-1.5-1-3-1-4 0z', '#ec4899') + S('M3 11l9 9M21 11l-9 9M12 11v9', 1.2) + R(10, 19, 4, 3, '#e8edf6'),
  'spring-board': S('M4 6l16 2.5L4 11l16 2.5L4 16l16 2.5', 2.6).split('currentColor').join('#38bdf8') + R(2, 19, 20, 3, '#8a94a6', 1),
  'web-launcher': S('M12 2v20M2 12h20M5 5l14 14M19 5L5 19', 1.3) + S('M12 6.5l4 1.5 1.5 4-1.5 4-4 1.5-4-1.5-1.5-4 1.5-4zM12 3.5l6 2.5 2.5 6-2.5 6-6 2.5-6-2.5-2.5-6 2.5-6z', 1.3),
  'phase-shift': P('M12 2a8 8 0 0 1 8 8v12l-2.7-2-2.6 2-2.7-2-2.7 2-2.6-2L4 22V10a8 8 0 0 1 8-8z', '#e8edf6') + C(9, 10, 1.6, '#16213c') + C(15, 10, 1.6, '#16213c'),
  'tick-tock-bomb': C(11, 14, 7.5, '#3a3f4a') + R(12.5, 4, 3, 4, '#3a3f4a') + P('M15 4c1-2.5 3.5-2 4-1', 'none') + S('M15 4c1-2.5 3.5-2 4.5-1', 1.6).replace('currentColor', '#f97316') + C(19.8, 2.6, 1.4, '#f43f5e') + C(11, 14, 4.2, '#e8edf6') + S('M11 14v-2.6M11 14l1.8 1.2', 1.5).split('currentColor').join('#16213c'),
  'inferno-line': P('M4 21c-2-3 0-6 2-8 0 2 1 3 2 3-1-4 2-7 4-10 0 3 2 5 3 6 0-1 1-2 2-3 1 3 3 5 3 8z', '#f43f5e') + P('M8 21c-1-2 0-4 1.5-5 0 1.5 1 2 1.5 2-.5-2.5 1-4.5 2.5-6 0 2 1.5 3.5 2 4.5.5-.5 1-1 1.5-2 .5 2 1.5 4 1 6.5z', '#38bdf8'),
};

/** Inline SVG icon (24×24, currentColor). */
export function icon(name: string, cls = ''): string {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] ?? ICONS.star}</svg>`;
}

// ---------- flags ----------

/** Resolves either a 2-letter ISO code ("DZ") or legacy regional indicator into uppercase ISO ("DZ"). */
export function isoOf(val: string): string {
  if (!val) return 'EU';
  const trimmed = val.trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(trimmed)) return trimmed;
  const cps = Array.from(val).map((c) => (c.codePointAt(0) ?? 0) - 0x1f1e6 + 65);
  return cps.length === 2 && cps.every((c) => c >= 65 && c <= 90) ? String.fromCharCode(...cps) : 'EU';
}

const hb = (cols: string[]) => cols.map((c, i) => R(0, (i * 20) / cols.length, 30, 20 / cols.length + 0.05, c)).join('');
const vb = (cols: string[]) => cols.map((c, i) => R((i * 30) / cols.length, 0, 30 / cols.length + 0.05, 20, c)).join('');
const unionJack = (w: number, h: number) => R(0, 0, w, h, '#012169') +
  `<path d="M0 0L${w} ${h}M${w} 0L0 ${h}" stroke="#fff" stroke-width="${h * 0.2}"/>` +
  `<path d="M0 0L${w} ${h}M${w} 0L0 ${h}" stroke="#c8102e" stroke-width="${h * 0.07}"/>` +
  `<path d="M${w / 2} 0V${h}M0 ${h / 2}H${w}" stroke="#fff" stroke-width="${h * 0.33}"/>` +
  `<path d="M${w / 2} 0V${h}M0 ${h / 2}H${w}" stroke="#c8102e" stroke-width="${h * 0.2}"/>`;

const FLAGS: Record<string, string> = {
  DZ: R(0, 0, 15, 20, '#006233') + R(15, 0, 15, 20, '#fff') + C(15.5, 10, 5.4, '#d21034') + C(17, 10, 4.4, '#fff') + star(18.6, 10, 2.4, '#d21034', 0),
  JP: R(0, 0, 30, 20, '#fff') + C(15, 10, 6, '#bc002d'),
  CA: R(0, 0, 30, 20, '#fff') + R(0, 0, 7.5, 20, '#d52b1e') + R(22.5, 0, 7.5, 20, '#d52b1e') + P('M15 4l1.2 2.4 1.6-.6-.4 3.4 2-1.6.6 1.6 2-.4-1 2.2 1 .8-4 2.6.4 1.4-3-.4V18h-.8v-2.8l-3 .4.4-1.4-4-2.6 1-.8-1-2.2 2 .4.6-1.6 2 1.6-.4-3.4 1.6.6z', '#d52b1e'),
  GB: unionJack(30, 20),
  MA: R(0, 0, 30, 20, '#c1272d') + `<polygon points="15,5.2 16.5,9.6 21,9.6 17.3,12.3 18.7,16.6 15,13.9 11.3,16.6 12.7,12.3 9,9.6 13.5,9.6" fill="none" stroke="#006233" stroke-width="1"/>`,
  DE: hb(['#000', '#dd0000', '#f97316']),
  CR: R(0, 0, 30, 20, '#002b7f') + R(0, 3.33, 30, 13.33, '#fff') + R(0, 6.67, 30, 6.67, '#ce1126'),
  AU: R(0, 0, 30, 20, '#012169') + `<g>${unionJack(15, 10)}</g>` + star(7.5, 15, 2.4, '#fff') + star(22.5, 4.5, 1.3, '#fff') + star(19.5, 9, 1.3, '#fff') + star(25.5, 8, 1.3, '#fff') + star(22.5, 16, 1.4, '#fff'),
  ZA: R(0, 0, 30, 10, '#de3831') + R(0, 10, 30, 10, '#002395') + P('M0 0l12 10L0 20z', '#fff') + P('M0 2.5l9.5 7.5L0 17.5z', '#007a4d') + P('M0 4l8 6-8 6z', '#000') + `<path d="M0 0l12 10L0 20M12 10h18" stroke="#fff" stroke-width="6" fill="none"/><path d="M0 0l12 10L0 20M12 10h18" stroke="#007a4d" stroke-width="3.6" fill="none"/>` + P('M0 4l8 6-8 6z', '#000'),
  MN: vb(['#c4272f', '#015197', '#c4272f']) + R(3.6, 4, 2.8, 2.4, '#f8fafc') + C(5, 9, 1.4, '#f8fafc') + R(3.6, 11, 2.8, 5, '#f8fafc'),
  SA: R(0, 0, 30, 20, '#006c35') + P('M7 7.5c2 1 4-1 6 0s4-1 6 0 3-.6 4 0M7 10c2 1 4-1 6 0s4-1 6 0 3-.6 4 0', 'none') + `<path d="M7 7.5c2 1 4-1 6 0s4-1 6 0 3-.6 4 0M7 10c2 1 4-1 6 0s4-1 6 0 3-.6 4 0" stroke="#fff" stroke-width="1" fill="none"/>` + R(8, 13.5, 14, 0.9, '#fff') + P('M22 13l2 1-2 1z', '#fff'),
  ET: hb(['#078930', '#38bdf8', '#da121a']) + C(15, 10, 4.2, '#0f47af') + star(15, 10.2, 3, '#f8fafc'),
  MX: vb(['#006847', '#fff', '#ce1126']) + C(15, 10, 2.8, '#8a5a2a') + P('M13 12h4l-2 2z', '#006847'),
  BR: R(0, 0, 30, 20, '#009c3b') + P('M15 2.5L27 10 15 17.5 3 10z', '#38bdf8') + C(15, 10, 4.6, '#002776') + `<path d="M10.6 9.2c3-1 6-1 8.8.6" stroke="#fff" stroke-width="0.9" fill="none"/>`,
  CN: R(0, 0, 30, 20, '#de2910') + star(5.5, 5.5, 3, '#f8fafc') + star(10.5, 2.5, 1, '#f8fafc') + star(12.5, 4.8, 1, '#f8fafc') + star(12.5, 7.8, 1, '#f8fafc') + star(10.5, 10, 1, '#f8fafc'),
  FR: vb(['#002395', '#fff', '#ed2939']),
  AE: hb(['#00732f', '#fff', '#000']) + R(0, 0, 8, 20, '#ff0000'),
  US: Array.from({ length: 13 }, (_, i) => R(0, (i * 20) / 13, 30, 20 / 13 + 0.05, i % 2 ? '#fff' : '#b22234')).join('') + R(0, 0, 12, 10.77, '#3c3b6e') +
    Array.from({ length: 20 }, (_, i) => C(1.5 + (i % 5) * 2.25 + (Math.floor(i / 5) % 2) * 1.1, 1.6 + Math.floor(i / 5) * 2.4, 0.45, '#fff')).join(''),
  IT: vb(['#009246', '#fff', '#ce2b37']),
  GR: Array.from({ length: 9 }, (_, i) => R(0, (i * 20) / 9, 30, 20 / 9 + 0.05, i % 2 ? '#fff' : '#0d5eaf')).join('') + R(0, 0, 11.1, 11.1, '#0d5eaf') + R(4.44, 0, 2.22, 11.1, '#fff') + R(0, 4.44, 11.1, 2.22, '#fff'),
  ES: R(0, 0, 30, 20, '#aa151b') + R(0, 5, 30, 10, '#f97316') + R(7, 7.5, 3.4, 5, '#aa151b', 0.8),
  EG: hb(['#ce1126', '#fff', '#000']) + P('M15 8.2l2 1.6-.6 2.4h-2.8l-.6-2.4z', '#94a3b8'),
  MC: hb(['#ce1126', '#ffffff']),
  NO: R(0, 0, 30, 20, '#ba0c2f') + R(8, 0, 5, 20, '#fff') + R(0, 7.5, 30, 5, '#fff') + R(9.25, 0, 2.5, 20, '#00205b') + R(0, 8.75, 30, 2.5, '#00205b'),
  TR: R(0, 0, 30, 20, '#e30a17') + C(12, 10, 5, '#fff') + C(13.5, 10, 4, '#e30a17') + star(18, 10, 2.2, '#fff', 0),
  IN: hb(['#ff671f', '#ffffff', '#046a38']) + C(15, 10, 2.6, '#06038d'),
  KR: R(0, 0, 30, 20, '#fff') + C(15, 10, 4.8, '#cd2e3a') + P('M10.2 10a4.8 4.8 0 0 0 9.6 0 2.4 2.4 0 0 1-4.8 0 2.4 2.4 0 0 0-4.8 0z', '#0047a0'),
  SG: hb(['#ef3340', '#ffffff']) + C(6.5, 5.2, 3.2, '#fff') + C(7.7, 5.2, 2.8, '#ef3340'),
  AR: hb(['#74acdf', '#ffffff', '#74acdf']) + C(15, 10, 2.2, '#38bdf8'),
  NZ: R(0, 0, 30, 20, '#00247d') + `<g>${unionJack(15, 10)}</g>` + star(22.5, 4.5, 1.4, '#cc142b') + star(19.5, 9, 1.4, '#cc142b') + star(25.5, 8.5, 1.4, '#cc142b') + star(22.5, 15.5, 1.5, '#cc142b'),
  EU: R(0, 0, 30, 20, '#003399') + Array.from({ length: 12 }, (_, i) => star(15 + Math.cos((i * Math.PI) / 6) * 6, 10 + Math.sin((i * Math.PI) / 6) * 6, 1.1, '#38bdf8')).join(''),
};

/** A country flag as a small 3:2 SVG chip (takes ISO code or flag). */
export function flag(codeOrFlag: string, cls = ''): string {
  const code = isoOf(codeOrFlag);
  const body = FLAGS[code] ?? R(0, 0, 30, 20, '#8a94a6');
  return `<svg class="fl ${cls}" viewBox="0 0 30 20" aria-hidden="true"><clipPath id="fc-${code}"><rect width="30" height="20" rx="2"/></clipPath><g clip-path="url(#fc-${code})">${body}</g></svg>`;
}

/** Standalone flag SVG document (for drawing into canvases, e.g. car liveries). */
export function flagSvg(codeOrFlag: string): string {
  const body = FLAGS[isoOf(codeOrFlag)] ?? R(0, 0, 30, 20, '#8a94a6');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" width="300" height="200">${body}</svg>`;
}

/** Continent badge: a globe icon. */
export const continentIcon = (): string => icon('globe');
