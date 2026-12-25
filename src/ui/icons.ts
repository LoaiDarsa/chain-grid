/** Small line icons, drawn on a 24×24 grid. The star is the eight-pointed one from the tiles. */
const PATHS = {
  star: '<path d="M12 .8l3.3 3.3h4.6v4.6L23.2 12l-3.3 3.3v4.6h-4.6L12 23.2l-3.3-3.3H4.1v-4.6L.8 12l3.3-3.3V4.1h4.6z" fill="currentColor"/>',
  starEmpty: '<path d="M12 2.2l2.7 2.9h4.2v4.2l2.9 2.7-2.9 2.7v4.2h-4.2L12 21.8l-2.7-2.9H5.1v-4.2L2.2 12l2.9-2.7V5.1h4.2z" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  crown: '<path d="M3 19V7l5 4 4-7 4 7 5-4v12z" fill="currentColor"/>',
  pause: '<path d="M7 5v14M17 5v14" stroke="currentColor" stroke-width="4"/>',
  close: '<path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="2.6"/>',
  chevron: '<path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2"/>',
} as const;
export type IconName = keyof typeof PATHS;
export const icon = (name: IconName, size = 20) => `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${PATHS[name]}</svg>`;
export const stars = (n: number, size = 18) =>
  `<span class="stars" role="img" aria-label="${n} of 3 stars">${[0, 1, 2].map((i) => icon(i < n ? "star" : "starEmpty", size)).join("")}</span>`;
