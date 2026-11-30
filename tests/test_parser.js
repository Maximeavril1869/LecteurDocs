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

test('export CSV', function () {
  var out = csv.operationsToCsv(r.operations);
  var lines = out.replace(/^﻿/, '').trim().split('\r\n');
  assert.strictEqual(lines.length, 7);
  assert.ok(/^Relevé n°;/.test(lines[0]));
  assert.ok(lines[1].indexOf('18/04/2019;VIR SEPA EMPLOYEUR') > 0);
  assert.ok(/;;1000,00;1000,00$/.test(lines[1]), lines[1]);
  assert.ok(/;oui;20,50;;-20,50$/.test(lines[2]), lines[2]);
});

test('version identique dans js/version.js et sw.js', function () {
  var v1 = fs.readFileSync(path.join(__dirname, '..', 'js', 'version.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
  var v2 = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8').match(/VERSION = '([^']+)'/)[1];
  assert.strictEqual(v1, v2);
});

console.log(passed + ' tests réussis');
