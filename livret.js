// ── Livret A6 imprimable d'une fiche de personnage ────────────────────────────
// Le livret sert à la table : les valeurs calculées sont celles de la fiche sans
// état temporaire, et ce qui change en jeu (PV, emplacements, utilisations…) est
// imprimé en cases vides, à remplir au crayon.

import { requireAuth, isMJ } from './auth.js';
import {
  getPersonnage, getPersonnageById, getCaracteristiques, getCompetences, getArmes, getEquipement,
  getEquipementTags, getSorts, getEmplacementsSorts, getCapacites, getEtats, getCompagnons,
  getRacesCatalogue, getClassesCatalogue,
} from './db.js';
import {
  STATS, STAT_LABELS, COMP_CARAC, COMP_LABELS, normaliserNom, modificateur, bonusMaitrise, caCalculee, sommeBonusCA,
  pvParNiveau, bonusCompetence, perceptionPassive, ddSorts, bonusAttaqueSorts, bonusToucher,
  sautLongueur, sautHauteur, chargeMax, attaqueADistance,
} from './calculs.js';
import {
  PORTRAITS, UNITE_FORMATTERS, NIVEAUX_SORTS_LABELS, RECHARGEMENTS, SOURCES_SORTS, ARMES_CONCERNEES,
  ARMURE_PAR_DEFAUT, ORIGINE_LABELS, TAUX_PC, capitaliser, fmt, fmtMetres, formatBonusDegats,
} from './fiche-commun.js';
import { el } from './mj-commun.js';
import { composer, creerPage, imposer, PAGES_PAR_FEUILLE } from './livret-composition.js';
import { initDemandesJoueur } from './demandes-jets.js';

const $ = id => document.getElementById(id);
const CLE_OPTIONS = 'livret-options';
const NB_CASES_MAX = 12; // au-delà, un compteur à remplir remplace les cases

// ── Chargement ─────────────────────────────────────────────────────────────────
const user = await requireAuth('login.html');
if (!user) throw new Error('Non authentifié');
initDemandesJoueur(user).catch(() => {});

const ficheId = new URLSearchParams(window.location.search).get('id');
if (ficheId) $('btn-retour').href = 'fiche.html?id=' + encodeURIComponent(ficheId);

let fiche = null;
try {
  fiche = await chargerFiche();
  if (!fiche) {
    $('livret-message').textContent = await isMJ(user)
      ? 'Aucun personnage n\'est associé à ce compte. Ouvrez une fiche depuis l\'espace du maître du jeu, puis son livret.'
      : 'Aucun personnage n\'est associé à votre compte pour le moment.';
  }
} catch (err) {
  console.error('[livret]', err);
  $('livret-message').textContent = ['PGRST116', '22P02'].includes(err.code)
    ? 'Cette fiche est introuvable, ou votre compte n\'y a pas accès.'
    : 'Impossible de charger la fiche : ' + err.message;
}

async function chargerFiche() {
  const perso = ficheId ? await getPersonnageById(ficheId) : await getPersonnage(user.id);
  if (!perso) return null;
  const [carac, competences, armes, equipement, liensTags, sorts, emplacements, capacites, etats, compagnons, races, classes] =
    await Promise.all([
      getCaracteristiques(perso.id), getCompetences(perso.id), getArmes(perso.id), getEquipement(perso.id),
      getEquipementTags(perso.id), getSorts(perso.id), getEmplacementsSorts(perso.id), getCapacites(perso.id),
      // Tolérant, comme la fiche : ces tables peuvent manquer sur une base pas encore migrée.
      getEtats(perso.id).catch(() => []), getCompagnons(perso.id).catch(() => []),
      getRacesCatalogue(), getClassesCatalogue(),
    ]);
  const tagsParObjet = {};
  liensTags.forEach(l => (tagsParObjet[l.equipement_id] ??= []).push(l.tag));
  return {
    perso, carac, competences, armes, equipement, tagsParObjet, sorts, emplacements, capacites, etats, compagnons,
    niveau: perso.niveau ?? 1,
    race: races.find(r => r.id === perso.race_id)?.nom ?? '',
    classe: classes.find(c => c.id === perso.classe_id)?.nom ?? '',
  };
}

// ── Petits éléments ────────────────────────────────────────────────────────────
const plein = v => v !== false && String(v ?? '').trim() !== '';
const div = (className, ...enfants) => el('div', { className }, ...enfants);
const span = (className, textContent) => el('span', { className, textContent });
const joindre = morceaux => morceaux.filter(plein).join(' · ');

