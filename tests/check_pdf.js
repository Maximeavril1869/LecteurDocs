/*
 * Vérifie un vrai PDF en local (jamais commité) :
 *   node tests/check_pdf.js chemin/vers/releve.pdf [--ops]
 * Nécessite pdfjs-dist@3.11.174 (npm install --no-save pdfjs-dist@3.11.174)
 * ou utilise la copie embarquée vendor/pdfjs.
 */
'use strict';
var fs = require('fs');
var path = require('path');
var pdfjs;
try { pdfjs = require('pdfjs-dist/legacy/build/pdf.js'); }
catch (e) { pdfjs = require(path.join(__dirname, '..', 'vendor', 'pdfjs', 'pdf.min.js')); }
var pdfText = require('../js/pdf-text.js');
var registry = require('../js/parsers/index.js');
var money = require('../js/money.js');

var file = process.argv[2];
if (!file) { console.error('Usage : node tests/check_pdf.js fichier.pdf [--ops]'); process.exit(2); }
pdfText.extractPages(pdfjs, new Uint8Array(fs.readFileSync(file))).then(function (pages) {
  var pick = registry.pick(pages);
  console.log('Parseur :', pick ? pick.parser.id + ' (score ' + pick.score.toFixed(2) + ')' : 'aucun');
  if (!pick) process.exit(1);
  var r = pick.parser.parse(pages);
  console.log(r.statements.length + ' relevé(s), ' + r.operations.length + ' opérations');
  if (process.argv.indexOf('--ops') > 0) r.operations.forEach(function (o) {
    console.log(o.statement, o.date, (o.frais ? '*' : ' '), o.label.padEnd(45).slice(0, 45), money.fmt(o.debit).padStart(10), money.fmt(o.credit).padStart(10), '|', o.section, '|', o.details.join(' / ').slice(0, 60));
  });
  var bad = 0;
  r.checks.forEach(function (c) { if (!c.ok) bad++; console.log(c.ok ? 'OK ' : 'KO ', c.message); });
  r.warnings.forEach(function (w) { console.log('ALERTE', w); });
  process.exit(bad ? 1 : 0);
}).catch(function (e) { console.error(e); process.exit(1); });
