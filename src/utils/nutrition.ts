import type { ActivityLevel, FoodItem, MealEntry, MealType, NutritionGoals, UserProfile, WeightGoal } from '../types';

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
