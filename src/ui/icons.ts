/** Icons on a 24×24 grid, all with the same rounded line. */
const line = (d: string) => `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;
const STAR = "M12 2.8l2.8 5.8 6.4.9-4.6 4.4 1.1 6.3L12 17.2l-5.7 3 1.1-6.3L2.8 9.5l6.4-.9z";
const PATHS = {
  star: `<path d="${STAR}" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
  crown: '<path d="M3.5 18.5l-1-10 5.3 3.6L12 5l4.2 7.1 5.3-3.6-1 10z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  pause: line('<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3.2"/>'),
  close: line('<path d="M6 6l12 12M18 6L6 18"/>'),
  user: line('<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20c.8-4 3.7-6 7.5-6s6.7 2 7.5 6"/>'),
  settings: line('<path d="M4 7h8.5M18.5 7H20M4 17h1.5M11.5 17H20"/><circle cx="15.5" cy="7" r="2.7"/><circle cx="8.5" cy="17" r="2.7"/>'),
  trophy: line('<path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0zM7.5 5.5H4c0 3 1.2 5 3.9 5.3M16.5 5.5H20c0 3-1.2 5-3.9 5.3M12 14v3.5M8.5 20.2h7"/>'),
  tiles: line('<rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2"/><rect x="13.3" y="3.5" width="7.2" height="7.2" rx="2"/><rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2"/><rect x="13.3" y="13.3" width="7.2" height="7.2" rx="2"/>'),
  help: line('<circle cx="12" cy="12" r="9"/><path d="M9.4 9.3a2.7 2.7 0 1 1 3.9 2.5c-.9.5-1.3 1-1.3 2M12 16.8v.1"/>'),
  calendar: line('<rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 10h17M8 3v3.5M16 3v3.5"/>'),
  hammer: line('<path d="M4.6 20.2l7.6-7.9"/><rect x="8.9" y="5.6" width="12" height="6.6" rx="2" transform="rotate(45 14.9 8.9)"/>'),
  bomb: line('<circle cx="10" cy="14.2" r="6.9"/><path d="M15 9.2l2-2c.3-1.9 1.6-2.7 3.6-2.3M6.8 13.4a3.6 3.6 0 0 1 2.5-2.8"/>'),
  next: line('<path d="M9.5 6l6 6-6 6"/>'),
} as const;
export type IconName = keyof typeof PATHS;
export const icon = (name: IconName, size = 22) => `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${PATHS[name]}</svg>`;
export const stars = (n: number, size = 18) =>
  `<span class="stars" role="img" aria-label="${n} of 3 stars">${[0, 1, 2].map((i) => `<i class="${i < n ? "on" : ""}">${icon("star", size)}</i>`).join("")}</span>`;
