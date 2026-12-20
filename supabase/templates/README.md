# Modèles de mails Supabase Auth (français)

Mails envoyés par Supabase Auth (invitation, mot de passe oublié…), traduits en
français et aux couleurs du site (pierre sombre et or, comme `login.html`).

Ces fichiers ne sont **pas lus automatiquement** par le Supabase de prod : il faut
copier-coller l'objet et le HTML dans le tableau de bord.

## Où les coller (prod)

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

Les modèles ne changent ni l'expéditeur (`Supabase Auth <noreply@mail.app.supabase.io>`)
ni le pied de page ajouté par Supabase. Pour ça il faut un SMTP perso :
**Authentication → Emails → SMTP Settings** → activer *Custom SMTP*, puis renseigner
nom d'expéditeur (ex. « Eberron »), adresse, hôte, port, identifiants (Brevo, Resend,
Gmail avec mot de passe d'application…). Le SMTP par défaut de Supabase est en plus
limité à quelques mails par heure.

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