const caseVide = (cochee = false) => span('l-case' + (cochee ? ' cochee' : ''), '');
const ronds = n => Array.from({ length: n }, () => span('l-case ronde', ''));

function cases(n) {
  if (n > NB_CASES_MAX) return span('l-compteur', `……… / ${n}`);
  return el('span', { className: 'l-cases' }, ...Array.from({ length: n }, () => caseVide()));
}

const tuile = (label, valeur, classe = '') =>
  div(('l-tuile ' + classe).trim(), span('l-tuile-val', valeur), span('l-tuile-label', label));

const sousTitre = texte => ({ noeud: el('h3', { className: 'l-sous-titre', textContent: texte }), lier: true });

// Élément de liste : nom, repères à droite (cases, « Passif »…), précisions, texte.
// Le texte se poursuit au besoin sur la page suivante, sous le nom répété.
function entree({ nom, avant = null, droite = null, meta = '', texte = '', classe = '' }) {
  const creer = (morceau, suite) => div(('l-entree ' + classe).trim(),
    div('l-entree-tete',
      suite ? null : avant?.(),
      span('l-entree-nom', suite ? `${nom} (suite)` : nom),
      suite ? null : droite?.()),
    !suite && meta ? el('p', { className: 'l-meta', textContent: meta }) : null,
    morceau ? el('p', { className: 'l-texte', textContent: morceau }) : null);
  const propre = (texte ?? '').trim();
  return propre ? { texte: propre, creer } : { noeud: creer('', false) };
}

function champTexte(titre, texte) {
  return entree({ nom: titre, texte, classe: 'l-champ' });
}

// ── Couverture ─────────────────────────────────────────────────────────────────
function pageCouverture({ perso, race, classe, niveau }) {
  const page = creerPage('couverture');
  const portrait = PORTRAITS.find(p => p.motif.test(perso.nom ?? ''));
  const classeComplete = classe + (plein(perso.sous_classe) ? ` (${perso.sous_classe.trim()})` : '');
  page.append(div('couv-cadre',
    span('couv-campagne', 'Eberron'),
    portrait
      ? el('img', { className: 'couv-portrait', src: `images/protagonistes/${portrait.fichier}.webp`, alt: '' })
      : div('couv-portrait couv-portrait-vide'),
    el('h1', { className: 'couv-nom', textContent: perso.nom || 'Personnage' }),
    el('p', { className: 'couv-ligne', textContent: joindre([classeComplete, `Niveau ${niveau}`]) }),
    el('p', { className: 'couv-ligne', textContent: joindre([race, perso.marque_draconique]) }),
    plein(perso.devise) ? el('p', { className: 'couv-devise', textContent: `« ${perso.devise.trim()} »` }) : null));
  return page;
}

// ── Valeurs calculées (mêmes règles que la fiche) ──────────────────────────────
const mod = (f, stat) => modificateur(f.carac[stat] ?? 10);
const aTag = (f, objet, systeme) => (f.tagsParObjet[objet.id] ?? []).some(t => t.systeme === systeme);

function calculPVMax(f) {
  const { perso, niveau } = f;
  const faces = parseInt((perso.type_de_vie ?? 'd8').slice(1), 10);
  const jets = Array.isArray(perso.pv_niveaux_roules) ? perso.pv_niveaux_roules : [];
  let total = 0;
  for (let i = 0; i < niveau; i++) {
    const de = i === 0 ? faces : jets[i] > 0 ? jets[i] : Math.floor(faces / 2) + 1;
    total += pvParNiveau(de, mod(f, 'constitution'), Number(perso.bonus_pv_par_niveau) || 0);
  }
  return total;
}

