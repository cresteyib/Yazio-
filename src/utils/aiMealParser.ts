import type {
  AiParsedIngredient,
  ExtractedNutritionItem,
  FoodItem,
  NutritionUnit,
} from '../types';
import { normalizeText } from './nutrition';

export const NUTRITION_EXTRACTION_SYSTEM_PROMPT =
  "Tu es un assistant d'extraction de données nutritionnelles. Analyse le texte fourni et extrait tous les aliments mentionnés.\n" +
  "Tu dois obligatoirement répondre en format JSON valide en suivant ce schéma exact : une liste d'objets contenant uniquement les clés 'aliment', 'quantité' (en nombre) et 'unité' (g, ml, pièce).\n" +
  "Règles strictes : n'ajoute aucun texte, aucune phrase d'introduction, juste le JSON pur";

interface SynonymMapping {
  terms: string[];
  foodId: string;
  unitGrams?: number;
  isLiquid?: boolean;
  isOil?: boolean;
  preferPiece?: boolean;
}

interface ExtraDishMapping {
  terms: string[];
  food: FoodItem;
  isLiquid?: boolean;
  isOil?: boolean;
  preferPiece?: boolean;
}

const SPOKEN_FRENCH_NUMBERS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\btrois\s+cent\s+cinquante\b/gi, replacement: '350' },
  { pattern: /\btrois\s+cents?\b/gi, replacement: '300' },
  { pattern: /\bdeux\s+cent\s+cinquante\b/gi, replacement: '250' },
  { pattern: /\bdeux\s+cent\s+vingt\b/gi, replacement: '220' },
  { pattern: /\bdeux\s+cents?\b/gi, replacement: '200' },
  { pattern: /\bcent\s+quatre[\s-]vingts?\b/gi, replacement: '180' },
  { pattern: /\bcent\s+soixante[\s-]dix\b/gi, replacement: '170' },
  { pattern: /\bcent\s+soixante\b/gi, replacement: '160' },
  { pattern: /\bcent\s+cinquante\b/gi, replacement: '150' },
  { pattern: /\bcent\s+quarante\b/gi, replacement: '140' },
  { pattern: /\bcent\s+trente\b/gi, replacement: '130' },
  { pattern: /\bcent\s+vingt[\s-]cinq\b/gi, replacement: '125' },
  { pattern: /\bcent\s+vingt\b/gi, replacement: '120' },
  { pattern: /\bcent\s+dix\b/gi, replacement: '110' },
  { pattern: /\bquatre[\s-]vingt[\s-]dix\b/gi, replacement: '90' },
  { pattern: /\bquatre[\s-]vingts?\b/gi, replacement: '80' },
  { pattern: /\bsoixante[\s-]dix\b/gi, replacement: '70' },
  { pattern: /\bsoixante\b/gi, replacement: '60' },
  { pattern: /\bcinquante\b/gi, replacement: '50' },
  { pattern: /\bquarante\b/gi, replacement: '40' },
  { pattern: /\btrente\b/gi, replacement: '30' },
  { pattern: /\bvingt[\s-]cinq\b/gi, replacement: '25' },
  { pattern: /\bvingt\b/gi, replacement: '20' },
  { pattern: /\bquinze\b/gi, replacement: '15' },
  { pattern: /\bdouze\b/gi, replacement: '12' },
  { pattern: /\bonze\b/gi, replacement: '11' },
  { pattern: /\bdix\b/gi, replacement: '10' },
  { pattern: /\bneuf\b/gi, replacement: '9' },
  { pattern: /\bhuit\b/gi, replacement: '8' },
  { pattern: /\bsept\b/gi, replacement: '7' },
  { pattern: /\bsix\b/gi, replacement: '6' },
  { pattern: /\bcinq\b/gi, replacement: '5' },
  { pattern: /\bquatre\b/gi, replacement: '4' },
  { pattern: /\btrois\b/gi, replacement: '3' },
  { pattern: /\bdeux\b/gi, replacement: '2' },
  { pattern: /\bcents?\b/gi, replacement: '100' },
];

function replaceSpokenFrenchNumbers(text: string): string {
  let out = text
    .replace(/\b(?:un|une)\s+et\s+demi(?:e)?\b/gi, '1.5')
    .replace(/(\d+)\s+et\s+demi(?:e)?\b/gi, (_, num: string) => `${Number(num) + 0.5}`);

  for (const entry of SPOKEN_FRENCH_NUMBERS) {
    out = out.replace(entry.pattern, entry.replacement);
  }

  out = out.replace(/(\d+)\s+et\s+demi(?:e)?\b/gi, (_, num: string) => `${Number(num) + 0.5}`);
  return out;
}

