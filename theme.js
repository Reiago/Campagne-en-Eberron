const THEME_KEY = 'eberron-theme';

// Couleurs de l'icône "éclat de dragon" (favicon et menu des thèmes).
// Elles reprennent --stone, --gold, --gold-light et --gold-dim de chaque
// thème dans style.css : les mettre à jour ensemble.
export const THEMES = [
  { value: 'eberron-gold', label: 'Eberron Gold (dark)',
    icon: { bg: '#1C1A17', main: '#C9A86C', light: '#E8D09A', dim: '#A07B42' } },
  { value: 'light', label: 'Lumière de Sharn (light)',
    icon: { bg: '#F3ECDD', main: '#9C7A33', light: '#7A5A1E', dim: '#B89A5E' } },
  { value: 'nature', label: 'Forêt d\'Eldeen (nature)',
    icon: { bg: '#16201A', main: '#6FA05A', light: '#9BCB7E', dim: '#4C7A3D' } },
];

export function getTheme() {
  return localStorage.getItem(THEME_KEY) || 'eberron-gold';
}

export function setTheme(theme) {
  localStorage.setItem(THEME_KEY, theme);
  applyTheme(theme);
}

export function applyTheme(theme) {
  if (theme === 'eberron-gold') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
  applyFavicon(theme);
  document.dispatchEvent(new CustomEvent('eberron-theme-change', { detail: { theme } }));
}

/* ── Icône "éclat de dragon" aux couleurs d'un thème ───────────────────────── */
export function themeIconSVG(theme) {
  const t = THEMES.find(x => x.value === theme) || THEMES[0];
  const { bg, main, light, dim } = t.icon;
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
    `<rect width="64" height="64" rx="12" fill="${bg}"/>` +
    `<path d="M32 6 L44 26 L32 58 L20 26 Z" fill="${main}"/>` +
    `<path d="M32 6 L44 26 L32 30 Z" fill="${light}"/>` +
    `<path d="M20 26 L32 30 L32 58 Z" fill="${dim}"/>` +
    `<path d="M20 26 L32 30 L44 26" fill="none" stroke="${bg}" stroke-width="1.5"/>` +
    '</svg>';
}

export function applyFavicon(theme = getTheme()) {
  let link = document.querySelector('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.type = 'image/svg+xml';
  link.href = 'data:image/svg+xml,' + encodeURIComponent(themeIconSVG(theme));
}

applyTheme(getTheme());
