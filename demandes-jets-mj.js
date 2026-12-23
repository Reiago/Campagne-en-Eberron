// Demandes de jet, côté MJ (mj.html) : formulaire de demande et suivi des
// résultats en direct. Côté joueur : demandes-jets.js.

import { addDemandesJets, annulerDemandesJets, getDemandesRecentes, ecouterDemandesJets } from './db.js';
import { STATS, STAT_LABELS, COMP_LABELS } from './calculs.js';
import { analyserFormule } from './des.js';

const TYPES = {
  competence: 'Compétence',
  sauvegarde: 'Jet de sauvegarde',
  caracteristique: 'Caractéristique',
  initiative: 'Initiative',
  libre: 'Autre jet (formule de dés)',
};

export const el = (tag, props = {}, ...enfants) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...enfants.filter(e => e != null));
  return n;
};

// `modale` : fonction transfertModal() de mj.html ; `lirePersonnages` renvoie la
// liste à jour des personnages de la page ; `relanceCombat(ids)` dit si leur
// demander l'initiative lancerait un nouveau combat (initiative-mj.js).
export function initDemandesMJ({ bouton, conteneur, statut, modale, lirePersonnages, relanceCombat }) {
  const setStatut = (texte, erreur = false) => {
    statut.textContent = texte;
    statut.classList.toggle('erreur', erreur);
    statut.hidden = !texte;
  };

  bouton.addEventListener('click', async () => {
    // Les personnages joués d'abord : les autres ne peuvent pas recevoir de demande
    const personnages = [...lirePersonnages()].sort((a, b) => !!b.user_id - !!a.user_id);
    const cases = personnages.map(p => el('input', { type: 'checkbox', value: p.id, disabled: !p.user_id }));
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

    const ok = await modale({
      titre: 'Demander un jet',
      contenu: el('div', {},
        el('p', { className: 'dj-mj-qui' }, 'À qui ? ', tous), liste,
        champ('Type de jet', type), cComp, cStat, cFormule, cIntitule, avisCombat,
        cDd, oDdVisible, oSecret,
        champ('Message aux joueurs (facultatif)', message)),
      boutons: [
        { label: 'Envoyer la demande', classe: 'btn-modal-primary', valeur: true },
        { label: 'Annuler', classe: 'btn-modal-cancel', valeur: null },
      ],
      valider: () => {
        if (!cases.some(c => c.checked)) return 'Cochez au moins un personnage.';
        if (type.value === 'libre' && !analyserFormule(formule.value)?.des.length) {
          return 'Formule de dés non reconnue. Exemples : 1d20, 2d6+3.';
        }
        // validity : un champ numérique mal rempli a une valeur vide
        if (!cDd.hidden && !dd.validity.valid) return 'Le DD doit être un nombre entier de 1 à 99.';
        return null;
      },
    });
    if (!ok) return;

    const jet = {
      competence:      () => ({ cle: comp.value, libelle: COMP_LABELS[comp.value] }),
      sauvegarde:      () => ({ cle: stat.value, libelle: 'Sauvegarde : ' + STAT_LABELS[stat.value] }),
      caracteristique: () => ({ cle: stat.value, libelle: STAT_LABELS[stat.value] }),
      initiative:      () => ({ cle: null, libelle: 'Initiative' }),
      libre:           () => {
        const cle = formule.value.replace(/\s+/g, '').toLowerCase();
        return { cle, libelle: intitule.value.trim() || 'Jet de ' + cle };
      },
    }[type.value]();
    const ids = cases.filter(c => c.checked).map(c => c.value);

    bouton.disabled = true;
    setStatut('Envoi…');
    try {
      await addDemandesJets(ids, {
        type_jet: type.value, ...jet, message: message.value.trim() || null,
        dd: cDd.hidden || !dd.value ? null : Number(dd.value),
        dd_visible: !oDdVisible.hidden && ddVisible.checked,
        secret: secret.checked,
      });
      setStatut('Demande envoyée.');
      await rafraichir();
    } catch (err) {
      setStatut('Envoi impossible : ' + err.message, true);
    } finally {
      bouton.disabled = false;
    }
  });

  function rendre(demandes) {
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
      rendre(await getDemandesRecentes());
    } catch (err) {
      conteneur.replaceChildren(el('p', { className: 'error-msg',
        textContent: 'Demandes de jet indisponibles : ' + err.message }));
    }
  }

  ecouterDemandesJets('mj', rafraichir);
}
