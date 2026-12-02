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

## 2026-11-30 — v1.1.0 : export MonCompte et sélection des écritures
**Demande** : l'export doit correspondre à l'import de l'app MonCompte ; pouvoir choisir les écritures à exporter.

Réalisé :
- Lecture du code d'import de MonCompte (`index.html` : `parseCSV`, `parseAmount`, `parseDate`, `guessCol`, `onFile`, `impParse`, `doImport`).
- Défaut trouvé dans la v1.0.0 : MonCompte prend la première colonne contenant « date », soit « Date du relevé » au lieu de la date de l'opération. Corrigé.
- Nouveau format par défaut « MonCompte » : `Date;Libellé;Tiers;Montant`, montant signé, tri par date ; format « complet » conservé (avec date d'achat et tiers).
- Parseur : date d'achat `purchaseDate` des paiements carte (`FACT jjmmaa`), identifiant `id` par opération.
- Sélection : case par ligne (ou toucher la ligne), case d'en-tête, Tout cocher / Tout décocher (lignes affichées), filtres rubrique, sens (débits, crédits, frais, carte) et « cochées seulement », compteur et solde des lignes cochées.
- Option d'export « Paiements carte : date d'achat (FACT) ».
- Tests : 11 tests OK, dont une reprise fidèle de la lecture CSV de MonCompte ; essai réel dans MonCompte (navigateur, iPhone émulé) : colonnes reconnues sans réglage, 128 lignes importées, 0 ignorée ; exemple réel toujours 608 opérations, 36 contrôles OK.
- Service worker `lecteurdocs-1.1.0`.

Question posée : dans MonCompte, Maxime suit-il ses paiements CB dans un compte « carte à débit différé » ? Si oui, il ne faut pas importer les lignes CB dans le compte courant (double comptage avec le prélèvement mensuel calculé par MonCompte) mais les exporter à part, avec la date d'achat, vers le compte carte.

## 2026-11-30 — v1.2.0 : export MonCompte en deux fichiers
**Réponse de Maxime** : ses paiements CB vont dans un compte « carte à débit différé » de MonCompte.

Réalisé :
- Nouveau format par défaut « MonCompte : courant + carte (2 fichiers) » : achats CB différés à la date d'achat dans `-carte.csv`, le reste dans `-courant.csv` (évite le double comptage avec le prélèvement mensuel calculé par MonCompte).
- Les formats « 1 seul fichier » et « Complet » restent disponibles.
- Texte d'aide sous le bouton : nombre de lignes de chaque fichier et compte de destination.
- Tests : 12 tests OK ; import réel dans MonCompte : courant 129 lignes (+1 à 0,00 ignorée), carte 478 lignes, aucune erreur.
- Service worker `lecteurdocs-1.2.0`.

Remarque : un remboursement « CB CASTORAMA » (relevé n° 8, rubrique Virements reçus, sans « FACT ») est crédité directement sur le compte courant : il reste dans le fichier courant.

## 2026-11-30 — v1.3.0 : écritures « traitées »
**Demande** : une colonne de cases à cocher pour masquer les écritures déjà traitées.

Réalisé :
- Colonne « Fait » (à droite), distincte de la case d'export (à gauche). Écriture traitée : barrée, masquée par défaut, retirée de la sélection d'export.
- Filtre « Afficher les traitées », bouton « Marquer les cochées comme traitées », bouton « Effacer les marques ».
- Mémorisation sur l'appareil (`localStorage`, `js/store.js`) : seulement une empreinte par écriture + la date du marquage. **Écart** avec la v1 (« rien n'est conservé ») : le texte d'accueil le dit désormais.
- Identifiant stable : empreinte de compte, date d'arrêté du relevé, date, libellé, débit, crédit et rang (doublons du même jour).
- iPhone : Débit et Crédit fusionnés en une colonne « Montant » signée pour que le tableau tienne en largeur (iPad inchangé).
- Tests : 13 tests OK ; navigateur (iPhone émulé) : marquage, masquage, persistance après rechargement de l'app et du PDF, démarquage, effacement ; aucune erreur.
- Service worker `lecteurdocs-1.3.0` (ajout de `js/store.js`).

## 2026-11-30 — v1.4.0 : tri des colonnes
**Demande** : pouvoir trier les colonnes du tableau des écritures.

Réalisé :
- En-têtes Date, Libellé, Débit, Crédit, Montant (iPhone) et Fait triables : croissant ▲, décroissant ▼, puis ordre du relevé ; bouton « Ordre du relevé ».
- Compatible avec les filtres, la sélection d'export et la colonne « Fait » (tri appliqué après filtrage, sans effet sur les cases).
- Pendant un tri : plus d'intertitres de rubrique, étiquette « relevé n » et date avec l'année sur chaque ligne.
- Export inchangé : toujours dans l'ordre chronologique.
- Vérifié dans le navigateur (iPhone émulé et iPad 834 px) : tri croissant / décroissant / retour, tri sur « Fait » avec filtre « Frais », tableau sans débordement ; 13 tests OK ; aucune erreur.
- Service worker `lecteurdocs-1.4.0`.

## 2026-11-30 — v1.5.0 : contrôles de cohérence dans l'ordre
**Demande** : 36 contrôles en échec ; les avoir dans l'ordre pour vérifier les erreurs à la suite.

