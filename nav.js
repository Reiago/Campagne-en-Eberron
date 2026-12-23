document.addEventListener("DOMContentLoaded", function() {
  const path = window.location.pathname.replace(/\\/g, "/");
  const inRaces = /\/races(?:\/|$)/.test(path);

  const root = inRaces ? "../" : "";

  const links = [
    { href: root + "index.html", label: "Accueil" },
    { href: root + "bd.html", label: "BD" },
    { href: root + "relations.html", label: "Relations" },
  ];

  // Menu utilisateur (à droite) : l'e-mail s'affiche, le menu se déroule au survol.
  // Le lien "Maître du jeu" (MJ) ou "Fiche" (joueur) est ajouté plus bas, une fois
  // le rôle vérifié.
  const userMenuHTML =
    '<div class="nav-user" hidden>' +
    '<button type="button" class="nav-user-toggle" aria-haspopup="true" aria-expanded="false"></button>' +
    '<div class="nav-user-menu">' +
    '<button type="button" class="nav-user-logout">Déconnexion</button>' +
    "</div>" +
    "</div>";

  // Sélecteur de thème : l'icône du thème actif, les autres thèmes au survol.
  // Rempli plus bas, une fois theme.js chargé.
  const themeMenuHTML =
    '<div class="nav-theme" hidden>' +
    '<button type="button" class="nav-theme-toggle" aria-haspopup="true" aria-expanded="false"></button>' +
    '<div class="nav-theme-menu"></div>' +
    "</div>";

  const navHTML =
    '<nav class="main-nav">\n' +
    '  <div class="nav-links">' +
    links.map(function(l) {
      return '<a href="' + l.href + '">' + l.label + "</a>";
    }).join("") +
    "</div>\n" +
    '  <div class="nav-right">' +
    themeMenuHTML +
    '<span class="nav-sep" aria-hidden="true" hidden>◆</span>' +
    userMenuHTML +
    '<a class="nav-login" href="' + root + 'login.html" hidden>Connexion</a>' +
    "</div>\n" +
    "</nav>";

  const container = document.getElementById("nav-container");
  if (!container) return;
  container.innerHTML = navHTML;

  // Pied de page commun, sur toutes les pages qui portent le menu
  const footer = document.createElement("footer");
  footer.className = "site-footer";
  footer.innerHTML =
    '<a href="' + root + 'contact.html">Nous écrire</a>' +
    '<span class="site-footer-sep" aria-hidden="true">◆</span>' +
    '<a href="' + root + 'a-propos.html">À propos et mentions</a>';
  (container.closest(".container") || document.body).appendChild(footer);

  const userMenu = container.querySelector(".nav-user");
  const userToggle = container.querySelector(".nav-user-toggle");
  const userList = container.querySelector(".nav-user-menu");
  const themeMenu = container.querySelector(".nav-theme");
  const themeToggle = container.querySelector(".nav-theme-toggle");
  const themeList = container.querySelector(".nav-theme-menu");

  // Le survol est géré en CSS ; le clic sert aux écrans tactiles et au clavier.
  function setOpen(menu, toggle, isOpen) {
    menu.classList.toggle("open", isOpen);
    toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
  }
  [[userMenu, userToggle], [themeMenu, themeToggle]].forEach(function(pair) {
    pair[1].addEventListener("click", function(e) {
      e.stopPropagation();
      setOpen(pair[0], pair[1], !pair[0].classList.contains("open"));
    });
  });
  document.addEventListener("click", function(e) {
    if (!userMenu.contains(e.target)) setOpen(userMenu, userToggle, false);
    if (!themeMenu.contains(e.target)) setOpen(themeMenu, themeToggle, false);
  });
  document.addEventListener("keydown", function(e) {
    if (e.key !== "Escape") return;
    setOpen(userMenu, userToggle, false);
    setOpen(themeMenu, themeToggle, false);
  });

  import("./" + root + "theme.js").then(function(theme) {
    function render() {
      const current = theme.getTheme();
      const currentInfo = theme.THEMES.find(function(t) { return t.value === current; }) || theme.THEMES[0];
      themeToggle.innerHTML = theme.themeIconSVG(current);
      themeToggle.title = "Thème : " + currentInfo.label;
      themeToggle.setAttribute("aria-label", "Thème : " + currentInfo.label + ". Changer de thème");
      themeList.innerHTML = "";
      theme.THEMES.forEach(function(t) {
        if (t.value === current) return;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.title = t.label;
        btn.setAttribute("aria-label", t.label);
        btn.innerHTML = theme.themeIconSVG(t.value);
        btn.addEventListener("click", function(e) {
          e.stopPropagation();
          theme.setTheme(t.value);
          setOpen(themeMenu, themeToggle, false);
        });
        themeList.appendChild(btn);
      });
    }
    render();
    document.addEventListener("eberron-theme-change", render);
    themeMenu.hidden = false;
  }).catch(function() {});

  import("./" + root + "auth.js").then(function(auth) {
    return auth.getCurrentUser().then(function(user) {
      if (!user) {
        // Visiteur : lien de connexion, qui ramène ensuite sur la page en cours
        if (/\/login(?:\.html)?$/.test(path)) return;
        const loginLink = container.querySelector(".nav-login");
        loginLink.addEventListener("click", auth.rememberCurrentPage);
        loginLink.hidden = false;
        container.querySelector(".nav-sep").hidden = false;
        return;
      }
      userToggle.textContent = user.email;
      userMenu.hidden = false;
      container.querySelector(".nav-sep").hidden = false;
      container.querySelector(".nav-user-logout").addEventListener("click", auth.logout);
      // Demandes de jet du MJ : modale sur toutes les pages qui portent le menu
      import("./" + root + "demandes-jets.js")
        .then(function(m) { return m.initDemandesJoueur(user); })
        .catch(function() {});
      return auth.isMJ(user).then(function(userIsMJ) {
        const link = document.createElement("a");
        link.href = root + (userIsMJ ? "mj.html" : "fiche.html");
        link.textContent = userIsMJ ? "Maître du jeu" : "Fiche";
        userList.insertBefore(link, userList.querySelector(".nav-user-logout"));
      });
    });
  }).catch(function() {});
});
