// Outils communs aux pages du MJ : création d'éléments et fenêtres modales
// (jamais d'alert() ni de confirm() natifs).

export const el = (tag, props = {}, ...enfants) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...enfants.filter(e => e != null));
  return n;
};

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

// `overlay` est-elle la fenêtre du dessus ? Échap ne ferme que celle-là.
export const auPremierPlan = overlay =>
  [...document.querySelectorAll('.modal-overlay:not([hidden])')].at(-1) === overlay;

let numero = 0;

// Fenêtre modale : `contenu` est un nœud DOM ; chaque bouton { label, classe,
// valeur } la ferme en renvoyant sa valeur (null : annulé, comme Échap ou un clic
// à côté). `valider(valeur)` peut refuser la fermeture en renvoyant un message.
export function modale({ titre = null, contenu, boutons, valider }) {
  return new Promise(resolve => {
    const focusAvant = document.activeElement;
    const erreur = el('p', { className: 'modal-erreur', hidden: true });
    erreur.setAttribute('role', 'alert');
    const box = el('div', { className: 'modal-box' + (titre ? ' modal-large' : '') });
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    if (titre) {
      const h2 = el('h2', { className: 'modal-titre', id: `modale-titre-${++numero}`, textContent: titre });
      box.setAttribute('aria-labelledby', h2.id);
      box.append(h2);
    } else {
      box.setAttribute('aria-label', contenu.textContent);
    }
    const overlay = el('div', { className: 'modal-overlay' }, box);
    const fermer = valeur => {
      overlay.remove();
      document.removeEventListener('keydown', surTouche);
      if (focusAvant?.isConnected) focusAvant.focus();
      resolve(valeur);
    };
    const surTouche = e => { if (e.key === 'Escape' && auPremierPlan(overlay)) fermer(null); };
    const boutonsEls = boutons.map(b => {
      const btn = el('button', { type: 'button', className: b.classe, textContent: b.label });
      btn.addEventListener('click', () => {
        const message = b.valeur !== null && valider ? valider(b.valeur) : null;
        if (message) {
          erreur.textContent = message;
          erreur.hidden = false;
          return;
        }
        fermer(b.valeur);
      });
      return btn;
    });
    box.append(contenu, erreur, el('div', { className: 'modal-actions' }, ...boutonsEls));
    overlay.addEventListener('click', e => { if (e.target === overlay) fermer(null); });
    document.addEventListener('keydown', surTouche);
    document.body.append(overlay);
    boutonsEls[0].focus();
  });
}

// Remplace confirm() pour une suppression
export async function confirmModal(message) {
  return !!(await modale({
    contenu: el('p', { textContent: message }),
    boutons: [
      { label: 'Annuler', classe: 'btn-modal-cancel', valeur: null },
      { label: 'Supprimer', classe: 'btn-modal-confirm', valeur: true },
    ],
  }));
}

// Remplace alert() ; `details` : lignes affichées en liste sous le message
export async function alertModal(message, details = []) {
  await modale({
    contenu: el('div', {},
      el('p', { textContent: message }),
      details.length ? el('ul', { className: 'modal-details' }, ...details.map(d => el('li', { textContent: d }))) : null),
    boutons: [{ label: 'OK', classe: 'btn-modal-cancel', valeur: true }],
  });
}
