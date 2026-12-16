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
  // "Maître du jeu" est ajouté plus bas, une fois le rôle MJ vérifié.
  const userMenuHTML =
    '<div class="nav-user" hidden>' +
    '<button type="button" class="nav-user-toggle" aria-haspopup="true" aria-expanded="false"></button>' +
    '<div class="nav-user-menu">' +
    '<a href="' + root + 'fiche.html">Fiche</a>' +
    '<button type="button" class="nav-user-logout">Déconnexion</button>' +
    "</div>" +
    "</div>";

  const navHTML =
    '<nav class="main-nav">\n' +
    '  <div class="nav-links">' +
    links.map(function(l) {
      return '<a href="' + l.href + '">' + l.label + "</a>";
    }).join("") +
    "</div>\n" +
    "  " + userMenuHTML + "\n" +
    "</nav>";

  const container = document.getElementById("nav-container");
  if (!container) return;
  container.innerHTML = navHTML;

  const userMenu = container.querySelector(".nav-user");
  const userToggle = container.querySelector(".nav-user-toggle");
  const userList = container.querySelector(".nav-user-menu");

  function setOpen(isOpen) {
    userMenu.classList.toggle("open", isOpen);
    userToggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
  }

  // Le survol est géré en CSS ; le clic sert aux écrans tactiles et au clavier.
  userToggle.addEventListener("click", function(e) {
    e.stopPropagation();
    setOpen(!userMenu.classList.contains("open"));
  });
  document.addEventListener("click", function(e) {
    if (!userMenu.contains(e.target)) setOpen(false);
  });
  document.addEventListener("keydown", function(e) {
    if (e.key === "Escape") setOpen(false);
  });

  import("./" + root + "auth.js").then(function(auth) {
    return auth.getCurrentUser().then(function(user) {
      if (!user) return;
      userToggle.textContent = user.email;
      userMenu.hidden = false;
      container.querySelector(".nav-user-logout").addEventListener("click", auth.logout);
      return auth.isMJ(user).then(function(userIsMJ) {
        if (!userIsMJ) return;
        const link = document.createElement("a");
        link.href = root + "mj.html";
        link.textContent = "Maître du jeu";
        userList.insertBefore(link, userList.querySelector(".nav-user-logout"));
      });
    });
  }).catch(function() {});
});
