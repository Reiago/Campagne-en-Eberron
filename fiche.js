import { requireAuth, isMJ } from './auth.js';
import {
  getPersonnage, getPersonnageById, updatePersonnage,
  getCaracteristiques, updateCaracteristiques,
  getCompetences, updateCompetence,
  getArmes, addArme, updateArme, deleteArme,
  getEquipement, addEquipement, updateEquipement, deleteEquipement,
  getTags, addTag, updateTag, deleteTag, getEquipementTags, linkTag, unlinkTag, searchEquipementBase,
  getSorts, addSort, updateSort, deleteSort,
  getEmplacementsSorts, updateEmplacementSorts,
  getCapacites, addCapacite, updateCapacite, deleteCapacite,
  getEtats, addEtat, updateEtat, deleteEtat,
  getCompagnons, addCompagnon, updateCompagnon, deleteCompagnon,
  getRacesCatalogue, getClassesCatalogue, getCapacitesCatalogueByRace, getCapacitesCatalogueByClasse,
} from './db.js';
import { modificateur, bonusMaitrise, caCalculee, sommeBonusCA, bonusCompetence, perceptionPassive, pvParNiveau, sautLongueur, sautHauteur, chargeMax, bonusToucher, ddSorts, bonusAttaqueSorts, sommeEtats, bonusToucherEtats, bonusDegatsEtats, etatConcerneArme, attaqueADistance, STATS, STAT_LABELS, COMP_CARAC, normaliserNom, avantageDeCondition, TYPES_DEGATS, TYPES_ARMURE, TAGS_SPECIFIQUES, systemeDuTag } from './calculs.js';
import { lancerJet, lancerDe, lancerJetMort, lancerDegats, lancerJetConditionnel, journaliserJet, initJournalJets } from './des.js';
import { initDemandesJoueur } from './demandes-jets.js';

// ── Constantes ─────────────────────────────────────────────────────────────────
// Images des protagonistes, retrouvées par le nom de la fiche (et non par son id)
// pour fonctionner à l'identique sur les bases locale et de production.
const PORTRAITS = [
  { motif: /\bda mao\b/i,   fichier: 'da-mao' },
  { motif: /\baristote\b/i, fichier: 'aristote' },
  { motif: /\bzarn\b/i,     fichier: 'zarn' },
  { motif: /\bbrix\b/i,     fichier: 'brix' },
  { motif: /\bmarteau\b/i,  fichier: 'marteau' },
  { motif: /\bfrack\b/i,    fichier: 'frack' },
];
// Formate une valeur numérique avec son unité, pour qu'elle reste identifiable
// une fois affichée sans titre de champ (ex: "25 ans", "1 m 92").
const UNITE_FORMATTERS = {
  age: v => `${v} ans`,
  poids_kg: v => `${v} kg`,
  taille_cm: v => {
    if (v < 100) return `${v} cm`;
    return `${Math.floor(v / 100)} m ${v % 100}`;
  },
};
const ALIGNEMENTS = [
  'Loyal Bon', 'Neutre Bon', 'Chaotique Bon',
  'Loyal Neutre', 'Vrai Neutre', 'Chaotique Neutre',
  'Loyal Mauvais', 'Neutre Mauvais', 'Chaotique Mauvais',
];
const NIVEAUX_SORTS_LABELS = { 0: 'Sorts mineurs' };
for (let i = 1; i <= 9; i++) NIVEAUX_SORTS_LABELS[i] = 'Niveau ' + i;
const RECHARGEMENTS = { court: 'Repos court', long: 'Repos long', aube: "À l'aube", jamais: 'Jamais' };
const ACTIONS_REQUISES = ['Action', 'Action bonus', 'Réaction', 'Libre'];
const SOURCES_SORTS = { classe: 'Classe', marque: 'Marque', race: 'Race', objet: 'Objet', don: 'Don' };
const ARMES_CONCERNEES = { toutes: 'Toutes les armes', force: 'Armes de Force', dexterite: 'Armes de Dextérité' };
const ARMURE_PAR_DEFAUT = { armure_type: 'legere', armure_ca: 11 };
const ORIGINE_LABELS = { perso: 'Perso', race: 'Race', classe: 'Classe', marque: 'Marque', don: 'Don', objet: 'Objet' };
// Taux de conversion en pièces de cuivre (PC), utilisés pour la valeur des
// objets et le résumé de monnaie (objets tagués "Monnaie").
const TAUX_PC = { pp: 1000, po: 100, pe: 50, pa: 10, pc: 1 };
// Tri & filtres de l'inventaire (état local, non persisté en DB).
let equipementSortKey = 'nom-asc';
let equipementFilterTagIds = new Set();
let fermetureMenusEquipementInitialisee = false;
const COMPARATEURS_EQUIPEMENT = {
  'nom-asc': (a, b) => (a.nom ?? '').localeCompare(b.nom ?? ''),
  'nom-desc': (a, b) => (b.nom ?? '').localeCompare(a.nom ?? ''),
  'valeur-asc': (a, b) => (a.valeur_pc ?? 0) - (b.valeur_pc ?? 0),
  'valeur-desc': (a, b) => (b.valeur_pc ?? 0) - (a.valeur_pc ?? 0),
  'poids-asc': (a, b) => (a.poids ?? 0) - (b.poids ?? 0),
  'poids-desc': (a, b) => (b.poids ?? 0) - (a.poids ?? 0),
};

// Capitalise la première lettre pour l'affichage.
function capitaliser(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}

// ── État ───────────────────────────────────────────────────────────────────────
let perso = null, carac = null, competences = [], armes = [], equipement = [];
let tags = [], tagsByEquipement = {};
let sorts = [], emplacementsSorts = [], capacites = [];
let etats = [];
const etatSaveTimers = {}, etatPendingPatch = {};
let compagnons = [];
const compagnonSaveTimers = {}, compagnonPendingPatch = {};
let racesCatalogue = [], classesCatalogue = [], capacitesCatalogueDisponibles = [];
let emplacementTimers = {};
let reposMode        = localStorage.getItem('repos-mode') || 'auto'; // 'auto' | 'manuel'
let reposDiceCount   = 1;   // nombre de dés à dépenser dans le panneau
let reposRolls       = [];  // résultats des lancers auto [{roll, gain}, ...]
let reposPanelOpen   = false;
const DEBOUNCE_MS = 500;
// Cartes repliables (armes, équipement, sorts, capacités).
// Repliées par défaut. Les cartes dépliées sont mémorisées par id, le temps de la
// visite, car les listes sont reconstruites après un tri, un filtre ou un ajout.
const cartesDepliees = new Set();
// Poignée des attaques, des sorts et des capacités : même geste que sur un objet de l'équipement, sans le glisser.
const POIGNEE_REPLI = '<button type="button" class="equipement-poignee poignee-repli" aria-label="Afficher ou masquer le détail" title="Afficher ou masquer le détail">⠿</button>';
let persoTimer = null, caracTimer = null;
let persoPendingPatch = {}, caracPendingPatch = {};

// ── Mode Jeu / Mode Édition ────────────────────────────────────────────────────
function getMode() {
  return localStorage.getItem('fiche-mode') || 'jeu';
}

function setMode(mode) {
  localStorage.setItem('fiche-mode', mode);
  document.body.classList.toggle('mode-jeu', mode === 'jeu');
  document.body.classList.toggle('mode-edition', mode === 'edition');
  const btn = document.getElementById('btn-mode');
  if (!btn) return;
  // Icône + libellé séparés : sur téléphone seul l'icône reste (bouton carré).
  const [icone, libelle] = mode === 'jeu' ? ['⚔\uFE0E', 'Mode Jeu'] : ['✏\uFE0E', 'Mode Édition'];
  btn.innerHTML = `<span class="btn-mode-ico" aria-hidden="true">${icone}</span><span class="btn-mode-txt">${libelle}</span>`;
  btn.setAttribute('aria-label', libelle);
  btn.classList.toggle('actif', mode === 'jeu');
}

// Appliquer le mode sauvegardé immédiatement (avant chargement des données)
setMode(getMode());

document.getElementById('btn-mode')?.addEventListener('click', () => {
  setMode(getMode() === 'jeu' ? 'edition' : 'jeu');
  // Une portée ou un libellé modifié peut changer le classement des armes. Il est
  // refait ici, pas pendant la saisie, pour ne pas déplacer la carte en cours.
  if (armes.length) remplirArmes();
  // De même pour le niveau ou le nombre d'utilisations d'un sort.
  if (sorts.length) remplirSortsListe();
  if (capacites.length) remplirCapacites();
});

// ── Journal des jets de dés (session, sans base) ──────────────────────────────
initJournalJets({
  bouton:    document.getElementById('btn-journal-jets'),
  modale:    document.getElementById('modal-journal-jets'),
  liste:     document.getElementById('journal-jets-liste'),
  btnVider:  document.getElementById('btn-journal-vider'),
  btnFermer: document.getElementById('btn-journal-fermer'),
  compteur:  document.getElementById('journal-jets-compteur'),
});

// ── Auth & chargement ──────────────────────────────────────────────────────────
const user = await requireAuth('login.html');
if (!user) throw new Error('Non authentifié');
initDemandesJoueur(user).catch(err => console.warn('[fiche] demandes de jet indisponibles', err));

const params = new URLSearchParams(window.location.search);
const ficheId = params.get('id');

const gearLink = document.querySelector('.btn-gear');
if (gearLink && ficheId) gearLink.href = 'parametres.html?id=' + encodeURIComponent(ficheId);

const SANS_PERSONNAGE = 'Aucun personnage associé à ce compte.';
try {
  perso = ficheId ? await getPersonnageById(ficheId) : await getPersonnage(user.id);
  if (!perso) throw new Error(SANS_PERSONNAGE);

  let equipementTagLinks, capsRace, capsClasse;
  [carac, competences, armes, equipement, tags, equipementTagLinks, sorts, emplacementsSorts, capacites,
    etats, compagnons, racesCatalogue, classesCatalogue, capsRace, capsClasse] = await Promise.all([
    getCaracteristiques(perso.id),
    getCompetences(perso.id),
    getArmes(perso.id),
    getEquipement(perso.id),
    getTags(perso.id),
    getEquipementTags(perso.id),
    getSorts(perso.id),
    getEmplacementsSorts(perso.id),
    getCapacites(perso.id),
    // Tolérant : la fiche reste utilisable si la table etats n'existe pas encore
    // (migration de l'étape 7 pas encore passée sur la base).
    getEtats(perso.id).catch(err => { console.warn('[fiche] états indisponibles', err); return []; }),
    // Idem pour la table compagnons (migration de l'étape 9).
    getCompagnons(perso.id).catch(err => { console.warn('[fiche] compagnons indisponibles', err); return []; }),
    getRacesCatalogue(),
    getClassesCatalogue(),
    perso.race_id ? getCapacitesCatalogueByRace(perso.race_id) : Promise.resolve([]),
    perso.classe_id ? getCapacitesCatalogueByClasse(perso.classe_id) : Promise.resolve([]),
  ]);
  capacitesCatalogueDisponibles = [...capsRace, ...capsClasse];
  tagsByEquipement = {};
  equipementTagLinks.forEach(link => {
    (tagsByEquipement[link.equipement_id] ??= []).push(link.tag);
  });

  if (perso.nom) {
    document.title = perso.nom + ' — Eberron';
    document.getElementById('perso-titre').textContent = perso.nom;
  }

  remplirIdentite();
  remplirCarac();
  remplirDeplacements();
  remplirArmure();
  remplirPV();
  remplirCompetences();
  remplirArmes();
  remplirEquipement();
  remplirSorts();
  remplirTraits();
  remplirEtats();
  remplirCompagnons();
  remplirHistorique();
  remplirNotes();
  initModeJeuClics();
} catch (err) {
  if (err.message === SANS_PERSONNAGE) {
    afficherSansPersonnage(await isMJ(user));
  } else if (!perso && ['PGRST116', '22P02'].includes(err.code)) {
    // Aucune ligne renvoyée (fiche supprimée ou d'un autre joueur) ou identifiant mal formé
    afficherFicheIntrouvable();
  } else {
    console.error('[fiche]', err);
    afficherErreur(err.message || 'Impossible de charger la fiche.');
  }
}

// ── Navigation entre blocs ─────────────────────────────────────────────────────
document.querySelectorAll('.fiche-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    activerBloc(tab.dataset.bloc);
    document.getElementById('nav-blocs').classList.remove('open');
  });
});
document.getElementById('nav-toggle').addEventListener('click', () => {
  document.getElementById('nav-blocs').classList.toggle('open');
});

function activerBloc(id) {
  document.querySelectorAll('.fiche-bloc').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.fiche-tab').forEach(t => t.classList.remove('active'));
  document.getElementById('bloc-' + id)?.classList.add('active');
  document.querySelector(`.fiche-tab[data-bloc="${id}"]`)?.classList.add('active');
  placerNavToggle();
}

// ── Burger devant le titre de l'onglet actif en mobile ──────────────────────────
const NAV_TOGGLE_BREAKPOINT = 700;
function placerNavToggle() {
  const navToggle = document.getElementById('nav-toggle');
  const navRow = document.getElementById('nav-row');
  if (!navToggle || !navRow) return;
  const enMobile = window.innerWidth <= NAV_TOGGLE_BREAKPOINT;
  if (enMobile) {
    const titreActif = document.querySelector('.fiche-bloc.active .bloc-title');
    if (titreActif && navToggle.parentElement !== titreActif) {
      titreActif.prepend(navToggle);
    }
  } else if (navToggle.parentElement !== navRow) {
    navRow.prepend(navToggle);
  }
}
placerNavToggle();
window.addEventListener('resize', placerNavToggle);

