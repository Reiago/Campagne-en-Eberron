// ── Export / import d'une fiche de personnage (format JSON) ───────────────────
//
// Une fiche est répartie sur plusieurs tables liées entre elles (équipement ↔
// tags-conteneurs, armes ↔ équipement, états ↔ capacités…) : le JSON garde ces liens grâce aux
// champs « ref » (identifiant d'origine de la ligne), ce qu'un CSV ne permet pas.
//
// L'import remplace tout le contenu de la fiche cible. Ordre choisi pour ne
// jamais perdre de données si une étape échoue :
//   1. insertion des nouvelles lignes (annulée en cas d'erreur) ;
//   2. mise à jour du personnage, des caractéristiques, compétences et
//      emplacements de sorts (remis à l'état d'avant en cas d'erreur) ;
//   3. suppression des anciennes lignes.

import { supabase } from './supabase_config.js';

export const FORMAT = 'eberron-fiche';
export const VERSION = 1;

// Les insertions passent defaultToNull: false : un champ absent du fichier
// prend la valeur par défaut de la colonne au lieu de NULL.

// Colonnes gérées par la base ou propres à la fiche cible : jamais exportées
// ni importées telles quelles.
const COLONNES_SYSTEME = ['id', 'personnage_id', 'user_id', 'created_at', 'updated_at'];

// Tables « N lignes par personnage », dans l'ordre d'insertion
// (une table référencée passe avant celle qui la référence).
const TABLES_LISTES = ['capacites', 'etats', 'sorts', 'compagnons', 'equipement', 'armes', 'tags'];

function sansSysteme(ligne) {
  const out = {};
  for (const [k, v] of Object.entries(ligne)) {
    if (!COLONNES_SYSTEME.includes(k)) out[k] = v;
  }
  return out;
}

async function lire(table, personnageId, ordre) {
  let q = supabase.from(table).select('*').eq('personnage_id', personnageId);
  if (ordre) q = q.order(ordre);
  const { data, error } = await q;
  if (error) throw error;
  return data;
}

// ── Export ───────────────────────────────────────────────────────────────────

export async function exporterFiche(personnageId) {
  const { data: perso, error } = await supabase
    .from('personnages')
    .select('*, race:races_catalogue(id, nom), classe:classes_catalogue(id, nom)')
    .eq('id', personnageId)
    .single();
  if (error) throw error;

  const [carac, competences, emplacements, capacites, etats, armes, sorts, compagnons, equipement, tags] =
    await Promise.all([
      lire('caracteristiques', personnageId),
      lire('competences', personnageId, 'nom'),
      lire('emplacements_sorts', personnageId, 'niveau_sort'),
      lire('capacites', personnageId, 'ordre'),
      lire('etats', personnageId, 'ordre'),
      lire('armes', personnageId, 'ordre'),
      lire('sorts', personnageId, 'ordre'),
      lire('compagnons', personnageId, 'ordre'),
      lire('equipement', personnageId, 'ordre'),
      lire('tags', personnageId, 'ordre'),
    ]);

  const tagIds = tags.map(t => t.id);
  let liens = [];
  if (tagIds.length) {
    const { data, error: e } = await supabase
      .from('equipement_tags')
      .select('equipement_id, tag_id')
      .in('tag_id', tagIds);
    if (e) throw e;
    liens = data;
  }

  const { race, classe, race_id, classe_id, ...champs } = perso;
  const personnage = sansSysteme(champs);
  personnage.race = race ? { id: race.id, nom: race.nom } : null;
  personnage.classe = classe ? { id: classe.id, nom: classe.nom } : null;

  const avecRef = l => ({ ref: l.id, ...sansSysteme(l) });

  return {
    format: FORMAT,
    version: VERSION,
    exporte_le: new Date().toISOString(),
    personnage,
    caracteristiques: carac[0] ? sansSysteme(carac[0]) : null,
    competences: competences.map(sansSysteme),
    emplacements_sorts: emplacements.map(sansSysteme),
    capacites: capacites.map(avecRef),
    etats: etats.map(l => {
      const { capacite_id, ...reste } = avecRef(l);
      return { ...reste, capacite_ref: capacite_id ?? null };
    }),
    armes: armes.map(l => {
      const { equipement_id, ...reste } = sansSysteme(l);
      return { ...reste, equipement_ref: equipement_id ?? null };
    }),
    sorts: sorts.map(sansSysteme),
    compagnons: compagnons.map(sansSysteme),
    equipement: equipement.map(avecRef),
    tags: tags.map(l => {
      const { conteneur_equipement_id, ...reste } = avecRef(l);
      return { ...reste, conteneur_ref: conteneur_equipement_id ?? null };
    }),
    equipement_tags: liens.map(l => ({ equipement_ref: l.equipement_id, tag_ref: l.tag_id })),
  };
}

