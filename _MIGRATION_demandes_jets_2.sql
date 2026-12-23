-- ============================================================
-- MIGRATION — Demandes de jet : DD facultatif et jet secret
-- (suite de _MIGRATION_demandes_jets.sql, à exécuter après elle)
--
-- À exécuter une fois dans l'éditeur SQL de Supabase :
--   1. base locale (Studio : http://192.168.0.25:54323), pour tester ;
--   2. base de PRODUCTION, avant de mettre le site en ligne.
--
-- Suivi :
--   [x] exécutée en local   [x] testée   [x] exécutée en prod (2026-12-23)
-- ============================================================

ALTER TABLE demandes_jets
  -- DD facultatif ; dd_visible : le joueur voit « Réussite » ou « Échec »
  ADD COLUMN dd         int     CHECK (dd BETWEEN 1 AND 99),
  ADD COLUMN dd_visible boolean NOT NULL DEFAULT false,
  -- secret : le joueur lance les dés, seul le MJ voit le résultat
  ADD COLUMN secret     boolean NOT NULL DEFAULT false,
  -- NULL sans DD ou tant que le joueur n'a pas répondu
  ADD COLUMN reussite   boolean GENERATED ALWAYS AS (resultat >= dd) STORED,
  ADD CONSTRAINT demandes_jets_secret_sans_verdict CHECK (NOT (secret AND dd_visible));
