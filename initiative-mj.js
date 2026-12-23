// Ordre d'initiative (mj.html) : les réponses des joueurs aux demandes
// d'initiative et les monstres ajoutés par le MJ, classés du plus haut au plus bas.
// Les jets des joueurs viennent de la base ; les monstres et le départage des
// égalités restent dans le navigateur du MJ (localStorage).

import { getInitiativesRecentes, ecouterDemandesJets } from './db.js';
import { calculerJetConditionnel } from './des.js';
import { el } from './demandes-jets-mj.js';

const CLE = 'mj-initiative';
const DUREE_MS = 24 * 3600 * 1000;   // comme les demandes de jet

// depuis : created_at de la dernière demande du combat précédent (à ignorer)
// monstres : [{ id, nom, total, detail, t }] ; ordre : ids, pour les égalités
function lireEtat() {
  let etat = null;
  try { etat = JSON.parse(localStorage.getItem(CLE)); } catch { /* illisible ou bloqué */ }
  return {
    depuis: etat?.depuis ?? null,
    monstres: (Array.isArray(etat?.monstres) ? etat.monstres : []).filter(m => Date.now() - m.t < DUREE_MS),
    ordre: Array.isArray(etat?.ordre) ? etat.ordre : [],
  };
}

export function initInitiativeMJ({ conteneur, form, btnNouveau, erreur, modale }) {
  let etat = lireEtat();
  let demandes = [];

  const enregistrer = () => {
    try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch { /* reste en mémoire */ }
    rendre();
  };

  // Dernière demande de chaque personnage : redemander l'initiative à un joueur
  // remplace son jet sans toucher au reste du classement.
  function lignes() {
    const vus = new Set();
    const joueurs = [];
    demandes.forEach(d => {   // de la plus récente à la plus ancienne
      if (vus.has(d.personnage_id) || (etat.depuis && d.created_at <= etat.depuis)) return;
      vus.add(d.personnage_id);
      joueurs.push({ id: d.personnage_id, nom: d.personnage?.nom || '(sans nom)', joueur: true,
        total: d.statut === 'fait' ? d.resultat : null,
        detail: d.statut === 'fait' ? d.detail ?? '' : 'En attente…' });
    });
    const rang = id => { const i = etat.ordre.indexOf(id); return i < 0 ? Infinity : i; };
    const tous = [...joueurs, ...etat.monstres];
    const classes = tous.filter(l => l.total !== null).sort((a, b) =>
      b.total - a.total
      || (rang(a.id) === rang(b.id) ? 0 : rang(a.id) - rang(b.id))
      || !!b.joueur - !!a.joueur
      || a.nom.localeCompare(b.nom, 'fr'));
    return { classes, attente: tous.filter(l => l.total === null) };
  }

  function rendre() {
    const { classes, attente } = lignes();
    btnNouveau.hidden = !classes.length && !attente.length;
    if (btnNouveau.hidden) {
      conteneur.replaceChildren(el('p', { className: 'dj-mj-vide',
        textContent: 'Demandez un jet d\'initiative aux joueurs : leurs résultats se classeront ici.' }));
      return;
    }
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
        enregistrer();
      });
      return el('li', { className: (l.joueur ? '' : 'monstre') + (l.total === null ? ' attente' : '') },
        el('span', { className: 'init-rang', textContent: l.total === null ? '' : i + 1 }),
        el('span', { className: 'dj-mj-nom' }, l.nom, el('span', { className: 'dj-mj-detail', textContent: l.detail })),
        el('span', { className: 'init-actions' }, btnMonter, btnRetirer),
        el('span', { className: 'dj-mj-total', textContent: l.total ?? '' }));
    })));
  }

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
    etat.monstres.push({ id: `m${Date.now()}-${Math.random()}`, nom: nom.value.trim(), total: jet.total, detail: jet.detail, t: Date.now() });
    enregistrer();
    form.reset();
    nom.focus();
  });

  btnNouveau.addEventListener('click', async () => {
    const ok = await modale({
      titre: 'Nouveau combat',
      contenu: el('p', { textContent: 'L\'ordre d\'initiative sera vidé, monstres compris. '
        + 'Demandez ensuite un nouveau jet d\'initiative aux joueurs.' }),
      boutons: [
        { label: 'Vider l\'ordre', classe: 'btn-modal-primary', valeur: true },
        { label: 'Annuler', classe: 'btn-modal-cancel', valeur: null },
      ],
    });
    if (!ok) return;
    etat = { depuis: demandes[0]?.created_at ?? etat.depuis, monstres: [], ordre: [] };
    enregistrer();
  });

  rendre();
  ecouterDemandesJets('initiative', async () => {
    demandes = await getInitiativesRecentes();
    rendre();
  });
}