// ── Swipe mobile entre catégories ──────────────────────────────────────────────
(function initSwipeBlocs() {
  const main = document.getElementById('fiche-main');
  const tabs = Array.from(document.querySelectorAll('.fiche-tab'));
  const SWIPE_BREAKPOINT = 700;
  const SWIPE_MIN_DISTANCE = 50;
  const SWIPE_MAX_OFF_AXIS = 80;

  let startX = 0;
  let startY = 0;
  let tracking = false;

  main.addEventListener('touchstart', (e) => {
    if (window.innerWidth > SWIPE_BREAKPOINT || e.touches.length !== 1) {
      tracking = false;
      return;
    }
    tracking = true;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  main.addEventListener('touchend', (e) => {
    if (!tracking) return;
    tracking = false;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;
    if (Math.abs(dx) < SWIPE_MIN_DISTANCE || Math.abs(dy) > SWIPE_MAX_OFF_AXIS) return;

    const currentIndex = tabs.findIndex(t => t.classList.contains('active'));
    if (currentIndex === -1) return;
    const nextIndex = dx < 0 ? currentIndex + 1 : currentIndex - 1;
    if (nextIndex < 0 || nextIndex >= tabs.length) return;

    activerBloc(tabs[nextIndex].dataset.bloc);
  }, { passive: true });
})();

// ── Sauvegarde automatique ─────────────────────────────────────────────────────
function showSave(status) {
  const el = document.getElementById('save-indicator');
  if (!el) return;
  el.dataset.status = status;
  el.textContent = status === 'saving' ? 'Sauvegarde…' : status === 'ok' ? 'Sauvegardé ✓' : 'Erreur';
  if (status !== 'saving') {
    setTimeout(() => { el.dataset.status = ''; el.textContent = ''; }, 2500);
  }
}

// ── Modale de saisie (remplace prompt(), non fiable sur certains navigateurs comme Arc) ──
const promptModalEl = document.getElementById('prompt-modal');
const promptModalMessage = document.getElementById('prompt-modal-message');
const promptModalInput = document.getElementById('prompt-modal-input');
const promptModalCancel = document.getElementById('prompt-modal-cancel');
const promptModalConfirm = document.getElementById('prompt-modal-confirm');

function promptModal(message) {
  return new Promise(resolve => {
    promptModalMessage.textContent = message;
    promptModalInput.value = '';
    promptModalEl.hidden = false;
    promptModalInput.focus();
    const close = (result) => {
      promptModalEl.hidden = true;
      promptModalCancel.removeEventListener('click', onCancel);
      promptModalConfirm.removeEventListener('click', onConfirm);
      promptModalEl.removeEventListener('click', onOverlayClick);
      promptModalInput.removeEventListener('keydown', onKeydown);
      resolve(result);
    };
    const onCancel = () => close(null);
    const onConfirm = () => close(promptModalInput.value);
    const onOverlayClick = (e) => { if (e.target === promptModalEl) close(null); };
    const onKeydown = (e) => {
      if (e.key === 'Escape') close(null);
      else if (e.key === 'Enter') close(promptModalInput.value);
    };
    promptModalCancel.addEventListener('click', onCancel);
    promptModalConfirm.addEventListener('click', onConfirm);
    promptModalEl.addEventListener('click', onOverlayClick);
    promptModalInput.addEventListener('keydown', onKeydown);
  });
}

// ── Modale de confirmation (remplace confirm(), non fiable sur certains navigateurs comme Arc) ──
// Seul un clic sur le bouton OK valide (résout true). Annuler, Échap, Entrée ou un clic
// en dehors de la fenêtre annulent (résout false).
const confirmModalEl = document.getElementById('confirm-modal');
const confirmModalMessage = document.getElementById('confirm-modal-message');
const confirmModalCancel = document.getElementById('confirm-modal-cancel');
const confirmModalOk = document.getElementById('confirm-modal-ok');

function confirmModal(message) {
  return new Promise(resolve => {
    confirmModalMessage.textContent = message;
    confirmModalEl.hidden = false;
    const close = (result) => {
      confirmModalEl.hidden = true;
      confirmModalCancel.removeEventListener('click', onCancel);
      confirmModalOk.removeEventListener('click', onOk);
      confirmModalEl.removeEventListener('click', onOverlayClick);
      document.removeEventListener('keydown', onKeydown);
      resolve(result);
    };
    const onCancel = () => close(false);
    const onOk = () => close(true);
    const onOverlayClick = (e) => { if (e.target === confirmModalEl) close(false); };
    const onKeydown = (e) => { if (e.key === 'Escape' || e.key === 'Enter') close(false); };
    confirmModalCancel.addEventListener('click', onCancel);
    confirmModalOk.addEventListener('click', onOk);
    confirmModalEl.addEventListener('click', onOverlayClick);
    document.addEventListener('keydown', onKeydown);
  });
}

// ── Modale d'information (un seul bouton OK) ──────────────────────────────────
const infoModalEl = document.getElementById('info-modal');
const infoModalMessage = document.getElementById('info-modal-message');
const infoModalOk = document.getElementById('info-modal-ok');

function infoModal(message) {
  return new Promise(resolve => {
    infoModalMessage.textContent = message;
    infoModalEl.hidden = false;
    infoModalOk.focus();
    const close = () => {
      infoModalEl.hidden = true;
      infoModalOk.removeEventListener('click', close);
      infoModalEl.removeEventListener('click', onOverlayClick);
      document.removeEventListener('keydown', onKeydown);
      resolve();
    };
    const onOverlayClick = (e) => { if (e.target === infoModalEl) close(); };
    const onKeydown = (e) => { if (e.key === 'Escape' || e.key === 'Enter') close(); };
    infoModalOk.addEventListener('click', close);
    infoModalEl.addEventListener('click', onOverlayClick);
    document.addEventListener('keydown', onKeydown);
  });
}

// ── Bonus conditionnels (compétences, jets de sauvegarde) ──────────────────────
// Données : { bonus_de: '1d4' | null, condition: 'Créatures surnaturelles' | null }.
const bonusCondModalEl = document.getElementById('bonus-cond-modal');
const bonusCondModalTitre = document.getElementById('bonus-cond-modal-titre');
const bonusCondModalDe = document.getElementById('bonus-cond-modal-de');
const bonusCondModalCondition = document.getElementById('bonus-cond-modal-condition');
const bonusCondModalCancel = document.getElementById('bonus-cond-modal-cancel');
const bonusCondModalOk = document.getElementById('bonus-cond-modal-ok');

// Résout { bonus_de, condition } (valeurs vides → null), ou null si annulé.
function bonusCondModal(titre, valeurs) {
  return new Promise(resolve => {
    bonusCondModalTitre.textContent = titre;
    bonusCondModalDe.value = valeurs?.bonus_de ?? '';
    bonusCondModalCondition.value = valeurs?.condition ?? '';
    bonusCondModalEl.hidden = false;
    bonusCondModalDe.focus();
    const valider = () => close({
      bonus_de: bonusCondModalDe.value.trim().replace(/^\+/, '') || null,
      condition: bonusCondModalCondition.value.trim() || null,
    });
    const close = (result) => {
      bonusCondModalEl.hidden = true;
      bonusCondModalCancel.removeEventListener('click', onCancel);
      bonusCondModalOk.removeEventListener('click', valider);
      bonusCondModalEl.removeEventListener('click', onOverlayClick);
      bonusCondModalEl.removeEventListener('keydown', onKeydown);
      resolve(result);
    };
    const onCancel = () => close(null);
    const onOverlayClick = (e) => { if (e.target === bonusCondModalEl) close(null); };
    const onKeydown = (e) => {
      if (e.key === 'Escape') close(null);
      else if (e.key === 'Enter') valider();
    };
    bonusCondModalCancel.addEventListener('click', onCancel);
    bonusCondModalOk.addEventListener('click', valider);
    bonusCondModalEl.addEventListener('click', onOverlayClick);
    bonusCondModalEl.addEventListener('keydown', onKeydown);
  });
}

function echapperHtml(texte) {
  return String(texte ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function aUnBonusCond(data) {
  return !!(data?.bonus_de || data?.condition);
}

// Remplit `el` avec le badge (« +1d4 », « Av. », « Désav. », « Cond. ») ou, en
// Mode Édition, un petit bouton d'ajout. En Mode Jeu, le badge lance le jet
// avec le bonus ; en Mode Édition, il ouvre la modale.
function renderBadgeConditionnel(el, data, { onRoll, onEdit }) {
  el.innerHTML = '';
  const btn = document.createElement('button');
  btn.type = 'button';
  if (aUnBonusCond(data)) {
    const av = avantageDeCondition(data.condition);
    btn.className = 'bonus-cond-badge mode-jeu-ok';
    btn.dataset.type = data.bonus_de ? 'de' : av > 0 ? 'av' : av < 0 ? 'desav' : 'cond';
    btn.textContent = data.bonus_de ? '+' + data.bonus_de : av > 0 ? 'Av.' : av < 0 ? 'Désav.' : 'Cond.';
    btn.title = [data.bonus_de ? '+' + data.bonus_de : null, data.condition].filter(Boolean).join(' — ');
  } else {
    btn.className = 'bonus-cond-ajout';
    btn.textContent = '+ cond.';
    btn.title = 'Ajouter un bonus conditionnel';
  }
  btn.addEventListener('click', e => {
    e.stopPropagation();
    if (getMode() === 'jeu') { if (aUnBonusCond(data)) onRoll(); }
    else onEdit();
  });
  el.appendChild(btn);
}

// Libellé du toast : « Investigation — Créatures surnaturelles ».
function labelJetConditionnel(base, data) {
  return echapperHtml(data?.condition ? `${base} — ${data.condition}` : base);
}

function lancerAvecBonusCond(mod, data, labelBase) {
  lancerJetConditionnel(mod, {
    bonusDe: data?.bonus_de || null,
    avantage: avantageDeCondition(data?.condition),
  }, labelJetConditionnel(labelBase, data));
}

function schedulePersoSave(patch) {
  Object.assign(perso, patch);
  Object.assign(persoPendingPatch, patch);
  clearTimeout(persoTimer);
  persoTimer = setTimeout(async () => {
    const patchToSave = persoPendingPatch;
    persoPendingPatch = {};
    showSave('saving');
    try { await updatePersonnage(perso.id, patchToSave); showSave('ok'); }
    catch { showSave('error'); }
  }, DEBOUNCE_MS);
}

function scheduleCaracSave(patch) {
  Object.assign(carac, patch);
  Object.assign(caracPendingPatch, patch);
  clearTimeout(caracTimer);
  caracTimer = setTimeout(async () => {
    const patchToSave = caracPendingPatch;
    caracPendingPatch = {};
    showSave('saving');
    try {
      await updateCaracteristiques(carac.id, patchToSave);
      showSave('ok');
      recalculerTout();
    } catch { showSave('error'); }
  }, DEBOUNCE_MS);
}

// ── Recalcul en cascade ────────────────────────────────────────────────────────
function recalculerTout() {
  recalculerModsEtJdS();
  recalculerArmure();
  recalculerCompetences();
  recalculerInitiative();
  recalculerBM();
  recalculerPVMax();
  recalculerDeplacements();
  recalculerArmes();
  recalculerSortsTotaux();
}

// ── Clics Mode Jeu sur les valeurs calculées ───────────────────────────────────
function initModeJeuClics() {
  // Zone valeur + modificateur → jet de caractéristique
  STATS.forEach(stat => {
    document.getElementById('roll-' + stat)?.addEventListener('click', () => {
      if (getMode() !== 'jeu') return;
      lancerJet(modificateur(carac[stat] ?? 10), STAT_LABELS[stat]);
    });
  });

  // Ligne jet de sauvegarde → jet de sauvegarde
  STATS.forEach(stat => {
    document.getElementById('carac-' + stat)?.closest('.carac-box')?.querySelector('.carac-box-jds')?.addEventListener('click', () => {
      if (getMode() !== 'jeu') return;
      lancerJet(bonusJdS(stat), 'Sauv. ' + STAT_LABELS[stat]);
    });
  });

  // Initiative
  document.getElementById('roll-initiative')?.addEventListener('click', () => {
    if (getMode() !== 'jeu') return;
    lancerJet(modificateur(carac.dexterite ?? 10), 'Initiative');
  });
}

// ── Bloc 1 : Identité ──────────────────────────────────────────────────────────
function remplirPortrait() {
  const portrait = PORTRAITS.find(p => p.motif.test(perso.nom ?? ''));
  if (!portrait) return;

  const src = `images/protagonistes/${portrait.fichier}.webp`;
  const bouton = document.getElementById('id-portrait');
  const img = document.getElementById('id-portrait-img');
  const modale = document.getElementById('portrait-modal');
  const imgModale = document.getElementById('portrait-modal-img');
  const btnFermer = document.getElementById('portrait-modal-fermer');

  img.src = imgModale.src = src;
  img.alt = imgModale.alt = `Portrait de ${perso.nom}`;
  bouton.hidden = false;
  bouton.closest('.id-grid').classList.add('avec-portrait');

  const fermer = () => {
    if (modale.hidden) return;
    modale.hidden = true;
    bouton.focus();
  };
  bouton.addEventListener('click', () => {
    modale.hidden = false;
    btnFermer.focus();
  });
  modale.addEventListener('click', fermer);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') fermer(); });
}

// Champ texte qui affiche "valeur + unité" au repos, et la valeur brute en édition.
function bindChampUnite(f) {
  const el = document.getElementById('id-' + f);
  if (!el) return;
  const formatter = UNITE_FORMATTERS[f];

  const afficherFormate = () => {
    const v = perso[f];
    el.value = (v === null || v === undefined || v === '') ? '' : formatter(v);
  };
  afficherFormate();

  el.addEventListener('focus', () => {
    el.value = perso[f] ?? '';
  });
  el.addEventListener('blur', () => {
    const raw = el.value.replace(/[^\d]/g, '');
    const num = raw === '' ? null : Number(raw);
    perso[f] = num;
    schedulePersoSave({ [f]: num });
    afficherFormate();
  });
}

function remplirIdentite() {
  const champsTxt = ['nom', 'sous_classe', 'marque_draconique', 'dieu', 'devise', 'description_physique'];
  const champsNum = ['niveau', 'xp'];
  const champsUnite = ['age', 'taille_cm', 'poids_kg'];

  champsTxt.forEach(f => {
    const el = document.getElementById('id-' + f);
    if (!el) return;
    el.value = perso[f] ?? '';
    el.addEventListener('input', () => {
      schedulePersoSave({ [f]: el.value });
      if (f === 'nom') {
        document.getElementById('perso-titre').textContent = el.value || 'Fiche de personnage';
        document.title = (el.value || 'Fiche') + ' — Eberron';
      }
    });
  });

  let niveauAvantEdition = perso.niveau ?? 1;
  const recalculerNiveau = () => {
    recalculerBM();
    recalculerModsEtJdS();
    recalculerCompetences();
    remplirDesDeVie();
    remplirPVNiveaux();
    recalculerPVMax();
    recalculerSortsTotaux();
  };

  champsNum.forEach(f => {
    const el = document.getElementById('id-' + f);
    if (!el) return;
    el.value = perso[f] ?? '';
    if (f === 'niveau') {
      el.addEventListener('focus', () => {
        niveauAvantEdition = perso.niveau ?? 1;
      });
    }
    el.addEventListener('input', () => {
      schedulePersoSave({ [f]: el.value === '' ? null : Number(el.value) });
      if (f === 'niveau') recalculerNiveau();
    });
    if (f === 'niveau') {
      el.addEventListener('change', async () => {
        const nouveauNiveau = el.value === '' ? null : Number(el.value);
        if (nouveauNiveau !== null && nouveauNiveau < niveauAvantEdition) {
          const confirme = await confirmModal(`Le niveau passe de ${niveauAvantEdition} à ${nouveauNiveau}. Les informations liées au niveau perdu (dés de vie, points de vie, sorts, emplacements, etc.) risquent d'être perdues.`);
          if (!confirme) {
            el.value = niveauAvantEdition;
            schedulePersoSave({ niveau: niveauAvantEdition });
            recalculerNiveau();
            return;
          }
        }
        niveauAvantEdition = nouveauNiveau ?? niveauAvantEdition;
      });
    }
  });

  champsUnite.forEach(bindChampUnite);

  const sel = document.getElementById('id-alignement');
  if (sel) {
    ALIGNEMENTS.forEach(a => {
      const opt = document.createElement('option');
      opt.value = a; opt.textContent = a;
      sel.appendChild(opt);
    });
    sel.value = perso.alignement ?? '';
    sel.addEventListener('change', () => schedulePersoSave({ alignement: sel.value }));
  }

  remplirRaceClasseSelects();
  remplirPortrait();
}

// Remplit les listes déroulantes Race/Classe depuis le catalogue MJ. Si la
// fiche a une ancienne valeur texte (avant migration vers le catalogue) qui
// ne correspond à aucune entrée, on l'affiche en fallback sans la perdre.
function remplirRaceClasseSelects() {
  [
    { selId: 'id-classe', fallbackId: 'id-classe-fallback', catalogue: classesCatalogue, field: 'classe_id', legacy: perso.classe },
    { selId: 'id-race',   fallbackId: 'id-race-fallback',   catalogue: racesCatalogue,   field: 'race_id',   legacy: perso.race },
  ].forEach(({ selId, fallbackId, catalogue, field, legacy }) => {
    const sel = document.getElementById(selId);
    if (!sel) return;
    catalogue.forEach(item => {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.nom;
      sel.appendChild(opt);
    });
    sel.value = perso[field] ?? '';

    const fallback = document.getElementById(fallbackId);
    if (fallback) {
      if (!perso[field] && legacy) {
        fallback.hidden = false;
        fallback.textContent = `Ancienne valeur : ${legacy} — sélectionnez la correspondance ci-dessus.`;
      } else {
        fallback.hidden = true;
      }
    }

    sel.addEventListener('change', async () => {
      schedulePersoSave({ [field]: sel.value || null });
      if (fallback) fallback.hidden = true;
      await rafraichirCapacitesCatalogueDisponibles();
      remplirPanneauCapacitesCatalogue();
    });
  });
}

async function rafraichirCapacitesCatalogueDisponibles() {
  const [capsRace, capsClasse] = await Promise.all([
    perso.race_id ? getCapacitesCatalogueByRace(perso.race_id) : Promise.resolve([]),
    perso.classe_id ? getCapacitesCatalogueByClasse(perso.classe_id) : Promise.resolve([]),
  ]);
  capacitesCatalogueDisponibles = [...capsRace, ...capsClasse];
}

// ── Bloc 2 : Caractéristiques ──────────────────────────────────────────────────
function remplirCarac() {
  if (!carac) return;

  STATS.forEach(stat => {
    const valInput = document.getElementById('carac-' + stat);
    const modEl    = document.getElementById('mod-' + stat);
    if (!valInput || !modEl) return;

    valInput.value = carac[stat] ?? 10;
    modEl.textContent = fmt(modificateur(carac[stat] ?? 10));

    valInput.addEventListener('input', () => {
      const val = Number(valInput.value) || 10;
      modEl.textContent = fmt(modificateur(val));
      scheduleCaracSave({ [stat]: val });
    });
  });

  STATS.forEach(stat => {
    const key   = 'maitrise_jds_' + stat;
    const cb    = document.getElementById('jds-maitrise-' + stat);
    const valEl = document.getElementById('jds-val-' + stat);
    if (!cb || !valEl) return;

    cb.checked = carac[key] ?? false;
    cb.addEventListener('change', () => {
      scheduleCaracSave({ [key]: cb.checked });
      recalculerModsEtJdS();
    });

    const jdsBox = valEl.closest('.carac-box-jds');
    let condEl = document.getElementById('jds-cond-' + stat);
    if (jdsBox && !condEl) {
      condEl = document.createElement('div');
      condEl.className = 'jds-cond';
      condEl.id = 'jds-cond-' + stat;
      jdsBox.insertAdjacentElement('afterend', condEl);
    }
    renderJdsCondition(stat);
  });

  recalculerModsEtJdS();
  recalculerBM();
  recalculerInitiative();
}

function bonusJdS(stat) {
  const bm = bonusMaitrise(perso.niveau ?? 1);
  return modificateur(carac[stat] ?? 10) + (carac['maitrise_jds_' + stat] ? bm : 0);
}

function renderJdsCondition(stat) {
  const el = document.getElementById('jds-cond-' + stat);
  if (!el) return;
  const data = (carac.jds_conditions ?? {})[stat] ?? null;
  el.classList.toggle('vide', !aUnBonusCond(data));
  renderBadgeConditionnel(el, data, {
    onRoll: () => lancerAvecBonusCond(bonusJdS(stat), data, 'Sauv. ' + STAT_LABELS[stat]),
    onEdit: async () => {
      const nomCarac = STAT_LABELS[stat];
      const de = /^[AEIOUÉÈ]/i.test(nomCarac) ? "d'" : 'de ';
      const res = await bonusCondModal('Jet de sauvegarde ' + de + nomCarac, data);
      if (!res) return;
      const toutes = { ...(carac.jds_conditions ?? {}) };
      if (aUnBonusCond(res)) toutes[stat] = res; else delete toutes[stat];
      scheduleCaracSave({ jds_conditions: toutes });
      renderJdsCondition(stat);
    },
  });
}

function recalculerModsEtJdS() {
  if (!carac) return;
  const bm = bonusMaitrise(perso.niveau ?? 1);
  STATS.forEach(stat => {
    const mod    = modificateur(carac[stat] ?? 10);
    const jdsKey = 'maitrise_jds_' + stat;
    const valEl  = document.getElementById('jds-val-' + stat);
    if (valEl) valEl.textContent = fmt(mod + (carac[jdsKey] ? bm : 0));
  });
}

function recalculerBM() {
  const bm = bonusMaitrise(perso.niveau ?? 1);
  const el = document.getElementById('bonus-maitrise');
  if (el) el.textContent = '+' + bm;
}

function recalculerInitiative() {
  const el = document.getElementById('initiative-val');
  if (!el || !carac) return;
  el.textContent = fmt(modificateur(carac.dexterite ?? 10));
}

// ── Bloc 3 : Déplacements & Charge ────────────────────────────────────────────
function remplirDeplacements() {
  if (!perso) return;

  ['vitesse_base_m', 'vitesse_nage_m', 'vitesse_escalade_m', 'vitesse_vol_m'].forEach(f => {
    const el = document.getElementById('dep-' + f);
    if (!el) return;
    el.value = perso[f] ?? '';
    el.addEventListener('input', () => {
      schedulePersoSave({ [f]: el.value === '' ? null : Number(el.value) });
      recalculerVitesses();
    });
  });

  // Bonus manuels de saut (m), ajoutés avec et sans élan.
  ['bonus_saut_longueur_m', 'bonus_saut_hauteur_m'].forEach(f => {
    const el = document.getElementById('dep-' + f);
    if (!el) return;
    el.value = Number(perso[f]) || '';
    el.addEventListener('input', () => {
      schedulePersoSave({ [f]: Number(el.value) || 0 });
      recalculerDeplacements();
    });
  });

  recalculerDeplacements();
}

// Distance en mètres, format français : 16,5 m ; 8,25 m ; 9 m
function fmtMetres(v) {
  return Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' m';
}

function recalculerVitesses() {
  // Les états actifs (Changement : +1,5 m) s'ajoutent à la vitesse de base ;
  // la nage et l'escalade calculées (base ÷ 2) en tiennent compte.
  const bonusEtats = sommeEtats(etats, 'bonus_vitesse_m');
  const baseSaisie = perso?.vitesse_base_m ?? null;
  const base = baseSaisie != null ? Number(baseSaisie) + bonusEtats : null;
  const baseAff = base != null ? fmtMetres(base) : '—';

  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

  set('dep-disp-base', baseAff);
  const avecEtat = base != null && bonusEtats !== 0;
  document.getElementById('dep-disp-base')?.classList.toggle('modifie-par-etat', avecEtat);
  set('dep-note-base', avecEtat ? 'dont ' + detailEtatsChamp('bonus_vitesse_m', v => (v > 0 ? '+' : '') + fmtMetres(v)) : '');

  // Nage : valeur manuelle si saisie, sinon base / 2
  const nage = perso?.vitesse_nage_m;
  if (nage != null) {
    set('dep-disp-nage', fmtMetres(nage));
    set('dep-note-nage', '');
  } else if (base != null) {
    set('dep-disp-nage', fmtMetres(base / 2));
    set('dep-note-nage', 'base ÷ 2');
  } else {
    set('dep-disp-nage', '—');
    set('dep-note-nage', '');
  }

  // Escalade : même règle que nage
  const escalade = perso?.vitesse_escalade_m;
  if (escalade != null) {
    set('dep-disp-escalade', fmtMetres(escalade));
    set('dep-note-escalade', '');
  } else if (base != null) {
    set('dep-disp-escalade', fmtMetres(base / 2));
    set('dep-note-escalade', 'base ÷ 2');
  } else {
    set('dep-disp-escalade', '—');
    set('dep-note-escalade', '');
  }

  // Vol : uniquement si valeur saisie
  const vol = perso?.vitesse_vol_m;
  set('dep-disp-vol', vol != null ? fmtMetres(vol) : '—');
}

function recalculerDeplacements() {
  if (!carac) return;
  const valForce = carac.force ?? 10;
  const modForce = modificateur(valForce);

  const ftToM = v => Math.round(v * 0.3 * 10) / 10;

  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('dep-force-label', valForce);

  // Règle officielle (en pieds, convertie) + bonus manuel, avec et sans élan.
  const bonusLong = Number(perso?.bonus_saut_longueur_m) || 0;
  const bonusHaut = Number(perso?.bonus_saut_hauteur_m) || 0;
  const plusBonus = b => (b ? ` ${b > 0 ? '+' : '−'} ${fmtMetres(Math.abs(b))}` : '');
  const sauts = [
    ['long-elan', ftToM(sautLongueur(valForce, true)), bonusLong, 'Force en pieds'],
    ['long-sans', ftToM(sautLongueur(valForce, false)), bonusLong, 'Force / 2 pieds'],
    ['haut-elan', ftToM(sautHauteur(modForce, true)), bonusHaut, '3 + mod. Force'],
    ['haut-sans', ftToM(sautHauteur(modForce, false)), bonusHaut, '(3 + mod. Force) / 2'],
  ];
  sauts.forEach(([cle, base, bonus, regle]) => {
    const total = Math.max(0, Math.round((base + bonus) * 100) / 100);
    set('dep-saut-' + cle, fmtMetres(total));
    set('dep-note-' + cle, regle + plusBonus(bonus));
    const valEl = document.getElementById('dep-saut-' + cle);
    if (valEl) valEl.title = bonus ? `${regle} : ${fmtMetres(base)}\nBonus : ${plusBonus(bonus).trim()}` : '';
  });
  set('dep-charge-max', chargeMax(valForce) + ' kg');
  recalculerVitesses();
}

// ── Cartes repliables (armes, équipement, sorts, capacités) ──────────────────────────
// La poignée ⠿ bascule toujours ; un clic sur le fond de la carte aussi, limité à
// l'en-tête une fois dépliée pour ne pas la refermer en consultant le détail.
function initCarteRepliable(card, id, selecteurEntete, surBascule) {
  const selecteurBascule = '.equipement-poignee';
  const bascule = card.querySelector(selecteurBascule);
  const appliquer = () => {
    const depliee = cartesDepliees.has(id);
    card.classList.toggle('expanded', depliee);
    bascule.setAttribute('aria-expanded', String(depliee));
    surBascule?.(depliee);
  };
  card.classList.add('carte-repliable');
  card.addEventListener('click', e => {
    // Une attaque est une carte repliable posée sur celle de son objet.
    if (e.target.closest('.carte-repliable') !== card) return;
    if (!e.target.closest(selecteurBascule)) {
      if (e.target.closest('input, select, textarea, button, summary, .val-clickable, .arme-equiper, .sort-prepare-wrap')) return;
      if (cartesDepliees.has(id) && !e.target.closest(selecteurEntete)) return;
    }
    if (!cartesDepliees.delete(id)) cartesDepliees.add(id);
    appliquer();
  });
  appliquer();
}

// ── Bloc 7 : Armes ────────────────────────────────────────────────────────────
// Une ligne de `armes` est une attaque, rattachée à un objet de l'équipement
// (tag « Arme ») ou à aucun (crocs, sort…). Les attaques d'un objet s'affichent
// dans ce bloc et sur la carte de l'objet : ce sont les mêmes données.
function objetDeLArme(arme) {
  return arme.equipement_id ? equipement.find(o => o.id === arme.equipement_id) : undefined;
}

function armesDeLObjet(itemId) {
  return armes.filter(a => a.equipement_id === itemId);
}

function nomArme(arme) {
  const nom = objetDeLArme(arme)?.nom || arme.nom || 'Arme';
  return arme.libelle ? `${nom} (${arme.libelle})` : nom;
}

function nouvelleArme(champs = {}) {
  return {
    personnage_id: perso.id,
    nom: '',
    caracteristique: 'force',
    maitrise: false,
    bonus_magie: 0,
    bonus_special: 0,
    de_degats: '1d6',
    bonus_degats_special: 0,
    type_degats: '',
    ...champs,
  };
}

// Tag système « Arme » ou « Armure » porté par l'objet, s'il y en a un.
function tagSpecifique(itemId, systeme) {
  return tagsDeObjet(itemId).find(t => t.systeme === systeme);
}

async function poserTagSpecifique(itemId, systeme) {
  if (tagSpecifique(itemId, systeme)) return;
  const tag = await obtenirOuCreerTag(TAGS_SPECIFIQUES[systeme], systeme);
  await linkTag(itemId, tag.id);
}

// Un objet sans attaque n'est plus une arme : son tag « Arme » est retiré.
async function retirerTagArmeSiVide(itemId, armeRetiree) {
  if (armesDeLObjet(itemId).some(a => a.id !== armeRetiree.id)) return;
  const tag = tagSpecifique(itemId, 'arme');
  if (tag) await unlinkTag(itemId, tag.id);
  const item = equipement.find(o => o.id === itemId);
  if (item) await rangerArme(item);
}

// Un objet qui n'est plus une arme n'est plus porté. Pour une armure, le port
// ne dépend pas du tag « Arme ».
async function rangerArme(item) {
  if (!item.equipe || tagSpecifique(item.id, 'armure')) return;
  await updateEquipement(item.id, { equipe: false });
  item.equipe = false;
}

// Rattache une attaque à un objet, ou la détache (itemId = null).
async function lierArme(arme, itemId) {
  const ancienId = arme.equipement_id;
  const patch = itemId
    ? { equipement_id: itemId }
    : { equipement_id: null, nom: nomArme(arme), libelle: null };
  try {
    showSave('saving');
    if (itemId) await poserTagSpecifique(itemId, 'arme');
    await updateArme(arme.id, patch);
    if (ancienId && ancienId !== itemId) await retirerTagArmeSiVide(ancienId, arme);
    Object.assign(arme, patch);
    showSave('ok');
  } catch (err) { showSave('error'); console.error(err); }
  try { await rafraichirEquipementDepuisDB(); } catch (err) { console.error(err); }
}

// Répercute une modification sur l'autre carte de la même attaque.
function synchroniserCartesArme(arme, source) {
  document.querySelectorAll(`.arme-card[data-id="${arme.id}"]`).forEach(c => {
    if (c !== source) c.replaceWith(renderArmeCard(arme, {
      integree: c.classList.contains('arme-integree'),
      groupee: c.classList.contains('arme-groupee'),
    }));
  });
}

// Ouvre le détail d'une attaque sur la carte de son objet. La clé est distincte de
// celle du bloc Armes : chaque bloc garde ses propres cartes dépliées.
function cleAttaqueObjet(armeId) {
  return armeId + '-objet';
}

// Repère les réglages facultatifs vides ou à 0 : estompés en Mode Édition, masqués en Mode Jeu.
function marquerChampsVides(card) {
  card.querySelectorAll('.champ-facultatif').forEach(champ => {
    const valeur = champ.querySelector('input').value.trim();
    champ.classList.toggle('champ-vide', !valeur || Number(valeur) === 0);
  });
}

// Regroupe les attaques par arme (objet lié ; une attaque sans objet reste seule)
// et range les armes en sections : équipées, corps à corps, jet et distance.
// Une arme utilisable des deux façons (dague) compte comme corps à corps.
// Les équipées suivent le même ordre ; à égalité, l'ordre de saisie est gardé.
function sectionsArmes() {
  const aDistance = a => attaqueADistance(a, objetDeLArme(a)?.nom || a.nom);
  const groupes = new Map();
  armes.forEach(a => {
    const objet = objetDeLArme(a);
    const cle = objet?.id ?? a.id;
    if (!groupes.has(cle)) groupes.set(cle, { objet, attaques: [] });
    groupes.get(cle).attaques.push(a);
  });
  const liste = [...groupes.values()];
  liste.forEach(g => {
    g.attaques.sort((a, b) => aDistance(a) - aDistance(b));
    g.distance = g.attaques.every(aDistance);
  });
  liste.sort((a, b) => a.distance - b.distance);
  return [
    { titre: 'Équipées', groupes: liste.filter(g => g.objet?.equipe) },
    { titre: 'Corps à corps', groupes: liste.filter(g => !g.objet?.equipe && !g.distance) },
    { titre: 'Jet et distance', groupes: liste.filter(g => !g.objet?.equipe && g.distance) },
  ].filter((s, i) => i === 0 || s.groupes.length); // « Équipées » reste, même vide
}

// Équipe ou retire une arme, depuis ce bloc ou depuis l'équipement. Plusieurs
// armes peuvent être équipées ; un objet qui est aussi une armure ou un bouclier
// suit la règle des armures (un seul par emplacement).
async function equiperArme(item, equipe) {
  if (tagSpecifique(item.id, 'armure')) {
    await porterObjet(equipe ? item : null, emplacementArmure(item));
    return;
  }
  try {
    showSave('saving');
    await updateEquipement(item.id, { equipe });
    item.equipe = equipe;
    showSave('ok');
  } catch (err) { showSave('error'); console.error(err); }
  const cb = document.querySelector(`.equipement-card[data-id="${item.id}"] .arme-equiper-cb`);
  if (cb) cb.checked = !!item.equipe;
  remplirArmes();
}

// Case « Équipée » d'une arme ou d'une armure, dans les blocs Armes et Équipement.
function creerCaseEquipee(objet) {
  const label = document.createElement('label');
  label.className = 'arme-equiper mode-jeu-ok';
  label.title = 'Équipée';
  label.innerHTML = '<input type="checkbox" class="case-maitrise mode-jeu-ok arme-equiper-cb" aria-label="Équipée" /><span>Équipée</span>';
  const cb = label.querySelector('input');
  cb.checked = !!objet.equipe;
  cb.dataset.objetId = objet.id;
  cb.addEventListener('change', async e => {
    e.stopPropagation(); // ne concerne pas les champs de l'attaque
    cb.disabled = true;
    await equiperArme(objet, cb.checked);
    cb.disabled = false;
    if (cb.isConnected) return;
    // Le bloc Armes a été reconstruit : le focus suit l'arme, sans défilement.
    document.querySelector(`#armes-container .arme-equiper-cb[data-objet-id="${objet.id}"]`)?.focus({ preventScroll: true });
  });
  return label;
}

// Une carte seule, ou un cadre au nom de l'arme si elle a plusieurs attaques.
function renderGroupeArme({ objet, attaques }) {
  if (attaques.length === 1) return renderArmeCard(attaques[0]);
  const groupe = document.createElement('div');
  groupe.className = 'arme-groupe';
  const titre = document.createElement('h4');
  titre.className = 'arme-groupe-titre';
  titre.dataset.objetId = objet.id;
  titre.textContent = objet.nom || 'Arme';
  const entete = document.createElement('div');
  entete.className = 'arme-groupe-entete';
  entete.append(titre, creerCaseEquipee(objet));
  groupe.append(entete, ...attaques.map(a => renderArmeCard(a, { groupee: true })));
  return groupe;
}

function remplirArmes() {
  const container = document.getElementById('armes-container');
  if (!container) return;
  container.innerHTML = '';

  if (!armes.length) {
    const empty = document.createElement('p');
    empty.className = 'armes-empty';
    empty.textContent = 'Aucune arme — ajoutez-en une en Mode Édition.';
    container.appendChild(empty);
  } else {
    sectionsArmes().forEach(({ titre, groupes }) => {
      const h = document.createElement('h3');
      h.className = 'bloc-subtitle';
      h.textContent = titre;
      container.append(h, ...groupes.map(renderGroupeArme));
      if (!groupes.length) {
        const vide = document.createElement('p');
        vide.className = 'armes-empty';
        vide.textContent = 'Aucune arme équipée.';
        container.append(vide);
      }
    });
  }

  // onclick : la fonction est rappelée à chaque rechargement de l'équipement.
  const addBtn = document.getElementById('btn-add-arme');
  if (addBtn) addBtn.onclick = async () => {
    try {
      showSave('saving');
      const created = await addArme(nouvelleArme());
      showSave('ok');
      armes.push(created);
      cartesDepliees.add(created.id);
      remplirArmes();
      // La nouvelle carte n'est pas forcément la dernière de la liste.
      const carte = container.querySelector(`.arme-card[data-id="${created.id}"]`);
      carte.scrollIntoView({ block: 'center' });
      carte.querySelector('.arme-nom-input').focus({ preventScroll: true });
    } catch (err) {
      showSave('error');
      console.error(err);
    }
  };
}

// Repliée ou non, l'en-tête résume l'attaque sur une ligne ; les réglages suivent, dépliée.
// integree : carte affichée sur l'objet dans l'équipement (le nom étant celui de
// l'objet, elle ne montre que le libellé de l'attaque).
// groupee : carte du bloc Armes placée sous le nom de l'arme, avec le libellé aussi.
function renderArmeCard(arme, { integree = false, groupee = false } = {}) {
  const parLibelle = integree || groupee;
  const card = document.createElement('div');
  card.className = 'arme-card';
  card.classList.toggle('arme-integree', integree);
  card.classList.toggle('arme-groupee', groupee);
  card.dataset.id = arme.id;

  const mId = 'arme-m-' + arme.id + (integree ? '-objet' : '');

  const libelleNom = parLibelle ? 'Libellé de l\'attaque (facultatif)' : 'Nom de l\'arme';
  card.innerHTML = `
    <div class="arme-header">
      ${POIGNEE_REPLI}
      <div class="fiche-field arme-nom-field">
        <input type="text" class="arme-nom-input" title="${libelleNom}" aria-label="${libelleNom}" placeholder="${parLibelle ? 'Attaque' : 'Épée longue'}" />
      </div>
      <div class="arme-totaux">
        <span class="arme-total-val arme-toucher-val champ-calcule val-clickable">—</span>
        <span class="arme-degats-ligne">
          <span class="arme-total-val arme-degats-val champ-calcule val-clickable">—</span>
          <button type="button" class="arme-degats-cond val-clickable mode-jeu-ok" hidden></button>
          <span class="arme-type-note"></span>
        </span>
      </div>
      <button class="btn-structurel arme-del-btn" title="Supprimer cette attaque">✕</button>
    </div>
    <div class="arme-details-grid">
      <div class="fiche-field arme-carac-field">
        <label>Carac.</label>
        <select class="arme-carac-select">
          <option value="force">Force</option>
          <option value="dexterite">Dextérité</option>
        </select>
      </div>
      <div class="fiche-field arme-type-field">
        <label>Type de dégâts</label>
        <select class="arme-type-select">
          <option value="">— Choisir —</option>
          ${TYPES_DEGATS.map(t => `<option value="${t}">${t}</option>`).join('')}
        </select>
      </div>
      <div class="fiche-field">
        <label>Dé</label>
        <input type="text" class="arme-de-input" placeholder="1d6" />
      </div>
      <div class="fiche-field champ-facultatif">
        <label>Portée</label>
        <input type="text" class="arme-portee-input" placeholder="1,5 m" title="Ex. : 1,5 m ou 45/180 m" />
      </div>
      <div class="fiche-field arme-maitrise-wrap">
        <label for="${mId}">Maîtrise</label>
        <input type="checkbox" class="case-maitrise arme-maitrise-cb" id="${mId}" />
      </div>
      <div class="fiche-field champ-facultatif">
        <label>Magie</label>
        <input type="number" class="arme-magie-input" min="0" placeholder="0" title="Bonus magique, à l'attaque et aux dégâts" />
      </div>
      <div class="fiche-field champ-facultatif">
        <label>Att. spé.</label>
        <input type="number" class="arme-bspecial-input" placeholder="0" title="Bonus spécial à l'attaque" />
      </div>
      <div class="fiche-field champ-facultatif">
        <label>Dég. spé.</label>
        <input type="number" class="arme-bdegats-input" placeholder="0" title="Bonus spécial aux dégâts" />
      </div>
      <div class="fiche-field champ-facultatif">
        <label>Dég. cond.</label>
        <input type="text" class="arme-cond-de-input" placeholder="1d6" title="Dégâts conditionnels" />
      </div>
      <div class="fiche-field champ-facultatif arme-cond-note-field">
        <label>Condition</label>
        <input type="text" class="arme-cond-note-input" placeholder="Marque du chasseur" />
      </div>
    </div>
    ${integree ? '' : `
    <div class="fiche-field arme-lien-field edition-only">
      <label>Objet de l'équipement</label>
      <select class="arme-lien-select"></select>
    </div>`}
  `;

  // Initialiser les valeurs via propriétés JS (pas d'interpolation HTML)
  const nomInput = card.querySelector('.arme-nom-input');
  nomInput.value = (parLibelle ? arme.libelle : arme.nom) ?? '';
  if (!parLibelle && objetDeLArme(arme)) {
    // Affiché par recalculerArmeCard ; se modifie sur l'objet lui-même.
    nomInput.readOnly = true;
    nomInput.title = 'Nom de l\'objet lié : à modifier dans l\'équipement';
  }
  card.querySelector('.arme-carac-select').value = arme.caracteristique ?? 'force';
  card.querySelector('.arme-maitrise-cb').checked = arme.maitrise ?? false;
  card.querySelector('.arme-de-input').value = arme.de_degats ?? '';
  card.querySelector('.arme-type-select').value = arme.type_degats ?? '';
  card.querySelector('.arme-magie-input').value = arme.bonus_magie ?? 0;
  card.querySelector('.arme-bspecial-input').value = arme.bonus_special ?? 0;
  card.querySelector('.arme-bdegats-input').value = arme.bonus_degats_special ?? 0;
  card.querySelector('.arme-portee-input').value = arme.portee ?? '';
  card.querySelector('.arme-cond-de-input').value = arme.degats_conditionnels ?? '';
  card.querySelector('.arme-cond-note-input').value = arme.degats_conditionnels_note ?? '';

  // Sauvegarde debounce pour cette arme
  let armeTimer = null;
  const scheduleArmeSave = () => {
    clearTimeout(armeTimer);
    armeTimer = setTimeout(async () => {
      showSave('saving');
      try {
        await updateArme(arme.id, {
          nom: arme.nom,
          caracteristique: arme.caracteristique,
          maitrise: arme.maitrise,
          bonus_magie: arme.bonus_magie,
          bonus_special: arme.bonus_special,
          de_degats: arme.de_degats,
          bonus_degats_special: arme.bonus_degats_special,
          type_degats: arme.type_degats,
          portee: arme.portee || null,
          degats_conditionnels: arme.degats_conditionnels || null,
          degats_conditionnels_note: arme.degats_conditionnels_note || null,
          ...(arme.equipement_id ? { libelle: arme.libelle || null } : {}),
        });
        showSave('ok');
      } catch { showSave('error'); }
    }, DEBOUNCE_MS);
  };

  // Champs texte — pas de recalcul nécessaire
  nomInput.addEventListener('input', e => {
    if (parLibelle) arme.libelle = e.target.value;
    else arme.nom = e.target.value;
    scheduleArmeSave();
  });
  card.addEventListener('change', e => {
    if (!e.target.closest('.arme-lien-select')) synchroniserCartesArme(arme, card);
  });

  const lienSelect = card.querySelector('.arme-lien-select');
  if (lienSelect) {
    const remplirLien = () => {
      const objets = equipement
        .filter(o => o.id === arme.equipement_id || (!objetEstMonnaie(o.id) && tagSpecifique(o.id, 'armure') === undefined))
        .sort(COMPARATEURS_EQUIPEMENT['nom-asc']);
      lienSelect.replaceChildren(
        new Option('— Aucun (crocs, sort…) —', ''),
        ...(arme.equipement_id ? [] : [new Option('+ Créer l\'objet dans l\'équipement', '__creer__')]),
        ...objets.map(o => new Option(o.nom || 'Objet sans nom', o.id)),
      );
      lienSelect.value = arme.equipement_id ?? '';
    };
    remplirLien();
    // Un objet ajouté ou renommé depuis l'affichage doit aussi être proposé.
    lienSelect.addEventListener('focus', remplirLien);
    lienSelect.addEventListener('change', async () => {
      let itemId = lienSelect.value || null;
      if (itemId === '__creer__') {
        try {
          showSave('saving');
          itemId = (await addEquipement({ personnage_id: perso.id, nom: arme.nom || 'Arme', description: '', quantite: 1, valeur_pc: 0 })).id;
        } catch (err) { showSave('error'); console.error(err); remplirLien(); return; }
      }
      await lierArme(arme, itemId);
    });
  }
  card.querySelector('.arme-type-select').addEventListener('change', e => {
    arme.type_degats = e.target.value;
    scheduleArmeSave();
    recalculerArmeCard(card, arme);
  });

  card.querySelector('.arme-portee-input').addEventListener('input', e => {
    arme.portee = e.target.value;
    scheduleArmeSave();
    recalculerArmeCard(card, arme);
  });
  card.querySelector('.arme-cond-de-input').addEventListener('input', e => {
    arme.degats_conditionnels = e.target.value.trim();
    scheduleArmeSave();
    recalculerArmeCard(card, arme);
  });
  card.querySelector('.arme-cond-note-input').addEventListener('input', e => {
    arme.degats_conditionnels_note = e.target.value;
    scheduleArmeSave();
    recalculerArmeCard(card, arme);
  });

  // Champs qui affectent les totaux calculés
  card.querySelector('.arme-carac-select').addEventListener('change', e => {
    arme.caracteristique = e.target.value;
    scheduleArmeSave();
    recalculerArmeCard(card, arme);
  });
  card.querySelector('.arme-maitrise-cb').addEventListener('change', e => {
    arme.maitrise = e.target.checked;
    scheduleArmeSave();
    recalculerArmeCard(card, arme);
  });
  card.querySelector('.arme-de-input').addEventListener('input', e => {
    arme.de_degats = e.target.value;
    scheduleArmeSave();
    recalculerArmeCard(card, arme);
  });
  card.querySelector('.arme-magie-input').addEventListener('input', e => {
    arme.bonus_magie = Number(e.target.value) || 0;
    scheduleArmeSave();
    recalculerArmeCard(card, arme);
  });
  card.querySelector('.arme-bspecial-input').addEventListener('input', e => {
    arme.bonus_special = Number(e.target.value) || 0;
    scheduleArmeSave();
    recalculerArmeCard(card, arme);
  });
  card.querySelector('.arme-bdegats-input').addEventListener('input', e => {
    arme.bonus_degats_special = Number(e.target.value) || 0;
    scheduleArmeSave();
    recalculerArmeCard(card, arme);
  });

  // Supprimer
  card.querySelector('.arme-del-btn').addEventListener('click', async () => {
    const itemId = arme.equipement_id;
    if (itemId && !(await confirmModal(`Supprimer l'attaque « ${nomArme(arme)} » ? L'objet reste dans l'équipement.`))) return;
    try {
      showSave('saving');
      await deleteArme(arme.id);
      if (itemId) await retirerTagArmeSiVide(itemId, arme);
      showSave('ok');
      armes = armes.filter(a => a.id !== arme.id);
      if (itemId) { await rafraichirEquipementDepuisDB(); return; }
      remplirArmes();
    } catch (err) { showSave('error'); console.error(err); }
  });

  // Clics Mode Jeu → jets de dés (états actifs compris)
  card.querySelector('.arme-toucher-val').addEventListener('click', () => {
    if (getMode() !== 'jeu' || !carac) return;
    const { toucher } = calculArme(arme);
    lancerJet(toucher, nomArme(arme) + ' — Attaque');
  });

  card.querySelector('.arme-degats-val').addEventListener('click', () => {
    if (getMode() !== 'jeu' || !carac) return;
    const { formule, bonusDeg } = calculArme(arme);
    lancerDegats(formule, bonusDeg, nomArme(arme) + ' — Dégâts');
  });

  // Dégâts conditionnels : lancés seuls, en plus des dégâts de base.
  card.querySelector('.arme-degats-cond').addEventListener('click', () => {
    if (getMode() !== 'jeu' || !arme.degats_conditionnels) return;
    lancerDegats(arme.degats_conditionnels, 0,
      nomArme(arme) + ' — ' + (arme.degats_conditionnels_note || 'Dégâts cond.'));
  });

  const objet = !parLibelle && objetDeLArme(arme);
  if (objet) card.querySelector('.arme-del-btn').before(creerCaseEquipee(objet));

  card.addEventListener('input', () => marquerChampsVides(card));
  marquerChampsVides(card);
  recalculerArmeCard(card, arme);
  initCarteRepliable(card, integree ? cleAttaqueObjet(arme.id) : arme.id, '.arme-header');
  return card;
}

// Attaque et dégâts d'une arme, bonus des états actifs compris.
// formule : dés de l'arme + dés des états (« 1d8+1d6 ») ; bonusDeg : constantes.
function calculArme(arme) {
  const modCarac = modificateur(carac[arme.caracteristique ?? 'force'] ?? 10);
  const niveau = perso?.niveau ?? 1;
  const toucherEtats = bonusToucherEtats(etats, arme);
  const degatsEtats = bonusDegatsEtats(etats, arme);
  const toucher = bonusToucher(modCarac, arme.maitrise ?? false, arme.bonus_magie ?? 0, arme.bonus_special ?? 0, niveau)
    + toucherEtats;
  const bonusDeg = modCarac + (arme.bonus_magie ?? 0) + (arme.bonus_degats_special ?? 0) + degatsEtats.constante;
  const formule = (arme.de_degats || '1d6') + degatsEtats.des;
  const etatsArme = etats.filter(e => e.actif && etatConcerneArme(e, arme)
    && (Number(e.bonus_toucher) || (e.bonus_degats ?? '').trim()));
  return { toucher, bonusDeg, formule, toucherEtats, etatsArme };
}

// « 1d6 » ou « +1d6 » saisi : toujours affiché « (+1d6) ».
function texteDegatsCond(arme) {
  const cond = (arme.degats_conditionnels ?? '').trim();
  return cond ? `(+${cond.replace(/^\+/, '')})` : '';
}

// Résumé d'un objet replié : « +6 · 1d4+4 (+1d6) » pour une arme (une seule fois si
// ses attaques sont identiques), « CA 14 » ou « CA +2 » pour une armure ou un bouclier.
function resumeObjet(item) {
  const parties = [];
  if (carac && tagSpecifique(item.id, 'arme')) {
    const attaques = armesDeLObjet(item.id).map(a => {
      const { toucher, bonusDeg, formule } = calculArme(a);
      return `${fmt(toucher)} · ${formule}${fmt(bonusDeg)} ${texteDegatsCond(a)}`.trim();
    });
    parties.push(...new Set(attaques));
  }
  if (tagSpecifique(item.id, 'armure')) {
    const ca = valeurArmure(item);
    parties.push('CA ' + (emplacementArmure(item) === 'bouclier' ? fmt(ca) : ca));
  }
  return parties.join(' / ');
}

function majResumeObjet(card, item) {
  const resume = card?.querySelector('.equipement-resume');
  if (!resume) return;
  resume.textContent = resumeObjet(item);
  resume.title = resume.textContent;
  resume.hidden = !resume.textContent;
}

function recalculerArmeCard(card, arme) {
  if (!carac) return;
  const { toucher, bonusDeg, formule, toucherEtats, etatsArme } = calculArme(arme);
  const bonusStr = fmt(bonusDeg);
  const objet = objetDeLArme(arme);
  if (objet) majResumeObjet(document.querySelector(`.equipement-card[data-id="${objet.id}"]`), objet);

  if (!card.matches('.arme-integree, .arme-groupee') && objet) {
    card.querySelector('.arme-nom-input').value = nomArme(arme);
  }

  const toucherEl = card.querySelector('.arme-toucher-val');
  const degatsEl = card.querySelector('.arme-degats-val');
  if (toucherEl) {
    toucherEl.textContent = fmt(toucher);
    toucherEl.classList.toggle('modifie-par-etat', toucherEtats !== 0);
    toucherEl.title = toucherEtats
      ? etatsArme.filter(e => Number(e.bonus_toucher)).map(e => `État « ${e.nom} » : ${fmt(Number(e.bonus_toucher))}`).join('\n')
      : '';
  }
  if (degatsEl) {
    degatsEl.textContent = formule + bonusStr;
    const etatsDeg = etatsArme.filter(e => (e.bonus_degats ?? '').trim());
    degatsEl.classList.toggle('modifie-par-etat', etatsDeg.length > 0);
    degatsEl.title = etatsDeg.map(e => `État « ${e.nom} » : ${formatBonusDegats(e.bonus_degats)}`).join('\n');
  }

  const typeNote = card.querySelector('.arme-type-note');
  if (typeNote) typeNote.textContent = arme.type_degats ?? '';

  // « 1d8+5 (+1d6) », la condition en info-bulle.
  const condEl = card.querySelector('.arme-degats-cond');
  const cond = (arme.degats_conditionnels ?? '').trim();
  if (condEl) {
    condEl.hidden = !cond;
    condEl.textContent = texteDegatsCond(arme);
    condEl.title = cond
      ? (arme.degats_conditionnels_note ? arme.degats_conditionnels_note + ' — ' : '') + 'lancer ' + cond
      : '';
  }
}

function recalculerArmes() {
  document.querySelectorAll('.arme-card').forEach(card => {
    const arme = armes.find(a => a.id === card.dataset.id);
    if (arme) recalculerArmeCard(card, arme);
  });
  document.querySelectorAll('.arme-groupe-titre').forEach(titre => {
    titre.textContent = equipement.find(o => o.id === titre.dataset.objetId)?.nom || 'Arme';
  });
}

// ── Bloc 8 : Équipement & Possessions ─────────────────────────────────────────
function tagsDeObjet(itemId) {
  return tagsByEquipement[itemId] || [];
}

function objetEstMagique(itemId) {
  return tagsDeObjet(itemId).some(t => t.nom === 'Magique');
}

function objetEstMonnaie(itemId) {
  return tagsDeObjet(itemId).some(t => t.systeme === 'monnaie');
}

// Une "Valeur (pc)" n'est exploitable pour le résumé de monnaie que si elle
// correspond exactement à une dénomination connue (1000/100/50/10/1).
function valeurMonnaieValide(valeurPc) {
  return Object.values(TAUX_PC).includes(valeurPc);
}

// Tag-conteneur dont cet objet est le conteneur (ex. la "Bourse" elle-même), s'il y en a un.
function tagConteneurDeLObjet(itemId) {
  return tags.find(t => t.conteneur_equipement_id === itemId);
}

// Nombre d'objets rangés directement dans ce conteneur (lignes, pas quantités).
function nbObjetsContenus(tagConteneur) {
  return equipement.filter(o => o.id !== tagConteneur.conteneur_equipement_id
    && tagsDeObjet(o.id).some(t => t.id === tagConteneur.id)).length;
}

// Désambiguïsation "#n" des tags-conteneurs homonymes, calculée à l'affichage
// (jamais stockée en DB) : index dans le groupe trié par ordre/date de création.
function suffixesConteneurs() {
  const groupes = {};
  tags.filter(t => t.conteneur_equipement_id).forEach(t => {
    (groupes[t.nom] ??= []).push(t);
  });
  const suffixById = {};
  Object.values(groupes).forEach(liste => {
    if (liste.length < 2) return;
    liste.sort((a, b) => (a.ordre - b.ordre) || (new Date(a.created_at) - new Date(b.created_at)));
    liste.forEach((t, idx) => { suffixById[t.id] = idx + 1; });
  });
  return suffixById;
}

function libelleTag(tag, suffixes) {
  if (!tag.conteneur_equipement_id) return tag.nom;
  const n = suffixes[tag.id];
  return n ? `📦 ${tag.nom} #${n}` : `📦 ${tag.nom}`;
}

// Regroupe une liste d'objets (déjà filtrée/triée) : objets racine, et
// enfants par conteneur (objets portant un tag-conteneur lié à un autre
// objet de l'inventaire). Un objet filtré hors résultat ne réapparaît pas
// sous son conteneur, même si celui-ci est affiché.
function calculerGroupesEquipement(liste) {
  const conteneurDeLItem = new Map(); // itemId -> id de l'objet conteneur
  liste.forEach(item => {
    const t = tagsDeObjet(item.id).find(tag => tag.conteneur_equipement_id);
    if (t && t.conteneur_equipement_id !== item.id) conteneurDeLItem.set(item.id, t.conteneur_equipement_id);
  });
  const enfantsParConteneur = new Map();
  liste.forEach(item => {
    const cid = conteneurDeLItem.get(item.id);
    if (!cid) return;
    if (!enfantsParConteneur.has(cid)) enfantsParConteneur.set(cid, []);
    enfantsParConteneur.get(cid).push(item);
  });
  const racine = liste.filter(item => !conteneurDeLItem.has(item.id));
  return { racine, enfantsParConteneur };
}

// ── Glisser-déposer d'un objet dans un conteneur, ou hors de celui-ci ─────────
const HORS_CONTENEUR = 'racine';

// Conteneur dans lequel l'objet est rangé, s'il y en a un.
function conteneurParent(itemId) {
  return tagsDeObjet(itemId).find(t => t.conteneur_equipement_id && t.conteneur_equipement_id !== itemId)
    ?.conteneur_equipement_id ?? null;
}

// Refuse l'objet lui-même, le conteneur où il est déjà, et tout conteneur rangé
// (même indirectement) dans l'objet : la boucle ferait disparaître les deux.
function peutRangerDans(itemId, conteneurId) {
  if (!tagConteneurDeLObjet(conteneurId) || conteneurParent(itemId) === conteneurId) return false;
  const vus = new Set();
  for (let id = conteneurId; id && !vus.has(id); id = conteneurParent(id)) {
    if (id === itemId) return false;
    vus.add(id);
  }
  return true;
}

// Un conteneur rempli est forcément unique : avant d'y ranger un objet, une ligne
// « 3 sacs » devient « 1 sac » (celui qui reçoit l'objet) et « 2 sacs » restés vides.
async function isolerConteneur(tagConteneur) {
  const conteneur = equipement.find(o => o.id === tagConteneur.conteneur_equipement_id);
  if (!conteneur || !(conteneur.quantite > 1)) return;
  // Les vides d'abord : un échec en route ne fait perdre aucun sac.
  const vides = await dupliquerObjetEquipement({ ...conteneur, quantite: conteneur.quantite - 1 });
  await addTag({ personnage_id: perso.id, nom: vides.nom || 'Conteneur', conteneur_equipement_id: vides.id });
  await updateEquipement(conteneur.id, { quantite: 1 });
  // Même objet que celui de la carte : une sauvegarde différée ne rétablit pas l'ancienne quantité.
  conteneur.quantite = 1;
}

// destination : id d'un objet conteneur, ou HORS_CONTENEUR.
async function deplacerObjet(itemId, destination) {
  const cible = destination === HORS_CONTENEUR ? null : tagConteneurDeLObjet(destination);
  const anciens = tagsDeObjet(itemId).filter(t => t.conteneur_equipement_id && t.id !== cible?.id);
  showSave('saving');
  try {
    // Nouveau lien d'abord : un échec en route ne sort pas l'objet de son conteneur.
    if (cible) {
      await isolerConteneur(cible);
      await linkTag(itemId, cible.id);
    }
    for (const t of anciens) await unlinkTag(itemId, t.id);
    showSave('ok');
  } catch (err) { showSave('error'); console.error(err); }
  try { await rafraichirEquipementDepuisDB(); } catch (err) { console.error(err); }
}

// Événements pointer plutôt que le glisser-déposer HTML5, qui ignore le tactile.
function initGlisserEquipement(card, item) {
  const poignee = card.querySelector('.equipement-poignee');
  // Un appui simple déplie la carte (initCarteRepliable) ; le clic qui suit un
  // glisser relâché sur la poignée est ignoré. detail = 0 : clic au clavier.
  let aGlisse = false;
  poignee.addEventListener('click', e => { if (aGlisse && e.detail) e.stopPropagation(); });
  poignee.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    aGlisse = false;
    const depart = { x: e.clientX, y: e.clientY };
    let x = e.clientX, y = e.clientY;
    let fantome = null, cible = null, image = 0;
    // Un doigt bouge toujours un peu : seuil plus large pour ne pas rater l'appui rapide.
    const seuil = e.pointerType === 'mouse' ? 5 : 10;

    const effacerCible = () => document.querySelectorAll('.cible-depot').forEach(c => c.classList.remove('cible-depot'));
    // Sur un conteneur (ou son contenu) : y ranger l'objet. Ailleurs dans
    // l'inventaire : le sortir du conteneur où il se trouve.
    const viser = () => {
      const dessous = document.elementFromPoint(x, y);
      const id = dessous?.closest('#equipement-container [data-conteneur-id]')?.dataset.conteneurId;
      let valide = null;
      if (id) valide = peutRangerDans(item.id, id) ? id : null;
      else if (conteneurParent(item.id) && dessous?.closest('.equipement-inventaire-section')) valide = HORS_CONTENEUR;
      if (valide === cible) return;
      cible = valide;
      effacerCible();
      fantome.textContent = (cible === HORS_CONTENEUR ? 'Sortir : ' : '') + (item.nom || 'Objet');
      if (cible === HORS_CONTENEUR) document.getElementById('equipement-container').classList.add('cible-depot');
      else if (cible) document.querySelector(`.equipement-card[data-conteneur-id="${cible}"]`)?.classList.add('cible-depot');
    };
    // Défilement automatique près des bords, pour atteindre un conteneur hors écran.
    const defiler = () => {
      const haut = (document.querySelector('.fiche-topbar')?.getBoundingClientRect().bottom ?? 0) + 40;
      const bas = window.innerHeight - 60;
      if (y < haut) window.scrollBy(0, -8);
      else if (y > bas) window.scrollBy(0, 8);
      viser();
      image = requestAnimationFrame(defiler);
    };
    const bouger = ev => {
      if (ev.pointerId !== e.pointerId) return;
      x = ev.clientX; y = ev.clientY;
      if (!fantome) {
        if (Math.hypot(x - depart.x, y - depart.y) < seuil) return;
        aGlisse = true;
        fantome = document.createElement('div');
        fantome.className = 'equipement-fantome';
        fantome.textContent = item.nom || 'Objet';
        document.body.appendChild(fantome);
        card.classList.add('en-deplacement');
        image = requestAnimationFrame(defiler);
      }
      fantome.style.transform = `translate(${x + 12}px, ${y + 12}px)`;
      viser();
    };
    const terminer = deposer => {
      cancelAnimationFrame(image);
      ecouteurs.abort();
      fantome?.remove();
      card.classList.remove('en-deplacement');
      effacerCible();
      if (deposer && cible) deplacerObjet(item.id, cible);
    };
    const ecouteurs = new AbortController();
    const { signal } = ecouteurs;
    window.addEventListener('pointermove', bouger, { signal });
    window.addEventListener('pointerup', ev => { if (ev.pointerId === e.pointerId) terminer(true); }, { signal });
    window.addEventListener('pointercancel', ev => { if (ev.pointerId === e.pointerId) terminer(false); }, { signal });
    window.addEventListener('keydown', ev => { if (ev.key === 'Escape') terminer(false); }, { signal });
  });
}

function getEquipementAffiche() {
  let liste = equipement.slice();
  if (equipementFilterTagIds.size) {
    liste = liste.filter(item => tagsDeObjet(item.id).some(t => equipementFilterTagIds.has(t.id)));
  }
  const cmp = COMPARATEURS_EQUIPEMENT[equipementSortKey] ?? COMPARATEURS_EQUIPEMENT['nom-asc'];
  return liste.sort(cmp);
}

// Barre d'outils tri/filtre, insérée une seule fois au-dessus de l'inventaire.
function initBarreOutilsEquipement(container) {
  const section = container.parentElement;
  if (!section || section.querySelector('.equipement-toolbar')) return;

  const toolbar = document.createElement('div');
  toolbar.className = 'equipement-toolbar';
  toolbar.innerHTML = `
    <select class="equipement-tri-select">
      <option value="nom-asc">Nom (A → Z)</option>
      <option value="nom-desc">Nom (Z → A)</option>
      <option value="valeur-asc">Valeur ↑</option>
      <option value="valeur-desc">Valeur ↓</option>
      <option value="poids-asc">Poids ↑</option>
      <option value="poids-desc">Poids ↓</option>
    </select>
    <div class="equipement-filtre-wrap">
      <button type="button" class="equipement-filtre-btn">Filtrer par tag<span class="equipement-filtre-count"></span></button>
      <div class="equipement-filtre-panel" hidden></div>
    </div>
  `;
  section.insertBefore(toolbar, container);

  const triSelect = toolbar.querySelector('.equipement-tri-select');
  triSelect.value = equipementSortKey;
  triSelect.addEventListener('change', () => {
    equipementSortKey = triSelect.value;
    remplirEquipement();
  });

  const filtreBtn = toolbar.querySelector('.equipement-filtre-btn');
  const filtrePanel = toolbar.querySelector('.equipement-filtre-panel');
  const filtreCount = toolbar.querySelector('.equipement-filtre-count');

  function refreshFiltreCount() {
    filtreCount.textContent = equipementFilterTagIds.size ? ` (${equipementFilterTagIds.size})` : '';
  }
  refreshFiltreCount();

  filtreBtn.addEventListener('click', () => {
    if (filtrePanel.hidden) {
      const tagsUniques = [...new Map(tags.map(t => [t.id, t])).values()];
      filtrePanel.innerHTML = tagsUniques.length
        ? tagsUniques.map(t => `
            <label class="equipement-filtre-item">
              <input type="checkbox" class="mode-jeu-ok" value="${t.id}" ${equipementFilterTagIds.has(t.id) ? 'checked' : ''} />
              ${libelleTag(t, suffixesConteneurs())}
            </label>
          `).join('')
        : '<p class="equipement-ajout-vide">Aucun tag créé pour le moment.</p>';
      filtrePanel.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', () => {
          if (cb.checked) equipementFilterTagIds.add(cb.value);
          else equipementFilterTagIds.delete(cb.value);
          refreshFiltreCount();
          remplirEquipement();
        });
      });
    }
    filtrePanel.hidden = !filtrePanel.hidden;
  });
}

