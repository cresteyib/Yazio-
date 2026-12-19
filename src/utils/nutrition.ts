import type {
  ActivityLevel,
  CustomMacroTargets,
  FoodItem,
  GarminDailyEnergy,
  GarminSyncConfig,
  MealEntry,
  MealMacroDistribution,
  MealMacroTarget,
  MealType,
  NutritionGoals,
  UserProfile,
  WeightGoal,
} from '../types';
import { computeGarminDynamicGoals } from './garminSync';

export const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export const DEFAULT_MEAL_DISTRIBUTION: MealMacroDistribution = {
  breakfast: 25,
  lunch: 35,
  dinner: 30,
  snack: 10,
};

export const MEAL_META: Record<
  MealType,
  {
    label: string;
    shortLabel: string;
    emoji: string;
    recommendedRange: string;
  }
> = {
  breakfast: {
    label: 'Petit-déjeuner',
    shortLabel: 'Petit-déj',
    emoji: '🥐',
    recommendedRange: '25 % des apports',
  },
  lunch: {
    label: 'Déjeuner',
    shortLabel: 'Déjeuner',
    emoji: '🍽️',
    recommendedRange: '35 % des apports',
  },
  dinner: {
    label: 'Dîner',
    shortLabel: 'Dîner',
    emoji: '🥗',
    recommendedRange: '30 % des apports',
  },
  snack: {
    label: 'Collations',
    shortLabel: 'Collations',
    emoji: '🍎',
    recommendedRange: '10 % des apports',
  },
};

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, { factor: number; label: string; desc: string }> = {
  sedentary: { factor: 1.2, label: 'Sédentaire', desc: 'Bureau, peu ou pas de sport' },
  light: { factor: 1.375, label: 'Légèrement actif', desc: 'Sport léger 1 à 3 j/semaine' },
  moderate: { factor: 1.55, label: 'Modérément actif', desc: 'Sport modéré 3 à 5 j/semaine' },
  active: { factor: 1.725, label: 'Très actif', desc: 'Sport intense 6 à 7 j/semaine' },
  very_active: { factor: 1.9, label: 'Athlète', desc: 'Entraînement physique quotidien' },
};

export const GOAL_ADJUSTMENTS: Record<WeightGoal, { kcalDelta: number; label: string; desc: string }> = {
  lose: { kcalDelta: -500, label: 'Perte de poids', desc: 'Déficit contrôlé (-500 kcal)' },
  maintain: { kcalDelta: 0, label: 'Maintien', desc: 'Équilibre énergétique' },
  gain: { kcalDelta: 300, label: 'Prise de muscle', desc: 'Surplus maîtrisé (+300 kcal)' },
};

/**
 * Équation de Mifflin-St Jeor + répartition des macronutriments
 */
export function calculateNutritionGoals(profile: UserProfile): NutritionGoals {
  const genderConstant = profile.gender === 'male' ? 5 : -161;
  const bmr = Math.round(10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age + genderConstant);
  const multiplier = ACTIVITY_MULTIPLIERS[profile.activityLevel].factor;
  const tdee = Math.round(bmr * multiplier);
  const delta = GOAL_ADJUSTMENTS[profile.goal].kcalDelta;
  const minSafe = profile.gender === 'male' ? 1400 : 1200;
  const calories = Math.max(minSafe, Math.round(tdee + delta));

  let carbsRatio = 0.45;
  let proteinRatio = 0.25;
  let fatRatio = 0.3;

  if (profile.goal === 'lose') {
    carbsRatio = 0.4;
    proteinRatio = 0.3;
    fatRatio = 0.3;
  } else if (profile.goal === 'gain') {
    carbsRatio = 0.45;
    proteinRatio = 0.3;
    fatRatio = 0.25;
  }

  return {
    bmr,
    tdee,
    calories,
    carbs: Math.round((calories * carbsRatio) / 4),
    protein: Math.round((calories * proteinRatio) / 4),
    fat: Math.round((calories * fatRatio) / 9),
  };
}

/**
 * Résout les objectifs nutritionnels finaux : Garmin Connect dynamique, Mifflin-St Jeor ou objectifs personnalisés P/G/L
 */
