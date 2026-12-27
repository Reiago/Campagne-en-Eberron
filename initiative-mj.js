// Combat (mj-combat.html) : ordre d'initiative et suivi des tours. Les réponses des joueurs
// aux demandes d'initiative et les monstres ajoutés par le MJ sont classés du plus
// haut au plus bas. Les jets des joueurs viennent de la base ; les monstres, les
// tours joués et le départage des égalités restent dans le navigateur du MJ
// (localStorage). Une demande d'initiative peut partir de n'importe quelle page du
// MJ : la fenêtre de demande appelle actualiserCombat() pour tenir l'état à jour.

import { getInitiativesRecentes, annulerDemandesJets, ecouterDemandesJets } from './db.js';
import { calculerJetConditionnel, journaliserJet } from './des.js';
import { el, modale } from './mj-commun.js';

const CLE = 'mj-initiative';
const DUREE_MS = 24 * 3600 * 1000;   // comme les demandes de jet

// depuis : created_at de la dernière demande du combat précédent (à ignorer)
// combat : groupe_id de la demande d'initiative qui a lancé le combat en cours
// monstres : [{ id, nom, total, detail, t }] ; ordre : ids, pour les égalités
// joues : ids de ceux qui ont joué pendant ce round
const etatVide = () => ({ depuis: null, combat: null, monstres: [], ordre: [], joues: [], round: 1 });

function lireEtat() {
  let etat = null;
  try { etat = JSON.parse(localStorage.getItem(CLE)); } catch { /* illisible ou bloqué */ }
  return {
    depuis: etat?.depuis ?? null,
    combat: etat?.combat ?? null,
    monstres: (Array.isArray(etat?.monstres) ? etat.monstres : []).filter(m => Date.now() - m.t < DUREE_MS),
    ordre: Array.isArray(etat?.ordre) ? etat.ordre : [],
    joues: Array.isArray(etat?.joues) ? etat.joues : [],
    round: Number.isInteger(etat?.round) ? etat.round : 1,
  };
}

let etat = lireEtat();
let demandes = [];
let rendre = () => {};   // la page Combat y branche son affichage

function enregistrer() {
  try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch { /* reste en mémoire */ }
  rendre();
}

// L'état a pu changer dans un autre onglet, ou sur une autre page avant un retour
// en arrière du navigateur
const relireEtat = () => { etat = lireEtat(); rendre(); };
window.addEventListener('storage', e => { if (e.key === CLE) relireEtat(); });
window.addEventListener('pageshow', e => { if (e.persisted) relireEtat(); });

// Combat en cours, déduit des demandes d'initiative (de la plus ancienne à la plus
// récente). Une demande à un personnage déjà classé lance un nouveau combat ;
// une demande à des retardataires seulement les ajoute au combat en cours.
// Une ligne annulée ne compte pas comme classée.
function combat() {
  const groupes = new Map();
  demandes.forEach(d => {
    if (etat.depuis && d.created_at <= etat.depuis) return;
    if (!groupes.has(d.groupe_id)) groupes.set(d.groupe_id, []);
    groupes.get(d.groupe_id).push(d);
  });
  let debut = null;
  let parPerso = new Map();
  [...groupes].reverse().forEach(([groupeId, rangees]) => {
    if (debut === null || rangees.some(d => parPerso.has(d.personnage_id))) {
      debut = groupeId;
      parPerso = new Map();
    }
    rangees.filter(d => d.statut !== 'annule').forEach(d => parPerso.set(d.personnage_id, d));
  });
  return { debut, demandes: [...parPerso.values()] };
}

// Un joueur qui n'avait pas répondu ne doit pas garder à l'écran la demande
// d'un combat terminé.
function annulerEnAttente(estAncienne) {
  const groupes = new Set(demandes.filter(d => d.statut === 'en_attente' && estAncienne(d)).map(d => d.groupe_id));
  groupes.forEach(id => annulerDemandesJets(id).catch(err => console.warn('[combat]', err.message)));
}

// Nouveau combat : on repart sans les monstres ni les tours du précédent. Les
// monstres préparés avant la première demande d'initiative sont gardés.
function suivreCombat() {
  const { debut } = combat();
  if (!debut || debut === etat.combat) return;
  if (etat.combat) {
    const { created_at } = demandes.find(d => d.groupe_id === debut);
    annulerEnAttente(d => d.created_at < created_at);
  }
  etat = etat.combat ? { ...etatVide(), depuis: etat.depuis, combat: debut } : { ...etat, combat: debut };
  enregistrer();
}

export async function actualiserCombat() {
  demandes = await getInitiativesRecentes();
  suivreCombat();
  rendre();
}

// Demander l'initiative à ces personnages lancerait-il un nouveau combat ?
// (d'après la dernière lecture d'actualiserCombat)
export const relanceCombat = ids => combat().demandes.some(d => ids.includes(d.personnage_id));

