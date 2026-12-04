// Minimalist geometric 20x20 stroke icon library (zero emoji, Swiss editorial stroke language)
const ICON_PATHS = {
  brand: '<path d="M5 4h10M5 10h10M5 16h6M13 13l3 3-3 3"/>',
  list: '<path d="M3 5h14M3 10h14M3 15h9"/>',
  stats: '<path d="M4 16V9M10 16V4M16 16v-5"/>',
  budget: '<rect x="3" y="4" width="14" height="12"/><path d="M3 9h14M9 9v7"/>',
  settings: '<path d="M4 6h12M4 14h12"/><rect x="6" y="4" width="3" height="4" fill="currentColor"/><rect x="11" y="12" width="3" height="4" fill="currentColor"/>',
  plus: '<path d="M10 4v12M4 10h12"/>',
  close: '<path d="M5 5l10 10M15 5L5 15"/>',
  prev: '<path d="M12.5 4.5L7 10l5.5 5.5"/>',
  next: '<path d="M7.5 4.5L13 10l-5.5 5.5"/>',
  search: '<circle cx="9" cy="9" r="5.5"/><path d="M13.5 13.5L17 17"/>',
  upload: '<path d="M10 14V4M6 8l4-4 4 4M4 16h12"/>',
  download: '<path d="M10 4v10M6 10l4 4 4-4M4 16h12"/>',
  trash: '<path d="M4 6h12M7 6V4h6v2M6 6l1 11h6l1-11"/>',
  alert: '<path d="M10 3L2.5 16.5h15L10 3z"/><path d="M10 8v4M10 14.2v.3"/>',
  arrowRight: '<path d="M4 10h12M11 5l5 5-5 5"/>',
  sun: '<circle cx="10" cy="10" r="3.5"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"/>',
  moon: '<path d="M14.8 12.6A6 6 0 0 1 7.4 5.2a6 6 0 1 0 7.4 7.4z"/>',
  eye: '<path d="M2.5 10s3-5 7.5-5 7.5 5 7.5 5-3 5-7.5 5-7.5-5-7.5-5z"/><circle cx="10" cy="10" r="2.2"/>',
  eyeOff: '<path d="M3 3l14 14M8.4 8.5A2.2 2.2 0 0 0 11.5 11.6M5.2 6.2C3.5 7.6 2.5 10 2.5 10s3 5 7.5 5c1.5 0 2.8-.4 4-1.1M8.2 5.2c.6-.1 1.2-.2 1.8-.2 4.5 0 7.5 5 7.5 5s-.8 1.4-2.2 2.7"/>',
  lock: '<rect x="4" y="9" width="12" height="8"/><path d="M7 9V6.5a3 3 0 0 1 6 0V9"/>',
  backspace: '<path d="M7 5h10v10H7l-4-5 4-5zM10 8l4 4M14 8l-4 4"/>',
  spark: '<path d="M10 2.5v15M2.5 10h15M5 5l10 10M15 5L5 15"/>',
  check: '<path d="M4 10.5l4 4 8-9"/>',
  undo: '<path d="M5 7h7a4 4 0 1 1 0 8H7M8 4L5 7l3 3"/>',
  target: '<circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="2.5"/>',
  // Expense categories
  food: '<path d="M6 3v14M9 3v5a2 2 0 0 1-3 0V3M14 3v14M14 3c2 1 2.5 4 2.5 6H14"/>',
  transport: '<rect x="4" y="4" width="12" height="10"/><path d="M4 10h12M7 14l-1.5 3M13 14l1.5 3"/>',
  shopping: '<path d="M4 7h12l-1 10H5L4 7zM7 7V5.5a3 3 0 0 1 6 0V7"/>',
  daily: '<rect x="6" y="6" width="8" height="11"/><path d="M8 6V3h4v3M6 10h8"/>',
  entertainment: '<polygon points="6,4 16,10 6,16"/>',
  housing: '<path d="M3 9.5L10 4l7 5.5M5 8.5V17h10V8.5M8.5 17v-5h3v5"/>',
  telecom: '<rect x="6" y="3" width="8" height="14"/><path d="M9 14h2"/>',
  medical: '<path d="M10 4v12M4 10h12"/>',
  education: '<path d="M3 6l7-2.5L17 6v10l-7-2.5L3 16V6zM10 3.5v10"/>',
  gift: '<rect x="4" y="8" width="12" height="9"/><path d="M3 6h14v2H3zM10 6v11M7 6a2 2 0 1 1 3-2 2 2 0 1 1 3 2"/>',
  travel: '<path d="M3 14l14-8-5 11-2-4-7 1z"/>',
  other: '<rect x="4" y="4" width="12" height="12"/><path d="M8 10h4"/>',
  // Income categories
  salary: '<rect x="3" y="5" width="14" height="10"/><circle cx="10" cy="10" r="2.2"/>',
  redpacket: '<rect x="5" y="3" width="10" height="14"/><path d="M5 8l5 3 5-3"/>',
  transfer: '<path d="M4 7h12M12 4l4 3-4 3M16 13H4M8 10l-4 3 4 3"/>',
  invest: '<path d="M3 15l4.5-4.5 3 3L17 6M13 6h4v4"/>',
  otherIncome: '<circle cx="10" cy="10" r="6.5"/><path d="M10 7v6M7 10h6"/>'
};

export function iconSvg(name, size = 18, className = 'ui-icon') {
  const body = ICON_PATHS[name] || ICON_PATHS.other;
  return `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">${body}</svg>`;
}
