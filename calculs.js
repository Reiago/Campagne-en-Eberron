// Moteur de calcul D&D 5e — fonctions pures

export const STATS = ['force', 'dexterite', 'constitution', 'intelligence', 'sagesse', 'charisme'];
export const STAT_LABELS = {
  force: 'Force', dexterite: 'Dextérité', constitution: 'Constitution',
  intelligence: 'Intelligence', sagesse: 'Sagesse', charisme: 'Charisme',
};

// Clés sans accents ni majuscules pour un matching robuste quelle que soit
// la casse ou la présence d'accents renvoyée par la base de données.
export const COMP_CARAC = {
  'acrobaties': 'dexterite', 'arcanes': 'intelligence', 'athletisme': 'force',
  'discretion': 'dexterite', 'dressage': 'sagesse', 'escamotage': 'dexterite',
  'histoire': 'intelligence', 'intimidation': 'charisme', 'investigation': 'intelligence',
  'medecine': 'sagesse', 'nature': 'intelligence', 'perception': 'sagesse',
  'perspicacite': 'sagesse', 'persuasion': 'charisme', 'religion': 'intelligence',
  'representation': 'charisme', 'survie': 'sagesse', 'tromperie': 'charisme',
};
// Libellés accentués des compétences (les noms en base sont sans accents).
export const COMP_LABELS = {
  acrobaties: 'Acrobaties', arcanes: 'Arcanes', athletisme: 'Athlétisme',
  discretion: 'Discrétion', dressage: 'Dressage', escamotage: 'Escamotage',
  histoire: 'Histoire', intimidation: 'Intimidation', investigation: 'Investigation',
  medecine: 'Médecine', nature: 'Nature', perception: 'Perception',
  perspicacite: 'Perspicacité', persuasion: 'Persuasion', religion: 'Religion',
  representation: 'Représentation', survie: 'Survie', tromperie: 'Tromperie',
};

