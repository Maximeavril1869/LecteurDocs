/* money.js — montants en centimes (entiers) pour éviter les erreurs d'arrondi. */
(function (root) {
  'use strict';

  var AMOUNT_RE = /^[+-]?\d{1,3}(?:[   .]\d{3})*,\d{2}$/;

  function isAmount(s) { return AMOUNT_RE.test(String(s).trim()); }

  // "11 000,00" -> 1100000 ; "-31,50" -> -3150
  function parseCents(s) {
    var t = String(s).trim().replace(/[   .]/g, '');
    var neg = t.charAt(0) === '-';
    t = t.replace(/^[+-]/, '');
    var p = t.split(',');
    var c = parseInt(p[0], 10) * 100 + parseInt((p[1] || '0').slice(0, 2), 10);
    return neg ? -c : c;
  }

  // 1100000 -> "11 000,00" (espace fine insécable évitée pour la lisibilité CSV)
  function fmt(cents, opts) {
    if (cents === null || cents === undefined) return '';
    var neg = cents < 0;
    var a = Math.abs(cents);
    var e = String(Math.floor(a / 100));
    var c = String(a % 100);
    if (c.length < 2) c = '0' + c;
    var sep = (opts && opts.plain) ? '' : ' ';
    e = e.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
    return (neg ? '-' : (opts && opts.sign && a ? '+' : '')) + e + ',' + c;
  }

  var api = { isAmount: isAmount, parseCents: parseCents, fmt: fmt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.LD = root.LD || {}; root.LD.money = api; }
})(this);
