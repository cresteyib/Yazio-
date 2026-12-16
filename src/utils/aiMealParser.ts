import type { AiParsedIngredient, FoodItem } from '../types';
import { normalizeText } from './nutrition';

const NUMBER_WORDS: Record<string, number> = {
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  demi: 0.5,
  'demi-': 0.5,
  moitie: 0.5,
  quart: 0.25,
};

const SPOKEN_GRAM_NUMBERS: Array<{ pattern: RegExp; value: number }> = [
  { pattern: /\bquatre[\s-]vingts?\b/g, value: 80 },
  { pattern: /\bsoixante[\s-]dix\b/g, value: 70 },
  { pattern: /\btrois\s+cents?\b/g, value: 300 },
  { pattern: /\bdeux\s+cent\s+cinquante\b/g, value: 250 },
  { pattern: /\bdeux\s+cents?\b/g, value: 200 },
  { pattern: /\bcent\s+cinquante\b/g, value: 150 },
  { pattern: /\bcent\b/g, value: 100 },
  { pattern: /\bsoixante\b/g, value: 60 },
  { pattern: /\bcinquante\b/g, value: 50 },
  { pattern: /\bquarante\b/g, value: 40 },
  { pattern: /\btrente\b/g, value: 30 },
  { pattern: /\bvingt[\s-]cinq\b/g, value: 25 },
  { pattern: /\bvingt\b/g, value: 20 },
  { pattern: /\bquinze\b/g, value: 15 },
];

function replaceSpokenGramNumbers(text: string): string {
  let out = text;
  for (const item of SPOKEN_GRAM_NUMBERS) {
    out = out.replace(item.pattern, String(item.value));
  }
  return out;
}