// Supprime accents + met en minuscules pour la recherche dans COMP_CARAC.
export function normaliserNom(str) {
  return (str ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// « Désavantage … » → -1, « Avantage … » → 1, sinon 0.
export function avantageDeCondition(condition) {
  const c = (condition ?? '').trim().toLowerCase();
  if (/^d[ée]sav/.test(c)) return -1;
  if (/^av/.test(c)) return 1;
  return 0;
}

export const TYPES_DEGATS = [
  'Acide', 'Contondant', 'Feu', 'Force', 'Foudre', 'Froid',
  'Nécrotique', 'Perforant', 'Poison', 'Psychique', 'Radiant', 'Tonnerre', 'Tranchant',
];

// Types d'armure d'un objet de l'équipement (equipement.armure_type).
export const TYPES_ARMURE = {
  legere: 'Légère', intermediaire: 'Intermédiaire', lourde: 'Lourde', bouclier: 'Bouclier',
};

// Tags qui ouvrent des champs dédiés sur un objet : systeme -> nom affiché.
export const TAGS_SPECIFIQUES = { arme: 'Arme', armure: 'Armure' };

// 'arme' | 'armure' si le nom du tag désigne l'un d'eux (casse, accents et
// pluriel ignorés), sinon null.
export function systemeDuTag(nom) {
  const cle = normaliserNom(nom).trim().replace(/s$/, '');
  return Object.hasOwn(TAGS_SPECIFIQUES, cle) ? cle : null;
}

export function modificateur(valeur) {
  return Math.floor((valeur - 10) / 2);
}

// Bonus de maîtrise selon le niveau (1-20)
// niv 1-4 → +2, 5-8 → +3, 9-12 → +4, 13-16 → +5, 17-20 → +6
export function bonusMaitrise(niveau) {
  return Math.ceil((niveau || 1) / 4) + 1;
}

// CA calculée selon le type d'armure, plus les bonus optionnels cochés
// (bouclier, combat à deux armes…)
export function caCalculee(typeArmure, bonusArmure, modDex, bonusOptionnels = 0) {
  let ca;
  switch (typeArmure) {
    case 'legere':        ca = (bonusArmure || 0) + modDex; break;
    case 'intermediaire': ca = (bonusArmure || 0) + Math.min(modDex, 2); break;
    case 'lourde':        ca = (bonusArmure || 0); break;
    default:              ca = 10 + modDex; // sans armure
  }
  return ca + (bonusOptionnels || 0);
}

// Somme des bonus de CA optionnels cochés : [{ nom, bonus, actif }, …]
export function sommeBonusCA(lignes) {
  return (lignes || []).reduce((s, l) => s + (l?.actif ? (Number(l.bonus) || 0) : 0), 0);
}

// PV gagnés à un niveau : dé (ou jet) + mod Con, minimum 1, puis le bonus
// par niveau (Ensorceleur draconique, Robuste, Ténacité naine…).
export function pvParNiveau(valeurDe, modCon, bonusParNiveau = 0) {
  return Math.max(1, valeurDe + modCon) + (bonusParNiveau || 0);
}

// PV max théoriques (règle de la valeur moyenne)
// Niv 1 : max du dé + mod Con ; niveaux suivants : floor(dé/2)+1 + mod Con ;
// + bonus par niveau à chaque niveau.
export function pvMax(niveau, typeDe, modCon, bonusParNiveau = 0) {
  if (!niveau || niveau < 1) return 0;
  const facesDe = parseInt(typeDe?.replace('d', '') || 8, 10);
  const moyenneDe = Math.floor(facesDe / 2) + 1;
  return pvParNiveau(facesDe, modCon, bonusParNiveau)
    + (niveau - 1) * pvParNiveau(moyenneDe, modCon, bonusParNiveau);
}

// Bonus à une compétence (mod carac + maîtrise/expertise)
export function bonusCompetence(modCarac, maitrise, expertise, niveau) {
  const bm = bonusMaitrise(niveau);
  if (expertise) return modCarac + bm * 2;
  if (maitrise)  return modCarac + bm;
  return modCarac;
}

// Perception passive = 10 + bonus Perception
export function perceptionPassive(modSagesse, maitrise, expertise, niveau) {
  return 10 + bonusCompetence(modSagesse, maitrise, expertise, niveau);
}

export function ddSorts(bm, modCaracIncantation) {
  return 8 + bm + modCaracIncantation;
}

export function bonusAttaqueSorts(bm, modCaracIncantation) {
  return bm + modCaracIncantation;
}

export function bonusToucher(modCarac, maitrise, bonusMagie, special, niveau) {
  return modCarac + (maitrise ? bonusMaitrise(niveau) : 0) + (bonusMagie || 0) + (special || 0);
}

// Sauts — valeurs en pieds (règles officielles D&D 5e)
export function sautLongueur(valeurForce, avecElan) {
  return avecElan ? valeurForce : Math.floor(valeurForce / 2);
}

export function sautHauteur(modForce, avecElan) {
  const base = 3 + modForce;
  return avecElan ? base : Math.floor(base / 2);
}

// Capacité de charge maximale en kg (valeur Force × 7,5 kg)
export function chargeMax(valeurForce) {
  return valeurForce * 7.5;
}

// ── États activables (Changement, Deux armes, Rage…) ─────────────────────────

// Somme d'un bonus chiffré (bonus_ca, bonus_vitesse_m, bonus_toucher) sur les
// états actifs.
export function sommeEtats(etats, champ) {
  return (etats || [])
    .filter(e => e.actif)
    .reduce((s, e) => s + (Number(e[champ]) || 0), 0);
}

// Un état s'applique à une arme selon armes_concernees : 'toutes', ou la
// caractéristique de l'arme ('force' | 'dexterite').
export function etatConcerneArme(etat, arme) {
  const cible = etat.armes_concernees || 'toutes';
  return cible === 'toutes' || cible === (arme.caracteristique || 'force');
}

// Vrai pour une attaque de jet ou à distance. Aucun champ ne le dit : on lit le
// libellé (« Lancé », « Corps à corps »), sinon la portée, sinon le nom de l'arme.
// Portée : « 24/96 m » ou plus de 3 m (allonge) = distance ; « 1,5 m ou 6/18 m »
// (dague) = corps à corps. Sans indice : corps à corps.
const ARMES_A_DISTANCE = /(^|[^a-z])(arcs?|arbaletes?|frondes?|sarbacanes?|flechettes?|filets?|pistolets?|mousquets?|fusils?)(?![a-z])/;
export function attaqueADistance(arme, nom = arme.nom) {
  const libelle = normaliserNom(arme.libelle);
  if (/corps|melee|contact/.test(libelle)) return false;
  if (/(^|[^a-z])(lancer?|lancee?s?|jet|tir|distance)(?![a-z])/.test(libelle)) return true;

  const portee = normaliserNom(arme.portee);
  if (/corps|melee|contact/.test(portee)) return false;
  const paire = /\d+(?:[.,]\d+)?\s*[a-z]*\s*\/\s*\d+(?:[.,]\d+)?/g;
  const allonge = /\d\s*(ft|pieds?)/.test(portee) ? 10 : 3;
  const simples = (portee.replace(paire, ' ').match(/\d+(?:[.,]\d+)?/g) || [])
    .map(n => parseFloat(n.replace(',', '.')));
  if (simples.some(n => n <= allonge)) return false;
  if (simples.length || portee.match(paire)) return true;

  // « lancé » avec son accent : « Lance » est une arme de corps à corps.
  const nomBrut = (nom ?? '').toLowerCase().normalize('NFC');
  return ARMES_A_DISTANCE.test(normaliserNom(nom)) || /lancé|lancer|à distance/.test(nomBrut);
}

// Bonus au toucher des états actifs qui concernent l'arme.
export function bonusToucherEtats(etats, arme) {
  return (etats || [])
    .filter(e => e.actif && etatConcerneArme(e, arme))
    .reduce((s, e) => s + (Number(e.bonus_toucher) || 0), 0);
}

// Bonus de dégâts des états actifs qui concernent l'arme.
// Chaque formule ('+2', '1d4', '1d6+2') est découpée en dés et en constante :
// renvoie { des: '+1d6+1d4' (à ajouter à la formule de l'arme), constante: 2 }.
// Les termes non reconnus sont ignorés.
export function bonusDegatsEtats(etats, arme) {
  let des = '';
  let constante = 0;
  (etats || [])
    .filter(e => e.actif && etatConcerneArme(e, arme) && e.bonus_degats)
    .forEach(e => {
      const brut = String(e.bonus_degats).replace(/\s+/g, '').toLowerCase();
      (brut.match(/[+-]?[^+-]+/g) || []).forEach(t => {
        const signe = t.startsWith('-') ? '-' : '+';
        const corps = t.replace(/^[+-]/, '');
        if (/^\d+$/.test(corps)) constante += (signe === '-' ? -1 : 1) * parseInt(corps, 10);
        else if (/^\d*d\d+$/.test(corps)) des += signe + corps;
      });
    });
  return { des, constante };
}