export function nomFichierExport(data) {
  const nom = (data.personnage?.nom || 'personnage')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'personnage';
  const date = (data.exporte_le || new Date().toISOString()).slice(0, 10);
  return `eberron-fiche-${nom}-${date}.json`;
}

// ── Export groupé (page MJ) ──────────────────────────────────────────────────
// Un seul fichier contenant plusieurs fiches, chacune au format d'une fiche
// exportée seule.

export const FORMAT_GROUPE = 'eberron-fiches';

export async function exporterFiches(personnageIds) {
  const fiches = [];
  for (const id of personnageIds) fiches.push(await exporterFiche(id));
  return { format: FORMAT_GROUPE, version: VERSION, exporte_le: new Date().toISOString(), fiches };
}

export function nomFichierExportGroupe(data) {
  if (data.fiches.length === 1) return nomFichierExport(data.fiches[0]);
  const date = (data.exporte_le || new Date().toISOString()).slice(0, 10);
  return `eberron-fiches-${data.fiches.length}-personnages-${date}.json`;
}

export function telechargerJSON(data, nomFichier) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomFichier;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── Lecture et contrôle d'un fichier ─────────────────────────────────────────

const estObjet = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const NOM_COLONNE = /^[a-z][a-z0-9_]*$/;

// Vérifie la structure du fichier ; lève une Error au message lisible sinon.
export function validerFichier(data) {
  if (!estObjet(data) || data.format !== FORMAT) {
    throw new Error('Ce fichier n\'est pas un export de fiche Eberron.');
  }
  if (typeof data.version !== 'number' || data.version > VERSION) {
    throw new Error('Ce fichier vient d\'une version plus récente du site : il ne peut pas être importé ici.');
  }
  if (!estObjet(data.personnage)) throw new Error('Fichier incomplet : le personnage est absent.');
  if (data.caracteristiques != null && !estObjet(data.caracteristiques)) {
    throw new Error('Fichier invalide : caractéristiques mal formées.');
  }
  for (const cle of ['competences', 'emplacements_sorts', ...TABLES_LISTES, 'equipement_tags']) {
    if (data[cle] == null) continue;
    if (!Array.isArray(data[cle]) || !data[cle].every(estObjet)) {
      throw new Error(`Fichier invalide : la liste « ${cle} » est mal formée.`);
    }
  }
  const objets = [data.personnage, data.caracteristiques ?? {}];
  for (const cle of ['competences', 'emplacements_sorts', ...TABLES_LISTES, 'equipement_tags']) {
    objets.push(...(data[cle] ?? []));
  }
  for (const o of objets) {
    for (const k of Object.keys(o)) {
      if (!NOM_COLONNE.test(k)) throw new Error(`Fichier invalide : champ « ${k} » inattendu.`);
    }
  }
  return data;
}

// Accepte un export groupé ou l'export d'une seule fiche ; renvoie la liste
// des fiches, chacune contrôlée par validerFichier.
export function lireFichiers(data) {
  if (estObjet(data) && data.format === FORMAT) return [validerFichier(data)];
  if (!estObjet(data) || data.format !== FORMAT_GROUPE) {
    throw new Error('Ce fichier n\'est pas un export de fiches Eberron.');
  }
  if (typeof data.version !== 'number' || data.version > VERSION) {
    throw new Error('Ce fichier vient d\'une version plus récente du site : il ne peut pas être importé ici.');
  }
  if (!Array.isArray(data.fiches) || !data.fiches.length) {
    throw new Error('Ce fichier ne contient aucune fiche.');
  }
  return data.fiches.map((fiche, i) => {
    try {
      return validerFichier(fiche);
    } catch (e) {
      throw new Error(`Fiche n° ${i + 1} : ${e.message}`);
    }
  });
}

// ── Import ───────────────────────────────────────────────────────────────────

// UUID v4 généré côté navigateur : connaître les identifiants avant
// l'insertion permet de recréer les liens (états → capacités, tags →
// équipement) en une seule requête par table. crypto.randomUUID n'existe
// qu'en contexte sécurisé (https / localhost), d'où le repli.
function nouvelId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Garde parmi `ids` ceux qui existent dans `table`.
async function idsExistants(table, ids) {
  const uniques = [...new Set(ids.filter(Boolean))];
  if (!uniques.length) return new Set();
  const { data, error } = await supabase.from(table).select('id').in('id', uniques);
  if (error) throw error;
  return new Set(data.map(r => r.id));
}

