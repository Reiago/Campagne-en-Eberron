// Constantes et formats partagés par la fiche (fiche.js) et son livret imprimable (livret.js).

// Images des protagonistes, retrouvées par le nom de la fiche (et non par son id)
// pour fonctionner à l'identique sur les bases locale et de production.
export const PORTRAITS = [
  { motif: /\bda mao\b/i,   fichier: 'da-mao' },
  { motif: /\baristote\b/i, fichier: 'aristote' },
  { motif: /\bzarn\b/i,     fichier: 'zarn' },
  { motif: /\bbrix\b/i,     fichier: 'brix' },
  { motif: /\bmarteau\b/i,  fichier: 'marteau' },
  { motif: /\bfrack\b/i,    fichier: 'frack' },
];
// Formate une valeur numérique avec son unité, pour qu'elle reste identifiable
// une fois affichée sans titre de champ (ex: "25 ans", "1 m 92").
export const UNITE_FORMATTERS = {
  age: v => `${v} ans`,
  poids_kg: v => `${v} kg`,
  taille_cm: v => {
    if (v < 100) return `${v} cm`;
    return `${Math.floor(v / 100)} m ${v % 100}`;
  },
};
export const NIVEAUX_SORTS_LABELS = { 0: 'Sorts mineurs' };
for (let i = 1; i <= 9; i++) NIVEAUX_SORTS_LABELS[i] = 'Niveau ' + i;
export const RECHARGEMENTS = { court: 'Repos court', long: 'Repos long', aube: "À l'aube", jamais: 'Jamais' };
export const SOURCES_SORTS = { classe: 'Classe', marque: 'Marque', race: 'Race', objet: 'Objet', don: 'Don' };
export const ARMES_CONCERNEES = { toutes: 'Toutes les armes', force: 'Armes de Force', dexterite: 'Armes de Dextérité' };
export const ARMURE_PAR_DEFAUT = { armure_type: 'legere', armure_ca: 11 };
export const ORIGINE_LABELS = { perso: 'Perso', race: 'Race', classe: 'Classe', marque: 'Marque', don: 'Don', objet: 'Objet' };
// Taux de conversion en pièces de cuivre (PC), utilisés pour la valeur des
// objets et le résumé de monnaie (objets tagués "Monnaie").
export const TAUX_PC = { pp: 1000, po: 100, pe: 50, pa: 10, pc: 1 };

// Capitalise la première lettre pour l'affichage.
export function capitaliser(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}

export function fmt(n) {
  return n >= 0 ? '+' + n : String(n);
}

// Distance en mètres, format français : 16,5 m ; 8,25 m ; 9 m
export function fmtMetres(v) {
  return Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' m';
}

export function formatBonusDegats(formule) {
  const f = String(formule ?? '').replace(/\s+/g, '');
  return /^[+-]/.test(f) ? f : '+' + f;
}
