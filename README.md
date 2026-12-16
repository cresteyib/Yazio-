# YAZIO — Réplique Web Mobile & PWA Nutrition (Français)

Application web mobile-first et PWA centrée sur la nutrition en français, optimisée pour iPhone (affichage net sous la Dynamic Island) et centrée au format smartphone (`430 px`) sur desktop.

## Fonctionnalités principales

- **Journal alimentaire & Habitudes intelligentes** :
  - Navigation par date (**Hier**, **Aujourd'hui**, **Demain**, ruban hebdomadaire et calendrier mensuel interactif).
  - Anneau SVG animé affichant les **calories restantes**, consommées et brûlées par le sport, ainsi que 3 barres de progression (**Glucides**, **Protéines**, **Lipides**).
  - **Proposition de petit-déjeuner** basée sur l'historique des petits-déjeuners de l'utilisateur : ajout/remplacement en 1 clic ou édition des aliments et portions avant validation.
  - **Aliments fréquents & Marques** : classement automatique des aliments les plus enregistrés avec portion habituelle, et affichage discret de la marque sous chaque produit (scanné EAN ou issu de la base).
  - Suivi d'hydratation interactif par verres de **250 ml** et journal d'activités sportives.
- **Calendrier complet Calories & Macros** :
  - Grille mensuelle affichant les **calories** et la répartition **Protéines / Glucides / Lipides** de chaque jour, moyennes mensuelles, détail complet par repas et liste chronologique **Récapitulatif par jour**.
- **Dictée vocale directe (Web Speech API)** :
  - Saisie vocale continue en français avec autorisation microphone mémorisée, transcription en direct, décomposition automatique des aliments, calcul des macros et ajout en 1 clic.
- **Outil Nutrition, Macros & Menus** :
  - Modification dynamique et colorée des objectifs en **Protéines**, **Glucides** et **Lipides** (curseurs, préréglages et saisie directe en grammes) ou calcul automatique **Mifflin-St Jeor**.
  - Répartition et optimisation des macros par repas (**Petit-déjeuner**, **Déjeuner**, **Dîner**, **Collations**) et générateur de menus personnalisés.
- **Scanner de codes-barres & QR codes (`html5-qrcode`)** :
  - Caméra arrière persistante (autorisation unique par session sans redemande entre les scans), import d'une photo ou saisie manuelle d'un code EAN-13 via **OpenFoodFacts v2**.
- **Progrès, Profil & Interface Apple/Glass** :
  - Courbe SVG interactive du poids, calculateur **Mifflin-St Jeor** à champs texte fluides, dock flottant **Apple / Liquid Glass** (`framer-motion`) et bascule **Sombre Moderne** / **Clair YAZIO**.

## Déploiement continu (GitHub Pages)

Le dépôt inclut le workflow [deploy.yml](.github/workflows/deploy.yml) qui exécute `npm ci`, `npm run lint`, `npm run build` puis déploie automatiquement `./dist` sur GitHub Pages à chaque mise à jour de `main`.
