/* Tests unitaires sans PDF réel : node tests/test_parser.js */
'use strict';
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var pdfText = require('../js/pdf-text.js');
var ce = require('../js/parsers/caisse-epargne.js');
var registry = require('../js/parsers/index.js');
var money = require('../js/money.js');
var csv = require('../js/csv.js');
var store = require('../js/store.js');

var passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok -', name); }

// Fabrique des fragments pdf.js : texte découpé caractère par caractère (comme le vrai PDF).
function chars(str, x, y, cw) {
  cw = cw || 4;
  var out = [];
  for (var i = 0; i < str.length; i++) if (str[i] !== ' ') out.push({ str: str[i], x: x + i * cw, y: y, w: cw });
  return out;
}
function right(str, x1, y) { return [{ str: str, x: x1 - str.length * 4, y: y, w: str.length * 4 }]; }

var DEB = 480, CRE = 563;
function page(num, rows, header) {
  var items = [];
  items = items.concat(chars(header || 'au 30/04/2019 - N° 2', 330, 780, 5));
  items = items.concat(chars('Direct Ecureuil vos comptes 7j / 7', 28, 770, 5));
  items = items.concat(chars('M - COMPTE DE DEPOT - N°', 142, 481, 4));
  items.push({ str: 'Date', x: 142, y: 466, w: 16 });
  items.push({ str: 'Détail des opérations en euros', x: 171, y: 466, w: 100 });
  items.push({ str: 'Débit', x: DEB - 17, y: 466, w: 17 });
  items.push({ str: 'Crédit', x: CRE - 20, y: 466, w: 20 });
  var y = 454;
  rows.forEach(function (r) {
    if (r.date) items.push({ str: r.date, x: 142, y: y, w: 18.7 });
    items = items.concat(chars(r.text, 170, y, 4));
    if (r.deb) items = items.concat(right(r.deb, DEB, y - 0.3));
    if (r.cre) items = items.concat(right(r.cre, CRE, y - 0.3));
    y -= 12;
  });
  items.push({ str: '016835', x: 587, y: 14, w: 22 });
  return { num: num, width: 595, height: 842, lines: pdfText.itemsToLines(items) };
}

test('montants', function () {
  assert.strictEqual(money.parseCents('11 000,00'), 1100000);
  assert.strictEqual(money.parseCents('-31,50'), -3150);
  assert.strictEqual(money.parseCents('0,03'), 3);
  assert.strictEqual(money.fmt(1100000), '11 000,00');
  assert.strictEqual(money.fmt(-3150), '-31,50');
  assert.ok(money.isAmount('1 653,22'));
  assert.ok(!money.isAmount('8155300'));
});

test('reconstruction des lignes à partir de fragments caractère par caractère', function () {
  var lines = pdfText.itemsToLines(chars('PRLV SFR', 170, 100).concat(right('37,00', 480, 99.7)));
  assert.strictEqual(lines.length, 1);
  assert.strictEqual(lines[0].segs[0].text, 'PRLV SFR');
  assert.strictEqual(lines[0].segs[1].text, '37,00');
});

var p1 = page(1, [
  { text: 'SOLDE PRECEDENT AU 31/03/19', cre: '100,00' },
  { text: 'Virements reçus' },
  { date: '18/04', text: 'VIR SEPA EMPLOYEUR', cre: '1 000,00' },
  { text: '-Réf. donneur d\'ordre :' },
  { text: 'Bpce Financement' },
  { text: 'Frais bancaires et cotisations : -19,50 ¤' },
  { date: '15/04', text: '* COTIS. FORF. BOUQUET', deb: '20,50' },
  { date: '16/04', text: '* REMISE SERVICES', cre: '1,00' },
  { text: 'Prélèvements' },
  { date: '04/04', text: 'PRLV SFR', deb: '37,00' },
  { text: 'SFR mobile Prlvt SEPA' }
]);
var p2 = page(2, [
  { text: '-Réf. du mandat : MANDAT-TEST-01' },
  { date: '23/04', text: 'PRLV AUTOROUTES', deb: '43,50' },
  { text: 'NOUVEAU SOLDE CREDITEUR AU 30/04/19 (en francs : 6 576,73)', cre: '1 000,00' },
  { text: '* Les lignes d\'opérations correspondant à des frais commencent par une étoile' }
]);
var p3 = page(3, [
  { text: 'SOLDE PRECEDENT AU 30/04/19', cre: '1 000,00' },
  { text: 'Prélèvements' },
  { date: '30/05', text: 'PRLV EDF', deb: '1 050,00' },
  { text: 'NOUVEAU SOLDE DEBITEUR AU 31/05/19', deb: '50,00' }
], 'au 31/05/2019 - N° 3');

