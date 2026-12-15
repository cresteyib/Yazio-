# YAZIO — Réplique Web Mobile & PWA Nutrition (Français)

Application web mobile-first et PWA centrée sur la nutrition en français, optimisée pour iPhone (affichage plein écran sans barre Safari une fois ajoutée à l'écran d'accueil) et centrée au format smartphone (`430 px`) sur desktop.

## Fonctionnalités principales

- **Journal alimentaire & Tableau de bord** :
  - Navigation par date (**Hier**, **Aujourd'hui**, **Demain**, ruban hebdomadaire et calendrier mensuel interactif).
  - Anneau SVG animé affichant les **calories restantes**, consommées et brûlées par le sport, ainsi que 3 barres de progression (**Glucides**, **Protéines**, **Lipides**).
  - 4 repas (**Petit-déjeuner**, **Déjeuner**, **Dîner**, **Collations**) avec cibles caloriques et macros par repas, base intégrée de 50 aliments et plats français courants + onglet **Créer un aliment**.
  - Suivi d'hydratation interactif par verres de **250 ml** et journal d'activités sportives (course, marche, musculation, vélo, natation, HIIT, yoga).
- **Outil Nutrition, Macros & Menus** :
  - Modification dynamique et colorée des objectifs en **Protéines**, **Glucides** et **Lipides** (curseurs, préréglages et saisie directe en grammes) ou calcul automatique **Mifflin-St Jeor**.
  - Répartition et optimisation des macros par repas (**Petit-déjeuner**, **Déjeuner**, **Dîner**, **Collations**) : ajustement automatique des portions existantes ou suggestions d'aliments complémentaires en 1 clic.
  - Générateur de menus personnalisés (*Équilibré*, *Haute Protéine*, *Végétarien*, *Express*) adapté aux objectifs quotidiens.
- **Scanner de codes-barres & QR codes (`html5-qrcode`)** :
  - Lecture via caméra arrière, import d'une photo de la galerie ou saisie manuelle d'un code EAN-13 via **OpenFoodFacts v2**.
- **Assistant Repas IA** :
  - Analyse par photo du plat ou description en français naturel avec décomposition éditable et ajout en 1 clic.
- **Progrès & Profil** :
  - Courbe SVG interactive du poids avec ajout de pesées, IMC et évolution totale.
  - Calculateur personnalisé **Mifflin-St Jeor** avec saisie texte fluide, navigation flottante **Apple / Liquid Glass** (`framer-motion`) et bascule **Mode Sombre Moderne** / **Thème Clair YAZIO**.

## Stack technique

- **React 19** + **TypeScript**
- **Vite 8**
- **Tailwind CSS v4** (`@tailwindcss/vite`)
- **Framer Motion** (`framer-motion`)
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
