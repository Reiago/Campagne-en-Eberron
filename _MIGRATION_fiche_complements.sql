-- ============================================================
-- MIGRATION — Compléments de la fiche de personnage
-- (voir _PLAN_fiche_complements.md)
--
-- À exécuter sur la base de PRODUCTION, dans l'ordre des étapes,
-- UNIQUEMENT une fois toutes les étapes listées ici finalisées et
-- testées sur la base locale (Studio : http://192.168.0.25:54323).
--
-- Chaque étape a déjà été exécutée sur la base locale au fil du
-- développement : ce fichier sert de récapitulatif pour la prod.
-- supabase_schema.sql reste la référence de l'état cible.
--
-- Suivi :
--   [x] Étape 1 — exécutée en local   [x] testée   [ ] exécutée en prod
--   [x] Étape 2 — exécutée en local   [x] testée   [ ] exécutée en prod
--   [x] Étape 3 — exécutée en local   [x] testée   [ ] exécutée en prod
--   [x] Étape 4 — exécutée en local   [x] testée   [ ] exécutée en prod
--   [x] Étape 5 — exécutée en local   [x] testée   [ ] exécutée en prod
--   [x] Étape 6 — exécutée en local   [x] testée   [ ] exécutée en prod
-- ============================================================


-- ──────────────────────────────────────────────────────────────
-- Étape 1 — Sous-classe et vitesses décimales
-- ──────────────────────────────────────────────────────────────

ALTER TABLE personnages
  ADD COLUMN sous_classe text;

-- Les vitesses passent en décimal (pas de 1,5 m : 16,5 m, 7,5 m…).
-- Conversion sans perte : les valeurs entières existantes sont conservées.
ALTER TABLE personnages
  ALTER COLUMN vitesse_base_m     TYPE numeric(4,1),
  ALTER COLUMN vitesse_nage_m     TYPE numeric(4,1),
  ALTER COLUMN vitesse_escalade_m TYPE numeric(4,1),
  ALTER COLUMN vitesse_vol_m      TYPE numeric(4,1);


-- ──────────────────────────────────────────────────────────────
-- Étape 2 — Marque draconique et nouvelles origines de capacités
-- ──────────────────────────────────────────────────────────────

ALTER TABLE personnages
  ADD COLUMN marque_draconique text;

-- Le CHECK en ligne de capacites.origine porte le nom généré par Postgres.
-- S'il diffère, le retrouver avec :
--   SELECT conname FROM pg_constraint
--   WHERE conrelid = 'capacites'::regclass AND contype = 'c';
ALTER TABLE capacites
  DROP CONSTRAINT capacites_origine_check;
ALTER TABLE capacites
  ADD CONSTRAINT capacites_origine_check
  CHECK (origine IN ('perso', 'race', 'classe', 'marque', 'don', 'objet'));


-- ──────────────────────────────────────────────────────────────
-- Étape 3 — Capacités : durée, dé associé, PV temporaires
-- ──────────────────────────────────────────────────────────────

ALTER TABLE capacites
  ADD COLUMN duree          text,
  ADD COLUMN de             text,
  ADD COLUMN pv_temporaires int;


-- ──────────────────────────────────────────────────────────────
-- Étape 4 — Sorts innés à usages limités et composante matérielle
-- ──────────────────────────────────────────────────────────────

-- source : 'classe' (consomme un emplacement) | 'marque' | 'race' | 'objet' | 'don'.
-- max_utilisations NULL = sort normal ; renseigné = sort inné avec compteur.
-- rechargement : 'court' | 'long' | 'aube' | 'jamais' (comme capacites).
ALTER TABLE sorts
  ADD COLUMN source                 text NOT NULL DEFAULT 'classe',
  ADD COLUMN max_utilisations       int,
  ADD COLUMN utilisations_actuelles int  NOT NULL DEFAULT 0,
  ADD COLUMN rechargement           text,
  ADD COLUMN composante_materielle  text;


-- ──────────────────────────────────────────────────────────────
-- Étape 5 — Armes : portée et dégâts conditionnels
-- ──────────────────────────────────────────────────────────────

-- degats_conditionnels : formule de dés lancée à part ('1d6', '2d6').
-- degats_conditionnels_note : libellé court ('Marque du chasseur').
ALTER TABLE armes
  ADD COLUMN portee                    text,
  ADD COLUMN degats_conditionnels      text,
  ADD COLUMN degats_conditionnels_note text;


-- ──────────────────────────────────────────────────────────────
-- Étape 6 — Compétences et JdS : bonus conditionnels
-- ──────────────────────────────────────────────────────────────

-- bonus_de : dé en plus, facultatif ('1d4') ; condition : texte libre.
ALTER TABLE competences
  ADD COLUMN bonus_de  text,
  ADD COLUMN condition text;

-- { "intelligence": { "bonus_de": null, "condition": "Avantage vs magie" }, … }
ALTER TABLE caracteristiques
  ADD COLUMN jds_conditions jsonb NOT NULL DEFAULT '{}';