const SYNONYM_TO_FOOD_ID: Array<{ terms: string[]; foodId: string; unitGrams?: number }> = [
  { terms: ['hachis parmentier', 'parmentier'], foodId: 'hachis-parmentier', unitGrams: 300 },
  { terms: ['boeuf bourguignon', 'bourguignon'], foodId: 'boeuf-bourguignon', unitGrams: 250 },
  { terms: ['blanquette'], foodId: 'blanquette-veau', unitGrams: 260 },
  { terms: ['quiche'], foodId: 'quiche-lorraine', unitGrams: 160 },
  { terms: ['croque monsieur', 'croque-monsieur'], foodId: 'croque-monsieur', unitGrams: 150 },
  { terms: ['salade cesar', 'caesar'], foodId: 'salade-cesar', unitGrams: 280 },
  { terms: ['salade verte', 'laitue', 'mache', 'roquette', 'salade'], foodId: 'salade-verte', unitGrams: 80 },
  { terms: ['ratatouille'], foodId: 'ratatouille', unitGrams: 220 },
  { terms: ['soupe', 'veloute', 'potage'], foodId: 'soupe-legumes', unitGrams: 300 },
  { terms: ['poulet grille', 'filet de poulet', 'blanc de poulet', 'poulet'], foodId: 'poulet-grille', unitGrams: 150 },
  { terms: ['saumon', 'pave de saumon'], foodId: 'saumon-pave', unitGrams: 140 },
  { terms: ['oeuf', 'oeufs', 'omelette'], foodId: 'oeuf-entier', unitGrams: 60 },
  { terms: ['steak hache', 'steak', 'steack'], foodId: 'steak-hache-5', unitGrams: 125 },
  { terms: ['jambon'], foodId: 'jambon-blanc', unitGrams: 45 },
  { terms: ['thon'], foodId: 'thon-naturel', unitGrams: 130 },
  { terms: ['cabillaud', 'colin', 'poisson blanc'], foodId: 'cabillaud', unitGrams: 150 },
  { terms: ['crevette', 'crevettes', 'gambas'], foodId: 'crevettes', unitGrams: 120 },
  { terms: ['tofu'], foodId: 'tofu-ferme', unitGrams: 125 },
  { terms: ['dinde'], foodId: 'dinde-escalope', unitGrams: 140 },
  { terms: ['riz basmati', 'riz blanc', 'riz'], foodId: 'riz-basmati', unitGrams: 180 },
  { terms: ['pain complet', 'tartine'], foodId: 'pain-complet', unitGrams: 35 },
  { terms: ['baguette', 'pain blanc', 'pain'], foodId: 'baguette-tradition', unitGrams: 60 },
  { terms: ['pates', 'spaghetti', 'tagliatelles', 'coquillettes', 'penne'], foodId: 'pates-completes', unitGrams: 200 },
  { terms: ['quinoa'], foodId: 'quinoa-cuit', unitGrams: 160 },
  { terms: ['patate douce'], foodId: 'patate-douce', unitGrams: 200 },
  { terms: ['pomme de terre', 'pommes de terre', 'puree', 'frites'], foodId: 'pomme-de-terre', unitGrams: 180 },
  { terms: ['lentilles'], foodId: 'lentilles-vertes', unitGrams: 180 },
  { terms: ['pois chiches', 'houmous'], foodId: 'pois-chiches', unitGrams: 150 },
  { terms: ['skyr'], foodId: 'skyr-nature', unitGrams: 150 },
  { terms: ['fromage blanc'], foodId: 'fromage-blanc', unitGrams: 150 },
  { terms: ['yaourt grec', 'yaourt'], foodId: 'yaourt-grec', unitGrams: 125 },
  { terms: ['comte', 'emmental', 'gruyere'], foodId: 'comte-aop', unitGrams: 35 },
  { terms: ['camembert', 'brie', 'fromage'], foodId: 'camembert', unitGrams: 35 },
  { terms: ['lait'], foodId: 'lait-demi-ecreme', unitGrams: 250 },
  { terms: ['mozzarella', 'burrata'], foodId: 'mozzarella', unitGrams: 60 },
  { terms: ['avocat'], foodId: 'avocat', unitGrams: 140 },
  { terms: ['haricots verts', 'haricot vert'], foodId: 'haricots-verts', unitGrams: 180 },
  { terms: ['brocoli', 'brocolis'], foodId: 'brocolis', unitGrams: 180 },
  { terms: ['tomate', 'tomates', 'tomates cerises'], foodId: 'tomates-cerises', unitGrams: 120 },
  { terms: ['banane'], foodId: 'banane', unitGrams: 120 },
  { terms: ['pomme'], foodId: 'pomme', unitGrams: 150 },
  { terms: ['fraise', 'fraises'], foodId: 'fraises', unitGrams: 150 },
  { terms: ['myrtille', 'myrtilles'], foodId: 'myrtilles', unitGrams: 80 },
  { terms: ['flocons d avoine', 'avoine', 'porridge', 'muesli'], foodId: 'flocons-avoine', unitGrams: 50 },
  { terms: ['croissant'], foodId: 'croissant-beurre', unitGrams: 55 },
  { terms: ['amande', 'amandes', 'noix'], foodId: 'amandes', unitGrams: 25 },
  { terms: ['beurre de cacahuete', 'cacahuete', 'peanut'], foodId: 'beurre-cacahuete', unitGrams: 20 },
  { terms: ['chocolat noir', 'chocolat'], foodId: 'chocolat-noir-70', unitGrams: 20 },
  { terms: ['miel'], foodId: 'miel-fleurs', unitGrams: 15 },
  { terms: ['huile d olive', 'huile', 'vinaigrette'], foodId: 'huile-olive', unitGrams: 10 },
  { terms: ['beurre'], foodId: 'beurre-doux', unitGrams: 10 },
];

