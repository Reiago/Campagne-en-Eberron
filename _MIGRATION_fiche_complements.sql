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
--   [x] Étape 1 — exécutée en local   [x] testée   [x] exécutée en prod (2026-12-19)
--   [x] Étape 2 — exécutée en local   [x] testée   [x] exécutée en prod (2026-12-19)
--   [x] Étape 3 — exécutée en local   [x] testée   [x] exécutée en prod (2026-12-19)
--   [x] Étape 4 — exécutée en local   [x] testée   [x] exécutée en prod (2026-12-19)
--   [x] Étape 5 — exécutée en local   [x] testée   [x] exécutée en prod (2026-12-19)
--   [x] Étape 6 — exécutée en local   [x] testée   [x] exécutée en prod (2026-12-19)
--   [x] Étape 7 — exécutée en local   [x] testée   [x] exécutée en prod (2026-12-19)
--   [x] Étape 8 — exécutée en local   [x] testée   [x] exécutée en prod (2026-12-19)
--   [x] Étape 9 — exécutée en local   [x] testée   [x] exécutée en prod (2026-12-19)
--   [x] Étape 10 — exécutée en local  [x] testée   [x] exécutée en prod (2026-12-19)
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


-- ──────────────────────────────────────────────────────────────
-- Étape 7 — États activables
-- ──────────────────────────────────────────────────────────────

-- États qu'on active en combat (Changement, Deux armes, Rage…) et qui
-- modifient automatiquement CA, vitesse, toucher et dégâts.
CREATE TABLE etats (
  id               uuid         DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id    uuid         NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  nom              text         NOT NULL,
  actif            boolean      NOT NULL DEFAULT false,
  -- capacité consommée à l'activation (facultatif)
  capacite_id      uuid         REFERENCES capacites(id) ON DELETE SET NULL,
  bonus_ca         int          NOT NULL DEFAULT 0,
  bonus_vitesse_m  numeric(4,1) NOT NULL DEFAULT 0,
  bonus_toucher    int          NOT NULL DEFAULT 0,
  -- formule ajoutée aux dégâts : '+2', '1d4', '1d6+2'
  bonus_degats     text,
  -- armes concernées : 'toutes' | 'force' | 'dexterite'
  armes_concernees text         NOT NULL DEFAULT 'toutes'
                   CHECK (armes_concernees IN ('toutes', 'force', 'dexterite')),
  -- effets non chiffrés, affichés dans le bandeau quand l'état est actif
  effets           text,
  ordre            int          NOT NULL DEFAULT 0,
  created_at       timestamptz  DEFAULT now()
);
CREATE INDEX idx_etats_pid ON etats(personnage_id, ordre);
ALTER TABLE etats ENABLE ROW LEVEL SECURITY;

-- Même policy que les autres tables du personnage. En local (vérifié le
-- 2026-12-19 via pg_policies), toutes portent encore "dev_all".
-- En prod, vérifier d'abord la policy de la table capacites :
--   SELECT policyname FROM pg_policies WHERE tablename = 'capacites';
-- → "dev_all" : exécuter la ligne ci-dessous.
CREATE POLICY "dev_all" ON etats FOR ALL USING (true) WITH CHECK (true);
-- → "prod_capacites" : exécuter plutôt celle-ci (au lieu de "dev_all") :
-- CREATE POLICY "prod_etats" ON etats
--   FOR ALL USING (
--     EXISTS (
--       SELECT 1 FROM personnages p
--       WHERE p.id = personnage_id
--         AND (p.user_id = auth.uid() OR is_mj())
--     )
--   );


-- ──────────────────────────────────────────────────────────────
-- Étape 8 — Ajustements secondaires
-- ──────────────────────────────────────────────────────────────