export function resolveNutritionGoals(
  profile: UserProfile,
  customMacros?: CustomMacroTargets,
  garminEnergy?: GarminDailyEnergy | null,
  garminConfig?: GarminSyncConfig
): NutritionGoals {
  if (garminConfig?.enabled && garminEnergy && garminEnergy.hasData) {
    return computeGarminDynamicGoals(profile, garminEnergy, garminConfig, customMacros);
  }

  const base = calculateNutritionGoals(profile);
  if (!customMacros?.enabled) {
    return base;
  }

  const protein = Math.max(20, Math.min(450, Math.round(customMacros.protein)));
  const carbs = Math.max(10, Math.min(700, Math.round(customMacros.carbs)));
  const fat = Math.max(15, Math.min(250, Math.round(customMacros.fat)));
  const calories = Math.round(protein * 4 + carbs * 4 + fat * 9);

  return {
    bmr: base.bmr,
    tdee: base.tdee,
    calories,
    carbs,
    protein,
    fat,
  };
}

/**
 * Calcule la cible calorique et macro (P/G/L) pour chacun des 4 repas
 */
export function calculateMealTargets(
  goals: NutritionGoals,
  distribution: MealMacroDistribution
): Record<MealType, MealMacroTarget> {
  const rawTotal = MEAL_ORDER.reduce((sum, meal) => sum + Math.max(0, distribution[meal] ?? 0), 0);
  const safeTotal = rawTotal > 0 ? rawTotal : 100;

  const normalizedPct: Record<MealType, number> = {
    breakfast: Math.round(((distribution.breakfast ?? 25) / safeTotal) * 100),
    lunch: Math.round(((distribution.lunch ?? 35) / safeTotal) * 100),
    dinner: Math.round(((distribution.dinner ?? 30) / safeTotal) * 100),
    snack: Math.round(((distribution.snack ?? 10) / safeTotal) * 100),
  };

  // Trouver le repas principal pour absorber les restes d'arrondi
  let primaryMeal: MealType = 'lunch';
  let maxPct = -1;
  for (const m of MEAL_ORDER) {
    if (normalizedPct[m] > maxPct) {
      maxPct = normalizedPct[m];
      primaryMeal = m;
    }
  }

  const pctSum = MEAL_ORDER.reduce((sum, m) => sum + normalizedPct[m], 0);
  if (pctSum !== 100) {
    normalizedPct[primaryMeal] += 100 - pctSum;
  }

  const result = {} as Record<MealType, MealMacroTarget>;
  let sumCal = 0;
  let sumProt = 0;
  let sumCarbs = 0;
  let sumFat = 0;

  for (const meal of MEAL_ORDER) {
    const pct = normalizedPct[meal];
    const ratio = pct / 100;
    const protein = pct === 0 ? 0 : Math.round(goals.protein * ratio);
    const carbs = pct === 0 ? 0 : Math.round(goals.carbs * ratio);
    const fat = pct === 0 ? 0 : Math.round(goals.fat * ratio);
    const calories = pct === 0 ? 0 : Math.round(goals.calories * ratio);

    result[meal] = { pct, calories, protein, carbs, fat };
    sumCal += calories;
    sumProt += protein;
    sumCarbs += carbs;
    sumFat += fat;
  }

  result[primaryMeal] = {
    ...result[primaryMeal],
    calories: Math.max(0, result[primaryMeal].calories + (goals.calories - sumCal)),
    protein: Math.max(0, result[primaryMeal].protein + (goals.protein - sumProt)),
    carbs: Math.max(0, result[primaryMeal].carbs + (goals.carbs - sumCarbs)),
    fat: Math.max(0, result[primaryMeal].fat + (goals.fat - sumFat)),
  };

  return result;
}

/**
 * Rééquilibre les 4 repas par pas de 5 % pour maintenir un total exact de 100 %
 */