test('détection du type', function () {
  assert.ok(ce.detect([p1, p2]) > 0);
  assert.strictEqual(registry.pick([p1, p2]).parser.id, 'caisse-epargne');
  assert.strictEqual(registry.pick([{ num: 1, lines: [{ text: 'Bonjour', segs: [] }] }]), null);
});

var r = ce.parse([p1, p2, p3]);

test('relevés, débits / crédits et détails', function () {
  assert.strictEqual(r.statements.length, 2);
  assert.strictEqual(r.operations.length, 6);
  var vir = r.operations[0];
  assert.strictEqual(vir.date, '2019-04-18');
  assert.strictEqual(vir.credit, 100000);
  assert.strictEqual(vir.debit, null);
  assert.strictEqual(vir.section, 'Virements reçus');
  assert.deepStrictEqual(vir.details, ['-Réf. donneur d\'ordre :', 'Bpce Financement']);
  var cot = r.operations[1];
  assert.ok(cot.frais);
  assert.strictEqual(cot.label, 'COTIS. FORF. BOUQUET');
  assert.strictEqual(cot.debit, 2050);
  assert.strictEqual(r.operations[2].credit, 100);
  var sfr = r.operations[3];
  assert.deepStrictEqual(sfr.details, ['SFR mobile Prlvt SEPA', '-Réf. du mandat : MANDAT-TEST-01']);
  assert.strictEqual(r.operations[4].page, 2);
});

test('contrôles de soldes, rubriques et continuité', function () {
  var a = r.statements[0].accounts[0];
  assert.strictEqual(a.opening, 10000);
  assert.strictEqual(a.closing, 100000);
  assert.ok(a.ok, 'solde relevé 2');
  var b = r.statements[1].accounts[0];
  assert.strictEqual(b.closing, -5000);
  assert.ok(b.ok, 'solde débiteur relevé 3');
  r.checks.forEach(function (c) { assert.ok(c.ok, c.message); });
  assert.ok(r.checks.some(function (c) { return c.type === 'rubrique'; }));
  assert.ok(r.checks.some(function (c) { return c.type === 'continuite'; }));
  assert.deepStrictEqual(r.warnings, []);
});

test('relevés dans le désordre : remis dans l\'ordre chronologique', function () {
  var rr = ce.parse([p3, p1, p2]);
  assert.deepStrictEqual(rr.statements.map(function (s) { return s.number; }), [2, 3]);
  assert.deepStrictEqual(rr.operations.map(function (o) { return o.statement; }), [2, 2, 2, 2, 2, 3]);
  assert.deepStrictEqual(rr.operations.map(function (o) { return o.id; }), [0, 1, 2, 3, 4, 5]);
  rr.checks.forEach(function (c) { assert.ok(c.ok, c.message); });
  assert.strictEqual(rr.checks[0].statement, 2);
});

test('alertes rattachées à leur relevé et leur page', function () {
  var bad = page(4, [{ text: 'SOLDE PRECEDENT AU 31/05/19', deb: '50,00' }, { date: '10/06', text: 'PRLV SANS MONTANT' },
    { text: 'NOUVEAU SOLDE DEBITEUR AU 30/06/19', deb: '50,00' }], 'au 30/06/2019 - N° 4');
  var rr = ce.parse([p1, p2, p3, bad]);
  assert.strictEqual(rr.warningItems.length, 1);
  assert.strictEqual(rr.warningItems[0].statement, 4);
  assert.strictEqual(rr.warningItems[0].page, 4);
  assert.strictEqual(rr.warnings[0], rr.warningItems[0].message);
});

test('un solde faux est signalé', function () {
  var bad = page(2, [
    { text: 'SOLDE PRECEDENT AU 31/03/19', cre: '100,00' },
    { date: '18/04', text: 'VIR', cre: '10,00' },
    { text: 'NOUVEAU SOLDE CREDITEUR AU 30/04/19', cre: '999,00' }
  ]);
  var rr = ce.parse([bad]);
  assert.ok(!rr.statements[0].accounts[0].ok);
});

