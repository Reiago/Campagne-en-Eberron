// Lecteur de bande dessinée : défilement vertical ou page par page.
(function () {
  "use strict";

  var params = new URLSearchParams(location.search);
  var slug = params.get("album");
  var album = (window.BD_ALBUMS || []).find(function (a) { return a.slug === slug; });

  // ── Bibliothèque (pas d'album ou album inconnu) ──
  if (!album) {
    document.getElementById("bd-bibliotheque").hidden = false;
    document.getElementById("bd-introuvable").hidden = !slug;
    window.renderBdCartes(document.getElementById("bd-cartes"), "");
    return;
  }

  var $ = function (id) { return document.getElementById(id); };
  var n = album.pages;
  var dossier = "bd/" + album.slug + "/";
  var CLE_PAGE = "bd-page-" + album.slug;
  var CLE_MODE = "bd-mode";

  var reader = $("bd-reader");
  var defilement = $("bd-defilement");
  var planche = $("bd-planche");
  var plancheImages = $("bd-planche-pages");

  var page = 1;
  var mode = lire(CLE_MODE) === "page" ? "page" : "defilement";
  var sauvegardeActive = true;
  var scrollProgramme = false;
  // Bandeau « reprendre » : se ferme au premier choix ou dès que le lecteur avance
  function fermerReprise() { $("bd-reprise").hidden = true; sauvegardeActive = true; }

  function lire(cle) { try { return localStorage.getItem(cle); } catch (e) { return null; } }
  function ecrire(cle, val) { try { localStorage.setItem(cle, val); } catch (e) {} }
  function src(p) { return dossier + "p" + String(p).padStart(2, "0") + ".webp"; }
  function borner(p) { return Math.min(n, Math.max(1, p)); }
  function libelle(p) { return "Page " + p; }
  // Dimensions d'une page (la couverture peut avoir un autre format que les planches)
  function taille(p) {
    // Optionnel dans albums.js : couverture: { largeur, hauteur } si elle n'est pas en 1080 × 1920
    return p === 1 && album.couverture ? album.couverture : { largeur: 1080, hauteur: 1920 };
  }

  // ── En-tête ──
  document.title = album.titre + " — Bande dessinée — Eberron";
  $("bd-album").hidden = false;
  $("bd-eyebrow").textContent = "Bande dessinée — Tome " + album.numero;
  $("bd-titre").textContent = album.titre;
  $("bd-chapitre").textContent = album.chapitre || "";
  $("bd-pdf").href = dossier + album.slug + ".pdf";
  reader.hidden = false;

  // ── Mode défilement : toutes les planches à la suite ──
  var images = [];
  for (var i = 1; i <= n; i++) {
    var img = document.createElement("img");
    img.id = "p" + i;
    img.src = src(i);
    img.alt = libelle(i);
    img.width = taille(i).largeur;
    img.height = taille(i).hauteur;
    img.loading = i <= 2 ? "eager" : "lazy";
    img.decoding = "async";
    defilement.appendChild(img);
    images.push(img);
  }

  // ── Mode page : planches simples ou doubles ──
  function enDouble() {
    return window.matchMedia("(min-width: 1000px) and (orientation: landscape)").matches;
  }
  // Pages affichées ensemble : la couverture seule, puis 2-3, 4-5…
  function groupe(p) {
    if (!enDouble() || p === 1) return [p];
    var debut = p % 2 === 0 ? p : p - 1;
    return debut + 1 <= n ? [debut, debut + 1] : [debut];
  }

  function afficherPlanche() {
    var g = groupe(page);
    plancheImages.classList.toggle("double", g.length > 1);
    plancheImages.innerHTML = g.map(function (p) {
      var t = taille(p);
      return '<img src="' + src(p) + '" alt="' + libelle(p) + '" width="' + t.largeur + '" height="' + t.hauteur + '" />';
    }).join("");
    // Préchargement des voisines
    [g[0] - 1, g[g.length - 1] + 1, g[g.length - 1] + 2].forEach(function (p) {
      if (p >= 1 && p <= n) new Image().src = src(p);
    });
  }

  // ── Mise à jour commune ──
  function majInterface() {
    var g = mode === "page" ? groupe(page) : [page];
    var premiere = g[0], derniere = g[g.length - 1];
    $("bd-compteur").textContent =
      (g.length > 1 ? "Pages " + premiere + "–" + derniere : "Page " + premiere) + " / " + n;
    $("bd-progression").style.width = (derniere / n * 100) + "%";
    $("bd-prec").disabled = $("bd-fleche-prec").disabled = premiere <= 1;
    $("bd-suiv").disabled = $("bd-fleche-suiv").disabled = derniere >= n;
    history.replaceState(null, "", "#p" + page);
    if (!sauvegardeActive && page > 1) fermerReprise();
    if (sauvegardeActive) ecrire(CLE_PAGE, String(page));
  }

  function allerA(p, doux) {
    page = borner(p);
    if (mode === "page") {
      afficherPlanche();
    } else {
      scrollProgramme = true;
      images[page - 1].scrollIntoView({ behavior: doux ? "smooth" : "auto", block: "start" });
      setTimeout(function () { scrollProgramme = false; }, doux ? 700 : 50);
    }
    majInterface();
  }

  function suivante() {
    if (mode === "page") {
      var g = groupe(page);
      if (g[g.length - 1] < n) allerA(g[g.length - 1] + 1);
    } else if (page < n) {
      allerA(page + 1, true);
    }
  }
  function precedente() {
    if (mode === "page") {
      var g = groupe(page);
      if (g[0] > 1) allerA(groupe(g[0] - 1)[0]);
    } else if (page > 1) {
      allerA(page - 1, true);
    }
  }

  // En défilement, la page courante est la dernière dont le haut a passé le tiers de l'écran
  var rafEnCours = false;
  function surScroll() {
    if (mode !== "defilement" || rafEnCours) return;
    rafEnCours = true;
    requestAnimationFrame(function () {
      rafEnCours = false;
      if (scrollProgramme) return;
      var seuil = window.innerHeight * 0.35;
      var courante = 1;
      for (var i = 0; i < images.length; i++) {
        if (images[i].getBoundingClientRect().top <= seuil) courante = i + 1;
        else break;
      }
      if (courante !== page) {
        page = courante;
        majInterface();
      }
    });
  }
  document.addEventListener("scroll", surScroll, { passive: true, capture: true });

  // ── Changement de mode ──
  function changerMode(m, init) {
    mode = m;
    ecrire(CLE_MODE, m);
    reader.classList.toggle("mode-page", m === "page");
    document.querySelectorAll(".bd-modes .bd-btn").forEach(function (b) {
      b.setAttribute("aria-pressed", b.dataset.mode === m ? "true" : "false");
    });
    if (m === "page") afficherPlanche();
    majInterface();
    if (!init) aligner();
  }

  // Amène la page courante à l'écran : le haut du lecteur en mode page, la planche en défilement
  function aligner() {
    if (mode === "page") reader.scrollIntoView({ block: "start" });
    else allerA(page);
  }
  document.querySelectorAll(".bd-modes .bd-btn").forEach(function (b) {
    b.addEventListener("click", function () { if (b.dataset.mode !== mode) changerMode(b.dataset.mode); });
  });

  // ── Commandes ──
  $("bd-prec").addEventListener("click", precedente);
  $("bd-suiv").addEventListener("click", suivante);
  $("bd-fleche-prec").addEventListener("click", function (e) { e.stopPropagation(); precedente(); });
  $("bd-fleche-suiv").addEventListener("click", function (e) { e.stopPropagation(); suivante(); });

  // Mode page : clic sur le tiers gauche = précédente, ailleurs = suivante
  planche.addEventListener("click", function (e) {
    var r = planche.getBoundingClientRect();
    if (e.clientX - r.left < r.width / 3) precedente(); else suivante();
  });

  // Mode page : balayage
  var toucheX = null, toucheY = null;
  planche.addEventListener("touchstart", function (e) {
    if (e.touches.length !== 1) { toucheX = null; return; }
    toucheX = e.touches[0].clientX; toucheY = e.touches[0].clientY;
  }, { passive: true });
  planche.addEventListener("touchend", function (e) {
    if (toucheX === null) return;
    var dx = e.changedTouches[0].clientX - toucheX;
    var dy = e.changedTouches[0].clientY - toucheY;
    toucheX = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) suivante(); else precedente();
    }
  });

  // Clavier
  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === "ArrowRight") { e.preventDefault(); suivante(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); precedente(); }
    else if (e.key === "Home") { e.preventDefault(); allerA(1); }
    else if (e.key === "End") { e.preventDefault(); allerA(n); }
    else if (e.key === "f" || e.key === "F") { basculerPleinEcran(); }
    else if (mode === "page" && (e.key === " " || e.key === "PageDown")) { e.preventDefault(); suivante(); }
    else if (mode === "page" && e.key === "PageUp") { e.preventDefault(); precedente(); }
  });

  // Plein écran
  var btnPleinEcran = $("bd-plein-ecran");
  function basculerPleinEcran() {
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement) document.exitFullscreen();
    else reader.requestFullscreen().catch(function () {});
  }
  if (document.fullscreenEnabled) {
    btnPleinEcran.hidden = false;
    btnPleinEcran.addEventListener("click", basculerPleinEcran);
    document.addEventListener("fullscreenchange", function () {
      var actif = !!document.fullscreenElement;
      btnPleinEcran.setAttribute("aria-label", actif ? "Quitter le plein écran" : "Plein écran");
      btnPleinEcran.title = actif ? "Quitter le plein écran (F)" : "Plein écran (F)";
      // Le conteneur de défilement change : on se replace sur la page courante
      setTimeout(function () { allerA(page); }, 60);
    });
  }

  // Passage simple ↔ double page (rotation, redimensionnement)
  var etaitDouble = enDouble();
  window.addEventListener("resize", function () {
    var d = enDouble();
    if (d !== etaitDouble && mode === "page") { etaitDouble = d; afficherPlanche(); majInterface(); }
    etaitDouble = d;
  });

  // ── Démarrage ──
  var depuisLien = /^#p(\d+)$/.exec(location.hash);
  var sauvee = parseInt(lire(CLE_PAGE), 10);

  if (depuisLien) {
    page = borner(parseInt(depuisLien[1], 10));
  } else if (sauvee > 1 && sauvee < n) {
    // Proposer de reprendre, sans écraser la progression tant que le lecteur n'a pas choisi
    sauvegardeActive = false;
    $("bd-reprise-texte").textContent = "Lecture interrompue à la page " + sauvee + ".";
    $("bd-reprise").hidden = false;
    $("bd-reprendre").addEventListener("click", function () { fermerReprise(); allerA(sauvee); aligner(); });
    $("bd-debut").addEventListener("click", function () { fermerReprise(); allerA(1); aligner(); });
  }

  changerMode(mode, true);
  if (page > 1) {
    // Le chargement des polices change la hauteur de l'en-tête : on se recale ensuite
    requestAnimationFrame(aligner);
    if (document.fonts) document.fonts.ready.then(function () { requestAnimationFrame(aligner); });
  }
})();
