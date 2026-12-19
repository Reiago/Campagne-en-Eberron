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
  afficherToast(
    `<span class="toast-label">${label}</span>` +
    `<span class="toast-detail">1d20 (${d20}) ${signe}${modificateur}</span>` +
    `<span class="toast-total">${total}${mention}</span>`,
    classe
  );
  return total;
}

// Jet d20 avec bonus conditionnel : dé en plus (« 1d4 ») et/ou avantage (1)
// ou désavantage (-1).
export function lancerJetConditionnel(modificateur, { bonusDe = null, avantage = 0 } = {}, label) {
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

  const total = d20 + modificateur + bonus;
  const classe = d20 === 20 ? 'critique' : d20 === 1 ? 'echec-critique' : '';
  const mention = d20 === 20 ? ' — CRITIQUE !' : d20 === 1 ? ' — Échec critique' : '';
  afficherToast(
    `<span class="toast-label">${label}</span>` +
    `<span class="toast-detail">${detail}</span>` +
    `<span class="toast-total">${total}${mention}</span>`,
    classe
  );
  return total;
}

// Jet de sauvegarde contre la mort (d20 sans modificateur, mention spéciale)
export function lancerJetMort(label) {
  const d20 = lancerDe(20);
  const classe = d20 === 20 ? 'critique' : d20 === 1 ? 'echec-critique' : '';
  const mention = d20 === 20 ? ' — CRITIQUE !' : d20 === 1 ? ' — Échec critique' : (d20 >= 10 ? ' — Succès' : ' — Échec');
  afficherToast(
    `<span class="toast-label">${label}</span>` +
    `<span class="toast-detail">1d20</span>` +
    `<span class="toast-total">${d20}${mention}</span>`,
    classe
  );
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
  afficherToast(
    `<span class="toast-label">${label}</span>` +
    `<span class="toast-detail">${detail}${bonusStr}</span>` +
    `<span class="toast-total">${total}</span>`,
    ''
  );
  return total;
}

function afficherToast(html, classe) {
  let toast = document.getElementById('des-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'des-toast';
    toast.className = 'des-toast';
    toast.addEventListener('click', () => toast.classList.remove('visible'));
    document.body.appendChild(toast);
  }
  toast.innerHTML = html;
  toast.className = 'des-toast visible' + (classe ? ' ' + classe : '');
  clearTimeout(toastTimer);
}
