-- ============================================================
-- MIGRATION — Demandes de jet du MJ aux joueurs
--
-- À exécuter une fois dans l'éditeur SQL de Supabase :
--   1. base locale (Studio : http://192.168.0.25:54323), pour tester ;
--   2. base de PRODUCTION, avant de mettre le site en ligne.
--
-- Suivi :
--   [x] exécutée en local   [x] testée   [x] exécutée en prod (2026-12-23)
--   [x] en prod, chaque joueur a un compte associé à son personnage (2026-12-23)
-- ============================================================

BEGIN;

CREATE TABLE demandes_jets (
  id              uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  -- Une demande à plusieurs joueurs = une ligne par personnage, même groupe_id
  groupe_id       uuid        NOT NULL,
  personnage_id   uuid        NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  type_jet        text        NOT NULL
                  CHECK (type_jet IN ('competence', 'sauvegarde', 'caracteristique', 'initiative', 'libre')),
  -- cle : compétence sans accent, caractéristique, ou formule de dés (type 'libre')
  cle             text,
  libelle         text        NOT NULL,
  message         text,
  statut          text        NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'fait', 'annule')),
  resultat        int,
  detail          text,
  saisie_manuelle boolean     NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  repondu_at      timestamptz,
  CHECK (statut <> 'fait' OR resultat IS NOT NULL)
);

CREATE INDEX idx_demandes_jets_pid  ON demandes_jets(personnage_id, statut);
CREATE INDEX idx_demandes_jets_date ON demandes_jets(created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON demandes_jets TO authenticated;

ALTER TABLE demandes_jets ENABLE ROW LEVEL SECURITY;

-- Le MJ gère toutes les demandes ; un joueur voit celles de ses personnages et
-- ne peut répondre qu'une fois, tant que la demande est en attente.
CREATE POLICY "demandes_jets_mj" ON demandes_jets
  FOR ALL TO authenticated
  USING      (EXISTS (SELECT 1 FROM profils pr WHERE pr.id = auth.uid() AND pr.is_mj))
  WITH CHECK (EXISTS (SELECT 1 FROM profils pr WHERE pr.id = auth.uid() AND pr.is_mj));

CREATE POLICY "demandes_jets_joueur_lecture" ON demandes_jets
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM personnages p WHERE p.id = personnage_id AND p.user_id = auth.uid()));

CREATE POLICY "demandes_jets_joueur_reponse" ON demandes_jets
  FOR UPDATE TO authenticated
  USING (statut = 'en_attente'
    AND EXISTS (SELECT 1 FROM personnages p WHERE p.id = personnage_id AND p.user_id = auth.uid()))
  WITH CHECK (statut = 'fait'
    AND EXISTS (SELECT 1 FROM personnages p WHERE p.id = personnage_id AND p.user_id = auth.uid()));

-- Temps réel : la modale s'ouvre chez le joueur sans recharger la page
ALTER PUBLICATION supabase_realtime ADD TABLE demandes_jets;

COMMIT;
