# Saisie des 5 autres personnages (niveau 3) — base locale

Même travail que l'étape 10 de `_PLAN_fiche_complements.md` pour Da Mao : les Excel de `draft/fiches persos niveau 3/` sont saisis dans la fiche en ligne, sur la base locale (`192.168.0.25`). Saisie du 2026-12-20.

| Personnage | Excel | Fiche locale |
|---|---|---|
| Aristote l'Empaleur — Barbare (Berserker), Féral Longues dents | `Berserk féral Niv3.xlsx` | `fiche?id=419c9687-3654-4c7e-bfb1-991977b27cd9` |
| Zarn Grennik — Artificier (Artilleur), Gnome des profondeurs | `Artificier gnome Niv3.xlsx` | `fiche?id=b44b682d-fa48-47fb-88a3-aeeb0f4c1e6e` |
| Brix « Filigrane » Grennik — Roublard (Assassin), Gnome de Zilargo | `Assassin gnome Niv3.xlsx` | `fiche?id=646173cb-90fb-47f3-b02d-5e8c140d5f8e` |
| Marteau — Guerrier (Chevalier runique), Forgelier | `Chevalier runique Niv3.xlsx` | `fiche?id=bb44c0a6-8598-4ef5-b414-b1f57762d687` |
| Frack 1 Stane — Ensorceleur (Héritage arcanotechnique), Forgelier | `Forgelier ensorceleur Niv3.xlsx` | `fiche?id=c467c2c5-f505-489d-b91e-cd8066a1134d` |

Aucun compte joueur n'est lié (`user_id` vide) : à rattacher depuis la page MJ.

## Méthode

- Lecture des Excel **avec leurs formules** : une compétence est maîtrisée quand sa formule ajoute le bonus de maîtrise, ce qui sert de référence même quand la liste « Maîtrises » de l'Excel est incomplète (cas de Survie pour Da Mao).
- PV : jets réels des niveaux 2 et 3 repris de la formule « Base » de l'Excel (ex. `=12+11+10` pour Aristote).
- Conventions de Da Mao : traits raciaux regroupés dans une capacité « Traits raciaux » (texte de `races/`), capacités sans usage avec un maximum de 0, sorts de marque en source « marque » avec leur propre compteur, contenu des sacs dans la description, tags Combat / Aventure / Outils / Magique / Éclat draconique.
- Contrôle : chaque fiche relue depuis la base au format d'export, et ses valeurs recalculées avec `calculs.js`.

## Ce qui correspond à l'Excel

| | Aristote | Zarn | Brix | Marteau | Frack |
|---|---|---|---|---|---|
| PV max | 39 ✓ | 28 ✓ | 25 ✓ | 36 ✓ | 25 ✓ (+1 PV/niveau) |
| Initiative | +1 ✓ | +3 ✓ | +4 ✓ | +2 ✓ | +3 (Excel 0, formule vide) |
| Perception passive | 12 ✓ | 14 ✓ | 11 ✓ | 14 ✓ | 9 ✓ |
| CA | 13 (Excel 14, voir ci-dessous) | 15 ✓ | 15 ✓ | 19 ✓ | 16 ✓ |
| DD / attaque des sorts | 12 / +4 ✓ | 13 / +5 ✓ | 12 / +4 ✓ | 13 / +5 (non indiqué) | 13 / +5 (Excel 14 / +6) |
| Compétences | ✓ sauf Intimidation | ✓ | ✓ | ✓ | voir ci-dessous |
| Armes | ✓ sauf le +2 de rage au toucher | ✓ | ✓ | ✓ | voir ci-dessous |
| Charge max | 150 kg ✓ | 60 kg ✓ | 97,5 kg ✓ | 127,5 kg ✓ | 75 kg ✓ |

## Points à valider avec le MJ