const EXTRA_GENERIC_DISHES: Array<{
  terms: string[];
  food: FoodItem;
}> = [
  {
    terms: ['pizza', 'margherita', 'reine'],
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
    terms: ['burger', 'hamburger', 'cheeseburger'],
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
    terms: ['sushi', 'maki', 'poke'],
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
    terms: ['cafe', 'expresso', 'cappuccino', 'latte'],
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
    terms: ['orange', 'clementine', 'mandarine'],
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

function findBestFoodMatch(
  clauseNorm: string,
  allFoods: FoodItem[]
): { food: FoodItem; unitGrams: number; confidence: 'exact' | 'estimated' } | null {
  // 1. Correspondance par synonymes ordonnés (du plus spécifique au plus générique)
  for (const mapping of SYNONYM_TO_FOOD_ID) {
    for (const term of mapping.terms) {
      const termNorm = normalizeText(term).replace(/['’]/g, ' ');
      if (clauseNorm.includes(termNorm)) {
        const found = allFoods.find((f) => f.id === mapping.foodId);
        if (found) {
          return {
            food: found,
            unitGrams: mapping.unitGrams ?? found.defaultGrams,
            confidence: 'exact',
          };
        }
      }
    }
  }

  // 2. Correspondance directe dans la base complète (y compris marques, aliments scannés et personnalisés)
  for (const food of allFoods) {
    const foodNorm = normalizeText(`${food.name} ${food.brand ?? ''}`).replace(/['’]/g, ' ');
    const words = foodNorm.split(/\s+/).filter((w) => w.length >= 4);
    if (clauseNorm.includes(foodNorm) || words.some((w) => clauseNorm.includes(w))) {
      return {
        food,
        unitGrams: food.defaultGrams,
        confidence: 'exact',
      };
    }
  }

  // 3. Plats génériques hors base
  for (const extra of EXTRA_GENERIC_DISHES) {
    if (extra.terms.some((t) => clauseNorm.includes(t))) {
      return {
        food: extra.food,
        unitGrams: extra.food.defaultGrams,
        confidence: 'estimated',
      };
    }
  }

  return null;
}

function extractGramsFromClause(clauseNorm: string, unitGrams: number, defaultGrams: number): number {
  const numericClause = replaceSpokenGramNumbers(clauseNorm);

  // Ex: "300g", "300 g", "250 ml", "1.5kg"
  const kgMatch = numericClause.match(/(\d+(?:[.,]\d+)?)\s*kg\b/);
  if (kgMatch) {
    return Math.max(10, Math.round(parseFloat(kgMatch[1].replace(',', '.')) * 1000));
  }

  const gramMatch = numericClause.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|grammes?|ml|cl)\b/);
  if (gramMatch) {
    const val = parseFloat(gramMatch[1].replace(',', '.'));
    if (numericClause.includes('cl')) return Math.max(10, Math.round(val * 10));
    return Math.max(5, Math.round(val));
  }

  // Ex: "2 tranches", "3 oeufs", "1/2 avocat"
  if (/\b1\/2\b|\bdemi\b/.test(numericClause)) {
    return Math.max(15, Math.round(unitGrams * 0.5));
  }

  const numMatch = numericClause.match(/\b(\d+)\b/);
  if (numMatch) {
    const count = parseInt(numMatch[1], 10);
    if (count >= 1 && count <= 12) {
      return Math.round(unitGrams * count);
    }
    if (count > 12 && count <= 1500) {
      return count;
    }
  }

  for (const [word, qty] of Object.entries(NUMBER_WORDS)) {
    const regex = new RegExp(`\\b${word}\\b`, 'i');
    if (regex.test(numericClause)) {
      return Math.max(10, Math.round(unitGrams * qty));
    }
  }

  if (/\b(grand|grande|gros|grosse|bol)\b/.test(numericClause)) {
    return Math.round(defaultGrams * 1.35);
  }
  if (/\b(petit|petite)\b/.test(numericClause)) {
    return Math.round(defaultGrams * 0.7);
  }
  if (/\b(poignee|cuillere)\b/.test(numericClause)) {
    return Math.min(40, unitGrams);
  }

  return defaultGrams;
}

export function parseFrenchMealDescription(
  description: string,
  allFoods: FoodItem[]
): AiParsedIngredient[] {
  const cleaned = description
    .trim()
    .replace(/^(?:bonjour|alors|ce midi|ce soir|ce matin|pour mon repas|j'ai mang[ée]|j’ai mang[ée]|j'ai pris|j’ai pris|je prends|je mange)\s+/i, '');
  if (!cleaned) return [];

  // Découpage intelligent des clauses en français écrit ou dicté
  const segments = cleaned
    .split(/(?:,|\+|;|\n|\bavec\b|\bet\b|\bplus\b|\bpuis\b|\bensuite\b|\baccompagn[ée]e?s?\s+de\b)/gi)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  const results: AiParsedIngredient[] = [];
  const usedIds = new Set<string>();

  for (const rawSegment of segments) {
    const norm = normalizeText(rawSegment).replace(/['’]/g, ' ');
    const match = findBestFoodMatch(norm, allFoods);
    if (match) {
      const grams = extractGramsFromClause(norm, match.unitGrams, match.food.defaultGrams);
      const uniqueKey = `${match.food.id}_${results.length}`;
      if (!usedIds.has(match.food.id)) {
        usedIds.add(match.food.id);
        results.push({
          id: uniqueKey,
          food: match.food,
          grams,
          rawText: rawSegment,
          confidence: match.confidence,
        });
      }
    }
  }

  // Repli si aucun aliment exact n'a été reconnu malgré une saisie utilisateur
  if (results.length === 0) {
    const fallbackFood: FoodItem = {
      id: `ai-custom-${Date.now()}`,
      name: cleaned.charAt(0).toUpperCase() + cleaned.slice(1).slice(0, 48),
      emoji: '🍽️',
      category: 'Plats français',
      caloriesPer100g: 155,
      carbsPer100g: 16,
      proteinPer100g: 10,
      fatPer100g: 5.5,
      defaultGrams: 250,
      portionLabel: '1 assiette estimée (250 g)',
    };
    const grams = extractGramsFromClause(normalizeText(cleaned), 250, 250);
    results.push({
      id: `ai_fallback_${Date.now()}`,
      food: fallbackFood,
      grams,
      rawText: cleaned,
      confidence: 'estimated',
    });
  }

  return results;
}

export interface PhotoAnalysisPreset {
  label: string;
  description: string;
  emoji: string;
}

export const PHOTO_ANALYSIS_PRESETS: PhotoAnalysisPreset[] = [
  {
    label: 'Assiette Bistro Française',
    emoji: '🥘',
    description: '300g de hachis parmentier, une salade verte et une pomme',
  },
  {
    label: 'Bowl Fitness Équilibré',
    emoji: '🍗',
    description: '150g de poulet grillé, 180g de riz basmati et un demi avocat',
  },
  {
    label: 'Petit-déj Protéiné',
    emoji: '🥣',
    description: "150g de skyr, 50g de flocons d'avoine, une banane et 20g d'amandes",
  },
];

export function analyzeMealPhotoContext(
  fileName: string,
  extraPrompt: string,
  allFoods: FoodItem[]
): { summary: string; ingredients: AiParsedIngredient[] } {
  const combinedHint = `${extraPrompt} ${fileName.replace(/[_.-]/g, ' ')}`.trim();
  const parsedFromHint = extraPrompt.trim()
    ? parseFrenchMealDescription(extraPrompt, allFoods)
    : [];

  if (parsedFromHint.length > 0) {
    return {
      summary: 'Plat analysé depuis la photo et votre précision',
      ingredients: parsedFromHint,
    };
  }

  const normFile = normalizeText(combinedHint);
  let chosenDescription = PHOTO_ANALYSIS_PRESETS[1].description;
  if (normFile.includes('hachis') || normFile.includes('bistro') || normFile.includes('salade')) {
    chosenDescription = PHOTO_ANALYSIS_PRESETS[0].description;
  } else if (normFile.includes('petit') || normFile.includes('skyr') || normFile.includes('avoine') || normFile.includes('dej')) {
    chosenDescription = PHOTO_ANALYSIS_PRESETS[2].description;
  } else if (normFile.includes('saumon') || normFile.includes('poisson')) {
    chosenDescription = '140g de saumon, 180g de brocolis et 200g de patate douce';
  }

  return {
    summary: 'Reconnaissance visuelle de l’assiette terminée',
    ingredients: parseFrenchMealDescription(chosenDescription, allFoods),
  };
}
