const THEME_KEY = 'eberron-theme';

export const THEMES = [
  { value: 'eberron-gold', label: 'Eberron Gold (dark)' },
  { value: 'light', label: 'Lumière de Sharn (light)' },
  { value: 'nature', label: 'Forêt d\'Eldeen (nature)' },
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
  applyFavicon();
}

/* ── Favicon "éclat de dragon" aux couleurs du thème actif ─────────────────── */
// Couleurs lues dans les variables CSS du thème (style.css) ; valeurs du thème
// Eberron Gold en repli si la feuille de style n'est pas chargée.
const FAVICON_DEFAULTS = {
  '--stone': '#1C1A17',
  '--gold': '#C9A86C',
  '--gold-light': '#E8D09A',
  '--gold-dim': '#A07B42',
};

function themeColor(styles, name) {
  return styles.getPropertyValue(name).trim() || FAVICON_DEFAULTS[name];
}

export function applyFavicon() {
  const styles = getComputedStyle(document.documentElement);
  // style.css pas encore appliquée : on réessaie une fois la page chargée.
  if (!styles.getPropertyValue('--stone').trim() && document.readyState !== 'complete') {
    window.addEventListener('load', applyFavicon, { once: true });
  }
  const bg = themeColor(styles, '--stone');
  const main = themeColor(styles, '--gold');
  const light = themeColor(styles, '--gold-light');
  const dim = themeColor(styles, '--gold-dim');

  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' +
    `<rect width="64" height="64" rx="12" fill="${bg}"/>` +
    `<path d="M32 6 L44 26 L32 58 L20 26 Z" fill="${main}"/>` +
    `<path d="M32 6 L44 26 L32 30 Z" fill="${light}"/>` +
    `<path d="M20 26 L32 30 L32 58 Z" fill="${dim}"/>` +
    `<path d="M20 26 L32 30 L44 26" fill="none" stroke="${bg}" stroke-width="1.5"/>` +
    '</svg>';

  let link = document.querySelector('link[rel="icon"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.type = 'image/svg+xml';
  link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
}

applyTheme(getTheme());
