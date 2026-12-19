import { requireAuth, logout } from './auth.js';
import { THEMES, getTheme, setTheme } from './theme.js';
import { getPersonnage, getPersonnageById } from './db.js';
import {
  exporterFiche, importerFiche, validerFichier, nomFichierExport, telechargerJSON,
} from './fiche-transfert.js';

const user = await requireAuth('login.html');
if (!user) throw new Error('Non authentifié');

document.getElementById('param-user-email').textContent = user.email;
document.getElementById('btn-logout').addEventListener('click', logout);

const ficheId = new URLSearchParams(window.location.search).get('id');
const backLink = document.getElementById('btn-retour');
if (backLink && ficheId) backLink.href = 'fiche.html?id=' + encodeURIComponent(ficheId);

const themeSelect = document.getElementById('param-theme');
THEMES.forEach(({ value, label }) => {
  const opt = document.createElement('option');
  opt.value = value;
  opt.textContent = label;
  themeSelect.appendChild(opt);
});
themeSelect.value = getTheme();
themeSelect.addEventListener('change', () => setTheme(themeSelect.value));

// ── Personnage concerné ────────────────────────────────────────────────────────
let perso = null;
try {
  perso = ficheId ? await getPersonnageById(ficheId) : await getPersonnage(user.id);
} catch {
  perso = null; // pas de fiche (ex. MJ sans personnage) : pas d'export/import
}

function afficherTitre() {
  const titre = document.getElementById('perso-titre');
  titre.textContent = perso ? `Paramètres · ${perso.nom}` : 'Paramètres';
  document.title = perso ? `Paramètres · ${perso.nom} — Eberron` : 'Paramètres — Eberron';
}
afficherTitre();

// ── Modales (pas d'alert/confirm natifs) ──────────────────────────────────────
function info(message, details = []) {
  const modal = document.getElementById('info-modal');
  document.getElementById('info-modal-message').textContent = message;
  const liste = document.getElementById('info-modal-liste');
  liste.replaceChildren(...details.map(d => Object.assign(document.createElement('li'), { textContent: d })));
  liste.hidden = details.length === 0;
  modal.hidden = false;
  const ok = document.getElementById('info-modal-ok');
  ok.focus();
  return new Promise(resolve => {
    ok.onclick = () => { modal.hidden = true; resolve(); };
  });
}

function confirmerImport(message) {
  const modal = document.getElementById('import-modal');
  document.getElementById('import-modal-message').textContent = message;
  document.getElementById('import-modal-sauvegarde').checked = true;
  modal.hidden = false;
  return new Promise(resolve => {
    const fermer = valeur => { modal.hidden = true; resolve(valeur); };
    document.getElementById('import-modal-cancel').onclick = () => fermer(null);
    document.getElementById('import-modal-ok').onclick = () =>
      fermer({ sauvegarde: document.getElementById('import-modal-sauvegarde').checked });
  });
}

// ── Export / import ────────────────────────────────────────────────────────────
if (perso) {
  document.getElementById('bloc-transfert').hidden = false;

  const btnExport = document.getElementById('btn-export');
  const btnImport = document.getElementById('btn-import');
  const inputImport = document.getElementById('input-import');
  const statut = document.getElementById('transfert-statut');

  const setStatut = (texte, erreur = false) => {
    statut.textContent = texte;
    statut.classList.toggle('erreur', erreur);
    statut.hidden = !texte;
  };
  const occupe = actif => { btnExport.disabled = actif; btnImport.disabled = actif; };

  btnExport.addEventListener('click', async () => {
    occupe(true);
    setStatut('Préparation de l\'export…');
    try {
      const data = await exporterFiche(perso.id);
      telechargerJSON(data, nomFichierExport(data));
      setStatut(`Fiche exportée : ${nomFichierExport(data)}`);
    } catch (e) {
      setStatut('Export impossible : ' + e.message, true);
    } finally {
      occupe(false);
    }
  });

  btnImport.addEventListener('click', () => inputImport.click());

  inputImport.addEventListener('change', async () => {
    const fichier = inputImport.files[0];
    inputImport.value = '';
    if (!fichier) return;
    setStatut('');

    let data;
    try {
      if (fichier.size > 5 * 1024 * 1024) throw new Error('Fichier trop volumineux pour une fiche (plus de 5 Mo).');
      let brut;
      try { brut = JSON.parse(await fichier.text()); }
      catch { throw new Error('Ce fichier n\'est pas un fichier JSON lisible.'); }
      data = validerFichier(brut);
    } catch (e) {
      await info(e.message);
      return;
    }

    const date = data.exporte_le ? new Date(data.exporte_le) : null;
    const quand = date && !isNaN(date) ? ` (exportée le ${date.toLocaleDateString('fr-FR')})` : '';
    const choix = await confirmerImport(
      `Importer la fiche « ${data.personnage.nom ?? 'sans nom'} »${quand} dans « ${perso.nom} » ? `
      + 'Tout le contenu actuel de cette fiche sera remplacé : identité, caractéristiques, armes, '
      + 'équipement, sorts, capacités, notes…');
    if (!choix) return;

    occupe(true);
    try {
      setStatut('Lecture de la fiche actuelle…');
      const avant = await exporterFiche(perso.id);
      if (choix.sauvegarde) {
        telechargerJSON(avant, nomFichierExport(avant).replace(/\.json$/, '-sauvegarde.json'));
      }
      setStatut('Import en cours…');
      const avertissements = await importerFiche(perso.id, data, avant);
      perso = await getPersonnageById(perso.id);
      afficherTitre();
      setStatut('Fiche importée.');
      await info(
        avertissements.length ? 'Fiche importée, avec quelques remarques :' : 'Fiche importée avec succès.',
        avertissements);
    } catch (e) {
      setStatut(e.message, true);
      await info(e.message);
    } finally {
      occupe(false);
    }
  });
}
