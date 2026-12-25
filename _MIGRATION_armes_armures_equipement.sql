-- ============================================================
-- MIGRATION — Relier les armes et les armures à l'équipement (issue 47)
--
-- Une ligne de la table armes décrit une ATTAQUE ; elle est désormais
-- rattachée à un objet de l'inventaire (equipement_id), ou à aucun pour les
-- attaques sans objet (crocs, arme créée par un sort…). Les armures sont
-- décrites par des colonnes de equipement.
--
-- Uniquement des ajouts : l'ancienne version du site continue de fonctionner
-- après cette migration. À exécuter AVANT de mettre le nouveau code en ligne.
--
-- personnages.type_armure et bonus_armure sont conservés : ils servent
-- d'armure « saisie manuelle » (armure naturelle, armure du mage…) quand
-- aucune armure de l'équipement n'est portée.
--
-- À exécuter d'un bloc dans l'éditeur SQL de Supabase (une transaction).
--
-- Suivi :
--   [x] exécutée en local   [x] testée   [x] exécutée en prod (2026-12-25)
-- ============================================================

BEGIN;

-- ── 1. Colonnes ──────────────────────────────────────────────

ALTER TABLE armes
  ADD COLUMN equipement_id uuid REFERENCES equipement(id) ON DELETE CASCADE,
  ADD COLUMN libelle       text;

CREATE INDEX idx_armes_equipement ON armes(equipement_id);

ALTER TABLE equipement
  ADD COLUMN equipe       boolean NOT NULL DEFAULT false,
  ADD COLUMN armure_type  text CHECK (armure_type IN ('legere', 'intermediaire', 'lourde', 'bouclier')),
  ADD COLUMN armure_ca    int,
  ADD COLUMN armure_bonus int NOT NULL DEFAULT 0;

ALTER TABLE equipement_base
  ADD COLUMN arme_de_degats       text,
  ADD COLUMN arme_type_degats     text,
  ADD COLUMN arme_caracteristique text CHECK (arme_caracteristique IN ('force', 'dexterite')),
  ADD COLUMN arme_portee          text,
  ADD COLUMN arme_bonus_magie     int NOT NULL DEFAULT 0,
  ADD COLUMN armure_type          text CHECK (armure_type IN ('legere', 'intermediaire', 'lourde', 'bouclier')),
  ADD COLUMN armure_ca            int,
  ADD COLUMN armure_bonus         int NOT NULL DEFAULT 0;

-- ── 2. Tags libres « Arme » / « Armure » déjà créés → tags système ──

UPDATE tags SET nom = 'Arme', systeme = 'arme'
WHERE systeme IS NULL AND conteneur_equipement_id IS NULL AND lower(btrim(nom)) IN ('arme', 'armes');

UPDATE tags SET nom = 'Armure', systeme = 'armure'
WHERE systeme IS NULL AND conteneur_equipement_id IS NULL AND lower(btrim(nom)) IN ('armure', 'armures');

-- ── 3. Armes : lien avec l'objet du même nom ─────────────────
-- Seulement si le personnage n'a qu'un objet portant ce nom.

WITH uniques AS (
  SELECT personnage_id, lower(btrim(nom)) AS nom_norm, min(id::text)::uuid AS id
  FROM equipement
  GROUP BY personnage_id, lower(btrim(nom))
  HAVING count(*) = 1
)
UPDATE armes a
SET equipement_id = u.id
FROM uniques u
WHERE u.personnage_id = a.personnage_id
  AND u.nom_norm = lower(btrim(a.nom))
  AND btrim(a.nom) <> '';

INSERT INTO tags (personnage_id, nom, systeme)
SELECT DISTINCT a.personnage_id, 'Arme', 'arme'
FROM armes a
WHERE a.equipement_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM tags t WHERE t.personnage_id = a.personnage_id AND t.systeme = 'arme');

INSERT INTO equipement_tags (equipement_id, tag_id)
SELECT DISTINCT a.equipement_id, t.id
FROM armes a
JOIN tags t ON t.personnage_id = a.personnage_id AND t.systeme = 'arme'
WHERE a.equipement_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- ── 4. Armures : l'objet « Armure… » reçoit le type et la CA de la fiche ──
-- Seulement si le personnage porte une armure et n'a qu'un objet de ce genre.

WITH candidats AS (
  SELECT personnage_id, min(id::text)::uuid AS id
  FROM equipement
  WHERE lower(btrim(nom)) LIKE 'armure%'
  GROUP BY personnage_id
  HAVING count(*) = 1
)
UPDATE equipement e
SET armure_type = p.type_armure, armure_ca = p.bonus_armure, equipe = true
FROM candidats c
JOIN personnages p ON p.id = c.personnage_id
WHERE e.id = c.id
  AND p.type_armure IN ('legere', 'intermediaire', 'lourde')
  AND p.bonus_armure > 0;

INSERT INTO tags (personnage_id, nom, systeme)
SELECT DISTINCT e.personnage_id, 'Armure', 'armure'
FROM equipement e
WHERE e.armure_type IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM tags t WHERE t.personnage_id = e.personnage_id AND t.systeme = 'armure');

INSERT INTO equipement_tags (equipement_id, tag_id)
SELECT e.id, t.id
FROM equipement e
JOIN tags t ON t.personnage_id = e.personnage_id AND t.systeme = 'armure'
WHERE e.armure_type IS NOT NULL
ON CONFLICT DO NOTHING;

COMMIT;

-- ── Vérifications ────────────────────────────────────────────
-- Armes restées sans objet (à relier à la main dans le bloc Armes, ou à
-- laisser ainsi : crocs, sorts…) :
-- SELECT p.nom AS personnage, a.nom AS arme
-- FROM armes a JOIN personnages p ON p.id = a.personnage_id
-- WHERE a.equipement_id IS NULL ORDER BY 1, 2;
--
-- Personnages en armure sans armure reprise (la CA reste juste, en
-- « saisie manuelle ») :
-- SELECT p.nom, p.type_armure, p.bonus_armure FROM personnages p
-- WHERE p.type_armure <> 'sans'
--   AND NOT EXISTS (SELECT 1 FROM equipement e WHERE e.personnage_id = p.id AND e.equipe);
