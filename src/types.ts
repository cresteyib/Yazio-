export type ThemeMode = 'dark' | 'light';

export type TabId = 'journal' | 'fasting' | 'recipes' | 'progress' | 'profile';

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
  source?: 'database' | 'custom' | 'barcode' | 'ai' | 'recipe';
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
}

export type FastingProtocolId = '16:8' | '18:6' | '20:4' | '14:10';

export interface FastingProtocol {
  id: FastingProtocolId;
  label: string;
  fastHours: number;
  eatHours: number;
  tagline: string;
  difficulty: string;
}

export interface FastingSessionRecord {
  id: string;
  protocol: FastingProtocolId;
  startTime: number;
  endTime: number;
  durationHours: number;
  completedTarget: boolean;
}

export interface FastingState {
  protocol: FastingProtocolId;
  isActive: boolean;
  startTime: number | null;
  simulatedOffsetMs: number;
  history: FastingSessionRecord[];
}

export type RecipeCategory = 'Petit-déj' | 'Déjeuner' | 'Dîner';

export interface Recipe {
  id: string;
  title: string;
  subtitle: string;
  category: RecipeCategory;
  highProtein: boolean;
  prepMinutes: number;
  emoji: string;
  accentColor: 'emerald' | 'blue' | 'amber';
  defaultMeal: MealType;
  caloriesPerServing: number;
  carbsPerServing: number;
  proteinPerServing: number;
  fatPerServing: number;
  gramsPerServing: number;
  ingredients: string[];
  steps: string[];
}

export interface WeightEntry {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
}

export interface AiParsedIngredient {
  id: string;
  food: FoodItem;
  grams: number;
  rawText: string;
  confidence: 'exact' | 'estimated';
}