// Recharge équipement/tags/liaisons/armes depuis la base puis redessine l'inventaire,
// les armes et l'armure portée.
// Utilisé après toute opération pouvant déclencher une cascade côté DB
// (suppression d'un conteneur, retrait d'un tag-conteneur).
async function rafraichirEquipementDepuisDB() {
  const [eq, tg, liens, ar] = await Promise.all([
    getEquipement(perso.id),
    getTags(perso.id),
    getEquipementTags(perso.id),
    getArmes(perso.id),
  ]);
  const portaitArmure = !!objetPorte('armure');
  armes = ar;
  equipement = eq;
  tags = tg;
  tagsByEquipement = {};
  liens.forEach(link => { (tagsByEquipement[link.equipement_id] ??= []).push(link.tag); });
  if (portaitArmure && !objetPorte('armure')) oublierArmureManuelle();
  remplirEquipement();
  remplirArmes();
  remplirArmurePortee();
}

function recalculerResumeMonnaie() {
  const container = document.getElementById('equipement-monnaie-section');
  if (!container) return;
  // Chaque pièce de monnaie garde sa dénomination (pas de reconversion en PC
  // puis redécomposition, qui transformerait par ex. 100 PA en 10 PO).
  const totaux = { pp: 0, po: 0, pe: 0, pa: 0, pc: 0 };
  equipement.forEach(item => {
    if (!objetEstMonnaie(item.id)) return;
    const denomination = Object.keys(TAUX_PC).find(k => TAUX_PC[k] === item.valeur_pc);
    if (denomination) totaux[denomination] += item.quantite ?? 0;
  });
  const { pp, po, pe, pa, pc } = totaux;
  container.innerHTML = `
    <h3 class="equipement-section-label">Monnaie</h3>
    <div class="monnaie-grid monnaie-readonly">
      <div class="monnaie-card monnaie-pp"><span class="monnaie-value">${pp}</span><span class="monnaie-line"></span><span class="monnaie-hint">Platine</span></div>
      <div class="monnaie-card monnaie-po"><span class="monnaie-value">${po}</span><span class="monnaie-line"></span><span class="monnaie-hint">Or</span></div>
      <div class="monnaie-card monnaie-pe"><span class="monnaie-value">${pe}</span><span class="monnaie-line"></span><span class="monnaie-hint">Électrum</span></div>
      <div class="monnaie-card monnaie-pa"><span class="monnaie-value">${pa}</span><span class="monnaie-line"></span><span class="monnaie-hint">Argent</span></div>
      <div class="monnaie-card monnaie-pc"><span class="monnaie-value">${pc}</span><span class="monnaie-line"></span><span class="monnaie-hint">Cuivre</span></div>
    </div>
  `;
}

