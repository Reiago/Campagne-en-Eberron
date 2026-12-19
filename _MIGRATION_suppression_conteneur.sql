-- ============================================================
-- MIGRATION — Suppression d'un personnage qui possède un conteneur
--
-- Problème : supprimer un personnage dont l'inventaire contient un
-- objet-conteneur (sac, bourse…) avec des objets rangés dedans échouait
-- avec l'erreur 27000 « tuple to be updated was already modified by an
-- operation triggered by the current command ».
--
-- Cause : le trigger trig_cascade_conteneur était un BEFORE DELETE qui
-- supprime le contenu du conteneur, alors que ce contenu était déjà en
-- cours de suppression par la cascade depuis personnages.
--
-- Correction : même fonction, déclenchée en AFTER DELETE. Le nom du
-- nouveau trigger ("Cascade_conteneur", avec guillemets et majuscule) est
-- voulu : il doit se déclencher avant les triggers internes des clés
-- étrangères (« RI_ConstraintTrigger_… »), sinon le contenu des
-- conteneurs n'est plus supprimé. Voir le commentaire dans
-- supabase_schema.sql.
--
-- À exécuter d'un bloc dans l'éditeur SQL de Supabase (une transaction).
--
-- Suivi :
--   [x] exécutée en local   [x] testée   [x] exécutée en prod (2026-12-19)
-- ============================================================

BEGIN;

DROP TRIGGER IF EXISTS trig_cascade_conteneur ON equipement;

CREATE OR REPLACE FUNCTION cascade_delete_conteneur()
RETURNS TRIGGER AS $$
BEGIN
  DELETE FROM equipement
  WHERE id IN (
    SELECT et.equipement_id
    FROM equipement_tags et
    JOIN tags t ON t.id = et.tag_id
    WHERE t.conteneur_equipement_id = OLD.id
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Cascade_conteneur"
  AFTER DELETE ON equipement
  FOR EACH ROW EXECUTE FUNCTION cascade_delete_conteneur();

COMMIT;

-- Vérification (doit renvoyer une seule ligne : Cascade_conteneur, AFTER) :
-- SELECT tgname,
--        CASE WHEN tgtype & 2 = 2 THEN 'BEFORE' ELSE 'AFTER' END AS moment
-- FROM pg_trigger
-- WHERE tgrelid = 'equipement'::regclass AND NOT tgisinternal;