### Aristote
- [ ] **Âge 25 ans** (l'Excel dit 22) : Da Mao est l'aîné (28), Aristote le cadet (25), comme décidé le 2026-12-15.
- [ ] **CA 13** au lieu de 14 : Défense sans armure = 10 + Dex 1 + Con 2 = 13 ; l'Excel ajoutait la Dextérité une deuxième fois. Saisi en « sans armure » + ligne cochée « Défense sans armure (Constitution) +2 ». L'armure de cuir cloutée de l'équipement donnerait aussi 13.
- [ ] **Intimidation +2** au lieu de +7 : l'Excel calcule sur la Force (même erreur que pour Da Mao). La maîtrise vient de « Furieux » (Longues dents).
- [ ] **Rage** : l'Excel ajoute +2 au toucher ; la règle ne donne que +2 aux dégâts. Toucher saisi sans le +2 (hache +7, filet +3). L'état « Rage » ajoute 1d4+2 aux dégâts des armes de Force (+2 de rage, 1d4 nécrotique de Rage déchirante).
- [ ] **« Avantage vs magie »** sur les JdS d'Int, de Sag et de Cha : non repris, car c'est la ruse gnome (reste du modèle Excel de Zarn) ; un féral ne l'a pas. Gardé : Dex « Avantage si danger » (Sens du danger).
- [ ] **Sorts de marque** : l'Excel indique 2 emplacements de niveau 1, mais un barbare n'en a pas. Saisi : Grande foulée et Mise à mort à 1 utilisation par repos long chacun (2 en tout), Coup au but à volonté. Niveau de Mise à mort non indiqué (mis au niveau 1). Incantation : Constitution (DD 12, cohérent avec l'Excel).
- [ ] **Anneau +2** noté sous la Force : ajouté comme « Anneau de Force » (Magique), inclus dans la Force de 20.
- Ajouts : arme « Crocs (Changement) » 1d6 + For ; état « Grande foulée » (+3 m, la vitesse 12 m de l'Excel) ; dégâts conditionnels 1d8 « Critique : Empalement vivant » sur la hache et l'épée.

### Zarn
- [ ] **Sous-classe « Artilleur »** déduite du Canon occulte (l'Excel n'en donne pas).
- [ ] **Marteau léger lancé à la Dextérité** (+6, comme l'Excel) : une arme de lancer sans finesse utilise normalement la Force.
- [ ] **Déguisement** ajouté (1×/repos long, source « race ») : la Magie gnome des gnomes des profondeurs le donne au niveau 3, l'Excel ne le liste pas.
- [ ] **Ténèbres** : ni niveau ni usages dans l'Excel ; saisi au niveau 2, 1×/repos long.
- Lignes de CA à cocher : Bouclier (sort) +5, Forge-sort +1, Défense améliorée +1.
- Le dé 1d4 « si outil » de l'Excel est reporté sur Arcanes, Escamotage, Médecine, Perception ; « Identifier un objet » sur Investigation.

### Brix
- [ ] **Arbalète** : « arbalète légère » dans l'équipement, « arbalète de poing » dans les armes et les maîtrises. Saisi : arbalète de poing.
- [ ] **Sorts de marque** : Déguisement 2×/jour, Image silencieuse 1×/jour (comme l'Excel) ; Lame d'ombre sans usage indiqué (mis à 1×/repos long, niveau 1 comme l'Excel, alors que le sort officiel est de niveau 2). Les 2 emplacements de niveau 1 de l'Excel ne sont pas repris (un roublard assassin n'en a pas).
- [ ] **+1d4 sur Histoire, Investigation et Perception** : condition non précisée dans l'Excel (texte « Condition non précisée dans l'Excel »).
- Ajouts : arme Dague (2 dagues dans l'équipement) et arme « Lame d'ombre (sort) » 2d8 psychiques ; Attaque sournoise 2d6 en dégâts conditionnels sur toutes les armes.

### Marteau
- [ ] **Alignement** absent de l'Excel : laissé vide.
- [ ] **Sorts** : l'Excel n'indique ni caractéristique ni DD. Saisi en Constitution (DD 13, comme l'Onde de rupture). Niveau d'Éclairs de ténèbres non indiqué (mis en sort mineur).
- [ ] **Second souffle en réaction** (Excel) ; la règle officielle dit action bonus.
- [ ] **+1d4 sur Perception et Survie** : condition non précisée dans l'Excel.
- États : « Surcharge arcanotech » (+1 toucher, +1d6 dégâts : le 6 de l'Excel), « Puissance géante » (+1d6), « Rune des collines » (résistances).
- Discrétion : désavantage (armure lourde) en bonus conditionnel ; l'Excel affichait 0, la fiche affiche +2 avec le badge « Désav. ».

### Frack
- [ ] **Dextérité et Charisme : 16 ou 18 ?** L'Excel indique 16 mais calcule partout avec +4 (c'est-à-dire 18). Saisi 16 (+3), d'où les écarts : DD 13 / +5 au lieu de 14 / +6, compétences de Dex et de Cha à +3 au lieu de +4, Tromperie +5 au lieu de +6, bras scalpel +5 au lieu de +6. La CA reste 16 (12 + Dex 3 + protection intégrée 1). Pour revenir à l'Excel : passer les deux valeurs à 18.
- [ ] **Jets de sauvegarde Dex et Cha** (comme l'Excel) ; la règle officielle de l'ensorceleur donne Con et Cha.
- [ ] **Vitesse 9 m** au lieu de 18 m : l'Excel reprend la vitesse et les sauts de Da Mao (modèle non corrigé).
- [ ] **Alignement** absent de l'Excel : laissé vide.
- [ ] **Sorts connus** : l'Excel dit 4, mais en liste 6 de niveau 1 et 2. Maximum saisi à 4 : la fiche affiche « 6 / 4 » en rouge.
- [ ] **Survie** : l'Excel ajoute le bonus de maîtrise sans le mod. de Sagesse (+2), alors qu'elle n'est pas dans les maîtrises ; non maîtrisée dans la fiche (-1).
- [ ] **Médecine avec les bras** : Dex au lieu de Sag (Excel +6). La fiche calcule sur la Sagesse (+1) et l'indique dans le bonus conditionnel.
- [ ] **Nécropathologie** : niveau non indiqué (mis en sort mineur).
- La Poignée tendon (agripper) n'est pas une arme : décrite dans l'équipement. L'« attaque à distance avec un sort » est déjà calculée dans le bloc Sorts.

### Commun à Zarn, Marteau et Frack
- [ ] Burin runique, lingot de fer froid et livre de schémas runiques figurent dans les trois Excel (repris tels quels). Logique pour Marteau (chevalier runique) ; à confirmer pour Zarn et Frack (copie du modèle ?).

## Passage en production

Pour chaque personnage : sur la base locale, Paramètres → exporter la fiche en JSON ; en production, créer le personnage depuis la page MJ, puis l'importer sur cette fiche vide. La race et la classe sont retrouvées par leur nom.
