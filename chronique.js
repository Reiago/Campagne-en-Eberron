// Mise en page des chroniques.
// 1. Repère les scènes dont le premier paragraphe tient sur une seule ligne,
//    pour que leur lettrine s'aligne sur le texte (voir chronique.css).
// 2. Évite les lignes isolées autour des images : quand un paragraphe ne laisse
// qu'une ou deux lignes sous l'image, elles restent dans la colonne d'à côté ;
// quand il n'a qu'une ligne à côté de l'image, il passe entièrement dessous.
(function () {
  var MAX_SOUS = 2;

  function lignes(p, sansLettrine) {
    var r = document.createRange();
    r.selectNodeContents(p);
    if (sansLettrine && p.firstChild.nodeType === 3) r.setStart(p.firstChild, 1);
    var h = parseFloat(getComputedStyle(p).lineHeight), hauts = [];
    Array.prototype.forEach.call(r.getClientRects(), function (b) {
      var milieu = (b.top + b.bottom) / 2;
      if (b.width > 1 && !hauts.some(function (y) { return Math.abs(y - milieu) < h / 2; })) hauts.push(milieu);
    });
    return hauts;
  }

  function ajusterLettrines() {
    document.querySelectorAll('.scene-title + .lore-block').forEach(function (bloc) {
      var p = bloc.querySelector('p');
      if (!p || p.classList.contains('sans-lettrine')) return;
      p.classList.remove('une-ligne');
      if (lignes(p, true).length === 1) p.classList.add('une-ligne');
    });
  }

  function ajuster() {
    ajusterLettrines();
    document.querySelectorAll('.passage').forEach(function (passage) {
      var img = passage.querySelector('.case'), ps = passage.querySelectorAll('p');
      img.style.marginBottom = '';
      ps.forEach(function (p) { p.style.clear = ''; });
      if (getComputedStyle(img).cssFloat === 'none') return;
      for (var i = 0; i < ps.length; i++) {
        var bas = img.getBoundingClientRect().bottom + parseFloat(getComputedStyle(img).marginBottom);
        var l = lignes(ps[i]), h = parseFloat(getComputedStyle(ps[i]).lineHeight);
        var sous = l.filter(function (y) { return y - h / 2 >= bas - 1; }).length;
        var cote = l.length - sous;
        if (!sous || !cote) continue;
        if (i > 0 && cote === 1) ps[i].style.clear = 'both';
        else if (sous <= MAX_SOUS) {
          img.style.marginBottom = Math.ceil(ps[i].getBoundingClientRect().bottom - img.getBoundingClientRect().bottom + (sous + 1) * h) + 'px';
          // La marge ne doit pas dépasser la fin du texte
          var fin = passage.querySelector('p:last-of-type').getBoundingClientRect().bottom;
          var exces = ps[i].getBoundingClientRect().bottom;
          img.style.marginBottom = Math.max(16, Math.floor(Math.min(fin, exces) - img.getBoundingClientRect().bottom)) + 'px';
        }
        break;
      }
    });
  }

  var attente;
  function planifier() { clearTimeout(attente); attente = setTimeout(ajuster, 80); }
  ajuster();
  window.addEventListener('resize', planifier);
  // Les polices changent la longueur des lignes (chargement, changement de thème)
  if (document.fonts) {
    document.fonts.ready.then(ajuster);
    document.fonts.addEventListener('loadingdone', planifier);
  }
  new MutationObserver(planifier).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
