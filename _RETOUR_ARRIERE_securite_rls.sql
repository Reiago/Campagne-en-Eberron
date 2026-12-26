-- ============================================================
-- /!\  RETOUR ARRIÈRE — ROUVRE LA BASE À TOUT LE MONDE  /!\
--
-- Annule _MIGRATION_securite_rls.sql et remet les policies "dev_all".
-- Après ce script, N'IMPORTE QUI, SANS CONNEXION, peut lire, modifier et
-- SUPPRIMER toutes les fiches avec la clé publique du site.
--
-- À n'utiliser en production qu'en dernier recours, si le site est bloqué
-- pendant une partie, et le moins longtemps possible. Relancer ensuite
-- _MIGRATION_securite_rls.sql (réexécutable) dès que le problème est compris.
--
-- Exception voulue : profils N'EST PAS rouverte. Chacun lit son propre profil
-- et personne n'y écrit par l'API : le site n'a pas besoin de plus, et un
-- inconnu pourrait sinon se nommer MJ et le rester après la refermeture.
-- Les policies de demandes_jets ne sont pas touchées.
--
-- À exécuter d'un bloc (une transaction). Réexécutable sans erreur.
-- ============================================================

BEGIN;

-- ── 1. Suppression des policies de production ────────────────
DROP POLICY IF EXISTS "profils_lecture" ON public.profils;
DROP POLICY IF EXISTS "personnages_mj" ON public.personnages;
DROP POLICY IF EXISTS "personnages_joueur_lecture" ON public.personnages;
DROP POLICY IF EXISTS "personnages_joueur_modification" ON public.personnages;
DROP POLICY IF EXISTS "caracteristiques_acces" ON public.caracteristiques;
DROP POLICY IF EXISTS "competences_acces" ON public.competences;
DROP POLICY IF EXISTS "armes_acces" ON public.armes;
DROP POLICY IF EXISTS "emplacements_sorts_acces" ON public.emplacements_sorts;
DROP POLICY IF EXISTS "sorts_acces" ON public.sorts;
DROP POLICY IF EXISTS "capacites_acces" ON public.capacites;
DROP POLICY IF EXISTS "etats_acces" ON public.etats;
DROP POLICY IF EXISTS "compagnons_acces" ON public.compagnons;
DROP POLICY IF EXISTS "equipement_acces" ON public.equipement;
DROP POLICY IF EXISTS "tags_acces" ON public.tags;
DROP POLICY IF EXISTS "equipement_tags_acces" ON public.equipement_tags;
DROP POLICY IF EXISTS "equipement_base_lecture" ON public.equipement_base;
DROP POLICY IF EXISTS "equipement_base_mj" ON public.equipement_base;
DROP POLICY IF EXISTS "races_catalogue_lecture" ON public.races_catalogue;
DROP POLICY IF EXISTS "races_catalogue_mj" ON public.races_catalogue;
DROP POLICY IF EXISTS "classes_catalogue_lecture" ON public.classes_catalogue;
DROP POLICY IF EXISTS "classes_catalogue_mj" ON public.classes_catalogue;
DROP POLICY IF EXISTS "capacites_catalogue_lecture" ON public.capacites_catalogue;
DROP POLICY IF EXISTS "capacites_catalogue_mj" ON public.capacites_catalogue;
DROP POLICY IF EXISTS "graphe_personnages_lecture" ON public.graphe_personnages;
DROP POLICY IF EXISTS "graphe_personnages_ecriture" ON public.graphe_personnages;
DROP POLICY IF EXISTS "graphe_liens_lecture" ON public.graphe_liens;
DROP POLICY IF EXISTS "graphe_liens_ecriture" ON public.graphe_liens;
DROP POLICY IF EXISTS "graphe_instantanes_lecture" ON public.graphe_instantanes;
DROP POLICY IF EXISTS "graphe_instantanes_ajout" ON public.graphe_instantanes;
DROP POLICY IF EXISTS "graphe_instantanes_suppression" ON public.graphe_instantanes;
DROP POLICY IF EXISTS "profils_lecture_soi" ON public.profils;

DROP FUNCTION IF EXISTS public.is_mj();


-- ── 2. Policies de développement : ACCÈS TOTAL ───────────────
DROP POLICY IF EXISTS "dev_all" ON public.personnages;
CREATE POLICY "dev_all" ON public.personnages FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.caracteristiques;
CREATE POLICY "dev_all" ON public.caracteristiques FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.competences;
CREATE POLICY "dev_all" ON public.competences FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.armes;
CREATE POLICY "dev_all" ON public.armes FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.emplacements_sorts;
CREATE POLICY "dev_all" ON public.emplacements_sorts FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.sorts;
CREATE POLICY "dev_all" ON public.sorts FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.capacites;
CREATE POLICY "dev_all" ON public.capacites FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.etats;
CREATE POLICY "dev_all" ON public.etats FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.compagnons;
CREATE POLICY "dev_all" ON public.compagnons FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.equipement;
CREATE POLICY "dev_all" ON public.equipement FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.tags;
CREATE POLICY "dev_all" ON public.tags FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.equipement_tags;
CREATE POLICY "dev_all" ON public.equipement_tags FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.equipement_base;
CREATE POLICY "dev_all" ON public.equipement_base FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.races_catalogue;
CREATE POLICY "dev_all" ON public.races_catalogue FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.classes_catalogue;
CREATE POLICY "dev_all" ON public.classes_catalogue FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.capacites_catalogue;
CREATE POLICY "dev_all" ON public.capacites_catalogue FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.graphe_personnages;
CREATE POLICY "dev_all" ON public.graphe_personnages FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.graphe_liens;
CREATE POLICY "dev_all" ON public.graphe_liens FOR ALL USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "dev_all" ON public.graphe_instantanes;
CREATE POLICY "dev_all" ON public.graphe_instantanes FOR ALL USING (true) WITH CHECK (true);

-- profils reste protégée. Règle sans is_mj(), pour fonctionner même si le
-- problème vient de cette fonction.
CREATE POLICY "profils_lecture_soi" ON public.profils
  FOR SELECT TO authenticated USING (id = (SELECT auth.uid()));


-- ── 3. Droits d'origine ──────────────────────────────────────
GRANT ALL ON
  public.personnages, public.caracteristiques, public.competences,
  public.armes, public.emplacements_sorts, public.sorts, public.capacites,
  public.etats, public.compagnons, public.equipement, public.tags,
  public.equipement_tags, public.equipement_base, public.races_catalogue,
  public.classes_catalogue, public.capacites_catalogue,
  public.graphe_personnages, public.graphe_liens, public.graphe_instantanes,
  public.demandes_jets
TO anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES    TO anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;

COMMIT;
