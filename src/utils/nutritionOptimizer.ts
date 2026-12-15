import { FRENCH_FOODS_DB } from '../data/foods';
import type {
  FoodItem,
  MealEntry,
  MealMacroDistribution,
  MealMacroTarget,
  MealType,
  MenuDietStyle,
} from '../types';
import { computeMacrosForGrams, MEAL_ORDER } from './nutrition';

export interface MacroPreset {
  id: string;
  label: string;
  desc: string;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
}

export const MACRO_PRESETS: MacroPreset[] = [
  {
    id: 'equilibre',
    label: 'Équilibré',
    desc: '25 % P · 45 % G · 30 % L',
    proteinPct: 25,
    carbsPct: 45,
    fatPct: 30,
  },
  {
    id: 'haute-proteine',
    label: 'Haute Protéine',
    desc: '35 % P · 35 % G · 30 % L',
    proteinPct: 35,
    carbsPct: 35,
    fatPct: 30,
  },
  {
    id: 'energie-sport',
    label: 'Énergie & Sport',
    desc: '25 % P · 50 % G · 25 % L',
    proteinPct: 25,
    carbsPct: 50,
    fatPct: 25,
  },
  {
    id: 'low-carb',
    label: 'Low-Carb',
    desc: '35 % P · 25 % G · 40 % L',
    proteinPct: 35,
    carbsPct: 25,
    fatPct: 40,
  },
];

export function computeMacrosFromPreset(
  calories: number,
  preset: MacroPreset
): { protein: number; carbs: number; fat: number } {
  const safeCal = Math.max(1100, calories);
  return {
    protein: Math.round((safeCal * (preset.proteinPct / 100)) / 4),
    carbs: Math.round((safeCal * (preset.carbsPct / 100)) / 4),
    fat: Math.round((safeCal * (preset.fatPct / 100)) / 9),
  };
}

export interface MealSplitPreset {
  id: string;
  label: string;
  desc: string;
  distribution: MealMacroDistribution;
}

export const MEAL_SPLIT_PRESETS: MealSplitPreset[] = [
  {
    id: 'classique',
    label: 'Classique',
    desc: '25 / 35 / 30 / 10',
    distribution: { breakfast: 25, lunch: 35, dinner: 30, snack: 10 },
  },
  {
    id: 'matin-fort',
    label: 'Matin fort',
    desc: '35 / 35 / 25 / 5',
    distribution: { breakfast: 35, lunch: 35, dinner: 25, snack: 5 },
  },
  {
    id: 'regulier',
    label: 'Régulier',
    desc: '25 / 30 / 30 / 15',
    distribution: { breakfast: 25, lunch: 30, dinner: 30, snack: 15 },
  },
  {
    id: 'trois-repas',
    label: '3 Repas',
    desc: '30 / 40 / 30 / 0',
    distribution: { breakfast: 30, lunch: 40, dinner: 30, snack: 0 },
  },
];

interface MacroRate {
  caloriesPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}

interface PortionCandidate {
  rate: MacroRate;
  minGrams: number;
  maxGrams: number;
  initialGrams: number;
  step?: number;
}

function snapToStep(value: number, step: number, min: number, max: number): number {
  const snapped = Math.round(value / step) * step;
  return Math.max(min, Math.min(max, snapped));
}

function solvePortions(
  candidates: PortionCandidate[],
  target: { calories: number; protein: number; carbs: number; fat: number }
): number[] {
  if (candidates.length === 0) return [];

  const grams = candidates.map((c) => {
    const step = c.step ?? 5;
    return snapToStep(c.initialGrams, step, c.minGrams, c.maxGrams);
  });

  const computeTotals = (gList: number[]) => {
    let calories = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    for (let i = 0; i < candidates.length; i++) {
      const ratio = gList[i] / 100;
      const r = candidates[i].rate;
      calories += r.caloriesPer100g * ratio;
      protein += r.proteinPer100g * ratio;
      carbs += r.carbsPer100g * ratio;
      fat += r.fatPer100g * ratio;
    }
    return { calories, protein, carbs, fat };
  };

  const computeLoss = (gList: number[]) => {
    const t = computeTotals(gList);
    const errP = (t.protein - target.protein) * 4.5;
    const errC = (t.carbs - target.carbs) * 4.0;
    const errF = (t.fat - target.fat) * 9.0;
    const errK = t.calories - target.calories;
    return errP * errP + errC * errC + errF * errF + 0.55 * errK * errK;
  };

  let bestLoss = computeLoss(grams);

  for (let pass = 0; pass < 10; pass++) {
    let improved = false;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const step = c.step ?? 5;
      const deltas = [-step * 4, -step * 2, -step, step, step * 2, step * 4];
      let bestG = grams[i];

      for (const delta of deltas) {
        const candidateG = snapToStep(grams[i] + delta, step, c.minGrams, c.maxGrams);
        if (candidateG === grams[i]) continue;
        const original = grams[i];
        grams[i] = candidateG;
        const loss = computeLoss(grams);
        if (loss < bestLoss - 0.01) {
          bestLoss = loss;
          bestG = candidateG;
          improved = true;
        }
        grams[i] = original;
      }

      grams[i] = bestG;
    }
    if (!improved) break;
  }

  return grams;
}

