// Système de lancer de dés + composant toast

export function lancerDe(nombreFaces) {
  return Math.floor(Math.random() * nombreFaces) + 1;
}

let toastTimer = null;

export function lancerJet(modificateur, label) {
  return lancerJetConditionnel(modificateur, {}, label);
}

// Jet d20 avec bonus conditionnel : dé en plus (« 1d4 ») et/ou avantage (1)
// ou désavantage (-1). Sans l'un ni l'autre, le toast propose de lancer le
// second d20 après coup.
export function lancerJetConditionnel(modificateur, options, label) {
  const jet = calculerJetConditionnel(modificateur, options);
  afficherJetD20(label, jet, nouvelIdJet());
  return jet.total;
}

// Le même jet, sans toast ni journal.
export function calculerJetConditionnel(modificateur, { bonusDe = null, avantage = 0 } = {}) {
  const des = avantage ? [lancerDe(20), lancerDe(20)] : [lancerDe(20)];
  return resoudreJetD20({ des, avantage, modificateur, ...lancerBonusDe(bonusDe) });
}

function lancerBonusDe(bonusDe) {
  let bonus = 0;
  let detailBonus = '';
  const formule = bonusDe ? analyserFormule(bonusDe) : null;
  if (formule) {
    formule.des.forEach(({ n, f, signe }) => {
      const rouleaux = Array.from({ length: n }, () => lancerDe(f));
      bonus += signe * rouleaux.reduce((s, r) => s + r, 0);
      detailBonus += ` ${signe < 0 ? '−' : '+'} ${n}d${f} (${rouleaux.join('+')})`;
    });
    if (formule.constante) {
      bonus += formule.constante;
      detailBonus += ` ${formule.constante > 0 ? '+' : ''}${formule.constante}`;
    }
  }
  return { bonus, detailBonus };
}

// `totaux` suit l'ordre des lancers ; `garde` est l'indice du dé retenu.
function resoudreJetD20(lancer) {
  const { des, avantage, modificateur, bonus, detailBonus } = lancer;
  const d20 = avantage > 0 ? Math.max(...des) : avantage < 0 ? Math.min(...des) : des[0];
  const totaux = des.map(d => d + modificateur + bonus);
  const garde = des.indexOf(d20);
  const detail = (avantage
    ? `2d20 ${avantage > 0 ? 'av.' : 'désav.'} (${des.join(', ')})`
    : `1d20 (${d20})`)
    + ` ${modificateur >= 0 ? '+' : ''}${modificateur}${detailBonus}`;
  const classe = d20 === 20 ? 'critique' : d20 === 1 ? 'echec-critique' : '';
  return { total: totaux[garde], detail, classe, totaux, garde, lancer };
}

