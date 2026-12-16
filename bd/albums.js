// Albums de bande dessinée lus par bd.html et affichés sur l'accueil.
// Pour ajouter un album : convertir le PDF avec outils/bd_convertir.py,
// puis ajouter une entrée ci-dessous (le slug = nom du dossier dans bd/).
window.BD_ALBUMS = [
  {
    slug: "01-la-marque-noire",
    numero: 1,
    titre: "La Marque Noire",
    chapitre: "La nuit du sceau brisé",
    resume: "Trois ans après la disparition de Cyre, sous la pluie de Sharn, la Compagnie des Marqués trouve un homme agonisant sur les pavés…",
    pages: 28,
    session: "session-20260905.html",
  },
];

// Cartes d'albums (accueil et bibliothèque de bd.html).
window.renderBdCartes = function (container, base) {
  base = base || "";
  container.innerHTML = window.BD_ALBUMS.map(function (a) {
    var dossier = base + "bd/" + a.slug + "/";
    var lire = base + "bd.html?album=" + encodeURIComponent(a.slug);
    return (
      '<div class="bd-carte">' +
        '<a class="bd-carte-couv" href="' + lire + '">' +
          '<img src="' + dossier + 'couverture.webp" alt="Couverture : ' + a.titre + '" width="360" height="640" loading="lazy" />' +
        "</a>" +
        '<div class="bd-carte-corps">' +
          '<div class="bd-carte-num">Tome ' + a.numero + " · " + a.pages + " planches</div>" +
          '<a class="bd-carte-titre" href="' + lire + '">' + a.titre + "</a>" +
          (a.chapitre ? '<div class="bd-carte-chapitre">' + a.chapitre + "</div>" : "") +
          '<p class="bd-carte-resume">' + a.resume + "</p>" +
          '<div class="bd-carte-actions">' +
            '<a class="podcast-link" href="' + lire + '"><span class="podcast-icon">❖</span>Lire la BD</a>' +
            '<a class="podcast-link" href="' + dossier + a.slug + '.pdf" download><span class="podcast-icon">↓</span>PDF</a>' +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }).join("");
};