function remplirEquipement() {
  const container = document.getElementById('equipement-container');
  if (!container) return;
  container.innerHTML = '';

  initBarreOutilsEquipement(container);

  if (!equipement.length) {
    const empty = document.createElement('p');
    empty.className = 'equipement-empty';
    empty.textContent = 'Aucun objet — ajoutez-en un en Mode Édition.';
    container.appendChild(empty);
  } else {
    const listeAffichee = getEquipementAffiche();
    if (!listeAffichee.length) {
      const empty = document.createElement('p');
      empty.className = 'equipement-empty';
      empty.textContent = 'Aucun objet ne correspond aux filtres sélectionnés.';
      container.appendChild(empty);
    } else {
      const { racine, enfantsParConteneur } = calculerGroupesEquipement(listeAffichee);
      // Récursif : un conteneur rangé dans un autre garde son propre contenu visible.
      const afficherObjet = (item, parent) => {
        parent.appendChild(renderEquipementCard(item));
        const enfants = enfantsParConteneur.get(item.id);
        if (!enfants?.length) return;
        const groupe = document.createElement('div');
        groupe.className = 'equipement-groupe-conteneur';
        groupe.dataset.conteneurId = item.id;
        enfants.forEach(enfant => afficherObjet(enfant, groupe));
        parent.appendChild(groupe);
      };
      racine.forEach(item => afficherObjet(item, container));
    }
  }

  initPanneauAjoutEquipement(container);

  recalculerResumeMonnaie();
}

// Crée un objet vierge (comportement historique du bouton "+ Ajouter un objet").
async function ajouterObjetVide(container) {
  const newItem = { personnage_id: perso.id, nom: '', description: '', quantite: 1, valeur_pc: 0 };
  showSave('saving');
  try {
    const created = await addEquipement(newItem);
    showSave('ok');
    equipement.push(created);
    cartesDepliees.add(created.id);
    tagsByEquipement[created.id] = [];
    container.querySelector('.equipement-empty')?.remove();
    const card = renderEquipementCard(created);
    container.prepend(card);
    card.querySelector('.equipement-nom-input')?.focus();
  } catch (err) { showSave('error'); console.error(err); }
}

// Copie indépendante d'un objet : mêmes valeurs, tags recopiés. Le statut conteneur
// n'est jamais hérité : il dépend uniquement de l'id de l'objet d'origine.
async function dupliquerObjetEquipement(item) {
  const newItem = {
    personnage_id: perso.id,
    nom: item.nom,
    description: item.description,
    quantite: item.quantite,
    poids: item.poids,
    valeur_pc: item.valeur_pc,
    base_id: item.base_id ?? null,
    ...(tagSpecifique(item.id, 'armure') ? champsArmure(item) : {}),
  };
  const created = await addEquipement(newItem);
  for (const tag of tagsDeObjet(item.id)) await linkTag(created.id, tag.id);
  for (const { id, created_at, ...arme } of armesDeLObjet(item.id)) {
    await addArme({ ...arme, equipement_id: created.id });
  }
  return created;
}

// Ferme tout menu d'objet ouvert au clic en dehors (écouteur global, posé une seule fois).
function initFermetureMenusEquipement() {
  if (fermetureMenusEquipementInitialisee) return;
  fermetureMenusEquipementInitialisee = true;
  document.addEventListener('click', e => {
    if (e.target.closest('.equipement-menu-wrap')) return;
    document.querySelectorAll('.equipement-menu').forEach(m => { m.hidden = true; });
  });
}

// Renvoie un tag existant du personnage (par nom + systeme) ou le crée.
async function obtenirOuCreerTag(nom, systeme = null) {
  let tag = tags.find(t => t.nom === nom && (systeme ? t.systeme === systeme : !t.systeme));
  if (tag) return tag;
  tag = await addTag({ personnage_id: perso.id, nom, ...(systeme ? { systeme } : {}) });
  tags.push(tag);
  return tag;
}

// Ajoute un objet pré-rempli depuis la base officielle : pose base_id + tag
// "Base" + les tags suggérés par le catalogue (créés s'ils n'existent pas déjà).
async function ajouterDepuisBase(container, baseItem) {
  const newItem = {
    personnage_id: perso.id,
    nom: baseItem.nom,
    description: baseItem.description ?? '',
    quantite: 1,
    poids: baseItem.poids ?? null,
    valeur_pc: baseItem.valeur_pc ?? 0,
    base_id: baseItem.id,
  };
  const specifiques = new Set((baseItem.tags || []).map(systemeDuTag));
  if (specifiques.has('armure')) Object.assign(newItem, champsArmure(baseItem));
  showSave('saving');
  try {
    const created = await addEquipement(newItem);
    const SYSTEME_PAR_TAG = { Base: 'base', Monnaie: 'monnaie' };
    for (const nomTag of ['Base', ...(baseItem.tags || []).filter(t => !systemeDuTag(t))]) {
      const tag = await obtenirOuCreerTag(nomTag, SYSTEME_PAR_TAG[nomTag] ?? null);
      await linkTag(created.id, tag.id);
    }
    for (const systeme of specifiques) if (systeme) await poserTagSpecifique(created.id, systeme);
    if (specifiques.has('arme')) {
      await addArme(nouvelleArme({
        equipement_id: created.id,
        nom: created.nom,
        de_degats: baseItem.arme_de_degats || '1d6',
        type_degats: baseItem.arme_type_degats ?? '',
        caracteristique: baseItem.arme_caracteristique ?? 'force',
        portee: baseItem.arme_portee ?? null,
        bonus_magie: baseItem.arme_bonus_magie ?? 0,
      }));
    }
    if (baseItem.conteneur) {
      const tagConteneur = await addTag({ personnage_id: perso.id, nom: created.nom || 'Conteneur', conteneur_equipement_id: created.id });
      tags.push(tagConteneur);
    }
    showSave('ok');
    // Recharge complète : les tags suggérés (Monnaie, conteneur…) peuvent
    // affecter le résumé de monnaie ou le regroupement visuel.
    await rafraichirEquipementDepuisDB();
  } catch (err) { showSave('error'); console.error(err); }
}

// Panneau de recherche affiché au clic sur "+ Ajouter un objet" : recherche
// dans la base officielle pour pré-remplir, ou création d'un objet personnalisé.
function initPanneauAjoutEquipement(container) {
  const footer = document.querySelector('.equipement-footer');
  const addBtn = document.getElementById('btn-add-equipement');
  if (!footer || !addBtn || footer.querySelector('.equipement-ajout-panel')) return;

  const panel = document.createElement('div');
  panel.className = 'equipement-ajout-panel';
  panel.hidden = true;
  panel.innerHTML = `
    <input type="text" class="equipement-ajout-recherche" placeholder="Rechercher dans la base officielle…" />
    <div class="equipement-ajout-resultats"></div>
    <button type="button" class="equipement-ajout-perso">+ Objet personnalisé</button>
  `;
  footer.appendChild(panel);

  addBtn.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    if (!panel.hidden) panel.querySelector('.equipement-ajout-recherche').focus();
  });

  const rechInput = panel.querySelector('.equipement-ajout-recherche');
  const resultatsEl = panel.querySelector('.equipement-ajout-resultats');
  let rechTimer = null;

  rechInput.addEventListener('input', () => {
    clearTimeout(rechTimer);
    const q = rechInput.value.trim();
    if (q.length < 2) { resultatsEl.innerHTML = ''; return; }
    rechTimer = setTimeout(async () => {
      let resultats;
      try { resultats = await searchEquipementBase(q); } catch (err) { console.error(err); return; }
      resultatsEl.innerHTML = resultats.length
        ? resultats.map(r => `<button type="button" class="equipement-ajout-resultat" data-id="${r.id}">${r.nom} <span class="equipement-ajout-resultat-valeur">${r.valeur_pc ?? 0} pc</span></button>`).join('')
        : '<p class="equipement-ajout-vide">Aucun résultat.</p>';
      resultatsEl.querySelectorAll('.equipement-ajout-resultat').forEach(btn => {
        btn.addEventListener('click', async () => {
          const baseItem = resultats.find(r => r.id === btn.dataset.id);
          await ajouterDepuisBase(container, baseItem);
          panel.hidden = true;
          rechInput.value = '';
          resultatsEl.innerHTML = '';
        });
      });
    }, 300);
  });

  // Bouton désactivé pendant l'insertion : un double-clic ne crée pas de doublon.
  const persoBtn = panel.querySelector('.equipement-ajout-perso');
  persoBtn.addEventListener('click', async () => {
    if (persoBtn.disabled) return;
    persoBtn.disabled = true;
    try {
      await ajouterObjetVide(container);
    } finally {
      persoBtn.disabled = false;
    }
    panel.hidden = true;
    rechInput.value = '';
    resultatsEl.innerHTML = '';
  });
}

function renderEquipementCard(item) {
  const card = document.createElement('div');
  card.className = 'equipement-card';
  card.classList.toggle('no-desc', !item.description);
  card.classList.toggle('tag-magique', objetEstMagique(item.id));

  card.innerHTML = `
    <div class="equipement-row equipement-row-main">
      <button type="button" class="equipement-poignee" aria-label="Afficher ou masquer le détail" title="Appui rapide : afficher ou masquer le détail — glisser : ranger dans un conteneur, ou en sortir">⠿</button>
      <span class="equipement-conteneur-repere" role="img"></span>
      <div class="fiche-field equipement-nom-field">
        <input type="text" class="equipement-nom-input" placeholder="Nom de l'objet" aria-label="Nom de l'objet" />
      </div>
      <span class="equipement-resume" hidden></span>
      <div class="fiche-field equipement-qty-field">
        <input type="number" class="equipement-qty-input" min="1" title="Quantité" aria-label="Quantité" />
      </div>
      <div class="btn-structurel equipement-menu-wrap">
        <button type="button" class="equipement-menu-btn" title="Actions">⋮</button>
        <div class="equipement-menu" hidden>
          <button type="button" class="equipement-menu-item equipement-action-personnaliser">Personnaliser</button>
          <button type="button" class="equipement-menu-item equipement-action-dupliquer">Dupliquer</button>
          <button type="button" class="equipement-menu-item equipement-action-conteneur"></button>
          <button type="button" class="equipement-menu-item equipement-action-supprimer">Supprimer</button>
        </div>
      </div>
    </div>
    <div class="equipement-row equipement-row-detail">
      <div class="fiche-field equipement-poids-field champ-facultatif">
        <label>Poids (kg)</label>
        <div class="equipement-poids-row">
          <input type="number" class="equipement-poids-input" min="0" step="0.1" placeholder="—" />
          <span class="equipement-poids-unit" aria-hidden="true">kg</span>
        </div>
      </div>
      <div class="fiche-field equipement-valeur-field champ-facultatif">
        <label>Valeur (pc)</label>
        <div class="equipement-valeur-row">
          <input type="number" class="equipement-valeur-input" min="0" step="1" placeholder="0" />
          <span class="equipement-valeur-unit" title="Pièces de cuivre" aria-hidden="true">pc</span>
        </div>
      </div>
      <div class="fiche-field equipement-tags-field">
        <label>Tags</label>
        <div class="equipement-tags-ligne">
          <div class="equipement-tags-list"></div>
          <select class="equipement-tag-select" title="Ajouter un tag" aria-label="Ajouter un tag"></select>
        </div>
      </div>
    </div>
    <div class="equipement-specifique equipement-armure" hidden>
      <div class="fiche-field">
        <label>Type d'armure</label>
        <select class="armure-type-select">
          ${Object.entries(TYPES_ARMURE).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select>
      </div>
      <div class="fiche-field">
        <label class="armure-ca-label">CA de base</label>
        <input type="number" class="armure-ca-input" min="0" />
      </div>
      <div class="fiche-field champ-facultatif">
        <label>Bonus magie</label>
        <input type="number" class="armure-bonus-input" />
      </div>
    </div>
    <div class="equipement-specifique equipement-attaques" hidden>
      <div class="equipement-attaques-liste"></div>
      <button type="button" class="btn-structurel equipement-ajout-attaque">+ Ajouter une attaque</button>
    </div>
    <div class="fiche-field equipement-desc-field">
      <label>Description</label>
      <textarea class="equipement-desc-input" rows="2" placeholder="Description (optionnel)"></textarea>
    </div>
  `;

  card.querySelector('.equipement-nom-input').value = item.nom ?? '';
  card.querySelector('.equipement-qty-input').value = item.quantite ?? 1;
  card.querySelector('.equipement-poids-input').value = item.poids ?? '';
  card.querySelector('.equipement-valeur-input').value = item.valeur_pc ?? 0;
  card.querySelector('.equipement-desc-input').value = item.description ?? '';

  const tagsList = card.querySelector('.equipement-tags-list');
  const tagSelect = card.querySelector('.equipement-tag-select');

  // ── Champs propres aux armes et aux armures, affichés selon les tags ──
  const zoneArmure = card.querySelector('.equipement-armure');
  const zoneAttaques = card.querySelector('.equipement-attaques');
  card.dataset.id = item.id;
  const caseEquipee = creerCaseEquipee(item);
  card.querySelector('.equipement-qty-field').before(caseEquipee);

  function refreshSpecifiques() {
    const estArme = !!tagSpecifique(item.id, 'arme');
    zoneAttaques.hidden = !estArme;
    zoneAttaques.querySelector('.equipement-attaques-liste').replaceChildren(
      ...(estArme ? armesDeLObjet(item.id).map(a => renderArmeCard(a, { integree: true })) : []));

    const estArmure = !!tagSpecifique(item.id, 'armure');
    caseEquipee.hidden = !estArme && !estArmure;
    caseEquipee.querySelector('input').checked = !!item.equipe;

    zoneArmure.hidden = !estArmure;
    const { armure_type, armure_ca, armure_bonus } = champsArmure(item);
    zoneArmure.querySelector('.armure-type-select').value = armure_type;
    zoneArmure.querySelector('.armure-ca-label').textContent = armure_type === 'bouclier' ? 'Bonus de CA' : 'CA de base';
    zoneArmure.querySelector('.armure-ca-input').value = armure_ca;
    zoneArmure.querySelector('.armure-bonus-input').value = armure_bonus;
    marquerChampsVides(card);
    majResumeObjet(card, item);
  }

  // Une attaque ajoutée s'ouvre, prête à être remplie.
  async function ajouterAttaque() {
    const creee = await addArme(nouvelleArme({ equipement_id: item.id, nom: item.nom }));
    armes.push(creee);
    cartesDepliees.add(cleAttaqueObjet(creee.id));
  }

  // Le tag « Arme » crée une première attaque (ou reprend celle du même nom,
  // saisie sans objet) ; « Armure » donne des valeurs de départ à l'objet.
  async function initialiserSpecifique(systeme) {
    if (systeme === 'arme' && !armesDeLObjet(item.id).length) {
      const cle = normaliserNom(item.nom).trim();
      const existante = cle && armes.find(a => !a.equipement_id && normaliserNom(a.nom).trim() === cle);
      if (existante) {
        await updateArme(existante.id, { equipement_id: item.id });
        existante.equipement_id = item.id;
      } else {
        await ajouterAttaque();
      }
      remplirArmes();
    } else if (systeme === 'armure' && !item.armure_type) {
      // equipe = false : une arme déjà portée ne doit pas s'ajouter à l'armure portée.
      const champs = { ...champsArmure(item), equipe: false };
      await updateEquipement(item.id, champs);
      Object.assign(item, champs);
      remplirArmes();
    }
    refreshSpecifiques();
    remplirArmurePortee();
  }

  // Avant de retirer le tag : efface les données qui en dépendent.
  // Renvoie false si l'utilisateur annule.
  async function effacerSpecifique(systeme) {
    if (systeme === 'arme') {
      const liees = armesDeLObjet(item.id);
      if (liees.length) {
        const quoi = liees.length > 1 ? `ses ${liees.length} attaques` : 'son attaque';
        if (!(await confirmModal(`Retirer le tag « Arme » de « ${item.nom || 'cet objet'} » ? Cela supprime aussi ${quoi} (dégâts, portée, bonus).`))) return false;
        showSave('saving');
        for (const a of liees) {
          await deleteArme(a.id);
          armes = armes.filter(x => x.id !== a.id);
        }
      }
      await rangerArme(item);
    } else {
      if (!(await confirmModal(`Retirer le tag « Armure » de « ${item.nom || 'cet objet'} » ? Cela efface aussi son type et ses valeurs de CA.`))) return false;
      showSave('saving');
      clearTimeout(itemTimer);
      const etaitPortee = objetPorte('armure') === item;
      const champs = { armure_type: null, armure_ca: null, armure_bonus: 0, equipe: false };
      await updateEquipement(item.id, { ...champsCommuns(), ...champs });
      Object.assign(item, champs);
      if (etaitPortee) oublierArmureManuelle();
    }
    return true;
  }

  zoneAttaques.querySelector('.equipement-ajout-attaque').addEventListener('click', async () => {
    try {
      showSave('saving');
      await ajouterAttaque();
      showSave('ok');
      refreshSpecifiques();
      remplirArmes();
    } catch (err) { showSave('error'); console.error(err); }
  });

  zoneArmure.querySelector('.armure-type-select').addEventListener('change', async e => {
    const avant = item.armure_type === 'bouclier';
    const apres = e.target.value === 'bouclier';
    if (avant !== apres) {
      // Armure ↔ bouclier : la valeur n'a plus le même sens, et l'objet n'est
      // plus porté au même emplacement.
      if (item.equipe) await porterObjet(null, avant ? 'bouclier' : 'armure');
      item.armure_ca = apres ? 2 : 11;
    }
    item.armure_type = e.target.value;
    scheduleItemSave();
    refreshSpecifiques();
    remplirArmurePortee();
  });
  zoneArmure.querySelector('.armure-ca-input').addEventListener('input', e => {
    item.armure_ca = Math.trunc(Number(e.target.value)) || 0;
    scheduleItemSave();
    remplirArmurePortee();
  });
  zoneArmure.querySelector('.armure-bonus-input').addEventListener('input', e => {
    item.armure_bonus = Math.trunc(Number(e.target.value)) || 0;
    scheduleItemSave();
    remplirArmurePortee();
  });
  // Après les écouteurs des champs, qui ont mis l'objet à jour.
  card.addEventListener('input', () => {
    marquerChampsVides(card);
    majResumeObjet(card, item);
  });

  // Bascule le statut conteneur de l'objet (menu ⋮).
  // Un conteneur doit être vide pour perdre son statut.
  async function basculerConteneur() {
    const tagConteneur = tagConteneurDeLObjet(item.id);
    if (tagConteneur) {
      const nbContenus = nbObjetsContenus(tagConteneur);
      if (nbContenus) {
        await infoModal(`« ${item.nom || 'Cet objet'} » contient encore ${nbContenus} objet${nbContenus > 1 ? 's' : ''}. Videz-le avant de lui retirer le statut de conteneur.`);
        return;
      }
    }
    try {
      showSave('saving');
      if (tagConteneur) await deleteTag(tagConteneur.id);
      else await addTag({ personnage_id: perso.id, nom: item.nom || 'Conteneur', conteneur_equipement_id: item.id });
      showSave('ok');
      // Recharge complète : la numérotation #n des conteneurs homonymes
      // doit être recalculée sur toutes les cartes déjà affichées, pas
      // seulement celle-ci.
      await rafraichirEquipementDepuisDB();
    } catch (err) { showSave('error'); console.error(err); }
  }

  function refreshStatutConteneur() {
    const tagConteneur = tagConteneurDeLObjet(item.id);
    card.classList.toggle('est-conteneur', !!tagConteneur);
    card.querySelector('.equipement-action-conteneur').textContent =
      tagConteneur ? 'Retirer le statut de conteneur' : 'Transformer en conteneur';
    if (!tagConteneur) return;
    card.dataset.conteneurId = item.id;
    const nb = nbObjetsContenus(tagConteneur);
    // Conteneur rempli = unique : pas de quantité à saisir (sauf ancienne donnée à corriger).
    card.classList.toggle('conteneur-unique', nb > 0 && (item.quantite ?? 1) === 1);
    const repere = card.querySelector('.equipement-conteneur-repere');
    repere.innerHTML = `📦<sub>${nb}</sub>`;
    repere.title = `${libelleTag(tagConteneur, suffixesConteneurs())} — ${nb} objet${nb > 1 ? 's' : ''}`;
    repere.setAttribute('aria-label', `Conteneur, ${nb} objet${nb > 1 ? 's' : ''}`);
  }

  function refreshTagSelect() {
    const attachedIds = new Set(tagsDeObjet(item.id).map(t => t.id));
    const suffixes = suffixesConteneurs();
    const options = tags.filter(t => t.id !== tagConteneurDeLObjet(item.id)?.id && !attachedIds.has(t.id));
    // Libellé complet sans tag ; un simple « + » à la suite des tags sinon.
    tagSelect.classList.toggle('compact', attachedIds.size > 0);
    // « Arme » et « Armure » sont proposés même si le personnage n'a pas encore ces tags.
    const manquants = Object.entries(TAGS_SPECIFIQUES).filter(([s]) => !tags.some(t => t.systeme === s));
    tagSelect.innerHTML = `<option value="">${attachedIds.size ? '+' : '+ Ajouter un tag'}</option>` +
      manquants.map(([s, nom]) => `<option value="__${s}__">${nom}</option>`).join('') +
      options.map(t => `<option value="${t.id}">${libelleTag(t, suffixes)}</option>`).join('') +
      `<option value="__new__">✎ Nouveau tag…</option>`;
  }

  function refreshTagChips() {
    const suffixes = suffixesConteneurs();
    tagsList.innerHTML = '';
    tagsDeObjet(item.id).forEach(tag => {
      const chip = document.createElement('span');
      chip.className = 'equipement-tag-chip';
      if (tag.systeme === 'monnaie' && !valeurMonnaieValide(item.valeur_pc)) {
        chip.classList.add('equipement-tag-chip--invalide');
        chip.title = 'Valeur (pc) invalide : doit être 1000, 100, 50, 10 ou 1 pour compter dans le résumé de monnaie.';
      }
      chip.textContent = libelleTag(tag, suffixes);
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'equipement-tag-remove';
      rm.textContent = '×';
      rm.title = 'Retirer ce tag';
      rm.addEventListener('click', async () => {
        const specifique = Object.hasOwn(TAGS_SPECIFIQUES, tag.systeme ?? '');
        try {
          if (specifique && !(await effacerSpecifique(tag.systeme))) return;
          showSave('saving');
          await unlinkTag(item.id, tag.id);
          showSave('ok');
          if (tag.conteneur_equipement_id) {
            // Retirer un tag-conteneur replace l'objet à la racine de
            // l'inventaire : recharger pour mettre à jour le regroupement.
            await rafraichirEquipementDepuisDB();
            return;
          }
          tagsByEquipement[item.id] = tagsDeObjet(item.id).filter(t => t.id !== tag.id);
          if (specifique) {
            refreshSpecifiques();
            remplirArmes();
            remplirArmurePortee();
          }
          refreshTagChips();
          refreshTagSelect();
          card.classList.toggle('tag-magique', objetEstMagique(item.id));
          if (tag.systeme === 'monnaie') recalculerResumeMonnaie();
        } catch (err) { showSave('error'); console.error(err); }
      });
      chip.appendChild(rm);
      tagsList.appendChild(chip);
    });
  }

  refreshTagChips();
  refreshTagSelect();
  refreshStatutConteneur();
  refreshSpecifiques();

  // Un tag créé depuis une autre carte doit aussi être proposé ici.
  tagSelect.addEventListener('focus', refreshTagSelect);

  tagSelect.addEventListener('change', async () => {
    const val = tagSelect.value;
    if (!val) return;
    try {
      let tag;
      if (val === '__new__') {
        const nom = await promptModal('Nom du tag :');
        tagSelect.value = '';
        if (!nom || !nom.trim()) return;
        showSave('saving');
        const systeme = systemeDuTag(nom);
        if (systeme) {
          tag = await obtenirOuCreerTag(TAGS_SPECIFIQUES[systeme], systeme);
          if (tagSpecifique(item.id, systeme)) { showSave('ok'); return; }
        } else {
          tag = await addTag({ personnage_id: perso.id, nom: nom.trim() });
          tags.push(tag);
        }
      } else if (val.startsWith('__')) {
        const systeme = val.replaceAll('_', '');
        tagSelect.value = '';
        showSave('saving');
        tag = await obtenirOuCreerTag(TAGS_SPECIFIQUES[systeme], systeme);
      } else {
        tag = tags.find(t => t.id === val);
        tagSelect.value = '';
        showSave('saving');
      }
      if (tag.conteneur_equipement_id) await isolerConteneur(tag);
      await linkTag(item.id, tag.id);
      if (Object.hasOwn(TAGS_SPECIFIQUES, tag.systeme ?? '')) {
        tagsByEquipement[item.id] = [...tagsDeObjet(item.id), tag];
        refreshTagChips();
        refreshTagSelect();
        await initialiserSpecifique(tag.systeme);
        showSave('ok');
        return;
      }
      showSave('ok');
      if (tag.conteneur_equipement_id) {
        // Un tag-conteneur change le regroupement visuel de l'inventaire :
        // recharger pour replacer l'objet sous son nouveau conteneur.
        await rafraichirEquipementDepuisDB();
        return;
      }
      tagsByEquipement[item.id] = [...tagsDeObjet(item.id), tag];
      refreshTagChips();
      refreshTagSelect();
      card.classList.toggle('tag-magique', objetEstMagique(item.id));
      if (tag.systeme === 'monnaie') recalculerResumeMonnaie();
    } catch (err) { showSave('error'); console.error(err); }
  });

  let itemTimer = null;
  const champsCommuns = () => ({ nom: item.nom, description: item.description, quantite: item.quantite, poids: item.poids ?? null, valeur_pc: item.valeur_pc ?? 0 });
  const scheduleItemSave = () => {
    clearTimeout(itemTimer);
    itemTimer = setTimeout(async () => {
      showSave('saving');
      try {
        await updateEquipement(item.id, { ...champsCommuns(), ...(tagSpecifique(item.id, 'armure') ? champsArmure(item) : {}) });
        const tagConteneur = tagConteneurDeLObjet(item.id);
        if (tagConteneur && tagConteneur.nom !== item.nom) {
          // Le tag-conteneur reprend le nom de son objet : le garder en
          // phase, sinon la liste des tags affichée sur les objets contenus
          // resterait incohérente avec le nouveau nom du conteneur.
          await updateTag(tagConteneur.id, { nom: item.nom });
          showSave('ok');
          await rafraichirEquipementDepuisDB();
          return;
        }
        showSave('ok');
      } catch { showSave('error'); }
    }, DEBOUNCE_MS);
  };

  card.querySelector('.equipement-nom-input').addEventListener('input', e => {
    item.nom = e.target.value;
    scheduleItemSave();
    // Le nom de l'objet est repris dans les blocs Armes et Armure.
    if (tagSpecifique(item.id, 'arme')) recalculerArmes();
    if (tagSpecifique(item.id, 'armure')) remplirArmurePortee();
  });
  card.querySelector('.equipement-qty-input').addEventListener('input', e => {
    item.quantite = Number(e.target.value) || 1;
    scheduleItemSave();
    if (objetEstMonnaie(item.id)) recalculerResumeMonnaie();
  });
  card.querySelector('.equipement-poids-input').addEventListener('input', e => {
    item.poids = e.target.value !== '' ? Number(e.target.value) : null;
    scheduleItemSave();
  });
  card.querySelector('.equipement-valeur-input').addEventListener('input', e => {
    item.valeur_pc = Number(e.target.value) || 0;
    scheduleItemSave();
    if (objetEstMonnaie(item.id)) {
      refreshTagChips();
      recalculerResumeMonnaie();
    }
  });
  card.querySelector('.equipement-desc-input').addEventListener('input', e => {
    item.description = e.target.value;
    card.classList.toggle('no-desc', !e.target.value);
    scheduleItemSave();
  });

  const menuBtn = card.querySelector('.equipement-menu-btn');
  const menu = card.querySelector('.equipement-menu');
  const itemPersonnalisable = tagsDeObjet(item.id).some(t => t.systeme === 'base');
  menu.querySelector('.equipement-action-personnaliser').hidden = !itemPersonnalisable;

  menuBtn.addEventListener('click', e => {
    e.stopPropagation();
    const dejaOuvert = !menu.hidden;
    document.querySelectorAll('.equipement-menu').forEach(m => { m.hidden = true; });
    menu.hidden = dejaOuvert;
  });
  initFermetureMenusEquipement();

  menu.querySelector('.equipement-action-supprimer').addEventListener('click', async () => {
    menu.hidden = true;
    const nbAttaques = armesDeLObjet(item.id).length;
    if (nbAttaques && !(await confirmModal(`Supprimer « ${item.nom || 'cet objet'} » ? ${nbAttaques > 1 ? `Ses ${nbAttaques} attaques disparaîtront` : 'Son attaque disparaîtra'} aussi du bloc Armes.`))) return;
    try {
      showSave('saving');
      await deleteEquipement(item.id);
      showSave('ok');
      // Recharge complète : un objet supprimé peut être un conteneur dont la
      // suppression entraîne, côté DB, celle des objets qu'il contenait.
      await rafraichirEquipementDepuisDB();
    } catch (err) { showSave('error'); console.error(err); }
  });

  menu.querySelector('.equipement-action-conteneur').addEventListener('click', () => {
    menu.hidden = true;
    basculerConteneur();
  });

  menu.querySelector('.equipement-action-dupliquer').addEventListener('click', async () => {
    menu.hidden = true;
    try {
      showSave('saving');
      await dupliquerObjetEquipement(item);
      showSave('ok');
      await rafraichirEquipementDepuisDB();
    } catch (err) { showSave('error'); console.error(err); }
  });

  menu.querySelector('.equipement-action-personnaliser').addEventListener('click', async () => {
    menu.hidden = true;
    try {
      showSave('saving');
      // Même objet, détaché de la base : le remplacer par une copie supprimerait,
      // côté DB, le contenu d'un conteneur.
      await updateEquipement(item.id, { base_id: null });
      for (const tag of tagsDeObjet(item.id).filter(t => t.systeme === 'base' || t.nom === 'Base')) {
        await unlinkTag(item.id, tag.id);
      }
      showSave('ok');
      await rafraichirEquipementDepuisDB();
    } catch (err) { showSave('error'); console.error(err); }
  });

  initGlisserEquipement(card, item);
  initCarteRepliable(card, item.id, '.equipement-row-main');

  return card;
}

