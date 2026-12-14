# YAZIO — Réplique Web Mobile & PWA (Français)

Application web mobile-first et PWA complète inspirée de **YAZIO** en français, optimisée pour iPhone (affichage plein écran sans barre Safari une fois ajoutée à l'écran d'accueil) et centrée au format smartphone (`430 px`) sur desktop.

## Fonctionnalités principales

- **Journal alimentaire & Tableau de bord** :
  - Navigation par date (**Hier**, **Aujourd'hui**, **Demain**, ruban hebdomadaire et calendrier mensuel interactif).
  - Anneau SVG animé affichant les **calories restantes**, consommées et brûlées par le sport, ainsi que 3 barres de progression (**Glucides**, **Protéines**, **Lipides**).
  - 4 repas (**Petit-déjeuner**, **Déjeuner**, **Dîner**, **Collations**), base intégrée de 50 aliments et plats français courants + onglet **Créer un aliment**.
  - Suivi d'hydratation interactif par verres de **250 ml** et journal d'activités sportives (course, marche, musculation, vélo, natation, HIIT, yoga).
- **Scanner de codes-barres & QR codes (`html5-qrcode`)** :
  - Lecture via caméra arrière, import d'une photo de la galerie ou saisie manuelle d'un code EAN-13.
  - Connexion en direct à l'API publique **OpenFoodFacts v2** (`world.openfoodfacts.org`) avec écran de choix de portion.
- **Assistant Repas IA** :
  - Analyse par photo du plat ou description en français naturel (ex. `300g de hachis parmentier, une salade verte et une pomme`) avec décomposition éditable et ajout en 1 clic.
- **Jeûne intermittent** :
  - Chronomètre circulaire SVG en temps réel, protocoles `16:8`, `18:6`, `20:4`, `14:10`, simulation `+2h` et suivi des phases métaboliques (*Digestion*, *Stabilisation de l'insuline*, *Combustion des graisses*, *Autophagie*).
- **Recettes saines** :
  - Catalogue filtrable (*Tout*, *Petit-déj*, *Déjeuner*, *Dîner*, *Riche en protéines*), ajustement des portions et ajout au journal en 1 clic.
- **Progrès & Profil (Mifflin-St Jeor)** :
  - Courbe SVG interactive du poids avec ajout de pesées, IMC et évolution totale.
  - Calculateur personnalisé **Mifflin-St Jeor** synchronisé en direct avec les objectifs du Journal + bascule **Mode Sombre Moderne** (`#0F131A` / `#171D27`) / **Thème Clair YAZIO**.
- **Persistance & PWA** :
  - Sauvegarde automatique dans `localStorage`, manifeste `manifest.json`, Service Worker `sw.js` et balises Apple Web App.

## Stack technique

- **React 19** + **TypeScript**
- **Vite 8**
- **Tailwind CSS v4** (`@tailwindcss/vite`)
- **Lucide React** (`lucide-react`)
- **html5-qrcode**

## Installation & Démarrage

```bash
npm install
npm run dev
```

Pour compiler le bundle de production :

```bash
npm run build
```

## Installation PWA sur iPhone

1. Ouvrez l'application dans **Safari** sur iPhone.
2. Touchez le bouton **Partager** puis sélectionnez **« Sur l'écran d'accueil »**.
3. Lancez **YAZIO** depuis votre écran d'accueil pour profiter de l'expérience plein écran sans barre Safari.
