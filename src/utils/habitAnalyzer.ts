import type {
  BreakfastSuggestion,
  DayLog,
  FoodItem,
  FoodUsageStat,
  FrequentFoodItem,
  MealEntry,
  SuggestedBreakfastItem,
} from '../types';
import { computeMacrosForGrams, MEAL_ORDER } from './nutrition';

function entryToFallbackFood(entry: MealEntry): FoodItem {
  return {
    id: entry.foodId,
    name: entry.name,
    brand: entry.brand,
    emoji: entry.emoji,
    category: 'Personnalisé',
    caloriesPer100g: entry.caloriesPer100g,
    carbsPer100g: entry.carbsPer100g,
    proteinPer100g: entry.proteinPer100g,
    fatPer100g: entry.fatPer100g,
    defaultGrams: entry.grams,
    portionLabel: `${entry.grams} g`,
  };
}

function roundTo5(grams: number): number {
  return Math.max(10, Math.round(grams / 5) * 5);
}

/**
 * Calcule les aliments les plus fréquemment enregistrés par l'utilisateur
 */
export function getFrequentFoods(
  allFoods: FoodItem[],
  days: Record<string, DayLog>,
  foodUsage: Record<string, FoodUsageStat>,
  limit: number = 8
): FrequentFoodItem[] {
  const foodMap = new Map<string, FoodItem>();
  for (const food of allFoods) {
    foodMap.set(food.id, food);
  }

  const historyStats = new Map<string, { count: number; lastDate: string; lastGrams: number }>();

  const sortedDays = Object.values(days).sort((a, b) => a.date.localeCompare(b.date));
  for (const day of sortedDays) {
    for (const mealType of MEAL_ORDER) {
      for (const entry of day.meals[mealType]) {
        const prev = historyStats.get(entry.foodId);
        historyStats.set(entry.foodId, {
          count: (prev?.count ?? 0) + 1,
          lastDate: day.date,
          lastGrams: entry.grams,
        });
      }
    }
  }

  const allIds = new Set<string>([
    ...Object.keys(foodUsage),
    ...Array.from(historyStats.keys()),
  ]);

  const ranked: Array<FrequentFoodItem & { sortTs: number }> = [];

  for (const foodId of allIds) {
    const food = foodMap.get(foodId);
    if (!food) continue;

    const explicitStat = foodUsage[foodId];
    const hist = historyStats.get(foodId);

    const count = Math.max(explicitStat?.count ?? 0, hist?.count ?? 0);
    if (count <= 0) continue;

    const histTs = hist ? new Date(`${hist.lastDate}T12:00:00`).getTime() : 0;
    const explicitTs = explicitStat?.lastUsedAt ?? 0;
    const sortTs = Math.max(histTs, explicitTs);

    const preferredGrams =
      explicitTs >= histTs && explicitStat?.lastGrams
        ? explicitStat.lastGrams
        : hist?.lastGrams ?? food.defaultGrams;

    ranked.push({
      food,
      count,
      preferredGrams: roundTo5(preferredGrams),
      sortTs,
    });
  }

  ranked.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (b.sortTs !== a.sortTs) return b.sortTs - a.sortTs;
    return a.food.name.localeCompare(b.food.name, 'fr');
  });

  return ranked.slice(0, limit).map(({ food, count, preferredGrams }) => ({
    food,
    count,
    preferredGrams,
  }));
}

/**
 * Analyse l'historique des petits-déjeuners pour proposer une combinaison fidèle aux habitudes
 */
export function analyzeBreakfastHabits(
  days: Record<string, DayLog>,
  selectedDate: string,
  allFoods: FoodItem[]
): BreakfastSuggestion | null {
  const foodMap = new Map<string, FoodItem>();
  for (const food of allFoods) {
    foodMap.set(food.id, food);
  }

  const allBreakfastDays = Object.values(days)
    .filter((day) => day.meals.breakfast.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date));

  const pastBreakfastDays = allBreakfastDays.filter((day) => day.date !== selectedDate);
  const candidateDays = pastBreakfastDays.length > 0 ? pastBreakfastDays : allBreakfastDays;

  if (candidateDays.length === 0) return null;

  interface Tally {
    occurrences: number;
    totalGrams: number;
    latestDate: string;
    fallbackEntry: MealEntry;
  }

  const tallies = new Map<string, Tally>();
  let totalEntries = 0;

  for (const day of candidateDays) {
    const seenInDay = new Set<string>();
    for (const entry of day.meals.breakfast) {
      totalEntries += 1;
      const existing = tallies.get(entry.foodId);
      if (existing) {
        existing.occurrences += seenInDay.has(entry.foodId) ? 0 : 1;
        existing.totalGrams += entry.grams;
        if (day.date > existing.latestDate) {
          existing.latestDate = day.date;
          existing.fallbackEntry = entry;
        }
      } else {
        tallies.set(entry.foodId, {
          occurrences: 1,
          totalGrams: entry.grams,
          latestDate: day.date,
          fallbackEntry: entry,
        });
      }
      seenInDay.add(entry.foodId);
    }
  }

  const avgItemsPerMeal = Math.max(2, Math.min(4, Math.round(totalEntries / candidateDays.length)));

  const sortedItems = Array.from(tallies.entries()).sort(([, a], [, b]) => {
    if (b.occurrences !== a.occurrences) return b.occurrences - a.occurrences;
    return b.latestDate.localeCompare(a.latestDate);
  });

  const picked = sortedItems.slice(0, avgItemsPerMeal);
  if (picked.length === 0) return null;

  const items: SuggestedBreakfastItem[] = picked.map(([foodId, tally]) => {
    const food = foodMap.get(foodId) ?? entryToFallbackFood(tally.fallbackEntry);
    const avgGrams = tally.totalGrams / Math.max(1, tally.occurrences);
    return {
      id: `bf_sug_${foodId}`,
      food,
      grams: roundTo5(avgGrams),
      occurrences: tally.occurrences,
    };
  });

  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFat = 0;

  for (const item of items) {
    const m = computeMacrosForGrams(item.food, item.grams);
    totalCalories += m.calories;
    totalProtein += m.protein;
    totalCarbs += m.carbs;
    totalFat += m.fat;
  }

  const habitLabel =
    candidateDays.length >= 2
      ? `Basé sur vos ${candidateDays.length} derniers petits-déjeuners`
      : 'Basé sur votre dernier petit-déjeuner';

  return {
    items,
    totalCalories: Math.round(totalCalories),
    totalProtein: Math.round(totalProtein * 10) / 10,
    totalCarbs: Math.round(totalCarbs * 10) / 10,
    totalFat: Math.round(totalFat * 10) / 10,
    analyzedDaysCount: candidateDays.length,
    habitLabel,
  };
}