function calculCA(f) {
  const { perso } = f;
  const portes = f.equipement.filter(o => o.equipe && aTag(f, o, 'armure'));
  const bouclier = portes.find(o => o.armure_type === 'bouclier');
  const armure = portes.find(o => o.armure_type !== 'bouclier');
  const valeur = o => (o.armure_ca ?? (o.armure_type === 'bouclier' ? 2 : ARMURE_PAR_DEFAUT.armure_ca)) + (o.armure_bonus ?? 0);
  const bonus = Array.isArray(perso.bonus_ca_optionnels) ? perso.bonus_ca_optionnels : [];
  const type = armure ? armure.armure_type || ARMURE_PAR_DEFAUT.armure_type : perso.type_armure ?? 'sans';
  const total = caCalculee(type, armure ? valeur(armure) : perso.bonus_armure ?? 0, mod(f, 'dexterite'),
    sommeBonusCA(bonus) + (bouclier ? valeur(bouclier) : 0));
  const inclus = [
    armure?.nom ?? (type === 'sans' ? 'Sans armure' : 'Armure naturelle ou magique'),
    bouclier?.nom,
    ...bonus.filter(b => b.actif && Number(b.bonus)).map(b => `${b.nom || 'Bonus'} ${fmt(Number(b.bonus))}`),
  ];
  return { total, inclus, enPlus: bonus.filter(b => !b.actif && Number(b.bonus)) };
}

function vitesses({ perso }) {
  const base = Number(perso.vitesse_base_m ?? 9);
  return [
    ['Marche', base],
    ['Nage', perso.vitesse_nage_m ?? base / 2],
    ['Escalade', perso.vitesse_escalade_m ?? base / 2],
    ['Vol', perso.vitesse_vol_m],
  ].filter(([, v]) => v != null);
}

const texteCondition = c => [c?.bonus_de && '+' + String(c.bonus_de).replace(/^\+/, ''), c?.condition].filter(plein).join(' ');

// ── Sections ───────────────────────────────────────────────────────────────────
function sectionCombat(f) {
  const { perso, carac, niveau } = f;
  const ca = calculCA(f);
  const enMetres = v => Math.round(v * 0.3 * 10) / 10;
  const force = carac.force ?? 10;
  const saut = (pieds, bonus) => fmtMetres(Math.max(0, Math.round((enMetres(pieds) + (Number(bonus) || 0)) * 100) / 100));
  const longueur = elan => saut(sautLongueur(force, elan), perso.bonus_saut_longueur_m);
  const hauteur = elan => saut(sautHauteur(mod(f, 'force'), elan), perso.bonus_saut_hauteur_m);
  const perception = f.competences.find(c => normaliserNom(c.nom) === 'perception');
  const blocs = [
    { noeud: div('l-tuiles',
      tuile('Classe d\'armure', String(ca.total), 'forte'),
      tuile('Initiative', fmt(mod(f, 'dexterite'))),
      tuile('Vitesse', fmtMetres(perso.vitesse_base_m ?? 9)),
      tuile('Maîtrise', fmt(bonusMaitrise(niveau))),
      tuile('Perception passive', String(perceptionPassive(mod(f, 'sagesse'), perception?.maitrise, perception?.expertise, niveau)))) },
    { noeud: el('p', { className: 'l-meta', textContent: 'CA : ' + ca.inclus.filter(plein).join(', ') }) },
  ];
  if (ca.enPlus.length) {
    blocs.push({ noeud: div('l-options', ...ca.enPlus.map(b =>
      el('span', {}, caseVide(), ` ${b.nom || 'Bonus'} : CA ${fmt(Number(b.bonus))}`))) });
  }
  blocs.push(
    { noeud: div('l-pv',
      div('l-pv-champ', span('l-tuile-label', 'PV actuels'), span('l-pv-max', `/ ${calculPVMax(f)}`)),
      div('l-pv-champ temp', span('l-tuile-label', 'PV temporaires'))) },
    { noeud: div('l-suivi',
      div('l-suivi-ligne', span('l-suivi-nom', `Dés de vie (${perso.type_de_vie ?? 'd8'})`), cases(niveau)),
      div('l-suivi-ligne', span('l-suivi-nom', 'Sauvegardes contre la mort'),
        el('span', { className: 'l-cases' }, 'Succès ', ...ronds(3), ' Échecs ', ...ronds(3))),
      div('l-suivi-ligne', span('l-suivi-nom', 'Inspiration'), cases(1))) },
    { noeud: div('l-caracs', ...STATS.map(stat => {
      const maitrise = !!carac['maitrise_jds_' + stat];
      const condition = texteCondition((carac.jds_conditions ?? {})[stat]);
      return div('l-carac',
        span('l-carac-nom', STAT_LABELS[stat]),
        span('l-carac-mod', fmt(mod(f, stat))),
        span('l-carac-val', String(carac[stat] ?? 10)),
        el('span', { className: 'l-carac-jds' }, caseVide(maitrise),
          ` Sauv. ${fmt(mod(f, stat) + (maitrise ? bonusMaitrise(niveau) : 0))}`),
        condition ? span('l-carac-cond', condition) : null);
    })) },
    { noeud: div('l-infos',
      ...[
        ['Vitesses', vitesses(f).map(([nom, v]) => `${nom} ${fmtMetres(v)}`).join(', ')],
        ['Saut en longueur', `${longueur(true)} avec élan, ${longueur(false)} sans`],
        ['Saut en hauteur', `${hauteur(true)} avec élan, ${hauteur(false)} sans`],
        ['Charge maximale', `${chargeMax(force).toLocaleString('fr-FR')} kg`],
      ].map(([nom, valeur]) => el('p', {}, el('strong', { textContent: nom + ' : ' }), valeur))) });
  return { titre: 'Combat', blocs, nouvellePage: true };
}