// ── Bloc 9 : Sorts ─────────────────────────────────────────────────────────────
function remplirSorts() {
  if (!perso) return;

  const caracSel = document.getElementById('sorts-carac-incantation');
  if (caracSel) {
    caracSel.value = perso.caracteristique_incantation ?? '';
    caracSel.addEventListener('change', () => {
      schedulePersoSave({ caracteristique_incantation: caracSel.value || null });
      recalculerSortsTotaux();
    });
  }

  document.getElementById('sorts-attaque')?.addEventListener('click', () => {
    if (getMode() !== 'jeu' || !carac || !perso?.caracteristique_incantation) return;
    const bm  = bonusMaitrise(perso.niveau ?? 1);
    const mod = modificateur(carac[perso.caracteristique_incantation] ?? 10);
    lancerJet(bonusAttaqueSorts(bm, mod), 'Attaque de sort');
  });

  const connusMaxEl = document.getElementById('sorts-connus-max');
  if (connusMaxEl) {
    connusMaxEl.value = perso.sorts_connus_max ?? '';
    connusMaxEl.addEventListener('input', () => {
      const v = connusMaxEl.value === '' ? null : Math.max(0, Math.trunc(Number(connusMaxEl.value) || 0));
      schedulePersoSave({ sorts_connus_max: v });
      recalculerSortsConnus();
      remplirSortsListe();
    });
  }

  remplirEmplacementsSorts();
  initSortsListe();
  recalculerSortsTotaux();
}

function recalculerSortsTotaux() {
  const ddEl  = document.getElementById('sorts-dd');
  const atkEl = document.getElementById('sorts-attaque');
  if (!ddEl || !atkEl || !perso) return;
  const carIncant = perso.caracteristique_incantation;
  if (!carac || !carIncant) {
    ddEl.textContent = '—';
    atkEl.textContent = '—';
    return;
  }
  const bm  = bonusMaitrise(perso.niveau ?? 1);
  const mod = modificateur(carac[carIncant] ?? 10);
  ddEl.textContent = ddSorts(bm, mod);
  atkEl.textContent = fmt(bonusAttaqueSorts(bm, mod));
}

function remplirEmplacementsSorts() {
  const grid = document.getElementById('sorts-emplacements-grid');
  if (!grid || !emplacementsSorts) return;
  grid.innerHTML = '';
  emplacementsSorts
    .slice()
    .sort((a, b) => a.niveau_sort - b.niveau_sort)
    .forEach(emp => grid.appendChild(renderEmplacementRow(emp)));
  recalculerSortsPrepares();
}

function renderEmplacementRow(emp) {
  const row = document.createElement('div');
  row.className = 'sort-emp-row';
  row.dataset.niveau = emp.niveau_sort;
  const nomNiveau = NIVEAUX_SORTS_LABELS[emp.niveau_sort];
  const abrev = emp.niveau_sort === 0 ? 'SM' : 'N' + emp.niveau_sort;

  row.innerHTML = `
    <div class="sort-emp-niveau" title="${nomNiveau}">${abrev}</div>
    <div class="sort-emp-numbers" title="${nomNiveau} — emplacements disponibles / sorts préparés">
      <input type="number" class="sort-emp-max-input" min="0" aria-label="Emplacements (${nomNiveau})" />
      <span class="sort-emp-sep">|</span>
      <span class="sort-emp-prepares champ-calcule" id="sort-emp-prepares-${emp.niveau_sort}">0</span>
    </div>
    <div class="sort-emp-cases" id="sort-emp-cases-${emp.niveau_sort}"></div>
  `;

  const maxInput = row.querySelector('.sort-emp-max-input');
  maxInput.value = emp.max_emplacements ?? 0;
  maxInput.addEventListener('input', () => {
    emp.max_emplacements = Math.max(0, Number(maxInput.value) || 0);
    if ((emp.emplacements_utilises ?? 0) > emp.max_emplacements) emp.emplacements_utilises = emp.max_emplacements;
    scheduleEmplacementSave(emp);
    renderEmplacementCases(row, emp);
    remplirSortsListe();
  });

  renderEmplacementCases(row, emp);
  return row;
}

function renderEmplacementCases(row, emp) {
  const container = row.querySelector('.sort-emp-cases');
  if (!container) return;
  container.innerHTML = '';
  const max = emp.max_emplacements ?? 0;
  for (let i = 0; i < max; i++) {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'sort-emp-used-cb case-maitrise mode-jeu-ok';
    cb.checked = i < (emp.emplacements_utilises ?? 0);
    cb.title = cb.checked ? 'Emplacement utilisé' : 'Emplacement disponible';
    cb.addEventListener('change', () => {
      emp.emplacements_utilises = container.querySelectorAll('input:checked').length;
      scheduleEmplacementSave(emp);
      remplirSortsListe();
    });
    container.appendChild(cb);
  }
}

function scheduleEmplacementSave(emp) {
  clearTimeout(emplacementTimers[emp.id]);
  emplacementTimers[emp.id] = setTimeout(async () => {
    showSave('saving');
    try {
      await updateEmplacementSorts(emp.id, {
        max_emplacements: emp.max_emplacements,
        emplacements_utilises: emp.emplacements_utilises,
      });
      showSave('ok');
    } catch { showSave('error'); }
  }, DEBOUNCE_MS);
}

// Sort inné (marque, race, objet, don) : lancé sans emplacement, avec son propre compteur.
function estSortInne(sort) {
  return (sort.source ?? 'classe') !== 'classe';
}

// Utilisations d'un sort inné ; 0 = à volonté.
function utilisationsMaxSort(sort) {
  return sort.max_utilisations ?? 1;
}

// Un sort mineur est toujours prêt, comme tous les sorts d'une classe à sorts
// connus (maximum de sorts connus renseigné) : leur case « Préparé » ne compte pas.
function sortSansPreparation(sort) {
  return estSortInne(sort) || (sort.niveau_sort ?? 0) === 0 || (perso.sorts_connus_max ?? '') !== '';
}

// 'utilisable' | 'epuise' | 'non-prepare'. Un sort de classe peut être lancé avec
// un emplacement de son niveau ou d'un niveau supérieur.
function statutSort(sort) {
  if (estSortInne(sort)) {
    const max = utilisationsMaxSort(sort);
    return max === 0 || (sort.utilisations_actuelles ?? 0) < max ? 'utilisable' : 'epuise';
  }
  if (!sortSansPreparation(sort) && !sort.prepare) return 'non-prepare';
  const niveau = sort.niveau_sort ?? 0;
  if (niveau === 0) return 'utilisable';
  const libre = emplacementsSorts.some(e => e.niveau_sort >= niveau
    && (e.emplacements_utilises ?? 0) < (e.max_emplacements ?? 0));
  return libre ? 'utilisable' : 'epuise';
}

function recalculerSortsPrepares() {
  for (let niveau = 0; niveau <= 9; niveau++) {
    const count = sorts.filter(s => s.niveau_sort === niveau && s.prepare && !estSortInne(s)).length;
    const el = document.getElementById('sort-emp-prepares-' + niveau);
    if (el) el.textContent = count;
  }
  recalculerSortsConnus();
}

// « Sorts connus : x / max » — x = sorts de classe de niveau 1 et plus (les
// sorts mineurs et les sorts innés ne comptent pas). Masqué en Mode Jeu si le
// maximum n'est pas renseigné.
function recalculerSortsConnus() {
  const item = document.getElementById('sorts-connus-item');
  const el = document.getElementById('sorts-connus');
  if (!item || !el || !perso) return;
  const connus = sorts.filter(s => (s.niveau_sort ?? 0) >= 1 && !estSortInne(s)).length;
  const max = perso.sorts_connus_max;
  const suivi = max != null && max !== '';
  el.textContent = suivi ? `${connus} / ${max}` : String(connus);
  item.classList.toggle('sans-max', !suivi);
  el.classList.toggle('sorts-connus-depasse', suivi && connus > Number(max));
}

function initSortsListe() {
  remplirSortsListe();

  document.getElementById('btn-add-sort')?.addEventListener('click', async () => {
    const newSort = {
      personnage_id: perso.id,
      nom: '',
      niveau_sort: 0,
      prepare: false,
      temps_incantation: '',
      duree: '',
      portee: '',
      concentration: false,
      composante_v: false,
      composante_s: false,
      composante_m: false,
      description: '',
      source: 'classe',
    };
    try {
      showSave('saving');
      const created = await addSort(newSort);
      showSave('ok');
      sorts.push(created);
      cartesDepliees.add(created.id);
      remplirSortsListe();
      recalculerSortsPrepares();
      // La nouvelle carte n'est pas forcément la dernière de la liste.
      const carte = document.querySelector(`.sort-card[data-id="${created.id}"]`);
      carte.scrollIntoView({ block: 'center' });
      carte.querySelector('.sort-nom-input').focus({ preventScroll: true });
    } catch (err) { showSave('error'); console.error(err); }
  });
}

// Sorts utilisables en tête, puis les épuisés et les non préparés ; par niveau dans chaque partie.
function remplirSortsListe() {
  const container = document.getElementById('sorts-container');
  if (!container) return;
  container.innerHTML = '';

  const ajouterMessage = texte => {
    const p = document.createElement('p');
    p.className = 'sorts-empty';
    p.textContent = texte;
    container.appendChild(p);
  };
  if (!sorts.length) {
    ajouterMessage('Aucun sort — ajoutez-en un en Mode Édition.');
    return;
  }

  const parNiveau = sorts.slice().sort((a, b) => (a.niveau_sort ?? 0) - (b.niveau_sort ?? 0));
  const avecStatut = statut => parNiveau.filter(s => statutSort(s) === statut);
  const ajouterSection = (titre, liste) => {
    const h = document.createElement('h3');
    h.className = 'bloc-subtitle';
    h.textContent = titre;
    container.append(h, ...liste.map(renderSortCard));
  };
  const utilisables = avecStatut('utilisable');
  const autres = [...avecStatut('epuise'), ...avecStatut('non-prepare')];
  ajouterSection('Utilisables', utilisables);
  if (!utilisables.length) ajouterMessage('Aucun sort utilisable.');
  if (autres.length) ajouterSection('Épuisés ou non préparés', autres);
}

// Reconstruit la liste (sorts ou capacités) si le statut de la carte a changé, pour la
// déplacer dans l'autre partie. Le focus suit (sur la poignée si le bouton est désactivé).
function reclasserCarte(card, statut, remplirListe, selecteurFocus) {
  if (card.dataset.statut === statut) return;
  remplirListe();
  const carte = document.querySelector(`.${card.classList[0]}[data-id="${card.dataset.id}"]`);
  const cible = carte?.querySelector(selecteurFocus);
  (cible && !cible.disabled ? cible : carte?.querySelector('.equipement-poignee'))?.focus({ preventScroll: true });
}

function reclasserSort(card, sort, selecteurFocus) {
  reclasserCarte(card, statutSort(sort), remplirSortsListe, selecteurFocus);
}

function renderSortCard(sort) {
  const card = document.createElement('div');
  card.className = 'sort-card';
  card.dataset.id = sort.id;
  card.dataset.statut = statutSort(sort);
  card.classList.toggle('no-desc', !sort.description);

  card.innerHTML = `
    <div class="sort-header">
      ${POIGNEE_REPLI}
      <span class="sort-niveau-badge"></span>
      <div class="fiche-field sort-nom-field">
        <input type="text" class="sort-nom-input" title="Nom du sort" aria-label="Nom du sort" placeholder="Boule de feu" />
      </div>
      <span class="sort-resume"></span>
      <span class="sort-epuise" title="Plus d'emplacement ou d'utilisation disponible">Épuisé</span>
      <div class="sort-usage-row">
        <div class="capacite-cases sort-cases"></div>
        <span class="sort-rechargement-info"></span>
        <button class="btn-capacite-utiliser sort-lancer-btn mode-jeu-ok">Lancer (−1)</button>
      </div>
      <label class="sort-prepare-wrap mode-jeu-ok" title="Préparé">
        <input type="checkbox" class="sort-prepare-cb case-maitrise mode-jeu-ok" aria-label="Préparé" />
        <span>Préparé</span>
      </label>
      <button class="btn-structurel sort-del-btn" title="Supprimer ce sort">✕</button>
    </div>
    <div class="sort-details-grid">
      <div class="fiche-field sort-reglage">
        <label>Niveau</label>
        <select class="sort-niveau-select">
          ${Object.keys(NIVEAUX_SORTS_LABELS).map(n => `<option value="${n}">${n === '0' ? 'Mineur' : n}</option>`).join('')}
        </select>
      </div>
      <div class="fiche-field sort-reglage">
        <label>Source</label>
        <select class="sort-source-select">
          ${Object.entries(SOURCES_SORTS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select>
      </div>
      <div class="fiche-field sort-reglage sort-reglage-inne">
        <label>Utilisations max</label>
        <input type="number" class="sort-max-input" min="0" title="0 = à volonté" />
      </div>
      <div class="fiche-field sort-reglage sort-reglage-inne">
        <label>Rechargement</label>
        <select class="sort-rechargement-select">
          ${Object.entries(RECHARGEMENTS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select>
      </div>
      <div class="fiche-field champ-facultatif">
        <label>Temps d'incantation</label>
        <input type="text" class="sort-temps-input" placeholder="1 action" />
      </div>
      <div class="fiche-field champ-facultatif">
        <label>Durée</label>
        <input type="text" class="sort-duree-input" placeholder="Instantanée" />
      </div>
      <div class="fiche-field champ-facultatif">
        <label>Portée</label>
        <input type="text" class="sort-portee-input" placeholder="18 m" />
      </div>
    </div>
    <div class="sort-composantes-row">
      <label class="sort-comp-wrap"><input type="checkbox" class="sort-concentration-cb case-maitrise" /> Concentration</label>
      <label class="sort-comp-wrap"><input type="checkbox" class="sort-comp-v-cb case-maitrise" /> V</label>
      <label class="sort-comp-wrap"><input type="checkbox" class="sort-comp-s-cb case-maitrise" /> S</label>
      <label class="sort-comp-wrap"><input type="checkbox" class="sort-comp-m-cb case-maitrise" /> M</label>
      <input type="text" class="sort-composante-input" placeholder="Composante / focaliseur (ex. sable)" title="Composante matérielle ou focaliseur" />
    </div>
    <details class="sort-description-wrap">
      <summary>Description</summary>
      <textarea class="sort-description-input" rows="3" placeholder="Description du sort…"></textarea>
    </details>
  `;

  card.querySelector('.sort-nom-input').value = sort.nom ?? '';
  card.querySelector('.sort-niveau-select').value = String(sort.niveau_sort ?? 0);
  card.querySelector('.sort-source-select').value = sort.source ?? 'classe';
  card.querySelector('.sort-prepare-cb').checked = sort.prepare ?? false;
  card.querySelector('.sort-max-input').value = utilisationsMaxSort(sort);
  card.querySelector('.sort-rechargement-select').value = sort.rechargement ?? 'long';
  card.querySelector('.sort-temps-input').value = sort.temps_incantation ?? '';
  card.querySelector('.sort-duree-input').value = sort.duree ?? '';
  card.querySelector('.sort-portee-input').value = sort.portee ?? '';
  card.querySelector('.sort-concentration-cb').checked = sort.concentration ?? false;
  card.querySelector('.sort-comp-v-cb').checked = sort.composante_v ?? false;
  card.querySelector('.sort-comp-s-cb').checked = sort.composante_s ?? false;
  card.querySelector('.sort-comp-m-cb').checked = sort.composante_m ?? false;
  card.querySelector('.sort-composante-input').value = sort.composante_materielle ?? '';
  card.querySelector('.sort-description-input').value = sort.description ?? '';

  // Ligne repliée : niveau, source d'un sort inné, puis « 1 action · 18 m · Conc. ».
  const majAffichage = () => {
    const inne = estSortInne(sort);
    const niveau = sort.niveau_sort ?? 0;
    card.classList.toggle('sort-inne', inne);
    card.classList.toggle('sort-sans-preparation', sortSansPreparation(sort));
    card.classList.toggle('sort-avec-m', !!sort.composante_m);
    card.classList.toggle('sort-sans-composante', !sort.composante_materielle);
    const badge = card.querySelector('.sort-niveau-badge');
    badge.textContent = niveau === 0 ? 'SM' : 'N' + niveau;
    badge.title = niveau === 0 ? 'Sort mineur' : NIVEAUX_SORTS_LABELS[niveau];
    card.querySelector('.sort-resume').textContent = [
      inne && SOURCES_SORTS[sort.source], sort.temps_incantation, sort.portee, sort.concentration && 'Conc.',
    ].filter(Boolean).join(' · ');
    marquerChampsVides(card);
  };

  const scheduleSortSave = () => scheduleSortSaveExterne(sort);

  card.querySelector('.sort-nom-input').addEventListener('input', e => {
    sort.nom = e.target.value;
    scheduleSortSave();
  });
  card.querySelector('.sort-niveau-select').addEventListener('change', e => {
    sort.niveau_sort = Number(e.target.value);
    scheduleSortSave();
    majAffichage();
    recalculerSortsPrepares();
  });
  card.querySelector('.sort-source-select').addEventListener('change', e => {
    sort.source = e.target.value;
    if (estSortInne(sort)) {
      // Un sort inné ne se prépare pas et a toujours un compteur.
      sort.prepare = false;
      sort.max_utilisations = sort.max_utilisations ?? 1;
      sort.rechargement = sort.rechargement ?? 'long';
    } else {
      sort.max_utilisations = null;
      sort.utilisations_actuelles = 0;
      sort.rechargement = null;
    }
    scheduleSortSave();
    remplirSortsListe();
    recalculerSortsPrepares();
  });
  card.querySelector('.sort-prepare-cb').addEventListener('change', e => {
    sort.prepare = e.target.checked;
    scheduleSortSave();
    recalculerSortsPrepares();
    reclasserSort(card, sort, '.sort-prepare-cb');
  });
  card.querySelector('.sort-max-input').addEventListener('input', e => {
    sort.max_utilisations = Math.max(0, Number(e.target.value) || 0);
    if ((sort.utilisations_actuelles ?? 0) > sort.max_utilisations) sort.utilisations_actuelles = sort.max_utilisations;
    scheduleSortSave();
    renderSortCases(card, sort);
  });
  card.querySelector('.sort-rechargement-select').addEventListener('change', e => {
    sort.rechargement = e.target.value;
    scheduleSortSave();
    renderSortCases(card, sort);
  });
  card.querySelector('.sort-lancer-btn').addEventListener('click', () => {
    if ((sort.utilisations_actuelles ?? 0) >= utilisationsMaxSort(sort)) return;
    sort.utilisations_actuelles = (sort.utilisations_actuelles ?? 0) + 1;
    scheduleSortSave();
    renderSortCases(card, sort);
    reclasserSort(card, sort, '.sort-lancer-btn');
  });
  card.querySelector('.sort-temps-input').addEventListener('input', e => {
    sort.temps_incantation = e.target.value;
    scheduleSortSave();
    majAffichage();
  });
  card.querySelector('.sort-duree-input').addEventListener('input', e => {
    sort.duree = e.target.value;
    scheduleSortSave();
    majAffichage();
  });
  card.querySelector('.sort-portee-input').addEventListener('input', e => {
    sort.portee = e.target.value;
    scheduleSortSave();
    majAffichage();
  });
  card.querySelector('.sort-concentration-cb').addEventListener('change', e => {
    sort.concentration = e.target.checked;
    scheduleSortSave();
    majAffichage();
  });
  card.querySelector('.sort-comp-v-cb').addEventListener('change', e => {
    sort.composante_v = e.target.checked;
    scheduleSortSave();
  });
  card.querySelector('.sort-comp-s-cb').addEventListener('change', e => {
    sort.composante_s = e.target.checked;
    scheduleSortSave();
  });
  card.querySelector('.sort-comp-m-cb').addEventListener('change', e => {
    sort.composante_m = e.target.checked;
    scheduleSortSave();
    majAffichage();
  });
  card.querySelector('.sort-composante-input').addEventListener('input', e => {
    sort.composante_materielle = e.target.value;
    scheduleSortSave();
    majAffichage();
  });
  card.querySelector('.sort-description-input').addEventListener('input', e => {
    sort.description = e.target.value;
    card.classList.toggle('no-desc', !e.target.value);
    scheduleSortSave();
  });

  card.querySelector('.sort-del-btn').addEventListener('click', async () => {
    try {
      showSave('saving');
      await deleteSort(sort.id);
      showSave('ok');
      sorts = sorts.filter(s => s.id !== sort.id);
      remplirSortsListe();
      recalculerSortsPrepares();
    } catch (err) { showSave('error'); console.error(err); }
  });

  majAffichage();
  renderSortCases(card, sort);
  // Déplier la carte montre d'emblée la description, sans second clic.
  initCarteRepliable(card, sort.id, '.sort-header', depliee => {
    card.querySelector('.sort-description-wrap').open = depliee && !!sort.description;
  });
  return card;
}

function renderSortCases(card, sort) {
  const container = card.querySelector('.sort-cases');
  const btn = card.querySelector('.sort-lancer-btn');
  if (!container) return;
  container.innerHTML = '';
  const max = estSortInne(sort) ? utilisationsMaxSort(sort) : 0;
  for (let i = 0; i < max; i++) {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'capacite-used-cb case-maitrise mode-jeu-ok';
    cb.checked = i < (sort.utilisations_actuelles ?? 0);
    cb.title = cb.checked ? 'Utilisation dépensée' : 'Utilisation disponible';
    cb.addEventListener('change', () => {
      sort.utilisations_actuelles = container.querySelectorAll('input:checked').length;
      scheduleSortSaveExterne(sort);
      renderSortCases(card, sort);
      reclasserSort(card, sort, '.capacite-used-cb');
    });
    container.appendChild(cb);
  }
  if (btn) {
    btn.hidden = max === 0;
    btn.disabled = (sort.utilisations_actuelles ?? 0) >= max;
  }
  const info = card.querySelector('.sort-rechargement-info');
  info.textContent = max === 0 ? 'À volonté' : '/ ' + (RECHARGEMENTS[sort.rechargement ?? 'long'] ?? '').toLowerCase();
}

// Sauvegarde différée d'un sort, partagée par la carte et le repos.
const sortSaveTimers = {};
function scheduleSortSaveExterne(sort) {
  clearTimeout(sortSaveTimers[sort.id]);
  sortSaveTimers[sort.id] = setTimeout(async () => {
    showSave('saving');
    try {
      await updateSort(sort.id, {
        nom: sort.nom,
        niveau_sort: sort.niveau_sort,
        prepare: sort.prepare,
        temps_incantation: sort.temps_incantation,
        duree: sort.duree,
        portee: sort.portee,
        concentration: sort.concentration,
        composante_v: sort.composante_v,
        composante_s: sort.composante_s,
        composante_m: sort.composante_m,
        composante_materielle: sort.composante_materielle || null,
        description: sort.description,
        source: sort.source ?? 'classe',
        max_utilisations: estSortInne(sort) ? (sort.max_utilisations ?? 1) : null,
        utilisations_actuelles: sort.utilisations_actuelles ?? 0,
        rechargement: estSortInne(sort) ? (sort.rechargement ?? 'long') : null,
      });
      showSave('ok');
    } catch { showSave('error'); }
  }, DEBOUNCE_MS);
}

// Réinitialise les sorts innés dont le rechargement correspond au type de repos pris.
function resetSortsInnesRepos(types) {
  let changed = false;
  sorts.forEach(sort => {
    if (estSortInne(sort) && types.includes(sort.rechargement ?? 'long') && (sort.utilisations_actuelles ?? 0) !== 0) {
      sort.utilisations_actuelles = 0;
      scheduleSortSaveExterne(sort);
      changed = true;
    }
  });
  if (changed) remplirSortsListe();
}

