/* csv.js — export CSV compatible Numbers / Excel français (« ; », virgule décimale, BOM UTF-8). */
(function (root) {
  'use strict';
  var money = (typeof module !== 'undefined' && module.exports) ? require('./money.js') : root.LD.money;

  function cell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    if (/[";\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function frDate(iso) {
    if (!iso) return '';
    var p = iso.split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  var HEADER = ['Relevé n°', 'Date du relevé', 'Compte', 'Date', 'Libellé', 'Détails', 'Rubrique', 'Frais', 'Débit', 'Crédit', 'Montant'];

  function operationsToCsv(ops) {
    var out = [HEADER.join(';')];
    for (var i = 0; i < ops.length; i++) {
      var o = ops[i];
      var signed = (o.credit || 0) - (o.debit || 0);
      out.push([
        o.statement, frDate(o.statementDate), o.account, frDate(o.date), o.label,
        o.details.join(' | '), o.section, o.frais ? 'oui' : '',
        o.debit === null ? '' : money.fmt(o.debit, { plain: true }),
        o.credit === null ? '' : money.fmt(o.credit, { plain: true }),
        money.fmt(signed, { plain: true })
      ].map(cell).join(';'));
    }
    return '﻿' + out.join('\r\n') + '\r\n';
  }

  var api = { operationsToCsv: operationsToCsv, frDate: frDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.LD = root.LD || {}; root.LD.csv = api; }
})(this);