function sectionCompetences(f) {
  const { perso, niveau } = f;
  const lignes = f.competences.map(c => {
    const cle = normaliserNom(c.nom);
    const stat = COMP_CARAC[cle];
    const condition = texteCondition(c);
    return el('tr', {},
      el('td', { className: 'l-comp-cases' }, caseVide(c.maitrise || c.expertise), c.expertise ? caseVide(true) : null),
      el('td', {}, COMP_LABELS[cle] ?? capitaliser(c.nom), ' ', span('l-discret', (STAT_LABELS[stat] ?? '').slice(0, 3)),
        condition ? span('l-comp-cond', ' ' + condition) : null),
      el('td', { className: 'l-comp-val', textContent: fmt(bonusCompetence(mod(f, stat), c.maitrise, c.expertise, niveau)) }));
  });
  const blocs = [
    { noeud: el('table', { className: 'l-competences' }, el('tbody', {}, ...lignes)) },
    { noeud: el('p', { className: 'l-meta', textContent: 'Une case pleine : maîtrise. Deux : expertise.' }) },
  ];
  if (plein(perso.maitrises_langues)) blocs.push(champTexte('Maîtrises et langues', perso.maitrises_langues));
  return { titre: 'Compétences', blocs, nouvellePage: true };
}

// Attaques groupées par arme, dans l'ordre de la fiche : équipées, corps à corps, distance.
function sectionArmes(f) {
  if (!f.armes.length && !f.etats.length) return null;
  const { niveau } = f;
  const attaques = f.armes.map((arme, ordre) => {
    const objet = f.equipement.find(o => o.id === arme.equipement_id);
    return { arme, objet, ordre, distance: attaqueADistance(arme, objet?.nom || arme.nom) };
  });
  const groupes = new Map();
  attaques.forEach(a => {
    const cle = a.objet?.id ?? a.arme.id;
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(a);
  });
  const ligne = ({ arme, objet }) => {
    const m = mod(f, arme.caracteristique ?? 'force');
    const toucher = bonusToucher(m, arme.maitrise ?? false, arme.bonus_magie ?? 0, arme.bonus_special ?? 0, niveau);
    const degats = m + (arme.bonus_magie ?? 0) + (arme.bonus_degats_special ?? 0);
    const nom = objet?.nom || arme.nom || 'Arme';
    const cond = (arme.degats_conditionnels ?? '').trim().replace(/^\+/, '');
    return { noeud: div('l-arme',
      div('l-arme-nom', span('l-entree-nom', plein(arme.libelle) ? `${nom} (${arme.libelle.trim()})` : nom),
        el('p', { className: 'l-meta', textContent: joindre([capitaliser(arme.type_degats), arme.portee,
          cond && `+${cond}${plein(arme.degats_conditionnels_note) ? ` : ${arme.degats_conditionnels_note.trim()}` : ''}`]) })),
      span('l-arme-val', fmt(toucher)),
      span('l-arme-val degats', (arme.de_degats || '1d6') + (degats ? fmt(degats) : ''))) };
  };
  const liste = [...groupes.values()];
  liste.forEach(g => g.sort((a, b) => a.distance - b.distance || a.ordre - b.ordre));
  liste.sort((a, b) => a[0].distance - b[0].distance);
  const equipees = liste.filter(g => g[0].objet?.equipe);
  const autres = liste.filter(g => !g[0].objet?.equipe);

  const blocs = [];
  if (f.armes.length) {
    blocs.push({ noeud: div('l-arme l-arme-entete', span('l-arme-nom', ''), span('l-arme-val', 'Toucher'),
      span('l-arme-val degats', 'Dégâts')), lier: true });
  }
  if (equipees.length) blocs.push(sousTitre('Équipées'), ...equipees.flat().map(ligne));
  if (autres.length) blocs.push(...(equipees.length ? [sousTitre('Autres armes')] : []), ...autres.flat().map(ligne));
  if (f.etats.length) {
    blocs.push(sousTitre('États activables'), ...f.etats.map(e => entree({
      nom: e.nom, avant: () => caseVide(), meta: resumeEtat(e), texte: e.effets,
    })));
  }
  return { titre: f.armes.length ? 'Armes' : 'États', blocs };
}