// Repos long : tous les emplacements de sorts redeviennent disponibles.
function libererEmplacementsSorts() {
  const utilises = emplacementsSorts.filter(e => (e.emplacements_utilises ?? 0) !== 0);
  if (!utilises.length) return;
  utilises.forEach(emp => {
    emp.emplacements_utilises = 0;
    scheduleEmplacementSave(emp);
  });
  remplirEmplacementsSorts();
  remplirSortsListe();
}

// ── Bloc 10 : Traits & Capacités ──────────────────────────────────────────────
function remplirTraits() {
  if (!perso) return;

  const el = document.getElementById('traits-maitrises_langues');
  if (el) {
    el.value = perso.maitrises_langues ?? '';
    el.addEventListener('input', () => schedulePersoSave({ maitrises_langues: el.value }));
  }

  remplirCapacites();
  remplirPanneauCapacitesCatalogue();
}

// Panneau "Capacités disponibles" : capacités du catalogue liées à la race/
// classe du personnage, pas encore copiées dans sa liste de capacités.
function remplirPanneauCapacitesCatalogue() {
  const panel = document.getElementById('capacites-catalogue-panel');
  if (!panel) return;

  const dejaImportes = new Set(capacites.map(c => c.catalogue_id).filter(Boolean));
  const disponibles = capacitesCatalogueDisponibles.filter(c => !dejaImportes.has(c.id));

  if (!disponibles.length) {
    panel.hidden = true;
    panel.innerHTML = '';
    return;
  }

  panel.hidden = false;
  panel.innerHTML = `
    <div class="capacites-catalogue-titre">Capacités disponibles pour votre race/classe</div>
    ${disponibles.map(c => `
      <button type="button" class="capacite-catalogue-item" data-id="${c.id}">
        <span class="capacite-catalogue-nom">${c.categorie} — ${c.titre}</span>
        <span class="capacite-catalogue-valeur">${c.valeur}</span>
        <span class="capacite-catalogue-add">+ Ajouter</span>
      </button>
    `).join('')}
  `;
  panel.querySelectorAll('.capacite-catalogue-item').forEach(btn => {
    btn.addEventListener('click', async () => {
      const cat = disponibles.find(c => c.id === btn.dataset.id);
      if (cat) await ajouterDepuisCatalogue(cat);
    });
  });
}

// Copie une capacité du catalogue dans la liste du personnage, éditable
// indépendamment ensuite (catalogue_id garde juste une référence informative).
async function ajouterDepuisCatalogue(cat) {
  const newCapacite = {
    personnage_id: perso.id,
    nom: cat.titre,
    categorie: cat.categorie,
    description: cat.valeur,
    origine: cat.race_id ? 'race' : 'classe',
    catalogue_id: cat.id,
    max_utilisations: 0,
    rechargement: 'jamais',
  };
  showSave('saving');
  try {
    const created = await addCapacite(newCapacite);
    capacites.push(created);
    remplirCapacites();
    remplirPanneauCapacitesCatalogue();
    showSave('ok');
  } catch (err) { showSave('error'); console.error(err); }
}

// ── Bloc 11 : Historique / Personnalité ────────────────────────────────────────
function remplirHistorique() {
  if (!perso) return;

  ['trait_personnalite_1', 'trait_personnalite_2', 'ideal', 'lien', 'defaut', 'historique_background'].forEach(f => {
    const el = document.getElementById('histo-' + f);
    if (!el) return;
    el.value = perso[f] ?? '';
    el.addEventListener('input', () => schedulePersoSave({ [f]: el.value }));
  });
}

// ── Bloc 12 : Notes ─────────────────────────────────────────────────────────────
function remplirNotes() {
  if (!perso) return;
  ['notes', 'bonus_malus'].forEach(f => {
    const el = document.getElementById('notes-' + f);
    if (!el) return;
    el.value = perso[f] ?? '';
    el.addEventListener('input', () => schedulePersoSave({ [f]: el.value }));
  });
}

// Une capacité sans utilisations à compter est passive (effet permanent), sauf si elle
// demande une action : elle s'emploie alors à volonté.
function estCapacitePassive(cap) {
  return !cap.max_utilisations && !cap.action_requise;
}

// 'utilisable' | 'epuise'
function statutCapacite(cap) {
  const max = cap.max_utilisations ?? 0;
  return max > 0 && (cap.utilisations_actuelles ?? 0) >= max ? 'epuise' : 'utilisable';
}

function reclasserCapacite(card, cap, selecteurFocus) {
  reclasserCarte(card, statutCapacite(cap), remplirCapacites, selecteurFocus);
}

// Capacités utilisables en tête (les passives à la suite), puis les épuisées.
function remplirCapacites() {
  const container = document.getElementById('capacites-container');
  if (!container) return;
  container.innerHTML = '';

  const ajouterSection = (titre, liste, messageVide) => {
    const h = document.createElement('h3');
    h.className = 'bloc-subtitle';
    h.textContent = titre;
    container.append(h, ...liste.map(renderCapaciteCard));
    if (liste.length) return;
    const p = document.createElement('p');
    p.className = 'capacites-empty';
    p.textContent = messageVide;
    container.appendChild(p);
  };
  if (!capacites.length) {
    ajouterSection('Capacités', [], 'Aucune capacité — ajoutez-en une en Mode Édition.');
  } else {
    const utilisables = capacites.filter(c => statutCapacite(c) === 'utilisable');
    const epuisees = capacites.filter(c => statutCapacite(c) === 'epuise');
    ajouterSection('Capacités utilisables', [
      ...utilisables.filter(c => !estCapacitePassive(c)),
      ...utilisables.filter(estCapacitePassive),
    ], 'Aucune capacité utilisable.');
    if (epuisees.length) ajouterSection('Capacités épuisées', epuisees);
  }

  // remplirCapacites() est désormais appelée plusieurs fois par session (import
  // depuis le catalogue, suppression) : n'attacher ce listener qu'une fois pour
  // éviter d'empiler des créations en double sur les appels suivants.
  const btnAdd = document.getElementById('btn-add-capacite');
  if (btnAdd && !btnAdd.dataset.bound) {
    btnAdd.dataset.bound = '1';
    btnAdd.addEventListener('click', async () => {
      const newCapacite = {
        personnage_id: perso.id,
        nom: '',
        max_utilisations: 1,
        utilisations_actuelles: 0,
        rechargement: 'long',
        action_requise: '',
        description: '',
      };
      try {
        showSave('saving');
        const created = await addCapacite(newCapacite);
        showSave('ok');
        capacites.push(created);
        cartesDepliees.add(created.id);
        remplirCapacites();
        // La nouvelle carte n'est pas forcément la dernière de la liste.
        const carte = document.querySelector(`.capacite-card[data-id="${created.id}"]`);
        carte.scrollIntoView({ block: 'center' });
        carte.querySelector('.capacite-nom-input').focus({ preventScroll: true });
      } catch (err) { showSave('error'); console.error(err); }
    });
  }
}

function renderCapaciteCard(cap) {
  const card = document.createElement('div');
  card.className = 'capacite-card';
  card.dataset.id = cap.id;
  card.dataset.statut = statutCapacite(cap);
  card.classList.toggle('no-desc', !cap.description);

  const origine = cap.origine ?? 'perso';
  // Origine modifiable en Mode Édition, sauf pour une capacité copiée du
  // catalogue MJ (race/classe) : son origine découle du catalogue.
  const origineModifiable = !cap.catalogue_id;
  card.innerHTML = `
    <div class="capacite-header">
      ${POIGNEE_REPLI}
      <div class="fiche-field capacite-nom-field">
        <input type="text" class="capacite-nom-input" title="Nom de la capacité" aria-label="Nom de la capacité" placeholder="Rage" />
      </div>
      <span class="capacite-resume"></span>
      <span class="capacite-epuise" title="Plus d'utilisation disponible">Épuisée</span>
      <div class="capacite-usage-row">
        <div class="capacite-cases"></div>
        <span class="capacite-rechargement-info"></span>
        <input type="number" class="capacite-depense-input mode-jeu-ok" min="1" value="1" title="Nombre d'utilisations à dépenser" />
        <button class="btn-capacite-utiliser mode-jeu-ok">Utiliser (−1)</button>
      </div>
      <button class="btn-structurel capacite-del-btn" title="Supprimer cette capacité">✕</button>
    </div>
    <div class="capacite-details-grid">
      <div class="fiche-field">
        <label>Origine</label>
        <select class="capacite-origine-select" ${origineModifiable ? '' : 'disabled title="Origine fixée par le catalogue"'}>
          ${Object.entries(ORIGINE_LABELS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select>
      </div>
      <div class="fiche-field capacite-champ-large">
        <label>Catégorie</label>
        <input type="text" class="capacite-categorie-input" />
      </div>
      <div class="fiche-field">
        <label>Action</label>
        <select class="capacite-action-select">
          <option value="">— Aucune —</option>
          ${ACTIONS_REQUISES.map(a => `<option value="${a}">${a}</option>`).join('')}
        </select>
      </div>
      <div class="fiche-field">
        <label>Utilisations max</label>
        <input type="number" class="capacite-max-input" min="0" title="0 = passif, ou à volonté si une action est choisie" />
      </div>
      <div class="fiche-field">
        <label>Rechargement</label>
        <select class="capacite-rechargement-select">
          ${Object.entries(RECHARGEMENTS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select>
      </div>
      <div class="fiche-field">
        <label>Durée</label>
        <input type="text" class="capacite-duree-input" placeholder="1 minute" />
      </div>
      <div class="fiche-field">
        <label>Dé</label>
        <input type="text" class="capacite-de-input" placeholder="1d4" />
      </div>
      <div class="fiche-field">
        <label>PV temp.</label>
        <input type="number" class="capacite-pvtemp-input" min="0" placeholder="0" />
      </div>
    </div>
    <div class="capacite-infos"></div>
    <details class="capacite-description-wrap">
      <summary>Description</summary>
      <textarea class="capacite-description-input mode-jeu-ok" rows="3" placeholder="Description de la capacité…"></textarea>
    </details>
  `;

  card.querySelector('.capacite-nom-input').value = cap.nom ?? '';
  card.querySelector('.capacite-categorie-input').value = cap.categorie ?? '';
  card.querySelector('.capacite-max-input').value = cap.max_utilisations ?? 1;
  card.querySelector('.capacite-rechargement-select').value = cap.rechargement ?? 'long';
  card.querySelector('.capacite-action-select').value = cap.action_requise ?? '';
  card.querySelector('.capacite-description-input').value = cap.description ?? '';
  card.querySelector('.capacite-origine-select').value = origine;
  card.querySelector('.capacite-duree-input').value = cap.duree ?? '';
  card.querySelector('.capacite-de-input').value = cap.de ?? '';
  card.querySelector('.capacite-pvtemp-input').value = cap.pv_temporaires ?? '';

  let capaciteTimer = null;
  const scheduleCapaciteSave = () => {
    clearTimeout(capaciteTimer);
    capaciteTimer = setTimeout(async () => {
      showSave('saving');
      try {
        await updateCapacite(cap.id, {
          nom: cap.nom,
          categorie: cap.categorie || null,
          max_utilisations: cap.max_utilisations,
          utilisations_actuelles: cap.utilisations_actuelles,
          rechargement: cap.rechargement,
          action_requise: cap.action_requise || null,
          description: cap.description,
          origine: cap.origine ?? 'perso',
          duree: cap.duree || null,
          de: cap.de || null,
          pv_temporaires: cap.pv_temporaires ?? null,
        });
        showSave('ok');
      } catch { showSave('error'); }
    }, DEBOUNCE_MS);
  };

  card.querySelector('.capacite-nom-input').addEventListener('input', e => {
    cap.nom = e.target.value;
    scheduleCapaciteSave();
  });
  card.querySelector('.capacite-categorie-input').addEventListener('input', e => {
    cap.categorie = e.target.value;
    scheduleCapaciteSave();
    renderCapaciteInfos(card, cap);
  });
  card.querySelector('.capacite-origine-select').addEventListener('change', e => {
    cap.origine = e.target.value;
    scheduleCapaciteSave();
    renderCapaciteInfos(card, cap);
  });
  card.querySelector('.capacite-max-input').addEventListener('input', e => {
    cap.max_utilisations = Math.max(0, Number(e.target.value) || 0);
    if ((cap.utilisations_actuelles ?? 0) > cap.max_utilisations) cap.utilisations_actuelles = cap.max_utilisations;
    scheduleCapaciteSave();
    renderCapaciteCases(card, cap);
  });
  card.querySelector('.capacite-rechargement-select').addEventListener('change', e => {
    cap.rechargement = e.target.value;
    scheduleCapaciteSave();
    renderCapaciteCases(card, cap);
  });
  card.querySelector('.capacite-action-select').addEventListener('change', e => {
    cap.action_requise = e.target.value;
    scheduleCapaciteSave();
    renderCapaciteCases(card, cap);
    renderCapaciteInfos(card, cap);
  });
  card.querySelector('.capacite-description-input').addEventListener('input', e => {
    cap.description = e.target.value;
    card.classList.toggle('no-desc', !e.target.value);
    scheduleCapaciteSave();
  });

  card.querySelector('.capacite-duree-input').addEventListener('input', e => {
    cap.duree = e.target.value;
    scheduleCapaciteSave();
    renderCapaciteInfos(card, cap);
  });
  card.querySelector('.capacite-de-input').addEventListener('input', e => {
    cap.de = e.target.value.trim();
    scheduleCapaciteSave();
    renderCapaciteInfos(card, cap);
  });
  card.querySelector('.capacite-pvtemp-input').addEventListener('input', e => {
    cap.pv_temporaires = e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0);
    scheduleCapaciteSave();
    renderCapaciteInfos(card, cap);
  });

  const depenseInput = card.querySelector('.capacite-depense-input');
  depenseInput.addEventListener('input', () => majBoutonUtiliser(card, cap));

  card.querySelector('.btn-capacite-utiliser').addEventListener('click', () => {
    const restantes = (cap.max_utilisations ?? 0) - (cap.utilisations_actuelles ?? 0);
    const n = Math.min(restantes, Math.max(1, Number(depenseInput.value) || 1));
    if (n <= 0) return;
    cap.utilisations_actuelles = (cap.utilisations_actuelles ?? 0) + n;
    scheduleCapaciteSave();
    depenseInput.value = 1;
    renderCapaciteCases(card, cap);
    if (cap.pv_temporaires) appliquerPVTemporaires(cap.pv_temporaires);
    reclasserCapacite(card, cap, '.btn-capacite-utiliser');
  });

  card.querySelector('.capacite-del-btn').addEventListener('click', async () => {
    try {
      showSave('saving');
      await deleteCapacite(cap.id);
      showSave('ok');
      capacites = capacites.filter(c => c.id !== cap.id);
      remplirCapacites();
      if (cap.catalogue_id) remplirPanneauCapacitesCatalogue();
      // ON DELETE SET NULL côté base : refléter le lien rompu sur les états.
      if (etats.some(e => e.capacite_id === cap.id)) {
        etats.forEach(e => { if (e.capacite_id === cap.id) e.capacite_id = null; });
        remplirEtatsEdition();
      }
    } catch (err) { showSave('error'); console.error(err); }
  });

  renderCapaciteCases(card, cap);
  renderCapaciteInfos(card, cap);
  // Déplier la carte montre d'emblée la description, sans second clic.
  initCarteRepliable(card, cap.id, '.capacite-header', depliee => {
    card.querySelector('.capacite-description-wrap').open = depliee && !!cap.description;
  });
  return card;
}

// Ligne repliée : « Classe · Action bonus · 1 minute ». Dépliée en Mode Jeu, la carte
// ajoute la catégorie, le dé (cliquable) et les PV temporaires.
function renderCapaciteInfos(card, cap) {
  const origine = cap.origine ?? 'perso';
  const texteOrigine = ORIGINE_LABELS[origine] ?? origine;
  card.querySelector('.capacite-resume').textContent =
    [texteOrigine, cap.action_requise, cap.duree].filter(Boolean).join(' · ');

  const el = card.querySelector('.capacite-infos');
  el.innerHTML = '';
  const badge = document.createElement('span');
  badge.className = 'capacite-origine-badge';
  badge.dataset.origine = origine;
  badge.textContent = texteOrigine;
  const morceaux = [badge];
  [cap.categorie, cap.action_requise, cap.duree].filter(Boolean).forEach(texte => {
    const span = document.createElement('span');
    span.textContent = texte;
    morceaux.push(span);
  });
  if (cap.de) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'capacite-de-btn mode-jeu-ok';
    btn.textContent = cap.de;
    btn.title = 'Lancer ' + cap.de;
    btn.addEventListener('click', () => lancerFormuleDe(cap.de, cap.nom || 'Capacité'));
    morceaux.push(btn);
  }
  if (cap.pv_temporaires) {
    const span = document.createElement('span');
    span.textContent = cap.pv_temporaires + ' PV temp.';
    morceaux.push(span);
  }
  morceaux.forEach((m, i) => {
    if (i > 0) {
      const sep = document.createElement('span');
      sep.className = 'capacite-meta-sep';
      sep.textContent = '·';
      el.appendChild(sep);
    }
    el.appendChild(m);
  });
}

// Lance une formule de dés (« 1d4 », « 1d6+2 », « 1d4+1d6 »…).
function lancerFormuleDe(formule, label) {
  lancerDegats(formule, 0, label);
}

// Les PV temporaires ne se cumulent pas : on garde la plus grande valeur.
function appliquerPVTemporaires(valeur) {
  const actuels = perso.pv_temporaires ?? 0;
  if (valeur <= actuels) return;
  schedulePersoSave({ pv_temporaires: valeur });
  const pvTempEl = document.getElementById('pv-temporaires');
  if (pvTempEl) pvTempEl.value = valeur;
  recalculerPVTempBar();
}

// Dépense multiple : le champ n'apparaît que si la capacité a plus d'une utilisation.
function majBoutonUtiliser(card, cap) {
  const btn = card.querySelector('.btn-capacite-utiliser');
  const input = card.querySelector('.capacite-depense-input');
  if (!btn || !input) return;
  const max = cap.max_utilisations ?? 0;
  const restantes = max - (cap.utilisations_actuelles ?? 0);
  input.hidden = max <= 1 || restantes <= 0;
  input.max = Math.max(1, restantes);
  const n = max <= 1 ? 1 : Math.min(Math.max(1, Number(input.value) || 1), Math.max(1, restantes));
  btn.textContent = `Utiliser (−${n})`;
  btn.hidden = max <= 0;
  btn.disabled = restantes <= 0;
}

function renderCapaciteCases(card, cap) {
  const container = card.querySelector('.capacite-cases');
  if (!container) return;
  container.innerHTML = '';
  const max = cap.max_utilisations ?? 0;
  for (let i = 0; i < max; i++) {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'capacite-used-cb case-maitrise mode-jeu-ok';
    cb.checked = i < (cap.utilisations_actuelles ?? 0);
    cb.title = cb.checked ? 'Utilisation dépensée' : 'Utilisation disponible';
    cb.addEventListener('change', () => {
      cap.utilisations_actuelles = container.querySelectorAll('input:checked').length;
      scheduleCapaciteSaveExterne(cap);
      renderCapaciteCases(card, cap);
      reclasserCapacite(card, cap, '.capacite-used-cb');
    });
    container.appendChild(cb);
  }
  const info = card.querySelector('.capacite-rechargement-info');
  const passive = estCapacitePassive(cap);
  info.classList.toggle('capacite-passive', passive);
  info.title = passive ? 'Effet permanent, sans utilisation à compter' : '';
  if (passive) info.textContent = 'Passif';
  else if (max === 0) info.textContent = 'À volonté';
  else info.textContent = cap.rechargement === 'jamais' ? '' : '/ ' + (RECHARGEMENTS[cap.rechargement ?? 'long'] ?? '').toLowerCase();
  majBoutonUtiliser(card, cap);
}

const capaciteSaveTimers = {};
function scheduleCapaciteSaveExterne(cap) {
  clearTimeout(capaciteSaveTimers[cap.id]);
  capaciteSaveTimers[cap.id] = setTimeout(async () => {
    showSave('saving');
    try {
      await updateCapacite(cap.id, { utilisations_actuelles: cap.utilisations_actuelles });
      showSave('ok');
    } catch { showSave('error'); }
  }, DEBOUNCE_MS);
}

// Réinitialise les capacités dont le rechargement correspond au type de repos pris.
function resetCapacitesRepos(types) {
  let changed = false;
  capacites.forEach(cap => {
    if (types.includes(cap.rechargement) && (cap.utilisations_actuelles ?? 0) !== 0) {
      cap.utilisations_actuelles = 0;
      scheduleCapaciteSaveExterne(cap);
      changed = true;
    }
  });
  if (changed) remplirCapacites();
}

// ── États activables (Changement, Deux armes, Rage…) ──────────────────────────
// Barre de bascules en haut de la fiche (tous les blocs), active en Mode Jeu ;
// édition des états dans le bloc 10 (Mode Édition). Les états actifs modifient
// la CA, la vitesse, le toucher et les dégâts des armes concernées.
function remplirEtats() {
  renderBarreEtats();
  remplirEtatsEdition();
  // Info-bulles des bascules (« Passer en Mode Jeu pour activer ») selon le mode.
  document.getElementById('btn-mode')?.addEventListener('click', renderBarreEtats);

  const btnAdd = document.getElementById('btn-add-etat');
  if (btnAdd && !btnAdd.dataset.bound) {
    btnAdd.dataset.bound = '1';
    btnAdd.addEventListener('click', async () => {
      const ordre = etats.reduce((m, e) => Math.max(m, e.ordre ?? 0), -1) + 1;
      try {
        showSave('saving');
        const created = await addEtat({ personnage_id: perso.id, nom: 'Nouvel état', ordre });
        showSave('ok');
        etats.push(created);
        remplirEtatsEdition();
        renderBarreEtats();
        document.querySelector(`.etat-card[data-id="${created.id}"] .etat-nom-input`)?.select();
      } catch (err) { showSave('error'); console.error(err); }
    });
  }
}

// « +2 », « +1d6 », « 1d6+2 » → « +2 », « +1d6 », « +1d6+2 »
function formatBonusDegats(formule) {
  const f = String(formule ?? '').replace(/\s+/g, '');
  return /^[+-]/.test(f) ? f : '+' + f;
}

// « +1,5 m (Changement) + 3 m (Élan) » pour un champ chiffré des états actifs.
function detailEtatsChamp(champ, formatter) {
  return etats
    .filter(e => e.actif && Number(e[champ]))
    .map(e => `${formatter(Number(e[champ]))} (${e.nom})`)
    .join(', ');
}

// Résumé chiffré d'un état : « +2 CA · +1,5 m · +2 dégâts (armes de Force) ».
function resumeEtat(etat) {
  const morceaux = [];
  if (Number(etat.bonus_ca)) morceaux.push(fmt(Number(etat.bonus_ca)) + ' CA');
  if (Number(etat.bonus_vitesse_m)) {
    const v = Number(etat.bonus_vitesse_m);
    morceaux.push((v > 0 ? '+' : '') + fmtMetres(v));
  }
  const armesMorceaux = [];
  if (Number(etat.bonus_toucher)) armesMorceaux.push(fmt(Number(etat.bonus_toucher)) + ' toucher');
  if ((etat.bonus_degats ?? '').trim()) armesMorceaux.push(formatBonusDegats(etat.bonus_degats) + ' dégâts');
  if (armesMorceaux.length) {
    const cible = etat.armes_concernees && etat.armes_concernees !== 'toutes'
      ? ` (${ARMES_CONCERNEES[etat.armes_concernees].replace(/^A/, 'a')})` : '';
    morceaux.push(armesMorceaux.join(', ') + cible);
  }
  return morceaux.join(' · ');
}

function renderBarreEtats() {
  const barre = document.getElementById('etats-barre');
  const bascules = document.getElementById('etats-bascules');
  const bandeau = document.getElementById('etats-bandeau');
  if (!barre || !bascules || !bandeau) return;

  barre.hidden = !etats.length;
  bascules.innerHTML = '';
  etats.forEach(etat => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'etat-bascule mode-jeu-ok';
    btn.dataset.actif = etat.actif ? '1' : '0';
    btn.setAttribute('aria-pressed', etat.actif ? 'true' : 'false');
    btn.textContent = etat.nom || 'État';
    const cap = etat.capacite_id ? capacites.find(c => c.id === etat.capacite_id) : null;
    btn.title = [
      resumeEtat(etat),
      cap ? `Consomme « ${cap.nom} » à l'activation` : '',
      getMode() === 'jeu' ? '' : 'Passer en Mode Jeu pour activer',
    ].filter(Boolean).join('\n');
    btn.addEventListener('click', () => basculerEtat(etat));
    bascules.appendChild(btn);
  });

  // Bandeau : un rappel par état actif (chiffres appliqués + effets non chiffrés).
  bandeau.innerHTML = '';
  const actifs = etats.filter(e => e.actif);
  bandeau.hidden = !actifs.length;
  actifs.forEach(etat => {
    const ligne = document.createElement('div');
    ligne.className = 'etat-bandeau-ligne';
    const nom = document.createElement('strong');
    nom.textContent = etat.nom || 'État';
    ligne.appendChild(nom);
    const texte = [resumeEtat(etat), (etat.effets ?? '').trim()].filter(Boolean).join(' — ');
    if (texte) ligne.appendChild(document.createTextNode(' : ' + texte));
    bandeau.appendChild(ligne);
  });
}

// Recalcule tout ce que les états modifient.
function appliquerEtats() {
  renderBarreEtats();
  recalculerArmure();
  recalculerVitesses();
  recalculerArmes();
}

function scheduleEtatSave(etat, patch) {
  Object.assign(etat, patch);
  etatPendingPatch[etat.id] = { ...(etatPendingPatch[etat.id] || {}), ...patch };
  clearTimeout(etatSaveTimers[etat.id]);
  etatSaveTimers[etat.id] = setTimeout(async () => {
    const aEnvoyer = etatPendingPatch[etat.id];
    delete etatPendingPatch[etat.id];
    showSave('saving');
    try { await updateEtat(etat.id, aEnvoyer); showSave('ok'); }
    catch { showSave('error'); }
  }, DEBOUNCE_MS);
}

// Activation : si l'état est lié à une capacité, elle est consommée (une
// utilisation et ses PV temporaires) ; refus s'il n'en reste plus.
// La désactivation ne rend rien.
async function basculerEtat(etat) {
  if (getMode() !== 'jeu') return;

  if (!etat.actif && etat.capacite_id) {
    const cap = capacites.find(c => c.id === etat.capacite_id);
    if (cap) {
      const max = cap.max_utilisations ?? 0;
      if (max > 0) {
        if ((cap.utilisations_actuelles ?? 0) >= max) {
          await infoModal(`Plus d'utilisation de « ${cap.nom} » : l'état « ${etat.nom} » ne peut pas être activé avant un repos.`);
          return;
        }
        cap.utilisations_actuelles = (cap.utilisations_actuelles ?? 0) + 1;
        scheduleCapaciteSaveExterne(cap);
        remplirCapacites();
      }
      if (cap.pv_temporaires) appliquerPVTemporaires(cap.pv_temporaires);
    }
  }

  scheduleEtatSave(etat, { actif: !etat.actif });
  appliquerEtats();
}

// Repos court ou long : tous les états sont désactivés.
function desactiverEtats() {
  const actifs = etats.filter(e => e.actif);
  if (!actifs.length) return;
  actifs.forEach(e => scheduleEtatSave(e, { actif: false }));
  appliquerEtats();
}

