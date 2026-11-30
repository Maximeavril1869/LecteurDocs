/*
 * Registre des parseurs. Chaque parseur expose :
 *   id, label, detect(pages) -> score 0..1, parse(pages) -> résultat { kind, ... }
 * Pour ajouter un type de document (ex. fiche de paye), créer un fichier
 * dans js/parsers/, le charger dans index.html et dans sw.js : il s'ajoute
 * tout seul à la liste LD.parsers.
 */
(function (root) {
  'use strict';
  var list = (typeof module !== 'undefined' && module.exports)
    ? [require('./caisse-epargne.js')]
    : (root.LD && root.LD.parsers) || [];

  function pick(pages, forcedId) {
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (forcedId && p.id !== forcedId) continue;
      var score = forcedId ? 1 : p.detect(pages);
      if (score > 0 && (!best || score > best.score)) best = { parser: p, score: score };
    }
    return best;
  }

  var api = { list: list, pick: pick };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.LD = root.LD || {}; root.LD.registry = api; }
})(this);
