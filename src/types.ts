export type ThemeMode = 'dark' | 'light';

export type TabId = 'journal' | 'calendar' | 'nutrition' | 'progress' | 'profile';

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type FoodCategory =
  | 'Plats français'
  | 'Viandes & Poissons'
  | 'Féculents & Pains'
  | 'Produits laitiers'
  | 'Fruits & Légumes'
  | 'Petit-déj & Collations'
  | 'Matières grasses'
  | 'Personnalisé'
  | 'Scanné';

export interface FoodItem {
  id: string;
  name: string;
  brand?: string;
  emoji: string;
  category: FoodCategory;
  caloriesPer100g: number;
  carbsPer100g: number;
  proteinPer100g: number;
  fatPer100g: number;
  defaultGrams: number;
  portionLabel: string;
  keywords?: string[];
  imageUrl?: string;
  nutriscore?: string;
  barcode?: string;
  isCustom?: boolean;
}

export interface MealEntry {
  id: string;
  foodId: string;
  name: string;
  brand?: string;
  emoji: string;
  grams: number;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  caloriesPer100g: number;
  carbsPer100g: number;
  proteinPer100g: number;
  fatPer100g: number;
  source?: 'database' | 'custom' | 'barcode' | 'ai' | 'menu' | 'optimizer';
}

export interface ActivityDefinition {
  id: string;
  name: string;
  emoji: string;
  met: number;
  defaultMinutes: number;
  category: string;
}

export interface ActivityEntry {
  id: string;
  activityId: string;
  name: string;
  emoji: string;
  durationMin: number;
  caloriesBurned: number;
  met: number;
}

export interface DayLog {
  date: string; // YYYY-MM-DD
  meals: Record<MealType, MealEntry[]>;
  waterGlasses: number; // chaque verre = 250 ml
  waterGoalGlasses: number; // ex. 8 verres = 2,0 L
  activities: ActivityEntry[];
}

export type Gender = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type WeightGoal = 'lose' | 'maintain' | 'gain';

export interface UserProfile {
  name: string;
  gender: Gender;
  age: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  activityLevel: ActivityLevel;
  goal: WeightGoal;
  waterGoalLiters: number;
}

export interface NutritionGoals {
  bmr: number;
  tdee: number;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  garminApplied?: boolean;
  garminActiveCalories?: number;
  garminBmrUsed?: number;
}

export interface GarminDailyEnergy {
  date: string; // YYYY-MM-DD
  bmrCalories: number;
  activeCalories: number;
  projectedFullDayBmr: number;
  totalBurnedCalories: number; // bmrCalories + activeCalories
  projectedTotalCalories: number; // projectedFullDayBmr + activeCalories
  garminTotalCalories?: number;
  steps?: number;
  stepsGoal?: number;
  hasData: boolean;
  syncedAt: string; // ISO
  tokenRefreshed?: boolean;
  source: 'garmin-connect' | 'simulation';
}

export interface GarminSyncConfig {
  enabled: boolean;
  workerUrl: string;
  proxyApiKey: string;
  autoSyncOnLoad: boolean;
  applyGoalAdjustment: boolean;
  useProjectedFullDayBmr: boolean;
}

export interface CustomMacroTargets {
  enabled: boolean;
  protein: number;
  carbs: number;
  fat: number;
}

export type MealMacroDistribution = Record<MealType, number>;

export interface MealMacroTarget {
  pct: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type MenuDietStyle = 'equilibre' | 'proteine' | 'vegetarien' | 'express';

export interface WeightEntry {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
}

export type NutritionUnit = 'g' | 'ml' | 'pièce';

export interface ExtractedNutritionItem {
  aliment: string;
  marque: string;
  quantité: number;
  unité: NutritionUnit;
}

export interface AiParsedIngredient {
  id: string;
  food: FoodItem;
  grams: number;
  rawText: string;
  confidence: 'exact' | 'estimated';
  extracted?: ExtractedNutritionItem;
}

export interface FoodUsageStat {
  count: number;
  lastUsedAt: number;
  lastGrams: number;
}

export interface FrequentFoodItem {
  food: FoodItem;
  count: number;
  preferredGrams: number;
}

export interface SuggestedBreakfastItem {
  id: string;
  food: FoodItem;
  grams: number;
  occurrences: number;
}

export interface BreakfastSuggestion {
  items: SuggestedBreakfastItem[];
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  analyzedDaysCount: number;
  habitLabel: string;
}

