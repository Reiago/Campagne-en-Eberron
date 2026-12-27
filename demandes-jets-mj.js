// Demandes de jet, côté MJ : fenêtre ouverte depuis la barre du haut de toutes ses
// pages (mj-menu.js), avec le formulaire de demande et les résultats en direct.
// Côté joueur : demandes-jets.js.

import { addDemandesJets, annulerDemandesJets, getAllPersonnages, getDemandesRecentes, ecouterDemandesJets } from './db.js';
import { actualiserCombat, relanceCombat } from './initiative-mj.js';
import { auPremierPlan, el } from './mj-commun.js';
import { STATS, STAT_LABELS, COMP_LABELS } from './calculs.js';
import { analyserFormule } from './des.js';

const TYPES = {
  competence: 'Compétence',
  sauvegarde: 'Jet de sauvegarde',
  caracteristique: 'Caractéristique',
  initiative: 'Initiative',
  libre: 'Autre jet (formule de dés)',
};

// Identifiants de résultats gardés dans le navigateur : ceux que le MJ a vus (pour
// le compteur du bouton) et ceux qu'il a retirés du journal. null : jamais écrit.
const CLE_VUS = 'mj-demandes-vues';
const CLE_RETIRES = 'mj-journal-retires';
function lireIds(cle) {
  try {
    const ids = JSON.parse(localStorage.getItem(cle));
    return Array.isArray(ids) ? new Set(ids) : null;
  } catch { return null; }
}
function ecrireIds(cle, ids) {
  try { localStorage.setItem(cle, JSON.stringify(ids)); } catch { /* stockage plein ou bloqué */ }
}