-- 8a. Sauts : bonus manuels (m), ajoutés avec et sans élan.
-- 8b. PV : bonus par niveau (Ensorceleur draconique, Robuste, Ténacité naine…).
-- 8c. Sorts connus : maximum (NULL = non suivi).
ALTER TABLE personnages
  ADD COLUMN bonus_saut_longueur_m numeric(4,1) NOT NULL DEFAULT 0,
  ADD COLUMN bonus_saut_hauteur_m  numeric(4,1) NOT NULL DEFAULT 0,
  ADD COLUMN bonus_pv_par_niveau   int          NOT NULL DEFAULT 0,
  ADD COLUMN sorts_connus_max      int;


-- ──────────────────────────────────────────────────────────────
-- Étape 9 — Compagnons et créatures
-- ──────────────────────────────────────────────────────────────

-- Canon occulte, familier, monture… affichés dans le bloc 10, PV
-- modifiables en Mode Jeu. pv_actuel NULL = PV au maximum.
CREATE TABLE compagnons (
  id            uuid         DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id uuid         NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  nom           text         NOT NULL,
  ca            int,
  pv_max        int,
  pv_actuel     int,
  vitesse_m     numeric(4,1),
  -- attaques : texte libre (modes d'attaque, toucher, dégâts, portée)
  attaques      text,
  description   text,
  ordre         int          NOT NULL DEFAULT 0,
  created_at    timestamptz  DEFAULT now()
);
CREATE INDEX idx_compagnons_pid ON compagnons(personnage_id, ordre);
ALTER TABLE compagnons ENABLE ROW LEVEL SECURITY;

-- Même policy que les autres tables du personnage. En local (vérifié le
-- 2026-12-19 via pg_policies), toutes portent encore "dev_all".
-- En prod, vérifier d'abord la policy de la table capacites :
--   SELECT policyname FROM pg_policies WHERE tablename = 'capacites';
-- → "dev_all" : exécuter la ligne ci-dessous.
CREATE POLICY "dev_all" ON compagnons FOR ALL USING (true) WITH CHECK (true);
-- → "prod_capacites" : exécuter plutôt celle-ci (au lieu de "dev_all") :
-- CREATE POLICY "prod_compagnons" ON compagnons
--   FOR ALL USING (
--     EXISTS (
--       SELECT 1 FROM personnages p
--       WHERE p.id = personnage_id
--         AND (p.user_id = auth.uid() OR is_mj())
--     )
--   );


-- ──────────────────────────────────────────────────────────────
-- Étape 10 — Bonus de CA optionnels
-- ──────────────────────────────────────────────────────────────

-- Le bouclier, le bonus magique et l'autre bonus d'armure deviennent
-- des lignes cochables (nom, bonus, actif) : combat à deux armes,
-- bonus contre les créatures surnaturelles…
ALTER TABLE personnages
  ADD COLUMN bonus_ca_optionnels jsonb NOT NULL
    DEFAULT '[{"nom": "Bouclier", "bonus": 2, "actif": false}]';

-- Reprise des anciennes valeurs : chaque personnage garde sa ligne
-- Bouclier (cochée s'il en portait un) ; un bonus magique ou un autre
-- bonus non nul devient une ligne cochée, la CA totale ne change pas.
UPDATE personnages SET bonus_ca_optionnels =
  jsonb_build_array(jsonb_build_object('nom', 'Bouclier', 'bonus', 2, 'actif', bouclier))
  || CASE WHEN bonus_armure_magie <> 0
       THEN jsonb_build_array(jsonb_build_object('nom', 'Bonus magique', 'bonus', bonus_armure_magie, 'actif', true))
       ELSE '[]'::jsonb END
  || CASE WHEN bonus_armure_autre <> 0
       THEN jsonb_build_array(jsonb_build_object('nom', 'Autre bonus', 'bonus', bonus_armure_autre, 'actif', true))
       ELSE '[]'::jsonb END;

ALTER TABLE personnages
  DROP COLUMN bouclier,
  DROP COLUMN bonus_armure_magie,
  DROP COLUMN bonus_armure_autre;
