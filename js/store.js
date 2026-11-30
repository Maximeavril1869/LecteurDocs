/*
 * store.js — écritures « traitées », mémorisées sur l'appareil (localStorage).
 *
 * Ce qui est conservé : UNIQUEMENT une empreinte (hachage) de chaque écriture
 * traitée et la date du marquage. Aucun libellé, montant ni relevé en clair.
 *
 * Identifiant stable d'une écriture = empreinte de
 *   compte | date d'arrêté du relevé | date d'opération | libellé | débit | crédit | rang
 * où « rang » distingue deux écritures identiques dans le même relevé
 * (ex. deux « CB CAFE PASCAL » de 13,00 le même jour). Recharger le même PDF,
 * ou un autre PDF contenant le même relevé, redonne les mêmes empreintes.
 */
(function (root) {
  'use strict';

  var KEY = 'lecteurdocs.traitees.v1';

  // Double FNV-1a 32 bits -> 16 caractères hexadécimaux.
  function hash(str) {
    var h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= c; h2 = Math.imul(h2, 0x5bd1e995) >>> 0; h2 ^= h2 >>> 15;
    }
    function hex(n) { return ('0000000' + (n >>> 0).toString(16)).slice(-8); }
    return hex(h1) + hex(h2);
  }

  // Ajoute o.key à chaque opération (ordre du relevé conservé pour le rang).
  function assignKeys(ops) {
    var seen = {};
    ops.forEach(function (o) {
      var base = [o.account, o.statementDate, o.date, o.label, o.debit === null ? '' : o.debit, o.credit === null ? '' : o.credit].join('|');
      var n = seen[base] = (seen[base] || 0) + 1;
      o.key = hash(base + '|' + n);
    });
    return ops;
  }

  function load() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' ? obj : {};
    } catch (e) { return {}; }
  }

  function save(map) {
    try { root.localStorage.setItem(KEY, JSON.stringify(map)); return true; } catch (e) { return false; }
  }

  function clear() {
    try { root.localStorage.removeItem(KEY); } catch (e) { /* rien */ }
  }

  var api = { hash: hash, assignKeys: assignKeys, load: load, save: save, clear: clear, KEY: KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.LD = root.LD || {}; root.LD.store = api; }
})(this);
