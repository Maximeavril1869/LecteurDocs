# Architecture de LecteurDocs

PWA statique (HTML / CSS / JavaScript sans framework ni build), hébergée sur GitHub Pages, utilisable hors ligne. Tout le traitement a lieu dans le navigateur.

## Flux de données

```
PDF choisi par l'utilisateur
   │  (ArrayBuffer, jamais envoyé)
   ▼
vendor/pdfjs (pdf.js 3.11.174, lecture du texte + positions)
   ▼
js/pdf-text.js   → pages = [{ num, lines: [{ y, text, segs: [{ text, x0, x1 }] }] }]
   ▼
js/parsers/index.js  → choisit le parseur (detect() le plus élevé, ou choix manuel)
   ▼
js/parsers/<type>.js → résultat { kind, ... } (relevés, opérations, contrôles, alertes)
   ▼
js/app.js (affichage) ── js/csv.js (export CSV)
```

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Page unique, réglages iOS (haut d'écran identique à Plan du jour), CSP stricte. |
| `css/app.css` | Styles, thème clair / sombre, tableaux défilants sur iPhone. |
| `js/version.js` | `APP_VERSION` : **seul endroit** où changer la version (avec `VERSION` de `sw.js`). |
| `js/money.js` | Montants en centimes entiers (`parseCents`, `fmt`), aucun calcul en flottants. |
| `js/pdf-text.js` | Reconstitue les lignes : regroupe les fragments pdf.js par hauteur (±2,5 pt), insère les espaces (écart > 1,2 pt), découpe en blocs (écart > 6 pt). Indépendant du type de document. |
| `js/parsers/index.js` | Registre des parseurs (`list`, `pick`). |
| `js/parsers/caisse-epargne.js` | Parseur des relevés Caisse d'Epargne. |
| `js/store.js` | Écritures « traitées » : empreinte stable de chaque écriture, mémorisée dans `localStorage` (clé `lecteurdocs.traitees.v1`). |
| `js/csv.js` | Exports CSV : format **MonCompte** (par défaut) et format **complet**, colonnes décrites dans `COLUMNS` (choix des colonnes), tri par date, tiers déduit du libellé. |
| `js/app.js` | Interface : import, bandeau et liste ordonnée des contrôles, boutons « Tout marquer / démarquer Fait » sur les lignes filtrées, sections repliables (`<details>` ; état de « Relevés » et « Opérations » mémorisé dans `localStorage`, clés `lecteurdocs.replie.*`), tableau des relevés, opérations filtrables et à cocher, export de la sélection. |
| `sw.js` | Service worker : cache de tous les fichiers, nettoyé à chaque nouvelle version. |
| `manifest.json`, `icons/` | Installation sur l'écran d'accueil. |
| `vendor/pdfjs/` | pdf.js (build « legacy », Apache 2.0) embarqué pour fonctionner hors ligne. |
| `tests/test_parser.js` | Tests unitaires sur des pages synthétiques (aucune donnée réelle), dont une reprise de la lecture CSV de MonCompte. |
| `tests/check_pdf.js` | Contrôle d'un vrai PDF en local (jamais commité). |

## Contrat d'un parseur

```js
{
  id: 'caisse-epargne',              // identifiant unique
  label: "Relevé de compte …",       // libellé du menu « Type de document »
  detect: function (pages) { … },   // score 0..1 (0 = pas ce type)
  parse:  function (pages) { … }     // { kind: 'releve' | 'paie' | …, … }
}
```
Ajouter un type (ex. fiche de paye) : créer `js/parsers/fiche-paye.js`, l'inclure dans `index.html`, `sw.js` (liste FILES) et `js/parsers/index.js` (partie Node), puis ajouter un rendu pour son `kind` dans `js/app.js`.

## Parseur Caisse d'Epargne : règles

- **Relevé** : ligne « au JJ/MM/AAAA - N° n » en haut de chaque page ; un changement de date/numéro ouvre un nouveau relevé. Les pages sans tableau (mentions légales, pages vides) sont ignorées.
- **Colonnes** : sur chaque page, la ligne d'en-tête « Date / Détail des opérations / Débit / Crédit » donne la position des colonnes. Un montant (sans signe) est un **débit** ou un **crédit** selon la colonne dont le bord droit est le plus proche.
- **Compte** : ligne juste au-dessus de l'en-tête (« - COMPTE DE DEPOT - N° », « (suite) » = même compte).
- **Opération** : ligne qui commence par JJ/MM dans la colonne Date ; année déduite de la date du relevé (mois > mois du relevé ⇒ année précédente).
- **Frais** : libellé commençant par « * » (marqué `frais`, étoile retirée).
- **Rubriques** : liste connue (Opérations de dépôt, Virements reçus, Frais bancaires et cotisations, Paiements différés carte, Retraits carte, Prélèvements, Paiements chèques, Opérations diverses…) ou titre en minuscules sans chiffre ; le total annoncé (« : -31,50 ¤ », « montant prélevé le … : 300,06 ¤ ») est contrôlé.
- **Détails** : toute autre ligne sous une opération (références, mandat, provenance…), y compris en haut de la page suivante.
- **Soldes** : « SOLDE PRECEDENT » et « NOUVEAU SOLDE CREDITEUR / DEBITEUR » (débiteur = négatif).

## Contrôles

1. Par relevé et par compte : solde précédent + Σ crédits − Σ débits = nouveau solde (au centime).
2. Continuité : nouveau solde du relevé n = solde précédent du relevé n+1.
3. Rubriques avec total annoncé : |Σ opérations| = |total annoncé|.
4. Alertes : opération sans montant, montant sans date, nouveau solde illisible, aucun relevé reconnu.

Ordre (v1.5.0) : le parseur remet les relevés dans l'ordre chronologique (date d'arrêté, puis numéro), même si le PDF les mélange ; les opérations suivent (ordre stable, `id` renuméroté) et la continuité compare chaque relevé au précédent dans cet ordre. Les alertes existent en texte (`warnings`) et avec leur relevé et leur page (`warningItems`).
Affichage (`renderChecks` dans `js/app.js`) : groupé par relevé dans l'ordre chronologique, puis continuité → alertes (par page) → rubriques → solde ; points à vérifier numérotés « n/total » ; case « Échecs seulement » (cochée d'office s'il y a des échecs) ; toucher une ligne filtre les opérations sur ce relevé.

