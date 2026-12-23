// Envoi des messages du formulaire de contact (contact.html).
// À coller dans https://script.google.com depuis le compte Gmail qui doit recevoir
// les messages. Le script écrit à son propre compte : aucune adresse n'est à indiquer.
// Installation : voir « Formulaire de contact » dans README.md.

const MAX_PAR_HEURE = 20;

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);

    // Piège à robots rempli : on répond « ok » sans rien envoyer
    if (d.site) return repondre({ ok: true });

    // Nom et sujet tiennent sur une ligne
    const nom = texte(d.nom, 100).replace(/\s+/g, ' ');
    const sujet = texte(d.sujet, 150).replace(/\s+/g, ' ');
    const email = texte(d.email, 200);
    const message = texte(d.message, 5000);
    if (!nom || !sujet || !message || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
      return repondre({ ok: false, erreur: 'invalide' });
    }

    if (limiteAtteinte()) return repondre({ ok: false, erreur: 'limite' });

    MailApp.sendEmail({
      to: Session.getEffectiveUser().getEmail(),
      replyTo: email,
      name: 'Formulaire Eberron',
      subject: '[Contact Eberron] ' + sujet,
      body: 'De : ' + nom + ' <' + email + '>\n\n' + message,
    });
    return repondre({ ok: true });
  } catch (err) {
    console.error(err);
    return repondre({ ok: false, erreur: 'envoi' });
  }
}

// À lancer une fois depuis l'éditeur : demande les autorisations et envoie un mail de test
function tester() {
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[Contact Eberron] Test', 'Le script fonctionne.');
}

function texte(valeur, max) {
  return String(valeur || '').trim().slice(0, max);
}

// Plafond commun à tous les visiteurs (Apps Script ne donne pas leur adresse IP)
function limiteAtteinte() {
  const verrou = LockService.getScriptLock();
  verrou.waitLock(10000);
  try {
    const cache = CacheService.getScriptCache();
    const cle = 'envois-' + Math.floor(Date.now() / 3600000);
    const n = Number(cache.get(cle) || 0);
    if (n >= MAX_PAR_HEURE) return true;
    cache.put(cle, String(n + 1), 3600);
    return false;
  } finally {
    verrou.releaseLock();
  }
}

function repondre(objet) {
  return ContentService.createTextOutput(JSON.stringify(objet))
    .setMimeType(ContentService.MimeType.JSON);
}
