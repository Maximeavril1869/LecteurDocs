/* app.js — interface : import du PDF, choix du parseur, affichage, export CSV. */
(function () {
  'use strict';

  var LD = window.LD;
  var money = LD.money;
  var $ = function (id) { return document.getElementById(id); };

  var state = { result: null, fileName: '', selected: {}, done: LD.store.load(), sort: { col: '', dir: 0 } };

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
      LD.store.assignKeys(r.operations);
      state.done = LD.store.load();
      state.selected = {};
      // Coché pour l'export = tout ce qui n'est pas déjà traité
      r.operations.forEach(function (o) { if (!state.done[o.key]) state.selected[o.id] = true; });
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
    $('fChecksKo').checked = ko.length + r.warnings.length > 0;
    renderChecks();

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

    // Filtres
    var f = $('fStatement');
    f.innerHTML = '<option value="">Tous les relevés</option>' + r.statements.map(function (s) {
      return '<option value="' + esc(s.number) + '">Relevé n° ' + esc(s.number) + ' · ' + esc(monthLabel(s.endDate)) + '</option>';
    }).join('');
    var secs = [];
    r.operations.forEach(function (o) { if (o.section && secs.indexOf(o.section) < 0) secs.push(o.section); });
    $('fSection').innerHTML = '<option value="">Toutes les rubriques</option>' + secs.map(function (x) {
      return '<option>' + esc(x) + '</option>';
    }).join('');
    renderOps();
  }

  // Contrôles de cohérence : dans l'ordre des relevés (chronologique), puis pour
  // chaque relevé : continuité, alertes de lecture (par page), rubriques, solde.
  // Les points à vérifier sont numérotés ; un toucher filtre les opérations du relevé.
  var CHECK_RANK = { continuite: 0, warn: 1, rubrique: 2, solde: 3 };
  function orderedChecks(r) {
    var stRank = {};
    r.statements.forEach(function (s, i) { if (!(s.number in stRank)) stRank[s.number] = i; });
    var items = (r.warningItems || r.warnings.map(function (w) { return { statement: null, page: null, message: w }; }))
      .map(function (w) { return { type: 'warn', statement: w.statement, page: w.page || 0, ok: false, warn: true, message: w.message }; })
      .concat(r.checks.map(function (c) { return { type: c.type, statement: c.statement, page: 0, ok: c.ok, message: c.message }; }));
    items.forEach(function (it, i) { it.i = i; });
    function sr(it) { return it.statement === null || it.statement === undefined || !(it.statement in stRank) ? -1 : stRank[it.statement]; }
    return items.sort(function (a, b) {
      return (sr(a) - sr(b)) || (CHECK_RANK[a.type] - CHECK_RANK[b.type]) || (a.page - b.page) || (a.i - b.i);
    });
  }
  function renderChecks() {
    var r = state.result;
    var onlyKo = $('fChecksKo').checked;
    var items = orderedChecks(r);
    var nKo = 0, cur, html = [];
    var stByNum = {};
    r.statements.forEach(function (s) { if (!stByNum[s.number]) stByNum[s.number] = s; });
    items.forEach(function (it) {
      if (!it.ok) it.n = ++nKo;
    });
    items.forEach(function (it) {
      if (onlyKo && it.ok) return;
      var key = it.statement === null || it.statement === undefined ? '' : String(it.statement);
      if (key !== cur) {
        cur = key;
        var s = stByNum[it.statement];
        var nGroup = items.filter(function (x) { return !x.ok && String(x.statement) === key; }).length;
        html.push('<li class="grp">' + (s ? esc('Relevé n° ' + s.number + ' · ' + monthLabel(s.endDate)) : 'Général') +
          (nGroup ? ' <span class="grp-ko">' + nGroup + ' à vérifier</span>' : '') + '</li>');
      }
      html.push('<li class="' + (it.warn ? 'warn' : it.ok ? '' : 'ko') + '"' + (key ? ' data-st="' + esc(key) + '"' : '') + '>' +
        (it.ok ? '' : '<b class="nko">' + it.n + '/' + nKo + '</b> ') + esc(it.message) + '</li>');
    });
    if (!html.length) html.push('<li>Aucun contrôle en échec.</li>');
    $('checks').innerHTML = html.join('');
  }
  $('fChecksKo').addEventListener('change', function () { if (state.result) renderChecks(); });
  $('checks').addEventListener('click', function (e) {
    var li = e.target.closest ? e.target.closest('li[data-st]') : null;
    if (!li) return;
    $('opsBox').open = true;
    $('fStatement').value = li.getAttribute('data-st');
    renderOps();
    $('fStatement').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Sections repliables : l'état replié / déplié de « Relevés » et « Opérations » est mémorisé sur l'appareil.
  ['statementsBox', 'opsBox'].forEach(function (id) {
    var k = 'lecteurdocs.replie.' + id;
    try { if (localStorage.getItem(k) === '1') $(id).open = false; } catch (e) { /* stockage indisponible */ }
    $(id).addEventListener('toggle', function () {
      try { localStorage.setItem(k, $(id).open ? '0' : '1'); } catch (e) { /* stockage indisponible */ }
    });
  });

  function filteredOps(ignoreDone) {
    var r = state.result;
    var n = $('fStatement').value;
    var sec = $('fSection').value;
    var sens = $('fSens').value;
    var onlySel = $('fOnlySel').checked;
    var showDone = $('fShowDone').checked;
    var q = $('fText').value.trim().toLowerCase();
    return r.operations.filter(function (o) {
      if (n && String(o.statement) !== n) return false;
      if (sec && o.section !== sec) return false;
      if (sens === 'debit' && o.debit === null) return false;
      if (sens === 'credit' && o.credit === null) return false;
      if (sens === 'frais' && !o.frais) return false;
      if (sens === 'carte' && !/^CB /.test(o.label)) return false;
      if (onlySel && !state.selected[o.id]) return false;
      if (!showDone && !ignoreDone && state.done[o.key]) return false;
      if (q) {
        var hay = (o.label + ' ' + o.details.join(' ') + ' ' + o.section).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function selectedOps() {
    return state.result.operations.filter(function (o) { return state.selected[o.id]; });
  }

  // Tri par colonne : 1er toucher croissant, 2e décroissant, 3e ordre du relevé.
  // Les montants absents (débit vide, crédit vide) sont toujours en fin de liste.
  var collator = (window.Intl && Intl.Collator) ? new Intl.Collator('fr', { sensitivity: 'base', numeric: true }) : null;
  var SORT_VALUE = {
    date: function (o) { return o.date; },
    label: function (o) { return o.label; },
    debit: function (o) { return o.debit; },
    credit: function (o) { return o.credit; },
    amount: function (o) { return (o.credit || 0) - (o.debit || 0); },
    done: function (o) { return state.done[o.key] ? 1 : 0; }
  };
  function sortOps(ops) {
    var c = state.sort.col, dir = state.sort.dir;
    if (!c || !dir) return ops;
    var get = SORT_VALUE[c];
    return ops.slice().sort(function (a, b) {
      var va = get(a), vb = get(b);
      if (va === null && vb === null) return a.id - b.id;
      if (va === null) return 1;
      if (vb === null) return -1;
      var r = typeof va === 'string' ? (collator ? collator.compare(va, vb) : (va < vb ? -1 : va > vb ? 1 : 0)) : va - vb;
      return r * dir || a.id - b.id;
    });
  }
  function updateSortHeads() {
    var ths = document.querySelectorAll('#ops th.sort');
    for (var i = 0; i < ths.length; i++) {
      var on = ths[i].getAttribute('data-sort') === state.sort.col && state.sort.dir;
      ths[i].setAttribute('aria-sort', on ? (state.sort.dir > 0 ? 'ascending' : 'descending') : 'none');
      ths[i].classList.toggle('asc', !!on && state.sort.dir > 0);
      ths[i].classList.toggle('desc', !!on && state.sort.dir < 0);
    }
    $('sortReset').hidden = !state.sort.dir;
  }
  $('ops').tHead.addEventListener('click', function (e) {
    var th = e.target.closest ? e.target.closest('th.sort') : null;
    if (!th || e.target.tagName === 'INPUT') return;
    var col = th.getAttribute('data-sort');
    if (state.sort.col !== col) state.sort = { col: col, dir: 1 };
    else state.sort.dir = state.sort.dir === 1 ? -1 : (state.sort.dir === -1 ? 0 : 1);
    if (state.result) renderOps();
  });
  $('sortReset').addEventListener('click', function () {
    state.sort = { col: '', dir: 0 };
    renderOps();
  });

  function renderOps() {
    var ops = sortOps(filteredOps());
    var grouped = !state.sort.dir;
    updateSortHeads();
    var showDet = $('fDetails').checked;
    var html = [];
    var lastKey = '';
    var deb = 0, cre = 0;
    ops.forEach(function (o) {
      var key = o.statement + '|' + o.section;
      if (grouped && key !== lastKey) {
        html.push('<tr class="sec"><td colspan="7">Relevé n° ' + esc(o.statement) + (o.section ? ' · ' + esc(o.section) : '') + '</td></tr>');
        lastKey = key;
      }
      var on = !!state.selected[o.id];
      var done = !!state.done[o.key];
      deb += o.debit || 0; cre += o.credit || 0;
      html.push('<tr data-id="' + o.id + '" class="' + (on ? '' : 'off') + (done ? ' done' : '') + '"><td class="cb"><input type="checkbox" data-id="' + o.id + '"' + (on ? ' checked' : '') +
        ' aria-label="Exporter cette ligne"></td><td class="date">' + esc(grouped ? frDate(o.date).slice(0, 5) : frDate(o.date).slice(0, 6) + frDate(o.date).slice(8)) + '</td><td class="lbl">' + esc(o.label) +
        (grouped ? '' : '<span class="tag">relevé ' + esc(o.statement) + '</span>') +
        (o.frais ? '<span class="tag">frais</span>' : '') +
        (showDet && o.details.length ? '<span class="det">' + esc(o.details.join(' · ')) + '</span>' : '') + '</td>' +
        '<td class="num deb hide-sm">' + esc(money.fmt(o.debit)) + '</td><td class="num cre hide-sm">' + esc(money.fmt(o.credit)) + '</td>' +
        '<td class="num show-sm ' + (o.debit !== null ? 'deb' : 'cre') + '">' + esc(o.debit !== null ? '-' + money.fmt(o.debit) : money.fmt(o.credit)) + '</td>' +
        '<td class="cb tr"><input type="checkbox" class="done-box"' + (done ? ' checked' : '') + ' aria-label="Écriture traitée"></td></tr>');
    });
    $('ops').tBodies[0].innerHTML = html.join('');
    $('ops').tFoot.innerHTML = '<tr><td></td><td></td><td>Total affiché (' + ops.length + ')</td><td class="num deb">' + esc(money.fmt(deb)) +
      '</td><td class="num cre">' + esc(money.fmt(cre)) + '</td><td></td></tr>';
    if (window.matchMedia && window.matchMedia('(max-width: 600px)').matches) {
      $('ops').tFoot.innerHTML = '<tr><td></td><td></td><td>Total affiché (' + ops.length + ')</td><td class="num">' +
        esc(money.fmt(cre - deb, { sign: true })) + '</td><td></td></tr>';
    }
    updateSelInfo(ops);
  }

  function updateSelInfo(ops) {
    ops = ops || filteredOps();
    var sel = selectedOps();
    var nOnShown = ops.filter(function (o) { return state.selected[o.id]; }).length;
    var head = $('selHead');
    head.checked = ops.length > 0 && nOnShown === ops.length;
    head.indeterminate = nOnShown > 0 && nOnShown < ops.length;
    var total = state.result.operations.length;
    var nDone = state.result.operations.filter(function (o) { return state.done[o.key]; }).length;
    $('count').textContent = ops.length + ' affichée(s) · ' + sel.length + ' cochée(s) sur ' + total +
      (nDone ? ' · ' + nDone + ' traitée(s)' + ($('fShowDone').checked ? '' : ' masquée(s)') : '');
    $('markDone').disabled = !sel.length;
    $('clearDone').hidden = !nDone;
    $('doneAll').disabled = !ops.some(function (o) { return !state.done[o.key]; });
    $('doneNone').disabled = !filteredOps(true).some(function (o) { return state.done[o.key]; });
    var sum = 0, zero = 0;
    sel.forEach(function (o) { var v = (o.credit || 0) - (o.debit || 0); sum += v; if (!v) zero++; });
    $('exportCsv').textContent = 'Exporter la sélection (' + sel.length + ')';
    var split = '';
    if ($('expFormat').value === 'moncompte2' && sel.length) {
      var nCarte = sel.filter(LD.csv.isDeferredCard).length;
      split = ' Fichier « courant » : ' + (sel.length - nCarte) + ' ligne(s), à importer dans le compte courant. Fichier « carte » : ' +
        nCarte + ' achat(s) CB à leur date d’achat, à importer dans le compte carte à débit différé (MonCompte calcule lui-même le prélèvement mensuel).';
    }
    if ($('expFormat').value !== 'complet' && sel.length) {
      split += ' Fichier « relevés » : soldes des relevés concernés, à importer dans le compte courant pour le rapprochement (MonCompte v75 ou plus).';
    }
    $('exportCsv').disabled = !sel.length;
    $('expHint').textContent = sel.length
      ? 'Solde des lignes cochées : ' + money.fmt(sum, { sign: true }) + ' €.' +
        (zero && $('expFormat').value !== 'complet' ? ' ' + zero + ' ligne(s) à 0,00 seront ignorées par MonCompte.' : '')
      + split : 'Coche au moins une ligne.';
  }

  function setSelected(ops, on) {
    ops.forEach(function (o) { if (on) state.selected[o.id] = true; else delete state.selected[o.id]; });
    renderOps();
  }

  ['fStatement', 'fSection', 'fSens', 'fDetails', 'fOnlySel', 'fShowDone'].forEach(function (id) { $(id).addEventListener('change', renderOps); });
  $('fText').addEventListener('input', renderOps);
  $('selAll').addEventListener('click', function () { setSelected(filteredOps(), true); });
  $('selNone').addEventListener('click', function () { setSelected(filteredOps(), false); });
  $('selHead').addEventListener('change', function (e) { setSelected(filteredOps(), e.target.checked); });

  // « Traitée » : mémorisé sur l'appareil ; une écriture traitée sort de la sélection d'export.
  function setDone(ops, on) {
    var today = new Date().toISOString().slice(0, 10);
    ops.forEach(function (o) {
      if (on) { state.done[o.key] = today; delete state.selected[o.id]; }
      else { delete state.done[o.key]; state.selected[o.id] = true; }
    });
    if (!LD.store.save(state.done)) status('Attention : ce navigateur ne permet pas de mémoriser les écritures traitées.');
    renderOps();
  }

  $('markDone').addEventListener('click', function () {
    var sel = selectedOps();
    if (sel.length) setDone(sel, true);
  });
  // Colonne « Fait » : tout marquer / tout démarquer, sur les lignes des filtres en cours
  // (pour démarquer, y compris les traitées masquées).
  $('doneAll').addEventListener('click', function () {
    var ops = filteredOps().filter(function (o) { return !state.done[o.key]; });
    if (ops.length) setDone(ops, true);
  });
  $('doneNone').addEventListener('click', function () {
    var ops = filteredOps(true).filter(function (o) { return state.done[o.key]; });
    if (ops.length) setDone(ops, false);
  });
  $('clearDone').addEventListener('click', function () {
    if (!window.confirm('Effacer toutes les marques « traitée » mémorisées sur cet appareil ?')) return;
    state.done = {};
    LD.store.clear();
    state.result.operations.forEach(function (o) { state.selected[o.id] = true; });
    renderOps();
  });

  // Coche / décoche une ligne (case ou toute la ligne) ; colonne de droite = traitée
  $('ops').tBodies[0].addEventListener('click', function (e) {
    var tr = e.target.closest ? e.target.closest('tr[data-id]') : null;
    if (!tr) return;
    var id = tr.getAttribute('data-id');
    if (e.target.closest('td.tr')) {
      var op = state.result.operations[id];
      setDone([op], !state.done[op.key]);
      return;
    }
    var box = tr.querySelector('td.cb input');
    if (e.target !== box) box.checked = !box.checked;
    if (box.checked) state.selected[id] = true; else delete state.selected[id];
    tr.classList.toggle('off', !box.checked);
    if ($('fOnlySel').checked && !box.checked) renderOps(); else updateSelInfo();
  });

  function saveFiles(files) {
    // files : [{ name, text }]
    var objs = [];
    try {
      objs = files.map(function (f) { return new File([f.text], f.name, { type: 'text/csv' }); });
    } catch (e) { objs = []; }
    if (objs.length && navigator.canShare && navigator.canShare({ files: objs })) {
      navigator.share({ files: objs, title: files.map(function (f) { return f.name; }).join(', ') }).catch(function () {});
      return;
    }
    files.forEach(function (f, i) {
      setTimeout(function () {
        var url = URL.createObjectURL(new Blob([f.text], { type: 'text/csv;charset=utf-8' }));
        var a = document.createElement('a');
        a.href = url; a.download = f.name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      }, i * 400);
    });
  }

  // Choix des colonnes exportées (v1.9.0) : une liste par sorte de format
  // (« moncompte » pour les deux formats MonCompte, « complet »), mémorisée sur l'appareil.
  var COLS_KEY = 'lecteurdocs.colonnes.v1';
  var colPrefs = (function () {
    try { var o = JSON.parse(localStorage.getItem(COLS_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  })();
  function colKind() { return $('expFormat').value === 'complet' ? 'complet' : 'moncompte'; }
  function chosenColumns() { return LD.csv.pickColumns(colKind(), colPrefs[colKind()]).map(function (c) { return c.id; }); }
  function saveColPrefs() { try { localStorage.setItem(COLS_KEY, JSON.stringify(colPrefs)); } catch (e) { /* pas mémorisé */ } }

  function renderColumns() {
    var kind = colKind(), all = LD.csv.COLUMNS[kind], on = {};
    chosenColumns().forEach(function (id) { on[id] = true; });
    $('expCols').innerHTML = all.map(function (c) {
      return '<label class="check"><input type="checkbox" data-col="' + esc(c.id) + '"' + (on[c.id] ? ' checked' : '') +
        (c.required ? ' disabled' : '') + '> ' + esc(c.title) + (c.required ? ' <small>(obligatoire)</small>' : '') + '</label>';
    }).join('');
    var n = chosenColumns().length;
    $('expColsCount').textContent = '(' + n + ' sur ' + all.length + ')';
    $('expColsHint').textContent = kind === 'complet'
      ? 'Garde au moins une colonne. Le fichier « relevés » n’est pas concerné.'
      : 'Date et Montant sont indispensables à l’import MonCompte. Sans « Relevé », MonCompte ne rattache pas les lignes aux relevés. Le fichier « relevés » garde toujours ses colonnes.';
  }

  $('expCols').addEventListener('change', function (e) {
    var kind = colKind(), ids = [];
    Array.prototype.forEach.call($('expCols').querySelectorAll('input[data-col]'), function (b) { if (b.checked) ids.push(b.getAttribute('data-col')); });
    if (!LD.csv.COLUMNS[kind].some(function (c) { return c.required; }) && !ids.length) {
      e.target.checked = true; // au moins une colonne
      return;
    }
    colPrefs[kind] = ids;
    saveColPrefs();
    renderColumns();
  });
  $('expColsAll').addEventListener('click', function () {
    delete colPrefs[colKind()]; saveColPrefs(); renderColumns();
  });
  $('expColsMin').addEventListener('click', function () {
    // MonCompte : Date + Montant ; Complet : Date, Libellé, Montant
    var kind = colKind();
    colPrefs[kind] = kind === 'complet' ? ['date', 'label', 'amount'] : ['date', 'amount'];
    saveColPrefs(); renderColumns();
  });

  function syncExportOptions() {
    renderColumns();
    var two = $('expFormat').value === 'moncompte2';
    $('expCardDateBox').hidden = two; // en 2 fichiers, la carte est toujours à la date d'achat
    if (state.result) updateSelInfo();
  }
  $('expFormat').addEventListener('change', syncExportOptions);

  $('exportCsv').addEventListener('click', function () {
    if (!state.result) return;
    var ops = selectedOps();
    if (!ops.length) return;
    var format = $('expFormat').value;
    var base = (state.fileName || 'releve');
    var files = [];
    if (format === 'moncompte2') {
      var sp = LD.csv.buildMonCompteSplit(ops, chosenColumns());
      if (sp.courant.text) files.push({ name: base + '-moncompte-courant.csv', text: sp.courant.text });
      if (sp.carte.text) files.push({ name: base + '-moncompte-carte.csv', text: sp.carte.text });
    } else {
      var csv = LD.csv.build(format, ops, { cardDate: $('expCardDate').checked ? 'achat' : 'debit', columns: chosenColumns() });
      files.push({ name: base + (format === 'moncompte' ? '-moncompte' : '-complet') + '.csv', text: csv });
    }
    // Soldes des relevés concernés, pour le rapprochement dans MonCompte
    var rel = format !== 'complet' && LD.csv.toReleves(state.result.statements, ops);
    if (rel) files.push({ name: base + '-moncompte-releves.csv', text: rel });
    saveFiles(files);
  });

  syncExportOptions();

  // Hors ligne
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
})();