const SYNONYM_TO_FOOD_ID: SynonymMapping[] = [
  { terms: ['hachis parmentier', 'parmentier'], foodId: 'hachis-parmentier', unitGrams: 300 },
  { terms: ['boeuf bourguignon', 'bourguignon'], foodId: 'boeuf-bourguignon', unitGrams: 250 },
  { terms: ['blanquette de veau', 'blanquette'], foodId: 'blanquette-veau', unitGrams: 260 },
  { terms: ['quiche lorraine', 'quiche'], foodId: 'quiche-lorraine', unitGrams: 160, preferPiece: true },
  { terms: ['croque monsieur', 'croque-monsieur'], foodId: 'croque-monsieur', unitGrams: 150, preferPiece: true },
  { terms: ['salade cesar', 'caesar'], foodId: 'salade-cesar', unitGrams: 280 },
  { terms: ['salade verte', 'laitue', 'mache', 'roquette', 'salade'], foodId: 'salade-verte', unitGrams: 80 },
  { terms: ['ratatouille'], foodId: 'ratatouille', unitGrams: 220 },
  { terms: ['soupe de legumes', 'soupe', 'veloute', 'potage'], foodId: 'soupe-legumes', unitGrams: 300, isLiquid: true },
  {
    terms: ['poulet grille', 'filet de poulet', 'blanc de poulet', 'escalope de poulet', 'poulet'],
    foodId: 'poulet-grille',
    unitGrams: 150,
  },
  { terms: ['pave de saumon', 'saumon'], foodId: 'saumon-pave', unitGrams: 140 },
  {
    terms: ['oeufs brouilles', 'oeuf brouille', 'oeufs au plat', 'oeuf au plat', 'oeufs durs', 'oeuf dur', 'oeufs', 'oeuf', 'omelette'],
    foodId: 'oeuf-entier',
    unitGrams: 60,
    preferPiece: true,
  },
  { terms: ['steaks haches', 'steak hache', 'steaks', 'steak', 'steack'], foodId: 'steak-hache-5', unitGrams: 125, preferPiece: true },
  { terms: ['jambon blanc', 'tranche de jambon', 'tranches de jambon', 'jambon'], foodId: 'jambon-blanc', unitGrams: 45, preferPiece: true },
  { terms: ['thon au naturel', 'thon'], foodId: 'thon-naturel', unitGrams: 130 },
  { terms: ['dos de cabillaud', 'cabillaud', 'colin', 'poisson blanc'], foodId: 'cabillaud', unitGrams: 150 },
  { terms: ['crevettes', 'crevette', 'gambas'], foodId: 'crevettes', unitGrams: 120 },
  { terms: ['tofu ferme', 'tofu'], foodId: 'tofu-ferme', unitGrams: 125 },
  {
    terms: ['filet de dinde', 'blanc de dinde', 'escalope de dinde', 'dinde'],
    foodId: 'dinde-escalope',
    unitGrams: 140,
  },
  { terms: ['riz basmati', 'riz complet', 'riz blanc', 'riz'], foodId: 'riz-basmati', unitGrams: 180 },
  {
    terms: ['pain complet', 'pain aux cereales', 'pain de campagne', 'tranche de pain', 'tranches de pain', 'tartine', 'tartines'],
    foodId: 'pain-complet',
    unitGrams: 35,
    preferPiece: true,
  },
  { terms: ['baguette tradition', 'baguette', 'pain blanc', 'pain'], foodId: 'baguette-tradition', unitGrams: 60 },
  {
    terms: ['pates completes', 'pates blanches', 'pates', 'spaghettis', 'spaghetti', 'tagliatelles', 'coquillettes', 'penne', 'macaronis', 'macaroni'],
    foodId: 'pates-completes',
    unitGrams: 200,
  },
  { terms: ['quinoa'], foodId: 'quinoa-cuit', unitGrams: 160 },
  { terms: ['patate douce', 'patates douces'], foodId: 'patate-douce', unitGrams: 200 },
  {
    terms: ['pommes de terre', 'pomme de terre', 'puree de pommes de terre', 'puree', 'frites'],
    foodId: 'pomme-de-terre',
    unitGrams: 180,
  },
  { terms: ['lentilles vertes', 'lentilles'], foodId: 'lentilles-vertes', unitGrams: 180 },
  { terms: ['pois chiches', 'houmous'], foodId: 'pois-chiches', unitGrams: 150 },
  { terms: ['skyr nature', 'skyr'], foodId: 'skyr-nature', unitGrams: 150 },
  { terms: ['fromage blanc 0', 'fromage blanc'], foodId: 'fromage-blanc', unitGrams: 150 },
  { terms: ['yaourt grec', 'yaourt nature', 'yaourts', 'yaourt'], foodId: 'yaourt-grec', unitGrams: 125, preferPiece: true },
  { terms: ['comte', 'emmental', 'gruyere'], foodId: 'comte-aop', unitGrams: 35 },
  { terms: ['camembert', 'brie', 'fromage'], foodId: 'camembert', unitGrams: 35 },
  { terms: ['lait demi ecreme', 'lait ecreme', 'lait entier', 'lait'], foodId: 'lait-demi-ecreme', unitGrams: 250, isLiquid: true },
  { terms: ['mozzarella', 'burrata'], foodId: 'mozzarella', unitGrams: 60 },
  { terms: ['avocats', 'avocat'], foodId: 'avocat', unitGrams: 140, preferPiece: true },
  { terms: ['haricots verts', 'haricot vert'], foodId: 'haricots-verts', unitGrams: 180 },
  { terms: ['brocolis', 'brocoli'], foodId: 'brocolis', unitGrams: 180 },
  { terms: ['tomates cerises', 'tomates', 'tomate'], foodId: 'tomates-cerises', unitGrams: 120 },
  { terms: ['bananes', 'banane'], foodId: 'banane', unitGrams: 120, preferPiece: true },
  { terms: ['pommes', 'pomme'], foodId: 'pomme', unitGrams: 150, preferPiece: true },
  { terms: ['fraises', 'fraise'], foodId: 'fraises', unitGrams: 150 },
  { terms: ['myrtilles', 'myrtille'], foodId: 'myrtilles', unitGrams: 80 },
  { terms: ['flocons d avoine', 'flocons avoine', 'avoine', 'porridge', 'muesli'], foodId: 'flocons-avoine', unitGrams: 50 },
  { terms: ['croissants', 'croissant'], foodId: 'croissant-beurre', unitGrams: 55, preferPiece: true },
  { terms: ['amandes', 'amande', 'noix'], foodId: 'amandes', unitGrams: 25 },
  { terms: ['beurre de cacahuete', 'puree de cacahuete', 'puree de cacahuetes', 'cacahuete', 'peanut'], foodId: 'beurre-cacahuete', unitGrams: 20 },
  { terms: ['chocolat noir', 'chocolat'], foodId: 'chocolat-noir-70', unitGrams: 20 },
  { terms: ['miel'], foodId: 'miel-fleurs', unitGrams: 15 },
  { terms: ['huile d olive', 'huile de colza', 'huile', 'vinaigrette'], foodId: 'huile-olive', unitGrams: 10, isLiquid: true, isOil: true },
  { terms: ['beurre demi sel', 'beurre doux', 'beurre'], foodId: 'beurre-doux', unitGrams: 10 },
];