function resumeEtat(e) {
  const vitesse = Number(e.bonus_vitesse_m);
  const cible = e.armes_concernees && e.armes_concernees !== 'toutes'
    ? ` (${ARMES_CONCERNEES[e.armes_concernees].replace(/^A/, 'a')})` : '';
  const armes = [
    Number(e.bonus_toucher) ? fmt(Number(e.bonus_toucher)) + ' au toucher' : '',
    plein(e.bonus_degats) ? formatBonusDegats(e.bonus_degats) + ' aux dégâts' : '',
  ].filter(Boolean).join(', ');
  return joindre([
    Number(e.bonus_ca) ? fmt(Number(e.bonus_ca)) + ' CA' : '',
    vitesse ? (vitesse > 0 ? '+' : '') + fmtMetres(vitesse) : '',
    armes && armes + cible,
  ]);
}

// Cases d'utilisation et rechargement d'un sort inné ou d'une capacité.
const utilisations = (max, rechargement) => el('span', { className: 'l-utilisations' },
  cases(max), rechargement ? span('l-discret', RECHARGEMENTS[rechargement] ?? rechargement) : null);

function sectionSorts(f, { descriptions }) {
  const { perso } = f;
  const emplacements = f.emplacements.filter(e => e.niveau_sort > 0 && e.max_emplacements > 0);
  if (!f.sorts.length && !emplacements.length) return null;

  const blocs = [];
  const incantation = perso.caracteristique_incantation;
  if (incantation) {
    const bm = bonusMaitrise(f.niveau);
    blocs.push({ noeud: div('l-tuiles',
      tuile('DD des sorts', String(ddSorts(bm, mod(f, incantation)))),
      tuile('Attaque de sort', fmt(bonusAttaqueSorts(bm, mod(f, incantation)))),
      tuile('Incantation', STAT_LABELS[incantation] ?? incantation, 'texte')) });
  }
  if (emplacements.length) {
    blocs.push({ noeud: div('l-suivi', ...emplacements.map(e => div('l-suivi-ligne',
      span('l-suivi-nom', `Emplacements de niveau ${e.niveau_sort}`), cases(e.max_emplacements)))) });
  }
  // Sorts mineurs, sorts innés et classes à sorts connus : rien à préparer.
  const sansPreparation = s => (s.source ?? 'classe') !== 'classe' || !s.niveau_sort || perso.sorts_connus_max != null;
  if (f.sorts.some(s => !sansPreparation(s))) {
    blocs.push({ noeud: el('p', { className: 'l-meta', textContent: 'Case pleine : sort préparé au moment de l\'impression.' }) });
  }
  for (let niveau = 0; niveau <= 9; niveau++) {
    const liste = f.sorts.filter(s => (s.niveau_sort ?? 0) === niveau)
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    if (!liste.length) continue;
    blocs.push(sousTitre(NIVEAUX_SORTS_LABELS[niveau]));
    liste.forEach(s => {
      const inne = (s.source ?? 'classe') !== 'classe';
      const max = s.max_utilisations ?? 1;
      const composantes = [s.composante_v && 'V', s.composante_s && 'S', s.composante_m && 'M'].filter(Boolean).join(', ');
      blocs.push(entree({
        nom: s.nom || 'Sort',
        avant: sansPreparation(s) ? null : () => caseVide(s.prepare),
        droite: inne ? () => (max === 0 ? span('l-discret', 'À volonté') : utilisations(max, s.rechargement)) : null,
        meta: joindre([
          inne && (SOURCES_SORTS[s.source] ?? s.source), s.temps_incantation, s.portee, s.duree,
          s.concentration && 'Concentration',
          composantes + (plein(s.composante_materielle) ? ` (${s.composante_materielle.trim()})` : ''),
        ]),
        texte: descriptions ? s.description : '',
      }));
    });
  }
  return { titre: 'Sorts', blocs };
}

