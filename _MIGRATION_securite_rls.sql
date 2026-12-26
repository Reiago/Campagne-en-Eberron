-- ============================================================
-- MIGRATION — Sécurité : règles d'accès (RLS) de production
--
-- Problème : les policies de développement "dev_all" (accès total) étaient
-- encore actives. Avec la seule clé publique du site, sans connexion, toutes
-- les données étaient lisibles et modifiables, y compris profils.is_mj.
--
-- Après cette migration :
--   anonyme : lecture de la toile des relations, rien d'autre ;
--   joueur  : ses personnages et leur contenu, catalogues en lecture, toile ;
--   MJ      : tout, sauf écrire dans profils (is_mj se change dans Studio).
-- Les policies de demandes_jets ne sont pas touchées.
--
-- Avant de l'exécuter en production :
--   - au moins un profil a is_mj = true (sinon le script s'arrête) ;
--   - les inscriptions sont fermées : Authentication › Sign In / Providers ›
--     « Allow new users to sign up » désactivé.
--
-- À exécuter d'un bloc dans l'éditeur SQL de Supabase (une transaction).
-- Réexécutable sans erreur. En cas d'erreur, rien n'est modifié.
-- Retour arrière : _RETOUR_ARRIERE_securite_rls.sql (ROUVRE la base).
--
-- Suivi :
--   [x] exécutée en local   [x] testée (2026-12-26)   [x] exécutée en prod (2026-12-26)
--   [x] inscriptions fermées en prod (2026-12-26)
--   [x] création de compte vérifiée en local après la migration (ligne créée dans profils)
-- ============================================================

BEGIN;

-- ── 1. Garde-fou : sans MJ, plus personne n'aurait l'accès complet ──
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profils WHERE is_mj) THEN
    RAISE EXCEPTION 'Aucun profil avec is_mj = true : migration annulée.';
  END IF;
END $$;


-- ── 2. Suppression des anciennes policies ────────────────────
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_policies
           WHERE schemaname = 'public' AND policyname = 'dev_all'
  LOOP
    EXECUTE format('DROP POLICY "dev_all" ON public.%I', r.tablename);
  END LOOP;
END $$;

-- Celles de cette migration, pour pouvoir la relancer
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
-- Et celle du script de retour arrière
DROP POLICY IF EXISTS "profils_lecture_soi" ON public.profils;


-- ── 3. RLS actif partout (déjà le cas ; sans effet sinon) ────
ALTER TABLE public.personnages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profils ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.caracteristiques ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.armes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emplacements_sorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capacites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.etats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compagnons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipement ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipement_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipement_base ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.races_catalogue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes_catalogue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capacites_catalogue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graphe_personnages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graphe_liens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graphe_instantanes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demandes_jets ENABLE ROW LEVEL SECURITY;


-- ── 4. Fonctions ─────────────────────────────────────────────
-- ── Fonction is_mj() ──────────────────────────────────────────
-- SECURITY DEFINER : lit profils sans repasser par ses policies (sinon
-- récursion). search_path vide : tous les noms sont donc qualifiés.
CREATE OR REPLACE FUNCTION public.is_mj()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profils WHERE id = (SELECT auth.uid()) AND is_mj
  );
$$;

REVOKE ALL ON FUNCTION public.is_mj() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_mj() TO authenticated, service_role;

-- Même précaution pour l'autre fonction SECURITY DEFINER
ALTER FUNCTION public.create_profil_on_signup() SET search_path = '';


-- ── 5. Policies ──────────────────────────────────────────────

-- ── profils ───────────────────────────────────────────────────
-- Lecture seule pour tous : le site n'y écrit jamais. Le trigger d'inscription
-- crée les profils ; is_mj se change dans Studio.
CREATE POLICY "profils_lecture" ON public.profils
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT public.is_mj()));

-- ── personnages ───────────────────────────────────────────────
-- Seul le MJ crée, supprime et attribue les fiches.
CREATE POLICY "personnages_mj" ON public.personnages
  FOR ALL TO authenticated
  USING      ((SELECT public.is_mj()))
  WITH CHECK ((SELECT public.is_mj()));