const EXTRA_GENERIC_DISHES: ExtraDishMapping[] = [
  {
    terms: ['whey', 'proteine en poudre', 'shaker proteine', 'shaker'],
    food: {
      id: 'ai-whey',
      name: 'Whey protéine en poudre',
      emoji: '🥤',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 380,
      carbsPer100g: 7,
      proteinPer100g: 78,
      fatPer100g: 4,
      defaultGrams: 30,
      portionLabel: '1 dose (30 g)',
    },
  },
  {
    terms: ['compote de pommes', 'compote de pomme', 'compote'],
    preferPiece: true,
    food: {
      id: 'ai-compote',
      name: 'Compote de pommes sans sucres ajoutés',
      emoji: '🍎',
      category: 'Fruits & Légumes',
      caloriesPer100g: 65,
      carbsPer100g: 15,
      proteinPer100g: 0.3,
      fatPer100g: 0.2,
      defaultGrams: 100,
      portionLabel: '1 gourde / pot (100 g)',
    },
  },
  {
    terms: ['jus d orange', 'jus de pomme', 'jus de fruit', 'jus de fruits', 'jus'],
    isLiquid: true,
    food: {
      id: 'ai-jus',
      name: 'Jus de fruits 100% pur jus',
      emoji: '🧃',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 45,
      carbsPer100g: 10,
      proteinPer100g: 0.7,
      fatPer100g: 0.1,
      defaultGrams: 250,
      portionLabel: '1 verre (250 ml)',
    },
  },
  {
    terms: ['eau gazeuse', 'eau minerale', 'eau', 'the vert', 'the noir', 'the', 'infusion', 'tisane'],
    isLiquid: true,
    food: {
      id: 'ai-eau-the',
      name: 'Eau / Thé sans sucre',
      emoji: '💧',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 0,
      carbsPer100g: 0,
      proteinPer100g: 0,
      fatPer100g: 0,
      defaultGrams: 250,
      portionLabel: '1 verre / tasse (250 ml)',
    },
  },
  {
    terms: ['pain de mie'],
    preferPiece: true,
    food: {
      id: 'ai-pain-mie',
      name: 'Pain de mie',
      emoji: '🍞',
      category: 'Féculents & Pains',
      caloriesPer100g: 265,
      carbsPer100g: 49,
      proteinPer100g: 8.5,
      fatPer100g: 3.8,
      defaultGrams: 35,
      portionLabel: '1 tranche (35 g)',
    },
  },
  {
    terms: ['confiture'],
    food: {
      id: 'ai-confiture',
      name: 'Confiture de fruits',
      emoji: '🍓',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 250,
      carbsPer100g: 62,
      proteinPer100g: 0.4,
      fatPer100g: 0.1,
      defaultGrams: 20,
      portionLabel: '1 cuillère à soupe (20 g)',
    },
  },
  {
    terms: ['nutella', 'pate a tartiner'],
    food: {
      id: 'ai-pate-tartiner',
      name: 'Pâte à tartiner chocolat-noisettes',
      emoji: '🍫',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 539,
      carbsPer100g: 57.5,
      proteinPer100g: 6.3,
      fatPer100g: 30.9,
      defaultGrams: 20,
      portionLabel: '1 cuillère à soupe (20 g)',
    },
  },
  {
    terms: ['courgettes', 'courgette'],
    food: {
      id: 'ai-courgette',
      name: 'Courgettes cuites / poêlées',
      emoji: '🥒',
      category: 'Fruits & Légumes',
      caloriesPer100g: 17,
      carbsPer100g: 3.1,
      proteinPer100g: 1.2,
      fatPer100g: 0.3,
      defaultGrams: 180,
      portionLabel: '1 portion (180 g)',
    },
  },
  {
    terms: ['carottes', 'carotte'],
    food: {
      id: 'ai-carotte',
      name: 'Carottes (crues ou cuites)',
      emoji: '🥕',
      category: 'Fruits & Légumes',
      caloriesPer100g: 41,
      carbsPer100g: 9.6,
      proteinPer100g: 0.9,
      fatPer100g: 0.2,
      defaultGrams: 120,
      portionLabel: '1 portion (120 g)',
    },
  },
  {
    terms: ['concombre', 'concombres'],
    food: {
      id: 'ai-concombre',
      name: 'Concombre frais',
      emoji: '🥒',
      category: 'Fruits & Légumes',
      caloriesPer100g: 15,
      carbsPer100g: 3.6,
      proteinPer100g: 0.7,
      fatPer100g: 0.1,
      defaultGrams: 150,
      portionLabel: '1/2 concombre (150 g)',
    },
  },
  {
    terms: ['epinards', 'epinard'],
    food: {
      id: 'ai-epinards',
      name: 'Épinards frais / cuits',
      emoji: '🥬',
      category: 'Fruits & Légumes',
      caloriesPer100g: 23,
      carbsPer100g: 3.6,
      proteinPer100g: 2.9,
      fatPer100g: 0.4,
      defaultGrams: 150,
      portionLabel: '1 portion (150 g)',
    },
  },
  {
    terms: ['poivrons', 'poivron'],
    food: {
      id: 'ai-poivron',
      name: 'Poivron cru / poêlé',
      emoji: '🫑',
      category: 'Fruits & Légumes',
      caloriesPer100g: 26,
      carbsPer100g: 6.0,
      proteinPer100g: 1.0,
      fatPer100g: 0.3,
      defaultGrams: 150,
      portionLabel: '1 poivron (150 g)',
    },
  },
  {
    terms: ['champignons', 'champignon'],
    food: {
      id: 'ai-champignons',
      name: 'Champignons de Paris',
      emoji: '🍄',
      category: 'Fruits & Légumes',
      caloriesPer100g: 22,
      carbsPer100g: 3.3,
      proteinPer100g: 3.1,
      fatPer100g: 0.3,
      defaultGrams: 120,
      portionLabel: '1 portion (120 g)',
    },
  },
  {
    terms: ['kiwis', 'kiwi'],
    preferPiece: true,
    food: {
      id: 'ai-kiwi',
      name: 'Kiwi frais',
      emoji: '🥝',
      category: 'Fruits & Légumes',
      caloriesPer100g: 61,
      carbsPer100g: 14.7,
      proteinPer100g: 1.1,
      fatPer100g: 0.5,
      defaultGrams: 75,
      portionLabel: '1 kiwi (75 g)',
    },
  },
  {
    terms: ['poires', 'poire'],
    preferPiece: true,
    food: {
      id: 'ai-poire',
      name: 'Poire fraîche',
      emoji: '🍐',
      category: 'Fruits & Légumes',
      caloriesPer100g: 57,
      carbsPer100g: 15.2,
      proteinPer100g: 0.4,
      fatPer100g: 0.1,
      defaultGrams: 160,
      portionLabel: '1 poire (160 g)',
    },
  },
  {
    terms: ['raisin', 'raisins'],
    food: {
      id: 'ai-raisin',
      name: 'Raisin frais',
      emoji: '🍇',
      category: 'Fruits & Légumes',
      caloriesPer100g: 69,
      carbsPer100g: 18.1,
      proteinPer100g: 0.7,
      fatPer100g: 0.2,
      defaultGrams: 125,
      portionLabel: '1 grappe (125 g)',
    },
  },
  {
    terms: ['mangue', 'mangues'],
    preferPiece: true,
    food: {
      id: 'ai-mangue',
      name: 'Mangue fraîche',
      emoji: '🥭',
      category: 'Fruits & Légumes',
      caloriesPer100g: 60,
      carbsPer100g: 15,
      proteinPer100g: 0.8,
      fatPer100g: 0.4,
      defaultGrams: 180,
      portionLabel: '1 portion (180 g)',
    },
  },
  {
    terms: ['saumon fume'],
    preferPiece: true,
    food: {
      id: 'ai-saumon-fume',
      name: 'Saumon fumé',
      emoji: '🐟',
      category: 'Viandes & Poissons',
      caloriesPer100g: 185,
      carbsPer100g: 0.5,
      proteinPer100g: 22,
      fatPer100g: 10.5,
      defaultGrams: 40,
      portionLabel: '1 tranche (40 g)',
    },
  },
  {
    terms: ['lait d amande', 'lait amande', 'lait d avoine', 'lait avoine', 'lait de soja', 'lait soja'],
    isLiquid: true,
    food: {
      id: 'ai-lait-vegetal',
      name: 'Boisson végétale (amande / avoine / soja)',
      emoji: '🥛',
      category: 'Produits laitiers',
      caloriesPer100g: 38,
      carbsPer100g: 4.5,
      proteinPer100g: 1.5,
      fatPer100g: 1.4,
      defaultGrams: 250,
      portionLabel: '1 verre (250 ml)',
    },
  },
  {
    terms: ['galettes de riz', 'galette de riz'],
    preferPiece: true,
    food: {
      id: 'ai-galette-riz',
      name: 'Galette de riz soufflé',
      emoji: '🍘',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 387,
      carbsPer100g: 81,
      proteinPer100g: 8,
      fatPer100g: 3,
      defaultGrams: 10,
      portionLabel: '1 galette (10 g)',
    },
  },
  {
    terms: ['soda', 'coca cola', 'coca', 'cola'],
    isLiquid: true,
    food: {
      id: 'ai-soda',
      name: 'Soda sucré (type cola)',
      emoji: '🥤',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 42,
      carbsPer100g: 10.6,
      proteinPer100g: 0,
      fatPer100g: 0,
      defaultGrams: 330,
      portionLabel: '1 canette (330 ml)',
    },
  },
  {
    terms: ['sandwichs', 'sandwich', 'wraps', 'wrap', 'kebabs', 'kebab'],
    preferPiece: true,
    food: {
      id: 'ai-sandwich',
      name: 'Sandwich / Wrap garni',
      emoji: '🌯',
      category: 'Plats français',
      caloriesPer100g: 240,
      carbsPer100g: 27,
      proteinPer100g: 11,
      fatPer100g: 9.5,
      defaultGrams: 220,
      portionLabel: '1 pièce (220 g)',
    },
  },
  {
    terms: ['pizzas', 'pizza', 'margherita', 'reine'],
    preferPiece: true,
    food: {
      id: 'ai-pizza',
      name: 'Pizza artisanale (estimation)',
      emoji: '🍕',
      category: 'Plats français',
      caloriesPer100g: 255,
      carbsPer100g: 30,
      proteinPer100g: 11,
      fatPer100g: 10,
      defaultGrams: 300,
      portionLabel: '1/2 pizza (300 g)',
    },
  },
  {
    terms: ['burgers', 'burger', 'hamburger', 'cheeseburger'],
    preferPiece: true,
    food: {
      id: 'ai-burger',
      name: 'Burger maison (estimation)',
      emoji: '🍔',
      category: 'Plats français',
      caloriesPer100g: 245,
      carbsPer100g: 22,
      proteinPer100g: 14,
      fatPer100g: 11,
      defaultGrams: 240,
      portionLabel: '1 burger (240 g)',
    },
  },
  {
    terms: ['sushis', 'sushi', 'makis', 'maki', 'poke'],
    food: {
      id: 'ai-sushi',
      name: 'Assortiment Sushi / Poké (estimation)',
      emoji: '🍣',
      category: 'Plats français',
      caloriesPer100g: 155,
      carbsPer100g: 23,
      proteinPer100g: 8.5,
      fatPer100g: 3.5,
      defaultGrams: 250,
      portionLabel: '1 portion (250 g)',
    },
  },
  {
    terms: ['cafes', 'cafe', 'expresso', 'cappuccino', 'latte'],
    isLiquid: true,
    food: {
      id: 'ai-cafe',
      name: 'Café allongé / Latte léger',
      emoji: '☕',
      category: 'Petit-déj & Collations',
      caloriesPer100g: 24,
      carbsPer100g: 2.5,
      proteinPer100g: 1.6,
      fatPer100g: 0.8,
      defaultGrams: 180,
      portionLabel: '1 tasse (180 ml)',
    },
  },
  {
    terms: ['oranges', 'orange', 'clementines', 'clementine', 'mandarines', 'mandarine'],
    preferPiece: true,
    food: {
      id: 'ai-orange',
      name: 'Orange / Clémentine fraîche',
      emoji: '🍊',
      category: 'Fruits & Légumes',
      caloriesPer100g: 47,
      carbsPer100g: 11.8,
      proteinPer100g: 0.9,
      fatPer100g: 0.1,
      defaultGrams: 150,
      portionLabel: '1 fruit (150 g)',
    },
  },
];

