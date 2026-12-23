// Formulaire de contact. Le site est statique : l'envoi du mail est fait par un script
// Google Apps Script (outils/contact-apps-script.gs) hébergé dans la boîte Gmail qui
// reçoit les messages. Ne jamais écrire l'adresse de destination ici.
// Installation : voir « Formulaire de contact » dans README.md.
(function () {
  // URL de l'application web Apps Script, terminée par /exec
  const CONTACT_URL = "https://script.google.com/macros/s/AKfycbz2HyoteEYO6eSo7md_MIjqt7a2ti8yg92VxYXbAXqKVIIKw39MtOH3AENscTH9C3OSSQ/exec";

  const form = document.getElementById("contact-form");
  const btn = document.getElementById("contact-envoi");
  const statut = document.getElementById("contact-statut");
  const btnLabel = btn.textContent;

  const ERREURS = {
    invalide: "Certains champs sont vides ou invalides. Vérifiez votre saisie.",
    limite: "Trop de messages ont été envoyés récemment. Réessayez dans une heure.",
  };
  const ERREUR_DEFAUT = "Le message n'a pas pu être envoyé. Votre texte est conservé : réessayez dans quelques minutes.";

  function afficher(texte, type) {
    statut.textContent = texte;
    statut.className = "contact-statut " + type;
  }

  if (!CONTACT_URL) {
    btn.disabled = true;
    afficher("Le formulaire n'est pas encore en service. Revenez bientôt !", "erreur");
    return;
  }

  form.addEventListener("submit", async function (e) {
    e.preventDefault();
    btn.disabled = true;
    btn.textContent = "Envoi…";
    afficher("", "");

    try {
      // Corps en texte brut (type par défaut) : Apps Script ne répond pas aux
      // requêtes CORS préliminaires que déclencherait application/json.
      const reponse = await fetch(CONTACT_URL, {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const resultat = await reponse.json();
      if (resultat.ok) {
        form.reset();
        afficher("Votre message est envoyé. Merci !", "ok");
      } else {
        afficher(ERREURS[resultat.erreur] || ERREUR_DEFAUT, "erreur");
      }
    } catch (err) {
      afficher(ERREUR_DEFAUT, "erreur");
    }
    btn.disabled = false;
    btn.textContent = btnLabel;
  });
})();
