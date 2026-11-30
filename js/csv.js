/*
 * csv.js — exports CSV.
 *
 * Format « moncompte » (par défaut) : calé sur l'import CSV de l'app MonCompte
 * (dépôt Maximeavril1869/MonCompte, fonctions parseCSV / onFile / impParse) :
 *   - séparateur « ; », BOM UTF-8 (retiré par MonCompte), une ligne d'en-tête ;
 *   - colonnes « Date;Libellé;Tiers;Montant » : MonCompte prend la PREMIÈRE
 *     colonne dont le nom contient « date », « libell… », « tiers » et
 *     « montant », d'où une seule colonne de chaque sorte ;
 *   - date JJ/MM/AAAA, montant signé à virgule (négatif = dépense) ;
 *   - MonCompte ignore les lignes à 0,00 et dédoublonne sur date + montant + libellé.
 *
 * Format « moncompte2 » : le même, en deux fichiers (courant / carte à débit
 * différé), parce que MonCompte calcule lui-même le prélèvement mensuel de la
 * carte : importer les achats CB dans le compte courant les compterait deux fois.
 *
 * Depuis v1.7.0 : 5e colonne « Relevé » (« n° 2 du 30/04/2019 » = numéro et date
 * d'arrêté du relevé où l'opération est passée ; pour un achat CB différé, celui du
 * prélèvement). MonCompte (v75+) s'en sert pour rattacher la ligne au relevé ; une
 * version plus ancienne ignore simplement la colonne.
 * Fichier « relevés » : une ligne par relevé et par compte, avec ses soldes,
 * « Relevé;Compte;Du;Au;Solde précédent;Nouveau solde ».
 *
 * Format « complet » : toutes les informations extraites (relevé, rubrique, détails…).
 */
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

  function signed(o) { return (o.credit || 0) - (o.debit || 0); }

  // Tiers déduit du libellé de la banque, seulement pour les formes sûres.
  function payeeOf(label) {
    var l = String(label || '').trim();
    var m;
    if ((m = l.match(/^CB (.+?) FACT \d{6}$/))) return m[1].trim();
    if ((m = l.match(/^PRLV (.+)$/))) return m[1].trim();
    if ((m = l.match(/^VIR (?:SEPA|INST) (.+)$/))) return m[1].trim();
    if ((m = l.match(/^VIREMENT VERS (.+)$/))) return m[1].trim();
    return '';
  }

  // opts.cardDate : 'debit' (date du relevé, par défaut) ou 'achat' (date FACT des paiements carte)
  function opDate(o, opts) {
    return (opts && opts.cardDate === 'achat' && o.purchaseDate) ? o.purchaseDate : o.date;
  }

  // Référence lisible d'un relevé : « n° 2 du 30/04/2019 ».
  function stmtRef(number, endDate) { return 'n° ' + number + ' du ' + frDate(endDate); }

  function toMonCompte(ops, opts) {
    var out = ['Date;Libellé;Tiers;Montant;Relevé'];
    for (var i = 0; i < ops.length; i++) {
      var o = ops[i];
      out.push([frDate(opDate(o, opts)), o.label, payeeOf(o.label).toUpperCase(), money.fmt(signed(o), { plain: true }),
        o.statementDate ? stmtRef(o.statement, o.statementDate) : ''].map(cell).join(';'));
    }
    return '﻿' + out.join('\r\n') + '\r\n';
  }

  // Relevés concernés par les opérations données (même numéro, même date d'arrêté, même compte),
  // dans l'ordre des relevés ; null s'il n'y en a aucun.
  function toReleves(statements, ops) {
    var want = {};
    ops.forEach(function (o) { want[o.statement + '|' + o.statementDate + '|' + o.account] = true; });
    var out = ['Relevé;Compte;Du;Au;Solde précédent;Nouveau solde'], n = 0;
    statements.forEach(function (s) {
      s.accounts.forEach(function (a) {
        if (!want[s.number + '|' + s.endDate + '|' + a.name]) return;
        out.push([stmtRef(s.number, s.endDate), a.name, frDate(s.startDate), frDate(s.endDate),
          a.opening === null ? '' : money.fmt(a.opening, { plain: true }),
          a.closing === null ? '' : money.fmt(a.closing, { plain: true })].map(cell).join(';'));
        n++;
      });
    });
    return n ? '﻿' + out.join('\r\n') + '\r\n' : null;
  }

  var HEADER = ['Relevé n°', 'Arrêté au', 'Compte', 'Date', 'Date d\'achat', 'Libellé', 'Tiers', 'Détails', 'Rubrique', 'Frais', 'Débit', 'Crédit', 'Montant'];

  function toComplet(ops) {
    var out = [HEADER.join(';')];
    for (var i = 0; i < ops.length; i++) {
      var o = ops[i];
      out.push([
        o.statement, frDate(o.statementDate), o.account, frDate(o.date), frDate(o.purchaseDate), o.label,
        payeeOf(o.label).toUpperCase(), o.details.join(' | '), o.section, o.frais ? 'oui' : '',
        o.debit === null ? '' : money.fmt(o.debit, { plain: true }),
        o.credit === null ? '' : money.fmt(o.credit, { plain: true }),
        money.fmt(signed(o), { plain: true })
      ].map(cell).join(';'));
    }
    return '﻿' + out.join('\r\n') + '\r\n';
  }

  // Tri chronologique stable (le relevé range par rubrique, pas par date).
  function sortByDate(ops, opts) {
    return ops.map(function (o, i) { return { o: o, i: i, d: opDate(o, opts) }; })
      .sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : a.i - b.i; })
      .map(function (x) { return x.o; });
  }

  function build(format, ops, opts) {
    var sorted = sortByDate(ops, opts);
    return format === 'complet' ? toComplet(sorted) : toMonCompte(sorted, opts);
  }

  // Achat par carte à débit différé : rubrique « Paiements différés carte » ou libellé « CB … FACT jjmmaa ».
  function isDeferredCard(o) {
    return /diff[ée]r[ée]s? carte/i.test(o.section || '') || !!o.purchaseDate;
  }

  // Deux fichiers pour MonCompte : compte courant (sans les achats CB différés)
  // et compte carte (achats CB à leur date d'achat).
  function buildMonCompteSplit(ops) {
    var courant = [], carte = [];
    ops.forEach(function (o) { (isDeferredCard(o) ? carte : courant).push(o); });
    return {
      courant: { count: courant.length, text: courant.length ? build('moncompte', courant, { cardDate: 'debit' }) : null },
      carte: { count: carte.length, text: carte.length ? build('moncompte', carte, { cardDate: 'achat' }) : null }
    };
  }

  var api = { build: build, toReleves: toReleves, stmtRef: stmtRef, buildMonCompteSplit: buildMonCompteSplit, isDeferredCard: isDeferredCard, toMonCompte: toMonCompte, toComplet: toComplet, payeeOf: payeeOf, frDate: frDate, opDate: opDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.LD = root.LD || {}; root.LD.csv = api; }
})(this);