// Toast et journal d'un jet de d20. Sur un jet simple, les boutons du toast
// lancent le second dé : le premier est conservé, et la ligne du journal est
// mise à jour (même `id`).
function afficherJetD20(label, jet, id) {
  const { total, detail, classe, totaux, garde, lancer } = jet;
  const mention = classe === 'critique' ? ' — CRITIQUE !' : classe ? ' — Échec critique' : '';
  afficherToast(label, detail, `${total}${mention}`, classe, {
    id,
    ecarte: totaux.length > 1 ? { total: totaux[1 - garde], avant: garde === 1 } : null,
    relancer: lancer.avantage ? null : avantage => afficherJetD20(label,
      resoudreJetD20({ ...lancer, des: [...lancer.des, lancerDe(20)], avantage }), id),
  });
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

// d20 vu de face, suivi d'une flèche vers le haut (avantage) ou le bas.
function iconeD20(avantage) {
  const fleche = avantage > 0 ? 'M31 19V5M26.5 9.5L31 5l4.5 4.5' : 'M31 5v14M26.5 14.5L31 19l4.5-4.5';
  return '<svg viewBox="0 0 37 24" aria-hidden="true" focusable="false">' +
    '<path class="d20-contour" d="M12 1.5L21 6.75v10.5L12 22.5 3 17.25V6.75Z"/>' +
    '<path class="d20-aretes" d="M12 6.5L17.5 15.5h-11ZM12 1.5v5M21 6.75l-9-.25M3 6.75l9-.25' +
      'M21 6.75L17.5 15.5 21 17.25M3 6.75L6.5 15.5 3 17.25M12 22.5l5.5-7M12 22.5l-5.5-7"/>' +
    `<path class="d20-fleche" d="${fleche}"/>` +
  '</svg>';
}

// `ecarte` : total non retenu d'un jet à deux d20, affiché avant ou après l'autre.
// `relancer(±1)` : ajoute les boutons Désavantage / Avantage de part et d'autre.
function afficherToast(label, detail, total, classe, { id, ecarte = null, relancer = null } = {}) {
  journaliserJet({ id, label, detail, total, classe });
  let toast = document.getElementById('des-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'des-toast';
    toast.className = 'des-toast';
    toast.addEventListener('click', () => toast.classList.remove('visible'));
    document.body.appendChild(toast);
  }
  const htmlTotal = `<span class="toast-total">${echapper(total)}</span>`;
  const htmlEcarte = ecarte
    ? `<span class="toast-ecarte" title="Résultat non retenu">${echapper(ecarte.total)}</span>` : '';
  toast.innerHTML =
    `<span class="toast-label">${echapper(label)}</span>` +
    `<span class="toast-detail">${echapper(detail)}</span>` +
    `<span class="toast-totaux${ecarte ? ' double' : ''}">${
      (ecarte?.avant ? [htmlEcarte, htmlTotal] : [htmlTotal, htmlEcarte])
        .filter(Boolean).join('<span class="toast-sep" aria-hidden="true"></span>')}</span>`;
  if (relancer) {
    const bouton = (nom, avantage) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `toast-relance ${avantage > 0 ? 'av' : 'desav'}`;
      b.innerHTML = iconeD20(avantage);
      b.title = `${nom} : lancer un second d20`;
      b.setAttribute('aria-label', b.title);
      b.addEventListener('click', e => { e.stopPropagation(); relancer(avantage); });
      return b;
    };
    toast.prepend(bouton('Désavantage', -1));
    toast.append(bouton('Avantage', 1));
  }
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

const nouvelIdJet = () => `${Date.now()}-${Math.random()}`;

// Ajoute un jet en tête du journal, ou met à jour la ligne portant déjà cet
// `id` (second dé d'un avantage / désavantage). Exportée pour les jets qui n'affichent pas
// de toast (ex. dés de vie du repos court).
export function journaliserJet({ id = nouvelIdJet(), label, detail = '', total = '', classe = '' }) {
  const liste = lireJournal();
  const jet = { id, t: Date.now(), label: String(label ?? ''), detail: String(detail), total: String(total), classe };
  const existant = liste.findIndex(j => j.id === id);
  if (existant >= 0) liste[existant] = { ...jet, t: liste[existant].t };
  else liste.unshift(jet);
  ecrireJournal(liste.slice(0, JOURNAL_MAX));
}

export function viderJournal() {
  ecrireJournal([]);
}

// Branche le bouton d'ouverture et la modale du journal. `autresJets` ({ lire,
// vider }) mêle aux jets de l'onglet ceux d'une autre source : les réponses des
// joueurs, côté MJ. Renvoie { rendre }, à appeler quand cette source change.
export function initJournalJets({ bouton, modale, liste, btnVider, btnFermer, compteur, autresJets = null }) {
  if (!bouton || !modale || !liste) return;

  const lireTout = () => {
    if (!autresJets) return lireJournal();
    const autres = autresJets.lire();
    const ids = new Set(autres.map(j => j.id));
    return [...autres, ...lireJournal().filter(j => !ids.has(j.id))].sort((a, b) => b.t - a.t);
  };

  const rendre = () => {
    const jets = lireTout();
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
  btnVider?.addEventListener('click', () => { autresJets?.vider(); viderJournal(); });
  modale.addEventListener('click', e => { if (e.target === modale) fermer(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modale.hidden) fermer(); });
  document.addEventListener(JOURNAL_EVENT, rendre);
  rendre();
  return { rendre };
}
