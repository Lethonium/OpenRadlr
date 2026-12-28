/**
 * The menus' icons: inline SVG strokes on a 24px grid, 2px wide, in the text colour (never emoji). Same set as
 * the menu style preview (docs/superpowers/specs/2026-12-05-menu-style-preview.html).
 */
const PATHS = Object.freeze({
  overview: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  view: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  vehicle: '<circle cx="5.5" cy="17" r="3.5"/><circle cx="18.5" cy="17" r="3.5"/><path d="M15 6h2l1.5 11M5.5 17 9 9h7l-4.5 8H5.5"/>',
  race: '<path d="M4 22V4m0 0h13l-2 4 2 4H4"/>',
  events: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  training: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  goals: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  achievements: '<circle cx="12" cy="15" r="6"/><path d="M8.5 10 6 2h4l2 5 2-5h4l-2.5 8"/>',
  look: '<path d="M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3a4 4 0 0 1-8 0z"/>',
  boards: '<rect x="3" y="3" width="18" height="11" rx="1"/><path d="M8 14v7M16 14v7M7 8h6"/>',
  rides: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  account: '<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/><path d="m9 13 2 2 4-4"/>',
  data: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
  flag: '<path d="M4 22V4m0 0h16v9H4"/><path d="M8 4v9M12 4v9M16 4v9M4 8.5h16"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  shuffle: '<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  cafe: '<path d="M4 11v10h16V11M2 10l3-7h14l3 7a3 3 0 0 1-5 2 3 3 0 0 1-5 0 3 3 0 0 1-5 0 3 3 0 0 1-5-2ZM9 21v-5h6v5"/>',
  cup: '<path d="M4 9h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5ZM16 10h2a3 3 0 0 1 0 6h-2M7 3v2m5-2v2"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  rotate: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  check: '<path d="M5 12l5 5L19 7"/>',
  back: '<path d="m15 18-6-6 6-6"/>',
});

/**
 * An icon's SVG markup, hidden from screen readers (the button or label next to it names it).
 * @param {keyof typeof PATHS} name
 * @returns {string}
 */
export function icon(name) {
  const paths = PATHS[name];
  if (!paths) throw new Error(`no icon named ${name}`);
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}
