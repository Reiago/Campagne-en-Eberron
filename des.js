// Système de lancer de dés + composant toast

export function lancerDe(nombreFaces) {
  return Math.floor(Math.random() * nombreFaces) + 1;
}

let toastTimer = null;

export function lancerJet(modificateur, label) {
  const d20 = lancerDe(20);
  const total = d20 + modificateur;
  const signe = modificateur >= 0 ? '+' : '';
  const classe = d20 === 20 ? 'critique' : d20 === 1 ? 'echec-critique' : '';
  const mention = d20 === 20 ? ' — CRITIQUE !' : d20 === 1 ? ' — Échec critique' : '';
  afficherToast(label, `1d20 (${d20}) ${signe}${modificateur}`, `${total}${mention}`, classe);
  return total;
}

// Jet d20 avec bonus conditionnel : dé en plus (« 1d4 ») et/ou avantage (1)
// ou désavantage (-1).
export function lancerJetConditionnel(modificateur, options, label) {
  const { total, detail, classe } = calculerJetConditionnel(modificateur, options);
  const mention = classe === 'critique' ? ' — CRITIQUE !' : classe ? ' — Échec critique' : '';
  afficherToast(label, detail, `${total}${mention}`, classe);
  return total;
}

// Le même jet, sans toast ni journal.
export function calculerJetConditionnel(modificateur, { bonusDe = null, avantage = 0 } = {}) {
  const d1 = lancerDe(20);
  const d2 = avantage ? lancerDe(20) : null;
  const d20 = avantage > 0 ? Math.max(d1, d2) : avantage < 0 ? Math.min(d1, d2) : d1;
  let detail = avantage
    ? `2d20 ${avantage > 0 ? 'av.' : 'désav.'} (${d1}, ${d2})`
    : `1d20 (${d20})`;
  detail += ` ${modificateur >= 0 ? '+' : ''}${modificateur}`;

  let bonus = 0;
  const formule = bonusDe ? analyserFormule(bonusDe) : null;
  if (formule) {
    formule.des.forEach(({ n, f, signe }) => {
      const rouleaux = Array.from({ length: n }, () => lancerDe(f));
      bonus += signe * rouleaux.reduce((s, r) => s + r, 0);
      detail += ` ${signe < 0 ? '−' : '+'} ${n}d${f} (${rouleaux.join('+')})`;
    });
    if (formule.constante) {
      bonus += formule.constante;
      detail += ` ${formule.constante > 0 ? '+' : ''}${formule.constante}`;
    }
  }

  const classe = d20 === 20 ? 'critique' : d20 === 1 ? 'echec-critique' : '';
  return { total: d20 + modificateur + bonus, detail, classe };
}

// Jet de sauvegarde contre la mort (d20 sans modificateur, mention spéciale)
export function lancerJetMort(label) {
  const d20 = lancerDe(20);
  const classe = d20 === 20 ? 'critique' : d20 === 1 ? 'echec-critique' : '';
  const mention = d20 === 20 ? ' — CRITIQUE !' : d20 === 1 ? ' — Échec critique' : (d20 >= 10 ? ' — Succès' : ' — Échec');
  afficherToast(label, '1d20', `${d20}${mention}`, classe);
  return d20;
}

// Découpe une formule « 1d8 », « 2d6+3 », « 1d4+1d6+2 », « 1d8-1 » en termes.
// Renvoie null si la formule n'est pas reconnue.
export function analyserFormule(formule) {
  const brut = String(formule ?? '').replace(/\s+/g, '').toLowerCase();
  if (!brut) return null;
  const termes = brut.match(/[+-]?[^+-]+/g);
  if (!termes || termes.join('') !== brut) return null;
  const des = [];
  let constante = 0;
  for (const t of termes) {
    const signe = t.startsWith('-') ? -1 : 1;
    const corps = t.replace(/^[+-]/, '');
    const m = /^(\d*)d(\d+)$/.exec(corps);
    if (m) {
      const n = m[1] === '' ? 1 : parseInt(m[1], 10);
      const f = parseInt(m[2], 10);
      if (n < 1 || n > 100 || f < 1) return null;
      des.push({ n, f, signe });
    } else if (/^\d+$/.test(corps)) {
      constante += signe * parseInt(corps, 10);
    } else {
      return null;
    }
  }
  return { des, constante };
}

