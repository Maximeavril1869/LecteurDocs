/*
 * Parseur « Relevé de compte Caisse d'Epargne » (mise en page Auvergne et
 * Limousin, colonnes Date / Détail des opérations / Débit / Crédit).
 *
 * Entrée  : pages produites par pdf-text.js (lignes + blocs positionnés).
 * Sortie  : { kind: 'releve', statements: [...], operations: [...], warnings: [...] }
 *
 * Principe : on repère sur chaque page la ligne d'en-tête du tableau pour
 * connaître la position des colonnes Débit et Crédit. Un montant est rangé
 * en débit ou en crédit selon la colonne la plus proche de son bord droit
 * (les montants du relevé n'ont pas de signe).
 */
(function (root) {
  'use strict';

  var money = (typeof module !== 'undefined' && module.exports) ? require('../money.js') : root.LD.money;

  var STATEMENT_RE = /au (\d{2})\/(\d{2})\/(\d{4}) - N°\s*(\d+)/;
  var PAGE_RE = /Page (\d+)\s*\/\s*(\d+)/;
  var DATE_RE = /^(\d{2})\/(\d{2})$/;
  var SECTION_RES = [
    /^Op[ée]rations de d[ée]p[ôo]t/i,
    /^Virements (re[çc]us|[ée]mis)/i,
    /^Frais bancaires et cotisations/i,
    /^Paiements diff[ée]r[ée]s carte/i,
    /^Paiements carte/i,
    /^Retraits carte/i,
    /^Pr[ée]l[èe]vements/i,
    /^Op[ée]rations diverses/i,
    /^Ch[èe]ques/i,
    /^Paiements ch[èe]ques/i,
    /^Remises/i,
    /^Int[ée]r[êe]ts/i
  ];
  var SECTION_SUBLINE_RE = /^montant pr[ée]lev[ée] le/i;
  var SECTION_TOTAL_RE = /:\s*([+-]?\s?\d{1,3}(?:[  .]\d{3})*,\d{2})\s*(?:¤|€)?\s*$/;

  function isSectionLine(text, prevText) {
    for (var i = 0; i < SECTION_RES.length; i++) if (SECTION_RES[i].test(text)) return true;
    // Après « -Provenance : », « -Destinataire : »… la ligne est une valeur, pas un titre.
    if (/:\s*$/.test(prevText || '')) return false;
    // Titre de rubrique inconnu : majuscule puis minuscules, sans chiffres.
    return /^[A-ZÉÈÀ][a-zéèêàçûôîï]+( [a-zéèêàçûôîï'A-Z]+)*( :.*)?$/.test(text) && !/\d/.test(text.replace(SECTION_TOTAL_RE, '')) && text.length < 60;
  }

  function findSeg(line, re) {
    for (var i = 0; i < line.segs.length; i++) if (re.test(line.segs[i].text)) return line.segs[i];
    return null;
  }

  function detect(pages) {
    var score = 0;
    for (var p = 0; p < pages.length && p < 6; p++) {
      var lines = pages[p].lines;
      for (var i = 0; i < lines.length; i++) {
        var t = lines[i].text;
        if (/caisse-epargne\.fr|Direct Ecureuil|CAISSE D'EPARGNE/i.test(t)) score += 2;
        if (/D[ée]tail des op[ée]rations/.test(t)) score += 2;
        if (/SOLDE PRECEDENT/.test(t)) score += 2;
        if (STATEMENT_RE.test(t)) score += 1;
      }
    }
    return score >= 4 ? Math.min(1, score / 10) : 0;
  }

  function accountNameFrom(text) {
    var t = text.replace(/\(suite\)/i, '').trim();
    var m = t.match(/-\s*([A-Z][A-Z0-9 '.]+?)\s*-\s*N°/);
    if (m) return m[1].trim();
    return t.replace(/N°.*$/, '').replace(/^[A-Z]\s+/, '').trim() || 'Compte';
  }

  function isoDate(dd, mm, yyyy) { return yyyy + '-' + mm + '-' + dd; }

  function parse(pages) {
    var statements = [];
    var operations = [];
    var warnings = [];
    var warningItems = []; // mêmes alertes, avec relevé et page (pour les trier)
    function warn(stNumber, pageNum, msg) {
      warnings.push(msg);
      warningItems.push({ statement: stNumber, page: pageNum, message: msg });
    }
    var st = null;      // relevé courant
    var acc = null;     // compte courant
    var section = null; // rubrique courante
    var lastOp = null;
    var prevText = '';

    function getAccount(name) {
      for (var i = 0; i < st.accounts.length; i++) if (st.accounts[i].name === name) return st.accounts[i];
      var a = { name: name, opening: null, closing: null, debits: 0, credits: 0, count: 0, sections: [] };
      st.accounts.push(a);
      return a;
    }

    for (var p = 0; p < pages.length; p++) {
      var page = pages[p];
      var lines = page.lines;
      var cols = null;
      var inTable = false;

      // 1. Relevé auquel appartient la page
      for (var i = 0; i < lines.length; i++) {
        var m = lines[i].text.match(STATEMENT_RE);
        if (!m) continue;
        var key = m[3] + m[2] + m[1] + '#' + m[4];
        if (!st || st.key !== key) {
          st = {
            key: key, number: parseInt(m[4], 10),
            endDate: isoDate(m[1], m[2], m[3]), endYear: parseInt(m[3], 10), endMonth: parseInt(m[2], 10),
            startDate: null, pages: [], accounts: []
          };
          statements.push(st);
          acc = null; section = null; lastOp = null;
        }
        var pm = lines[i].text.match(PAGE_RE);
        st.pages.push(page.num + (pm ? ' (' + pm[1] + '/' + pm[2] + ')' : ''));
        break;
      }
      if (!st) continue; // page avant tout relevé reconnu

      // 2. Lignes du tableau
      for (var l = 0; l < lines.length; l++) {
        var line = lines[l];
        var text = line.text;
        if (l > 0) prevText = lines[l - 1].text;

        var dSeg = findSeg(line, /^Date$/);
        var debSeg = findSeg(line, /^D[ée]bit$/);
        var creSeg = findSeg(line, /^Cr[ée]dit$/);
        if (dSeg && debSeg && creSeg) {
          var detSeg = findSeg(line, /^D[ée]tail/);
          cols = {
            dateX0: dSeg.x0,
            labelX0: detSeg ? detSeg.x0 : dSeg.x1 + 8,
            debitX1: debSeg.x1,
            creditX1: creSeg.x1
          };
          // Nom du compte : ligne juste au-dessus de l'en-tête
          var name = 'Compte';
          for (var b = l - 1; b >= 0 && b >= l - 2; b--) {
            if (lines[b].y - line.y > 30) break;
            if (/N°|COMPTE|LIVRET/i.test(lines[b].text)) { name = accountNameFrom(lines[b].text); break; }
          }
          acc = getAccount(name);
          inTable = true;
          continue;
        }
        if (!inTable || !cols) continue;

        // Codes de page en bas à droite, hors colonnes
        if (line.segs[0].x0 > cols.creditX1 + 5) continue;
        if (/^\* Les lignes d'op/.test(text)) { inTable = false; continue; }

        // Montant : dernier bloc numérique aligné sur une colonne Débit/Crédit
        var amtSeg = null;
        var last = line.segs[line.segs.length - 1];
        if (money.isAmount(last.text) && last.x1 > cols.debitX1 - 35) amtSeg = last;
        var amount = null, isDebit = false;
        if (amtSeg) {
          amount = money.parseCents(amtSeg.text);
          isDebit = Math.abs(amtSeg.x1 - cols.debitX1) < Math.abs(amtSeg.x1 - cols.creditX1);
        }

        if (/SOLDE PRECEDENT/.test(text)) {
          if (amtSeg) acc.opening = isDebit ? -amount : amount;
          var sp = text.match(/AU (\d{2})\/(\d{2})\/(\d{2})/);
          if (sp && !st.startDate) st.startDate = isoDate(sp[1], sp[2], '20' + sp[3]);
          section = null; lastOp = null;
          continue;
        }
        if (/NOUVEAU SOLDE/.test(text)) {
          if (amtSeg) {
            var neg = /DEBITEUR/.test(text) || isDebit;
            acc.closing = neg ? -Math.abs(amount) : amount;
          } else warn(st.number, page.num, 'Relevé n° ' + st.number + ' : nouveau solde illisible (page ' + page.num + ').');
          inTable = false; section = null; lastOp = null;
          continue;
        }

        var first = line.segs[0];
        var dm = DATE_RE.exec(first.text);
        var isDateCol = dm && first.x1 <= cols.labelX0 + 2;

        if (isDateCol) {
          var labelSegs = line.segs.slice(1, amtSeg ? line.segs.length - 1 : line.segs.length);
          var label = labelSegs.map(function (s) { return s.text; }).join(' ').trim();
          var frais = /^\*/.test(label);
          label = label.replace(/^\*\s*/, '');
          var month = parseInt(dm[2], 10);
          var year = month > st.endMonth ? st.endYear - 1 : st.endYear;
          // Paiement carte : « CB … FACT JJMMAA » = date d'achat
          var fm = label.match(/\bFACT (\d{2})(\d{2})(\d{2})\b/);
          var op = {
            id: operations.length,
            statement: st.number,
            statementDate: st.endDate,
            account: acc.name,
            date: isoDate(dm[1], dm[2], String(year)),
            purchaseDate: fm ? isoDate(fm[1], fm[2], '20' + fm[3]) : null,
            label: label,
            details: [],
            section: section ? section.title : '',
            frais: frais,
            debit: amtSeg && isDebit ? amount : null,
            credit: amtSeg && !isDebit ? amount : null,
            page: page.num
          };
          if (!amtSeg) warn(st.number, page.num, 'Relevé n° ' + st.number + ', ' + first.text + ' « ' + label + ' » : montant introuvable (page ' + page.num + ').');
          operations.push(op);
          lastOp = op;
          if (op.debit !== null) acc.debits += op.debit;
          if (op.credit !== null) acc.credits += op.credit;
          acc.count++;
          if (section) section.net += (op.credit || 0) - (op.debit || 0);
          continue;
        }

        if (amtSeg) {
          warn(st.number, page.num, 'Relevé n° ' + st.number + ' : montant sans date ignoré « ' + text + ' » (page ' + page.num + ').');
          continue;
        }

        var totalM = text.match(SECTION_TOTAL_RE);
        if (SECTION_SUBLINE_RE.test(text)) {
          if (section && totalM) section.announced = money.parseCents(totalM[1].replace(/\s/g, ''));
          continue;
        }
        if (isSectionLine(text, prevText) && first.x0 < cols.labelX0 + 15) {
          section = {
            title: text.replace(SECTION_TOTAL_RE, '').replace(/\s*:\s*$/, '').trim(),
            announced: totalM ? money.parseCents(totalM[1].replace(/\s/g, '')) : null,
            net: 0
          };
          acc.sections.push(section);
          lastOp = null;
          continue;
        }
        if (lastOp) lastOp.details.push(text);
      }
    }

    // Ordre chronologique des relevés (date d'arrêté puis numéro), même si le PDF
    // les contient dans le désordre ; les opérations suivent (ordre stable).
    var rank = {};
    statements.map(function (S, i) { return { S: S, i: i }; }).sort(function (x, y) {
      return x.S.endDate < y.S.endDate ? -1 : x.S.endDate > y.S.endDate ? 1 : (x.S.number - y.S.number) || (x.i - y.i);
    }).forEach(function (x, i) { statements[i] = x.S; rank[x.S.key] = i; });
    var stKey = {};
    statements.forEach(function (S) { stKey[S.number + '|' + S.endDate] = S.key; });
    var opRank = function (o) { return rank[stKey[o.statement + '|' + o.statementDate]]; };
    operations.sort(function (x, y) { return (opRank(x) - opRank(y)) || (x.id - y.id); });
    operations.forEach(function (o, i) { o.id = i; });

    // 3. Contrôles (dans l'ordre des relevés : continuité, rubriques, solde)
    var checks = [];
    for (var s = 0; s < statements.length; s++) {
      var S = statements[s];
      for (var a = 0; a < S.accounts.length; a++) {
        var A = S.accounts[a];
        // Continuité avec le relevé précédent pour le même compte
        if (s > 0) {
          var prev = null;
          var P = statements[s - 1];
          for (var q = 0; q < P.accounts.length; q++) if (P.accounts[q].name === A.name) prev = P.accounts[q];
          if (prev && prev.closing !== null && A.opening !== null) {
            var okChain = prev.closing === A.opening;
            checks.push({
              type: 'continuite', statement: S.number, account: A.name, ok: okChain,
              message: 'Relevé n° ' + P.number + ' → n° ' + S.number + ' : nouveau solde ' + money.fmt(prev.closing) +
                (okChain ? ' = ' : ' ≠ ') + 'solde précédent ' + money.fmt(A.opening)
            });
          }
        }
        A.expected = A.opening === null ? null : A.opening + A.credits - A.debits;
        A.ok = A.closing !== null && A.expected === A.closing;
        checks.push({
          type: 'solde', statement: S.number, account: A.name, ok: A.ok,
          message: 'Relevé n° ' + S.number + ' (' + A.name + ') : ' +
            money.fmt(A.opening) + ' + ' + money.fmt(A.credits) + ' − ' + money.fmt(A.debits) +
            ' = ' + money.fmt(A.expected) + (A.ok ? ' = ' : ' ≠ ') + 'nouveau solde ' + money.fmt(A.closing)
        });
        for (var k = 0; k < A.sections.length; k++) {
          var sec = A.sections[k];
          if (sec.announced === null) continue;
          var okSec = Math.abs(sec.net) === Math.abs(sec.announced);
          checks.push({
            type: 'rubrique', statement: S.number, account: A.name, ok: okSec,
            message: 'Relevé n° ' + S.number + ' : rubrique « ' + sec.title + ' » annoncée ' + money.fmt(sec.announced) +
              ', calculée ' + money.fmt(sec.net)
          });
        }
      }
    }
    if (!statements.length) warn(null, null, 'Aucun relevé reconnu dans ce PDF.');

    return { kind: 'releve', statements: statements, operations: operations, checks: checks, warnings: warnings, warningItems: warningItems };
  }

  var parser = {
    id: 'caisse-epargne',
    label: "Relevé de compte Caisse d'Epargne",
    detect: detect,
    parse: parse
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = parser;
  else { root.LD = root.LD || {}; root.LD.parsers = root.LD.parsers || []; root.LD.parsers.push(parser); }
})(this);