export function rebalanceMealDistribution(
  current: MealMacroDistribution,
  changedMeal: MealType,
  requestedPct: number
): MealMacroDistribution {
  const snapped = Math.round(requestedPct / 5) * 5;
  const clampedTarget = Math.max(0, Math.min(70, snapped));
  const next: MealMacroDistribution = { ...current, [changedMeal]: clampedTarget };
  const others = MEAL_ORDER.filter((m) => m !== changedMeal);
  const targetOtherSum = 100 - clampedTarget;
  const origOtherSum = others.reduce((s, m) => s + Math.max(0, current[m] ?? 0), 0);

  if (origOtherSum === 0) {
    let rem = targetOtherSum;
    for (const m of others) {
      const share = Math.min(70, Math.floor(rem / 5 / Math.max(1, others.length)) * 5);
      next[m] = share;
      rem -= share;
    }
    for (const m of others) {
      if (rem <= 0) break;
      const add = Math.min(rem, 70 - next[m]);
      next[m] += add;
      rem -= add;
    }
    return next;
  }

  const rawValues = others.map((m) => {
    const raw = (Math.max(0, current[m] ?? 0) / origOtherSum) * targetOtherSum;
    const floored = Math.min(70, Math.floor(raw / 5) * 5);
    return { meal: m, raw, floored, rem: raw - floored };
  });

  let assigned = rawValues.reduce((s, item) => s + item.floored, 0);
  for (const item of rawValues) {
    next[item.meal] = item.floored;
  }

  const byRemainder = [...rawValues].sort((a, b) => b.rem - a.rem);
  while (assigned < targetOtherSum) {
    let progressed = false;
    for (const item of byRemainder) {
      if (assigned >= targetOtherSum) break;
      if (next[item.meal] + 5 <= 70) {
        next[item.meal] += 5;
        assigned += 5;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  return next;
}

export function computeMacrosForGrams(
  food: Pick<FoodItem, 'caloriesPer100g' | 'carbsPer100g' | 'proteinPer100g' | 'fatPer100g'>,
  grams: number
) {
  const ratio = Math.max(0, grams) / 100;
  return {
    calories: Math.round(food.caloriesPer100g * ratio),
    carbs: Math.round(food.carbsPer100g * ratio * 10) / 10,
    protein: Math.round(food.proteinPer100g * ratio * 10) / 10,
    fat: Math.round(food.fatPer100g * ratio * 10) / 10,
  };
}

export function createMealEntryFromFood(
  food: FoodItem,
  grams: number,
  source: MealEntry['source'] = 'database'
): MealEntry {
  const safeGrams = Math.max(1, Math.round(grams));
  const macros = computeMacrosForGrams(food, safeGrams);
  return {
    id: `entry_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    foodId: food.id,
    name: food.name,
    brand: food.brand,
    emoji: food.emoji,
    grams: safeGrams,
    ...macros,
    caloriesPer100g: food.caloriesPer100g,
    carbsPer100g: food.carbsPer100g,
    proteinPer100g: food.proteinPer100g,
    fatPer100g: food.fatPer100g,
    source,
  };
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

export function addDays(dateKey: string, delta: number): string {
  const dt = parseDateKey(dateKey);
  dt.setDate(dt.getDate() + delta);
  return toDateKey(dt);
}

export function getRelativeDateLabel(dateKey: string, todayKey: string = toDateKey()): string {
  if (dateKey === todayKey) return "Aujourd'hui";
  if (dateKey === addDays(todayKey, -1)) return 'Hier';
  if (dateKey === addDays(todayKey, 1)) return 'Demain';

  const dt = parseDateKey(dateKey);
  const raw = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(dt);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function getFullDateFr(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  const raw = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(dt);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function getShortDayFr(dateKey: string): { weekday: string; dayNum: number } {
  const dt = parseDateKey(dateKey);
  const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
    .format(dt)
    .replace('.', '')
    .slice(0, 3);
  return {
    weekday: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    dayNum: dt.getDate(),
  };
}

export function getWeekStrip(centerDateKey: string): string[] {
  return [-3, -2, -1, 0, 1, 2, 3].map((offset) => addDays(centerDateKey, offset));
}

export function getCalendarMonthDays(year: number, monthIndex: number): Array<string | null> {
  const firstDay = new Date(year, monthIndex, 1, 12, 0, 0);
  // Lundi = 0 ... Dimanche = 6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells: Array<string | null> = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(toDateKey(new Date(year, monthIndex, day, 12, 0, 0)));
  }
  return cells;
}

export function formatMonthYearFr(year: number, monthIndex: number): string {
  const raw = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(
    new Date(year, monthIndex, 1, 12, 0, 0)
  );
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function calculateBmi(weightKg: number, heightCm: number): { value: number; label: string } {
  const hM = heightCm / 100;
  if (hM <= 0) return { value: 0, label: '—' };
  const bmi = Math.round((weightKg / (hM * hM)) * 10) / 10;
  let label = 'Corpulence normale';
  if (bmi < 18.5) label = 'Insuffisance pondérale';
  else if (bmi >= 25 && bmi < 30) label = 'Surpoids';
  else if (bmi >= 30) label = 'Obésité modérée';
  return { value: bmi, label };
}
