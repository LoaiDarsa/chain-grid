/**
 * Hand-drawn icon set. Every helper, reward, goal and perk has ONE picture,
 * used everywhere it appears (button, goal bar, perk card, tutorial, reward
 * animation), so players learn them by sight.
 * All icons: 32×32 viewBox, flat candy colours, dark outline to match the tiles.
 */
const L = "#2a1536"; // outline

const svg = (body: string, size: number, label?: string) =>
  `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 32 32" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

const PATHS = {
  hammer: `<g transform="rotate(-35 16 16)">
      <rect x="14" y="11" width="4.5" height="19" rx="2" fill="#d99a5b" stroke="${L}" stroke-width="2"/>
      <path d="M6 5.5h17l3.5 2.5v4l-3.5 2.5H6a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 6 5.5z" fill="#b9b3c4" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
      <rect x="7.5" y="7.5" width="13" height="2.5" rx="1.2" fill="#fff" opacity=".55"/>
    </g>`,
  bomb: `<circle cx="14" cy="19" r="10" fill="#3b2d4a" stroke="${L}" stroke-width="2"/>
    <circle cx="10.5" cy="15.5" r="3" fill="#fff" opacity=".35"/>
    <rect x="17" y="6.5" width="6" height="5" rx="1.5" transform="rotate(35 20 9)" fill="#8d8499" stroke="${L}" stroke-width="2"/>
    <path d="M22 7c1.5-2.5 3.5-3 5-2" fill="none" stroke="${L}" stroke-width="2" stroke-linecap="round"/>
    <path d="M27.5 1.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="#ffd84d" stroke="${L}" stroke-width="1.2"/>`,
  swap: `<rect x="1.5" y="12" width="12.5" height="12.5" rx="3.2" fill="#7be0b5" stroke="${L}" stroke-width="2"/>
    <text x="7.75" y="22" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="600" font-size="10" fill="${L}">1</text>
    <rect x="18" y="12" width="12.5" height="12.5" rx="3.2" fill="#6cc6ff" stroke="${L}" stroke-width="2"/>
    <text x="24.25" y="22" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="600" font-size="10" fill="${L}">2</text>
    <path d="M8 9.5C10 3.8 22 3.8 24 9.5" fill="none" stroke="#ff4f8b" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M4.6 7.4l3.6 2.8 2.4-3.9M27.4 7.4l-3.6 2.8-2.4-3.9" fill="none" stroke="#ff4f8b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,
  rock: `<path d="M5 22l3-10 7-5 9 3 4 9-3 7-12 1z" fill="#8d8499" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M10 13l5-3 5 2" fill="none" stroke="#fff" stroke-width="2" opacity=".45" stroke-linecap="round"/>
    <path d="M17 17l3 3-2 4" fill="none" stroke="${L}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`,
  flame: `<path d="M16 29c-6 0-9-4-9-9 0-6 5-8 5-14 4 2 6 5 6 8 1-1 2-3 2-5 3 3 5 6 5 11 0 5-3 9-9 9z" fill="#ff7f6e" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M16 27c-3 0-4.5-2-4.5-4.5 0-3 2.5-4 3-7 2.5 2 5.5 3.5 5.5 7 0 2.5-1.5 4.5-4 4.5z" fill="#ffd84d"/>`,
  star: `<path d="M16 3l3.9 8 8.6 1.2-6.3 6 1.6 8.6L16 22.7l-7.8 4.1 1.6-8.6-6.3-6 8.6-1.2z" fill="#ffd84d" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>`,
  tileUp: `<rect x="5" y="7" width="22" height="22" rx="6" fill="#7be0b5" stroke="${L}" stroke-width="2"/>
    <path d="M16 23V12M11 16.5l5-5 5 5" fill="none" stroke="${L}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  smash: `<path d="M7 24l2.5-8 6-4 7 2.5 3 7-2.5 5.5-10 .5z" fill="#8d8499" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M16 3v5M25 6l-3 4M7 6l3 4M29 14h-4M3 14h4" stroke="#ff4f8b" stroke-width="2.5" stroke-linecap="round"/>`,
  chain: `<rect x="3" y="11" width="15" height="10" rx="5" fill="none" stroke="#b79cff" stroke-width="4"/>
    <rect x="14" y="11" width="15" height="10" rx="5" fill="none" stroke="#6cc6ff" stroke-width="4"/>
    <rect x="3" y="11" width="15" height="10" rx="5" fill="none" stroke="${L}" stroke-width="1" opacity=".5"/>`,
  room: `<rect x="9" y="9" width="14" height="14" rx="3" fill="#6cc6ff" stroke="${L}" stroke-width="2"/>
    <path d="M4 9V4h5M23 4h5v5M28 23v5h-5M9 28H4v-5" fill="none" stroke="${L}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  pickaxe: `<rect x="14.5" y="9" width="4" height="21" rx="1.8" transform="rotate(-40 16.5 19)" fill="#d99a5b" stroke="${L}" stroke-width="2"/>
    <path d="M4 12C9 4 20 2 28 7c-6-1-12 0-17 3z" fill="#b9b3c4" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>`,
  shield: `<path d="M16 3l11 4v8c0 7-5 12-11 14C10 27 5 22 5 15V7z" fill="#b79cff" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M16 23c-3 0-4.5-2-4.5-4.5 0-3 2.5-4 3-7 2.5 2 5.5 3.5 5.5 7 0 2.5-1.5 4.5-4 4.5z" fill="#ffd84d" stroke="${L}" stroke-width="1.5" stroke-linejoin="round"/>`,
  snail: `<path d="M3 26h22c3 0 4-2 4-4l-3-1" fill="#bfe86b" stroke="${L}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="14" cy="17" r="8.5" fill="#ffab52" stroke="${L}" stroke-width="2"/>
    <path d="M14 17m-4 0a4 4 0 1 0 4-4" fill="none" stroke="${L}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M25 21l1-8M27.5 21.5l3-7" stroke="${L}" stroke-width="1.6" stroke-linecap="round"/>`,
  eye: `<path d="M2.5 16C6 9.5 11 6.5 16 6.5S26 9.5 29.5 16C26 22.5 21 25.5 16 25.5S6 22.5 2.5 16z" fill="#fff" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="16" cy="16" r="6" fill="#56d6c9" stroke="${L}" stroke-width="2"/>
    <circle cx="16" cy="16" r="2.5" fill="${L}"/><circle cx="18" cy="14" r="1.2" fill="#fff"/>`,
  toolbox: `<path d="M11 10V6.5h10V10" fill="none" stroke="${L}" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="3" y="10" width="26" height="17" rx="3" fill="#ff7f6e" stroke="${L}" stroke-width="2"/>
    <path d="M3 16h26" stroke="${L}" stroke-width="2"/>
    <rect x="13" y="13.5" width="6" height="5" rx="1.5" fill="#ffd84d" stroke="${L}" stroke-width="1.6"/>`,
  lock: `<path d="M10 14v-3a6 6 0 0 1 12 0v3" fill="none" stroke="currentColor" stroke-width="3"/>
    <rect x="7" y="14" width="18" height="14" rx="3" fill="currentColor"/>`,
  warn: `<rect x="2" y="4" width="26" height="26" rx="7" fill="#53316a" stroke="#ff5a5a" stroke-width="2.5" stroke-dasharray="4 3"/>
    <path d="M9 23l2-6 4-3 5 2 2 5-2 4-7 .5z" fill="#8d8499" opacity=".6"/>
    <circle cx="25" cy="7" r="6" fill="#ff4f4f"/>
    <text x="25" y="10.5" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="600" font-size="10" fill="#fff">2</text>`,
  target: `<circle cx="16" cy="16" r="13" fill="#fff" stroke="${L}" stroke-width="2"/>
    <circle cx="16" cy="16" r="8.5" fill="#ff4f8b" stroke="${L}" stroke-width="2"/>
    <circle cx="16" cy="16" r="4" fill="#fff" stroke="${L}" stroke-width="2"/>`,
  nova: `<circle cx="16" cy="16" r="7" fill="#fff" stroke="${L}" stroke-width="2"/>
    <path d="M16 1.5l2.2 7.3L25 4.6l-3.6 6.6 8.1.8-7.2 3.9 6.3 5-7.9-1 1.3 7.9-5.8-5.6L16 30.5l-1.4-7.7-5.8 5.6 1.3-7.9-7.9 1 6.3-5-7.2-3.9 8.1-.8L6.8 4.6l6.9 4.2z" fill="#ffd84d" stroke="${L}" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="16" cy="16" r="5" fill="#fff6c2"/>`,
  pause: `<rect x="8" y="6" width="6" height="20" rx="2" fill="currentColor"/><rect x="18" y="6" width="6" height="20" rx="2" fill="currentColor"/>`,
  leaf: `<path d="M6 26C5 14 13 5 27 5c0 14-8 22-20 21z" fill="#7be0b5" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M7 25C12 19 17 14 23 9" fill="none" stroke="${L}" stroke-width="2" stroke-linecap="round"/>`,
  rise: `<path d="M4 24l8-8 5 5 10-11" fill="none" stroke="#ffab52" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M20 9h8v8" fill="none" stroke="#ffab52" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
  bolt: `<path d="M18 2L6 18h8l-2 12 13-17h-8z" fill="#ffd84d" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>`,
  wind: `<path d="M3 12h17a4 4 0 1 0-4-4M3 18h22a4 4 0 1 1-4 4M3 24h9" fill="none" stroke="#6cc6ff" stroke-width="3.2" stroke-linecap="round"/>`,
  heart: `<path d="M16 28S3 20 3 11.5A6.5 6.5 0 0 1 16 8a6.5 6.5 0 0 1 13 3.5C29 20 16 28 16 28z" fill="#ff7f6e" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M9 12a3 3 0 0 1 3-3" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".6"/>`,
  jump: `<rect x="5" y="13" width="16" height="16" rx="4.5" fill="#b79cff" stroke="${L}" stroke-width="2"/>
    <path d="M13 24v-6M10 20.5l3-3 3 3" fill="none" stroke="${L}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M24 13V4M20.5 7.5l3.5-3.5 3.5 3.5M20.5 12.5l3.5-3.5 3.5 3.5" fill="none" stroke="#ff4f8b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,
  bulb: `<path d="M16 3a9 9 0 0 0-5 16.5V23h10v-3.5A9 9 0 0 0 16 3z" fill="#ffd84d" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M12 26.5h8M13.5 29.5h5" stroke="${L}" stroke-width="2" stroke-linecap="round"/>
    <path d="M12.5 10a4 4 0 0 1 3.5-2.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`,
  undo: `<path d="M11 6L4 13l7 7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M5 13h13a8 8 0 0 1 0 16h-4" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>`,
  restart: `<path d="M26 16a10 10 0 1 1-3-7.1" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M24 3v6.5h-6.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  gear: `<path d="M13.6 3h4.8l.7 3.4 2.3 1 2.9-1.9 3.4 3.4-1.9 2.9 1 2.3 3.4.7v4.8l-3.4.7-1 2.3 1.9 2.9-3.4 3.4-2.9-1.9-2.3 1-.7 3.4h-4.8l-.7-3.4-2.3-1-2.9 1.9-3.4-3.4 1.9-2.9-1-2.3L3 18.4v-4.8l3.4-.7 1-2.3-1.9-2.9 3.4-3.4 2.9 1.9 2.3-1z" fill="currentColor"/>
    <circle cx="16" cy="16" r="4.6" fill="var(--gear-hole, #3b1f4d)"/>`,
  home: `<path d="M4 15L16 4l12 11" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M8 13v14h16V13" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/>`,
  calendar: `<rect x="4" y="6" width="24" height="22" rx="4" fill="#fff" stroke="${L}" stroke-width="2"/>
    <path d="M4 12.5h24" stroke="${L}" stroke-width="2"/><rect x="4" y="6" width="24" height="6.5" rx="3" fill="#ff4f8b" stroke="${L}" stroke-width="2"/>
    <path d="M10 3.5v5M22 3.5v5" stroke="${L}" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M11 20.5l3.5 3.5 7-7" fill="none" stroke="#3aa877" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  check: `<circle cx="16" cy="16" r="13" fill="#7be0b5" stroke="${L}" stroke-width="2"/>
    <path d="M9.5 16.5l4.5 4.5 8.5-9" fill="none" stroke="${L}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  chest: `<rect x="3" y="13" width="26" height="15" rx="3" fill="#ffab52" stroke="${L}" stroke-width="2"/>
    <path d="M3 13c0-6 4-9 13-9s13 3 13 9z" fill="#ffd84d" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <rect x="13" y="11" width="6" height="8" rx="2" fill="#fff6c2" stroke="${L}" stroke-width="2"/>
    <path d="M3 18h26" stroke="${L}" stroke-width="2"/>`,
  palette: `<path d="M16 3C8.5 3 3 8.6 3 15.5 3 22 8 27 14 27c2.5 0 3-1.7 2-3.3-1.2-1.8-.2-3.7 2-3.7h3.5C25.6 20 29 17 29 13 29 7.4 23.4 3 16 3z" fill="#fff" stroke="${L}" stroke-width="2"/>
    <circle cx="9.5" cy="14" r="2.4" fill="#ff7f6e"/><circle cx="13" cy="8.5" r="2.4" fill="#ffd84d"/><circle cx="19.5" cy="8.5" r="2.4" fill="#7be0b5"/><circle cx="23.5" cy="13.5" r="2.4" fill="#6cc6ff"/>`,
  glow: `<rect x="8" y="8" width="16" height="16" rx="4" fill="#ffe58a" stroke="${L}" stroke-width="2"/>
    <rect x="11" y="11" width="6" height="3" rx="1.5" fill="#fff" opacity=".8"/>
    <path d="M16 1.5v4M16 26.5v4M1.5 16h4M26.5 16h4M5.5 5.5l2.6 2.6M23.9 23.9l2.6 2.6M26.5 5.5l-2.6 2.6M8.1 23.9l-2.6 2.6" stroke="#ffb020" stroke-width="2.6" stroke-linecap="round"/>`,
  clearOne: `<rect x="3" y="3" width="26" height="26" rx="6" fill="#3b2d4a" stroke="${L}" stroke-width="2"/>
    <rect x="10.5" y="10.5" width="11" height="11" rx="3" fill="#7be0b5" stroke="${L}" stroke-width="2"/>
    <text x="16" y="19.6" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="600" font-size="9" fill="${L}">1</text>
    <path d="M6.5 6.5l2.5 2.5M25.5 6.5L23 9M6.5 25.5L9 23M25.5 25.5L23 23" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".7"/>`,
  order: `<rect x="5" y="5" width="22" height="25" rx="3.5" fill="#fff" stroke="${L}" stroke-width="2"/>
    <rect x="11" y="2.5" width="10" height="5" rx="2" fill="#b9b3c4" stroke="${L}" stroke-width="2"/>
    <rect x="9" y="11" width="7" height="7" rx="2" fill="#ff9bd0" stroke="${L}" stroke-width="1.6"/>
    <rect x="9" y="20.5" width="7" height="7" rx="2" fill="#ff9bd0" stroke="${L}" stroke-width="1.6"/>
    <path d="M18.5 14.5l2 2 3.5-4M18.5 24l2 2 3.5-4" fill="none" stroke="#2fbf71" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  rock2: `<path d="M4 23l3-11 8-6 10 3 4 10-3 8-13 1z" fill="#8d8499" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="16" cy="17.5" r="6.5" fill="#fff" stroke="${L}" stroke-width="1.8"/>
    <text x="16" y="21.3" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="600" font-size="10" fill="${L}">2</text>`,
  walls: `<rect x="3" y="3" width="26" height="26" rx="5" fill="#53316a" stroke="${L}" stroke-width="2"/>
    <rect x="13.5" y="3" width="5" height="10" fill="#2a1536"/><rect x="13.5" y="19" width="5" height="10" fill="#2a1536"/>
    <rect x="6" y="7" width="6" height="6" rx="1.8" fill="#7be0b5"/><rect x="20" y="19" width="6" height="6" rx="1.8" fill="#6cc6ff"/>`,
  heartbreak: `<path d="M16 28S3 20 3 11.5A6.5 6.5 0 0 1 16 8a6.5 6.5 0 0 1 13 3.5C29 20 16 28 16 28z" fill="#d4cce0" stroke="${L}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M16 8l-2.5 6 4 3-3 5" fill="none" stroke="${L}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, size = 24, label?: string): string {
  return svg(PATHS[name], size, label);
}

/** The picture for each tool / reward. */
export const TOOL_ICON = { hammer: "hammer", bomb: "bomb", swap: "swap" } as const satisfies Record<string, IconName>;

/** The picture for each daily puzzle goal. */
export const GOAL_ICON = { rocks: "smash", make: "tileUp", chain: "chain", clear: "clearOne", glow: "glow", order: "order" } as const satisfies Record<string, IconName>;

/** The picture for each perk. */
export const PERK_ICON = {
  chainReactor: "chain",
  rockCrusher: "pickaxe",
  secondWind: "heart",
  longBreather: "snail",
  novaCore: "nova",
  mergeMaster: "jump",
} as const satisfies Record<string, IconName>;

/** The picture for each pacing phase. */
export const PHASE_ICON = { calm: "leaf", build: "rise", rush: "bolt", breather: "wind" } as const satisfies Record<string, IconName>;