function sectionCapacites(f, { descriptions }) {
  if (!f.capacites.length) return null;
  const passive = c => !c.max_utilisations && !plein(c.action_requise);
  const liste = [...f.capacites.filter(c => !passive(c)), ...f.capacites.filter(passive)];
  return {
    titre: 'Capacités',
    blocs: liste.map(c => entree({
      nom: c.nom || 'Capacité',
      droite: () => (c.max_utilisations
        ? utilisations(c.max_utilisations, c.rechargement)
        : span('l-discret', passive(c) ? 'Passif' : 'À volonté')),
      meta: joindre([ORIGINE_LABELS[c.origine] ?? c.origine, c.action_requise, c.duree, c.de,
        c.pv_temporaires && `${c.pv_temporaires} PV temp.`]),
      texte: descriptions ? c.description : '',
    })),
  };
}

function sectionCompagnons(f) {
  if (!f.compagnons.length) return null;
  const blocs = f.compagnons.flatMap(c => [
    { noeud: div('l-compagnon',
      span('l-entree-nom', c.nom),
      span('l-meta', joindre([
        c.ca != null && `CA ${c.ca}`,
        c.vitesse_m != null && `Vitesse ${fmtMetres(c.vitesse_m)}`,
        c.pv_max != null && `PV ……… / ${c.pv_max}`,
      ]))), lier: plein(c.attaques) || plein(c.description) },
    ...(plein(c.attaques) ? [champTexte('Attaques', c.attaques)] : []),
    ...(plein(c.description) ? [champTexte('Description', c.description)] : []),
  ]);
  return { titre: 'Compagnons', blocs };
}

function sectionEquipement(f, { descriptions }) {
  if (!f.equipement.length) return null;
  const denomination = o => (aTag(f, o, 'monnaie')
    ? Object.keys(TAUX_PC).find(k => TAUX_PC[k] === o.valeur_pc) : undefined);
  const totaux = { pp: 0, po: 0, pe: 0, pa: 0, pc: 0 };
  f.equipement.forEach(o => { const d = denomination(o); if (d) totaux[d] += o.quantite ?? 0; });

  const objets = f.equipement.filter(o => !denomination(o))
    .sort((a, b) => (a.nom ?? '').localeCompare(b.nom ?? '', 'fr'));
  const presents = new Set(objets.map(o => o.id));
  const parent = o => {
    const id = (f.tagsParObjet[o.id] ?? []).find(t => t.conteneur_equipement_id)?.conteneur_equipement_id;
    return id !== o.id && presents.has(id) ? id : null;
  };
  const blocs = [{ noeud: div('l-tuiles l-monnaie', ...Object.entries(totaux).map(([k, v]) => tuile(k.toUpperCase(), String(v)))) }];

  // Un objet suit son conteneur, en retrait. `faits` évite une boucle entre conteneurs.
  const faits = new Set();
  const ajouter = (o, profondeur) => {
    if (faits.has(o.id)) return;
    faits.add(o.id);
    blocs.push(entree({
      nom: (o.quantite ?? 1) !== 1 ? `${o.nom} × ${o.quantite}` : o.nom || 'Objet',
      droite: () => span('l-discret', joindre([o.equipe && 'Équipé',
        o.poids ? `${Number(o.poids).toLocaleString('fr-FR')} kg` : ''])),
      texte: descriptions ? o.description : '',
      classe: 'l-objet' + (profondeur ? ' l-contenu' : ''),
    }));
    objets.filter(x => parent(x) === o.id).forEach(x => ajouter(x, profondeur + 1));
  };
  objets.filter(o => !parent(o)).forEach(o => ajouter(o, 0));
  objets.forEach(o => ajouter(o, 0));
  return { titre: 'Équipement', blocs };
}