## Export vers MonCompte

Format calé sur l'import CSV de l'app MonCompte (dépôt `Maximeavril1869/MonCompte`, fonctions `parseCSV`, `onFile`, `impParse`, `doImport`) :

| Règle MonCompte | Choix de l'export |
|---|---|
| Séparateur deviné sur la 1re ligne (`;`, tabulation, `,`) | `;`, BOM UTF-8 (retiré par MonCompte) |
| En-tête = ligne la plus longue des 10 premières | une seule ligne d'en-tête, toutes les lignes ont 5 colonnes |
| Colonne prise = **première** dont le nom contient « date », « libell… », « tiers », « montant » | exactement `Date;Libellé;Tiers;Montant;Relevé` (une colonne de chaque sorte ; « Relevé » ne ressemble à aucune autre) |
| Date `JJ/MM/AAAA` ou `AAAA-MM-JJ` | `JJ/MM/AAAA` |
| Montant signé, virgule décimale | `-37,00` (dépense), `240,00` (recette), sans séparateur de milliers |
| Lignes à 0,00 ignorées | signalé sous le bouton d'export |
| Doublons = même date + montant + libellé | libellé de la banque inchangé : réimporter le même fichier n'ajoute rien |
| Tiers facultatif, mis en majuscules | déduit seulement de `CB … FACT jjmmaa`, `PRLV …`, `VIR SEPA/INST …`, `VIREMENT VERS …`, sinon vide |

Format par défaut **« MonCompte : courant + carte (2 fichiers) »** (choix de Maxime : ses achats CB vont dans un compte « carte à débit différé » de MonCompte, qui calcule lui-même le prélèvement mensuel sur le compte courant) :
- `…-moncompte-carte.csv` : achats carte à débit différé (rubrique « Paiements différés carte » ou libellé `CB … FACT jjmmaa`), datés à la **date d'achat** ;
- `…-moncompte-courant.csv` : tout le reste (prélèvements, virements, frais, retraits DAB, remboursements CB crédités directement…), à la date du relevé.
Partagés ensemble via la feuille de partage iOS, sinon deux téléchargements.

**Rapprochement par relevé (v1.7.0, pour MonCompte v75)** :
- colonne `Relevé` = `n° 2 du 30/04/2019` (numéro + date d'arrêté du relevé où l'opération est passée ; pour un achat CB différé, le relevé du prélèvement, quelle que soit la date exportée) ;
- fichier `…-moncompte-releves.csv` ajouté à l'export (formats MonCompte) : `Relevé;Compte;Du;Au;Solde précédent;Nouveau solde`, une ligne par relevé et par compte **concernés par les lignes cochées** (`csv.toReleves`). MonCompte le reconnaît à ses colonnes de solde et crée ou complète ses relevés.