export interface MealMacroTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MealPortionAdjustment {
  entryId: string;
  foodId: string;
  name: string;
  emoji: string;
  currentGrams: number;
  recommendedGrams: number;
}

export interface MealFoodSuggestion {
  food: FoodItem;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  reason: string;
}

export interface MealOptimizationResult {
  mealType: MealType;
  consumed: MealMacroTotals;
  target: MealMacroTarget;
  deltas: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  score: number;
  status: 'empty' | 'under' | 'optimal' | 'over';
  portionAdjustments: MealPortionAdjustment[];
  adjustedTotals: MealMacroTotals | null;
  suggestedAdditions: MealFoodSuggestion[];
}

const MEAL_FOOD_POOLS: Record<MealType, string[]> = {
  breakfast: [
    'skyr-nature',
    'fromage-blanc',
    'yaourt-grec',
    'oeuf-entier',
    'flocons-avoine',
    'pain-complet',
    'banane',
    'myrtilles',
    'fraises',
    'amandes',
    'beurre-cacahuete',
    'avocat',
    'miel-fleurs',
  ],
  lunch: [
    'poulet-grille',
    'saumon-pave',
    'dinde-escalope',
    'thon-naturel',
    'steak-hache-5',
    'tofu-ferme',
    'riz-basmati',
    'quinoa-cuit',
    'pates-completes',
    'lentilles-vertes',
    'patate-douce',
    'brocolis',
    'haricots-verts',
    'avocat',
    'huile-olive',
    'salade-verte',
  ],
  dinner: [
    'cabillaud',
    'saumon-pave',
    'crevettes',
    'poulet-grille',
    'tofu-ferme',
    'oeuf-entier',
    'patate-douce',
    'quinoa-cuit',
    'pois-chiches',
    'ratatouille',
    'brocolis',
    'haricots-verts',
    'tomates-cerises',
    'huile-olive',
    'mozzarella',
  ],
  snack: [
    'skyr-nature',
    'fromage-blanc',
    'pomme',
    'banane',
    'myrtilles',
    'fraises',
    'amandes',
    'beurre-cacahuete',
    'chocolat-noir-70',
    'pain-complet',
  ],
};

function computeMatchScore(consumed: MealMacroTotals, target: MealMacroTarget): number {
  if (target.calories <= 0) {
    return consumed.calories === 0 ? 100 : 40;
  }
  const calErr = Math.abs(consumed.calories - target.calories) / Math.max(120, target.calories);
  const pErr = Math.abs(consumed.protein - target.protein) / Math.max(10, target.protein);
  const cErr = Math.abs(consumed.carbs - target.carbs) / Math.max(12, target.carbs);
  const fErr = Math.abs(consumed.fat - target.fat) / Math.max(6, target.fat);

  const weightedErr = calErr * 0.34 + pErr * 0.28 + cErr * 0.2 + fErr * 0.18;
  return Math.max(0, Math.min(100, Math.round((1 - weightedErr) * 100)));
}

function getBoundsForFood(food: FoodItem): { min: number; max: number; step: number } {
  if (food.id === 'huile-olive' || food.id === 'beurre-doux') {
    return { min: 5, max: 25, step: 5 };
  }
  if (food.id === 'amandes' || food.id === 'beurre-cacahuete' || food.id === 'chocolat-noir-70' || food.id === 'miel-fleurs') {
    return { min: 10, max: 45, step: 5 };
  }
  if (food.id === 'comte-aop' || food.id === 'camembert') {
    return { min: 20, max: 60, step: 5 };
  }
  if (food.category === 'Fruits & Légumes' && (food.id === 'avocat')) {
    return { min: 35, max: 140, step: 5 };
  }
  if (food.category === 'Viandes & Poissons') {
    return { min: 60, max: 260, step: 5 };
  }
  if (food.category === 'Féculents & Pains') {
    if (food.id === 'pain-complet' || food.id === 'baguette-tradition') {
      return { min: 30, max: 140, step: 5 };
    }
    return { min: 80, max: 320, step: 5 };
  }
  if (food.id === 'flocons-avoine') {
    return { min: 25, max: 110, step: 5 };
  }
  if (food.category === 'Produits laitiers') {
    return { min: 80, max: 300, step: 5 };
  }
  return {
    min: Math.max(20, Math.round((food.defaultGrams * 0.5) / 5) * 5),
    max: Math.min(350, Math.round((food.defaultGrams * 2) / 5) * 5),
    step: 5,
  };
}

function describeMacroRole(food: FoodItem): string {
  const pScore = food.proteinPer100g * 4;
  const cScore = food.carbsPer100g * 4;
  const fScore = food.fatPer100g * 9;
  if (pScore >= cScore && pScore >= fScore) return 'Boost protéines';
  if (cScore >= pScore && cScore >= fScore) return 'Apport glucides';
  return 'Bons lipides';
}