// Affichage et commandes de la page Combat
export function initInitiativeMJ({ conteneur, entete, titreRound, btnRound, btnFin, form, erreur }) {
  function lignes() {
    const joueurs = combat().demandes.map(d => ({
      id: d.personnage_id, nom: d.personnage?.nom || '(sans nom)', joueur: true,
      total: d.statut === 'fait' ? d.resultat : null,
      detail: d.statut === 'fait' ? d.detail ?? '' : 'En attente…',
    }));
    const rang = id => { const i = etat.ordre.indexOf(id); return i < 0 ? Infinity : i; };
    const tous = [...joueurs, ...etat.monstres];
    const classes = tous.filter(l => l.total !== null).sort((a, b) =>
      b.total - a.total
      || (rang(a.id) === rang(b.id) ? 0 : rang(a.id) - rang(b.id))
      || !!b.joueur - !!a.joueur
      || a.nom.localeCompare(b.nom, 'fr'));
    return { classes, attente: tous.filter(l => l.total === null) };
  }

  rendre = () => {
    const { classes, attente } = lignes();
    entete.hidden = !classes.length && !attente.length;
    if (entete.hidden) {
      conteneur.replaceChildren(el('p', { className: 'dj-mj-vide',
        textContent: 'Demandez un jet d\'initiative aux joueurs : leurs résultats se classeront ici.' }));
      return;
    }
    const aJoue = l => etat.joues.includes(l.id);
    const actif = classes.find(l => !aJoue(l));
    titreRound.textContent = `Round ${etat.round}`;
    btnRound.disabled = !classes.length;
    btnRound.classList.toggle('pret', classes.length > 0 && !actif);
    conteneur.replaceChildren(el('ol', { className: 'init-liste' }, ...[...classes, ...attente].map((l, i) => {
      const egalite = l.total !== null && i > 0 && classes[i - 1].total === l.total;
      const btnMonter = egalite ? el('button', { type: 'button', className: 'btn-lien', textContent: 'Passer devant' }) : null;
      btnMonter?.setAttribute('aria-label', `Égalité : faire passer ${l.nom} devant ${classes[i - 1].nom}`);
      btnMonter?.addEventListener('click', () => {
        const ids = classes.map(c => c.id);
        [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]];
        etat.ordre = ids;
        enregistrer();
      });
      const btnRetirer = l.joueur ? null
        : el('button', { type: 'button', className: 'btn-lien', textContent: 'Retirer' });
      btnRetirer?.setAttribute('aria-label', `Retirer ${l.nom}`);
      btnRetirer?.addEventListener('click', () => {
        etat.monstres = etat.monstres.filter(m => m.id !== l.id);
        etat.joues = etat.joues.filter(id => id !== l.id);
        enregistrer();
      });
      const caseJoue = l.total === null ? el('span')
        : el('input', { type: 'checkbox', checked: aJoue(l), title: 'A joué son tour' });
      caseJoue.setAttribute('aria-label', `${l.nom} a joué son tour`);
      caseJoue.addEventListener('change', () => {
        etat.joues = caseJoue.checked ? [...etat.joues, l.id] : etat.joues.filter(id => id !== l.id);
        enregistrer();
        // La liste est reconstruite : on rend le focus à la même case
        conteneur.querySelectorAll('li')[i]?.querySelector('input')?.focus();
      });
      const classe = [l.joueur ? '' : 'monstre', l.total === null ? 'attente' : '',
        l === actif ? 'actif' : '', l.total !== null && aJoue(l) ? 'joue' : ''].filter(Boolean).join(' ');
      const li = el('li', { className: classe },
        caseJoue,
        el('span', { className: 'init-rang', textContent: l.total === null ? '' : i + 1 }),
        el('span', { className: 'dj-mj-nom' }, l.nom,
          l === actif ? el('span', { className: 'init-tour', textContent: 'C\'est son tour' }) : null,
          el('span', { className: 'dj-mj-detail', textContent: l.detail })),
        el('span', { className: 'init-actions' }, btnMonter, btnRetirer),
        el('span', { className: 'dj-mj-total', textContent: l.total ?? '' }));
      if (l === actif) li.setAttribute('aria-current', 'true');
      return li;
    })));
  };

  form.addEventListener('submit', e => {
    e.preventDefault();
    const { nom, bonus, total } = form.elements;
    const montrer = (texte, champ) => { erreur.textContent = texte; erreur.hidden = !texte; champ?.focus(); };
    if (!nom.value.trim()) return montrer('Donnez un nom au monstre.', nom);
    // validity : un champ numérique mal rempli a une valeur vide
    if (!bonus.validity.valid) return montrer('Le bonus doit être un nombre entier.', bonus);
    if (!total.validity.valid) return montrer('L\'initiative doit être un nombre entier.', total);
    montrer('');
    const jet = total.value === '' ? calculerJetConditionnel(Number(bonus.value))
      : { total: Number(total.value), detail: 'Initiative fixée' };
    if (total.value === '') journaliserJet({ ...jet, label: `${nom.value.trim()} : Initiative` });
    etat.monstres.push({ id: `m${Date.now()}-${Math.random()}`, nom: nom.value.trim(), total: jet.total, detail: jet.detail, t: Date.now() });
    enregistrer();
    form.reset();
    nom.focus();
  });

  btnRound.addEventListener('click', () => {
    etat.round += 1;
    etat.joues = [];
    enregistrer();
  });

  btnFin.addEventListener('click', async () => {
    const ok = await modale({
      titre: 'Fin du combat',
      contenu: el('p', { textContent: 'L\'ordre d\'initiative, les monstres et le suivi des tours seront effacés.' }),
      boutons: [
        { label: 'Terminer le combat', classe: 'btn-modal-primary', valeur: true },
        { label: 'Annuler', classe: 'btn-modal-cancel', valeur: null },
      ],
    });
    if (!ok) return;
    annulerEnAttente(() => true);
    etat = { ...etatVide(), depuis: demandes[0]?.created_at ?? etat.depuis };
    enregistrer();
  });

  rendre();
  ecouterDemandesJets('initiative', actualiserCombat);
}