Option « date d'achat » (format 1 seul fichier) : pour les lignes `CB … FACT jjmmaa`, la date exportée devient la date d'achat au lieu de la date de débit du relevé (utile pour un compte « carte à débit différé » dans MonCompte).

La sélection (cases à cocher) est en mémoire seulement ; tout est coché au chargement. Filtres : relevé, rubrique, sens (débits, crédits, frais, paiements carte), recherche, « cochées seulement ». Les boutons Tout cocher / Tout décocher agissent sur les lignes affichées.

## Choix des colonnes exportées (v1.9.0)

- Bloc repliable « Colonnes exportées » dans la carte Exporter : une case par colonne, tout coché par défaut, boutons « Tout cocher » et « Le minimum ».
- Deux listes distinctes : **MonCompte** (`Date;Libellé;Tiers;Montant;Relevé`, commune aux formats 1 et 2 fichiers) et **Complet** (13 colonnes). La liste affichée suit le format choisi.
- MonCompte : **Date et Montant obligatoires** (cases grisées), sinon l'import MonCompte rejette les lignes. Sans Libellé, MonCompte met le tiers ou « Sans libellé ». Complet : au moins une colonne.
- Ordre des colonnes toujours celui de `csv.COLUMNS`. Le fichier `…-moncompte-releves.csv` n'est pas concerné (toujours ses 6 colonnes).
- Code : `csv.COLUMNS` (id, titre, `get(o, opts)`, `required`), `csv.pickColumns(kind, ids)` ; `build(format, ops, { columns })` et `buildMonCompteSplit(ops, columns)`. Sans `columns`, sortie identique à la v1.8.0.
- Mémorisation : `localStorage`, clé `lecteurdocs.colonnes.v1` = `{ moncompte: [ids], complet: [ids] }` ; absent = toutes les colonnes.

## Tri des colonnes

- Toucher un en-tête triable (Date, Libellé, Débit, Crédit, Montant sur iPhone, Fait) : 1er toucher **croissant ▲**, 2e **décroissant ▼**, 3e retour à l'**ordre du relevé** (bouton « Ordre du relevé » aussi). Indicateur ↕ / ▲ / ▼ dans l'en-tête, `aria-sort` renseigné.
- Le tri s'applique après les filtres (`sortOps(filteredOps())`) et ne touche ni la sélection d'export ni les marques « Fait ». Tri stable : à égalité, ordre du relevé.
- Libellés comparés à la française (`Intl.Collator('fr')`, sans tenir compte des accents ni de la casse). Débit / Crédit : les lignes sans montant dans la colonne triée vont toujours à la fin. Montant = crédit − débit.
- Pendant un tri, les intertitres « Relevé n° · rubrique » disparaissent ; chaque ligne affiche son relevé en étiquette et sa date avec l'année (JJ/MM/AA).
- Le tri n'est pas mémorisé et ne change pas l'ordre des fichiers exportés (toujours chronologique).

## Écritures « traitées »

- Colonne « Fait » à droite du tableau, distincte de la case d'export à gauche. Une écriture traitée est barrée, **masquée** par défaut (filtre « Afficher les traitées ») et **retirée de la sélection d'export** ; la décocher la remet dans la sélection.
- « Marquer les cochées comme traitées » : marque d'un coup toutes les écritures cochées pour l'export (ex. juste après un import dans MonCompte). « Effacer les marques » remet tout à zéro (avec confirmation).
- Au chargement d'un PDF, toutes les écritures non traitées sont cochées pour l'export.
- **Identifiant stable** : empreinte (double FNV-1a, 16 caractères hexadécimaux) de `compte | date d'arrêté du relevé | date d'opération | libellé | débit | crédit | rang`. Le rang (1, 2…) sépare deux écritures identiques du même relevé. Relire le même PDF, ou un autre PDF qui contient le même relevé, redonne les mêmes empreintes. Limite : si la banque change le libellé ou la mise en page d'un relevé déjà traité, ses écritures seront vues comme nouvelles.
- Mémorisation : `localStorage` de Safari, propre à l'appareil et à l'adresse de l'app (pas de synchronisation iPhone ↔ iPad). Ne contient que `{ empreinte: date du marquage }`, aucun libellé ni montant.

## Confidentialité

- Aucun appel réseau pour les données (CSP `default-src 'self'`). Seul stockage : les empreintes des écritures traitées dans `localStorage` (cf. ci-dessus), plus les préférences d'affichage (sections repliées, colonnes exportées) ; le PDF et les écritures disparaissent à la fermeture.
- `.gitignore` exclut `*.pdf` et `*.csv` : aucun relevé réel ne doit entrer dans le dépôt.
- pdf.js est appelé avec `isEvalSupported: false`.
