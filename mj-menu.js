// Barre du haut de toutes les pages du MJ, sur le modèle de la fiche : demande de
// jet, journal des jets, accueil, paramètres, et raccourcis vers les outils.
// PAGES sert aussi aux cartes du hub (mj.html).

import { requireMJ } from './auth.js';
import { initJournalJets } from './des.js';
import { initDemandesJoueur } from './demandes-jets.js';
import { initDemandesMJ } from './demandes-jets-mj.js';

const icone = traits => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" '
  + `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${traits}</svg>`;

export const PAGES = [
  { href: 'mj.html', onglet: 'Espace MJ' },
  { href: 'mj-personnages.html', groupe: 'En partie', titre: 'Personnages', onglet: 'Personnages',
    description: 'Ouvrir, créer, supprimer, exporter ou importer les fiches.',
    icone: icone('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4"/><path d="M18 14.6c2.1.8 3.5 2.7 3.5 5.4"/>') },
  { href: 'mj-combat.html', groupe: 'En partie', titre: 'Combat', onglet: 'Combat',
    description: 'Suivre l\'ordre d\'initiative, les rounds et les monstres.',
    icone: icone('<path d="M4 3l12.5 12.5"/><path d="M20 3L7.5 15.5"/><path d="M4 3v3l11 11"/><path d="M20 3v3L9 17"/><path d="M13.5 18.5l5-5"/><path d="M10.5 18.5l-5-5"/><path d="M16.5 16.5L20 20"/><path d="M7.5 16.5L4 20"/>') },
  { href: 'equipement-base.html', groupe: 'Catalogues', titre: 'Équipement officiel', onglet: 'Équipement',
    description: 'Gérer les objets, armes et armures proposés aux joueurs.',
    icone: icone('<path d="M6 9a6 6 0 0 1 12 0v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/><path d="M9.5 4V2.5h5V4"/><path d="M6 13h12"/><path d="M10.5 11.5v3h3v-3"/>') },
  { href: 'mj-races.html', groupe: 'Catalogues', titre: 'Races', onglet: 'Races',
    description: 'Gérer la liste des races.',
    icone: icone('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>') },
  { href: 'mj-classes.html', groupe: 'Catalogues', titre: 'Classes', onglet: 'Classes',
    description: 'Gérer la liste des classes.',
    icone: icone('<path d="M12 3l8 3v6c0 4.6-3.3 7.8-8 9-4.7-1.2-8-4.4-8-9V6z"/><path d="M12 8v8"/><path d="M8.5 11h7"/>') },
  { href: 'mj-capacites.html', groupe: 'Catalogues', titre: 'Capacités', onglet: 'Capacités',
    description: 'Gérer les capacités liées à une race ou à une classe.',
    icone: icone('<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/><path d="M19 3v3.5M17.25 4.75h3.5"/>') },
];

const ICONE_D20 = icone('<path d="M12 1.5L21 6.75v10.5L12 22.5 3 17.25V6.75Z"/>'
  + '<path d="M12 6.5L17.5 15.5h-11ZM12 1.5v5M21 6.75l-9-.25M3 6.75l9-.25M21 6.75L17.5 15.5 21 17.25M3 6.75L6.5 15.5 3 17.25M12 22.5l5.5-7M12 22.5l-5.5-7" stroke-width="1"/>');

// Certains serveurs locaux retirent « .html » de l'adresse
const nomPage = chemin => chemin.split('/').pop().replace(/\.html$/, '');