// `bouton` ouvre la fenêtre (formulaire, puis résultats en dessous) ; `compteur`
// signale les résultats pas encore vus ; `surChangement` est appelée quand la liste
// des demandes a été relue. Renvoie :
// - ouvrir({ type, tous }) : type de jet présélectionné, tous les joueurs cochés
// - journal : les résultats des joueurs, pour initJournalJets (des.js)
// - demarrer() : lance l'écoute des réponses
export function initDemandesMJ({ bouton, compteur, surChangement }) {
  let demandes = [];
  let lues = false;    // la liste a été lue au moins une fois
  const faites = () => demandes.filter(d => d.statut === 'fait');

  // ── Fenêtre ──
  const zoneForm = el('div');
  const titreResultats = el('h3', { className: 'section-label', textContent: 'Résultats' });
  const conteneur = el('div', { className: 'dj-mj-liste' });
  conteneur.setAttribute('aria-live', 'polite');
  const corps = el('div', { className: 'dj-mj-corps' }, zoneForm, titreResultats, conteneur);
  const statut = el('span', { className: 'mj-statut', hidden: true });
  statut.setAttribute('role', 'status');
  const btnEnvoyer = el('button', { type: 'button', className: 'btn-modal-primary', textContent: 'Envoyer la demande' });
  const btnFermer = el('button', { type: 'button', className: 'btn-modal-cancel', textContent: 'Fermer' });
  const box = el('div', { className: 'modal-box dj-mj-fenetre', tabIndex: -1 },
    el('h2', { className: 'modal-titre', id: 'dj-mj-fenetre-titre', textContent: 'Demander un jet' }),
    corps,
    el('div', { className: 'modal-actions dj-mj-pied' }, statut, btnEnvoyer, btnFermer));
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'dj-mj-fenetre-titre');
  const overlay = el('div', { className: 'modal-overlay', hidden: true }, box);
  document.body.append(overlay);

  const setStatut = (texte, erreur = false) => {
    statut.textContent = texte;
    statut.classList.toggle('erreur', erreur);
    statut.hidden = !texte;
  };
  const montrerResultats = () => titreResultats.scrollIntoView({ block: 'start' });

  let ouverture = 0;   // ignore un chargement terminé après une nouvelle ouverture
  let envoyer = null;  // envoi du formulaire affiché
  let focusAvant = null;

  function fermer() {
    overlay.hidden = true;
    envoyer = null;
    ouverture += 1;
    if (focusAvant?.isConnected) focusAvant.focus();
  }
  btnFermer.addEventListener('click', fermer);
  btnEnvoyer.addEventListener('click', () => envoyer?.());
  // Un message d'envoi ou de refus ne vaut plus dès que le formulaire change
  zoneForm.addEventListener('input', () => setStatut(''));
  overlay.addEventListener('click', e => { if (e.target === overlay) fermer(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && auPremierPlan(overlay)) fermer(); });

  async function ouvrir({ type: typeInitial = 'competence', tous: tousCoches = false } = {}) {
    const numero = ++ouverture;
    const nouveaux = nbNouveaux();
    focusAvant = document.activeElement;
    envoyer = null;
    btnEnvoyer.disabled = true;
    setStatut('');
    zoneForm.replaceChildren(el('p', { className: 'loading', textContent: 'Chargement des personnages…' }));
    overlay.hidden = false;
    corps.scrollTop = 0;
    box.focus();
    marquerVus();

    let personnages;
    try {
      // Le combat sert à l'avertissement d'une nouvelle initiative ; il est relu à l'envoi
      [personnages] = await Promise.all([getAllPersonnages(), actualiserCombat().catch(() => {})]);
    } catch (err) {
      if (numero === ouverture) {
        zoneForm.replaceChildren(el('p', { className: 'error-msg', textContent: 'Personnages indisponibles : ' + err.message }));
      }
      return;
    }
    if (numero !== ouverture) return;
    afficherFormulaire(personnages, typeInitial, tousCoches);
    btnEnvoyer.disabled = false;
    // Ouverte pour lire de nouveaux résultats, plutôt que pour une demande préremplie
    if (nouveaux && !tousCoches) montrerResultats();
  }
  bouton.addEventListener('click', () => ouvrir());

  function afficherFormulaire(tousLesPersos, typeInitial, tousCoches) {
    // Les personnages joués d'abord : les autres ne peuvent pas recevoir de demande
    const personnages = [...tousLesPersos].sort((a, b) => !!b.user_id - !!a.user_id);
    const cases = personnages.map(p => el('input', { type: 'checkbox', value: p.id, disabled: !p.user_id,
      checked: tousCoches && !!p.user_id }));
    const liste = el('ul', { className: 'modal-liste dj-mj-persos' }, ...personnages.map((p, i) => el('li', {},
      el('label', {}, cases[i], el('span', {},
        el('span', { className: 'ligne-nom', textContent: p.nom || '(sans nom)' }),
        p.user_id ? null : el('span', { className: 'ligne-sous', textContent: 'Aucun compte joueur associé' }))))));
    const tous = el('button', { type: 'button', className: 'btn-lien', textContent: 'Tout le groupe' });
    tous.addEventListener('click', () => {
      const actives = cases.filter(c => !c.disabled);
      const cocher = actives.some(c => !c.checked);
      actives.forEach(c => { c.checked = cocher; });
      majChamps();
    });

    const options = entrees => entrees.map(([value, textContent]) => el('option', { value, textContent }));
    const type = el('select', { id: 'dj-type' }, ...options(Object.entries(TYPES)));
    type.value = typeInitial;
    const comp = el('select', { id: 'dj-comp' }, ...options(Object.entries(COMP_LABELS)));
    comp.value = 'perception';
    const stat = el('select', { id: 'dj-stat' }, ...options(STATS.map(s => [s, STAT_LABELS[s]])));
    const formule = el('input', { type: 'text', id: 'dj-formule', placeholder: '2d6+3', maxLength: 40 });
    const intitule = el('input', { type: 'text', id: 'dj-intitule', placeholder: 'Dégâts de chute', maxLength: 80 });
    const message = el('input', { type: 'text', id: 'dj-message', maxLength: 300,
      placeholder: 'Un bruit étouffé derrière la porte…' });
    const dd = el('input', { type: 'number', id: 'dj-dd', min: '1', max: '99', step: '1', inputMode: 'numeric' });
    const ddVisible = el('input', { type: 'checkbox', id: 'dj-dd-visible' });
    const secret = el('input', { type: 'checkbox', id: 'dj-secret' });
    const option = (input, texte) => el('label', { className: 'modal-option' }, input, texte);
    const oDdVisible = option(ddVisible, 'Montrer aux joueurs s\'ils réussissent ou échouent');
    const oSecret = option(secret, 'Jet secret : les joueurs lancent, moi seul vois le résultat');
    const champ = (label, input) => el('div', { className: 'dj-champ' },
      el('label', { htmlFor: input.id, textContent: label }), input);
    const cComp = champ('Compétence', comp);
    const cStat = champ('Caractéristique', stat);
    const cFormule = champ('Dés à lancer', formule);
    const cIntitule = champ('Intitulé', intitule);
    const cDd = champ('DD (facultatif)', dd);
    const avisCombat = el('p', { className: 'dj-mj-avis', textContent:
      'Un combat est en cours : cette demande en lancera un nouveau et effacera l\'ordre, les monstres et les tours actuels.' });
    const majChamps = () => {
      avisCombat.hidden = type.value !== 'initiative'
        || !relanceCombat(cases.filter(c => c.checked).map(c => c.value));
      cDd.hidden = type.value === 'initiative';
      oDdVisible.hidden = cDd.hidden || secret.checked || !dd.value.trim();
      cComp.hidden = type.value !== 'competence';
      cStat.hidden = !['sauvegarde', 'caracteristique'].includes(type.value);
      cFormule.hidden = cIntitule.hidden = type.value !== 'libre';
    };
    [type, ...cases].forEach(c => c.addEventListener('change', majChamps));
    secret.addEventListener('change', majChamps);
    dd.addEventListener('input', majChamps);
    majChamps();

    zoneForm.replaceChildren(
      el('p', { className: 'dj-mj-qui' }, 'À qui ? ', tous), liste,
      champ('Type de jet', type), cComp, cStat, cFormule, cIntitule, avisCombat,
      cDd, oDdVisible, oSecret,
      champ('Message aux joueurs (facultatif)', message));

    const controler = () => {
      if (!cases.some(c => c.checked)) return 'Cochez au moins un personnage.';
      if (type.value === 'libre' && !analyserFormule(formule.value)?.des.length) {
        return 'Formule de dés non reconnue. Exemples : 1d20, 2d6+3.';
      }
      // validity : un champ numérique mal rempli a une valeur vide
      if (!cDd.hidden && !dd.validity.valid) return 'Le DD doit être un nombre entier de 1 à 99.';
      return null;
    };

    envoyer = async () => {
      const refus = controler();
      if (refus) { setStatut(refus, true); return; }
      const numero = ouverture;
      btnEnvoyer.disabled = true;
      setStatut('Envoi…');
      try {
        if (type.value === 'initiative' && avisCombat.hidden) {
          // Un combat a pu commencer depuis l'ouverture de la fenêtre
          await actualiserCombat();
          majChamps();
          if (!avisCombat.hidden) {
            setStatut('Un combat vient de commencer : lisez l\'avertissement, puis renvoyez si vous voulez le remplacer.', true);
            avisCombat.scrollIntoView({ block: 'center' });
            return;
          }
        }
        await addDemandesJets(cases.filter(c => c.checked).map(c => c.value), lireDemande());
        if (type.value === 'initiative') await actualiserCombat().catch(() => {});
        await rafraichir();
        if (numero !== ouverture) return;
        setStatut('Demande envoyée.');
        cases.forEach(c => { c.checked = false; });
        message.value = '';
        majChamps();
        montrerResultats();
      } catch (err) {
        if (numero === ouverture) setStatut('Envoi impossible : ' + err.message, true);
      } finally {
        if (numero === ouverture) btnEnvoyer.disabled = false;
      }
    };

    const lireDemande = () => ({
      type_jet: type.value,
      ...{
        competence:      () => ({ cle: comp.value, libelle: COMP_LABELS[comp.value] }),
        sauvegarde:      () => ({ cle: stat.value, libelle: 'Sauvegarde : ' + STAT_LABELS[stat.value] }),
        caracteristique: () => ({ cle: stat.value, libelle: STAT_LABELS[stat.value] }),
        initiative:      () => ({ cle: null, libelle: 'Initiative' }),
        libre:           () => {
          const cle = formule.value.replace(/\s+/g, '').toLowerCase();
          return { cle, libelle: intitule.value.trim() || 'Jet de ' + cle };
        },
      }[type.value](),
      message: message.value.trim() || null,
      dd: cDd.hidden || !dd.value ? null : Number(dd.value),
      dd_visible: !oDdVisible.hidden && ddVisible.checked,
      secret: secret.checked,
    });
  }

  function rendre() {
    const groupes = new Map();
    demandes.forEach(d => {
      if (!groupes.has(d.groupe_id)) groupes.set(d.groupe_id, []);
      groupes.get(d.groupe_id).push(d);
    });
    if (!groupes.size) {
      conteneur.replaceChildren(el('p', { className: 'dj-mj-vide', textContent: 'Aucune demande ces dernières 24 heures.' }));
      return;
    }
    conteneur.replaceChildren(...[...groupes].slice(0, 10).map(([groupeId, lignes]) => {
      const d0 = lignes[0];
      const heure = new Date(d0.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const attente = lignes.some(d => d.statut === 'en_attente');
      const btnAnnuler = attente
        ? el('button', { type: 'button', className: 'btn-lien', textContent: 'Annuler les jets en attente' }) : null;
      btnAnnuler?.addEventListener('click', async () => {
        btnAnnuler.disabled = true;
        try {
          await annulerDemandesJets(groupeId);
          await rafraichir();
        } catch (err) {
          btnAnnuler.disabled = false;
          setStatut('Annulation impossible : ' + err.message, true);
        }
      });
      lignes.sort((a, b) => (a.personnage?.nom ?? '').localeCompare(b.personnage?.nom ?? '', 'fr'));
      return el('div', { className: 'dj-mj-groupe' },
        el('div', { className: 'dj-mj-entete' },
          el('span', { className: 'dj-mj-titre', textContent: d0.libelle }),
          el('span', { className: 'dj-mj-heure', textContent:
            [d0.dd ? `DD ${d0.dd}` : null, d0.secret ? 'Secret' : null, heure].filter(Boolean).join(' · ') })),
        d0.message ? el('p', { className: 'dj-mj-message', textContent: d0.message }) : null,
        el('ul', {}, ...lignes.map(d => el('li', {},
          el('span', { className: 'dj-mj-nom' }, d.personnage?.nom || '(sans nom)',
            el('span', { className: 'dj-mj-detail', textContent:
              d.statut === 'fait' ? d.detail ?? '' : d.statut === 'annule' ? 'Annulé' : 'En attente…' })),
          el('span', { className: 'dj-mj-verdict ' + (d.reussite ? 'reussite' : 'echec'),
            textContent: d.reussite == null ? '' : d.reussite ? 'Réussite' : 'Échec' }),
          el('span', { className: 'dj-mj-total', textContent: d.statut === 'fait' ? d.resultat : '' })))),
        btnAnnuler);
    }));
  }

  async function rafraichir() {
    try {
      demandes = await getDemandesRecentes();
    } catch (err) {
      conteneur.replaceChildren(el('p', { className: 'error-msg',
        textContent: 'Demandes de jet indisponibles : ' + err.message }));
      return;
    }
    lues = true;
    rendre();
    // Premier passage dans ce navigateur : les résultats déjà là ne sont pas nouveaux
    if (!lireIds(CLE_VUS) || (!overlay.hidden && !document.hidden)) marquerVus();
    else majCompteur();
    surChangement();
  }

  // ── Compteur de nouveaux résultats ──
  function nbNouveaux() {
    const vus = lireIds(CLE_VUS);
    return vus ? faites().filter(d => !vus.has(d.id)).length : 0;
  }
  function majCompteur() {
    const n = nbNouveaux();
    compteur.textContent = n || '';
    compteur.hidden = !n;
    const titre = 'Demander un jet' + (n ? ` (${n} nouveau${n > 1 ? 'x' : ''} résultat${n > 1 ? 's' : ''})` : '');
    bouton.title = titre;
    bouton.setAttribute('aria-label', titre);
  }
  function marquerVus() {
    if (!lues) return;
    ecrireIds(CLE_VUS, faites().map(d => d.id));
    majCompteur();
  }
  // Vus ou retirés du journal dans un autre onglet
  window.addEventListener('storage', e => {
    if (e.key === CLE_VUS) majCompteur();
    if (e.key === CLE_RETIRES) surChangement();
  });

  // ── Résultats des joueurs dans le journal du MJ ──
  const journal = {
    lire() {
      const retires = lireIds(CLE_RETIRES);
      return faites().filter(d => !retires?.has(d.id)).map(d => ({
        id: 'demande-' + d.id,
        t: Date.parse(d.repondu_at ?? d.created_at),
        label: `${d.personnage?.nom || '(sans nom)'} : ${d.libelle}${d.secret ? ' (secret)' : ''}`,
        detail: [d.detail, d.reussite == null ? null : d.reussite ? 'Réussite' : 'Échec'].filter(Boolean).join(' · '),
        total: d.resultat,
      }));
    },
    vider: () => { if (lues) ecrireIds(CLE_RETIRES, faites().map(d => d.id)); },
  };

  return { ouvrir, journal, demarrer: () => ecouterDemandesJets('mj', rafraichir) };
}
