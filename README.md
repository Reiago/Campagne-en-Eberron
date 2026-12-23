# Eberron — Encyclopédie du Khorvaire

Site web statique de référence pour une campagne de jeu de rôle dans l'univers **Eberron** (D&D). Il recense les peuples, marques draconiques, maisons, dons et liens/idéaux utiles aux joueurs et au maître de jeu.

## Contenu

- **12 races** — fiches HTML détaillées (Humains, Elfes, Nains, etc.)
- **12 marques draconiques**
- **13 maisons draconiques**
- **Dons** et **Liens & idéaux**

Les sources texte (`.txt`) servent de brouillon ou de base ; les pages publiées sont en `.html`.

## Aperçu local

Aucune installation requise. Ouvrez `index.html` dans un navigateur, ou servez le dossier avec un serveur HTTP simple :

```powershell
# Python 3
python -m http.server 8000
```

Puis ouvrez [http://localhost:8000](http://localhost:8000).

> Un serveur local évite certains soucis de chargement de `nav.js` selon le navigateur lors d’un simple double-clic sur un fichier.

## Publication sur GitHub Pages

Ce dépôt est prévu pour être hébergé en **site statique** sur GitHub Pages.

1. Poussez le code sur la branche `main` du dépôt GitHub.
2. Sur GitHub : **Settings** → **Pages**.
3. **Build and deployment** → Source : **Deploy from a branch**.
4. Branche : `main`, dossier : **/ (root)**.
5. Enregistrez ; après quelques minutes, le site est disponible à l’URL :

   **https://reiago.github.io/Campagne-en-Eberron/**

La page d’accueil est `index.html` à la racine — configuration par défaut pour Pages, sans build ni framework.


## Structure du projet

| Fichier / dossier | Rôle |
|-------------------|------|
| `index.html` | Page d’accueil |
| `races/` | Fiches des 12 races (HTML + sources `.txt`) |
| `nav.html`, `nav.js` | Navigation commune (`nav.js` adapte les liens selon la page) |
| `style.css` | Styles globaux |
| `contact.html`, `contact.js` | Formulaire de contact |
| `a-propos.html` | Mentions : contenu IA, marques, données personnelles |
| `*.html` (racine) | Maisons, marques, dons, liens & idéaux |

## Formulaire de contact

Le site étant statique, l'envoi passe par un script Google Apps Script installé dans la boîte Gmail qui reçoit les messages. L'adresse ne figure ni dans les pages, ni dans le code.

1. Connecté au compte Gmail de destination, ouvrir <https://script.google.com> → **Nouveau projet**.
2. Remplacer le contenu par celui de `outils/contact-apps-script.gs`, puis enregistrer.
3. Choisir la fonction `tester` → **Exécuter** → accepter les autorisations. Un mail de test doit arriver.
4. **Déployer** → **Nouveau déploiement** → type **Application Web** ; *Exécuter en tant que* : **Moi** ; *Qui a accès* : **Tout le monde**.
5. Copier l'URL (terminée par `/exec`) dans `CONTACT_URL`, au début de `contact.js`.

Après une modification du script : **Déployer** → **Gérer les déploiements** → modifier → **Nouvelle version** (l'URL ne change pas).

## Licence

Le contenu Eberron et D&D appartient à **Wizards of the Coast**. Ce dépôt est un outil de table privée ; vérifiez les conditions d’utilisation des IP officielles avant toute diffusion publique large.

## Dépôt

- GitHub : [Reiago/Campagne-en-Eberron](https://github.com/Reiago/Campagne-en-Eberron)
