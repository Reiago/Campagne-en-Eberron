// ── Mise en page du livret A6 ─────────────────────────────────────────────────
// Indépendant du contenu : remplit des pages A6 avec des blocs, puis place ces
// pages sur des feuilles A4 recto verso.

import { el } from './mj-commun.js';

// Un livret plié compte 4 pages par demi-feuille, donc 8 par feuille A4.
export const PAGES_PAR_FEUILLE = 8;

// Ordre des pages sur les feuilles A4 (numéros à partir de 1). `total` est un
// multiple de 8. Chaque face : [haut gauche, haut droite, bas gauche, bas droite].
// Pour 8 pages : recto 8-1 / 6-3, verso 2-7 / 4-5. La feuille est coupée en deux
// A5, qui s'emboîtent une fois pliés ; les feuilles suivantes vont à l'intérieur.
export function imposer(total) {
  const feuilles = [];
  for (let k = 0; k < total / 2; k += 4) {
    feuilles.push({
      recto: [total - k, k + 1, total - k - 2, k + 3],
      verso: [k + 2, total - k - 1, k + 4, total - k - 3],
    });
  }
  return feuilles;
}

export function creerPage(classe = '') {
  return el('article', { className: ('a6 ' + classe).trim() });
}

// Longueur minimale (en caractères) d'un morceau de texte laissé en bas de page.
const MORCEAU_MIN = 90;

// Remplit des pages avec des sections : { titre, blocs, nouvellePage }.
// Un bloc est { noeud } (insécable), { noeud, lier: true } (reste avec le bloc
// suivant : sous-titre) ou { texte, creer(texte, suite) } (sécable entre deux mots).
// `atelier` est un élément du document : les pages y sont mesurées.
export function composer(sections, atelier) {
  const pages = [];
  let zone = null;
  let titreCourant = '';

  const ouvrirPage = () => {
    const page = creerPage();
    zone = el('div', { className: 'a6-zone' });
    page.append(zone);
    atelier.append(page);
    pages.push(page);
  };
  const bas = noeud => noeud.getBoundingClientRect().bottom;
  const tient = noeud => bas(noeud) <= bas(zone);
  const estLie = noeud => noeud.dataset.lier === '1';
  const estVierge = () => [...zone.children].every(estLie);

  // Passe à la page suivante ; les titres restés seuls en bas de page suivent.
  const tournerPage = () => {
    const orphelins = [];
    while (zone.lastElementChild && estLie(zone.lastElementChild)) {
      orphelins.unshift(zone.lastElementChild);
      zone.lastElementChild.remove();
    }
    ouvrirPage();
    if (!orphelins.some(n => n.matches('.l-titre'))) {
      const suite = el('p', { className: 'l-suite', textContent: titreCourant + ' (suite)' });
      suite.dataset.lier = '1';
      zone.append(suite);
    }
    zone.append(...orphelins);
  };

  // Place le plus long début de texte qui tient ; renvoie le reste, ou null si
  // même un début de taille raisonnable ne tient pas.
  const placerDebut = (bloc, minimum) => {
    const coupes = [...bloc.texte.matchAll(/\s+/g)].map(m => m.index).filter(i => i >= minimum);
    const essayer = i => {
      const noeud = bloc.creer(bloc.texte.slice(0, i), !!bloc.suite);
      zone.append(noeud);
      if (tient(noeud)) return noeud;
      noeud.remove();
      return null;
    };
    let min = 0, max = coupes.length - 1, retenue = -1;
    while (min <= max) {
      const milieu = (min + max) >> 1;
      const noeud = essayer(coupes[milieu]);
      if (noeud) { noeud.remove(); retenue = milieu; min = milieu + 1; } else max = milieu - 1;
    }
    if (retenue < 0) return null;
    essayer(coupes[retenue]);
    return bloc.texte.slice(coupes[retenue]).trimStart();
  };

  const placer = bloc => {
    const noeud = bloc.creer ? bloc.creer(bloc.texte, !!bloc.suite) : bloc.noeud;
    if (bloc.lier) noeud.dataset.lier = '1';
    zone.append(noeud);
    if (tient(noeud)) return;
    noeud.remove();

    const vierge = estVierge();
    if (bloc.creer && (vierge || bloc.texte.length > 2 * MORCEAU_MIN)) {
      const reste = placerDebut(bloc, vierge ? 1 : MORCEAU_MIN);
      if (reste) {
        tournerPage();
        placer({ ...bloc, texte: reste, suite: true });
        return;
      }
    }
    if (vierge) { zone.append(noeud); return; } // plus haut qu'une page entière
    tournerPage();
    placer(bloc);
  };

  sections.forEach(section => {
    titreCourant = section.titre;
    const occupe = zone?.lastElementChild
      ? (bas(zone.lastElementChild) - zone.getBoundingClientRect().top) / zone.clientHeight : 1;
    if (!zone || section.nouvellePage || occupe > 0.65) ouvrirPage();
    placer({ noeud: el('h2', { className: 'l-titre', textContent: section.titre }), lier: true });
    section.blocs.forEach(placer);
  });
  return pages;
}