export function analyzeAndOptimizeMeal(
  mealType: MealType,
  entries: MealEntry[],
  target: MealMacroTarget,
  allFoods: FoodItem[]
): MealOptimizationResult {
  const consumed: MealMacroTotals = entries.reduce(
    (acc, entry) => ({
      calories: Math.round(acc.calories + entry.calories),
      protein: Math.round((acc.protein + entry.protein) * 10) / 10,
      carbs: Math.round((acc.carbs + entry.carbs) * 10) / 10,
      fat: Math.round((acc.fat + entry.fat) * 10) / 10,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const deltas = {
    calories: Math.round(target.calories - consumed.calories),
    protein: Math.round((target.protein - consumed.protein) * 10) / 10,
    carbs: Math.round((target.carbs - consumed.carbs) * 10) / 10,
    fat: Math.round((target.fat - consumed.fat) * 10) / 10,
  };

  const score = computeMatchScore(consumed, target);

  let status: MealOptimizationResult['status'] = 'under';
  if (entries.length === 0) {
    status = 'empty';
  } else if (
    target.calories === 0 ||
    consumed.calories > target.calories * 1.12 ||
    consumed.protein > target.protein * 1.25 ||
    consumed.carbs > target.carbs * 1.25 ||
    consumed.fat > target.fat * 1.25
  ) {
    status = 'over';
  } else if (score >= 82 && Math.abs(deltas.calories) <= Math.max(45, target.calories * 0.12)) {
    status = 'optimal';
  }

  // 1. Calcul d'ajustement des portions existantes
  const portionAdjustments: MealPortionAdjustment[] = [];
  let adjustedTotals: MealMacroTotals | null = null;

  if (entries.length > 0 && target.calories > 0 && status !== 'optimal') {
    const candidates: PortionCandidate[] = entries.map((entry) => {
      const minG = Math.max(5, Math.round((entry.grams * 0.35) / 5) * 5);
      const maxG = Math.min(450, Math.max(100, Math.round((entry.grams * 2.2) / 5) * 5));
      return {
        rate: entry,
        minGrams: minG,
        maxGrams: maxG,
        initialGrams: entry.grams,
        step: 5,
      };
    });

    const solvedGrams = solvePortions(candidates, target);
    let adjCal = 0;
    let adjProt = 0;
    let adjCarbs = 0;
    let adjFat = 0;

    entries.forEach((entry, idx) => {
      const nextG = solvedGrams[idx];
      const m = computeMacrosForGrams(entry, nextG);
      adjCal += m.calories;
      adjProt += m.protein;
      adjCarbs += m.carbs;
      adjFat += m.fat;

      if (Math.abs(nextG - entry.grams) >= 5) {
        portionAdjustments.push({
          entryId: entry.id,
          foodId: entry.foodId,
          name: entry.name,
          emoji: entry.emoji,
          currentGrams: entry.grams,
          recommendedGrams: nextG,
        });
      }
    });

    if (portionAdjustments.length > 0) {
      const preview: MealMacroTotals = {
        calories: Math.round(adjCal),
        protein: Math.round(adjProt * 10) / 10,
        carbs: Math.round(adjCarbs * 10) / 10,
        fat: Math.round(adjFat * 10) / 10,
      };
      if (computeMatchScore(preview, target) > score) {
        adjustedTotals = preview;
      } else {
        portionAdjustments.length = 0;
      }
    }
  }

  // 2. Suggestions d'aliments complémentaires si déficit
  const suggestedAdditions: MealFoodSuggestion[] = [];
  const hasDeficit =
    target.calories > 0 &&
    (deltas.calories >= 45 || deltas.protein >= 8 || deltas.carbs >= 10 || deltas.fat >= 6);

  if (hasDeficit) {
    const existingIds = new Set(entries.map((e) => e.foodId));
    const poolFoods = MEAL_FOOD_POOLS[mealType]
      .map((id) => allFoods.find((f) => f.id === id))
      .filter((f): f is FoodItem => (f ? !existingIds.has(f.id) : false));

    const needP = Math.max(0, deltas.protein);
    const needC = Math.max(0, deltas.carbs);
    const needF = Math.max(0, deltas.fat);
    const needK = Math.max(0, deltas.calories);

    const deficitTarget = {
      calories: needK,
      protein: needP,
      carbs: needC,
      fat: needF,
    };

    const chosen: FoodItem[] = [];
    let rem = { ...deficitTarget };

    for (let slot = 0; slot < 3; slot++) {
      if (rem.calories < 45 && rem.protein < 6 && rem.carbs < 8 && rem.fat < 5) break;

      let bestFood: FoodItem | null = null;
      let bestGain = -Infinity;

      for (const food of poolFoods) {
        if (chosen.some((c) => c.id === food.id)) continue;
        const sample = computeMacrosForGrams(food, food.defaultGrams);
        const gain =
          Math.min(rem.protein, sample.protein) * 4.5 +
          Math.min(rem.carbs, sample.carbs) * 3.8 +
          Math.min(rem.fat, sample.fat) * 8.2 -
          Math.max(0, sample.calories - Math.max(rem.calories, 80)) * 0.45 -
          Math.max(0, sample.fat - rem.fat - 4) * 5;

        if (gain > bestGain) {
          bestGain = gain;
          bestFood = food;
        }
      }

      if (!bestFood || bestGain <= 12) break;
      chosen.push(bestFood);
      const sample = computeMacrosForGrams(bestFood, bestFood.defaultGrams);
      rem = {
        calories: Math.max(0, rem.calories - sample.calories),
        protein: Math.max(0, rem.protein - sample.protein),
        carbs: Math.max(0, rem.carbs - sample.carbs),
        fat: Math.max(0, rem.fat - sample.fat),
      };
    }

    if (chosen.length > 0) {
      const candidates: PortionCandidate[] = chosen.map((food) => {
        const b = getBoundsForFood(food);
        return {
          rate: food,
          minGrams: b.min,
          maxGrams: b.max,
          initialGrams: food.defaultGrams,
          step: b.step,
        };
      });

      const gramsList = solvePortions(candidates, deficitTarget);
      chosen.forEach((food, idx) => {
        const g = gramsList[idx];
        const m = computeMacrosForGrams(food, g);
        suggestedAdditions.push({
          food,
          grams: g,
          ...m,
          reason: describeMacroRole(food),
        });
      });
    }
  }

  return {
    mealType,
    consumed,
    target,
    deltas,
    score,
    status,
    portionAdjustments,
    adjustedTotals,
    suggestedAdditions,
  };
}

// --- Générateur de menus personnalisés ---

export const DIET_STYLE_META: Record<
  MenuDietStyle,
  { label: string; subtitle: string; badge: string }
> = {
  equilibre: {
    label: 'Équilibré',
    subtitle: 'Cuisine variée & aliments du quotidien',
    badge: 'Complet',
  },
  proteine: {
    label: 'Haute Protéine',
    subtitle: 'Optimisé récupération & satiété',
    badge: '+Protéines',
  },
  vegetarien: {
    label: 'Végétarien',
    subtitle: 'Tofu, œufs, légumineuses & laitiers',
    badge: 'Végé',
  },
  express: {
    label: 'Express',
    subtitle: 'Prêt en moins de 10 minutes',
    badge: 'Rapide',
  },
};

interface TemplateIngredientSpec {
  foodId: string;
  defaultGrams: number;
  minGrams: number;
  maxGrams: number;
}

interface MealTemplate {
  title: string;
  ingredients: TemplateIngredientSpec[];
}

const MENU_TEMPLATES: Record<MenuDietStyle, Record<MealType, MealTemplate[]>> = {
  equilibre: {
    breakfast: [
      {
        title: 'Bol Skyr, avoine & myrtilles',
        ingredients: [
          { foodId: 'skyr-nature', defaultGrams: 160, minGrams: 100, maxGrams: 280 },
          { foodId: 'flocons-avoine', defaultGrams: 45, minGrams: 25, maxGrams: 95 },
          { foodId: 'myrtilles', defaultGrams: 80, minGrams: 40, maxGrams: 140 },
          { foodId: 'amandes', defaultGrams: 15, minGrams: 5, maxGrams: 35 },
        ],
      },
      {
        title: 'Tartines complètes, œufs & avocat',
        ingredients: [
          { foodId: 'pain-complet', defaultGrams: 70, minGrams: 35, maxGrams: 130 },
          { foodId: 'oeuf-entier', defaultGrams: 120, minGrams: 60, maxGrams: 180 },
          { foodId: 'avocat', defaultGrams: 60, minGrams: 30, maxGrams: 110 },
        ],
      },
      {
        title: 'Fromage blanc, banane & purée cacahuète',
        ingredients: [
          { foodId: 'fromage-blanc', defaultGrams: 180, minGrams: 100, maxGrams: 280 },
          { foodId: 'banane', defaultGrams: 110, minGrams: 60, maxGrams: 160 },
          { foodId: 'flocons-avoine', defaultGrams: 35, minGrams: 20, maxGrams: 80 },
          { foodId: 'beurre-cacahuete', defaultGrams: 15, minGrams: 5, maxGrams: 30 },
        ],
      },
    ],
    lunch: [
      {
        title: 'Poulet grillé, riz basmati & brocolis',
        ingredients: [
          { foodId: 'poulet-grille', defaultGrams: 150, minGrams: 80, maxGrams: 240 },
          { foodId: 'riz-basmati', defaultGrams: 180, minGrams: 80, maxGrams: 300 },
          { foodId: 'brocolis', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Pavé de saumon, quinoa & haricots verts',
        ingredients: [
          { foodId: 'saumon-pave', defaultGrams: 140, minGrams: 80, maxGrams: 220 },
          { foodId: 'quinoa-cuit', defaultGrams: 170, minGrams: 80, maxGrams: 280 },
          { foodId: 'haricots-verts', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
        ],
      },
      {
        title: 'Steak 5%, patate douce & salade verte',
        ingredients: [
          { foodId: 'steak-hache-5', defaultGrams: 140, minGrams: 80, maxGrams: 230 },
          { foodId: 'patate-douce', defaultGrams: 210, minGrams: 100, maxGrams: 340 },
          { foodId: 'salade-verte', defaultGrams: 80, minGrams: 50, maxGrams: 140 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
    ],
    dinner: [
      {
        title: 'Cabillaud vapeur, ratatouille & riz basmati',
        ingredients: [
          { foodId: 'cabillaud', defaultGrams: 160, minGrams: 90, maxGrams: 260 },
          { foodId: 'ratatouille', defaultGrams: 220, minGrams: 120, maxGrams: 300 },
          { foodId: 'riz-basmati', defaultGrams: 130, minGrams: 60, maxGrams: 240 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Escalope de dinde, pâtes complètes & haricots',
        ingredients: [
          { foodId: 'dinde-escalope', defaultGrams: 140, minGrams: 80, maxGrams: 240 },
          { foodId: 'pates-completes', defaultGrams: 160, minGrams: 70, maxGrams: 260 },
          { foodId: 'haricots-verts', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Crevettes, pommes de terre & tomates cerises',
        ingredients: [
          { foodId: 'crevettes', defaultGrams: 140, minGrams: 80, maxGrams: 240 },
          { foodId: 'pomme-de-terre', defaultGrams: 220, minGrams: 100, maxGrams: 340 },
          { foodId: 'tomates-cerises', defaultGrams: 130, minGrams: 70, maxGrams: 200 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
    ],
    snack: [
      {
        title: 'Pomme croquante & amandes',
        ingredients: [
          { foodId: 'pomme', defaultGrams: 150, minGrams: 90, maxGrams: 220 },
          { foodId: 'amandes', defaultGrams: 20, minGrams: 5, maxGrams: 40 },
        ],
      },
      {
        title: 'Skyr & fraises fraîches',
        ingredients: [
          { foodId: 'skyr-nature', defaultGrams: 140, minGrams: 80, maxGrams: 240 },
          { foodId: 'fraises', defaultGrams: 130, minGrams: 60, maxGrams: 220 },
        ],
      },
      {
        title: 'Carrés chocolat noir 70% & banane',
        ingredients: [
          { foodId: 'banane', defaultGrams: 110, minGrams: 60, maxGrams: 160 },
          { foodId: 'chocolat-noir-70', defaultGrams: 15, minGrams: 5, maxGrams: 30 },
        ],
      },
    ],
  },
  proteine: {
    breakfast: [
      {
        title: 'Double Skyr, avoine & myrtilles',
        ingredients: [
          { foodId: 'skyr-nature', defaultGrams: 240, minGrams: 140, maxGrams: 340 },
          { foodId: 'flocons-avoine', defaultGrams: 45, minGrams: 20, maxGrams: 90 },
          { foodId: 'myrtilles', defaultGrams: 75, minGrams: 40, maxGrams: 140 },
          { foodId: 'amandes', defaultGrams: 15, minGrams: 5, maxGrams: 30 },
        ],
      },
      {
        title: 'Omelette jambon blanc & pain complet',
        ingredients: [
          { foodId: 'oeuf-entier', defaultGrams: 150, minGrams: 90, maxGrams: 220 },
          { foodId: 'jambon-blanc', defaultGrams: 80, minGrams: 45, maxGrams: 140 },
          { foodId: 'pain-complet', defaultGrams: 60, minGrams: 30, maxGrams: 110 },
        ],
      },
      {
        title: 'Fromage blanc protéiné, banane & cacahuète',
        ingredients: [
          { foodId: 'fromage-blanc', defaultGrams: 250, minGrams: 150, maxGrams: 340 },
          { foodId: 'banane', defaultGrams: 100, minGrams: 50, maxGrams: 150 },
          { foodId: 'beurre-cacahuete', defaultGrams: 15, minGrams: 5, maxGrams: 30 },
        ],
      },
    ],
    lunch: [
      {
        title: 'Double poulet grillé, quinoa & brocolis',
        ingredients: [
          { foodId: 'poulet-grille', defaultGrams: 190, minGrams: 120, maxGrams: 280 },
          { foodId: 'quinoa-cuit', defaultGrams: 170, minGrams: 80, maxGrams: 280 },
          { foodId: 'brocolis', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Escalope de dinde, riz basmati & haricots',
        ingredients: [
          { foodId: 'dinde-escalope', defaultGrams: 190, minGrams: 110, maxGrams: 280 },
          { foodId: 'riz-basmati', defaultGrams: 170, minGrams: 70, maxGrams: 280 },
          { foodId: 'haricots-verts', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Steak haché 5%, lentilles & tomates cerises',
        ingredients: [
          { foodId: 'steak-hache-5', defaultGrams: 175, minGrams: 100, maxGrams: 260 },
          { foodId: 'lentilles-vertes', defaultGrams: 160, minGrams: 80, maxGrams: 260 },
          { foodId: 'tomates-cerises', defaultGrams: 130, minGrams: 70, maxGrams: 200 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
    ],
    dinner: [
      {
        title: 'Dos de cabillaud, patate douce & brocolis',
        ingredients: [
          { foodId: 'cabillaud', defaultGrams: 210, minGrams: 120, maxGrams: 300 },
          { foodId: 'patate-douce', defaultGrams: 180, minGrams: 80, maxGrams: 280 },
          { foodId: 'brocolis', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Thon au naturel, pois chiches & salade',
        ingredients: [
          { foodId: 'thon-naturel', defaultGrams: 160, minGrams: 90, maxGrams: 240 },
          { foodId: 'pois-chiches', defaultGrams: 140, minGrams: 60, maxGrams: 220 },
          { foodId: 'salade-verte', defaultGrams: 90, minGrams: 50, maxGrams: 150 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Crevettes, riz basmati & ratatouille',
        ingredients: [
          { foodId: 'crevettes', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'riz-basmati', defaultGrams: 130, minGrams: 60, maxGrams: 220 },
          { foodId: 'ratatouille', defaultGrams: 200, minGrams: 100, maxGrams: 280 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
    ],
    snack: [
      {
        title: 'Skyr nature & amandes croquantes',
        ingredients: [
          { foodId: 'skyr-nature', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'amandes', defaultGrams: 15, minGrams: 5, maxGrams: 30 },
        ],
      },
      {
        title: 'Œuf dur & pain complet',
        ingredients: [
          { foodId: 'oeuf-entier', defaultGrams: 120, minGrams: 60, maxGrams: 180 },
          { foodId: 'pain-complet', defaultGrams: 40, minGrams: 20, maxGrams: 80 },
        ],
      },
      {
        title: 'Fromage blanc & myrtilles',
        ingredients: [
          { foodId: 'fromage-blanc', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'myrtilles', defaultGrams: 70, minGrams: 35, maxGrams: 120 },
        ],
      },
    ],
  },
  vegetarien: {
    breakfast: [
      {
        title: 'Porridge yaourt grec, avoine & fraises',
        ingredients: [
          { foodId: 'yaourt-grec', defaultGrams: 150, minGrams: 90, maxGrams: 240 },
          { foodId: 'flocons-avoine', defaultGrams: 45, minGrams: 25, maxGrams: 95 },
          { foodId: 'fraises', defaultGrams: 120, minGrams: 60, maxGrams: 200 },
          { foodId: 'miel-fleurs', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Tartines avocat, œufs & tomates cerises',
        ingredients: [
          { foodId: 'pain-complet', defaultGrams: 70, minGrams: 35, maxGrams: 130 },
          { foodId: 'oeuf-entier', defaultGrams: 120, minGrams: 60, maxGrams: 180 },
          { foodId: 'avocat', defaultGrams: 65, minGrams: 30, maxGrams: 110 },
        ],
      },
      {
        title: 'Skyr, banane & beurre de cacahuète',
        ingredients: [
          { foodId: 'skyr-nature', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'banane', defaultGrams: 110, minGrams: 60, maxGrams: 160 },
          { foodId: 'beurre-cacahuete', defaultGrams: 15, minGrams: 5, maxGrams: 35 },
        ],
      },
    ],
    lunch: [
      {
        title: 'Tofu ferme doré, quinoa & brocolis',
        ingredients: [
          { foodId: 'tofu-ferme', defaultGrams: 160, minGrams: 90, maxGrams: 260 },
          { foodId: 'quinoa-cuit', defaultGrams: 180, minGrams: 80, maxGrams: 300 },
          { foodId: 'brocolis', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Lentilles du Puy, riz basmati & ratatouille',
        ingredients: [
          { foodId: 'lentilles-vertes', defaultGrams: 190, minGrams: 100, maxGrams: 300 },
          { foodId: 'riz-basmati', defaultGrams: 140, minGrams: 60, maxGrams: 240 },
          { foodId: 'ratatouille', defaultGrams: 200, minGrams: 100, maxGrams: 280 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Pois chiches rôtis, patate douce & mozzarella',
        ingredients: [
          { foodId: 'pois-chiches', defaultGrams: 170, minGrams: 90, maxGrams: 270 },
          { foodId: 'patate-douce', defaultGrams: 190, minGrams: 80, maxGrams: 300 },
          { foodId: 'mozzarella', defaultGrams: 60, minGrams: 30, maxGrams: 110 },
          { foodId: 'salade-verte', defaultGrams: 80, minGrams: 50, maxGrams: 140 },
        ],
      },
    ],
    dinner: [
      {
        title: 'Œufs pochés, pâtes complètes & haricots verts',
        ingredients: [
          { foodId: 'oeuf-entier', defaultGrams: 120, minGrams: 60, maxGrams: 200 },
          { foodId: 'pates-completes', defaultGrams: 160, minGrams: 70, maxGrams: 260 },
          { foodId: 'haricots-verts', defaultGrams: 180, minGrams: 100, maxGrams: 260 },
          { foodId: 'comte-aop', defaultGrams: 25, minGrams: 10, maxGrams: 50 },
        ],
      },
      {
        title: 'Tofu mariné, pommes de terre & tomates cerises',
        ingredients: [
          { foodId: 'tofu-ferme', defaultGrams: 160, minGrams: 90, maxGrams: 260 },
          { foodId: 'pomme-de-terre', defaultGrams: 210, minGrams: 100, maxGrams: 320 },
          { foodId: 'tomates-cerises', defaultGrams: 140, minGrams: 70, maxGrams: 200 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Salade pois chiches, mozzarella & pain complet',
        ingredients: [
          { foodId: 'pois-chiches', defaultGrams: 160, minGrams: 80, maxGrams: 260 },
          { foodId: 'mozzarella', defaultGrams: 70, minGrams: 35, maxGrams: 120 },
          { foodId: 'pain-complet', defaultGrams: 50, minGrams: 25, maxGrams: 100 },
          { foodId: 'tomates-cerises', defaultGrams: 140, minGrams: 70, maxGrams: 200 },
        ],
      },
    ],
    snack: [
      {
        title: 'Pomme & purée de cacahuètes',
        ingredients: [
          { foodId: 'pomme', defaultGrams: 150, minGrams: 90, maxGrams: 220 },
          { foodId: 'beurre-cacahuete', defaultGrams: 15, minGrams: 5, maxGrams: 35 },
        ],
      },
      {
        title: 'Skyr & myrtilles',
        ingredients: [
          { foodId: 'skyr-nature', defaultGrams: 150, minGrams: 90, maxGrams: 240 },
          { foodId: 'myrtilles', defaultGrams: 80, minGrams: 40, maxGrams: 140 },
        ],
      },
      {
        title: 'Amandes & chocolat noir 70%',
        ingredients: [
          { foodId: 'amandes', defaultGrams: 20, minGrams: 5, maxGrams: 35 },
          { foodId: 'chocolat-noir-70', defaultGrams: 15, minGrams: 5, maxGrams: 30 },
        ],
      },
    ],
  },
  express: {
    breakfast: [
      {
        title: 'Bol express Skyr, avoine & banane',
        ingredients: [
          { foodId: 'skyr-nature', defaultGrams: 170, minGrams: 100, maxGrams: 260 },
          { foodId: 'flocons-avoine', defaultGrams: 45, minGrams: 20, maxGrams: 90 },
          { foodId: 'banane', defaultGrams: 100, minGrams: 50, maxGrams: 150 },
        ],
      },
      {
        title: 'Tartine pain complet, beurre cacahuète & fraises',
        ingredients: [
          { foodId: 'pain-complet', defaultGrams: 65, minGrams: 35, maxGrams: 120 },
          { foodId: 'beurre-cacahuete', defaultGrams: 20, minGrams: 5, maxGrams: 35 },
          { foodId: 'fraises', defaultGrams: 120, minGrams: 60, maxGrams: 180 },
        ],
      },
      {
        title: 'Yaourt grec, myrtilles & amandes',
        ingredients: [
          { foodId: 'yaourt-grec', defaultGrams: 160, minGrams: 90, maxGrams: 240 },
          { foodId: 'myrtilles', defaultGrams: 80, minGrams: 40, maxGrams: 140 },
          { foodId: 'amandes', defaultGrams: 20, minGrams: 5, maxGrams: 35 },
        ],
      },
    ],
    lunch: [
      {
        title: 'Assiette froide thon, quinoa & tomates cerises',
        ingredients: [
          { foodId: 'thon-naturel', defaultGrams: 140, minGrams: 80, maxGrams: 220 },
          { foodId: 'quinoa-cuit', defaultGrams: 170, minGrams: 80, maxGrams: 280 },
          { foodId: 'tomates-cerises', defaultGrams: 130, minGrams: 70, maxGrams: 200 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
      {
        title: 'Jambon blanc, pain complet, avocat & salade',
        ingredients: [
          { foodId: 'jambon-blanc', defaultGrams: 120, minGrams: 60, maxGrams: 200 },
          { foodId: 'pain-complet', defaultGrams: 75, minGrams: 40, maxGrams: 130 },
          { foodId: 'avocat', defaultGrams: 65, minGrams: 30, maxGrams: 110 },
          { foodId: 'salade-verte', defaultGrams: 80, minGrams: 40, maxGrams: 140 },
        ],
      },
      {
        title: 'Salade César express & œufs durs',
        ingredients: [
          { foodId: 'salade-cesar', defaultGrams: 260, minGrams: 150, maxGrams: 380 },
          { foodId: 'oeuf-entier', defaultGrams: 60, minGrams: 60, maxGrams: 120 },
        ],
      },
    ],
    dinner: [
      {
        title: 'Œufs durs, ratatouille & pain complet',
        ingredients: [
          { foodId: 'oeuf-entier', defaultGrams: 120, minGrams: 60, maxGrams: 200 },
          { foodId: 'ratatouille', defaultGrams: 220, minGrams: 120, maxGrams: 300 },
          { foodId: 'pain-complet', defaultGrams: 65, minGrams: 30, maxGrams: 120 },
          { foodId: 'comte-aop', defaultGrams: 25, minGrams: 10, maxGrams: 45 },
        ],
      },
      {
        title: 'Crevettes prêtes, avocat & tomates cerises',
        ingredients: [
          { foodId: 'crevettes', defaultGrams: 160, minGrams: 90, maxGrams: 240 },
          { foodId: 'avocat', defaultGrams: 70, minGrams: 35, maxGrams: 120 },
          { foodId: 'pain-complet', defaultGrams: 60, minGrams: 30, maxGrams: 110 },
          { foodId: 'tomates-cerises', defaultGrams: 130, minGrams: 70, maxGrams: 200 },
        ],
      },
      {
        title: 'Mozzarella, pois chiches & salade verte',
        ingredients: [
          { foodId: 'mozzarella', defaultGrams: 80, minGrams: 40, maxGrams: 130 },
          { foodId: 'pois-chiches', defaultGrams: 150, minGrams: 80, maxGrams: 240 },
          { foodId: 'salade-verte', defaultGrams: 90, minGrams: 50, maxGrams: 150 },
          { foodId: 'huile-olive', defaultGrams: 10, minGrams: 5, maxGrams: 20 },
        ],
      },
    ],
    snack: [
      {
        title: 'Pomme & amandes',
        ingredients: [
          { foodId: 'pomme', defaultGrams: 150, minGrams: 90, maxGrams: 220 },
          { foodId: 'amandes', defaultGrams: 20, minGrams: 5, maxGrams: 35 },
        ],
      },
      {
        title: 'Banane & Skyr',
        ingredients: [
          { foodId: 'skyr-nature', defaultGrams: 140, minGrams: 80, maxGrams: 220 },
          { foodId: 'banane', defaultGrams: 100, minGrams: 50, maxGrams: 150 },
        ],
      },
      {
        title: 'Fromage blanc & miel de fleurs',
        ingredients: [
          { foodId: 'fromage-blanc', defaultGrams: 160, minGrams: 90, maxGrams: 240 },
          { foodId: 'miel-fleurs', defaultGrams: 15, minGrams: 5, maxGrams: 25 },
        ],
      },
    ],
  },
};

export interface GeneratedMenuItem {
  food: FoodItem;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface GeneratedMealPlan {
  mealType: MealType;
  title: string;
  variantIndex: number;
  items: GeneratedMenuItem[];
  totals: MealMacroTotals;
  target: MealMacroTarget;
  matchScore: number;
}

export interface GeneratedDayMenu {
  style: MenuDietStyle;
  meals: Record<MealType, GeneratedMealPlan>;
  totals: MealMacroTotals;
}

export function generateMealPlanForType(
  allFoods: FoodItem[],
  mealType: MealType,
  target: MealMacroTarget,
  style: MenuDietStyle,
  variantIndex: number = 0
): GeneratedMealPlan {
  const templates = MENU_TEMPLATES[style][mealType];
  const safeIdx = ((variantIndex % templates.length) + templates.length) % templates.length;
  const template = templates[safeIdx];

  if (target.calories <= 0 || target.pct <= 0) {
    return {
      mealType,
      title: 'Aucune collation planifiée (0 %)',
      variantIndex: safeIdx,
      items: [],
      totals: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      target,
      matchScore: 100,
    };
  }

  const lookupFood = (id: string) =>
    allFoods.find((f) => f.id === id) ?? FRENCH_FOODS_DB.find((f) => f.id === id);

  const resolvedSpecs = template.ingredients
    .map((spec) => ({ spec, food: lookupFood(spec.foodId) }))
    .filter((pair): pair is { spec: TemplateIngredientSpec; food: FoodItem } => Boolean(pair.food));

  const candidates: PortionCandidate[] = resolvedSpecs.map(({ spec, food }) => ({
    rate: food,
    minGrams: spec.minGrams,
    maxGrams: spec.maxGrams,
    initialGrams: spec.defaultGrams,
    step: 5,
  }));

  const solvedGrams = solvePortions(candidates, target);

  let cal = 0;
  let prot = 0;
  let carbs = 0;
  let fat = 0;

  const items: GeneratedMenuItem[] = resolvedSpecs.map(({ food }, idx) => {
    const g = solvedGrams[idx];
    const m = computeMacrosForGrams(food, g);
    cal += m.calories;
    prot += m.protein;
    carbs += m.carbs;
    fat += m.fat;
    return {
      food,
      grams: g,
      ...m,
    };
  });

  const totals: MealMacroTotals = {
    calories: Math.round(cal),
    protein: Math.round(prot * 10) / 10,
    carbs: Math.round(carbs * 10) / 10,
    fat: Math.round(fat * 10) / 10,
  };

  return {
    mealType,
    title: template.title,
    variantIndex: safeIdx,
    items,
    totals,
    target,
    matchScore: computeMatchScore(totals, target),
  };
}

export function generatePersonalizedMenu(
  allFoods: FoodItem[],
  mealTargets: Record<MealType, MealMacroTarget>,
  style: MenuDietStyle,
  variantOffsets: Record<MealType, number>
): GeneratedDayMenu {
  const meals = {} as Record<MealType, GeneratedMealPlan>;
  let cal = 0;
  let prot = 0;
  let carbs = 0;
  let fat = 0;

  for (const mealType of MEAL_ORDER) {
    const plan = generateMealPlanForType(
      allFoods,
      mealType,
      mealTargets[mealType],
      style,
      variantOffsets[mealType] ?? 0
    );
    meals[mealType] = plan;
    cal += plan.totals.calories;
    prot += plan.totals.protein;
    carbs += plan.totals.carbs;
    fat += plan.totals.fat;
  }

  return {
    style,
    meals,
    totals: {
      calories: Math.round(cal),
      protein: Math.round(prot * 10) / 10,
      carbs: Math.round(carbs * 10) / 10,
      fat: Math.round(fat * 10) / 10,
    },
  };
}