CREATE POLICY "personnages_joueur_lecture" ON public.personnages
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY "personnages_joueur_modification" ON public.personnages
  FOR UPDATE TO authenticated
  USING      (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- ── Contenu des fiches ────────────────────────────────────────
-- Accès par le personnage associé. armes, etats, tags : la ligne liée doit
-- appartenir au même personnage (une clé étrangère seule ne le vérifie pas).
CREATE POLICY "caracteristiques_acces" ON public.caracteristiques
  FOR ALL TO authenticated
  USING ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())));

CREATE POLICY "competences_acces" ON public.competences
  FOR ALL TO authenticated
  USING ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())));

CREATE POLICY "armes_acces" ON public.armes
  FOR ALL TO authenticated
  USING ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK (
    ((SELECT public.is_mj()) OR personnage_id IN (
      SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
    AND (armes.equipement_id IS NULL OR EXISTS (
      SELECT 1 FROM public.equipement x
      WHERE x.id = armes.equipement_id AND x.personnage_id = armes.personnage_id)));

CREATE POLICY "emplacements_sorts_acces" ON public.emplacements_sorts
  FOR ALL TO authenticated
  USING ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())));

CREATE POLICY "sorts_acces" ON public.sorts
  FOR ALL TO authenticated
  USING ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())));

CREATE POLICY "capacites_acces" ON public.capacites
  FOR ALL TO authenticated
  USING ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())));

CREATE POLICY "etats_acces" ON public.etats
  FOR ALL TO authenticated
  USING ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK (
    ((SELECT public.is_mj()) OR personnage_id IN (
      SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
    AND (etats.capacite_id IS NULL OR EXISTS (
      SELECT 1 FROM public.capacites x
      WHERE x.id = etats.capacite_id AND x.personnage_id = etats.personnage_id)));

CREATE POLICY "compagnons_acces" ON public.compagnons
  FOR ALL TO authenticated
  USING ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())));

CREATE POLICY "equipement_acces" ON public.equipement
  FOR ALL TO authenticated
  USING ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())));

CREATE POLICY "tags_acces" ON public.tags
  FOR ALL TO authenticated
  USING ((SELECT public.is_mj()) OR personnage_id IN (
    SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
  WITH CHECK (
    ((SELECT public.is_mj()) OR personnage_id IN (
      SELECT p.id FROM public.personnages p WHERE p.user_id = (SELECT auth.uid())))
    AND (tags.conteneur_equipement_id IS NULL OR EXISTS (
      SELECT 1 FROM public.equipement x
      WHERE x.id = tags.conteneur_equipement_id AND x.personnage_id = tags.personnage_id)));

-- ── equipement_tags ───────────────────────────────────────────
-- Les sous-requêtes appliquent les policies de equipement et tags : une ligne
-- d'un autre joueur y est invisible. Objet et tag : même personnage.
CREATE POLICY "equipement_tags_acces" ON public.equipement_tags
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.equipement e WHERE e.id = equipement_tags.equipement_id))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.equipement e
    JOIN public.tags t ON t.personnage_id = e.personnage_id
    WHERE e.id = equipement_tags.equipement_id AND t.id = equipement_tags.tag_id));

-- ── Catalogues ────────────────────────────────────────────────
-- Lecture pour les comptes connectés, écriture pour le MJ.
CREATE POLICY "equipement_base_lecture" ON public.equipement_base
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "equipement_base_mj" ON public.equipement_base
  FOR ALL TO authenticated USING ((SELECT public.is_mj())) WITH CHECK ((SELECT public.is_mj()));

CREATE POLICY "races_catalogue_lecture" ON public.races_catalogue
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "races_catalogue_mj" ON public.races_catalogue
  FOR ALL TO authenticated USING ((SELECT public.is_mj())) WITH CHECK ((SELECT public.is_mj()));

CREATE POLICY "classes_catalogue_lecture" ON public.classes_catalogue
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "classes_catalogue_mj" ON public.classes_catalogue
  FOR ALL TO authenticated USING ((SELECT public.is_mj())) WITH CHECK ((SELECT public.is_mj()));