// Lance une formule de dégâts (un ou plusieurs dés, constantes comprises)
// et ajoute bonusTotal.
export function lancerDegats(de, bonusTotal, label) {
  const formule = analyserFormule(de);
  let sommeDes = 0;
  let detail = `${de} (?)`;
  let bonus = bonusTotal;
  if (formule) {
    bonus += formule.constante;
    detail = formule.des.map(({ n, f, signe }, i) => {
      const rouleaux = Array.from({ length: n }, () => lancerDe(f));
      sommeDes += signe * rouleaux.reduce((s, r) => s + r, 0);
      const prefixe = i === 0 ? (signe < 0 ? '−' : '') : (signe < 0 ? ' − ' : ' + ');
      return `${prefixe}${n}d${f} (${rouleaux.join('+')})`;
    }).join('');
  }
  const total = sommeDes + bonus;
  const signe = bonus >= 0 ? '+' : '';
  const bonusStr = bonus !== 0 || !formule?.des.length ? ` ${signe}${bonus}` : '';
  afficherToast(label, `${detail}${bonusStr}`, `${total}`, '');
  return total;
}

function echapper(texte) {
  return String(texte ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function afficherToast(label, detail, total, classe) {
  journaliserJet({ label, detail, total, classe });
  let toast = document.getElementById('des-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'des-toast';
    toast.className = 'des-toast';
    toast.addEventListener('click', () => toast.classList.remove('visible'));
    document.body.appendChild(toast);
  }
  toast.innerHTML =
    `<span class="toast-label">${echapper(label)}</span>` +
    `<span class="toast-detail">${echapper(detail)}</span>` +
    `<span class="toast-total">${echapper(total)}</span>`;
  toast.className = 'des-toast visible' + (classe ? ' ' + classe : '');
  clearTimeout(toastTimer);
}

// ── Journal des jets de la session ────────────────────────────────────────────
// Rien en base : les jets sont gardés dans le sessionStorage de l'onglet
// (une liste par fiche), donc conservés en changeant de page mais perdus à la
// fermeture de l'onglet.
const JOURNAL_MAX = 50;
const JOURNAL_EVENT = 'journal-jets-maj';

function cleJournal() {
  const id = new URLSearchParams(window.location.search).get('id') || 'sans-fiche';
  return 'journal-jets-' + id;
}

export function lireJournal() {
  try {
    const liste = JSON.parse(sessionStorage.getItem(cleJournal()) || '[]');
    return Array.isArray(liste) ? liste : [];
  } catch {
    return [];
  }
}

function ecrireJournal(liste) {
  try { sessionStorage.setItem(cleJournal(), JSON.stringify(liste)); } catch { /* stockage plein ou bloqué */ }
  document.dispatchEvent(new CustomEvent(JOURNAL_EVENT));
}

// Ajoute un jet en tête du journal. Exportée pour les jets qui n'affichent pas
// de toast (ex. dés de vie du repos court).
export function journaliserJet({ label, detail = '', total = '', classe = '' }) {
  const liste = lireJournal();
  liste.unshift({ t: Date.now(), label: String(label ?? ''), detail: String(detail), total: String(total), classe });
  ecrireJournal(liste.slice(0, JOURNAL_MAX));
}

export function viderJournal() {
  ecrireJournal([]);
}

// Branche le bouton d'ouverture et la modale du journal.
export function initJournalJets({ bouton, modale, liste, btnVider, btnFermer, compteur }) {
  if (!bouton || !modale || !liste) return;

  const rendre = () => {
    const jets = lireJournal();
    if (compteur) {
      compteur.textContent = jets.length ? String(jets.length) : '';
      compteur.hidden = !jets.length;
    }
    if (btnVider) btnVider.disabled = !jets.length;
    if (!jets.length) {
      liste.innerHTML = '<li class="journal-vide">Aucun jet pour le moment.</li>';
      return;
    }
    liste.innerHTML = jets.map(j => {
      const heure = new Date(j.t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      return `<li class="journal-jet${j.classe ? ' ' + echapper(j.classe) : ''}">` +
        `<span class="journal-heure">${heure}</span>` +
        `<span class="journal-corps">` +
          `<span class="journal-label">${echapper(j.label)}</span>` +
          `<span class="journal-detail">${echapper(j.detail)}</span>` +
        `</span>` +
        `<span class="journal-total">${echapper(j.total)}</span>` +
      `</li>`;
    }).join('');
  };

  const fermer = () => { modale.hidden = true; bouton.focus(); };

  bouton.addEventListener('click', () => { rendre(); modale.hidden = false; btnFermer?.focus(); });
  btnFermer?.addEventListener('click', fermer);
  btnVider?.addEventListener('click', () => viderJournal());
  modale.addEventListener('click', e => { if (e.target === modale) fermer(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modale.hidden) fermer(); });
  document.addEventListener(JOURNAL_EVENT, rendre);
  rendre();
}