function sectionPersonnage({ perso }) {
  const unite = champ => (perso[champ] != null && perso[champ] !== '' ? UNITE_FORMATTERS[champ](perso[champ]) : '');
  const infos = [
    ['Âge', unite('age')], ['Taille', unite('taille_cm')], ['Poids', unite('poids_kg')],
    ['Alignement', perso.alignement], ['Dieu ou idole', perso.dieu],
    ['Expérience', perso.xp ? perso.xp.toLocaleString('fr-FR') : ''],
  ].filter(([, v]) => plein(v));
  const textes = [
    ['Description physique', perso.description_physique],
    ['Traits de personnalité', [perso.trait_personnalite_1, perso.trait_personnalite_2].filter(plein).join('\n')],
    ['Idéal', perso.ideal], ['Lien', perso.lien], ['Défaut', perso.defaut],
    ['Historique', perso.historique_background],
  ].filter(([, v]) => plein(v));
  if (!infos.length && !textes.length) return null;
  const blocs = textes.map(([titre, texte]) => champTexte(titre, texte));
  if (infos.length) {
    blocs.unshift({ noeud: div('l-infos deux', ...infos.map(([nom, v]) =>
      el('p', {}, el('strong', { textContent: nom + ' : ' }), v))) });
  }
  return { titre: 'Personnage', blocs };
}

function sectionNotes({ perso }) {
  const blocs = [];
  if (plein(perso.notes)) blocs.push(champTexte('Notes de session', perso.notes));
  if (plein(perso.bonus_malus)) blocs.push(champTexte('Bonus et malus', perso.bonus_malus));
  return blocs.length ? { titre: 'Notes', blocs } : null;
}

function pageNotesVierge() {
  const page = creerPage('notes-vierges');
  page.append(div('a6-zone', el('h2', { className: 'l-titre', textContent: 'Notes' }), div('l-lignes', ...Array.from({ length: 16 }, () => div('l-ligne')))));
  return page;
}

const SECTIONS = [
  { cle: 'combat', label: 'Combat, caractéristiques et déplacements', creer: sectionCombat },
  { cle: 'competences', label: 'Compétences et langues', creer: sectionCompetences },
  { cle: 'armes', label: 'Armes et états', creer: sectionArmes },
  { cle: 'sorts', label: 'Sorts', creer: sectionSorts },
  { cle: 'capacites', label: 'Capacités', creer: sectionCapacites },
  { cle: 'compagnons', label: 'Compagnons', creer: sectionCompagnons },
  { cle: 'equipement', label: 'Équipement', creer: sectionEquipement },
  { cle: 'personnage', label: 'Personnalité et historique', creer: sectionPersonnage },
  { cle: 'notes', label: 'Notes de la fiche', creer: sectionNotes },
];

// ── Options (retenues sur l'appareil) ──────────────────────────────────────────
const options = { exclues: [], descriptions: true, taille: 'normal' };
try {
  const lues = JSON.parse(localStorage.getItem(CLE_OPTIONS)) ?? {};
  if (Array.isArray(lues.exclues)) options.exclues = lues.exclues;
  if (typeof lues.descriptions === 'boolean') options.descriptions = lues.descriptions;
  if (['petit', 'normal', 'grand'].includes(lues.taille)) options.taille = lues.taille;
} catch { /* stockage indisponible ou illisible : options par défaut */ }

function changerOptions(patch) {
  Object.assign(options, patch);
  try { localStorage.setItem(CLE_OPTIONS, JSON.stringify(options)); } catch { /* non retenues */ }
  composerLivret();
}

function initOptions() {
  SECTIONS.filter(s => s.creer(fiche, options)).forEach(s => {
    const cb = el('input', { type: 'checkbox', checked: !options.exclues.includes(s.cle) });
    cb.addEventListener('change', () => changerOptions({
      exclues: cb.checked ? options.exclues.filter(c => c !== s.cle) : [...options.exclues, s.cle],
    }));
    $('livret-sections').append(el('label', {}, cb, ' ' + s.label));
  });
  $('livret-descriptions').checked = options.descriptions;
  $('livret-descriptions').addEventListener('change', e => changerOptions({ descriptions: e.target.checked }));
  $('livret-taille').value = options.taille;
  $('livret-taille').addEventListener('change', e => changerOptions({ taille: e.target.value }));
}

// ── Composition et aperçu ──────────────────────────────────────────────────────
let vue = 'livret';

