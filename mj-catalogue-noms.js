// Pages « Races » et « Classes » du MJ : même tableau (nom, ordre), seules les
// fonctions de db.js et les messages changent.

import { esc, confirmModal, alertModal } from './mj-commun.js';

// `type` : 'race' ou 'classe', pour le lien vers les capacités associées.
export async function initCatalogueNoms({ type, lire, ajouter, modifier, supprimer, doublon, avertissement }) {
  const conteneur = document.getElementById('noms-table');
  const champNom = document.getElementById('ajout-nom');
  const champOrdre = document.getElementById('ajout-ordre');
  let items = [];

  function rendre() {
    if (!items.length) {
      conteneur.innerHTML = '<p class="loading">Aucune entrée.</p>';
      return;
    }
    conteneur.innerHTML = `
      <table class="rc-table">
        <thead><tr><th>Nom</th><th>Ordre</th><th></th><th></th></tr></thead>
        <tbody>
          ${items.map(item => `
            <tr data-id="${item.id}">
              <td><input type="text" class="rc-nom" value="${esc(item.nom)}" aria-label="Nom" /></td>
              <td><input type="number" step="1" class="rc-ordre" value="${item.ordre ?? 0}" aria-label="Ordre" /></td>
              <td><a href="mj-capacites.html?${type}=${item.id}">Capacités</a></td>
              <td><button class="btn-del-rc" title="Supprimer" aria-label="Supprimer ${esc(item.nom)}">✕</button></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
    conteneur.querySelectorAll('tbody tr').forEach(row => {
      const item = items.find(i => String(i.id) === row.dataset.id);
      const nom = row.querySelector('.rc-nom');
      const ordre = row.querySelector('.rc-ordre');
      let timer = null;
      const enregistrer = () => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const data = { nom: nom.value, ordre: Number(ordre.value) || 0 };
          try {
            await modifier(item.id, data);
            // Un ajout ou une suppression reconstruit le tableau depuis la liste
            Object.assign(item, data);
          } catch (e) { await alertModal('Erreur de sauvegarde : ' + e.message); }
        }, 500);
      };
      nom.addEventListener('input', enregistrer);
      ordre.addEventListener('input', enregistrer);

      row.querySelector('.btn-del-rc').addEventListener('click', async () => {
        if (!(await confirmModal(avertissement))) return;
        try {
          await supprimer(item.id);
          items = items.filter(i => i !== item);
          rendre();
        } catch (e) { await alertModal('Erreur : ' + e.message); }
      });
    });
  }

  document.getElementById('btn-ajout').addEventListener('click', async () => {
    const nom = champNom.value.trim();
    if (!nom) { await alertModal('Le nom est obligatoire.'); return; }
    try {
      items.push(await ajouter({ nom, ordre: Number(champOrdre.value) || 0 }));
      rendre();
      champNom.value = '';
      champOrdre.value = '';
    } catch (e) {
      await alertModal(e.code === '23505' ? doublon : 'Erreur : ' + e.message);
    }
  });

  try {
    items = await lire();
    rendre();
  } catch (e) {
    conteneur.innerHTML = `<p class="error-msg">Erreur : ${esc(e.message)}</p>`;
  }
}
