// Demandes de jet du MJ, côté joueur : une modale s'ouvre sur la page en cours
// (fiche, accueil, BD…) dès que le MJ demande un jet. Le joueur lance les dés du
// site ou saisit le résultat de ses propres dés.
// Chargé par nav.js, fiche.js, parametres.js et livret.js. Côté MJ : demandes-jets-mj.js.

import {
  getPersonnagesDuCompte, getPersonnageById, getCaracteristiques, getCompetences,
  getDemandesEnAttente, repondreDemandeJet, ecouterDemandesJets,
} from './db.js';
import { modificateur, bonusMaitrise, bonusCompetence, normaliserNom, avantageDeCondition, COMP_CARAC } from './calculs.js';
import { lancerDe, analyserFormule, calculerJetConditionnel, journaliserJet } from './des.js';
import { alerter, preparerAlerte } from './alerte.js';

const CLE_REPORTEES = 'demandes-jets-reportees';
const CLE_SIGNALEES = 'demandes-jets-signalees';

const signer = n => (n >= 0 ? '+' : '−') + Math.abs(n);

const el = (tag, props = {}, ...enfants) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...enfants.filter(e => e != null));
  return n;
};

// Bonus du personnage pour un jet de d20 (mêmes règles que la fiche).
function bonusPourDemande(demande, { perso, carac, competences }) {
  const niveau = perso.niveau ?? 1;
  const mod = stat => modificateur(carac[stat] ?? 10);
  switch (demande.type_jet) {
    case 'sauvegarde':
      return mod(demande.cle) + (carac['maitrise_jds_' + demande.cle] ? bonusMaitrise(niveau) : 0);
    case 'competence': {
      const comp = competences.find(c => normaliserNom(c.nom) === demande.cle);
      return bonusCompetence(mod(COMP_CARAC[demande.cle]), comp?.maitrise, comp?.expertise, niveau);
    }
    case 'initiative': return mod('dexterite');
    default:           return mod(demande.cle);
  }
}

// Bonus conditionnel de la fiche pour ce jet : { bonus_de, condition }, ou null.
function conditionPourDemande(demande, { carac, competences }) {
  const data = demande.type_jet === 'sauvegarde' ? carac.jds_conditions?.[demande.cle]
    : demande.type_jet === 'competence' ? competences.find(c => normaliserNom(c.nom) === demande.cle)
    : null;
  return data?.bonus_de || data?.condition ? data : null;
}

function lancerFormule(texte) {
  const formule = analyserFormule(texte);
  if (!formule) return null;
  let resultat = formule.constante;
  let detail = formule.des.map(({ n, f, signe }, i) => {
    const rouleaux = Array.from({ length: n }, () => lancerDe(f));
    resultat += signe * rouleaux.reduce((s, r) => s + r, 0);
    const prefixe = signe < 0 ? '− ' : i ? '+ ' : '';
    return `${prefixe}${n}d${f} (${rouleaux.join('+')})`;
  }).join(' ');
  if (formule.constante) detail += ' ' + signer(formule.constante);
  return { resultat, detail, classe: '' };
}

let demarre = false;

