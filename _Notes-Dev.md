Supabase : - Le plan gratuit limite à **3 emails par heure**.

Pour entrer des mots de passe directement sans passer par la procédure par mail :
la procédure est la même pour les joueurs ou MJ

```sql
UPDATE auth.users
SET encrypted_password = crypt('mot_de_passe_choisi', gen_salt('bf'))
WHERE email = 'email_du_joueur@example.com';
```

Notes pour le dévellopement uniquement :
- **auth.js** : authentification Supabase réactivée (décembre 2026).
  - Pages publiques : Accueil (`index.html`), BD, Relations (lecture seule pour les visiteurs), comptes rendus de session.
  - Pages réservées aux comptes connectés (joueurs et MJ) : Fiche, Livret à imprimer, Paramètres.
  - Pages réservées au MJ (`profils.is_mj = true`) : espace MJ (`mj.html`, hub de cartes), Personnages, Combat, Équipement officiel, Races, Classes, Capacités. Ajouter une page : une entrée dans `PAGES` (`mj-menu.js`) crée sa carte et son raccourci.
  - Après connexion, l'utilisateur revient sur la page qu'il voulait ouvrir (mémorisée en `sessionStorage`), sinon MJ → `mj.html`, joueur → `fiche.html`.

Sans `?id=`, `fiche.html` charge le personnage dont `personnages.user_id` correspond au compte connecté.

