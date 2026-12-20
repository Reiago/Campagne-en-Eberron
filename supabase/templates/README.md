# Modèles de mails Supabase Auth (français)

Mails envoyés par Supabase Auth (invitation, mot de passe oublié…), traduits en
français et aux couleurs du site (pierre sombre et or, comme `login.html`).

Ces fichiers ne sont **pas lus automatiquement** par le Supabase de prod : il faut
copier-coller l'objet et le HTML dans le tableau de bord.

## Où les coller (prod)

> **Prérequis** : en offre gratuite, Supabase verrouille les modèles tant qu'aucun
> SMTP perso n'est configuré (« Set up custom SMTP to edit templates »). Configurer
> d'abord le SMTP Gmail (section plus bas).

Tableau de bord Supabase → **Authentication → Emails → Templates**. Pour chaque
modèle : remplacer **Subject** par l'objet ci-dessous, et le corps (**Source**)
par tout le contenu du fichier HTML.

| Modèle dans Supabase | Fichier                               | Objet                                              |
|----------------------|---------------------------------------|----------------------------------------------------|
| Invite user          | `invite.html`                         | Invitation aux archives d'Eberron                  |
| Reset Password       | `recovery.html`                       | Réinitialisation de votre mot de passe — Eberron   |
| Confirm signup       | `confirmation.html`                   | Confirmez votre adresse e-mail — Eberron           |
| Magic Link           | `magic_link.html`                     | Votre lien de connexion — Eberron                  |
| Change Email Address | `email_change.html`                   | Confirmez votre nouvelle adresse e-mail — Eberron  |
| Reauthentication     | `reauthentication.html`               | Votre code de confirmation — Eberron               |
| Password changed *(notification de sécurité, à activer)* | `password_changed_notification.html` | Votre mot de passe a été modifié — Eberron |

Les deux premiers sont ceux que le site utilise réellement (invitation des joueurs
par le MJ, « Mot de passe oublié » de `login.html`). Les autres sont là pour que
rien ne parte en anglais si un de ces flux est utilisé un jour.

## À vérifier dans le tableau de bord

- **Authentication → URL Configuration → Site URL** : doit être l'adresse publique
  du site. Elle s'affiche en pied de chaque mail (`{{ .SiteURL }}`), et sert de
  lien par défaut.
- Même écran, **Redirect URLs** : doit contenir l'adresse de `login.html` en prod,
  sinon le `redirectTo` du mot de passe oublié est ignoré.

## Expéditeur et pied de page « powered by Supabase »

Sans SMTP perso, Supabase envoie depuis `Supabase Auth <noreply@mail.app.supabase.io>`,
ajoute son pied de page, limite l'envoi à quelques mails par heure et interdit de
modifier les modèles. Le SMTP perso règle les quatre points.

### SMTP via Gmail (choix retenu : une poignée de joueurs)

1. **Compte Gmail dédié** (conseillé), par exemple `archives.eberron@gmail.com` :
   c'est l'adresse que verront les joueurs, et le mot de passe d'application
   donne accès à toute la boîte.
2. **Validation en deux étapes** : <https://myaccount.google.com/security> →
   *Validation en deux étapes* → activer (obligatoire pour l'étape suivante).
3. **Mot de passe d'application** : <https://myaccount.google.com/apppasswords> →
   nom « Supabase Eberron » → *Créer* → noter les 16 caractères (sans les espaces).
   Il ne s'affiche qu'une fois ; il est révoqué si le mot de passe du compte change.
4. **Supabase** → *Authentication → Emails → SMTP Settings* → activer *Custom SMTP* :
   | Champ          | Valeur                                         |
   |----------------|------------------------------------------------|
   | Sender email   | l'adresse Gmail (exactement la même)           |
   | Sender name    | `Eberron — Archives du Khorvaire`              |
   | Host           | `smtp.gmail.com`                               |
   | Port           | `587` (si échec : `465`)                       |
   | Username       | l'adresse Gmail complète                       |
   | Password       | le mot de passe d'application                  |
   | Minimum interval between emails | laisser la valeur par défaut  |
   Puis *Save*.
5. **Modèles** : les écrans *Templates* deviennent modifiables → coller objet et HTML.
6. **Test** : « Mot de passe oublié » sur la page de connexion de prod avec sa propre
   adresse ; vérifier expéditeur, mise en forme et lien. Regarder dans les indésirables
   et marquer « Non spam » si besoin.

Limites Gmail : environ 500 mails par jour, largement suffisant ici. Supabase
applique aussi sa propre limite (*Authentication → Rate Limits*, ~30 mails/heure
par défaut avec un SMTP perso).

## Variables utilisées

- `{{ .ConfirmationURL }}` : lien d'action (invitation, réinitialisation, confirmation…)
- `{{ .Email }}` : adresse du compte ; `{{ .NewEmail }}` : nouvelle adresse (changement d'e-mail)
- `{{ .Token }}` : code à 6 chiffres (réauthentification)
- `{{ .SiteURL }}` : Site URL du projet

## Supabase local (serveur Ubuntu)

En local les mails sont capturés par l'outil de test (Mailpit/Inbucket du Studio),
pas réellement envoyés. Pour y tester ces modèles, il faut les déclarer dans la
configuration du serveur (variables `GOTRUE_MAILER_SUBJECTS_*` et
`GOTRUE_MAILER_TEMPLATES_*`, ou sections `[auth.email.template.*]` de
`config.toml` si le serveur est lancé avec la CLI Supabase).