// Retrouve une entrée de catalogue (race / classe) : par identifiant, sinon
// par nom (les identifiants diffèrent d'une base à l'autre).
async function resoudreCatalogue(table, ref) {
  if (!estObjet(ref)) return { id: null, perdu: null };
  if (ref.id) {
    const { data, error } = await supabase.from(table).select('id').eq('id', ref.id).maybeSingle();
    if (error) throw error;
    if (data) return { id: data.id, perdu: null };
  }
  if (ref.nom) {
    const { data, error } = await supabase.from(table).select('id').eq('nom', ref.nom).limit(1);
    if (error) throw error;
    if (data.length) return { id: data[0].id, perdu: null };
  }
  return { id: null, perdu: ref.nom || null };
}

async function supprimerIds(table, ids) {
  if (!ids.length) return;
  const { error } = await supabase.from(table).delete().in('id', ids);
  if (error) throw error;
}

// Remplace tout le contenu de la fiche `personnageId` par celui de `data`
// (déjà passé dans validerFichier). `avant` est l'export de la fiche actuelle,
// utilisé pour la remettre en état si la mise à jour échoue.
// Renvoie la liste des avertissements (race/classe introuvables…).
export async function importerFiche(personnageId, data, avant) {
  const avertissements = [];

  // ── Préparation ──
  const race = await resoudreCatalogue('races_catalogue', data.personnage.race);
  const classe = await resoudreCatalogue('classes_catalogue', data.personnage.classe);
  if (race.perdu) avertissements.push(`Race « ${race.perdu} » introuvable dans ce site : laissée vide.`);
  if (classe.perdu) avertissements.push(`Classe « ${classe.perdu} » introuvable dans ce site : laissée vide.`);

  const listes = {};
  for (const t of TABLES_LISTES) listes[t] = data[t] ?? [];

  const catalogueCapacites = await idsExistants('capacites_catalogue', listes.capacites.map(c => c.catalogue_id));
  const catalogueEquipement = await idsExistants('equipement_base', listes.equipement.map(e => e.base_id));

  // Nouvel identifiant pour chaque ligne référencée
  const idCapacite = new Map();
  const idEquipement = new Map();
  const idTag = new Map();

  const lignes = {
    capacites: listes.capacites.map(({ ref, ...l }) => {
      const id = nouvelId();
      if (ref) idCapacite.set(ref, id);
      return { ...sansSysteme(l), id, personnage_id: personnageId,
        catalogue_id: catalogueCapacites.has(l.catalogue_id) ? l.catalogue_id : null };
    }),
    etats: listes.etats.map(({ ref, capacite_ref, ...l }) => ({
      ...sansSysteme(l), id: nouvelId(), personnage_id: personnageId,
      capacite_id: capacite_ref ? (idCapacite.get(capacite_ref) ?? null) : null,
    })),
    sorts: listes.sorts.map(l => ({ ...sansSysteme(l), id: nouvelId(), personnage_id: personnageId })),
    compagnons: listes.compagnons.map(l => ({ ...sansSysteme(l), id: nouvelId(), personnage_id: personnageId })),
    equipement: listes.equipement.map(({ ref, ...l }) => {
      const id = nouvelId();
      if (ref) idEquipement.set(ref, id);
      return { ...sansSysteme(l), id, personnage_id: personnageId,
        base_id: catalogueEquipement.has(l.base_id) ? l.base_id : null };
    }),
  };
  // Les fichiers plus anciens n'ont pas d'equipement_ref : l'arme reste sans objet lié.
  lignes.armes = listes.armes.map(({ equipement_ref, ...l }) => ({
    ...sansSysteme(l), id: nouvelId(), personnage_id: personnageId,
    ...(equipement_ref ? { equipement_id: idEquipement.get(equipement_ref) ?? null } : {}),
  }));
  lignes.tags = listes.tags.map(({ ref, conteneur_ref, ...l }) => {
    const id = nouvelId();
    if (ref) idTag.set(ref, id);
    return { ...sansSysteme(l), id, personnage_id: personnageId,
      conteneur_equipement_id: conteneur_ref ? (idEquipement.get(conteneur_ref) ?? null) : null };
  });
  const vus = new Set();
  const liens = [];
  for (const l of data.equipement_tags ?? []) {
    const equipement_id = idEquipement.get(l.equipement_ref);
    const tag_id = idTag.get(l.tag_ref);
    const cle = equipement_id + '|' + tag_id;
    if (equipement_id && tag_id && !vus.has(cle)) {
      vus.add(cle);
      liens.push({ equipement_id, tag_id });
    }
  }

  // Lignes actuelles, à supprimer une fois l'import réussi
  const anciens = {};
  for (const t of TABLES_LISTES) {
    const { data: rows, error } = await supabase.from(t).select('id').eq('personnage_id', personnageId);
    if (error) throw error;
    anciens[t] = rows.map(r => r.id);
  }

  // ── 1. Insertion des nouvelles lignes ──
  const inseres = [];
  try {
    for (const t of TABLES_LISTES) {
      if (!lignes[t].length) continue;
      const { error } = await supabase.from(t).insert(lignes[t], { defaultToNull: false });
      if (error) throw error;
      inseres.push(t);
    }
    if (liens.length) {
      const { error } = await supabase.from('equipement_tags').insert(liens);
      if (error) throw error;
    }
  } catch (e) {
    await annulerInsertions(inseres, lignes);
    throw new Error('Import annulé, la fiche n\'a pas été modifiée. Détail : ' + e.message);
  }

  // ── 2. Personnage, caractéristiques, compétences, emplacements ──
  try {
    await ecrireValeursUniques(personnageId, data, race.id, classe.id);
  } catch (e) {
    await annulerInsertions(inseres, lignes);
    try {
      if (avant) {
        const raceAvant = avant.personnage.race?.id ?? null;
        const classeAvant = avant.personnage.classe?.id ?? null;
        await ecrireValeursUniques(personnageId, avant, raceAvant, classeAvant);
      }
    } catch { /* la sauvegarde téléchargée reste le dernier recours */ }
    throw new Error('Import annulé, la fiche a été remise dans son état précédent. Détail : ' + e.message);
  }

  // ── 3. Suppression des anciennes lignes ──
  // Les états avant les capacités, l'équipement en dernier (ses tags-conteneurs
  // et liens disparaissent avec lui).
  try {
    for (const t of ['etats', 'armes', 'sorts', 'compagnons', 'capacites', 'tags', 'equipement']) {
      await supprimerIds(t, anciens[t]);
    }
  } catch (e) {
    avertissements.push('Le nouveau contenu est en place, mais une partie de l\'ancien n\'a pas pu être supprimée '
      + '(doublons possibles dans la fiche). Détail : ' + e.message);
  }

  return avertissements;
}

