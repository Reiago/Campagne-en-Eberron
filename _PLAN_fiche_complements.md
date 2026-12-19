# Compléments de la fiche de personnage — Plan d'implémentation

## Contexte

Comparaison entre la fiche papier/Excel de **大猫 - Da Mao** (`draft/fiches persos niveau 3/Rodeur Féral niv3.xlsx`) et la fiche numérique (`fiche.html` / `fiche.js` / `supabase_schema.sql`). Pour ne pas figer le schéma sur un seul personnage, les 5 autres Excel du même dossier ont aussi été passés en revue (Artificier, Assassin, Berserker, Chevalier runique, Ensorceleur).

La majorité des informations rentre déjà dans la fiche (identité, caractéristiques, JdS, compétences, armes de base, emplacements de sorts, équipement avec conteneurs et tag « Magique », capacités, personnalité). Ce qui manque relève surtout :
- de la **sous-classe** et de la **marque draconique** ;
- des **sorts innés à usages limités** (sorts de marque, qui ne consomment pas d'emplacement) ;
- des **bonus conditionnels** : dégâts en plus, dés de bonus sur des compétences ou des JdS ;
- des **états activables** (Changement, Rage, Deux armes…) qui modifient CA, vitesse et dégâts ;
- de quelques champs de **capacités** (durée, dé associé, PV temporaires).

Chaque étape ci-dessous est autonome : une branche, une PR, testable seule. L'ordre va du plus simple au plus structurant.

### Règles communes à toutes les étapes

- `supabase_schema.sql` est mis à jour comme **référence** (état cible). La commande SQL correspondante est **à exécuter à la main** dans le Studio Supabase : `http://192.168.0.25:54323` → SQL Editor.
- `db.js` charge les tables en `select('*')` : les nouvelles colonnes arrivent sans modification des lectures. Il faut seulement penser à les inclure dans les `update…()` côté `fiche.js`.
- Pas de `alert()` / `confirm()` / `prompt()` : utiliser `promptModal` / `confirmModal` déjà présents dans `fiche.js`.
- Vérifier le **Mode Jeu** (lecture seule sauf `mode-jeu-ok`) et le **Mode Édition**, ainsi que l'affichage **mobile** (≤ 480 px).
- Fiche de test : `fiche?id=4e43894d-731a-4ec7-babc-22ce9c49e34a` (sans `.html` pour garder la query string en local).

---

## Étape 0 — Décisions (tranchées le 2026-12-19)

| Sujet | Constat | Décision |
|---|---|---|
| **Sauts** | Les 6 Excel calculent le saut en longueur en **vitesse ÷ 3** (Da Mao : 18 m → 6 m). La hauteur suit la règle officielle (3 + mod. For, en pieds, 1 pied ≈ ⅓ m). L'interface applique la règle officielle : longueur = Force en pieds (Force 10 → 3 m). | **Règle officielle + champ de bonus manuel** (étape 8a). Da Mao saute donc 3 m en longueur, sauf bonus justifié. |
| **CA à deux armes** | Excel : 15/17 (« Autre (2) ») ; le texte du style parle de +1. | **+2 (CA 17)**. Porté par l'état « Deux armes » (étape 7). |
| **Vitesse de Da Mao** | Règles : 9 + 1,5 (Foulée rapide) + 6 (Marque du Passage) = **16,5 m** ; +1,5 m pendant le Changement = 18 m (valeur Excel). | **16,5 m de base**, +1,5 m via l'état « Changement ». ⚠ `vitesse_base_m` est un `int` : passage en décimal à l'étape 1. |
| **Bonus conditionnels** | Changement (+1,5 m), Rage (+2 dégâts, résistances), Deux armes (+2 CA)… | **États activables** : nouvelle notion activée en Mode Jeu qui modifie automatiquement les valeurs (étape 7). |
| **PV max** | Dans les 6 Excel, *Total* = *Base* (somme des dés) + mod. Con × niveau. Da Mao : 27 + 3 = 30. L'interface fait déjà ce calcul avec les jets par niveau (10 au niv. 1 + jets niv. 2 et 3 totalisant 17). | **Rien à ajouter pour Da Mao.** Seul l'Ensorceleur a +1 PV/niveau (héritage) → champ « bonus PV par niveau » (étape 8b). |

### Besoins venant des 5 autres fiches (intégrés au plan)

- **JdS conditionnels** : « Avantage vs magie » (gnomes), « Avantage si danger » (Berserker), « Avantage vs paralysé/étourdi » (Ensorceleur) → étape 6.
- **Désavantage** sur une compétence (Discrétion en armure lourde) → étape 6 (texte de la condition).
- **Composante / focaliseur** des sorts (colonnes « Outil » de l'Artificier, « Composants » de l'Ensorceleur) → étape 4.
- **Dépense de plusieurs utilisations d'un coup** (points de sorcellerie : Sort jumeau coûte le niveau du sort) → étape 3.
- **Rage** (+2 dégâts, résistances), **Puissance géante** (+1d6 dégâts, avantage en Force) → états, étape 7.
- **Compagnon / créature** (Canon occulte de l'Artificier : CA 18, 15 PV, attaques) → étape 9, optionnelle.
- Points de sorcellerie, imprégnations (connues 4 / objets 2), Rage 3×/repos long → **capacités existantes**, rien à créer.

---

## Étape 1 — Sous-classe et vitesses décimales

**Besoin**
- « Rodeur *Pourfendeur de monstres* » : aujourd'hui seule la classe est stockée.
- Vitesse de Da Mao **16,5 m** : les colonnes de vitesse sont en `int`, alors que les champs ont un pas de 1,5.

**SQL**
```sql
ALTER TABLE personnages
  ADD COLUMN sous_classe text;

ALTER TABLE personnages
  ALTER COLUMN vitesse_base_m     TYPE numeric(4,1),
  ALTER COLUMN vitesse_nage_m     TYPE numeric(4,1),
  ALTER COLUMN vitesse_escalade_m TYPE numeric(4,1),
  ALTER COLUMN vitesse_vol_m      TYPE numeric(4,1);
```

**Fichiers**
- `supabase_schema.sql` : `sous_classe` dans le bloc 1 · Identité ; types des 4 vitesses.
- `fiche.html` : nouvelle `id-box` `id-sous_classe` (input texte, placeholder « Sous-classe ») à côté de la classe.
- `fiche.js`
  - `remplirIdentite()` : liaison du champ via `schedulePersoSave`.
  - `remplirDeplacements()` / `recalculerVitesses()` : vérifier que les valeurs décimales sont lues avec `Number()` (et non `parseInt`) et affichées avec la virgule (« 16,5 m »).

**Fini quand**
- [x] La sous-classe s'enregistre et se recharge ; la grille d'identité reste lisible sur mobile.
- [x] 16,5 m s'enregistre, se recharge et s'affiche correctement.

---

## Étape 2 — Marque draconique et nouvelles origines de capacités

**Besoin** : la *Marque du Passage* apporte des traits (Vitesse du coursier, Mouvement intuitif, Élégance d'Orien) qui ne sont ni raciaux ni de classe. Les marques aberrantes (Assassin, Berserker, Chevalier, Ensorceleur), les dons et les objets magiques aussi.

**SQL**
```sql
ALTER TABLE personnages
  ADD COLUMN marque_draconique text;

ALTER TABLE capacites
  DROP CONSTRAINT capacites_origine_check;
ALTER TABLE capacites
  ADD CONSTRAINT capacites_origine_check
  CHECK (origine IN ('perso', 'race', 'classe', 'marque', 'don', 'objet'));
```
> Le nom `capacites_origine_check` est celui généré automatiquement par Postgres pour le CHECK en ligne. S'il diffère, le retrouver avec :
> `SELECT conname FROM pg_constraint WHERE conrelid = 'capacites'::regclass AND contype = 'c';`

**Fichiers**
- `supabase_schema.sql` : colonne + nouvelle liste du CHECK + commentaire de la section 9.
- `fiche.html` : `id-box` `id-marque_draconique` dans l'identité (texte libre ; une liste déroulante alimentée par `Marques_draconiques.txt` pourra venir plus tard).
- `fiche.js`
  - `ORIGINE_LABELS` : ajouter `marque: 'Marque'`, `don: 'Don'`, `objet: 'Objet'`.
  - `renderCapaciteCard()` : rendre l'origine modifiable en Mode Édition (select) pour les capacités `perso` — aujourd'hui elle n'est fixée qu'à la copie depuis le catalogue.
- `fiche.css` : couleur du badge `.capacite-origine-badge[data-origine="marque"|"don"|"objet"]`.

**Fini quand**
- [x] Une capacité peut être marquée « Marque » et le badge s'affiche.
- [x] Les capacités existantes (`perso`/`race`/`classe`) ne changent pas.

---

## Étape 3 — Capacités : durée, dé associé, PV temporaires, dépense multiple

**Besoin**
- *Changement Métamorphe* : durée 1 minute, **4 PV temporaires** (niveau + mod. Con), action bonus, repos court ou long.
- *Messager de la route* / *Mouvement intuitif* : dé d'inspiration **1d4**.
- Points de sorcellerie (Ensorceleur) : dépenser **plusieurs** points d'un coup.

**SQL**
```sql
ALTER TABLE capacites
  ADD COLUMN duree          text,
  ADD COLUMN de             text,
  ADD COLUMN pv_temporaires int;
```

**Fichiers**
- `supabase_schema.sql` : section 9.
- `fiche.js` → `renderCapaciteCard()`
  - champs `Durée` (texte), `Dé` (texte, ex. `1d4`), `PV temp.` (nombre) en Mode Édition ;
  - en Mode Jeu, affichage compact « 1 min · 1d4 · 4 PV temp. » dans l'en-tête ;
  - si `de` est renseigné : le dé est cliquable et le lance (réutiliser le moteur de `des.js`) ;
  - si `pv_temporaires` est renseigné : « Utiliser » fixe aussi `pv_temporaires = max(actuels, valeur)` (les PV temporaires ne se cumulent pas) et rafraîchit le bloc PV ;
  - si `max_utilisations > 1` : à côté de « Utiliser (−1) », un petit champ nombre pour dépenser N utilisations d'un coup.

**Fini quand**
- [x] Utiliser *Changement Métamorphe* décrémente la capacité **et** met 4 PV temporaires.
- [x] Le dé 1d4 se lance depuis la carte.
- [x] On peut dépenser 2 points de sorcellerie en une action.

---

## Étape 4 — Sorts innés à usages limités et composante matérielle

**Besoin**
- *Repli expéditif* 2×/jour, *Saut* 1×/jour, *Foulée brumeuse* 1×/repos long — sorts de la marque, lancés **sans emplacement**, avec leur propre compteur. Même besoin pour l'Artificier (Identification 2×/j, Disque flottant 1×/j) et l'Assassin (Déguisement 2×/j, Image silencieuse 1×/j).
- Composante / focaliseur propre à chaque sort (« bois foudroyé », « sable », « bottes à ressort »…).

**SQL**
```sql
ALTER TABLE sorts
  ADD COLUMN source                 text NOT NULL DEFAULT 'classe',
  ADD COLUMN max_utilisations       int,
  ADD COLUMN utilisations_actuelles int  NOT NULL DEFAULT 0,
  ADD COLUMN rechargement           text,
  ADD COLUMN composante_materielle  text;
```
- `source` : `'classe' | 'marque' | 'race' | 'objet' | 'don'`.
- `max_utilisations` NULL = sort normal (consomme un emplacement) ; renseigné = sort inné avec compteur.
- `rechargement` : mêmes valeurs que `capacites.rechargement` (`court | long | aube | jamais`).
- `composante_materielle` : détail de la composante M ou du focaliseur.

**Fichiers**
- `supabase_schema.sql` : section 8.
- `fiche.js`
  - `renderSortCard()` : select `Source` ; si la source n'est pas `classe`, afficher `Utilisations max` + `Rechargement` et, en Mode Jeu, des cases à cocher et un bouton « Lancer (−1) » (même rendu que les capacités). Champ `Composante` visible quand la case M est cochée.
  - `remplirSortsListe()` : regrouper les sorts innés dans une sous-section « Sorts de marque / innés » au-dessus de la liste par niveau.
  - `recalculerSortsPrepares()` : **exclure** les sorts innés du décompte des préparés.
  - Repos : étendre `resetCapacitesRepos(types)` (ou créer `resetSortsInnesRepos`) pour remettre à zéro `utilisations_actuelles` selon `rechargement`.

**Fini quand**
- [x] Les 3 sorts de la Marque du Passage ont leur compteur, indépendant des emplacements.
- [x] Un repos long remet les compteurs à zéro ; un repos court seulement ceux en `court`.
- [x] Le compte des sorts préparés de niveau 1 ne bouge pas.

---

## Étape 5 — Armes : portée et dégâts conditionnels

**Besoin**
- Portées : arc long 45/180 m, fléchettes 6/18 m, filet 1,5/4,5 m…
- Dégâts en plus **selon la cible ou la situation** : *Marque du chasseur* +1d6 (Da Mao), *Attaque sournoise* +2d6 (Assassin). Les bonus liés à un **état** (Rage, Puissance géante) passent par l'étape 7, pas par ici.

**SQL**
```sql
ALTER TABLE armes
  ADD COLUMN portee                    text,
  ADD COLUMN degats_conditionnels      text,
  ADD COLUMN degats_conditionnels_note text;
```
- `degats_conditionnels` : formule de dés, ex. `1d6` ou `2d6`.
- `degats_conditionnels_note` : libellé court, ex. « Marque du chasseur ».

**Fichiers**
- `supabase_schema.sql` : section 6.
- `fiche.js`
  - `renderArmeCard()` : champs `Portée`, `Dégâts cond.`, `Condition` ; les inclure dans `scheduleArmeSave`.
  - `recalculerArmeCard()` : afficher « 1d8+5 (+1d6) » avec la condition en info-bulle.
  - Mode Jeu : clic sur le bloc conditionnel → lance uniquement les dés en plus. **Vérifier** que `lancerDegats` (`des.js`) accepte une formule à plusieurs dés (`1d4+1d6+2`) ; sinon l'étendre (nécessaire aussi pour l'étape 7).
  - `ajusterArmeCardLayout()` : placer les nouveaux champs correctement en mobile.

**Fini quand**
- [x] L'arc long affiche sa portée.
- [x] La rapière affiche et lance séparément ses dégâts conditionnels.

---

## Étape 6 — Compétences et JdS : bonus conditionnels

**Besoin**
- Compétences de Da Mao : Acrobaties / Athlétisme +1d4 (Mouvement intuitif) ; Investigation / Perception +1d4 contre les créatures surnaturelles ; Survie avec avantage contre les ennemis jurés.
- Autres fiches : « +1d4 si outil » (Artificier), « désav. » en Discrétion (Chevalier).
- JdS : « Avantage vs magie » (Int, Sag, Cha des gnomes), « Avantage si danger » (Dex du Berserker), « Avantage vs paralysé/étourdi » (Ensorceleur).

**SQL**
```sql
ALTER TABLE competences
  ADD COLUMN bonus_de  text,
  ADD COLUMN condition text;

ALTER TABLE caracteristiques
  ADD COLUMN jds_conditions jsonb NOT NULL DEFAULT '{}';
```
- `bonus_de` : dé en plus, facultatif (ex. `1d4`).
- `condition` : texte libre (ex. « Créatures surnaturelles », « Avantage vs ennemis jurés », « Désavantage (armure lourde) »).
- `jds_conditions` : `{ "intelligence": { "bonus_de": null, "condition": "Avantage vs magie" }, … }` — une seule colonne plutôt que 12.

**Fichiers**
- `supabase_schema.sql` : sections compétences et caractéristiques.
- `fiche.js`
  - `remplirCompetences()` : en Mode Édition, champs compacts pour le dé et la condition (cellule repliable) ; en Mode Jeu, petit badge « +1d4 » / « Av. » / « Désav. » avec la condition en info-bulle.
  - `remplirCarac()` : même badge sous chaque JdS ; édition via `promptModal` ou petit panneau.
  - Jet en Mode Jeu : si `bonus_de` est renseigné, proposer « avec / sans bonus » (deux zones cliquables) plutôt que de l'ajouter systématiquement.
- `fiche.css` : style du badge, sans élargir la table sur mobile.

**Fini quand**
- [x] Les 5 compétences de Da Mao affichent leur bonus conditionnel.
- [x] Un JdS peut afficher « Avantage vs magie ».
- [x] Le jet normal reste inchangé quand on ne choisit pas le bonus.

---

## Étape 7 — États activables

**Besoin** : des états qu'on active en combat et qui modifient automatiquement les valeurs calculées.

| Personnage | État | Effets |
|---|---|---|
| Da Mao | Changement | +1,5 m de vitesse ; consomme la capacité *Changement Métamorphe* (→ 4 PV temp.) ; note « 3 m en réaction si un ennemi finit son tour à 1,5 m » |
| Da Mao | Deux armes | +2 CA |
| Berserker | Rage | +2 dégâts (armes de Force) ; note « Avantage aux jets de Force, résistance contondant/perforant/tranchant, pas de sorts » |
| Chevalier runique | Puissance géante | +1d6 dégâts ; note « Avantage Force et JdS Force, taille G » |

**SQL**
```sql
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
  armes_concernees text         NOT NULL DEFAULT 'toutes',
  -- effets non chiffrés, affichés dans le bandeau quand l'état est actif
  effets           text,
  ordre            int          NOT NULL DEFAULT 0,
  created_at       timestamptz  DEFAULT now()
);
CREATE INDEX idx_etats_pid ON etats(personnage_id, ordre);
ALTER TABLE etats ENABLE ROW LEVEL SECURITY;

-- Policy : reprendre le même pattern que les autres tables du personnage.
-- Si les policies de production sont actives (auth réactivée) :
CREATE POLICY "prod_etats" ON etats
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM personnages p
      WHERE p.id = personnage_id
        AND (p.user_id = auth.uid() OR is_mj())
    )
  );
-- Sinon (mode dev) :
-- CREATE POLICY "dev_all" ON etats FOR ALL USING (true) WITH CHECK (true);
```

**Fichiers**
- `supabase_schema.sql` : nouvelle section « États », index, RLS (dev + prod), `DROP TABLE IF EXISTS etats` en tête.
- `db.js` : `getEtats(pid)`, `addEtat`, `updateEtat`, `deleteEtat` (sur le modèle des capacités).
- `calculs.js` : fonctions pures `sommeEtats(etats, champ)` et `bonusDegatsEtats(etats, arme)`.
- `fiche.html` : barre « États » en haut de `#fiche-main` (sous la barre de navigation), visible dans tous les blocs, avec un bouton bascule par état ; bloc d'édition des états dans le bloc 10 · Traits (Mode Édition).
- `fiche.js`
  - chargement des états avec le reste du personnage ;
  - bascule en Mode Jeu (`mode-jeu-ok`) : `actif` enregistré ; si `capacite_id` est renseigné, l'activation consomme une utilisation (et ses PV temp., étape 3) — refus avec un message dans une modale s'il n'en reste plus ;
  - `recalculerArmure()` / `detailArmureCA()` : + `bonus_ca` des états actifs, détaillé dans l'info-bulle ;
  - `recalculerVitesses()` : + `bonus_vitesse_m` ;
  - `recalculerArmeCard()` et jets de dégâts : + `bonus_toucher` et `bonus_degats` selon `armes_concernees` ;
  - bandeau des `effets` des états actifs ;
  - repos court ou long : désactive tous les états.
- `fiche.css` : style des bascules (actif = doré), bandeau des effets.

**Fini quand**
- [x] Activer « Deux armes » fait passer la CA de Da Mao de 15 à 17.
- [x] Activer « Changement » passe la vitesse à 18 m, consomme la capacité et donne 4 PV temp.
- [x] Une arme de Force affiche « +2 » de plus avec un état Rage ; une arme de Dextérité ne bouge pas.
- [x] Un repos désactive les états.

---

## Étape 8 — Ajustements secondaires

### 8a. Sauts — bonus manuel (décision étape 0)
```sql
ALTER TABLE personnages
  ADD COLUMN bonus_saut_longueur_m numeric(4,1) NOT NULL DEFAULT 0,
  ADD COLUMN bonus_saut_hauteur_m  numeric(4,1) NOT NULL DEFAULT 0;
```
- `fiche.js` → `recalculerDeplacements()` : ajouter les bonus aux valeurs avec et sans élan ; champs en Mode Édition sous la grille des sauts ; info-bulle « Force en pieds + bonus ».

### 8b. PV — bonus par niveau (Ensorceleur, Robuste, Ténacité naine…)
```sql
ALTER TABLE personnages
  ADD COLUMN bonus_pv_par_niveau int NOT NULL DEFAULT 0;
```
- `calculs.js` → `pvMax()` et `fiche.js` → `recalculerPVMax()` : + `bonus_pv_par_niveau × niveau` ; champ en Mode Édition dans le bloc PV.

### 8c. Sorts connus — maximum
```sql
ALTER TABLE personnages
  ADD COLUMN sorts_connus_max int;
```
- `fiche.html` / `fiche.js` : « Sorts connus : x / 3 » dans `sorts-entete` (x = sorts de source `classe` de niveau ≥ 1).

### 8d. Encombrement
- Déjà décrit dans `_TODO_perso.md` (seuils Force × 5 / × 10) : à traiter dans ce TODO, pas ici.

**Fini quand**
- [x] Un bonus de saut s'ajoute aux valeurs avec et sans élan, et la note l'indique.
- [x] Le bonus de PV par niveau s'ajoute à chaque niveau et au PV max.
- [x] « Sorts connus : x / max » s'affiche (masqué en Mode Jeu sans maximum, en rouge en cas de dépassement).

---

## Étape 9 — Compagnons et créatures (optionnelle)

**Besoin** : le *Canon occulte* de l'Artificier (CA 18, 15 PV, vitesse 4,5 m avec jambes, 3 modes d'attaque). Utile plus tard pour des familiers ou montures.

**SQL**
```sql
CREATE TABLE compagnons (
  id            uuid         DEFAULT gen_random_uuid() PRIMARY KEY,
  personnage_id uuid         NOT NULL REFERENCES personnages(id) ON DELETE CASCADE,
  nom           text         NOT NULL,
  ca            int,
  pv_max        int,
  pv_actuel     int,
  vitesse_m     numeric(4,1),
  attaques      text,
  description   text,
  ordre         int          NOT NULL DEFAULT 0,
  created_at    timestamptz  DEFAULT now()
);
CREATE INDEX idx_compagnons_pid ON compagnons(personnage_id, ordre);
ALTER TABLE compagnons ENABLE ROW LEVEL SECURITY;
-- + policy sur le modèle de "prod_etats" (étape 7)
```

**Fichiers** : `db.js` (CRUD), nouveau sous-bloc « Compagnons » dans le bloc 10 avec PV modifiables en Mode Jeu.

**Fini quand**
- [x] Un compagnon (nom, CA, PV max, vitesse, attaques, description) s'ajoute, s'enregistre et se recharge en Mode Édition.
- [x] En Mode Jeu, les PV se modifient (− / + ou saisie directe, bornés entre 0 et le maximum) et la persistance tient au rechargement.
- [x] La suppression passe par la modale de confirmation ; le sous-bloc est masqué en Mode Jeu sans compagnon et ne déborde pas sur mobile.

---

## Étape 10 — Saisie complète de Da Mao et vérification

Saisir la fiche dans l'interface, puis cocher chaque ligne en la comparant à l'Excel.

| Excel | Où dans la fiche | OK |
|---|---|---|
| Rodeur / Pourfendeur de monstres / niv. 3 | Identité : classe, sous-classe, niveau | [x] |
| Féral Longue foulée, 25 ans, 1,96 m, 75 kg, CN | Identité (race « Féral » ; la sous-race Longue foulée est décrite dans la capacité « Traits raciaux », faute de champ dédié). Âge corrigé à **28 ans** avec le MJ : l'Excel disait 25 par erreur, Da Mao est l'aîné | [x] |
| Marque du Passage | Identité + capacités origine « Marque » | [x] |
| For 10, Dex 18, Con 13, Int 10, Sag 14, Cha 12 ; JdS For/Dex | Caractéristiques | [x] |
| Maîtrise +2, Initiative +4, Perception passive 14 | Calculés | [x] |
| Vitesse 18 m | **16,5 m** de base ; 18 m avec l'état « Changement » | [x] |
| Sauts 6 m / 1 m | **3 m / 0,9 m** (règle officielle ; l'Excel utilisait vitesse ÷ 3) | [x] |
| Charge max 75 kg | Calculé | [x] |
| CA 15 / 17 | Cuir 11 + Dex 4 = 15. Bonus optionnels cochables (nouveau, voir ci-dessous) : Combat à deux armes +1, Pourfendeur de monstres +1 contre les créatures surnaturelles (réponse du MJ ; l'état « Deux armes » à +2 est supprimé) : 15, 16 ou 17 | [x] |
| 3d10, PV 30 (base 27) | Jets niv. 2 + niv. 3 = 17 au total → 10 + 17 + 3 = 30 (saisis 9 et 8 : répartition réelle des jets inconnue) | [x] |
| Compétences + bonus 1d4 / avantage | Compétences (étape 6). Survie maîtrisée (valeur Excel 4 = Sag 2 + maîtrise 2, absente de la liste des maîtrises) ; Intimidation **+1** (Cha 12 ; l'Excel pointait par erreur sur la Force, confirmé par le MJ). Survie confirmée : maîtrise donnée par Pourfendeur de monstres | [x] |
| 2 rapières (dont 1 à +1), dague, arc long 45/180 m | Armes (portée, Marque du chasseur +1d6 en conditionnel) | [x] |
| Sag, DD 14, +6, 3 emplacements de niv. 1, 3 sorts connus | Sorts : caractéristique d'incantation **Dextérité** → DD 14, +6. Pouvoir caché de la Rapière +1 (réponse du MJ) : tant que sa dracolithe fonctionne, la Dex remplace la Sag ; noté dans la description de la rapière. Le sélecteur propose désormais les six caractéristiques | [x] |
| Absorption des éléments, Frappe piégeuse, Marque du chasseur | Sorts (source classe) | [x] |
| Repli expéditif 2×/j, Saut 1×/j, Foulée brumeuse 1×/repos long | Sorts (source marque) | [x] |
| Changement Métamorphe, Déplacement magique, Messager de la route, Intuition vs l'invisible | Capacités à usages limités | [x] |
| Vision dans le noir, Explorateur né (Plaine), Combat à 2 armes, Vigilance primitive, Lecture des traces surnaturelles, Ennemis jurés, contre-attaque vs créature surnaturelle (DD 14) | Capacités sans usage (max 0) ; Vision dans le noir reste dans « Traits raciaux » ; Vitesse du coursier, Mouvement intuitif et Élégance d'Orien ajoutés en origine « Marque » | [x] |
| Armure de cuir, dagues, arc + 20 flèches, rapières, sac d'explorateur et contenu | Équipement (tag « Combat » ; contenu du sac dans sa description) | [x] |
| Bottes de filature arachnéenne, 2 pierres de communication (1×/j/pierre) | Équipement « Magique » + capacité origine « Objet » pour les charges | [x] |
| Commun, Elfe ; armures intermédiaires, boucliers, armes de guerre | Maîtrises & langues (+ armures légères et armes courantes, maîtrises de base du rôdeur) | [x] |
| Idéal, Lien, Défaut, Historique | Historique | [x] |

**Fini quand** : toutes les lignes sont cochées, donc l'Excel n'est plus nécessaire pour jouer Da Mao.

Contrôlé le 2026-12-19 : Mode Jeu (CA 15/17, vitesse 16,5/18 m, 4 PV temporaires via Changement), persistance au rechargement, mobile 375 px sans débordement dans les deux modes.

### Bonus de CA optionnels (ajout après échange avec le MJ)

Les champs « Bonus magique » et « Autre bonus » du bloc 4 ne servaient pas, et la case Bouclier était collée au total. Ils sont remplacés par une liste de lignes **nom / bonus / case à cocher** (`personnages.bonus_ca_optionnels`, jsonb) : une ligne cochée s'ajoute à la CA totale. La case reste cochable en Mode Jeu (clic sur toute la ligne) ; l'ajout et la suppression de lignes se font en Mode Édition.

- SQL : nouvelle colonne, reprise des anciennes valeurs (chaque personnage garde une ligne Bouclier, cochée s'il en portait un ; un bonus magique ou autre non nul devient une ligne cochée), puis suppression de `bouclier`, `bonus_armure_magie` et `bonus_armure_autre`.
- Da Mao : Bouclier retiré (il n'en porte pas), Combat à deux armes +1, Pourfendeur de monstres (créatures surnaturelles) +1.

Contrôlé le 2026-12-19 : migration vérifiée (Kael garde son bouclier coché, CA 17 inchangée), Mode Édition (ajout, suppression avec confirmation, case → 16), Mode Jeu (clic sur la ligne ou sur la case → 15/16/17, boutons masqués), persistance au rechargement, mobile 375 px sans débordement sur les 12 onglets dans les deux modes (en Mode Jeu le nom passe à la ligne au lieu d'être coupé).