CREATE POLICY "capacites_catalogue_lecture" ON public.capacites_catalogue
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "capacites_catalogue_mj" ON public.capacites_catalogue
  FOR ALL TO authenticated USING ((SELECT public.is_mj())) WITH CHECK ((SELECT public.is_mj()));

-- ── Relations ─────────────────────────────────────────────────
-- La toile est publique en lecture ; tout compte connecté la modifie. Les
-- inscriptions doivent donc rester fermées (Authentication › Sign In).
-- Un instantané ne se modifie pas.
CREATE POLICY "graphe_personnages_lecture" ON public.graphe_personnages
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "graphe_personnages_ecriture" ON public.graphe_personnages
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "graphe_liens_lecture" ON public.graphe_liens
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "graphe_liens_ecriture" ON public.graphe_liens
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "graphe_instantanes_lecture" ON public.graphe_instantanes
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "graphe_instantanes_ajout" ON public.graphe_instantanes
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "graphe_instantanes_suppression" ON public.graphe_instantanes
  FOR DELETE TO authenticated USING (true);


-- ── 6. Droits ────────────────────────────────────────────────

-- ── Droits des rôles de l'API ─────────────────────────────────
-- Deuxième barrière, indépendante des policies.
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon;

GRANT SELECT ON public.graphe_personnages, public.graphe_liens, public.graphe_instantanes TO anon;

GRANT SELECT ON public.profils TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.graphe_instantanes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.personnages, public.caracteristiques, public.competences,
  public.armes, public.emplacements_sorts, public.sorts, public.capacites,
  public.etats, public.compagnons, public.equipement, public.tags,
  public.equipement_tags, public.equipement_base, public.races_catalogue,
  public.classes_catalogue, public.capacites_catalogue,
  public.graphe_personnages, public.graphe_liens, public.demandes_jets
TO authenticated;

-- Les futures tables ne sont plus ouvertes d'office aux anonymes.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES    FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;


-- ── 7. Contrôle final : toute anomalie annule la migration ───
DO $$
DECLARE anomalies text;
BEGIN
  SELECT string_agg(a, ' | ') INTO anomalies FROM (
    SELECT 'RLS inactif : ' || c.relname AS a
    FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
    UNION ALL
    SELECT 'policy ouverte aux anonymes : ' || tablename || '.' || policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND roles && ARRAY['public', 'anon']::name[]
      AND NOT (cmd = 'SELECT' AND tablename IN ('graphe_personnages', 'graphe_liens', 'graphe_instantanes'))
    UNION ALL
    SELECT 'droit anonyme : ' || d.droit || ' sur ' || c.relname
    FROM pg_class c
    CROSS JOIN unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS d(droit)
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND has_table_privilege('anon', c.oid, d.droit)
      AND NOT (d.droit = 'SELECT' AND c.relname IN ('graphe_personnages', 'graphe_liens', 'graphe_instantanes'))
    UNION ALL
    SELECT 'profils modifiable par authenticated : ' || d.droit
    FROM unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS d(droit)
    WHERE has_table_privilege('authenticated', 'public.profils', d.droit)
  ) x;
  IF anomalies IS NOT NULL THEN
    RAISE EXCEPTION 'Migration annulée : %', anomalies;
  END IF;
END $$;

COMMIT;


-- ============================================================
-- VÉRIFICATIONS (lecture seule, à lancer une par une après coup)
-- ============================================================

-- a. Policies en place : 33 lignes attendues, aucune "dev_all" :
-- SELECT tablename, policyname, cmd, roles FROM pg_policies
-- WHERE schemaname = 'public' ORDER BY tablename, policyname;

-- b. Tables lisibles sans connexion : seulement les 3 tables graphe_* :
-- SELECT relname FROM pg_class
-- WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'v', 'm')
--   AND has_table_privilege('anon', oid, 'SELECT');

-- c. Personnages sans propriétaire (visibles du MJ seulement) :
-- SELECT id, nom FROM public.personnages WHERE user_id IS NULL ORDER BY nom;

-- d. Comptes MJ :
-- SELECT id, email FROM public.profils WHERE is_mj;

-- Pour associer un compte à un personnage :
-- UPDATE public.personnages SET user_id = '<id du compte>' WHERE id = '<id du personnage>';
