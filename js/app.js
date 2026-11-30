/* app.js — interface : import du PDF, choix du parseur, affichage, export CSV. */
(function () {
  'use strict';

  var LD = window.LD;
  var money = LD.money;
  var $ = function (id) { return document.getElementById(id); };

  var state = { result: null, fileName: '' };

  $('version').textContent = 'v' + APP_VERSION;
  $('version2').textContent = APP_VERSION;

  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';
  }

  // Types de document proposés (parseurs chargés + ceux à venir)
  var sel = $('docType');
  LD.registry.list.forEach(function (p) {
    var o = document.createElement('option');
    o.value = p.id; o.textContent = p.label;
    sel.appendChild(o);
  });
  var soon = document.createElement('option');
  soon.disabled = true; soon.textContent = 'Fiche de paye (bientôt)';
  sel.appendChild(soon);

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var frDate = LD.csv.frDate;
  var MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function monthLabel(iso) { var p = iso.split('-'); return MONTHS[parseInt(p[1], 10) - 1] + ' ' + p[0]; }
  function status(t) { $('status').textContent = t; }

  $('file').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    state.fileName = f.name.replace(/\.pdf$/i, '');
    status('Lecture de « ' + f.name + ' »…');
    $('results').hidden = true;
    f.arrayBuffer().then(function (buf) {
      return LD.pdfText.extractPages(window.pdfjsLib, new Uint8Array(buf), function (i, n) {
        status('Lecture de la page ' + i + ' / ' + n + '…');
      });
    }).then(function (pages) {
      var pick = LD.registry.pick(pages, sel.value || null);
      if (!pick) {
        var hasText = pages.some(function (p) { return p.lines.length > 3; });
        status(hasText
          ? 'Type de document non reconnu. Choisis le type manuellement ou envoie un exemple pour l\'ajouter.'
          : 'Aucun texte dans ce PDF : il est sans doute scanné (image), ce qui n\'est pas pris en charge.');
        return;
      }
      var r = pick.parser.parse(pages);
      r.parserLabel = pick.parser.label;
      state.result = r;
      status(pick.parser.label + ' · ' + pages.length + ' pages lues.');
      render();
    }).catch(function (err) {
      console.error(err);
      status('Impossible de lire ce PDF : ' + (err && err.message ? err.message : err));
    });
  });

  function render() {
    var r = state.result;
    if (r.kind !== 'releve') { status('Affichage non disponible pour ce type de document.'); return; }
    $('results').hidden = false;

    // Bandeau de contrôle
    var ko = r.checks.filter(function (c) { return !c.ok; });
    var b = $('banner');
    var soldes = r.checks.filter(function (c) { return c.type === 'solde'; });
    if (!r.statements.length) {
      b.className = 'banner ko';
      b.innerHTML = 'Aucun relevé trouvé dans ce PDF.';
    } else if (ko.length || r.warnings.length) {
      b.className = 'banner ko';
      b.innerHTML = esc(ko.length + ' contrôle(s) en échec' + (r.warnings.length ? ', ' + r.warnings.length + ' alerte(s)' : '')) +
        '<small>Vérifie les lignes signalées dans « Contrôles de cohérence ».</small>';
      $('checksBox').open = true;
    } else {
      b.className = 'banner ok';
      b.innerHTML = esc('✓ Soldes cohérents sur les ' + soldes.length + ' relevé(s)') +
        '<small>' + esc(r.operations.length + ' opérations extraites · ' + r.checks.length + ' contrôles réussis') + '</small>';
      $('checksBox').open = false;
    }
    $('checks').innerHTML =
      r.warnings.map(function (w) { return '<li class="warn">' + esc(w) + '</li>'; }).join('') +
      r.checks.map(function (c) { return '<li class="' + (c.ok ? '' : 'ko') + '">' + esc(c.message) + '</li>'; }).join('');

    // Tableau des relevés
    var rows = [];
    r.statements.forEach(function (s) {
      s.accounts.forEach(function (a) {
        rows.push('<tr><td>' + esc(s.number) + '</td><td title="' +
          esc((s.startDate ? 'du ' + frDate(s.startDate) + ' ' : '') + 'au ' + frDate(s.endDate)) + '">' + esc(monthLabel(s.endDate)) +
          (s.accounts.length > 1 ? '<br><small>' + esc(a.name) + '</small>' : '') + '</td>' +
          '<td class="num">' + esc(money.fmt(a.opening)) + '</td>' +
          '<td class="num cre hide-sm">' + esc(money.fmt(a.credits)) + '</td>' +
          '<td class="num deb hide-sm">' + esc(money.fmt(a.debits)) + '</td>' +
          '<td class="num">' + esc(money.fmt(a.closing)) + '</td>' +
          '<td>' + (a.ok ? '<span class="st-ok" title="Solde cohérent">✓</span>' : '<span class="st-ko" title="Solde incohérent">✗</span>') + '</td></tr>');
      });
    });
    $('statements').tBodies[0].innerHTML = rows.join('');

    // Filtre relevé
    var f = $('fStatement');
    f.innerHTML = '<option value="">Tous les relevés</option>' + r.statements.map(function (s) {
      return '<option value="' + esc(s.number) + '">Relevé n° ' + esc(s.number) + ' · ' + esc(frDate(s.endDate)) + '</option>';
    }).join('');
    renderOps();
  }

  function filteredOps() {
    var r = state.result;
    var n = $('fStatement').value;
    var q = $('fText').value.trim().toLowerCase();
    return r.operations.filter(function (o) {
      if (n && String(o.statement) !== n) return false;
      if (q) {
        var hay = (o.label + ' ' + o.details.join(' ') + ' ' + o.section).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function renderOps() {
    var ops = filteredOps();
    var showDet = $('fDetails').checked;
    var html = [];
    var lastKey = '';
    var deb = 0, cre = 0;
    ops.forEach(function (o) {
      var key = o.statement + '|' + o.section;
      if (key !== lastKey) {
        html.push('<tr class="sec"><td colspan="4">Relevé n° ' + esc(o.statement) + (o.section ? ' · ' + esc(o.section) : '') + '</td></tr>');
        lastKey = key;
      }
      deb += o.debit || 0; cre += o.credit || 0;
      html.push('<tr><td class="date">' + esc(frDate(o.date).slice(0, 5)) + '</td><td class="lbl">' + esc(o.label) +
        (o.frais ? '<span class="tag">frais</span>' : '') +
        (showDet && o.details.length ? '<span class="det">' + esc(o.details.join(' · ')) + '</span>' : '') + '</td>' +
        '<td class="num deb">' + esc(money.fmt(o.debit)) + '</td><td class="num cre">' + esc(money.fmt(o.credit)) + '</td></tr>');
    });
    $('ops').tBodies[0].innerHTML = html.join('');
    $('ops').tFoot.innerHTML = '<tr><td></td><td>Total (' + ops.length + ')</td><td class="num deb">' + esc(money.fmt(deb)) +
      '</td><td class="num cre">' + esc(money.fmt(cre)) + '</td></tr>';
    $('count').textContent = ops.length + ' opération(s) affichée(s)';
  }

  $('fStatement').addEventListener('change', renderOps);
  $('fText').addEventListener('input', renderOps);
  $('fDetails').addEventListener('change', renderOps);

  $('exportCsv').addEventListener('click', function () {
    if (!state.result) return;
    var ops = filteredOps();
    var csv = LD.csv.operationsToCsv(ops);
    var name = (state.fileName || 'releve') + (ops.length !== state.result.operations.length ? '-filtre' : '') + '.csv';
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var file = null;
    try { file = new File([blob], name, { type: 'text/csv' }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(function () {});
      return;
    }
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  });

  // Hors ligne
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