function construire() {
  const active = nomPage(window.location.pathname);
  const menu = document.getElementById('mj-menu');
  menu.innerHTML = `
    <div class="fiche-auth-bar">
      <button type="button" class="fiche-nav-toggle" id="nav-toggle" aria-label="Pages du MJ" aria-expanded="false" aria-controls="nav-blocs">☰</button>
      <span class="mj-menu-titre">Maître du jeu</span>
      <div class="fiche-auth-right">
        <button type="button" class="btn-icone" id="btn-demande-jet" title="Demander un jet" aria-label="Demander un jet" aria-haspopup="dialog" disabled>
          ${ICONE_D20.replace('<svg ', '<svg width="16" height="16" ')}
          <span class="journal-compteur" id="demande-jet-compteur" hidden></span>
        </button>
        <button type="button" class="btn-icone btn-journal" id="btn-journal-jets" title="Journal des jets de dés" aria-label="Journal des jets de dés" aria-haspopup="dialog" disabled>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2.5" y="1.5" width="11" height="13" rx="1.2" /><path d="M5 5h6M5 8h6M5 11h4" />
          </svg>
          <span class="journal-compteur" id="journal-jets-compteur" hidden></span>
        </button>
        <a class="btn-icone btn-accueil" href="index.html" title="Retour à l'accueil" aria-label="Retour à l'accueil">⌂</a>
        <a class="btn-icone btn-gear" href="parametres.html" title="Paramètres &amp; profil" aria-label="Paramètres et profil">⚙</a>
      </div>
    </div>
    <div class="fiche-nav-row">
      <nav class="fiche-nav-blocs" id="nav-blocs" aria-label="Pages du MJ">${PAGES.map(p => {
        const ici = nomPage(p.href) === active;
        return `<a class="fiche-tab${ici ? ' active' : ''}" href="${p.href}"${ici ? ' aria-current="page"' : ''}>${p.onglet}</a>`;
      }).join('')}</nav>
    </div>`;

  const bascule = document.getElementById('nav-toggle');
  const liens = document.getElementById('nav-blocs');
  const ouvrir = ouvert => {
    liens.classList.toggle('open', ouvert);
    bascule.setAttribute('aria-expanded', ouvert);
  };
  bascule.addEventListener('click', () => ouvrir(!liens.classList.contains('open')));
  document.addEventListener('click', e => { if (!menu.contains(e.target)) ouvrir(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') ouvrir(false); });

  document.body.insertAdjacentHTML('beforeend', `
    <div class="modal-overlay" id="modal-journal-jets" hidden>
      <div class="modal-box journal-box" role="dialog" aria-modal="true" aria-labelledby="journal-jets-titre">
        <div class="journal-entete">
          <h2 class="journal-titre" id="journal-jets-titre">Journal des jets</h2>
          <span class="journal-aide">Vos jets et ceux demandés aux joueurs · 24 h</span>
        </div>
        <ol class="journal-liste" id="journal-jets-liste"></ol>
        <div class="modal-actions">
          <button class="btn-modal-cancel" id="btn-journal-vider">Vider</button>
          <button class="btn-modal-primary" id="btn-journal-fermer">Fermer</button>
        </div>
      </div>
    </div>`);
}

// À appeler en premier par chaque page du MJ. Renvoie { user, demanderJet } :
// demanderJet({ type, tous }) ouvre la fenêtre de demande, préremplie ou non.
export async function initPageMJ() {
  construire();
  const user = await requireMJ();
  if (!user) throw new Error('Accès refusé');

  const btnDemande = document.getElementById('btn-demande-jet');
  const btnJournal = document.getElementById('btn-journal-jets');
  const demandes = initDemandesMJ({
    bouton: btnDemande,
    compteur: document.getElementById('demande-jet-compteur'),
    surChangement: () => journal.rendre(),
  });
  const journal = initJournalJets({
    bouton: btnJournal,
    modale: document.getElementById('modal-journal-jets'),
    liste: document.getElementById('journal-jets-liste'),
    btnVider: document.getElementById('btn-journal-vider'),
    btnFermer: document.getElementById('btn-journal-fermer'),
    compteur: document.getElementById('journal-jets-compteur'),
    autresJets: demandes.journal,
  });
  demandes.demarrer();
  btnDemande.disabled = btnJournal.disabled = false;

  // Un MJ qui joue aussi un personnage reçoit ses propres demandes
  initDemandesJoueur(user).catch(() => {});

  return { user, demanderJet: demandes.ouvrir };
}