Réalisé :
- Relevés remis dans l'ordre chronologique par le parseur (le PDF peut les mélanger) ; opérations et contrôle de continuité suivent cet ordre.
- Liste des contrôles groupée par relevé (intertitre « Relevé n° · mois » + nombre à vérifier), puis continuité → alertes (par page) → rubriques → solde.
- Points à vérifier numérotés « 1/36, 2/36… » ; case « Échecs seulement » cochée d'office ; toucher une ligne affiche les opérations de ce relevé.
- Alertes rattachées à leur relevé et leur page (`warningItems`).
- Tests : 15 OK (2 nouveaux : relevés dans le désordre, alertes rattachées) ; navigateur (iPhone émulé) avec un PDF synthétique en désordre et en erreur : ordre, numérotation, filtre et toucher vérifiés, aucune erreur.
- Service worker `lecteurdocs-1.5.0`.
- À éclaircir : sur l'exemple réel, les 36 contrôles étaient tous OK ; 36 échecs = tous les contrôles, ce qui ressemble plus à un problème de lecture (autre PDF ou lecture sur iPhone) qu'à de vraies erreurs.

## 2026-11-30 — v1.6.0 : sections repliables
**Demande** : mettre aussi « Relevés » et « Opérations » dans des menus repliables.

Réalisé :
- « Relevés » et « Opérations » deviennent repliables comme « Contrôles de cohérence » (titres harmonisés) ; dépliées par défaut.
- L'état replié / déplié de ces deux sections est mémorisé sur l'appareil (`localStorage`, clés `lecteurdocs.replie.*`).
- Toucher un contrôle déplie « Opérations » avant de filtrer sur le relevé.
- Explication des 36 échecs signalés par Maxime : son PDF range les relevés par blocs annuels, la plupart à l'envers (34→23, 1→10, 22→11, 46→35) ; la continuité v1.4.0 comparait dans l'ordre du PDF, d'où exactement 36 échecs (33 + 3 jonctions). Corrigé par la v1.5.0 (en attente de confirmation sur son PDF).
- Idée transmise pour MonCompte (hors de ce dépôt) : rattacher les opérations à un relevé pour faciliter le contrôle.
- Tests : 15 OK ; navigateur (iPhone émulé) : repli, mémorisation après rechargement, ouverture par toucher d'un contrôle ; aucune erreur.
- Service worker `lecteurdocs-1.6.0`.

## 2026-11-30 — v1.7.0 : relevés exportés pour le rapprochement dans MonCompte
**Demande** : rattacher les opérations à un relevé dans MonCompte (pointage comme un logiciel comptable). Choix de Maxime : import depuis LecteurDocs **et** saisie manuelle dans MonCompte.

Réalisé :
- CSV MonCompte : 5e colonne « Relevé » (`n° 2 du 30/04/2019`) ; les achats CB différés portent le relevé du prélèvement.
- Nouveau fichier `…-moncompte-releves.csv` à chaque export MonCompte : n°, compte, du, au, solde précédent, nouveau solde des relevés concernés par la sélection.
- Texte d'aide sous le bouton d'export.
- 16 tests OK (1 nouveau : fichier relevés ; en-tête à 5 colonnes toujours lu sans réglage par l'import MonCompte).
- Service worker `lecteurdocs-1.7.0`.

## 2026-11-30 — v1.8.0 : tout marquer / tout démarquer « Fait »
**Demande** : tout cocher et tout décocher pour la colonne « Fait ».

Réalisé :
- Boutons « Tout marquer « Fait » » et « Tout démarquer « Fait » » au-dessus du tableau des opérations.
- Ils agissent sur les lignes des filtres en cours (relevé, rubrique, sens, recherche, cochées seulement). « Tout démarquer » touche aussi les traitées masquées, sinon il ne servirait à rien quand « Afficher les traitées » est décoché.
- Marquer garde la date de marquage déjà enregistrée ; une écriture démarquée revient dans la sélection d'export (même règle que la case de ligne).
- Boutons grisés quand il n'y a rien à faire.
- Tests : 16 OK ; navigateur (iPhone émulé) : marquer / démarquer filtré par relevé, avec traitées masquées ; aucune erreur.
- Service worker `lecteurdocs-1.8.0`.

## 2026-12-02 — v1.9.0 : choix des colonnes exportées
**Demande** : choisir les colonnes à exporter.

Réalisé :
- Bloc « Colonnes exportées » dans Exporter : cases à cocher, tout coché par défaut, « Tout cocher » / « Le minimum », choix mémorisé sur l'appareil (`lecteurdocs.colonnes.v1`), une liste pour MonCompte et une pour Complet.
- Écart choisi : en format MonCompte, Date et Montant restent toujours exportés (indispensables à l'import MonCompte). Le fichier « relevés » garde ses 6 colonnes.
- `csv.js` : colonnes décrites dans `COLUMNS`, option `columns` ; sans choix, fichiers identiques à la v1.8.0.
- Tests : 17 OK (1 nouveau : choix des colonnes, import MonCompte toujours accepté) ; navigateur (iPhone émulé) : cases, changement de format, mémorisation après rechargement ; aucune erreur.
- Service worker `lecteurdocs-1.9.0`.
