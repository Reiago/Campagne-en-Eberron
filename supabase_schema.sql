-- ============================================================
-- Schéma complet — Eberron_Project
-- Fiches de personnage D&D 5e
-- À exécuter dans l'éditeur SQL du tableau de bord Supabase
-- Authentication › Providers › Email : doit être activé
-- ============================================================


-- ══════════════════════════════════════════════════════════════
-- 0. NETTOYAGE (supprime l'ancien schéma de test)
-- ══════════════════════════════════════════════════════════════

DROP TABLE IF EXISTS demandes_jets       CASCADE;
DROP TABLE IF EXISTS graphe_instantanes  CASCADE;
DROP TABLE IF EXISTS graphe_liens        CASCADE;
DROP TABLE IF EXISTS graphe_personnages  CASCADE;
DROP TABLE IF EXISTS equipement_tags     CASCADE;
DROP TABLE IF EXISTS tags                CASCADE;
DROP TABLE IF EXISTS equipement          CASCADE;
DROP TABLE IF EXISTS equipement_base     CASCADE;
DROP TABLE IF EXISTS compagnons          CASCADE;
DROP TABLE IF EXISTS etats               CASCADE;
DROP TABLE IF EXISTS capacites           CASCADE;
DROP TABLE IF EXISTS sorts               CASCADE;
DROP TABLE IF EXISTS emplacements_sorts  CASCADE;
DROP TABLE IF EXISTS armes               CASCADE;
DROP TABLE IF EXISTS competences         CASCADE;
DROP TABLE IF EXISTS caracteristiques    CASCADE;
DROP TABLE IF EXISTS profils             CASCADE;
DROP TABLE IF EXISTS personnages         CASCADE;
DROP TABLE IF EXISTS capacites_catalogue CASCADE;
DROP TABLE IF EXISTS classes_catalogue   CASCADE;
DROP TABLE IF EXISTS races_catalogue     CASCADE;

DROP FUNCTION IF EXISTS init_personnage()          CASCADE;
DROP FUNCTION IF EXISTS set_updated_at()           CASCADE;
DROP FUNCTION IF EXISTS create_profil_on_signup()  CASCADE;
DROP FUNCTION IF EXISTS cascade_delete_conteneur() CASCADE;


-- ══════════════════════════════════════════════════════════════
-- 1. CATALOGUE — RACES, CLASSES & CAPACITÉS (officiel, géré par le MJ)
-- ══════════════════════════════════════════════════════════════
-- Alimente les listes déroulantes Race/Classe du bloc 1 · Identité.
-- capacites_catalogue : capacités associables à une race OU une classe
-- (jamais les deux), au format Catégorie / Titre / Valeur, ex. pour
-- "Féral" → ("Augmentation de caractéristiques", "Dextérité", "+1").
-- Ces capacités sont copiées (voir capacites.catalogue_id) dans la fiche
-- d'un personnage au moment où il choisit sa race/classe — elles restent
-- ensuite éditables indépendamment du catalogue.

CREATE TABLE races_catalogue (
  id         uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  nom        text        NOT NULL UNIQUE,
  ordre      int         NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE classes_catalogue (
  id         uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  nom        text        NOT NULL UNIQUE,
  ordre      int         NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE capacites_catalogue (
  id         uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  race_id    uuid        REFERENCES races_catalogue(id)   ON DELETE CASCADE,
  classe_id  uuid        REFERENCES classes_catalogue(id) ON DELETE CASCADE,
  categorie  text        NOT NULL,
  titre      text        NOT NULL,
  valeur     text        NOT NULL,
  ordre      int         NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT capacites_catalogue_un_seul_parent
    CHECK ((race_id IS NOT NULL)::int + (classe_id IS NOT NULL)::int = 1)
);

-- Liste officielle imposée par la campagne (issue #30) — le contenu des
-- capacités associées à chaque race/classe reste à saisir via la page MJ
-- races-classes-base.html, capacites_catalogue démarre vide.
INSERT INTO races_catalogue (nom, ordre) VALUES
  ('Changelin', 1), ('Demi elfe', 2), ('Demi orc', 3), ('Drakeide', 4), ('Elfe', 5),
  ('Féral', 6), ('Forgelier', 7), ('Gnome', 8), ('Hobbit', 9), ('Humain', 10),
  ('Kalashtar', 11), ('Nain', 12);

INSERT INTO classes_catalogue (nom, ordre) VALUES
  ('Artificier', 1), ('Barbare', 2), ('Barde', 3), ('Clerc', 4), ('Ensorceleur', 5),
  ('Guerrier', 6), ('Magicien', 7), ('Moine', 8), ('Occultiste', 9), ('Paladin', 10),
  ('Rodeur', 11), ('Roublard', 12);


-- ══════════════════════════════════════════════════════════════
-- 2. TABLE PRINCIPALE — personnages
-- ══════════════════════════════════════════════════════════════

CREATE TABLE personnages (
  id                          uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id                     uuid        REFERENCES auth.users(id) ON DELETE SET NULL,

  -- Bloc 1 · Identité
  nom                         text        NOT NULL DEFAULT 'Nouveau personnage',
  classe_id                   uuid        REFERENCES classes_catalogue(id) ON DELETE SET NULL,
  sous_classe                 text,
  niveau                      int         NOT NULL DEFAULT 1 CHECK (niveau BETWEEN 1 AND 20),
  race_id                     uuid        REFERENCES races_catalogue(id) ON DELETE SET NULL,
  marque_draconique           text,
  age                         int,
  taille_cm                   int,
  poids_kg                    numeric(5,1),
  dieu                        text,
  devise                      text,
  xp                          int         NOT NULL DEFAULT 0,
  alignement                  text,
  description_physique        text,

  -- Bloc 3 · Vitesses (en mètres, décimales : pas de 1,5 m)
  vitesse_base_m              numeric(4,1) NOT NULL DEFAULT 9,
  vitesse_nage_m              numeric(4,1),
  vitesse_escalade_m          numeric(4,1),
  vitesse_vol_m               numeric(4,1),
  -- Sauts : bonus manuels (m) ajoutés aux valeurs calculées (règle officielle),
  -- avec et sans élan
  bonus_saut_longueur_m       numeric(4,1) NOT NULL DEFAULT 0,
  bonus_saut_hauteur_m        numeric(4,1) NOT NULL DEFAULT 0,

  -- Bloc 4 · Armure
  -- Armure en « saisie manuelle » (armure naturelle, armure du mage…), utilisée
  -- seulement si aucune armure de l'équipement n'est portée (equipement.equipe).
  -- type_armure : 'sans' | 'legere' | 'intermediaire' | 'lourde'
  type_armure                 text        NOT NULL DEFAULT 'sans',
  bonus_armure                int         NOT NULL DEFAULT 0,
  -- Bonus optionnels cochables (bouclier, combat à deux armes…) :
  -- [{ "nom": "Bouclier", "bonus": 2, "actif": false }, …]
  -- Seules les lignes "actif" s'ajoutent à la CA totale.
  bonus_ca_optionnels         jsonb       NOT NULL
                              DEFAULT '[{"nom": "Bouclier", "bonus": 2, "actif": false}]',

  -- Bloc 5 · Points de vie
  -- type_de_vie : 'd6' | 'd8' | 'd10' | 'd12'
  type_de_vie                 text        NOT NULL DEFAULT 'd8',
  pv_max                      int,
  pv_actuel                   int,
  pv_temporaires              int         NOT NULL DEFAULT 0,
  -- PV en plus à chaque niveau (Ensorceleur draconique, Robuste, Ténacité naine…)
  bonus_pv_par_niveau         int         NOT NULL DEFAULT 0,
  des_de_vie_depenses         int         NOT NULL DEFAULT 0,
  jds_succes                  int         NOT NULL DEFAULT 0 CHECK (jds_succes BETWEEN 0 AND 3),
  jds_echecs                  int         NOT NULL DEFAULT 0 CHECK (jds_echecs BETWEEN 0 AND 3),
  -- Jets de dé par niveau : tableau JSON [roll_niv1, roll_niv2, ...]
  -- roll_niv1 = max du dé (calculé auto) ; niveaux suivants = jet réel du joueur (null si non saisi)
  pv_niveaux_roules           jsonb       NOT NULL DEFAULT '[]',

  -- Bloc 6 · Inspiration
  inspiration                 boolean     NOT NULL DEFAULT false,

  -- Bloc 9 · Sorts
  -- caracteristique_incantation : 'charisme' | 'sagesse' | 'intelligence'
  -- (ou 'force' | 'dexterite' | 'constitution' si un objet l'impose)
  caracteristique_incantation text,
  -- Nombre maximal de sorts connus (classes à sorts connus) ; NULL = non suivi
  sorts_connus_max            int,

  -- Bloc 10 · Traits & capacités
  -- Les traits raciaux et capacités de classe sont désormais des lignes de
  -- la table capacites (origine = 'race' / 'classe'), au même titre que les
  -- capacités à utilisations limitées — voir section 9.
  maitrises_langues           text,

  -- Bloc 11 · Personnalité
  trait_personnalite_1        text,
  trait_personnalite_2        text,
  ideal                       text,
  lien                        text,
  defaut                      text,
  historique_background       text,

  -- Bloc 12 · Notes
  notes                       text,
  bonus_malus                 text,

  created_at                  timestamptz DEFAULT now(),
  updated_at                  timestamptz DEFAULT now()
);


-- ══════════════════════════════════════════════════════════════
-- 3. PROFILS UTILISATEURS
-- Étend auth.users avec le rôle MJ / joueur
-- ══════════════════════════════════════════════════════════════

CREATE TABLE profils (
  id          uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email       text,
  is_mj       boolean     NOT NULL DEFAULT false,
  created_at  timestamptz DEFAULT now()
);


-- ══════════════════════════════════════════════════════════════
-- 4. CARACTÉRISTIQUES (1 ligne par personnage)
-- ══════════════════════════════════════════════════════════════

CREATE TABLE caracteristiques (
  id                        uuid    DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id             uuid    NOT NULL REFERENCES personnages(id) ON DELETE CASCADE UNIQUE,

  -- 6 statistiques
  force                     int     NOT NULL DEFAULT 10 CHECK (force        BETWEEN 1 AND 30),
  intelligence              int     NOT NULL DEFAULT 10 CHECK (intelligence BETWEEN 1 AND 30),
  sagesse                   int     NOT NULL DEFAULT 10 CHECK (sagesse      BETWEEN 1 AND 30),
  dexterite                 int     NOT NULL DEFAULT 10 CHECK (dexterite    BETWEEN 1 AND 30),
  constitution              int     NOT NULL DEFAULT 10 CHECK (constitution BETWEEN 1 AND 30),
  charisme                  int     NOT NULL DEFAULT 10 CHECK (charisme     BETWEEN 1 AND 30),

  -- Maîtrises des jets de sauvegarde
  maitrise_jds_force        boolean NOT NULL DEFAULT false,
  maitrise_jds_intelligence boolean NOT NULL DEFAULT false,
  maitrise_jds_sagesse      boolean NOT NULL DEFAULT false,
  maitrise_jds_dexterite    boolean NOT NULL DEFAULT false,
  maitrise_jds_constitution boolean NOT NULL DEFAULT false,
  maitrise_jds_charisme     boolean NOT NULL DEFAULT false,

  -- Bonus conditionnels des jets de sauvegarde, par caractéristique :
  -- { "intelligence": { "bonus_de": null, "condition": "Avantage vs magie" }, … }
  -- (une condition commençant par « Avantage » / « Désavantage » lance 2d20)
  jds_conditions            jsonb   NOT NULL DEFAULT '{}'
);


-- ══════════════════════════════════════════════════════════════
-- 5. COMPÉTENCES (18 lignes par personnage)
-- ══════════════════════════════════════════════════════════════

CREATE TABLE competences (
  id            uuid    DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id uuid    NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  nom           text    NOT NULL,   -- 'acrobaties', 'arcanes', etc.
  maitrise      boolean NOT NULL DEFAULT false,
  expertise     boolean NOT NULL DEFAULT false,
  -- bonus_de : dé en plus, facultatif ('1d4') ; condition : texte libre
  -- ('Créatures surnaturelles', 'Avantage vs ennemis jurés', 'Désavantage (armure lourde)')
  bonus_de      text,
  condition     text,
  UNIQUE(personnage_id, nom)
);


-- ══════════════════════════════════════════════════════════════
-- 6. ARMES (N lignes par personnage)
-- ══════════════════════════════════════════════════════════════
-- Une ligne = une attaque. equipement_id (ajouté en section 11, la table
-- equipement n'existant pas encore ici) la rattache à un objet de
-- l'inventaire ; NULL pour une attaque sans objet (crocs, sort…).
-- nom : affiché seulement sans objet lié (sinon, nom de l'objet).
-- libelle : précision facultative quand un objet a plusieurs attaques
-- (« lancer », « à deux mains »).

CREATE TABLE armes (
  id                   uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id        uuid        NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  nom                  text        NOT NULL DEFAULT 'Arme',
  -- caracteristique : 'force' | 'dexterite'
  caracteristique      text        NOT NULL DEFAULT 'force',
  maitrise             boolean     NOT NULL DEFAULT true,
  bonus_magie          int         NOT NULL DEFAULT 0,
  bonus_special        int         NOT NULL DEFAULT 0,
  de_degats            text        NOT NULL DEFAULT '1d6',
  bonus_degats_special int         NOT NULL DEFAULT 0,
  -- type_degats : 'tranchant' | 'perforant' | 'contondant' | autre
  type_degats          text,
  -- portee : texte libre ('1,5 m', '45/180 m')
  portee               text,
  -- degats_conditionnels : dés en plus selon la cible ou la situation
  -- ('1d6', '2d6'), lancés à part ; degats_conditionnels_note : libellé
  -- court de la condition ('Marque du chasseur')
  degats_conditionnels      text,
  degats_conditionnels_note text,
  libelle              text,
  ordre                int         NOT NULL DEFAULT 0,
  created_at           timestamptz DEFAULT now()
);


-- ══════════════════════════════════════════════════════════════
-- 7. EMPLACEMENTS DE SORTS (niveaux 0–9, 10 lignes par personnage)
-- ══════════════════════════════════════════════════════════════

CREATE TABLE emplacements_sorts (
  id                    uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id         uuid NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  niveau_sort           int  NOT NULL CHECK (niveau_sort BETWEEN 0 AND 9),
  max_emplacements      int  NOT NULL DEFAULT 0,
  emplacements_utilises int  NOT NULL DEFAULT 0,
  sorts_prepares        int  NOT NULL DEFAULT 0,
  UNIQUE(personnage_id, niveau_sort)
);


-- ══════════════════════════════════════════════════════════════
-- 8. SORTS (N lignes par personnage)
-- ══════════════════════════════════════════════════════════════
-- source : 'classe' (sort normal, consomme un emplacement) | 'marque'
--   | 'race' | 'objet' | 'don'.
-- Sort inné (source ≠ 'classe') : lancé sans emplacement, avec son propre
-- compteur (max_utilisations / utilisations_actuelles) remis à zéro selon
-- rechargement ('court' | 'long' | 'aube' | 'jamais', comme capacites).
-- max_utilisations NULL = sort normal. Les sorts innés ne comptent pas
-- dans les sorts préparés.

CREATE TABLE sorts (
  id                     uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id          uuid        NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  nom                    text        NOT NULL,
  niveau_sort            int         NOT NULL DEFAULT 0 CHECK (niveau_sort BETWEEN 0 AND 9),
  prepare                boolean     NOT NULL DEFAULT false,
  temps_incantation      text,
  duree                  text,
  portee                 text,
  concentration          boolean     NOT NULL DEFAULT false,
  composante_v           boolean     NOT NULL DEFAULT false,
  composante_s           boolean     NOT NULL DEFAULT false,
  composante_m           boolean     NOT NULL DEFAULT false,
  -- composante_materielle : détail de la composante M ou du focaliseur
  composante_materielle  text,
  description            text,
  source                 text        NOT NULL DEFAULT 'classe',
  max_utilisations       int,
  utilisations_actuelles int         NOT NULL DEFAULT 0,
  rechargement           text,
  ordre                  int         NOT NULL DEFAULT 0,
  created_at             timestamptz DEFAULT now()
);


-- ══════════════════════════════════════════════════════════════
-- 9. CAPACITÉS (traits raciaux, capacités de classe & à utilisations
--    limitées — N lignes par personnage)
-- ══════════════════════════════════════════════════════════════
-- origine : 'perso' (créée librement par le joueur) | 'race' | 'classe'
--   | 'marque' (marque draconique) | 'don' | 'objet' (objet magique).
-- categorie/catalogue_id ne sont renseignés que pour les capacités copiées
-- depuis capacites_catalogue (voir section 1) ; catalogue_id est une
-- référence informative (NULL si capacité personnalisée ou si l'entrée du
-- catalogue d'origine a été supprimée depuis), sur le modèle de
-- equipement.base_id.

CREATE TABLE capacites (
  id                     uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id          uuid        NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  nom                    text        NOT NULL,
  origine                text        NOT NULL DEFAULT 'perso' CHECK (origine IN ('perso', 'race', 'classe', 'marque', 'don', 'objet')),
  categorie              text,
  catalogue_id           uuid        REFERENCES capacites_catalogue(id) ON DELETE SET NULL,
  max_utilisations       int         NOT NULL DEFAULT 1,
  utilisations_actuelles int         NOT NULL DEFAULT 0,
  -- rechargement : 'court' | 'long' | 'aube' | 'jamais'
  rechargement           text        NOT NULL DEFAULT 'long',
  -- action_requise : 'Action' | 'Action bonus' | 'Réaction' | 'Libre'
  action_requise         text,
  description            text,
  -- duree : texte libre ('1 minute', '1 heure'…)
  duree                  text,
  -- de : dé associé, lançable depuis la carte ('1d4', '1d6+2'…)
  de                     text,
  -- pv_temporaires : PV temporaires accordés à l'utilisation (non cumulables)
  pv_temporaires         int,
  ordre                  int         NOT NULL DEFAULT 0,
  created_at             timestamptz DEFAULT now()
);


-- ══════════════════════════════════════════════════════════════
-- 9 bis. ÉTATS ACTIVABLES (Changement, Deux armes, Rage… — N lignes
--        par personnage)
-- ══════════════════════════════════════════════════════════════
-- Activés en Mode Jeu, ils modifient automatiquement les valeurs
-- calculées (CA, vitesse, toucher, dégâts). Un repos les désactive.
-- capacite_id : capacité consommée à l'activation (une utilisation et,
-- le cas échéant, ses PV temporaires).

CREATE TABLE etats (
  id               uuid         DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id    uuid         NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  nom              text         NOT NULL,
  actif            boolean      NOT NULL DEFAULT false,
  capacite_id      uuid         REFERENCES capacites(id) ON DELETE SET NULL,
  bonus_ca         int          NOT NULL DEFAULT 0,
  bonus_vitesse_m  numeric(4,1) NOT NULL DEFAULT 0,
  bonus_toucher    int          NOT NULL DEFAULT 0,
  -- bonus_degats : formule ajoutée aux dégâts ('+2', '1d4', '1d6+2')
  bonus_degats     text,
  -- armes_concernees : 'toutes' | 'force' | 'dexterite'
  armes_concernees text         NOT NULL DEFAULT 'toutes'
                   CHECK (armes_concernees IN ('toutes', 'force', 'dexterite')),
  -- effets : effets non chiffrés, affichés dans le bandeau quand l'état est actif
  effets           text,
  ordre            int          NOT NULL DEFAULT 0,
  created_at       timestamptz  DEFAULT now()
);


-- ══════════════════════════════════════════════════════════════
-- 9 ter. COMPAGNONS & CRÉATURES (canon occulte, familier, monture…
--        — N lignes par personnage)
-- ══════════════════════════════════════════════════════════════
-- Affichés dans le bloc 10 ; les PV actuels restent modifiables en
-- Mode Jeu. pv_actuel NULL = PV au maximum.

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


-- ══════════════════════════════════════════════════════════════
-- 10. ÉQUIPEMENT DE BASE (catalogue officiel, géré par le MJ)
-- ══════════════════════════════════════════════════════════════
-- nom_normalise : calculé côté JS (minuscule, accents retirés) avant insert,
-- utilisé pour la détection de doublons à l'import CSV.
-- tags : libellés convertis en tags personnels du joueur lors de l'import
-- sur sa fiche (pas de FK, les tags sont scopés par personnage).
-- conteneur : si true, l'ajout de cet objet sur une fiche joueur crée
-- automatiquement le tag-conteneur associé (équivalent du bouton "Faire de
-- cet objet un conteneur"), sans manipulation supplémentaire du joueur.
-- arme_* / armure_* : recopiés sur la fiche si l'objet porte le tag « Arme »
-- ou « Armure ».

CREATE TABLE equipement_base (
  id            uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  nom           text        NOT NULL,
  nom_normalise text        NOT NULL,
  valeur_pc     int         NOT NULL DEFAULT 0,
  poids         numeric(8,3),
  tags          text[]      NOT NULL DEFAULT '{}',
  description   text,
  conteneur     boolean     NOT NULL DEFAULT false,
  arme_de_degats       text,
  arme_type_degats     text,
  arme_caracteristique text CHECK (arme_caracteristique IN ('force', 'dexterite')),
  arme_portee          text,
  arme_bonus_magie     int  NOT NULL DEFAULT 0,
  armure_type          text CHECK (armure_type IN ('legere', 'intermediaire', 'lourde', 'bouclier')),
  armure_ca            int,
  armure_bonus         int  NOT NULL DEFAULT 0,
  created_at    timestamptz DEFAULT now(),
  updated_at    timestamptz DEFAULT now()
);


-- ══════════════════════════════════════════════════════════════
-- 11. ÉQUIPEMENT & POSSESSIONS (N lignes par personnage)
-- ══════════════════════════════════════════════════════════════
-- valeur_pc : valeur de l'objet en pièces de cuivre (conversion à l'affichage).
-- base_id : référence informative vers l'objet officiel d'origine (NULL si
-- objet custom ou si l'objet de base a été supprimé du catalogue depuis).
-- armure_* : renseignés si l'objet porte le tag système « Armure ».
-- armure_ca : CA de base (11, 14, 18…), ou bonus donné par un bouclier (2).
-- armure_bonus : bonus magique. equipe : armure ou bouclier porté (un seul de
-- chaque à la fois, garanti côté front).

CREATE TABLE equipement (
  id            uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id uuid        NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  nom           text        NOT NULL,
  description   text,
  quantite      int         NOT NULL DEFAULT 1,
  poids         numeric(8,3),
  valeur_pc     int         NOT NULL DEFAULT 0,
  base_id       uuid        REFERENCES equipement_base(id) ON DELETE SET NULL,
  equipe        boolean     NOT NULL DEFAULT false,
  armure_type   text        CHECK (armure_type IN ('legere', 'intermediaire', 'lourde', 'bouclier')),
  armure_ca     int,
  armure_bonus  int         NOT NULL DEFAULT 0,
  ordre         int         NOT NULL DEFAULT 0,
  created_at    timestamptz DEFAULT now()
);

-- Supprimer un objet supprime ses attaques.
ALTER TABLE armes
  ADD COLUMN equipement_id uuid REFERENCES equipement(id) ON DELETE CASCADE;


-- ══════════════════════════════════════════════════════════════
-- 12. TAGS (libres, créés à la demande par personnage)
-- ══════════════════════════════════════════════════════════════
-- systeme : 'monnaie' | 'base' | 'arme' | 'armure' | NULL (tag libre).
-- 'arme' : l'objet a une ou plusieurs lignes dans armes ; 'armure' : ses
-- colonnes armure_* sont renseignées.
-- conteneur_equipement_id : si non NULL, ce tag est un tag-conteneur lié à
-- un objet précis de l'inventaire (ex. "Bourse") ; les objets qui portent ce
-- tag sont considérés comme rangés dans cet objet. Pas de contrainte
-- UNIQUE(personnage_id, nom) : plusieurs tags-conteneurs homonymes doivent
-- pouvoir coexister (ex. deux "Bourse" différentes) — désambiguïsation "#n"
-- calculée côté front à l'affichage, jamais stockée en DB.

CREATE TABLE tags (
  id                      uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id           uuid        NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  nom                     text        NOT NULL,
  systeme                 text,
  conteneur_equipement_id uuid        REFERENCES equipement(id) ON DELETE CASCADE,
  ordre                   int         NOT NULL DEFAULT 0,
  created_at              timestamptz DEFAULT now()
);


-- ══════════════════════════════════════════════════════════════
-- 13. EQUIPEMENT_TAGS (liaison many-to-many)
-- ══════════════════════════════════════════════════════════════

CREATE TABLE equipement_tags (
  equipement_id uuid NOT NULL REFERENCES equipement(id) ON DELETE CASCADE,
  tag_id        uuid NOT NULL REFERENCES tags(id)       ON DELETE CASCADE,
  PRIMARY KEY (equipement_id, tag_id)
);


-- ══════════════════════════════════════════════════════════════
-- 14. GRAPHE DES RELATIONS (page relations.html)
-- ══════════════════════════════════════════════════════════════
-- Indépendant des fiches (table personnages) : un nœud par personnage,
-- PNJ ou organisation de la campagne, et un lien par relation.
-- image : URL ou data URL (image redimensionnée côté client, ~160 px).
-- pos_x / pos_y : position sur le canevas, NULL = placement automatique.
-- oriente : true = flèche de source vers cible, false = lien réciproque.
-- Migration correspondante : supabase/migrations/20260918120000_graphe_relations.sql

CREATE TABLE graphe_personnages (
  id          uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  nom         text        NOT NULL,
  -- type : 'pj' | 'pnj' | 'organisation'
  type        text        NOT NULL DEFAULT 'pnj' CHECK (type IN ('pj', 'pnj', 'organisation')),
  -- statut : 'vivant' | 'mort' | 'inconnu'
  statut      text        NOT NULL DEFAULT 'vivant' CHECK (statut IN ('vivant', 'mort', 'inconnu')),
  description text,
  image       text,
  pos_x       numeric,
  pos_y       numeric,
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

CREATE TABLE graphe_liens (
  id          uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  source_id   uuid        NOT NULL REFERENCES graphe_personnages(id) ON DELETE CASCADE,
  cible_id    uuid        NOT NULL REFERENCES graphe_personnages(id) ON DELETE CASCADE,
  -- type : 'allie' | 'ennemi' | 'famille' | 'affaires' | 'neutre'
  type        text        NOT NULL DEFAULT 'neutre' CHECK (type IN ('allie', 'ennemi', 'famille', 'affaires', 'neutre')),
  libelle     text,
  description text,
  oriente     boolean     NOT NULL DEFAULT false,
  created_at  timestamptz DEFAULT now(),
  CONSTRAINT graphe_liens_pas_de_boucle CHECK (source_id <> cible_id)
);

-- Instantanés : copie figée de la toile (nodes / links = lignes des deux
-- tables ci-dessus), consultable en lecture seule depuis relations.html.
-- Migration correspondante : supabase/migrations/20261101120000_graphe_instantanes.sql
CREATE TABLE graphe_instantanes (
  id          uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  libelle     text        NOT NULL,
  nodes       jsonb       NOT NULL DEFAULT '[]'::jsonb,
  links       jsonb       NOT NULL DEFAULT '[]'::jsonb,
  created_at  timestamptz DEFAULT now()
);


-- ══════════════════════════════════════════════════════════════
-- DEMANDES DE JET (MJ → joueurs)
-- Migrations correspondantes : _MIGRATION_demandes_jets.sql puis _MIGRATION_demandes_jets_2.sql
-- ══════════════════════════════════════════════════════════════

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
  -- DD facultatif ; dd_visible : le joueur voit « Réussite » ou « Échec »
  dd              int         CHECK (dd BETWEEN 1 AND 99),
  dd_visible      boolean     NOT NULL DEFAULT false,
  -- secret : le joueur lance les dés, seul le MJ voit le résultat
  secret          boolean     NOT NULL DEFAULT false,
  -- NULL sans DD ou tant que le joueur n'a pas répondu
  reussite        boolean     GENERATED ALWAYS AS (resultat >= dd) STORED,
  CHECK (statut <> 'fait' OR resultat IS NOT NULL),
  CONSTRAINT demandes_jets_secret_sans_verdict CHECK (NOT (secret AND dd_visible))
);


-- ══════════════════════════════════════════════════════════════
-- INDEX
-- ══════════════════════════════════════════════════════════════

CREATE INDEX idx_personnages_user_id    ON personnages(user_id);
CREATE INDEX idx_personnages_race_id    ON personnages(race_id);
CREATE INDEX idx_personnages_classe_id  ON personnages(classe_id);
CREATE INDEX idx_capacites_catalogue_race   ON capacites_catalogue(race_id, ordre);
CREATE INDEX idx_capacites_catalogue_classe ON capacites_catalogue(classe_id, ordre);
CREATE INDEX idx_capacites_catalogue_id ON capacites(catalogue_id);
CREATE INDEX idx_caracteristiques_pid   ON caracteristiques(personnage_id);
CREATE INDEX idx_competences_pid        ON competences(personnage_id);
CREATE INDEX idx_armes_pid              ON armes(personnage_id, ordre);
CREATE INDEX idx_armes_equipement       ON armes(equipement_id);
CREATE INDEX idx_emplacements_pid       ON emplacements_sorts(personnage_id, niveau_sort);
CREATE INDEX idx_sorts_pid              ON sorts(personnage_id, niveau_sort, ordre);
CREATE INDEX idx_capacites_pid          ON capacites(personnage_id, ordre);
CREATE INDEX idx_etats_pid              ON etats(personnage_id, ordre);
CREATE INDEX idx_compagnons_pid         ON compagnons(personnage_id, ordre);
CREATE INDEX idx_equipement_pid         ON equipement(personnage_id, ordre);
CREATE UNIQUE INDEX idx_equipement_base_nom_normalise ON equipement_base(nom_normalise);
CREATE INDEX idx_equipement_base_nom    ON equipement_base(nom);
CREATE INDEX idx_tags_pid               ON tags(personnage_id);
CREATE INDEX idx_tags_conteneur         ON tags(conteneur_equipement_id);
CREATE INDEX idx_equipement_tags_tag    ON equipement_tags(tag_id);
CREATE INDEX idx_graphe_liens_source    ON graphe_liens(source_id);
CREATE INDEX idx_graphe_liens_cible     ON graphe_liens(cible_id);
CREATE INDEX idx_demandes_jets_pid  ON demandes_jets(personnage_id, statut);
CREATE INDEX idx_demandes_jets_date ON demandes_jets(created_at);


-- ══════════════════════════════════════════════════════════════
-- TRIGGERS
-- ══════════════════════════════════════════════════════════════

-- ── Mise à jour automatique de updated_at ───────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trig_personnages_updated_at
  BEFORE UPDATE ON personnages
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trig_graphe_personnages_updated_at
  BEFORE UPDATE ON graphe_personnages
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ── Cascade conteneur → contenu ──────────────────────────────
-- Supprimer un objet conteneur (ex. "Bourse") supprime aussi les objets
-- qui portent le tag-conteneur associé. PostgreSQL gère nativement la
-- récursion si un conteneur contient un autre conteneur ; aucun cycle
-- n'est possible puisqu'un objet ne peut pas se contenir lui-même (le
-- conteneur est lié au tag, pas directement à l'objet contenu).
--
-- Trigger AFTER (et non BEFORE) : un BEFORE DELETE qui supprime d'autres
-- lignes de equipement échoue (erreur 27000, « tuple to be updated was
-- already modified… ») dès que ces lignes font partie de la même
-- suppression : suppression d'un personnage (cascade sur tout son
-- équipement) ou DELETE d'un conteneur et de son contenu en une requête.
-- En AFTER, les lignes déjà supprimées sont simplement ignorées.
--
-- Son nom, entre guillemets avec une majuscule, est VOULU : les triggers
-- AFTER d'une même table se déclenchent par ordre alphabétique de nom
-- (ordre des octets), et celui-ci doit passer AVANT les triggers internes
-- des clés étrangères (« RI_ConstraintTrigger_… »). Sinon la cascade
-- ON DELETE a déjà supprimé le tag-conteneur et ses liens quand il
-- s'exécute, et le contenu n'est plus retrouvé. Un nom en minuscules
-- (ex. trig_cascade_conteneur) casserait la cascade.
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


-- ── Initialisation automatique des tables enfants ────────────
-- Déclenché après chaque INSERT dans personnages.
-- Crée les lignes obligatoires (1 pour caracteristiques,
-- 18 pour competences, 10 pour emplacements_sorts).
CREATE OR REPLACE FUNCTION init_personnage()
RETURNS TRIGGER AS $$
DECLARE
  comp text;
  niv  int;
BEGIN
  -- 1 ligne de caractéristiques
  INSERT INTO caracteristiques (personnage_id) VALUES (NEW.id);

  -- 18 lignes de compétences
  FOREACH comp IN ARRAY ARRAY[
    'acrobaties', 'arcanes',     'athletisme',   'discretion',
    'dressage',   'escamotage',  'histoire',     'intimidation',
    'investigation', 'medecine', 'nature',       'perception',
    'perspicacite',  'persuasion','religion',    'representation',
    'survie',     'tromperie'
  ] LOOP
    INSERT INTO competences (personnage_id, nom) VALUES (NEW.id, comp);
  END LOOP;

  -- 10 lignes d'emplacements de sorts (niveaux 0 à 9)
  FOR niv IN 0..9 LOOP
    INSERT INTO emplacements_sorts (personnage_id, niveau_sort) VALUES (NEW.id, niv);
  END LOOP;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trig_init_personnage
  AFTER INSERT ON personnages
  FOR EACH ROW EXECUTE FUNCTION init_personnage();


-- ── Création automatique du profil à l'inscription ───────────
-- Déclenché après chaque nouvel utilisateur dans auth.users.
CREATE OR REPLACE FUNCTION create_profil_on_signup()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profils (id, email)
  VALUES (NEW.id, NEW.email)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trig_create_profil
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION create_profil_on_signup();


-- ══════════════════════════════════════════════════════════════
-- RLS — ROW LEVEL SECURITY
-- PHASE DE DÉVELOPPEMENT : policies permissives (accès total)
-- Remplacer par les policies de production en Phase 5
-- ══════════════════════════════════════════════════════════════

ALTER TABLE personnages        ENABLE ROW LEVEL SECURITY;
ALTER TABLE profils            ENABLE ROW LEVEL SECURITY;
ALTER TABLE caracteristiques   ENABLE ROW LEVEL SECURITY;
ALTER TABLE competences        ENABLE ROW LEVEL SECURITY;
ALTER TABLE armes              ENABLE ROW LEVEL SECURITY;
ALTER TABLE emplacements_sorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE sorts              ENABLE ROW LEVEL SECURITY;
ALTER TABLE capacites          ENABLE ROW LEVEL SECURITY;
ALTER TABLE etats              ENABLE ROW LEVEL SECURITY;
ALTER TABLE compagnons         ENABLE ROW LEVEL SECURITY;
ALTER TABLE equipement         ENABLE ROW LEVEL SECURITY;
ALTER TABLE equipement_base    ENABLE ROW LEVEL SECURITY;
ALTER TABLE tags               ENABLE ROW LEVEL SECURITY;
ALTER TABLE equipement_tags    ENABLE ROW LEVEL SECURITY;
ALTER TABLE races_catalogue     ENABLE ROW LEVEL SECURITY;
ALTER TABLE classes_catalogue   ENABLE ROW LEVEL SECURITY;
ALTER TABLE capacites_catalogue ENABLE ROW LEVEL SECURITY;
ALTER TABLE graphe_personnages  ENABLE ROW LEVEL SECURITY;
ALTER TABLE graphe_liens        ENABLE ROW LEVEL SECURITY;
ALTER TABLE graphe_instantanes  ENABLE ROW LEVEL SECURITY;
ALTER TABLE demandes_jets       ENABLE ROW LEVEL SECURITY;

CREATE POLICY "dev_all" ON personnages        FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON profils            FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON caracteristiques   FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON competences        FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON armes              FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON emplacements_sorts FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON sorts              FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON capacites          FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON etats              FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON compagnons         FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON equipement         FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON equipement_base    FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON tags               FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON equipement_tags    FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON races_catalogue     FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON classes_catalogue   FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON capacites_catalogue FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON graphe_personnages  FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON graphe_liens        FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "dev_all" ON graphe_instantanes  FOR ALL USING (true) WITH CHECK (true);

-- demandes_jets : règles définitives dès maintenant (pas de dev_all).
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
GRANT SELECT, INSERT, UPDATE, DELETE ON demandes_jets TO authenticated;


-- ══════════════════════════════════════════════════════════════
-- POLICIES DE PRODUCTION (Phase 5 — décommenter et activer)
-- ══════════════════════════════════════════════════════════════

/*
-- Supprimer les policies dev avant d'activer celles-ci :
-- DROP POLICY "dev_all" ON personnages; -- (etc. pour chaque table)

-- Helper : vérifie si l'utilisateur connecté est MJ
CREATE OR REPLACE FUNCTION is_mj()
RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM profils WHERE id = auth.uid() AND is_mj = true
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- personnages : joueur voit sa fiche, MJ voit tout
CREATE POLICY "prod_personnages" ON personnages
  FOR ALL USING (
    auth.uid() = user_id OR is_mj()
  )
  WITH CHECK (
    auth.uid() = user_id OR is_mj()
  );

-- Tables enfants : accès via le personnage associé
CREATE POLICY "prod_caracteristiques" ON caracteristiques
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

CREATE POLICY "prod_competences" ON competences
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

CREATE POLICY "prod_armes" ON armes
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

CREATE POLICY "prod_emplacements" ON emplacements_sorts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

CREATE POLICY "prod_sorts" ON sorts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

CREATE POLICY "prod_capacites" ON capacites
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

CREATE POLICY "prod_etats" ON etats
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

CREATE POLICY "prod_compagnons" ON compagnons
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

CREATE POLICY "prod_equipement" ON equipement
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

-- equipement_base : catalogue officiel — lecture pour tous, écriture MJ uniquement
CREATE POLICY "prod_equipement_base_select" ON equipement_base
  FOR SELECT USING (true);
CREATE POLICY "prod_equipement_base_write" ON equipement_base
  FOR INSERT WITH CHECK (is_mj());
CREATE POLICY "prod_equipement_base_update" ON equipement_base
  FOR UPDATE USING (is_mj());
CREATE POLICY "prod_equipement_base_delete" ON equipement_base
  FOR DELETE USING (is_mj());

-- races_catalogue / classes_catalogue / capacites_catalogue : même pattern
-- que equipement_base — lecture pour tous, écriture MJ uniquement.
CREATE POLICY "prod_races_catalogue_select" ON races_catalogue
  FOR SELECT USING (true);
CREATE POLICY "prod_races_catalogue_write" ON races_catalogue
  FOR INSERT WITH CHECK (is_mj());
CREATE POLICY "prod_races_catalogue_update" ON races_catalogue
  FOR UPDATE USING (is_mj());
CREATE POLICY "prod_races_catalogue_delete" ON races_catalogue
  FOR DELETE USING (is_mj());

CREATE POLICY "prod_classes_catalogue_select" ON classes_catalogue
  FOR SELECT USING (true);
CREATE POLICY "prod_classes_catalogue_write" ON classes_catalogue
  FOR INSERT WITH CHECK (is_mj());
CREATE POLICY "prod_classes_catalogue_update" ON classes_catalogue
  FOR UPDATE USING (is_mj());
CREATE POLICY "prod_classes_catalogue_delete" ON classes_catalogue
  FOR DELETE USING (is_mj());

CREATE POLICY "prod_capacites_catalogue_select" ON capacites_catalogue
  FOR SELECT USING (true);
CREATE POLICY "prod_capacites_catalogue_write" ON capacites_catalogue
  FOR INSERT WITH CHECK (is_mj());
CREATE POLICY "prod_capacites_catalogue_update" ON capacites_catalogue
  FOR UPDATE USING (is_mj());
CREATE POLICY "prod_capacites_catalogue_delete" ON capacites_catalogue
  FOR DELETE USING (is_mj());

CREATE POLICY "prod_tags" ON tags
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

CREATE POLICY "prod_equipement_tags" ON equipement_tags
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM equipement e
      JOIN personnages p ON p.id = e.personnage_id
      WHERE e.id = equipement_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );

-- profils : chaque utilisateur voit uniquement son propre profil, MJ voit tout
CREATE POLICY "prod_profils" ON profils
  FOR ALL USING (
    auth.uid() = id OR is_mj()
  );
*/


-- ══════════════════════════════════════════════════════════════
-- REALTIME
-- ══════════════════════════════════════════════════════════════

ALTER PUBLICATION supabase_realtime ADD TABLE personnages;
ALTER PUBLICATION supabase_realtime ADD TABLE demandes_jets;


-- ══════════════════════════════════════════════════════════════
-- DONNÉES DE DÉMONSTRATION
-- user_id laissé NULL (à assigner après création des comptes Auth)
-- ══════════════════════════════════════════════════════════════

INSERT INTO personnages (
  nom, classe_id, niveau, race_id, xp,
  vitesse_base_m, type_armure, bonus_armure, bonus_ca_optionnels,
  type_de_vie, pv_max, pv_actuel,
  caracteristique_incantation,
  maitrises_langues
) VALUES
  (
    'Kael d''Cannith',
    (SELECT id FROM classes_catalogue WHERE nom = 'Artificier'), 3,
    (SELECT id FROM races_catalogue WHERE nom = 'Forgelier'), 900,
    9, 'intermediaire', 16, '[{"nom": "Bouclier", "bonus": 2, "actif": false}]',
    'd8', 24, 24,
    'intelligence',
    'Commun, Nain, Elfique'
  ),
  (
    'Sira Venti',
    (SELECT id FROM classes_catalogue WHERE nom = 'Roublard'), 4,
    (SELECT id FROM races_catalogue WHERE nom = 'Changelin'), 2700,
    9, 'legere', 13, '[{"nom": "Bouclier", "bonus": 2, "actif": false}]',
    'd8', 28, 20,
    NULL,
    'Commun, Argot des voleurs, Elfe'
  ),
  (
    'Brother Toryn',
    (SELECT id FROM classes_catalogue WHERE nom = 'Paladin'), 2,
    (SELECT id FROM races_catalogue WHERE nom = 'Humain'), 300,
    9, 'lourde', 18, '[{"nom": "Bouclier", "bonus": 2, "actif": true}]',
    'd10', 22, 22,
    'charisme',
    'Commun, Céleste'
  );

-- ── Mise à jour des caractéristiques de démonstration ────────
-- Kael d'Cannith (Artificier / Intelligence)
UPDATE caracteristiques SET
  force=10, intelligence=17, sagesse=12, dexterite=14, constitution=14, charisme=8,
  maitrise_jds_intelligence=true, maitrise_jds_constitution=true
WHERE personnage_id = (SELECT id FROM personnages WHERE nom = 'Kael d''Cannith');

-- Sira Venti (Roublard / Dextérité)
UPDATE caracteristiques SET
  force=10, intelligence=14, sagesse=12, dexterite=18, constitution=14, charisme=10,
  maitrise_jds_dexterite=true, maitrise_jds_intelligence=true
WHERE personnage_id = (SELECT id FROM personnages WHERE nom = 'Sira Venti');

-- Brother Toryn (Paladin / Charisme)
UPDATE caracteristiques SET
  force=16, intelligence=10, sagesse=12, dexterite=10, constitution=14, charisme=16,
  maitrise_jds_sagesse=true, maitrise_jds_charisme=true
WHERE personnage_id = (SELECT id FROM personnages WHERE nom = 'Brother Toryn');

-- ── Monnaie de démonstration ─────────────────────────────────
-- La monnaie est représentée par des objets d'équipement tagués "Monnaie".
-- Taux en PC : po=100, pa=10, pc=1 (quantite = nombre de pièces, valeur_pc = taux unitaire).
DO $$
DECLARE
  pid uuid;
  tag_id uuid;
BEGIN
  -- Kael d'Cannith : 45 po, 12 pa
  SELECT id INTO pid FROM personnages WHERE nom = 'Kael d''Cannith';
  INSERT INTO tags (personnage_id, nom, systeme) VALUES (pid, 'Monnaie', 'monnaie') RETURNING id INTO tag_id;
  INSERT INTO equipement (personnage_id, nom, quantite, valeur_pc)
    VALUES (pid, 'Pièces d''or', 45, 100), (pid, 'Pièces d''argent', 12, 10);
  INSERT INTO equipement_tags (equipement_id, tag_id)
    SELECT id, tag_id FROM equipement WHERE personnage_id = pid AND nom IN ('Pièces d''or', 'Pièces d''argent');

  -- Sira Venti : 120 po, 50 pc
  SELECT id INTO pid FROM personnages WHERE nom = 'Sira Venti';
  INSERT INTO tags (personnage_id, nom, systeme) VALUES (pid, 'Monnaie', 'monnaie') RETURNING id INTO tag_id;
  INSERT INTO equipement (personnage_id, nom, quantite, valeur_pc)
    VALUES (pid, 'Pièces d''or', 120, 100), (pid, 'Pièces de cuivre', 50, 1);
  INSERT INTO equipement_tags (equipement_id, tag_id)
    SELECT id, tag_id FROM equipement WHERE personnage_id = pid AND nom IN ('Pièces d''or', 'Pièces de cuivre');

  -- Brother Toryn : 30 po, 5 pa
  SELECT id INTO pid FROM personnages WHERE nom = 'Brother Toryn';
  INSERT INTO tags (personnage_id, nom, systeme) VALUES (pid, 'Monnaie', 'monnaie') RETURNING id INTO tag_id;
  INSERT INTO equipement (personnage_id, nom, quantite, valeur_pc)
    VALUES (pid, 'Pièces d''or', 30, 100), (pid, 'Pièces d''argent', 5, 10);
  INSERT INTO equipement_tags (equipement_id, tag_id)
    SELECT id, tag_id FROM equipement WHERE personnage_id = pid AND nom IN ('Pièces d''or', 'Pièces d''argent');
END $$;