interface ResolvedFoodMatch {
  food: FoodItem;
  unitGrams: number;
  confidence: 'exact' | 'estimated';
  isLiquid: boolean;
  isOil: boolean;
  preferPiece: boolean;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholeTerm(haystackNorm: string, termNorm: string): boolean {
  const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(termNorm)}(?:$|[^a-z0-9])`);
  return rx.test(haystackNorm);
}

const IGNORED_MATCH_WORDS = new Set([
  'cuit',
  'cuite',
  'cuites',
  'frais',
  'fraiche',
  'nature',
  'maison',
  'sans',
  'avec',
  'pour',
  'demi',
  'petit',
  'grand',
]);

function findBestFoodMatch(clauseNorm: string, allFoods: FoodItem[]): ResolvedFoodMatch | null {
  let bestCandidate: { len: number; priority: number; result: ResolvedFoodMatch } | null = null;

  // 1. Comparaison sur la longueur de terme pour éviter que "pomme" batte "compote de pommes" ou "pomme de terre"
  for (const mapping of SYNONYM_TO_FOOD_ID) {
    const found = allFoods.find((f) => f.id === mapping.foodId);
    if (!found) continue;
    for (const term of mapping.terms) {
      const termNorm = normalizeText(term).replace(/['’]/g, ' ');
      if (containsWholeTerm(clauseNorm, termNorm)) {
        const score = termNorm.length;
        if (!bestCandidate || score > bestCandidate.len) {
          bestCandidate = {
            len: score,
            priority: 2,
            result: {
              food: found,
              unitGrams: mapping.unitGrams ?? found.defaultGrams,
              confidence: 'exact',
              isLiquid: Boolean(mapping.isLiquid),
              isOil: Boolean(mapping.isOil),
              preferPiece: Boolean(mapping.preferPiece),
            },
          };
        }
      }
    }
  }

  for (const extra of EXTRA_GENERIC_DISHES) {
    for (const term of extra.terms) {
      const termNorm = normalizeText(term).replace(/['’]/g, ' ');
      if (containsWholeTerm(clauseNorm, termNorm)) {
        const score = termNorm.length;
        if (!bestCandidate || score > bestCandidate.len) {
          bestCandidate = {
            len: score,
            priority: 1,
            result: {
              food: extra.food,
              unitGrams: extra.food.defaultGrams,
              confidence: 'estimated',
              isLiquid: Boolean(extra.isLiquid),
              isOil: Boolean(extra.isOil),
              preferPiece: Boolean(extra.preferPiece),
            },
          };
        }
      }
    }
  }

  if (bestCandidate) {
    return bestCandidate.result;
  }

  // 2. Correspondance par score sur tout le catalogue (y compris marques, aliments scannés et personnalisés)
  const clauseWords = clauseNorm
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !IGNORED_MATCH_WORDS.has(w));

  let bestDbFood: { score: number; food: FoodItem } | null = null;
  for (const food of allFoods) {
    const nameNorm = normalizeText(food.name).replace(/['’]/g, ' ');
    const fullNorm = normalizeText(`${food.name} ${food.brand ?? ''}`).replace(/['’]/g, ' ');
    let score = 0;

    if (clauseNorm.length >= 4 && (fullNorm.includes(clauseNorm) || clauseNorm.includes(nameNorm))) {
      score = 100 + nameNorm.length;
    } else if (clauseWords.length > 0) {
      const foodTokens = fullNorm
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !IGNORED_MATCH_WORDS.has(w));
      const matched = clauseWords.filter((cw) =>
        foodTokens.some((ft) => ft === cw || (cw.length >= 5 && ft.startsWith(cw)))
      );
      if (
        matched.length > 0 &&
        (matched.length === clauseWords.length || matched.length >= 2 || (clauseWords.length === 1 && clauseWords[0].length >= 5))
      ) {
        score = matched.length * 15;
      }
    }

    if (score > 0 && (!bestDbFood || score > bestDbFood.score)) {
      bestDbFood = { score, food };
    }
  }

  if (bestDbFood) {
    const portionNorm = normalizeText(bestDbFood.food.portionLabel);
    const isLiquid = /\bml\b|\bcl\b|\blitre\b/.test(portionNorm);
    return {
      food: bestDbFood.food,
      unitGrams: bestDbFood.food.defaultGrams,
      confidence: 'exact',
      isLiquid,
      isOil: false,
      preferPiece: false,
    };
  }

  return null;
}

const COUNTABLE_SPLIT_NOUNS =
  'verres?|tasses?|bols?|pots?|tranches?|canettes?|bouteilles?|cuill[èe]res?|poign[ée]es?|parts?|assiettes?|doses?|scoops?|pi[èe]ces?|oeufs?|œufs?|bananes?|pommes?|avocats?|croissants?|steaks?|yaourts?|kiwis?|oranges?|poires?|cl[ée]mentines?|mandarines?|mangues?|sandwichs?|sandwiches?|wraps?|burgers?|pizzas?|caf[ée]s?|galettes?';

function splitMealSegments(cleaned: string): string[] {
  // 1. Remplacement des nombres parlés avant le découpage sans ponctuation
  const numericAware = replaceSpokenFrenchNumbers(cleaned);

  // 2. Découpage sur les séparateurs explicites (sans couper "et demi" / "et demie" / "et quart")
  const primaryChunks = numericAware
    .split(/(?:,|\+|;|\n|\bavec\b|\bplus\b|\bpuis\b|\bensuite\b|\baccompagn[ée]e?s?\s+de\b|\bsuivi(?:e)?s?\s+de\b|\bet\b(?!\s+(?:demi|demie|quart)\b))/gi)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  // 3. Découpage des phrases dictées sans ponctuation avant un nouvel aliment quantifié
  const unitAnchoredRegex = new RegExp(
    `(\\S)\\s+(?=\\d+(?:[.,]\\d+)?\\s*(?:kg|kilos?|kilogrammes?|g|gr|grammes?|ml|millilitres?|cl|centilitres?|l|litres?)\\b)`,
    'gi'
  );
  const nounAnchoredRegex = new RegExp(
    `([a-zàâäéèêëïîôùûüçœ]{3,}|[0-9])\\s+(?=(?:\\d+(?:[.,]\\d+)?|1\\/2|1\\/4|un\\s+demi|une\\s+demie?|un\\s+quart|un|une)\\s+(?:${COUNTABLE_SPLIT_NOUNS})\\b)`,
    'gi'
  );

  const segments: string[] = [];
  for (const chunk of primaryChunks) {
    const withBreaks = chunk
      .replace(unitAnchoredRegex, '$1\n')
      .replace(nounAnchoredRegex, '$1\n');
    for (const part of withBreaks.split('\n')) {
      const trimmed = part.trim();
      if (trimmed.length >= 2) {
        segments.push(trimmed);
      }
    }
  }

  return segments;
}

function cleanAlimentLabel(rawSegment: string, matchedToken: string, fallbackName: string): string {
  const leadingArticleRegex = /^(?:(?:un|une|le|la|les|des|du|de la|de)\s+|(?:de\s+)?[dl]['’]\s*)/i;
  let text = matchedToken ? rawSegment.replace(matchedToken, ' ') : rawSegment;
  text = text
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,:;/-]+/, '')
    .replace(/[\s.,:;/-]+$/, '')
    .replace(leadingArticleRegex, '')
    .replace(leadingArticleRegex, '')
    .replace(/\s+(?:et demi(?:e)?|et quart)$/i, '')
    .trim();

  if (text.length < 2) {
    return fallbackName;
  }
  return text;
}

function extractUnitAndAlimentFromSegment(
  rawSegment: string,
  match: ResolvedFoodMatch | null
): ExtractedNutritionItem {
  const normalized = normalizeText(rawSegment).replace(/['’]/g, ' ');
  const isLiquid = match?.isLiquid ?? false;
  const preferPiece = match?.preferPiece ?? false;
  const defaultGrams = match?.food.defaultGrams ?? 150;
  const fallbackName = match?.food.name ?? rawSegment.trim();

  // 1. Poids explicite (kg, g, gr, grammes)
  const weightMatch = rawSegment.match(/(\d+(?:[.,]\d+)?)\s*(kg|kilos?|kilogrammes?|g|gr|grammes?)\b/i);
  if (weightMatch) {
    const val = parseFloat(weightMatch[1].replace(',', '.'));
    const unitRaw = weightMatch[2].toLowerCase();
    const qty = unitRaw.startsWith('k') ? Math.round(val * 1000) : Math.round(val * 10) / 10;
    return {
      aliment: cleanAlimentLabel(rawSegment, weightMatch[0], fallbackName),
      quantité: Math.max(1, qty),
      unité: 'g',
    };
  }

  // 2. Volume explicite (ml, cl, l)
  const volMatch = rawSegment.match(/(\d+(?:[.,]\d+)?)\s*(ml|millilitres?|cl|centilitres?|l|litres?)\b/i);
  if (volMatch) {
    const val = parseFloat(volMatch[1].replace(',', '.'));
    const unitRaw = volMatch[2].toLowerCase();
    let qty = val;
    if (unitRaw === 'cl' || unitRaw.startsWith('centilitre')) qty = val * 10;
    else if (unitRaw === 'l' || unitRaw.startsWith('litre')) qty = val * 1000;
    return {
      aliment: cleanAlimentLabel(rawSegment, volMatch[0], fallbackName),
      quantité: Math.max(1, Math.round(qty)),
      unité: 'ml',
    };
  }

  // 3. Récipients liquides courants (verre, tasse, canette, bouteille)
  const liquidContainerMatch = rawSegment.match(
    /(?:(\d+(?:[.,]\d+)?|un\s+demi|une\s+demie?|un|une|demi|demie)\s+)?(verres?|tasses?|canettes?|bouteilles?)\b/i
  );
  if (liquidContainerMatch) {
    const countToken = (liquidContainerMatch[1] ?? '').toLowerCase();
    let count = 1;
    if (/demi/.test(countToken)) count = 0.5;
    else if (countToken && !/^(un|une)$/.test(countToken)) {
      const parsed = parseFloat(countToken.replace(',', '.'));
      if (!Number.isNaN(parsed) && parsed > 0) count = parsed;
    }
    const container = liquidContainerMatch[2].toLowerCase();
    const mlPerUnit = container.startsWith('tasse')
      ? 200
      : container.startsWith('canette')
      ? 330
      : container.startsWith('bouteille')
      ? 500
      : 250;
    return {
      aliment: cleanAlimentLabel(rawSegment, liquidContainerMatch[0], fallbackName),
      quantité: Math.round(count * mlPerUnit),
      unité: 'ml',
    };
  }

  // 4. Cuillères, poignées, doses/scoops
  const spoonMatch = rawSegment.match(
    /(?:(\d+(?:[.,]\d+)?|un\s+demi|une\s+demie?|un|une|demi|demie)\s+)?(?:cuill[èe]res?\s+[àa]\s+(soupe|caf[ée])|poign[ée]es?|scoops?|doses?)\b/i
  );
  if (spoonMatch) {
    const countToken = (spoonMatch[1] ?? '').toLowerCase();
    let count = 1;
    if (/demi/.test(countToken)) count = 0.5;
    else if (countToken && !/^(un|une)$/.test(countToken)) {
      const parsed = parseFloat(countToken.replace(',', '.'));
      if (!Number.isNaN(parsed) && parsed > 0) count = parsed;
    }
    const rawUnit = spoonMatch[0].toLowerCase();
    let baseAmt = 30;
    if (spoonMatch[2]) {
      baseAmt = spoonMatch[2].toLowerCase().startsWith('caf') ? 5 : 15;
    } else if (/poign/.test(rawUnit)) {
      baseAmt = 30;
    } else {
      baseAmt = 30;
    }
    return {
      aliment: cleanAlimentLabel(rawSegment, spoonMatch[0], fallbackName),
      quantité: Math.max(1, Math.round(count * baseAmt)),
      unité: isLiquid ? 'ml' : 'g',
    };
  }

  // 5. Fractions et pièces (1/2, un demi, un quart, 2 œufs, 2 œufs et demi, 2 tranches de pain, 1 banane)
  const hasTrailingHalf = /^\s*(?:\d+(?:[.,]\d+)?|un|une)\b.*\bet\s+demi(?:e)?\b/i.test(rawSegment);
  const fractionMatch = !hasTrailingHalf
    ? rawSegment.match(
        /\b(1\/2|un\s+demi|une\s+demie?|demi(?:e)?(?![\s-]?(?:[ée]cr[ée]m[ée]|sel|sec))|1\/4|un\s+quart|quart)\b/i
      )
    : null;
  if (fractionMatch) {
    const token = fractionMatch[0].toLowerCase();
    const qty = /quart|1\/4/.test(token) ? 0.25 : 0.5;
    const cleanedFood = cleanAlimentLabel(rawSegment, fractionMatch[0], fallbackName)
      .replace(/^(?:tranches?|parts?|portions?|pots?|pi[èe]ces?)\s+(?:de\s+|d['’])?/i, '')
      .trim();
    return {
      aliment: cleanedFood || fallbackName,
      quantité: qty,
      unité: 'pièce',
    };
  }

  const pieceUnitMatch = rawSegment.match(
    /(?:(\d+(?:[.,]\d+)?|un|une)\s+)(tranches?|parts?|portions?|pots?|pi[èe]ces?|bols?|assiettes?)\b/i
  );
  if (pieceUnitMatch) {
    const rawCount = pieceUnitMatch[1].toLowerCase();
    const baseCount = rawCount === 'un' || rawCount === 'une' ? 1 : parseFloat(rawCount.replace(',', '.'));
    const count = hasTrailingHalf && Number.isInteger(baseCount) ? baseCount + 0.5 : baseCount;
    return {
      aliment: cleanAlimentLabel(rawSegment, pieceUnitMatch[0], fallbackName),
      quantité: Number.isNaN(count) ? 1 : Math.round(count * 100) / 100,
      unité: 'pièce',
    };
  }

  // Nombre simple sans unité explicite (ex : "2 œufs", "2 œufs et demi", "1.5 avocat", "une banane", "poulet 150")
  const leadingNumberOrArticle = rawSegment.match(/^\s*(\d+(?:[.,]\d+)?|un|une)\b/i);
  if (leadingNumberOrArticle) {
    const token = leadingNumberOrArticle[1].toLowerCase();
    const numVal = token === 'un' || token === 'une' ? 1 : parseFloat(token.replace(',', '.'));
    const finalNum = hasTrailingHalf && Number.isInteger(numVal) ? numVal + 0.5 : numVal;

    if (finalNum > 0 && finalNum <= 12) {
      return {
        aliment: cleanAlimentLabel(rawSegment, leadingNumberOrArticle[0], fallbackName),
        quantité: Math.round(finalNum * 100) / 100,
        unité: 'pièce',
      };
    }
    if (finalNum > 12 && finalNum <= 2000) {
      return {
        aliment: cleanAlimentLabel(rawSegment, leadingNumberOrArticle[0], fallbackName),
        quantité: Math.round(finalNum),
        unité: isLiquid ? 'ml' : 'g',
      };
    }
  }

  const bareNumberMatch = rawSegment.match(/\b(\d+(?:[.,]\d+)?)\b/);
  if (bareNumberMatch) {
    const numVal = parseFloat(bareNumberMatch[1].replace(',', '.'));
    if (numVal > 12 && numVal <= 2000) {
      return {
        aliment: cleanAlimentLabel(rawSegment, bareNumberMatch[0], fallbackName),
        quantité: Math.round(numVal),
        unité: isLiquid ? 'ml' : 'g',
      };
    }
    if (numVal > 0 && numVal <= 12) {
      return {
        aliment: cleanAlimentLabel(rawSegment, bareNumberMatch[0], fallbackName),
        quantité: Math.round(numVal * 100) / 100,
        unité: 'pièce',
      };
    }
  }

  // 6. Repli sans quantité explicite
  if (preferPiece) {
    return {
      aliment: cleanAlimentLabel(rawSegment, '', fallbackName),
      quantité: 1,
      unité: 'pièce',
    };
  }

  if (/\b(grand|grande|gros|grosse)\b/.test(normalized)) {
    return {
      aliment: cleanAlimentLabel(rawSegment, '', fallbackName),
      quantité: Math.round(defaultGrams * 1.35),
      unité: isLiquid ? 'ml' : 'g',
    };
  }

  return {
    aliment: cleanAlimentLabel(rawSegment, '', fallbackName),
    quantité: defaultGrams,
    unité: isLiquid ? 'ml' : 'g',
  };
}

/**
 * Nettoie et valide le JSON pur produit selon le schéma strict :
 * Array<{ aliment: string; quantité: number; unité: 'g' | 'ml' | 'pièce' }>
 */
export function parseStrictNutritionJson(rawOutput: string): ExtractedNutritionItem[] {
  let trimmed = rawOutput.trim();
  if (!trimmed) {
    throw new Error('Réponse JSON vide.');
  }

  trimmed = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const firstBracket = trimmed.indexOf('[');
    const lastBracket = trimmed.lastIndexOf(']');
    if (firstBracket === -1 || lastBracket <= firstBracket) {
      throw new Error('Aucun tableau JSON valide trouvé dans la réponse.');
    }
    parsed = JSON.parse(trimmed.slice(firstBracket, lastBracket + 1));
  }

  if (!Array.isArray(parsed)) {
    throw new Error('Le JSON extrait doit être une liste.');
  }

  const normalizedItems: ExtractedNutritionItem[] = [];
  for (const row of parsed) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const rawAliment = typeof record.aliment === 'string' ? record.aliment.trim() : '';
    if (!rawAliment) continue;

    const rawQty = record['quantité'] ?? record.quantite;
    let qty =
      typeof rawQty === 'number'
        ? rawQty
        : typeof rawQty === 'string'
        ? parseFloat(rawQty.replace(',', '.'))
        : NaN;

    if (!Number.isFinite(qty) || qty <= 0) {
      qty = 1;
    }

    const rawUnit = String(record['unité'] ?? record.unite ?? 'g')
      .trim()
      .toLowerCase();

    let unit: NutritionUnit = 'g';
    if (rawUnit === 'kg' || rawUnit.startsWith('kilo')) {
      qty *= 1000;
      unit = 'g';
    } else if (rawUnit === 'g' || rawUnit === 'gr' || rawUnit.startsWith('gramme')) {
      unit = 'g';
    } else if (rawUnit === 'l' || rawUnit === 'litre' || rawUnit === 'litres') {
      qty *= 1000;
      unit = 'ml';
    } else if (rawUnit === 'cl' || rawUnit.startsWith('centilitre')) {
      qty *= 10;
      unit = 'ml';
    } else if (rawUnit === 'ml' || rawUnit.startsWith('millilitre')) {
      unit = 'ml';
    } else if (
      rawUnit === 'pièce' ||
      rawUnit === 'pièces' ||
      rawUnit === 'piece' ||
      rawUnit === 'pieces' ||
      rawUnit === 'unité' ||
      rawUnit === 'unite' ||
      rawUnit === 'unites' ||
      rawUnit === 'portion' ||
      rawUnit === 'portions' ||
      rawUnit === 'tranche' ||
      rawUnit === 'tranches' ||
      rawUnit === 'part' ||
      rawUnit === 'parts'
    ) {
      unit = 'pièce';
    }

    normalizedItems.push({
      aliment: rawAliment,
      quantité: Math.round(qty * 100) / 100,
      unité: unit,
    });
  }

  return normalizedItems;
}

export function formatStrictNutritionJson(items: ExtractedNutritionItem[]): string {
  const strict = items.map((item) => ({
    aliment: item.aliment,
    quantité: item.quantité,
    unité: item.unité,
  }));
  return JSON.stringify(strict, null, 2);
}

/**
 * Extracteur local hors-ligne respectant le schéma JSON strict
 */
export function extractNutritionItemsLocally(
  description: string,
  allFoods: FoodItem[]
): ExtractedNutritionItem[] {
  const cleaned = description
    .trim()
    .replace(/’/g, "'")
    .replace(
      /^(?:(?:bonjour|salut|alors|ce matin|ce midi|ce soir|au petit[- ]d[ée]jeuner|au petit[- ]d[ée]j|au d[ée]jeuner|au d[îi]ner|en collation|pour mon repas|j[' ]ai mang[ée]|j[' ]ai pris|j[' ]ai bu|je prends|je mange|je bois)\s+)+/i,
      ''
    )
    .trim();

  if (!cleaned) return [];

  const segments = splitMealSegments(cleaned);
  const extracted: ExtractedNutritionItem[] = [];

  for (const segment of segments) {
    const norm = normalizeText(segment).replace(/['’]/g, ' ');
    const match = findBestFoodMatch(norm, allFoods);
    const item = extractUnitAndAlimentFromSegment(segment, match);
    extracted.push({
      aliment: item.aliment,
      quantité: item.quantité,
      unité: item.unité,
    });
  }

  if (extracted.length === 0) {
    const norm = normalizeText(cleaned).replace(/['’]/g, ' ');
    const match = findBestFoodMatch(norm, allFoods);
    const item = extractUnitAndAlimentFromSegment(cleaned, match);
    extracted.push({
      aliment: item.aliment,
      quantité: item.quantité,
      unité: item.unité,
    });
  }

  return extracted;
}

/**
 * Convertit la liste JSON stricte { aliment, quantité, unité } en ingrédients chiffrés prêts pour le journal
 */
export function resolveExtractedItemsToIngredients(
  items: ExtractedNutritionItem[],
  allFoods: FoodItem[]
): AiParsedIngredient[] {
  const results: AiParsedIngredient[] = [];
  const usedSignatures = new Set<string>();

  items.forEach((item, index) => {
    const norm = normalizeText(item.aliment).replace(/['’]/g, ' ');
    const match = findBestFoodMatch(norm, allFoods);
    const signature = `${match?.food.id ?? norm}|${item.quantité}|${item.unité}`;
    if (usedSignatures.has(signature)) return;
    usedSignatures.add(signature);

    const food: FoodItem =
      match?.food ??
      ({
        id: `ai-custom-${index}-${normalizeText(item.aliment).replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'food'}`,
        name: item.aliment.charAt(0).toUpperCase() + item.aliment.slice(1).slice(0, 48),
        emoji: '🍽️',
        category: 'Plats français',
        caloriesPer100g: 155,
        carbsPer100g: 16,
        proteinPer100g: 10,
        fatPer100g: 5.5,
        defaultGrams: 150,
        portionLabel: '1 portion estimée (150 g)',
      } satisfies FoodItem);

    const unitGrams = match?.unitGrams ?? food.defaultGrams;
    const isOil = match?.isOil ?? false;

    let grams = 150;
    if (item.unité === 'g') {
      grams = Math.max(1, Math.round(item.quantité));
    } else if (item.unité === 'ml') {
      grams = Math.max(1, Math.round(item.quantité * (isOil ? 0.92 : 1)));
    } else {
      grams = Math.max(5, Math.round(item.quantité * unitGrams));
    }

    const rawText = `${item.quantité} ${item.unité} ${item.aliment}`.trim();

    results.push({
      id: `voice_${index}_${food.id}`,
      food,
      grams,
      rawText,
      confidence: match?.confidence ?? 'estimated',
      extracted: {
        aliment: item.aliment,
        quantité: item.quantité,
        unité: item.unité,
      },
    });
  });

  return results;
}

export function parseFrenchMealDescription(
  description: string,
  allFoods: FoodItem[]
): AiParsedIngredient[] {
  const extracted = extractNutritionItemsLocally(description, allFoods);
  return resolveExtractedItemsToIngredients(extracted, allFoods);
}
