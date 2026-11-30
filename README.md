# LecteurDocs

App web (PWA) pour iPhone / iPad qui extrait les données de documents PDF, **entièrement dans le navigateur** : aucun fichier n'est envoyé sur Internet. Seules les marques « traitée » sont mémorisées sur l'appareil, sous forme d'empreintes.

Version actuelle : voir `js/version.js` (affichée dans l'en-tête de l'app).

## Ce que fait l'app (v1)
- Relevés de compte **Caisse d'Epargne** (Auvergne et Limousin), PDF texte (non scanné).
- Un PDF peut contenir plusieurs relevés mensuels.
- Affiche les relevés (solde précédent, crédits, débits, nouveau solde) et toutes les opérations (date, libellé, détails, rubrique, débit, crédit).
- Export de la sélection au format MonCompte (2 fichiers : courant + carte à débit différé), colonne « Fait » pour masquer les écritures traitées.
- Contrôle de cohérence : solde précédent + crédits − débits = nouveau solde, continuité d'un relevé à l'autre, totaux de rubriques annoncés (frais, carte à débit différé).
- Export CSV (séparateur « ; », virgule décimale, compatible Numbers / Excel).

À venir : fiches de paye (parseur à ajouter, cf. `ARCHITECTURE.md`).

## Utilisation
1. Ouvrir l'adresse GitHub Pages dans Safari : https://maximeavril1869.github.io/LecteurDocs/
2. Partager › « Sur l'écran d'accueil » pour l'installer.
3. « Choisir un PDF », puis consulter / filtrer / exporter.

## Tests
```
node tests/test_parser.js
```
Vérification sur un vrai relevé (le PDF reste sur ta machine, jamais dans le dépôt) :
```
npm install --no-save pdfjs-dist@3.11.174
node tests/check_pdf.js chemin/vers/releve.pdf --ops
```
