import { supabase } from './supabase_config.js';

// ── Personnages ──────────────────────────────────────────────────────────────

// Renvoie null si le MJ n'a pas encore associé de personnage à ce compte.
export async function getPersonnage(userId) {
  const { data, error } = await supabase
    .from('personnages')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getPersonnageById(id) {
  const { data, error } = await supabase
    .from('personnages')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
}

export async function updatePersonnage(id, data) {
  const { error } = await supabase.from('personnages').update(data).eq('id', id);
  if (error) throw error;
}

// Crée une fiche vierge (valeurs par défaut du schéma). Le trigger
// init_personnage crée les caractéristiques, compétences et emplacements.
export async function createPersonnage(data = {}) {
  const { data: perso, error } = await supabase
    .from('personnages')
    .insert(data)
    .select('id')
    .single();
  if (error) throw error;
  return perso;
}

// Supprime le personnage ; les tables liées suivent par ON DELETE CASCADE.
export async function deletePersonnage(id) {
  const { error } = await supabase.from('personnages').delete().eq('id', id);
  if (error) throw error;
}

export async function getAllPersonnages() {
  const { data, error } = await supabase
    .from('personnages')
    .select('id, nom, niveau, user_id, classe:classes_catalogue(nom), race:races_catalogue(nom)')
    .order('nom');
  if (error) throw error;
  return data;
}

// ── Caractéristiques ─────────────────────────────────────────────────────────

export async function getCaracteristiques(personnageId) {
  const { data, error } = await supabase
    .from('caracteristiques')
    .select('*')
    .eq('personnage_id', personnageId)
    .single();
  if (error) throw error;
  return data;
}

export async function updateCaracteristiques(id, data) {
  const { error } = await supabase.from('caracteristiques').update(data).eq('id', id);
  if (error) throw error;
}

// ── Compétences ──────────────────────────────────────────────────────────────

export async function getCompetences(personnageId) {
  const { data, error } = await supabase
    .from('competences')
    .select('*')
    .eq('personnage_id', personnageId)
    .order('nom');
  if (error) throw error;
  return data;
}

export async function updateCompetence(id, data) {
  const { error } = await supabase.from('competences').update(data).eq('id', id);
  if (error) throw error;
}

// ── Armes ────────────────────────────────────────────────────────────────────

export async function getArmes(personnageId) {
  const { data, error } = await supabase
    .from('armes')
    .select('*')
    .eq('personnage_id', personnageId);
  if (error) throw error;
  return data;
}

export async function addArme(data) {
  const { data: result, error } = await supabase.from('armes').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateArme(id, data) {
  const { error } = await supabase.from('armes').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteArme(id) {
  const { error } = await supabase.from('armes').delete().eq('id', id);
  if (error) throw error;
}

// ── Sorts ────────────────────────────────────────────────────────────────────

export async function getSorts(personnageId) {
  const { data, error } = await supabase
    .from('sorts')
    .select('*')
    .eq('personnage_id', personnageId)
    .order('niveau_sort');
  if (error) throw error;
  return data;
}

export async function addSort(data) {
  const { data: result, error } = await supabase.from('sorts').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateSort(id, data) {
  const { error } = await supabase.from('sorts').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteSort(id) {
  const { error } = await supabase.from('sorts').delete().eq('id', id);
  if (error) throw error;
}

export async function getEmplacementsSorts(personnageId) {
  const { data, error } = await supabase
    .from('emplacements_sorts')
    .select('*')
    .eq('personnage_id', personnageId)
    .order('niveau_sort');
  if (error) throw error;
  return data;
}

export async function updateEmplacementSorts(id, data) {
  const { error } = await supabase.from('emplacements_sorts').update(data).eq('id', id);
  if (error) throw error;
}

// ── Capacités ────────────────────────────────────────────────────────────────

export async function getCapacites(personnageId) {
  const { data, error } = await supabase
    .from('capacites')
    .select('*')
    .eq('personnage_id', personnageId);
  if (error) throw error;
  return data;
}

export async function addCapacite(data) {
  const { data: result, error } = await supabase.from('capacites').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateCapacite(id, data) {
  const { error } = await supabase.from('capacites').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteCapacite(id) {
  const { error } = await supabase.from('capacites').delete().eq('id', id);
  if (error) throw error;
}

// ── États activables ─────────────────────────────────────────────────────────

export async function getEtats(personnageId) {
  const { data, error } = await supabase
    .from('etats')
    .select('*')
    .eq('personnage_id', personnageId)
    .order('ordre')
    .order('created_at');
  if (error) throw error;
  return data;
}

export async function addEtat(data) {
  const { data: result, error } = await supabase.from('etats').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateEtat(id, data) {
  const { error } = await supabase.from('etats').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteEtat(id) {
  const { error } = await supabase.from('etats').delete().eq('id', id);
  if (error) throw error;
}

// ── Compagnons & créatures ───────────────────────────────────────────────────

export async function getCompagnons(personnageId) {
  const { data, error } = await supabase
    .from('compagnons')
    .select('*')
    .eq('personnage_id', personnageId)
    .order('ordre')
    .order('created_at');
  if (error) throw error;
  return data;
}

export async function addCompagnon(data) {
  const { data: result, error } = await supabase.from('compagnons').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateCompagnon(id, data) {
  const { error } = await supabase.from('compagnons').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteCompagnon(id) {
  const { error } = await supabase.from('compagnons').delete().eq('id', id);
  if (error) throw error;
}

// ── Équipement ───────────────────────────────────────────────────────────────

export async function getEquipement(personnageId) {
  const { data, error } = await supabase
    .from('equipement')
    .select('*')
    .eq('personnage_id', personnageId);
  if (error) throw error;
  return data;
}

export async function addEquipement(data) {
  const { data: result, error } = await supabase.from('equipement').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateEquipement(id, data) {
  const { error } = await supabase.from('equipement').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteEquipement(id) {
  const { error } = await supabase.from('equipement').delete().eq('id', id);
  if (error) throw error;
}

// ── Tags ─────────────────────────────────────────────────────────────────────

export async function getTags(personnageId) {
  const { data, error } = await supabase
    .from('tags')
    .select('*')
    .eq('personnage_id', personnageId)
    .order('ordre');
  if (error) throw error;
  return data;
}

export async function addTag(data) {
  const { data: result, error } = await supabase.from('tags').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateTag(id, data) {
  const { error } = await supabase.from('tags').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteTag(id) {
  const { error } = await supabase.from('tags').delete().eq('id', id);
  if (error) throw error;
}

// Renvoie, pour un personnage donné, les liaisons equipement_id -> tag (avec
// le détail du tag embarqué) ; !inner filtre sur tags.personnage_id côté serveur.
export async function getEquipementTags(personnageId) {
  const { data, error } = await supabase
    .from('equipement_tags')
    .select('equipement_id, tag:tags!inner(id, nom, systeme, conteneur_equipement_id, ordre)')
    .eq('tag.personnage_id', personnageId);
  if (error) throw error;
  return data;
}

export async function linkTag(equipementId, tagId) {
  const { error } = await supabase.from('equipement_tags').insert({ equipement_id: equipementId, tag_id: tagId });
  if (error) throw error;
}

export async function unlinkTag(equipementId, tagId) {
  const { error } = await supabase.from('equipement_tags').delete().eq('equipement_id', equipementId).eq('tag_id', tagId);
  if (error) throw error;
}

// ── Équipement de base (catalogue officiel MJ) ────────────────────────────────

export async function getEquipementBase() {
  const { data, error } = await supabase
    .from('equipement_base')
    .select('*')
    .order('nom');
  if (error) throw error;
  return data;
}

export async function searchEquipementBase(query) {
  const { data, error } = await supabase
    .from('equipement_base')
    .select('*')
    .ilike('nom', `%${query}%`)
    .order('nom')
    .limit(20);
  if (error) throw error;
  return data;
}

export async function addEquipementBase(data) {
  const { data: result, error } = await supabase.from('equipement_base').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateEquipementBase(id, data) {
  const { error } = await supabase.from('equipement_base').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteEquipementBase(id) {
  const { error } = await supabase.from('equipement_base').delete().eq('id', id);
  if (error) throw error;
}

export async function bulkUpsertEquipementBase(rows) {
  const { data, error } = await supabase
    .from('equipement_base')
    .upsert(rows, { onConflict: 'nom_normalise' })
    .select();
  if (error) throw error;
  return data;
}

// ── Races, classes & capacités liées (catalogue officiel MJ) ──────────────────

export async function getRacesCatalogue() {
  const { data, error } = await supabase.from('races_catalogue').select('*').order('ordre').order('nom');
  if (error) throw error;
  return data;
}

export async function addRaceCatalogue(data) {
  const { data: result, error } = await supabase.from('races_catalogue').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateRaceCatalogue(id, data) {
  const { error } = await supabase.from('races_catalogue').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteRaceCatalogue(id) {
  const { error } = await supabase.from('races_catalogue').delete().eq('id', id);
  if (error) throw error;
}

export async function getClassesCatalogue() {
  const { data, error } = await supabase.from('classes_catalogue').select('*').order('ordre').order('nom');
  if (error) throw error;
  return data;
}

export async function addClasseCatalogue(data) {
  const { data: result, error } = await supabase.from('classes_catalogue').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateClasseCatalogue(id, data) {
  const { error } = await supabase.from('classes_catalogue').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteClasseCatalogue(id) {
  const { error } = await supabase.from('classes_catalogue').delete().eq('id', id);
  if (error) throw error;
}

export async function getCapacitesCatalogueByRace(raceId) {
  const { data, error } = await supabase
    .from('capacites_catalogue')
    .select('*')
    .eq('race_id', raceId)
    .order('ordre');
  if (error) throw error;
  return data;
}

export async function getCapacitesCatalogueByClasse(classeId) {
  const { data, error } = await supabase
    .from('capacites_catalogue')
    .select('*')
    .eq('classe_id', classeId)
    .order('ordre');
  if (error) throw error;
  return data;
}

export async function addCapaciteCatalogue(data) {
  const { data: result, error } = await supabase.from('capacites_catalogue').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateCapaciteCatalogue(id, data) {
  const { error } = await supabase.from('capacites_catalogue').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteCapaciteCatalogue(id) {
  const { error } = await supabase.from('capacites_catalogue').delete().eq('id', id);
  if (error) throw error;
}

// ── Graphe des relations (page relations.html) ────────────────────────────────

export async function getGraphePersonnages() {
  const { data, error } = await supabase.from('graphe_personnages').select('*').order('nom');
  if (error) throw error;
  return data;
}

export async function addGraphePersonnage(data) {
  const { data: result, error } = await supabase.from('graphe_personnages').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateGraphePersonnage(id, data) {
  const { error } = await supabase.from('graphe_personnages').update(data).eq('id', id);
  if (error) throw error;
}

// Les liens rattachés sont supprimés en cascade côté base (ON DELETE CASCADE).
export async function deleteGraphePersonnage(id) {
  const { error } = await supabase.from('graphe_personnages').delete().eq('id', id);
  if (error) throw error;
}

export async function getGrapheLiens() {
  const { data, error } = await supabase.from('graphe_liens').select('*').order('created_at');
  if (error) throw error;
  return data;
}

export async function addGrapheLien(data) {
  const { data: result, error } = await supabase.from('graphe_liens').insert(data).select().single();
  if (error) throw error;
  return result;
}

export async function updateGrapheLien(id, data) {
  const { error } = await supabase.from('graphe_liens').update(data).eq('id', id);
  if (error) throw error;
}

export async function deleteGrapheLien(id) {
  const { error } = await supabase.from('graphe_liens').delete().eq('id', id);
  if (error) throw error;
}

// Instantanés de la toile : copie figée des personnages et liens (jsonb).
// La liste ne ramène pas les données (images comprises) : on ne charge
// un instantané complet qu'au moment de l'afficher.
export async function getGrapheInstantanes() {
  const { data, error } = await supabase.from('graphe_instantanes').select('id, libelle, created_at').order('created_at');
  if (error) throw error;
  return data;
}

export async function getGrapheInstantane(id) {
  const { data, error } = await supabase.from('graphe_instantanes').select('*').eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function addGrapheInstantane(data) {
  const { data: result, error } = await supabase.from('graphe_instantanes').insert(data).select('id, libelle, created_at').single();
  if (error) throw error;
  return result;
}

export async function deleteGrapheInstantane(id) {
  const { error } = await supabase.from('graphe_instantanes').delete().eq('id', id);
  if (error) throw error;
}

// Import en masse (données de session, fichier JSON) : les identifiants sont
// générés côté client pour que les liens puissent référencer les nœuds.
export async function bulkInsertGraphe(personnages, liens) {
  if (personnages.length) {
    const { error } = await supabase.from('graphe_personnages').insert(personnages);
    if (error) throw error;
  }
  if (liens.length) {
    const { error } = await supabase.from('graphe_liens').insert(liens);
    if (error) throw error;
  }
}

// ── Demandes de jet (MJ → joueurs) ───────────────────────────────────────────

// Au-delà, une demande restée sans réponse n'est plus montrée à personne.
const DEMANDES_DUREE_MS = 24 * 3600 * 1000;
const debutDemandes = () => new Date(Date.now() - DEMANDES_DUREE_MS).toISOString();

export async function getPersonnagesDuCompte(userId) {
  const { data, error } = await supabase
    .from('personnages')
    .select('id, nom')
    .eq('user_id', userId);
  if (error) throw error;
  return data;
}

// Le DD n'est jamais lu côté joueur : la base calcule `reussite`, affichée
// seulement si le MJ l'a voulu (dd_visible).
// Une ligne par personnage, reliées par un même groupe_id.
export async function addDemandesJets(personnageIds, demande) {
  // Pas de crypto.randomUUID() : absent hors https (site local ouvert par son IP)
  const o = crypto.getRandomValues(new Uint8Array(16));
  o[6] = (o[6] & 0x0f) | 0x40;
  o[8] = (o[8] & 0x3f) | 0x80;
  const groupe_id = Array.from(o, x => x.toString(16).padStart(2, '0')).join('')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  const { error } = await supabase.from('demandes_jets')
    .insert(personnageIds.map(personnage_id => ({ ...demande, personnage_id, groupe_id })));
  if (error) throw error;
}

export async function annulerDemandesJets(groupeId) {
  const { error } = await supabase.from('demandes_jets')
    .update({ statut: 'annule' })
    .eq('groupe_id', groupeId)
    .eq('statut', 'en_attente');
  if (error) throw error;
}

export async function getDemandesRecentes() {
  const { data, error } = await supabase
    .from('demandes_jets')
    .select('*, personnage:personnages(nom)')
    .gte('created_at', debutDemandes())
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data;
}

// Requête à part : getDemandesRecentes est plafonnée, un combat suivi de nombreux
// jets y perdrait son initiative. Les demandes annulées sont ignorées.
export async function getInitiativesRecentes() {
  const { data, error } = await supabase
    .from('demandes_jets')
    .select('personnage_id, statut, resultat, detail, created_at, personnage:personnages(nom)')
    .eq('type_jet', 'initiative')
    .neq('statut', 'annule')
    .gte('created_at', debutDemandes())
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function getDemandesEnAttente(personnageIds) {
  const { data, error } = await supabase
    .from('demandes_jets')
    .select('id, personnage_id, type_jet, cle, libelle, message, dd_visible, secret')
    .in('personnage_id', personnageIds)
    .eq('statut', 'en_attente')
    .gte('created_at', debutDemandes())
    .order('created_at');
  if (error) throw error;
  return data;
}

// Renvoie { reussite } (null sans DD), ou null si la demande n'attend plus de
// réponse (annulée ou déjà faite).
export async function repondreDemandeJet(id, reponse) {
  const { data, error } = await supabase.from('demandes_jets')
    .update({ ...reponse, statut: 'fait', repondu_at: new Date().toISOString() })
    .eq('id', id)
    .eq('statut', 'en_attente')
    .select('reussite');
  if (error) throw error;
  return data[0] ?? null;
}

// Appelle `rafraichir` tout de suite, puis à chaque changement. Le temps réel est
// doublé d'une relecture périodique et au retour sur l'onglet : un téléphone en
// veille coupe la connexion et raterait des demandes.
export function ecouterDemandesJets(nom, rafraichir) {
  const relire = async () => {
    try { await rafraichir(); }
    catch (err) { console.warn('[demandes de jet]', err.message); }
  };
  supabase.channel('demandes-jets-' + nom)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'demandes_jets' }, relire)
    .subscribe(statut => { if (statut === 'SUBSCRIBED') relire(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) relire(); });
  setInterval(() => { if (!document.hidden) relire(); }, 30000);
  relire();
}
