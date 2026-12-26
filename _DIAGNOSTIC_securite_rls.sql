-- ============================================================
-- DIAGNOSTIC — Sécurité RLS (LECTURE SEULE : uniquement des SELECT)
--
-- À exécuter dans l'éditeur SQL de Supabase, en PRODUCTION puis en local
-- (Studio : http://192.168.0.25:54323).
--
-- Exécuter les deux requêtes SÉPARÉMENT : l'éditeur n'affiche que le
-- résultat de la dernière.
--   Requête 1 : une seule cellule JSON, à copier en entier et à transmettre.
--               Elle ne contient aucune adresse e-mail.
--   Requête 2 : contient les e-mails des comptes. À relire soi-même.
-- ============================================================


-- ── Requête 1 : état technique ───────────────────────────────

SELECT jsonb_pretty(jsonb_build_object(

  'contexte', jsonb_build_object(
    'version', current_setting('server_version'),
    'date', now(),
    'utilisateur', current_user,
    'roles', (SELECT jsonb_object_agg(rolname, jsonb_build_object('bypassrls', rolbypassrls, 'super', rolsuper))
              FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'postgres', 'authenticator')),
    'schemas_ouverts_a_anon', (SELECT jsonb_agg(nspname::text ORDER BY nspname) FROM pg_namespace
              WHERE has_schema_privilege('anon', oid, 'USAGE') AND nspname NOT LIKE 'pg\_%'),
    'schemas_api', (SELECT jsonb_agg(c) FROM pg_roles r, unnest(r.rolconfig) c
              WHERE r.rolname = 'authenticator' AND c LIKE 'pgrst.db_schemas%')
  ),

  -- Droits : S = SELECT, I = INSERT, U = UPDATE, D = DELETE, T = TRUNCATE
  -- type : r = table, v = vue, m = vue matérialisée, p = partitionnée, f = externe
  'tables', (
    SELECT jsonb_agg(jsonb_build_object(
      'nom', c.relname::text,
      'type', c.relkind::text,
      'rls', c.relrowsecurity,
      'rls_force', c.relforcerowsecurity,
      'proprietaire', pg_get_userbyid(c.relowner)::text,
      'options', c.reloptions,
      'anon', concat(
        CASE WHEN has_table_privilege('anon', c.oid, 'SELECT')   THEN 'S' END,
        CASE WHEN has_table_privilege('anon', c.oid, 'INSERT')   THEN 'I' END,
        CASE WHEN has_table_privilege('anon', c.oid, 'UPDATE')   THEN 'U' END,
        CASE WHEN has_table_privilege('anon', c.oid, 'DELETE')   THEN 'D' END,
        CASE WHEN has_table_privilege('anon', c.oid, 'TRUNCATE') THEN 'T' END),
      'authenticated', concat(
        CASE WHEN has_table_privilege('authenticated', c.oid, 'SELECT')   THEN 'S' END,
        CASE WHEN has_table_privilege('authenticated', c.oid, 'INSERT')   THEN 'I' END,
        CASE WHEN has_table_privilege('authenticated', c.oid, 'UPDATE')   THEN 'U' END,
        CASE WHEN has_table_privilege('authenticated', c.oid, 'DELETE')   THEN 'D' END,
        CASE WHEN has_table_privilege('authenticated', c.oid, 'TRUNCATE') THEN 'T' END)
    ) ORDER BY c.relname)
    FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  ),

  'droits_par_colonne', (
    SELECT jsonb_agg(jsonb_build_object('colonne', concat(c.relname, '.', a.attname), 'acl', a.attacl::text))
    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
    WHERE c.relnamespace = 'public'::regnamespace AND a.attacl IS NOT NULL AND NOT a.attisdropped
  ),

  'policies', (
    SELECT jsonb_agg(jsonb_build_object(
      'table', concat(schemaname, '.', tablename), 'nom', policyname::text, 'permissive', permissive,
      'cmd', cmd, 'roles', roles::text, 'using', qual, 'check', with_check
    ) ORDER BY schemaname, tablename, policyname)
    FROM pg_policies WHERE schemaname IN ('public', 'storage', 'realtime')
  ),

  -- Fonctions du schéma public, hors extensions (unaccent…)
  'fonctions', (
    SELECT jsonb_agg(jsonb_build_object(
      'nom', p.oid::regprocedure::text, 'security_definer', p.prosecdef, 'config', p.proconfig,
      'proprietaire', pg_get_userbyid(p.proowner)::text,
      'anon', has_function_privilege('anon', p.oid, 'EXECUTE'),
      'authenticated', has_function_privilege('authenticated', p.oid, 'EXECUTE'),
      'source', p.prosrc
    ) ORDER BY p.proname)
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND NOT EXISTS (SELECT 1 FROM pg_depend d
                      WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
  ),

  -- actif : O = oui, D = désactivé
  'triggers', (
    SELECT jsonb_agg(jsonb_build_object('actif', t.tgenabled::text, 'definition', pg_get_triggerdef(t.oid))
                     ORDER BY t.tgname)
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    WHERE NOT t.tgisinternal
      AND (c.relnamespace = 'public'::regnamespace OR c.oid = 'auth.users'::regclass)
  ),

  -- Droits donnés d'office aux FUTURES tables, séquences et fonctions
  'droits_par_defaut', (
    SELECT jsonb_agg(jsonb_build_object('createur', pg_get_userbyid(d.defaclrole)::text,
      'type', d.defaclobjtype::text, 'acl', d.defaclacl::text))
    FROM pg_default_acl d
    WHERE d.defaclnamespace IN (0::oid, 'public'::regnamespace::oid)
  ),

  'realtime', (
    SELECT jsonb_agg(jsonb_build_object('table', concat(pt.schemaname, '.', pt.tablename),
      'replica_identity', c.relreplident::text))
    FROM pg_publication_tables pt
    JOIN pg_namespace n ON n.nspname = pt.schemaname
    JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = pt.tablename
    WHERE pt.pubname = 'supabase_realtime'
  ),

  'storage', CASE WHEN to_regclass('storage.buckets') IS NULL THEN 'absent'
    ELSE query_to_xml('SELECT id, public FROM storage.buckets', true, false, '')::text END,

  'comptes', jsonb_build_object(
    'comptes_auth', (SELECT count(*) FROM auth.users),
    'profils', (SELECT count(*) FROM public.profils),
    'profils_mj', (SELECT count(*) FROM public.profils WHERE is_mj),
    'comptes_sans_profil', (SELECT count(*) FROM auth.users u
        WHERE NOT EXISTS (SELECT 1 FROM public.profils p WHERE p.id = u.id)),
    'comptes_jamais_invites', (SELECT count(*) FROM auth.users WHERE invited_at IS NULL),
    'comptes_sans_personnage_hors_mj', (SELECT count(*) FROM public.profils p
        WHERE NOT p.is_mj AND NOT EXISTS (SELECT 1 FROM public.personnages pe WHERE pe.user_id = p.id)),
    'comptes_avec_plusieurs_personnages', (SELECT count(*) FROM (
        SELECT user_id FROM public.personnages WHERE user_id IS NOT NULL
        GROUP BY user_id HAVING count(*) > 1) x)
  ),

  'personnages_total', (SELECT count(*) FROM public.personnages),
  'personnages_sans_proprietaire', (
    SELECT jsonb_agg(jsonb_build_object('id', id, 'nom', nom) ORDER BY nom)
    FROM public.personnages WHERE user_id IS NULL
  ),

  -- Lignes qui pointent vers une ligne d'un AUTRE personnage : 0 attendu partout
  'references_croisees', jsonb_build_object(
    'armes_equipement', (SELECT count(*) FROM public.armes a
        JOIN public.equipement e ON e.id = a.equipement_id WHERE e.personnage_id <> a.personnage_id),
    'tags_conteneur', (SELECT count(*) FROM public.tags t
        JOIN public.equipement e ON e.id = t.conteneur_equipement_id WHERE e.personnage_id <> t.personnage_id),
    'etats_capacite', (SELECT count(*) FROM public.etats s
        JOIN public.capacites c ON c.id = s.capacite_id WHERE c.personnage_id <> s.personnage_id),
    'equipement_tags', (SELECT count(*) FROM public.equipement_tags et
        JOIN public.equipement e ON e.id = et.equipement_id
        JOIN public.tags t ON t.id = et.tag_id WHERE e.personnage_id <> t.personnage_id)
  )

)) AS diagnostic;


-- ── Requête 2 : comptes (contient des e-mails, à relire soi-même) ──
-- À vérifier : chaque compte est connu, et is_mj n'est à true que pour le MJ.
-- invite_le vide = compte créé autrement que par une invitation.

SELECT u.email,
       p.is_mj,
       (SELECT string_agg(pe.nom, ', ' ORDER BY pe.nom)
          FROM public.personnages pe WHERE pe.user_id = u.id) AS personnages,
       u.created_at         AS cree_le,
       u.invited_at         AS invite_le,
       u.email_confirmed_at AS confirme_le,
       u.last_sign_in_at    AS derniere_connexion
FROM auth.users u
LEFT JOIN public.profils p ON p.id = u.id
ORDER BY p.is_mj DESC NULLS LAST, u.created_at;