function composerLivret() {
  const atelier = $('livret-atelier');
  [atelier, $('livret-planches'), $('livret-feuilles')].forEach(n => { n.dataset.taille = options.taille; });
  atelier.replaceChildren();

  const sections = SECTIONS.filter(s => !options.exclues.includes(s.cle))
    .map(s => s.creer(fiche, options)).filter(Boolean);
  const pages = [pageCouverture(fiche), ...composer(sections, atelier)];
  const remplies = pages.length;
  while (pages.length % PAGES_PAR_FEUILLE) pages.push(pageNotesVierge());
  atelier.replaceChildren();

  pages.forEach((page, i) => {
    if (i === 0) return; // pas de numéro sur la couverture
    page.classList.add(i % 2 ? 'gauche' : 'droite');
    page.append(el('footer', { className: 'a6-pied' },
      span('a6-pied-nom', fiche.perso.nom ?? ''), span('a6-pied-num', String(i + 1))));
  });

  const copie = numero => pages[numero - 1].cloneNode(true);
  $('livret-feuilles').replaceChildren(...imposer(pages.length).flatMap(({ recto, verso }) => [
    el('section', { className: 'feuille recto' }, ...recto.map(copie)),
    el('section', { className: 'feuille verso' }, ...verso.map(copie)),
  ]));

  const nbFeuilles = pages.length / PAGES_PAR_FEUILLE;
  const vierges = pages.length - remplies;
  $('livret-bilan').textContent = `${nbFeuilles} feuille${nbFeuilles > 1 ? 's' : ''} A4 recto verso, soit ${pages.length} pages A6`
    + (vierges ? `, dont ${vierges} de notes à remplir.` : '.');
  afficherApercu(pages);
}

function afficherApercu(pages) {
  const planche = (label, contenu) => el('figure', { className: 'planche' }, contenu,
    el('figcaption', { textContent: label }));
  const planches = $('livret-planches');

  if (vue === 'feuilles') {
    planches.replaceChildren(...[...$('livret-feuilles').children].map((face, i) =>
      planche(`Feuille ${Math.floor(i / 2) + 1}, ${i % 2 ? 'verso' : 'recto'}`, face.cloneNode(true))));
  } else {
    // Couverture seule, puis les pages en vis-à-vis, puis la dernière page seule.
    const vis = [planche('Couverture', div('double', pages[0].cloneNode(true)))];
    for (let i = 1; i < pages.length - 1; i += 2) {
      vis.push(planche(`Pages ${i + 1} et ${i + 2}`,
        div('double', pages[i].cloneNode(true), pages[i + 1].cloneNode(true))));
    }
    vis.push(planche(`Page ${pages.length} (dos)`, div('double', pages.at(-1).cloneNode(true))));
    planches.replaceChildren(...vis);
  }
  ajusterApercu();
}

// Réduit les planches à la largeur de l'écran (téléphone) ou à deux par ligne.
function ajusterApercu() {
  const planches = $('livret-planches');
  const LARGEUR_A4 = 794; // 210 mm à 96 ppp
  const dispo = planches.clientWidth;
  const colonnes = dispo >= 900 ? 2 : 1;
  const zoom = Math.min(1, (dispo - (colonnes - 1) * 24) / colonnes / LARGEUR_A4);
  // Arrondi vers le bas, sinon la seconde planche passe à la ligne.
  planches.style.setProperty('--zoom', Math.floor(zoom * 100) / 100);
}

if (fiche) {
  const nom = fiche.perso.nom || 'Personnage';
  $('perso-titre').textContent = nom;
  document.title = `Livret ${nom}`; // nom proposé pour le fichier PDF

  // Les pages sont mesurées : les polices doivent être chargées avant. Un texte
  // provisoire est nécessaire, car le navigateur ne charge que les polices utilisées.
  await Promise.all(['400 12px "Crimson Pro"', '600 12px "Crimson Pro"', 'italic 400 12px "Crimson Pro"',
    '600 12px Cinzel', '700 12px Cinzel'].map(p => document.fonts.load(p, 'Aé'))).catch(() => {});

  $('livret-message').hidden = true;
  $('livret-reglages').hidden = false;
  $('livret-apercu').hidden = false;
  initOptions();
  composerLivret();

  document.querySelectorAll('[data-vue]').forEach(btn => btn.addEventListener('click', () => {
    vue = btn.dataset.vue;
    document.querySelectorAll('[data-vue]').forEach(b => {
      b.classList.toggle('active', b === btn);
      b.setAttribute('aria-pressed', String(b === btn));
    });
    composerLivret();
  }));
  window.addEventListener('resize', ajusterApercu);
  $('btn-imprimer').addEventListener('click', async () => {
    // Un portrait encore en chargement manquerait sur la couverture imprimée.
    await Promise.all([...$('livret-feuilles').querySelectorAll('img')].map(img => img.decode().catch(() => {})));
    window.print();
  });
}