export async function initDemandesJoueur(user) {
  if (demarre || !user) return;
  demarre = true;

  const persos = await getPersonnagesDuCompte(user.id);
  if (!persos.length) return;
  const persoIds = persos.map(p => p.id);
  preparerAlerte();

  // Demandes déjà annoncées par un son : retenues dans l'onglet, pour ne pas
  // sonner de nouveau à chaque changement de page
  let signalees = new Set();
  try { signalees = new Set(JSON.parse(sessionStorage.getItem(CLE_SIGNALEES) || '[]')); } catch { /* stockage bloqué */ }

  let enAttente = [];
  let courante = null;       // demande affichée dans la modale
  let repondue = false;      // la modale montre le résultat envoyé
  let envoiEnCours = false;
  // « Plus tard » est retenu dans l'onglet : changer de page ne rouvre pas la modale
  let reportees = new Set();
  try { reportees = new Set(JSON.parse(sessionStorage.getItem(CLE_REPORTEES) || '[]')); } catch { /* stockage bloqué */ }

  const box = el('div', { className: 'dj-box', tabIndex: -1 });
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-labelledby', 'dj-titre');
  const overlay = el('div', { className: 'dj-overlay', hidden: true }, box);
  const rappel = el('button', { type: 'button', className: 'dj-rappel', hidden: true });
  document.body.append(overlay, rappel);

  function majRappel() {
    const n = enAttente.length;
    rappel.textContent = n > 1 ? `${n} jets demandés par le MJ` : 'Jet demandé par le MJ';
    rappel.hidden = !n || !overlay.hidden;
  }

  function fermer() {
    overlay.hidden = true;
    courante = null;
    repondue = false;
    majRappel();
  }

  function plusTard() {
    enAttente.forEach(d => reportees.add(d.id));
    try { sessionStorage.setItem(CLE_REPORTEES, JSON.stringify([...reportees].slice(-50))); } catch { /* idem */ }
    fermer();
  }

  function suivante() {
    const prochaine = enAttente.find(d => !reportees.has(d.id));
    if (prochaine) ouvrir(prochaine);
    else fermer();
  }

  function entete(demande) {
    const perso = persos.find(p => p.id === demande.personnage_id);
    return [
      el('p', { className: 'dj-surtitre', textContent: `Le MJ demande un jet${perso?.nom ? ' à ' + perso.nom : ''}` }),
      el('h2', { className: 'dj-titre', id: 'dj-titre', textContent: demande.libelle }),
      demande.message ? el('p', { className: 'dj-message', textContent: demande.message }) : null,
    ].filter(Boolean);
  }

  async function ouvrir(demande) {
    courante = demande;
    repondue = false;
    const libre = demande.type_jet === 'libre';

    const btnLancer = el('button', { type: 'button', className: 'dj-btn dj-btn-lancer', disabled: !libre,
      textContent: libre ? `Lancer ${demande.cle}` : 'Lancer 1d20' });
    // Saisie des dés du joueur : son d20 seul (le site ajoute le bonus), ou le total
    let saisirTotal = libre;
    const saisie = el('input', { type: 'number', step: '1', inputMode: 'numeric', id: 'dj-saisie' });
    const labelSaisie = el('label', { htmlFor: 'dj-saisie' });
    const saisieBonus = el('input', { type: 'number', step: '1', inputMode: 'numeric', id: 'dj-saisie-bonus' });
    const labelBonus = el('label', { htmlFor: 'dj-saisie-bonus' });
    const champBonus = el('div', { className: 'dj-champ-saisie', hidden: true }, labelBonus, saisieBonus);
    const btnSaisie = el('button', { type: 'submit', className: 'dj-btn', textContent: 'Envoyer' });
    const btnBascule = el('button', { type: 'button', className: 'dj-bascule', hidden: libre });
    // Jet secret : pas de saisie, le joueur verrait forcément ses propres dés
    const form = el('form', { className: 'dj-form', noValidate: true, hidden: demande.secret },
      el('p', { className: 'dj-form-titre', textContent: 'Ou avec vos propres dés' }),
      el('div', { className: 'dj-form-ligne' },
        el('div', { className: 'dj-champ-saisie' }, labelSaisie, saisie), champBonus, btnSaisie),
      btnBascule);
    const champsSaisie = [btnSaisie, saisie, saisieBonus, btnBascule];
    const erreur = el('p', { className: 'dj-erreur', hidden: true });
    erreur.setAttribute('role', 'alert');
    const btnPlusTard = el('button', { type: 'button', className: 'dj-btn dj-btn-discret', textContent: 'Plus tard' });
    const restantes = enAttente.length - 1;

    // Bonus conditionnel de la fiche : rempli une fois la fiche lue
    const zoneCondition = el('div', { className: 'dj-condition', hidden: true });
    const caseCondition = el('input', { type: 'checkbox', id: 'dj-condition' });

    const avisSecret = demande.secret
      ? el('p', { className: 'dj-secret', textContent: 'Jet secret : seul le MJ verra le résultat.' }) : '';

    box.replaceChildren(...entete(demande), avisSecret, zoneCondition, btnLancer, form, erreur,
      el('div', { className: 'dj-pied' },
        el('span', { textContent: restantes > 0 ? `Encore ${restantes} autre${restantes > 1 ? 's' : ''} ensuite` : '' }),
        btnPlusTard));

    const montrerErreur = texte => { erreur.textContent = texte; erreur.hidden = !texte; };
    let bonus = 0;
    let condition = null;
    let jet = null;   // un jet lancé est gardé : renvoyer après une erreur ne relance pas les dés

    async function envoyer(reponse, manuelle) {
      if (envoiEnCours) return;
      envoiEnCours = true;
      [btnLancer, btnPlusTard, caseCondition, ...champsSaisie].forEach(b => { b.disabled = true; });
      montrerErreur('');
      try {
        const retour = await repondreDemandeJet(demande.id, {
          resultat: reponse.resultat, detail: reponse.detail, saisie_manuelle: manuelle,
        });
        enAttente = enAttente.filter(d => d.id !== demande.id);
        if (retour) {
          // Même `id` que dans le journal du MJ : un MJ qui joue aussi ne voit pas son jet en double
          const id = 'demande-' + demande.id;
          journaliserJet(demande.secret
            ? { id, label: demande.libelle + ' (jet secret)', detail: 'Résultat connu du MJ seul', total: '—' }
            : { id, label: demande.libelle + ' (demande du MJ)', detail: reponse.detail,
              total: reponse.resultat, classe: reponse.classe });
        }
        montrerResultat(demande, reponse, retour);
      } catch (err) {
        console.error('[demandes de jet]', err);
        montrerErreur('Envoi impossible : vérifiez votre connexion, puis réessayez.');
        btnPlusTard.disabled = false;
        btnLancer.disabled = false;
        if (jet) btnLancer.textContent = 'Renvoyer mon jet' + (demande.secret ? '' : ` (${jet.resultat})`);
        else [caseCondition, ...champsSaisie].forEach(b => { b.disabled = false; });
      } finally {
        envoiEnCours = false;
      }
    }

    const optionsJet = () => (caseCondition.checked
      ? { bonusDe: condition.bonus_de || null, avantage: avantageDeCondition(condition.condition) } : {});

    function lancerD20() {
      const { total, detail, classe } = calculerJetConditionnel(bonus, optionsJet());
      return { resultat: total, detail, classe };
    }

    function majBoutonLancer() {
      const { bonusDe, avantage } = optionsJet();
      btnLancer.textContent = 'Lancer '
        + (avantage ? `2d20 (${avantage > 0 ? 'avantage' : 'désavantage'})` : '1d20')
        + ` ${signer(bonus)}` + (bonusDe ? ` +${bonusDe}` : '');
    }
    caseCondition.addEventListener('change', () => { majBoutonLancer(); majSaisie(); });

    // Réponse correspondant aux champs remplis, ou { erreur, champ }
    function lireSaisie() {
      const entier = (champ, min, max) => {
        const n = Number(champ.value);
        return champ.value.trim() !== '' && Number.isInteger(n) && n >= min && n <= max ? n : null;
      };
      if (saisirTotal) {
        const total = entier(saisie, -99, 9999);
        if (total === null) return { erreur: 'Entrez un nombre entier.', champ: saisie };
        return { resultat: total, detail: 'Dés du joueur', classe: '' };
      }
      const d20 = entier(saisie, 1, 20);
      if (d20 === null) return { erreur: 'Entrez le nombre lu sur votre d20, de 1 à 20.', champ: saisie };
      const { bonusDe, avantage } = optionsJet();
      let resultat = d20 + bonus;
      let detail = `1d20${avantage ? (avantage > 0 ? ' av.' : ' désav.') : ''} (${d20}) ${signer(bonus)}`;
      if (bonusDe) {
        const de = entier(saisieBonus, -99, 999);
        if (de === null) return { erreur: `Entrez aussi le résultat de votre ${bonusDe}.`, champ: saisieBonus };
        resultat += de;
        detail += ` + ${bonusDe} (${de})`;
      }
      return { resultat, detail: detail + ', dés du joueur',
        classe: d20 === 20 ? 'critique' : d20 === 1 ? 'echec-critique' : '' };
    }

    function majSaisie() {
      const { bonusDe, avantage } = optionsJet();
      labelSaisie.textContent = saisirTotal ? 'Total, bonus compris'
        : avantage ? `Votre d20 gardé (le plus ${avantage > 0 ? 'haut' : 'bas'})` : 'Votre d20, sans bonus';
      labelBonus.textContent = `Votre ${bonusDe}`;
      champBonus.hidden = saisirTotal || !bonusDe;
      btnBascule.textContent = saisirTotal ? 'Saisir seulement mon d20' : 'Saisir plutôt le total';
      const lu = lireSaisie();
      btnSaisie.textContent = saisirTotal || lu.erreur ? 'Envoyer' : `Envoyer ${lu.resultat}`;
    }
    [saisie, saisieBonus].forEach(c => c.addEventListener('input', () => { montrerErreur(''); majSaisie(); }));
    btnBascule.addEventListener('click', () => {
      saisirTotal = !saisirTotal;
      saisie.value = '';
      montrerErreur('');
      majSaisie();
      saisie.focus();
    });
    majSaisie();
    // Le d20 seul n'a de sens qu'une fois le bonus lu sur la fiche
    champsSaisie.forEach(c => { c.disabled = !libre; });

    btnLancer.addEventListener('click', () => {
      jet ??= libre ? lancerFormule(demande.cle) : lancerD20();
      if (!jet) return montrerErreur('Formule de dés non reconnue : saisissez votre résultat.');
      envoyer(jet, false);
    });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const lu = lireSaisie();
      if (lu.erreur) {
        montrerErreur(lu.erreur);
        lu.champ.focus();
        return;
      }
      envoyer(lu, true);
    });
    btnPlusTard.addEventListener('click', plusTard);

    overlay.hidden = false;
    majRappel();
    // Le focus va au cadre et non au bouton : un joueur en train d'écrire dans sa
    // fiche ne doit pas lancer les dés en tapant Espace ou Entrée.
    box.focus();

    if (libre) return;
    try {
      const [perso, carac, competences] = await Promise.all([
        getPersonnageById(demande.personnage_id),
        getCaracteristiques(demande.personnage_id),
        getCompetences(demande.personnage_id),
      ]);
      bonus = bonusPourDemande(demande, { perso, carac, competences });
      condition = conditionPourDemande(demande, { carac, competences });
      if (condition) {
        const texte = [condition.bonus_de ? '+' + condition.bonus_de : null, condition.condition]
          .filter(Boolean).join(' — ');
        // Sans dé ni avantage, la condition n'est qu'un rappel : rien à cocher
        const applicable = condition.bonus_de || avantageDeCondition(condition.condition);
        zoneCondition.replaceChildren(applicable
          ? el('label', {}, caseCondition, el('span', { textContent: texte }))
          : el('span', { textContent: 'À noter : ' + texte }));
        zoneCondition.hidden = false;
      }
      majBoutonLancer();
      majSaisie();
      [btnLancer, ...champsSaisie].forEach(b => { b.disabled = false; });
    } catch (err) {
      console.error('[demandes de jet]', err);
      if (demande.secret) {
        montrerErreur('Bonus introuvable : rechargez la page pour réessayer.');
        return;
      }
      saisirTotal = true;
      majSaisie();
      champsSaisie.forEach(c => { c.disabled = false; });
      btnBascule.hidden = true;
      montrerErreur('Bonus introuvable : saisissez votre total.');
    }
  }

  // `retour` : { reussite }, ou null si la demande n'attendait plus de réponse
  function montrerResultat(demande, reponse, retour) {
    repondue = true;
    const btn = el('button', { type: 'button', className: 'dj-btn',
      textContent: enAttente.some(d => !reportees.has(d.id)) ? 'Jet suivant' : 'Fermer' });
    btn.addEventListener('click', suivante);
    const verdict = retour && demande.dd_visible && retour.reussite != null
      ? el('p', { className: 'dj-verdict ' + (retour.reussite ? 'reussite' : 'echec'),
        textContent: retour.reussite ? 'Réussite' : 'Échec' }) : '';
    const corps = retour && demande.secret
      ? [el('p', { className: 'dj-message', textContent: 'Les dés sont lancés. Seul le MJ connaît le résultat.' })]
      : retour ? [
        el('p', { className: 'dj-total ' + reponse.classe, textContent: reponse.resultat }),
        verdict,
        el('p', { className: 'dj-detail', textContent: reponse.detail }),
        el('p', { className: 'dj-detail', textContent: 'Résultat envoyé au MJ.' }),
      ]
      : [el('p', { className: 'dj-message', textContent: 'Ce jet n\'est plus attendu : le MJ l\'a annulé, ou vous y avez déjà répondu.' })];
    const zone = el('div', {}, ...corps);
    zone.setAttribute('role', 'status');
    box.replaceChildren(...entete(demande), zone, el('div', { className: 'dj-pied' }, el('span'), btn));
    btn.focus();
  }

  async function rafraichir() {
    if (envoiEnCours) return;
    const liste = await getDemandesEnAttente(persoIds);
    if (envoiEnCours) return;
    enAttente = liste;
    const nouvelles = liste.filter(d => !signalees.has(d.id));
    if (nouvelles.length) {
      nouvelles.forEach(d => signalees.add(d.id));
      try { sessionStorage.setItem(CLE_SIGNALEES, JSON.stringify([...signalees].slice(-50))); } catch { /* idem */ }
      alerter();
    }
    if (courante) {
      // Annulée par le MJ, ou déjà traitée dans un autre onglet
      if (!repondue && !liste.some(d => d.id === courante.id)) suivante();
    } else {
      suivante();
    }
  }

  rappel.addEventListener('click', () => { if (enAttente.length) { reportees.clear(); ouvrir(enAttente[0]); } });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || overlay.hidden || envoiEnCours) return;
    e.stopImmediatePropagation();
    if (repondue) suivante(); else plusTard();
  }, true);

  ecouterDemandesJets('joueur', rafraichir);
}