// ── Édition des états (bloc 10, Mode Édition) ──
function remplirEtatsEdition() {
  const container = document.getElementById('etats-container');
  if (!container) return;
  container.innerHTML = '';
  if (!etats.length) {
    const empty = document.createElement('p');
    empty.className = 'capacites-empty';
    empty.textContent = 'Aucun état — Changement, Deux armes, Rage…';
    container.appendChild(empty);
    return;
  }
  etats.forEach(etat => container.appendChild(renderEtatCard(etat)));
}

function optionsCapacitesEtat(select, valeur) {
  select.innerHTML = '<option value="">— Aucune —</option>';
  capacites.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.nom || '(sans nom)';
    select.appendChild(opt);
  });
  select.value = valeur ?? '';
}

function renderEtatCard(etat) {
  const card = document.createElement('div');
  card.className = 'capacite-card etat-card';
  card.dataset.id = etat.id;
  card.innerHTML = `
    <div class="capacite-header">
      <div class="fiche-field capacite-nom-field">
        <label>Nom</label>
        <input type="text" class="etat-nom-input" placeholder="Changement" />
      </div>
      <div class="fiche-field etat-capacite-field" title="Capacité consommée à l'activation (une utilisation et ses PV temporaires)">
        <label>Capacité</label>
        <select class="etat-capacite-select"></select>
      </div>
      <button class="btn-structurel capacite-del-btn etat-del-btn" title="Supprimer cet état">✕</button>
    </div>
    <div class="etat-bonus-grid">
      <div class="fiche-field">
        <label>CA</label>
        <input type="number" class="etat-ca-input" placeholder="0" />
      </div>
      <div class="fiche-field">
        <label>Vitesse (m)</label>
        <input type="number" class="etat-vitesse-input" step="1.5" placeholder="0" />
      </div>
      <div class="fiche-field">
        <label>Toucher</label>
        <input type="number" class="etat-toucher-input" placeholder="0" />
      </div>
      <div class="fiche-field">
        <label>Dégâts</label>
        <input type="text" class="etat-degats-input" placeholder="+2 ou 1d6" />
      </div>
      <div class="fiche-field etat-armes-field">
        <label>Armes concernées</label>
        <select class="etat-armes-select">
          ${Object.entries(ARMES_CONCERNEES).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="fiche-field">
      <label>Effets non chiffrés (rappel affiché quand l'état est actif)</label>
      <textarea class="etat-effets-input" rows="2" placeholder="Avantage aux jets de Force, résistance contondant/perforant/tranchant…"></textarea>
    </div>
  `;

  const q = sel => card.querySelector(sel);
  q('.etat-nom-input').value = etat.nom ?? '';
  q('.etat-ca-input').value = Number(etat.bonus_ca) || '';
  q('.etat-vitesse-input').value = Number(etat.bonus_vitesse_m) || '';
  q('.etat-toucher-input').value = Number(etat.bonus_toucher) || '';
  q('.etat-degats-input').value = etat.bonus_degats ?? '';
  q('.etat-armes-select').value = etat.armes_concernees ?? 'toutes';
  q('.etat-effets-input').value = etat.effets ?? '';
  const capSelect = q('.etat-capacite-select');
  optionsCapacitesEtat(capSelect, etat.capacite_id);
  // Les capacités peuvent être renommées/ajoutées entre-temps : liste à jour à l'ouverture.
  capSelect.addEventListener('focus', () => optionsCapacitesEtat(capSelect, etat.capacite_id));

  const majEtat = (patch) => { scheduleEtatSave(etat, patch); appliquerEtats(); };
  const nombre = v => (v === '' ? 0 : Number(v) || 0);

  q('.etat-nom-input').addEventListener('input', e => majEtat({ nom: e.target.value.trim() || 'État' }));
  capSelect.addEventListener('change', e => majEtat({ capacite_id: e.target.value || null }));
  q('.etat-ca-input').addEventListener('input', e => majEtat({ bonus_ca: Math.trunc(nombre(e.target.value)) }));
  q('.etat-vitesse-input').addEventListener('input', e => majEtat({ bonus_vitesse_m: nombre(e.target.value) }));
  q('.etat-toucher-input').addEventListener('input', e => majEtat({ bonus_toucher: Math.trunc(nombre(e.target.value)) }));
  q('.etat-degats-input').addEventListener('input', e => majEtat({ bonus_degats: e.target.value.trim() || null }));
  q('.etat-armes-select').addEventListener('change', e => majEtat({ armes_concernees: e.target.value }));
  q('.etat-effets-input').addEventListener('input', e => majEtat({ effets: e.target.value.trim() ? e.target.value : null }));

  q('.etat-del-btn').addEventListener('click', async () => {
    const ok = await confirmModal(`Supprimer l'état « ${etat.nom} » ?`);
    if (!ok) return;
    try {
      clearTimeout(etatSaveTimers[etat.id]);
      delete etatPendingPatch[etat.id];
      showSave('saving');
      await deleteEtat(etat.id);
      showSave('ok');
      etats = etats.filter(e => e.id !== etat.id);
      remplirEtatsEdition();
      appliquerEtats();
    } catch (err) { showSave('error'); console.error(err); }
  });

  return card;
}

// ── Compagnons & créatures (canon occulte, familier, monture…) ─────────────────
// Sous-bloc du bloc 10. Tout est modifiable en Mode Édition ; en Mode Jeu, les
// PV actuels (− / + ou saisie directe), les attaques et la description restent
// modifiables. pv_actuel NULL = PV au maximum.
function remplirCompagnons() {
  renderCompagnons();

  const btnAdd = document.getElementById('btn-add-compagnon');
  if (btnAdd && !btnAdd.dataset.bound) {
    btnAdd.dataset.bound = '1';
    btnAdd.addEventListener('click', async () => {
      const ordre = compagnons.reduce((m, c) => Math.max(m, c.ordre ?? 0), -1) + 1;
      try {
        showSave('saving');
        const created = await addCompagnon({ personnage_id: perso.id, nom: 'Nouveau compagnon', ordre });
        showSave('ok');
        compagnons.push(created);
        renderCompagnons();
        document.querySelector(`.compagnon-card[data-id="${created.id}"] .compagnon-nom-input`)?.select();
      } catch (err) {
        showSave('error');
        console.error(err);
        await infoModal("Impossible d'ajouter le compagnon : la table « compagnons » n'existe peut-être pas encore sur cette base.");
      }
    });
  }
}

function renderCompagnons() {
  const container = document.getElementById('compagnons-container');
  if (!container) return;
  document.getElementById('compagnons-section')?.classList.toggle('vide', !compagnons.length);
  container.innerHTML = '';
  if (!compagnons.length) {
    const empty = document.createElement('p');
    empty.className = 'capacites-empty';
    empty.textContent = 'Aucun compagnon — canon occulte, familier, monture…';
    container.appendChild(empty);
    return;
  }
  compagnons.forEach(c => container.appendChild(renderCompagnonCard(c)));
}

function scheduleCompagnonSave(comp, patch) {
  Object.assign(comp, patch);
  compagnonPendingPatch[comp.id] = { ...(compagnonPendingPatch[comp.id] || {}), ...patch };
  clearTimeout(compagnonSaveTimers[comp.id]);
  compagnonSaveTimers[comp.id] = setTimeout(async () => {
    const aEnvoyer = compagnonPendingPatch[comp.id];
    delete compagnonPendingPatch[comp.id];
    showSave('saving');
    try { await updateCompagnon(comp.id, aEnvoyer); showSave('ok'); }
    catch (err) { showSave('error'); console.error(err); }
  }, DEBOUNCE_MS);
}

// PV affichés : pv_actuel, ou le maximum si les PV n'ont pas encore été entamés.
function pvCompagnon(comp) {
  return comp.pv_actuel ?? comp.pv_max ?? null;
}

function renderCompagnonCard(comp) {
  const card = document.createElement('div');
  card.className = 'capacite-card compagnon-card';
  card.dataset.id = comp.id;
  card.innerHTML = `
    <div class="capacite-header">
      <div class="fiche-field capacite-nom-field">
        <label>Nom</label>
        <input type="text" class="compagnon-nom-input" placeholder="Canon occulte" />
      </div>
      <button class="btn-structurel capacite-del-btn compagnon-del-btn" title="Supprimer ce compagnon">✕</button>
    </div>
    <div class="compagnon-stats-grid">
      <div class="fiche-field compagnon-ca-field">
        <label>CA</label>
        <input type="number" class="compagnon-ca-input" placeholder="—" />
      </div>
      <div class="fiche-field compagnon-vitesse-field">
        <label>Vitesse (m)</label>
        <input type="number" class="compagnon-vitesse-input" step="1.5" min="0" placeholder="—" />
        <span class="compagnon-vitesse-val jeu-only"></span>
      </div>
      <div class="fiche-field compagnon-pv-field">
        <label>PV</label>
        <div class="compagnon-pv-row">
          <button type="button" class="compagnon-pv-btn mode-jeu-ok" data-delta="-1" title="Perdre 1 PV">−</button>
          <input type="number" class="compagnon-pv-input mode-jeu-ok" min="0" placeholder="—" title="PV actuels" />
          <span class="compagnon-pv-sep">/</span>
          <input type="number" class="compagnon-pvmax-input" min="0" placeholder="max" title="PV maximum" />
          <button type="button" class="compagnon-pv-btn mode-jeu-ok" data-delta="1" title="Récupérer 1 PV">+</button>
        </div>
      </div>
    </div>
    <div class="fiche-field compagnon-attaques-field">
      <label>Attaques</label>
      <textarea class="compagnon-attaques-input mode-jeu-ok" rows="3" placeholder="Lance-flammes : 1d8 feu, cône de 4,5 m (JdS Dex)…"></textarea>
    </div>
    <div class="fiche-field compagnon-description-field">
      <label>Description</label>
      <textarea class="compagnon-description-input mode-jeu-ok" rows="2" placeholder="Créé avec des outils de menuisier ; dure 1 heure…"></textarea>
    </div>
  `;

  const q = sel => card.querySelector(sel);
  const nomInput = q('.compagnon-nom-input');
  const caInput = q('.compagnon-ca-input');
  const vitesseInput = q('.compagnon-vitesse-input');
  const pvInput = q('.compagnon-pv-input');
  const pvMaxInput = q('.compagnon-pvmax-input');
  const attaquesInput = q('.compagnon-attaques-input');
  const descriptionInput = q('.compagnon-description-input');

  nomInput.value = comp.nom ?? '';
  caInput.value = comp.ca ?? '';
  vitesseInput.value = comp.vitesse_m ?? '';
  pvMaxInput.value = comp.pv_max ?? '';
  attaquesInput.value = comp.attaques ?? '';
  descriptionInput.value = comp.description ?? '';

  // Rafraîchit ce qui dépend des valeurs (sans toucher au champ en cours de saisie).
  const majAffichage = () => {
    const pv = pvCompagnon(comp);
    if (document.activeElement !== pvInput) pvInput.value = pv ?? '';
    const max = comp.pv_max;
    card.dataset.pv = pv == null ? '' : pv <= 0 ? 'ko' : (max && pv <= max / 2) ? 'blesse' : 'ok';
    q('.compagnon-vitesse-val').textContent = comp.vitesse_m != null ? fmtMetres(comp.vitesse_m) : '';
    q('.compagnon-ca-field').classList.toggle('vide', comp.ca == null);
    q('.compagnon-vitesse-field').classList.toggle('vide', comp.vitesse_m == null);
    q('.compagnon-pv-field').classList.toggle('vide', pv == null && max == null);
    q('.compagnon-pvmax-input').classList.toggle('vide', max == null);
    q('.compagnon-attaques-field').classList.toggle('vide', !(comp.attaques ?? '').trim());
    q('.compagnon-description-field').classList.toggle('vide', !(comp.description ?? '').trim());
  };
  majAffichage();

  const entierOuNull = v => (v === '' ? null : Math.trunc(Number(v)) || 0);
  const borner = pv => {
    let v = Math.max(0, pv);
    if (comp.pv_max != null) v = Math.min(v, comp.pv_max);
    return v;
  };
  const maj = patch => { scheduleCompagnonSave(comp, patch); majAffichage(); };

  nomInput.addEventListener('input', e => maj({ nom: e.target.value.trim() || 'Compagnon' }));
  caInput.addEventListener('input', e => maj({ ca: entierOuNull(e.target.value) }));
  vitesseInput.addEventListener('input', e => maj({ vitesse_m: e.target.value === '' ? null : Number(e.target.value) || 0 }));
  pvMaxInput.addEventListener('input', e => {
    const max = entierOuNull(e.target.value);
    const patch = { pv_max: max };
    // Les PV actuels ne dépassent pas le nouveau maximum.
    if (max != null && comp.pv_actuel != null && comp.pv_actuel > max) patch.pv_actuel = max;
    maj(patch);
  });
  pvInput.addEventListener('input', e => {
    const v = entierOuNull(e.target.value);
    maj({ pv_actuel: v == null ? null : borner(v) });
  });
  pvInput.addEventListener('change', () => { pvInput.value = pvCompagnon(comp) ?? ''; });
  card.querySelectorAll('.compagnon-pv-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const actuel = pvCompagnon(comp) ?? 0;
      maj({ pv_actuel: borner(actuel + Number(btn.dataset.delta)) });
      pvInput.value = pvCompagnon(comp) ?? '';
    });
  });
  attaquesInput.addEventListener('input', e => maj({ attaques: e.target.value.trim() ? e.target.value : null }));
  descriptionInput.addEventListener('input', e => maj({ description: e.target.value.trim() ? e.target.value : null }));

  q('.compagnon-del-btn').addEventListener('click', async () => {
    const ok = await confirmModal(`Supprimer le compagnon « ${comp.nom} » ?`);
    if (!ok) return;
    try {
      clearTimeout(compagnonSaveTimers[comp.id]);
      delete compagnonPendingPatch[comp.id];
      showSave('saving');
      await deleteCompagnon(comp.id);
      showSave('ok');
      compagnons = compagnons.filter(c => c.id !== comp.id);
      renderCompagnons();
    } catch (err) { showSave('error'); console.error(err); }
  });

  return card;
}

// ── Bloc 4 : Armure ────────────────────────────────────────────────────────────
// L'armure et le bouclier portés sont des objets de l'équipement (tag « Armure »,
// equipe = true). Sans armure portée, une « saisie manuelle » reste possible
// (perso.type_armure et bonus_armure) : armure naturelle, armure du mage…
function champsArmure(source) {
  return {
    armure_type: source.armure_type || ARMURE_PAR_DEFAUT.armure_type,
    armure_ca: source.armure_ca ?? (source.armure_type === 'bouclier' ? 2 : ARMURE_PAR_DEFAUT.armure_ca),
    armure_bonus: source.armure_bonus ?? 0,
  };
}

// 'bouclier' ou 'armure' : un seul objet porté par emplacement.
function emplacementArmure(item) {
  return item.armure_type === 'bouclier' ? 'bouclier' : 'armure';
}

function objetsArmure(emplacement) {
  return equipement
    .filter(o => tagSpecifique(o.id, 'armure') && emplacementArmure(o) === emplacement)
    .sort(COMPARATEURS_EQUIPEMENT['nom-asc']);
}

function objetPorte(emplacement) {
  return objetsArmure(emplacement).find(o => o.equipe);
}

function valeurArmure(item) {
  const { armure_ca, armure_bonus } = champsArmure(item);
  return armure_ca + armure_bonus;
}

// Sans cela, retirer l'armure portée ferait réapparaître l'ancienne saisie manuelle.
function oublierArmureManuelle() {
  if ((perso.type_armure ?? 'sans') !== 'sans') schedulePersoSave({ type_armure: 'sans', bonus_armure: 0 });
}

// Porte cet objet à la place de l'actuel ; item = null : plus rien à cet emplacement.
async function porterObjet(item, emplacement) {
  try {
    showSave('saving');
    for (const o of objetsArmure(emplacement)) {
      if (!o.equipe || o === item) continue;
      await updateEquipement(o.id, { equipe: false });
      o.equipe = false;
    }
    if (item && !item.equipe) {
      await updateEquipement(item.id, { equipe: true });
      item.equipe = true;
    }
    showSave('ok');
    if (emplacement === 'armure') oublierArmureManuelle();
    else if (item) decocherBonusBouclier();
  } catch (err) { showSave('error'); console.error(err); }
  document.querySelectorAll('.equipement-card').forEach(c => {
    const o = equipement.find(x => x.id === c.dataset.id);
    const cb = c.querySelector('.arme-equiper-cb');
    if (o && cb) cb.checked = !!o.equipe;
  });
  remplirArmurePortee();
  remplirArmes(); // un objet peut être à la fois arme et armure
}

// Le bouclier porté remplace la ligne « Bouclier » des bonus optionnels.
function decocherBonusBouclier() {
  const estBouclier = l => l.actif && normaliserNom(l.nom).trim() === 'bouclier';
  if (!lignesBonusCA().some(estBouclier)) return;
  enregistrerBonusCA(lignesBonusCA().map(l => (estBouclier(l) ? { ...l, actif: false } : l)));
  renderBonusCA();
}

// Listes « Armure équipée » et « Bouclier équipé », puis recalcul de la CA.
function remplirArmurePortee() {
  const porte = objetPorte('armure');
  const manuelle = !porte && (perso.type_armure ?? 'sans') !== 'sans';
  const option = o => new Option(`${o.nom || 'Objet sans nom'} (${valeurArmure(o)})`, o.id);

  const armureSelect = document.getElementById('armure-portee');
  if (armureSelect) {
    armureSelect.replaceChildren(
      new Option('Sans armure (10 + Dex)', ''),
      ...objetsArmure('armure').map(option),
      new Option('Saisie manuelle (armure naturelle, sort…)', 'manuelle'),
    );
    armureSelect.value = porte?.id ?? (manuelle ? 'manuelle' : '');
  }
  const bouclierSelect = document.getElementById('bouclier-porte');
  if (bouclierSelect) {
    bouclierSelect.replaceChildren(new Option('Aucun', ''),
      ...objetsArmure('bouclier').map(o => new Option(`${o.nom || 'Objet sans nom'} (${fmt(valeurArmure(o))})`, o.id)));
    bouclierSelect.value = objetPorte('bouclier')?.id ?? '';
  }

  const zoneManuelle = document.getElementById('armure-manuelle');
  if (zoneManuelle) zoneManuelle.hidden = !manuelle;
  if (manuelle) {
    document.getElementById('armure-type').value = perso.type_armure;
    // Pas de réécriture du champ en cours de saisie.
    const bonusEl = document.getElementById('armure-bonus_armure');
    if (document.activeElement !== bonusEl) bonusEl.value = perso.bonus_armure ?? 0;
  }
  recalculerArmure();
}

function remplirArmure() {
  if (!perso) return;

  document.getElementById('armure-portee')?.addEventListener('change', async e => {
    const choix = e.target.value;
    await porterObjet(equipement.find(o => o.id === choix) ?? null, 'armure');
    if (choix === 'manuelle') {
      schedulePersoSave({ type_armure: 'legere', bonus_armure: 11 });
      remplirArmurePortee();
    }
  });
  document.getElementById('bouclier-porte')?.addEventListener('change', e => {
    porterObjet(equipement.find(o => o.id === e.target.value) ?? null, 'bouclier');
  });

  const typeArmure = document.getElementById('armure-type');
  if (typeArmure) {
    typeArmure.addEventListener('change', () => {
      schedulePersoSave({ type_armure: typeArmure.value });
      recalculerArmure();
    });
  }

  const bonusArmureEl = document.getElementById('armure-bonus_armure');
  if (bonusArmureEl) {
    bonusArmureEl.addEventListener('input', () => {
      schedulePersoSave({ bonus_armure: Number(bonusArmureEl.value) || 0 });
      recalculerArmure();
    });
  }

  renderBonusCA();
  document.getElementById('btn-add-ca-bonus')?.addEventListener('click', () => {
    enregistrerBonusCA([...lignesBonusCA(), { nom: '', bonus: 1, actif: false }]);
    renderBonusCA();
    const noms = document.querySelectorAll('#ca-bonus-container .ca-bonus-nom');
    noms[noms.length - 1]?.focus();
  });

  remplirArmurePortee();
}

// Bonus de CA optionnels : [{ nom, bonus, actif }, …] dans personnages.bonus_ca_optionnels
function lignesBonusCA() {
  return Array.isArray(perso?.bonus_ca_optionnels) ? perso.bonus_ca_optionnels : [];
}

function enregistrerBonusCA(lignes) {
  schedulePersoSave({ bonus_ca_optionnels: lignes.map(l => ({ ...l })) });
  recalculerArmure();
}

function renderBonusCA() {
  const container = document.getElementById('ca-bonus-container');
  if (!container) return;
  container.innerHTML = '';
  const lignes = lignesBonusCA();
  lignes.forEach((ligne, i) => {
    const row = document.createElement('div');
    row.className = 'ca-bonus-row';
    row.classList.toggle('actif', !!ligne.actif);
    row.innerHTML = `
      <input type="text" class="ca-bonus-nom edition-only" placeholder="Bouclier, Combat à deux armes…" />
      <span class="ca-bonus-nom-texte jeu-only"></span>
      <input type="number" class="ca-bonus-val" title="Bonus à la CA" />
      <input type="checkbox" class="case-maitrise ca-bonus-cb" title="Ajouter ce bonus à la CA" />
      <button type="button" class="btn-structurel capacite-del-btn ca-bonus-del" title="Supprimer ce bonus">✕</button>`;
    const nom = row.querySelector('.ca-bonus-nom');
    const val = row.querySelector('.ca-bonus-val');
    const cb = row.querySelector('.ca-bonus-cb');
    const nomTexte = row.querySelector('.ca-bonus-nom-texte');
    nom.value = ligne.nom ?? '';
    nomTexte.textContent = ligne.nom || 'Bonus';
    val.value = ligne.bonus ?? 0;
    cb.checked = !!ligne.actif;

    const maj = patch => {
      const copie = lignesBonusCA().map(l => ({ ...l }));
      Object.assign(copie[i], patch);
      enregistrerBonusCA(copie);
    };
    nom.addEventListener('input', () => {
      nomTexte.textContent = nom.value || 'Bonus';
      maj({ nom: nom.value });
    });
    val.addEventListener('input', () => maj({ bonus: Math.trunc(Number(val.value) || 0) }));
    cb.addEventListener('change', () => {
      row.classList.toggle('actif', cb.checked);
      maj({ actif: cb.checked });
    });
    // En Mode Jeu, toute la ligne bascule la case (les champs y sont figés).
    row.addEventListener('click', e => {
      if (getMode() !== 'jeu' || e.target === cb) return;
      cb.checked = !cb.checked;
      cb.dispatchEvent(new Event('change'));
    });
    row.querySelector('.ca-bonus-del').addEventListener('click', async () => {
      const nomActuel = lignesBonusCA()[i]?.nom;
      const libelle = nomActuel ? `le bonus « ${nomActuel} »` : 'ce bonus';
      if (!(await confirmModal(`Supprimer ${libelle} ?`))) return;
      enregistrerBonusCA(lignesBonusCA().filter((_, j) => j !== i));
      renderBonusCA();
    });
    container.appendChild(row);
  });
}

function recalculerArmure() {
  if (!perso || !carac) return;
  const armure = objetPorte('armure');
  const bouclier = objetPorte('bouclier');
  const typeArmure = armure ? champsArmure(armure).armure_type : perso.type_armure ?? 'sans';
  const bonusArmure = armure ? valeurArmure(armure) : perso.bonus_armure ?? 0;
  const bonusBouclier = bouclier ? valeurArmure(bouclier) : 0;
  const modDex = modificateur(carac.dexterite ?? 10);
  const bonusOptionnels = sommeBonusCA(lignesBonusCA());
  const bonusEtats = sommeEtats(etats, 'bonus_ca');
  const ca = caCalculee(typeArmure, bonusArmure, modDex, bonusOptionnels + bonusBouclier) + bonusEtats;
  const el = document.getElementById('ca-totale');
  if (el) {
    el.textContent = ca;
    el.title = detailArmureCA(typeArmure, bonusArmure, modDex, ca, armure, bouclier);
    el.classList.toggle('modifie-par-etat', bonusEtats !== 0);
  }
}

// Détail du calcul de la CA totale, affiché en info-bulle
function detailArmureCA(typeArmure, bonusArmure, modDex, total, armure, bouclier) {
  const lignes = [];
  const nomArmure = armure?.nom ? ` (${armure.nom})` : '';
  switch (typeArmure) {
    case 'legere':
      lignes.push(`Armure légère${nomArmure} : ${bonusArmure}`);
      lignes.push(`Modificateur de Dextérité : ${fmt(modDex)}`);
      break;
    case 'intermediaire':
      lignes.push(`Armure intermédiaire${nomArmure} : ${bonusArmure}`);
      lignes.push(`Modificateur de Dextérité (max +2) : ${fmt(Math.min(modDex, 2))}`);
      break;
    case 'lourde':
      lignes.push(`Armure lourde${nomArmure} : ${bonusArmure}`);
      break;
    default:
      lignes.push(`Sans armure : 10`);
      lignes.push(`Modificateur de Dextérité : ${fmt(modDex)}`);
  }
  if (bouclier) lignes.push(`${bouclier.nom || 'Bouclier'} : ${fmt(valeurArmure(bouclier))}`);
  lignesBonusCA().filter(l => l.actif && Number(l.bonus)).forEach(l => {
    lignes.push(`${l.nom || 'Bonus'} : ${fmt(Number(l.bonus))}`);
  });
  etats.filter(e => e.actif && Number(e.bonus_ca)).forEach(e => {
    lignes.push(`État « ${e.nom} » : ${fmt(Number(e.bonus_ca))}`);
  });
  lignes.push(`Total : ${total}`);
  return lignes.join('\n');
}

// ── Bloc 5 : Points de Vie ─────────────────────────────────────────────────────
// Une seule quantité pour les deux sens : c'est le bouton (− ou +) qui décide.
function brancherQuantite(inputId, moinsId, plusId, { retirer, ajouter }) {
  const PAR_DEFAUT = '1';
  const input = document.getElementById(inputId);
  if (!input) return;
  input.addEventListener('focus', () => { input.value = ''; });
  input.addEventListener('blur', () => { if (input.value === '') input.value = PAR_DEFAUT; });
  const brancher = (btnId, appliquer) => {
    document.getElementById(btnId)?.addEventListener('click', () => {
      const quantite = Math.max(0, Number(input.value) || 0);
      input.value = PAR_DEFAUT;
      if (quantite) appliquer(quantite);
    });
  };
  brancher(moinsId, retirer);
  brancher(plusId, ajouter);
}

// Clic sur la n-ième case d'une barre : amène la valeur à n.
function brancherClicBarre(blocsId, changer) {
  const blocs = document.getElementById(blocsId);
  blocs?.addEventListener('click', e => {
    const bloc = e.target.closest('.pv-bar-bloc');
    if (bloc) changer([...blocs.children].indexOf(bloc) + 1);
  });
}

