# Carnet de bord — LecteurDocs

Journal de toutes les opérations, du plus ancien au plus récent.

## 2026-11-25 — Création du dépôt
- Dépôt `Maximeavril1869/LecteurDocs` créé par Maxime (README d'une ligne).

## 2026-11-30 — v1.0.0 : relevés Caisse d'Epargne
**Demande** : extraire les données de PDF ; phase 1 = relevés Caisse d'Epargne Auvergne et Limousin ; fiches de paye plus tard.
**Décisions de Maxime** : PDF texte (pas scanné), mise en page identique à l'exemple fourni, traitement 100 % local dans le navigateur, PWA iPhone / iPad, affichage en tableau + export CSV, fiches de paye plus tard.

Réalisé :
- Analyse de l'exemple (36 pages, 10 relevés de mars à décembre 2019, 1 compte de dépôt). Le PDF (données personnelles) n'est **pas** dans le dépôt.
- pdf.js 3.11.174 (build legacy) embarqué dans `vendor/pdfjs/`.
- `js/pdf-text.js` : reconstitution des lignes (le PDF découpe le texte caractère par caractère).
- `js/parsers/caisse-epargne.js` : relevés, comptes, rubriques, opérations multi-lignes, frais « * », débit/crédit par position de colonne, soldes.
- Contrôles : soldes, continuité, totaux de rubriques.
- Interface : import, bandeau de contrôle, tableau des relevés, opérations filtrables (relevé, recherche, détails), export CSV (partage iOS si disponible).
- PWA : manifeste, icônes, service worker (cache `lecteurdocs-1.0.0`), haut d'écran repris de Plan du jour.
- Tests : `tests/test_parser.js` (9 tests synthétiques OK) ; `tests/check_pdf.js` sur l'exemple réel : 608 opérations, 36 contrôles OK, 0 alerte ; vérification navigateur (Chromium bureau + iPhone 13 émulé) sans erreur console.

Reste à faire :
- Activer GitHub Pages (Settings › Pages › Deploy from a branch › `main` / `/ (root)`) — l'API Pages n'est pas accessible depuis la session Claude.
- Tester sur iPhone / iPad réels.
- Phase 2 : fiches de paye (attendre un exemple anonymisé).