test('année des opérations de décembre sur un relevé de janvier', function () {
  var jan = page(1, [
    { text: 'SOLDE PRECEDENT AU 31/12/19', cre: '0,00' },
    { date: '31/12', text: 'CB TEST', deb: '1,00' },
    { date: '02/01', text: 'CB TEST2', deb: '1,00' },
    { text: 'NOUVEAU SOLDE DEBITEUR AU 31/01/20', deb: '2,00' }
  ], 'au 31/01/2020 - N° 11');
  var rr = ce.parse([jan]);
  assert.strictEqual(rr.operations[0].date, '2019-12-31');
  assert.strictEqual(rr.operations[1].date, '2020-01-02');
  assert.ok(rr.statements[0].accounts[0].ok);
});

test('export CSV complet', function () {
  var out = csv.build('complet', r.operations);
  var lines = out.replace(/^﻿/, '').trim().split('\r\n');
  assert.strictEqual(lines.length, 7);
  assert.ok(/^Relevé n°;/.test(lines[0]));
  // trié par date : 04/04 PRLV SFR d'abord
  assert.ok(lines[1].indexOf(';04/04/2019;;PRLV SFR;SFR;') > 0, lines[1]);
  assert.ok(/;37,00;;-37,00$/.test(lines[1]), lines[1]);
});

test('tiers déduit du libellé', function () {
  assert.strictEqual(csv.payeeOf('CB TOTAL FACT 190519'), 'TOTAL');
  assert.strictEqual(csv.payeeOf('PRLV SFR'), 'SFR');
  assert.strictEqual(csv.payeeOf('VIR SEPA DRFIP ILE DE FRANCE ET'), 'DRFIP ILE DE FRANCE ET');
  assert.strictEqual(csv.payeeOf('RET.CHEQUE DE BANQUE CHQ BQ'), '');
});

/* Reprise fidèle de la lecture CSV de MonCompte (index.html : parseCSV, parseAmount,
 * parseDate, guessCol, onFile, impParse) pour vérifier que l'export est lu sans réglage. */