async function annulerInsertions(inseres, lignes) {
  // Ordre inverse ; supprimer l'équipement emporte ses tags-conteneurs et liens.
  for (const t of [...inseres].reverse()) {
    try { await supprimerIds(t, lignes[t].map(l => l.id)); } catch { /* au mieux */ }
  }
}

async function ecrireValeursUniques(personnageId, data, raceId, classeId) {
  const { race, classe, ...champs } = data.personnage;
  const perso = { ...sansSysteme(champs), race_id: raceId, classe_id: classeId };
  const { error: ePerso } = await supabase.from('personnages').update(perso).eq('id', personnageId);
  if (ePerso) throw ePerso;

  if (data.caracteristiques) {
    const { error } = await supabase
      .from('caracteristiques')
      .update(sansSysteme(data.caracteristiques))
      .eq('personnage_id', personnageId);
    if (error) throw error;
  }

  // Compétences et emplacements : lignes fixes créées avec le personnage,
  // mises à jour (jamais ajoutées) via leur clé naturelle.
  const competences = (data.competences ?? []).filter(c => typeof c.nom === 'string');
  if (competences.length) {
    const { data: existantes, error } = await supabase
      .from('competences').select('nom').eq('personnage_id', personnageId);
    if (error) throw error;
    const noms = new Set(existantes.map(c => c.nom));
    const rows = competences.filter(c => noms.has(c.nom))
      .map(c => ({ ...sansSysteme(c), personnage_id: personnageId }));
    if (rows.length) {
      const { error: e } = await supabase.from('competences').upsert(rows, { onConflict: 'personnage_id,nom', defaultToNull: false });
      if (e) throw e;
    }
  }

  const emplacements = (data.emplacements_sorts ?? [])
    .filter(e => Number.isInteger(e.niveau_sort) && e.niveau_sort >= 0 && e.niveau_sort <= 9)
    .map(e => ({ ...sansSysteme(e), personnage_id: personnageId }));
  if (emplacements.length) {
    const { error } = await supabase
      .from('emplacements_sorts').upsert(emplacements, { onConflict: 'personnage_id,niveau_sort', defaultToNull: false });
    if (error) throw error;
  }
}