function remplirPV() {
  if (!perso) return;

  const pvActuelEl = document.getElementById('pv-actuel');
  const pvTempEl   = document.getElementById('pv-temporaires');

  const lirePV     = () => Number(pvActuelEl?.value) || 0;
  const lirePVTemp = () => Number(pvTempEl?.value) || 0;
  const lirePVMax  = () => Number(document.getElementById('pv-max')?.textContent) || 0;

  const enregistrerPV = nouveauxPV => {
    const patch = { pv_actuel: nouveauxPV };
    const tombeAZero = nouveauxPV <= 0 && (perso.pv_actuel ?? 0) > 0;
    if (tombeAZero) { patch.jds_succes = 0; patch.jds_echecs = 0; }
    schedulePersoSave(patch);
    if (tombeAZero) remplirJDSMort();
    recalculerPVBar();
  };
  const changerPV = nouveauxPV => {
    if (pvActuelEl) pvActuelEl.value = nouveauxPV;
    enregistrerPV(nouveauxPV);
  };
  const enregistrerPVTemp = valeur => {
    schedulePersoSave({ pv_temporaires: valeur });
    recalculerPVTempBar();
  };
  const changerPVTemp = valeur => {
    if (pvTempEl) pvTempEl.value = valeur;
    enregistrerPVTemp(valeur);
  };

  if (pvActuelEl) {
    pvActuelEl.value = perso.pv_actuel ?? 0;
    pvActuelEl.addEventListener('input', () => enregistrerPV(lirePV()));
  }
  if (pvTempEl) {
    pvTempEl.value = perso.pv_temporaires ?? 0;
    pvTempEl.addEventListener('input', () => enregistrerPVTemp(Math.max(0, lirePVTemp())));
  }
  recalculerPVTempBar();

  brancherQuantite('pv-sd-input', 'btn-pv-degat', 'btn-pv-soin', {
    retirer: q => changerPV(Math.max(0, lirePV() - q)),
    ajouter: q => changerPV(Math.min(lirePVMax(), lirePV() + q)),
  });
  brancherQuantite('pv-temp-sd-input', 'btn-pv-temp-moins', 'btn-pv-temp-plus', {
    retirer: q => changerPVTemp(Math.max(0, lirePVTemp() - q)),
    ajouter: q => changerPVTemp(lirePVTemp() + q),
  });

  brancherClicBarre('pv-bar-blocks', changerPV);
  brancherClicBarre('pv-temp-blocks', changerPVTemp);

  const typeDeSel = document.getElementById('pv-type-de');
  if (typeDeSel) {
    typeDeSel.value = perso.type_de_vie ?? 'd8';
    typeDeSel.addEventListener('change', () => {
      schedulePersoSave({ type_de_vie: typeDeSel.value });
      remplirPVNiveaux();
      recalculerPVMax();
    });
  }

  remplirDesDeVie();
  remplirJDSMort();

  // Jet de sauvegarde contre la mort (Mode Jeu uniquement)
  document.getElementById('btn-jds-jet')?.addEventListener('click', () => {
    if (getMode() !== 'jeu') return;
    const d20 = lancerJetMort('Jet de sauvegarde contre la mort');
    if (d20 === 20) {
      // Critique : stabilisation immédiate avec 1 PV
      const pvActuelEl = document.getElementById('pv-actuel');
      if (pvActuelEl) pvActuelEl.value = 1;
      schedulePersoSave({ jds_succes: 0, jds_echecs: 0, pv_actuel: 1 });
      remplirJDSMort();
      recalculerPVBar();
    } else if (d20 === 1) {
      // Échec critique : 2 échecs d'un coup
      schedulePersoSave({ jds_echecs: Math.min(3, (perso.jds_echecs ?? 0) + 2) });
      remplirJDSMort();
    } else if (d20 >= 10) {
      schedulePersoSave({ jds_succes: Math.min(3, (perso.jds_succes ?? 0) + 1) });
      remplirJDSMort();
    } else {
      schedulePersoSave({ jds_echecs: Math.min(3, (perso.jds_echecs ?? 0) + 1) });
      remplirJDSMort();
    }
  });

  remplirPVNiveaux();
  recalculerPVMax();

  // Bonus PV par niveau : appliqué à chaque niveau (cases de la grille et PV max).
  const bonusPvEl = document.getElementById('pv-bonus_pv_par_niveau');
  if (bonusPvEl) {
    bonusPvEl.value = Number(perso.bonus_pv_par_niveau) || '';
    bonusPvEl.addEventListener('input', () => {
      schedulePersoSave({ bonus_pv_par_niveau: Math.trunc(Number(bonusPvEl.value) || 0) });
      remplirPVNiveaux();
      recalculerPVMax();
    });
  }

  // Repos court : ouvre le panneau interactif
  document.getElementById('btn-repos-court')?.addEventListener('click', () => {
    toggleReposPanel();
  });

  // Repos long : PV max, récupère la moitié des dés de vie, réinitialise JDS et emplacements de sorts
  document.getElementById('btn-repos-long')?.addEventListener('click', () => {
    const niveau   = perso.niveau ?? 1;
    const recup    = Math.max(1, Math.floor(niveau / 2));
    const nouveauxDepenses = Math.max(0, (perso.des_de_vie_depenses ?? 0) - recup);
    const pvMaxVal = perso.pv_max ?? 0;
    pvActuelEl.value = pvMaxVal;
    if (pvTempEl) pvTempEl.value = 0;
    const patch = {
      pv_actuel: pvMaxVal,
      pv_temporaires: 0,
      des_de_vie_depenses: nouveauxDepenses,
      jds_succes: 0,
      jds_echecs: 0,
    };
    schedulePersoSave(patch);
    remplirDesDeVie();
    remplirJDSMort();
    recalculerPVBar();
    recalculerPVTempBar();
    resetCapacitesRepos(['court', 'long', 'aube']);
    resetSortsInnesRepos(['court', 'long', 'aube']);
    libererEmplacementsSorts();
    desactiverEtats();
  });
}

function recalculerPVMax() {
  if (!perso || !carac) return;
  const modCon  = modificateur(carac.constitution ?? 10);
  const faces   = parseInt((perso.type_de_vie ?? 'd8').replace('d', ''), 10);
  const niveau  = perso.niveau ?? 1;
  const rolls   = Array.isArray(perso.pv_niveaux_roules) ? perso.pv_niveaux_roules : [];
  const moyenne = Math.floor(faces / 2) + 1;

  const bonusNiv = Number(perso.bonus_pv_par_niveau) || 0;

  let total = 0;
  for (let i = 0; i < niveau; i++) {
    let pvCeNiveau;
    if (i === 0) {
      pvCeNiveau = pvParNiveau(faces, modCon, bonusNiv);
    } else {
      const roll = rolls[i];
      const val  = (roll != null && roll > 0) ? roll : moyenne;
      pvCeNiveau = pvParNiveau(val, modCon, bonusNiv);
    }
    total += pvCeNiveau;
    const totalEl = document.getElementById('pv-niveau-total-' + i);
    if (totalEl) {
      const roll = rolls[i];
      const estimated = i > 0 && (roll == null || roll <= 0);
      totalEl.textContent = (estimated ? '~' : '') + fmt(pvCeNiveau) + ' PV';
    }
  }

  const el = document.getElementById('pv-max');
  if (el) {
    el.textContent = total;
    el.title = bonusNiv ? `Dont ${fmt(bonusNiv)} PV par niveau × ${niveau} = ${fmt(bonusNiv * niveau)}` : '';
  }
  if (total !== perso.pv_max) {
    schedulePersoSave({ pv_max: total });
  }
  recalculerPVBar();
}

function remplirPVNiveaux() {
  const container = document.getElementById('pv-niveaux-grid');
  if (!container || !perso) return;
  const niveau  = perso.niveau ?? 1;
  const faces   = parseInt((perso.type_de_vie ?? 'd8').replace('d', ''), 10);
  const rolls   = Array.isArray(perso.pv_niveaux_roules) ? perso.pv_niveaux_roules : [];
  const modCon  = carac ? modificateur(carac.constitution ?? 10) : 0;
  const moyenne = Math.floor(faces / 2) + 1;
  const bonusNiv = Number(perso.bonus_pv_par_niveau) || 0;
  container.innerHTML = '';

  for (let i = 0; i < niveau; i++) {
    const cell = document.createElement('div');
    cell.className = 'pv-niveau-cell';

    const label = document.createElement('div');
    label.className = 'pv-niveau-label';
    label.textContent = 'Niv. ' + (i + 1);

    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'pv-niveau-input';
    input.min = 1;
    input.max = faces;

    if (i === 0) {
      input.value = faces;
      input.readOnly = true;
    } else {
      const stored = rolls[i];
      if (stored != null && stored > 0) input.value = stored;
      else input.placeholder = moyenne;
      input.addEventListener('input', () => {
        const val = Number(input.value);
        const newRolls = Array.isArray(perso.pv_niveaux_roules) ? [...perso.pv_niveaux_roules] : [];
        newRolls[i] = (val >= 1 && val <= faces) ? val : null;
        schedulePersoSave({ pv_niveaux_roules: newRolls });
        recalculerPVMax();
      });
    }

    const pvCeNiveau = i === 0
      ? pvParNiveau(faces, modCon, bonusNiv)
      : (() => {
          const roll = rolls[i];
          const val  = (roll != null && roll > 0) ? roll : moyenne;
          return pvParNiveau(val, modCon, bonusNiv);
        })();
    const estimated = i > 0 && (rolls[i] == null || rolls[i] <= 0);

    const totalEl = document.createElement('div');
    totalEl.className = 'pv-niveau-total';
    totalEl.id = 'pv-niveau-total-' + i;
    totalEl.textContent = (estimated ? '~' : '') + fmt(pvCeNiveau) + ' PV';

    cell.appendChild(label);
    cell.appendChild(input);
    cell.appendChild(totalEl);
    container.appendChild(cell);
  }
}

// Nombre de blocs affichés dans la barre de PV : un bloc par point de vie max
function nbBlocsPV(pvMaxVal) {
  return Math.max(1, Math.round(pvMaxVal || 1));
}

// Une case par point, remplie jusqu'à la valeur.
function dessinerBarre(blocs, total, valeur) {
  blocs.style.gridTemplateColumns = `repeat(${Math.min(total, 10)}, 1fr)`;
  if (blocs.childElementCount !== total) {
    blocs.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const bloc = document.createElement('div');
      bloc.className = 'pv-bar-bloc';
      bloc.title = `Passer à ${i + 1} PV`;
      const fill = document.createElement('div');
      fill.className = 'pv-bar-bloc-fill';
      bloc.appendChild(fill);
      blocs.appendChild(bloc);
    }
  }
  [...blocs.children].forEach((bloc, i) => {
    bloc.firstElementChild.style.width = (i < valeur ? 100 : 0) + '%';
  });
}

// Les PV temporaires n'ont pas de maximum : la barre compte 10 cases, puis
// s'agrandit par dizaines (100 cases au plus).
function recalculerPVTempBar() {
  const blocs = document.getElementById('pv-temp-blocks');
  if (!blocs) return;
  const valeur = Number(document.getElementById('pv-temporaires')?.value) || 0;
  const total  = Math.min(100, Math.max(10, Math.ceil(valeur / 10) * 10));
  dessinerBarre(blocs, total, valeur);
}

function recalculerPVBar() {
  const pvActuel = Number(document.getElementById('pv-actuel')?.value) || 0;
  const pvMaxVal = Number(document.getElementById('pv-max')?.textContent) || 1;
  const pct   = Math.max(0, Math.min(100, (pvActuel / pvMaxVal) * 100));
  const etat  = pct > 50 ? 'bon' : pct > 25 ? 'moyen' : 'critique';
  const blocs = document.getElementById('pv-bar-blocks');
  if (!blocs) return;
  blocs.dataset.state = etat;
  dessinerBarre(blocs, nbBlocsPV(pvMaxVal), pvActuel);

  document.getElementById('jds-mort-section')?.classList.toggle('visible', pvActuel <= 0);
}

function remplirDesDeVie() {
  const container = document.getElementById('des-de-vie');
  if (!container || !perso) return;
  const niveau      = perso.niveau ?? 1;
  const depenses    = perso.des_de_vie_depenses ?? 0;
  const disponibles = Math.max(0, niveau - depenses);

  const countEl = document.getElementById('ddv-count');
  if (countEl) countEl.textContent = `${disponibles} / ${niveau}`;

  container.innerHTML = '';
  for (let i = 0; i < niveau; i++) {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = i < depenses;
    cb.title = cb.checked ? 'Dé dépensé' : 'Dé disponible';
    cb.addEventListener('change', () => {
      const total = container.querySelectorAll('input:checked').length;
      schedulePersoSave({ des_de_vie_depenses: total });
      const disp = Math.max(0, niveau - total);
      if (countEl) countEl.textContent = `${disp} / ${niveau}`;
    });
    container.appendChild(cb);
  }
}

function toggleReposPanel() {
  const panel = document.getElementById('repos-panel');
  if (!panel) return;
  reposPanelOpen = !reposPanelOpen;
  if (reposPanelOpen) {
    const disponibles = Math.max(0, (perso?.niveau ?? 1) - (perso?.des_de_vie_depenses ?? 0));
    reposDiceCount = Math.max(1, Math.min(reposDiceCount, disponibles || 1));
    reposRolls = [];
    renderReposPanel();
    panel.removeAttribute('hidden');
  } else {
    reposRolls = [];
    panel.setAttribute('hidden', '');
  }
}

function renderReposPanel() {
  const panel = document.getElementById('repos-panel');
  if (!panel || !perso) return;

  const niveau     = perso.niveau ?? 1;
  const depenses   = perso.des_de_vie_depenses ?? 0;
  const disponibles = Math.max(0, niveau - depenses);
  const faces      = parseInt((perso.type_de_vie ?? 'd8').replace('d', ''), 10);
  const modCon     = carac ? modificateur(carac.constitution ?? 10) : 0;

  if (reposDiceCount > disponibles) reposDiceCount = Math.max(1, disponibles);

  const hasRolled  = reposRolls.length > 0;
  const totalGain  = hasRolled ? reposRolls.reduce((s, r) => s + r.gain, 0) : 0;

  let confirmerLabel;
  if (reposMode === 'auto') {
    confirmerLabel = hasRolled ? `Appliquer (+${totalGain} PV)` : 'Lancer les dés';
  } else {
    confirmerLabel = `Confirmer — ${reposDiceCount} dé${reposDiceCount > 1 ? 's' : ''} dépensé${reposDiceCount > 1 ? 's' : ''}`;
  }

  const modStr = modCon >= 0 ? `+${modCon}` : `${modCon}`;

  panel.innerHTML = `
    <div class="repos-panel-title">Repos Court</div>
    ${disponibles > 0 ? `
      <div class="repos-panel-info">${disponibles} dé${disponibles > 1 ? 's' : ''} disponible${disponibles > 1 ? 's' : ''} sur ${niveau} (${perso.type_de_vie ?? 'd8'})</div>
      <div class="repos-mode-row">
        <button class="btn-repos-mode${reposMode === 'auto' ? ' actif' : ''}" id="rp-mode-auto">🎲 Automatique</button>
        <button class="btn-repos-mode${reposMode === 'manuel' ? ' actif' : ''}" id="rp-mode-manuel">✋ Manuel</button>
      </div>
      <div class="repos-dice-row">
        <div class="repos-dice-label">Dés à dépenser</div>
        <div class="repos-dice-stepper">
          <button class="btn-stepper" id="rp-moins" ${reposDiceCount <= 1 ? 'disabled' : ''}>−</button>
          <div class="repos-dice-count">${reposDiceCount}</div>
          <button class="btn-stepper" id="rp-plus" ${reposDiceCount >= disponibles ? 'disabled' : ''}>+</button>
        </div>
      </div>
      ${reposMode === 'manuel' ? `
        <p class="repos-manual-note">Lancez vos dés sur la table, puis indiquez le total de PV récupérés et confirmez.</p>
        <div class="repos-pv-recup-row">
          <span class="repos-pv-recup-label">PV récupérés</span>
          <input type="number" id="rp-pv-input" class="repos-pv-input" min="0" placeholder="0" />
        </div>
      ` : ''}
      ${hasRolled ? `
        <div class="repos-roll-results">
          <div class="repos-roll-list">${reposRolls.map(r => `<div>${r.roll} ${modStr} (Con) = <strong>${r.gain} PV</strong></div>`).join('')}</div>
          <div class="repos-roll-total">Total récupéré : +${totalGain} PV</div>
        </div>
      ` : ''}
    ` : `
      <div class="repos-panel-info">Aucun dé de vie disponible — effectuez un repos long pour en récupérer.</div>
    `}
    <div class="repos-panel-actions">
      <button class="btn-repos-action" id="rp-annuler">Annuler</button>
      ${disponibles > 0 ? `<button class="btn-repos-action primary" id="rp-confirmer">${confirmerLabel}</button>` : ''}
    </div>
  `;

  // Fermeture
  panel.querySelector('#rp-annuler').addEventListener('click', () => {
    reposRolls = [];
    reposPanelOpen = false;
    panel.setAttribute('hidden', '');
  });

  if (disponibles <= 0) return;

  // Bascule de mode
  panel.querySelector('#rp-mode-auto').addEventListener('click', () => {
    reposMode = 'auto';
    localStorage.setItem('repos-mode', 'auto');
    reposRolls = [];
    renderReposPanel();
  });
  panel.querySelector('#rp-mode-manuel').addEventListener('click', () => {
    reposMode = 'manuel';
    localStorage.setItem('repos-mode', 'manuel');
    reposRolls = [];
    renderReposPanel();
  });

  // Sélecteur de dés
  panel.querySelector('#rp-moins')?.addEventListener('click', () => {
    if (reposDiceCount > 1) { reposDiceCount--; reposRolls = []; renderReposPanel(); }
  });
  panel.querySelector('#rp-plus')?.addEventListener('click', () => {
    if (reposDiceCount < disponibles) { reposDiceCount++; reposRolls = []; renderReposPanel(); }
  });

  // Confirmation / lancer
  panel.querySelector('#rp-confirmer').addEventListener('click', () => {
    if (reposMode === 'auto' && !hasRolled) {
      // Lancer les dés
      reposRolls = [];
      for (let i = 0; i < reposDiceCount; i++) {
        const roll = lancerDe(faces);
        const gain = Math.max(1, roll + modCon);
        reposRolls.push({ roll, gain });
      }
      const modStrJ = modCon >= 0 ? `+${modCon}` : `${modCon}`;
      journaliserJet({
        label:  'Repos court — dés de vie',
        detail: `${reposDiceCount}d${faces} (${reposRolls.map(r => r.roll).join('+')}) ${modStrJ} Con/dé`,
        total:  `+${reposRolls.reduce((s, r) => s + r.gain, 0)} PV`,
      });
      renderReposPanel();
    } else if (reposMode === 'auto' && hasRolled) {
      // Appliquer la guérison
      const pvActuelEl = document.getElementById('pv-actuel');
      const pvMaxVal   = Number(document.getElementById('pv-max')?.textContent) || 0;
      const nouveauxPV = Math.min(pvMaxVal, (Number(pvActuelEl?.value) || 0) + totalGain);
      if (pvActuelEl) pvActuelEl.value = nouveauxPV;
      schedulePersoSave({ pv_actuel: nouveauxPV, des_de_vie_depenses: depenses + reposDiceCount });
      remplirDesDeVie();
      recalculerPVBar();
      resetCapacitesRepos(['court']);
      resetSortsInnesRepos(['court']);
      desactiverEtats();
      reposRolls = [];
      reposPanelOpen = false;
      panel.setAttribute('hidden', '');
    } else {
      // Mode manuel : appliquer les PV saisis + marquer les dés comme dépensés
      const pvInput    = panel.querySelector('#rp-pv-input');
      const pvRecup    = Math.max(0, Number(pvInput?.value) || 0);
      const pvActuelEl = document.getElementById('pv-actuel');
      const pvMaxVal   = Number(document.getElementById('pv-max')?.textContent) || 0;
      const nouveauxPV = Math.min(pvMaxVal, (Number(pvActuelEl?.value) || 0) + pvRecup);
      if (pvActuelEl) pvActuelEl.value = nouveauxPV;
      schedulePersoSave({ pv_actuel: nouveauxPV, des_de_vie_depenses: depenses + reposDiceCount });
      remplirDesDeVie();
      recalculerPVBar();
      resetCapacitesRepos(['court']);
      resetSortsInnesRepos(['court']);
      desactiverEtats();
      reposRolls = [];
      reposPanelOpen = false;
      panel.setAttribute('hidden', '');
    }
  });
}

function remplirJDSMort() {
  ['succes', 'echecs'].forEach(type => {
    const container = document.getElementById('jds-' + type);
    if (!container || !perso) return;
    const val = perso['jds_' + type] ?? 0;
    container.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = i < val;
      cb.addEventListener('change', () => {
        const count = container.querySelectorAll('input:checked').length;
        schedulePersoSave({ ['jds_' + type]: count });
      });
      container.appendChild(cb);
    }
  });
}

// ── Bloc 6 : Compétences ───────────────────────────────────────────────────────
function remplirCompetences() {
  if (!competences?.length || !carac) return;

  const insp = document.getElementById('inspiration-cb');
  if (insp) {
    insp.checked = perso.inspiration ?? false;
    insp.addEventListener('change', () => schedulePersoSave({ inspiration: insp.checked }));
  }

  const tbody = document.getElementById('competences-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  competences.forEach(comp => {
    const stat     = COMP_CARAC[normaliserNom(comp.nom)];
    const caracNom = STAT_LABELS[stat] ?? '?';
    const nomAff   = capitaliser(comp.nom);
    const modBase  = modificateur(carac[stat] ?? 10);
    const val      = bonusCompetence(modBase, comp.maitrise, comp.expertise, perso.niveau ?? 1);
    const titre    = detailBonusCompetence(modBase, caracNom, comp.maitrise, comp.expertise, perso.niveau ?? 1);

    const tr = document.createElement('tr');
    tr.className = 'comp-row';
    tr.innerHTML = `
      <td><input type="checkbox" class="case-maitrise comp-maitrise" data-id="${comp.id}" ${comp.maitrise ? 'checked' : ''}></td>
      <td><input type="checkbox" class="case-maitrise comp-expertise" data-id="${comp.id}" ${comp.expertise ? 'checked' : ''}></td>
      <td>${nomAff} <span class="comp-carac-label">(${caracNom})</span> <span class="comp-cond" id="comp-cond-${comp.id}"></span></td>
      <td class="comp-val-cell champ-calcule" id="comp-val-${comp.id}" title="${titre}">${fmt(val)}</td>
    `;
    tbody.appendChild(tr);

    // Clic sur la ligne → jet en Mode Jeu (sauf sur les cases à cocher)
    tr.addEventListener('click', e => {
      if (getMode() !== 'jeu') return;
      if (e.target.closest('.case-maitrise')) return;
      const s     = COMP_CARAC[normaliserNom(comp.nom)];
      const mBase = modificateur(carac[s] ?? 10);
      lancerJet(bonusCompetence(mBase, comp.maitrise, comp.expertise, perso.niveau ?? 1), capitaliser(comp.nom));
    });

    renderCompetenceCondition(comp);

    tr.querySelector('.comp-maitrise').addEventListener('change', async e => {
      comp.maitrise = e.target.checked;
      try { await updateCompetence(comp.id, { maitrise: comp.maitrise }); recalculerCompetences(); }
      catch (err) { console.error(err); }
    });
    tr.querySelector('.comp-expertise').addEventListener('change', async e => {
      comp.expertise = e.target.checked;
      try { await updateCompetence(comp.id, { expertise: comp.expertise }); recalculerCompetences(); }
      catch (err) { console.error(err); }
    });
  });

  recalculerPerceptionPassive();
}

function bonusCompetenceDe(comp) {
  const mBase = modificateur(carac[COMP_CARAC[normaliserNom(comp.nom)]] ?? 10);
  return bonusCompetence(mBase, comp.maitrise, comp.expertise, perso.niveau ?? 1);
}

function renderCompetenceCondition(comp) {
  const el = document.getElementById('comp-cond-' + comp.id);
  if (!el) return;
  const data = { bonus_de: comp.bonus_de ?? null, condition: comp.condition ?? null };
  renderBadgeConditionnel(el, data, {
    onRoll: () => lancerAvecBonusCond(bonusCompetenceDe(comp), data, capitaliser(comp.nom)),
    onEdit: async () => {
      const res = await bonusCondModal(capitaliser(comp.nom), data);
      if (!res) return;
      comp.bonus_de = res.bonus_de;
      comp.condition = res.condition;
      renderCompetenceCondition(comp);
      showSave('saving');
      try {
        await updateCompetence(comp.id, { bonus_de: comp.bonus_de, condition: comp.condition });
        showSave('ok');
      } catch (err) { showSave('error'); console.error(err); }
    },
  });
}

function recalculerCompetences() {
  if (!competences?.length || !carac) return;
  competences.forEach(comp => {
    const stat     = COMP_CARAC[normaliserNom(comp.nom)];
    const caracNom = STAT_LABELS[stat] ?? '?';
    const modBase  = modificateur(carac[stat] ?? 10);
    const val      = bonusCompetence(modBase, comp.maitrise, comp.expertise, perso.niveau ?? 1);
    const el       = document.getElementById('comp-val-' + comp.id);
    if (el) {
      el.textContent = fmt(val);
      el.title = detailBonusCompetence(modBase, caracNom, comp.maitrise, comp.expertise, perso.niveau ?? 1);
    }
  });
  recalculerPerceptionPassive();
}

// Détail du calcul du bonus d'une compétence, affiché en info-bulle
function detailBonusCompetence(modBase, caracNom, maitrise, expertise, niveau) {
  const de = /^[AEIOUÉÈ]/i.test(caracNom) ? "d'" : 'de ';
  const lignes = [`Modificateur ${de}${caracNom} : ${fmt(modBase)}`];
  if (expertise) {
    const bm = bonusMaitrise(niveau);
    lignes.push(`Expertise : ${fmt(bm * 2)} (bonus de maîtrise x2)`);
  } else if (maitrise) {
    lignes.push(`Maîtrise : ${fmt(bonusMaitrise(niveau))}`);
  }
  lignes.push(`Total : ${fmt(bonusCompetence(modBase, maitrise, expertise, niveau))}`);
  return lignes.join('\n');
}

function recalculerPerceptionPassive() {
  const el = document.getElementById('perception-passive');
  if (!el || !carac) return;
  const percComp = competences.find(c => normaliserNom(c.nom) === 'perception');
  const modSag   = modificateur(carac.sagesse ?? 10);
  el.textContent = perceptionPassive(modSag, percComp?.maitrise ?? false, percComp?.expertise ?? false, perso.niveau ?? 1);
}

// ── Utilitaires ────────────────────────────────────────────────────────────────
function fmt(n) {
  return n >= 0 ? '+' + n : String(n);
}

// Compte sans personnage : ce n'est pas une erreur, on explique la situation.
function afficherSansPersonnage(estMJ) {
  const main = document.getElementById('fiche-main');
  if (!main) return;
  main.innerHTML = estMJ
    ? '<div class="bloc-a-venir">Ce compte est un compte de maître du jeu : aucun personnage ne lui est associé. Les fiches des joueurs s\'ouvrent depuis la page <a href="mj-personnages.html">Personnages</a> du maître du jeu.</div>'
    : '<div class="bloc-a-venir">Pour le moment, le maître du jeu n\'a pas encore associé de personnage à votre compte.<br>Votre fiche apparaîtra ici dès que ce sera fait.</div>';
}

function afficherFicheIntrouvable() {
  const main = document.getElementById('fiche-main');
  if (main) main.innerHTML = '<div class="bloc-a-venir">Cette fiche est introuvable.<br>Elle n\'existe pas ou plus, ou votre compte n\'y a pas accès.</div>';
}

function afficherErreur(msg) {
  const main = document.getElementById('fiche-main');
  if (main) main.innerHTML = `<div class="fiche-erreur">${msg}</div>`;
}