function monCompteImport(text) {
  text = text.replace(/^﻿/, '');
  var first = text.split(/\r?\n/).find(function (l) { return l.trim(); }) || '';
  var sep = [';', '\t', ','].map(function (x) { return [x, first.split(x).length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
  var rows = [], row = [], cur = '', q = false;
  for (var i = 0; i < text.length; i++) {
    var c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row);
  function parseAmount(s) {
    if (s == null) return NaN; s = String(s).replace(/[€\s ]/g, ''); if (s === '') return NaN;
    var neg = /^\(.*\)$/.test(s) || /\d-$/.test(s); s = s.replace(/[()]/g, '').replace(/-$/, '');
    if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) { if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, ''); }
    else if (s.indexOf(',') >= 0) s = s.replace(',', '.');
    var v = parseFloat(s); if (isNaN(v)) return NaN; return neg ? -Math.abs(v) : v;
  }
  function parseDate(s) {
    s = String(s || '').trim(); var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (m) { var y = m[3]; if (y.length === 2) y = '20' + y; return y + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
    return null;
  }
  function guessCol(h, re) { return h.findIndex(function (x) { return re.test(x); }); }
  var max = Math.max.apply(null, rows.slice(0, 10).map(function (x) { return x.length; }));
  var hi = rows.findIndex(function (x) { return x.length === max; });
  var header = rows[hi].map(function (x) { return x.trim(); });
  var data = rows.slice(hi + 1).filter(function (x) { return x.length >= Math.min(3, max); });
  var d = guessCol(header, /date/i), l = guessCol(header, /libell|label|descr|d[ée]tail|objet|intitul/i);
  var a = guessCol(header, /montant|amount|somme/i), db = guessCol(header, /d[ée]bit/i), cr = guessCol(header, /cr[ée]dit/i);
  var py = guessCol(header, /tiers|b[ée]n[ée]ficiaire|payee|commer[cç]ant|marchand|merchant|contrepartie|[ée]metteur|nom/i); if (py === l || py === d) py = -1;
  var mode = (a < 0 && db >= 0 && cr >= 0) ? 'split' : 'single';
  var ok = [], bad = 0;
  data.forEach(function (x) {
    var date = parseDate(x[d]); var label = String(x[l] == null ? '' : x[l]).trim();
    var amt = mode === 'single' ? parseAmount(x[a]) : NaN;
    if (!date || isNaN(amt) || amt === 0) { bad++; return; }
    ok.push({ date: date, label: label, payee: py >= 0 ? String(x[py] || '').trim() : '', amount: Math.round(amt * 100) / 100 });
  });
  return { sep: sep, header: header, map: { date: d, label: l, payee: py, amount: a, mode: mode }, ok: ok, bad: bad };
}

test('export MonCompte lu sans réglage par l\'import de MonCompte', function () {
  var ops = r.operations.concat([{
    id: 99, statement: 9, statementDate: '2019-06-30', account: 'X', date: '2019-06-04', purchaseDate: '2019-05-19',
    label: 'CB CAFE "LE ; BON" FACT 190519', details: [], section: '', frais: false, debit: 1300, credit: null
  }, {
    id: 100, statement: 1, statementDate: '2019-03-31', account: 'X', date: '2019-03-15', purchaseDate: null,
    label: 'OUVERTURE ESPECES', details: [], section: '', frais: false, debit: null, credit: 0
  }]);
  var text = csv.build('moncompte', ops);
  assert.ok(/^﻿Date;Libellé;Tiers;Montant;Relevé\r\n/.test(text));
  assert.ok(text.indexOf(';n° 9 du 30/06/2019\r\n') > 0, 'colonne Relevé');
  var imp = monCompteImport(text);
  assert.strictEqual(imp.sep, ';');
  assert.deepStrictEqual(imp.map, { date: 0, label: 1, payee: 2, amount: 3, mode: 'single' });
  assert.strictEqual(imp.ok.length, 7);
  assert.strictEqual(imp.bad, 1); // la ligne à 0,00
  var sum = imp.ok.reduce(function (t, x) { return t + Math.round(x.amount * 100); }, 0);
  var expected = ops.reduce(function (t, o) { return t + (o.credit || 0) - (o.debit || 0); }, 0);
  assert.strictEqual(sum, expected);
  var vir = imp.ok.filter(function (x) { return x.label === 'VIR SEPA EMPLOYEUR'; })[0];
  assert.deepStrictEqual(vir, { date: '2019-04-18', label: 'VIR SEPA EMPLOYEUR', payee: 'EMPLOYEUR', amount: 1000 });
  var cafe = imp.ok.filter(function (x) { return x.payee === 'CAFE "LE ; BON"'; })[0];
  assert.strictEqual(cafe.date, '2019-06-04');
  assert.strictEqual(cafe.amount, -13);
  var achat = monCompteImport(csv.build('moncompte', ops, { cardDate: 'achat' }));
  assert.strictEqual(achat.ok.filter(function (x) { return x.amount === -13; })[0].date, '2019-05-19');
});

test('export MonCompte en 2 fichiers : courant / carte à débit différé', function () {
  var ops = r.operations.concat([
    { id: 99, statement: 9, statementDate: '2019-06-30', account: 'X', date: '2019-06-04', purchaseDate: '2019-05-19',
      label: 'CB TOTAL FACT 190519', details: [], section: 'Paiements différés carte bancaire N° 2103', frais: false, debit: 7622, credit: null },
    { id: 100, statement: 9, statementDate: '2019-06-30', account: 'X', date: '2019-06-26', purchaseDate: null,
      label: 'RETRAIT DAB 25-06', details: [], section: 'Retraits carte bancaire N° 2103', frais: false, debit: 10000, credit: null }
  ]);
  var sp = csv.buildMonCompteSplit(ops);
  assert.strictEqual(sp.carte.count, 1);
  assert.strictEqual(sp.courant.count, ops.length - 1);
  var carte = monCompteImport(sp.carte.text);
  assert.deepStrictEqual(carte.ok, [{ date: '2019-05-19', label: 'CB TOTAL FACT 190519', payee: 'TOTAL', amount: -76.22 }]);
  var courant = monCompteImport(sp.courant.text);
  assert.ok(courant.ok.every(function (x) { return !/FACT/.test(x.label); }));
  assert.ok(courant.ok.some(function (x) { return /RETRAIT DAB/.test(x.label); }));
  assert.strictEqual(csv.buildMonCompteSplit(r.operations).carte.text, null);
});

test('fichier relevés pour MonCompte (soldes des relevés concernés)', function () {
  var txt = csv.toReleves(r.statements, r.operations.slice(0, 1));
  var lines = txt.replace(/^﻿/, '').trim().split('\r\n');
  assert.strictEqual(lines[0], 'Relevé;Compte;Du;Au;Solde précédent;Nouveau solde');
  assert.strictEqual(lines.length, 2, 'seul le relevé de l\'opération cochée');
  var o = r.operations[0], s = r.statements.filter(function (x) { return x.number === o.statement && x.endDate === o.statementDate; })[0];
  var a = s.accounts.filter(function (x) { return x.name === o.account; })[0];
  assert.strictEqual(lines[1].split(';')[0], csv.stmtRef(s.number, s.endDate));
  assert.strictEqual(lines[1].split(';')[5], money.fmt(a.closing, { plain: true }));
  assert.strictEqual(csv.toReleves(r.statements, []), null);
});

test('empreinte stable des écritures (marque « traitée »)', function () {
  var a = store.assignKeys(ce.parse([p1, p2, p3]).operations).map(function (o) { return o.key; });
  var b = store.assignKeys(ce.parse([p1, p2, p3]).operations).map(function (o) { return o.key; });
  assert.deepStrictEqual(a, b, 'même PDF relu = mêmes empreintes');
  assert.ok(a.every(function (k) { return /^[0-9a-f]{16}$/.test(k); }));
  assert.strictEqual(new Set(a).size, a.length, 'empreintes toutes différentes');
  // Le relevé n° 3 seul (autre PDF) garde les mêmes empreintes pour ses écritures
  var c = store.assignKeys(ce.parse([p3]).operations).map(function (o) { return o.key; });
  assert.strictEqual(c[0], a[a.length - 1]);
  // Deux écritures identiques le même jour : empreintes distinctes
  var dup = [{ account: 'C', statementDate: '2019-06-30', date: '2019-06-04', label: 'CB CAFE PASCAL FACT 290519', debit: 1300, credit: null },
             { account: 'C', statementDate: '2019-06-30', date: '2019-06-04', label: 'CB CAFE PASCAL FACT 290519', debit: 1300, credit: null }];
  store.assignKeys(dup);
  assert.notStrictEqual(dup[0].key, dup[1].key);
  // Rien en clair dans l'empreinte
  assert.ok(dup[0].key.indexOf('CAFE') < 0);
});

test('choix des colonnes exportées', function () {
  // Complet : seulement Date, Libellé, Montant (ordre fixe, quel que soit l'ordre demandé)
  var out = csv.build('complet', r.operations, { columns: ['amount', 'label', 'date'] });
  var lines = out.replace(/^\ufeff/, '').trim().split('\r\n');
  assert.strictEqual(lines[0], 'Date;Libellé;Montant');
  assert.strictEqual(lines[1], '04/04/2019;PRLV SFR;-37,00');
  // MonCompte : Date et Montant restent obligatoires, import toujours accepté
  var mc = csv.build('moncompte', r.operations, { columns: ['label'] });
  assert.ok(/^\ufeffDate;Libellé;Montant\r\n/.test(mc), mc.slice(0, 40));
  var imp = monCompteImport(mc);
  assert.strictEqual(imp.ok.length, r.operations.filter(function (o) { return (o.credit || 0) - (o.debit || 0); }).length);
  // Liste vide (complet) : toutes les colonnes plutôt qu'un fichier vide
  assert.strictEqual(csv.pickColumns('complet', []).length, csv.HEADER.length);
  // Sans choix : comme avant
  assert.strictEqual(csv.build('moncompte', r.operations), csv.build('moncompte', r.operations, { columns: ['date', 'label', 'payee', 'amount', 'statement'] }));
  var sp = csv.buildMonCompteSplit(r.operations, ['date', 'amount']);
  assert.ok(/^\ufeffDate;Montant\r\n/.test(sp.courant.text));
});

test('version identique dans js/version.js et sw.js', function () {
  var v1 = fs.readFileSync(path.join(__dirname, '..', 'js', 'version.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
  var v2 = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8').match(/VERSION = '([^']+)'/)[1];
  assert.strictEqual(v1, v2);
});

console.log(passed + ' tests réussis');
