-- ============================================================
-- CORRECTION DE DONNÉES — C'est Marteau, et non Frack, qui fouille
-- les archives de l'université de Morgrave (session du 5 septembre).
--
-- Aucun changement de schéma. Peut être relancé sans risque.
--
-- Suivi : [x] appliquée en local (2026-12-22)   [x] exécutée en prod (2026-12-22)
-- ============================================================

BEGIN;

UPDATE graphe_liens SET source_id = (SELECT id FROM graphe_personnages WHERE nom = 'Marteau')
WHERE source_id = (SELECT id FROM graphe_personnages WHERE nom = 'Frack')
  AND cible_id  = (SELECT id FROM graphe_personnages WHERE nom = 'Université de Morgrave')
  AND libelle   = 'Fouille les archives sous un faux nom';

UPDATE graphe_personnages
SET description = replace(description, ' Fouille les archives de Morgrave sous un faux nom.', '')
WHERE nom = 'Frack';

UPDATE graphe_personnages
SET description = replace(description, 'le pouvoir d''invoquer les ténèbres.',
  'le pouvoir d''invoquer les ténèbres. Fouille les archives de Morgrave sous un faux nom.')
WHERE nom = 'Marteau' AND description NOT LIKE '%archives de Morgrave%';

UPDATE graphe_personnages
SET description = replace(description, 'Frack y fouille les archives', 'Marteau y fouille les archives')
WHERE nom = 'Université de Morgrave';

COMMIT;
