/*
 * pdf-text.js — Reconstruit les lignes de texte d'un PDF à partir des
 * fragments renvoyés par pdf.js (souvent un caractère par fragment, dans
 * le désordre). Indépendant de tout type de document : chaque parseur
 * travaille ensuite sur ces lignes positionnées.
 *
 * Page  = { num, width, height, lines: [Line] }   (lignes de haut en bas)
 * Line  = { y, text, segs: [Seg] }
 * Seg   = { text, x0, x1 }  bloc de texte continu (les grands blancs séparent les blocs)
 */
(function (root) {
  'use strict';

  var Y_TOL = 2.5;      // écart vertical max pour être sur la même ligne (pt)
  var SPACE_GAP = 1.2;  // écart horizontal au-delà duquel on insère une espace
  var SEG_GAP = 6;      // écart horizontal au-delà duquel on ouvre un nouveau bloc

  // items : [{str, x, y, w}] (y vers le haut, comme dans le PDF)
  function itemsToLines(items) {
    var list = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it.str || !it.str.replace(/\s/g, '')) continue;
      list.push(it);
    }
    list.sort(function (a, b) { return b.y - a.y || a.x - b.x; });

    var rows = [];
    for (var j = 0; j < list.length; j++) {
      var item = list[j];
      var row = null;
      for (var k = rows.length - 1; k >= 0 && k >= rows.length - 3; k--) {
        if (Math.abs(rows[k].y - item.y) <= Y_TOL) { row = rows[k]; break; }
      }
      if (!row) { row = { y: item.y, items: [] }; rows.push(row); }
      row.items.push(item);
    }

    var lines = [];
    for (var r = 0; r < rows.length; r++) {
      var its = rows[r].items.sort(function (a, b) { return a.x - b.x; });
      var segs = [];
      var cur = null;
      for (var m = 0; m < its.length; m++) {
        var t = its[m];
        var x1 = t.x + (t.w || 0);
        if (cur) {
          var gap = t.x - cur.x1;
          if (gap <= SEG_GAP) {
            cur.text += (gap > SPACE_GAP && !/\s$/.test(cur.text) ? ' ' : '') + t.str;
            cur.x1 = Math.max(cur.x1, x1);
            continue;
          }
          segs.push(cur);
        }
        cur = { text: t.str, x0: t.x, x1: x1 };
      }
      if (cur) segs.push(cur);
      for (var s = 0; s < segs.length; s++) segs[s].text = segs[s].text.replace(/\s+/g, ' ').trim();
      lines.push({
        y: rows[r].y,
        segs: segs,
        text: segs.map(function (g) { return g.text; }).join(' ').trim()
      });
    }
    return lines;
  }

  // Navigateur ou Node : lit un PDF (ArrayBuffer/Uint8Array) avec pdf.js.
  function extractPages(pdfjsLib, data, onProgress) {
    var task = pdfjsLib.getDocument({ data: data, isEvalSupported: false });
    return task.promise.then(function (doc) {
      var pages = [];
      var n = doc.numPages;
      function next(i) {
        if (i > n) return Promise.resolve(pages);
        return doc.getPage(i).then(function (page) {
          var view = page.view;
          return page.getTextContent().then(function (tc) {
            var items = tc.items.map(function (it) {
              return { str: it.str, x: it.transform[4], y: it.transform[5], w: it.width };
            });
            pages.push({ num: i, width: view[2], height: view[3], lines: itemsToLines(items) });
            if (onProgress) onProgress(i, n);
            return next(i + 1);
          });
        });
      }
      return next(1);
    });
  }

  var api = { itemsToLines: itemsToLines, extractPages: extractPages };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.LD = root.LD || {}; root.LD.pdfText = api; }
})(this);
