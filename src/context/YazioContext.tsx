import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { FRENCH_FOODS_DB } from '../data/foods';
import type {
  ActivityEntry,
  BreakfastSuggestion,
  CustomMacroTargets,
  DayLog,
  FoodItem,
  FoodUsageStat,
  FrequentFoodItem,
  GarminDailyEnergy,
  GarminSyncConfig,
  MealEntry,
  MealMacroDistribution,
  MealMacroTarget,
  MealType,
  NutritionGoals,
  ThemeMode,
  UserProfile,
  WeightEntry,
} from '../types';
import {
  fetchGarminDailyEnergy,
  loadGarminConfig,
  saveGarminConfig,
} from '../utils/garminSync';
import { analyzeBreakfastHabits, getFrequentFoods } from '../utils/habitAnalyzer';
import {
  addDays,
  calculateMealTargets,
  calculateNutritionGoals,
  computeMacrosForGrams,
  createMealEntryFromFood,
  DEFAULT_MEAL_DISTRIBUTION,
  MEAL_ORDER,
  resolveNutritionGoals,
  toDateKey,
} from '../utils/nutrition';

const STORAGE_KEY = 'yazio_fr_app_v1';
const THEME_STORAGE_KEY = 'yazio_theme_v1';

interface PersistedState {
  profile: UserProfile;
  customMacros: CustomMacroTargets;
  mealDistribution: MealMacroDistribution;
  customFoods: FoodItem[];
  scannedFoods: FoodItem[];
  foodUsage: Record<string, FoodUsageStat>;
  days: Record<string, DayLog>;
  weightHistory: WeightEntry[];
  garminByDate: Record<string, GarminDailyEnergy>;
}

interface ToastMessage {
  id: number;
  text: string;
}

interface YazioContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  selectedDate: string;
  setSelectedDate: (dateKey: string) => void;
  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => void;
  goals: NutritionGoals;
  customMacros: CustomMacroTargets;
  setCustomMacros: (macros: { protein: number; carbs: number; fat: number }) => void;
  resetCustomMacros: () => void;
  mealDistribution: MealMacroDistribution;
  setMealDistribution: (distribution: MealMacroDistribution) => void;
  mealTargets: Record<MealType, MealMacroTarget>;
  allFoods: FoodItem[];
  customFoods: FoodItem[];
  frequentFoods: FrequentFoodItem[];
  breakfastSuggestion: BreakfastSuggestion | null;
  addCustomFood: (food: Omit<FoodItem, 'id' | 'isCustom'>) => FoodItem;
  days: Record<string, DayLog>;
  currentDayLog: DayLog;
  getDayLog: (dateKey: string) => DayLog;
  addMealEntry: (mealType: MealType, food: FoodItem, grams: number, source?: MealEntry['source']) => void;
  addBatchMealEntries: (
    mealType: MealType,
    items: Array<{ food: FoodItem; grams: number; source?: MealEntry['source'] }>
  ) => void;
  replaceMealEntries: (
    mealType: MealType,
    items: Array<{ food: FoodItem; grams: number; source?: MealEntry['source'] }>,
    customToast?: string
  ) => void;
  applyFullDayMenu: (menuMeals: Record<MealType, Array<{ food: FoodItem; grams: number }>>) => void;
  updateMealEntryGrams: (mealType: MealType, entryId: string, grams: number) => void;
  removeMealEntry: (mealType: MealType, entryId: string) => void;
  setWaterGlasses: (glasses: number) => void;
  addActivity: (entry: Omit<ActivityEntry, 'id'>) => void;
  removeActivity: (activityEntryId: string) => void;
  weightHistory: WeightEntry[];
  addWeightEntry: (weightKg: number, dateKey?: string) => void;
  removeWeightEntry: (id: string) => void;
  garminConfig: GarminSyncConfig;
  updateGarminConfig: (patch: Partial<GarminSyncConfig>) => void;
  garminEnergyForSelectedDate: GarminDailyEnergy | null;
  garminSyncing: boolean;
  garminError: string | null;
  syncGarminForDate: (dateKey?: string, options?: { forceRefresh?: boolean }) => Promise<GarminDailyEnergy | null>;
  applyGarminEnergy: (energy: GarminDailyEnergy) => void;
  clearGarminEnergyForDate: (dateKey?: string) => void;
  toast: ToastMessage | null;
  showToast: (text: string) => void;
}

const YazioContext = createContext<YazioContextValue | null>(null);

function makeEmptyDay(date: string, waterGoalGlasses: number): DayLog {
  return {
    date,
    meals: {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: [],
    },
    waterGlasses: 0,
    waterGoalGlasses,
    activities: [],
  };
}

function recordFoodUsage(
  prevUsage: Record<string, FoodUsageStat>,
  items: Array<{ foodId: string; grams: number }>,
  timestamp: number = Date.now()
): Record<string, FoodUsageStat> {
  const next = { ...prevUsage };
  for (const item of items) {
    const existing = next[item.foodId];
    next[item.foodId] = {
      count: (existing?.count ?? 0) + 1,
      lastUsedAt: timestamp,
      lastGrams: Math.max(5, Math.round(item.grams)),
    };
  }
  return next;
}

function mergeScannedFoods(
  prevScanned: FoodItem[],
  customFoods: FoodItem[],
  candidates: FoodItem[]
): FoodItem[] {
  const baseIds = new Set(FRENCH_FOODS_DB.map((f) => f.id));
  const customIds = new Set(customFoods.map((f) => f.id));
  const map = new Map(prevScanned.map((f) => [f.id, f]));

  let changed = false;
  for (const food of candidates) {
    if (food.id.startsWith('ai-') || food.id.startsWith('ai_')) continue;
    if (baseIds.has(food.id) || customIds.has(food.id)) continue;
    if (food.barcode || food.category === 'Scanné' || food.id.startsWith('branded_')) {
      map.set(food.id, food);
      changed = true;
    }
  }

  return changed ? Array.from(map.values()) : prevScanned;
}

function buildInitialState(): PersistedState {
  const today = toDateKey();
  const yesterday = addDays(today, -1);
  const twoDaysAgo = addDays(today, -2);
  const threeDaysAgo = addDays(today, -3);

  const findFood = (id: string) => FRENCH_FOODS_DB.find((f) => f.id === id) ?? FRENCH_FOODS_DB[0];

  const defaultProfile: UserProfile = {
    name: 'Camille',
    gender: 'female',
    age: 29,
    heightCm: 168,
    weightKg: 64.2,
    targetWeightKg: 60.0,
    activityLevel: 'moderate',
    goal: 'lose',
    waterGoalLiters: 2.0,
  };

  const baseGoals = calculateNutritionGoals(defaultProfile);
  const waterGoalGlasses = Math.round((defaultProfile.waterGoalLiters * 1000) / 250);

  const todayLog: DayLog = {
    date: today,
    meals: {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: [],
    },
    waterGlasses: 2,
    waterGoalGlasses,
    activities: [],
  };

  const yesterdayLog: DayLog = {
    date: yesterday,
    meals: {
      breakfast: [
        createMealEntryFromFood(findFood('skyr-nature'), 160, 'database'),
        createMealEntryFromFood(findFood('flocons-avoine'), 45, 'database'),
        createMealEntryFromFood(findFood('myrtilles'), 75, 'database'),
      ],
      lunch: [
        createMealEntryFromFood(findFood('poulet-grille'), 150, 'database'),
        createMealEntryFromFood(findFood('riz-basmati'), 180, 'database'),
        createMealEntryFromFood(findFood('haricots-verts'), 160, 'database'),
      ],
      dinner: [
        createMealEntryFromFood(findFood('saumon-pave'), 140, 'database'),
        createMealEntryFromFood(findFood('ratatouille'), 220, 'database'),
      ],
      snack: [
        createMealEntryFromFood(findFood('pomme'), 150, 'database'),
        createMealEntryFromFood(findFood('amandes'), 20, 'database'),
      ],
    },
    waterGlasses: 7,
    waterGoalGlasses,
    activities: [
      {
        id: 'act_seed_1',
        activityId: 'running',
        name: 'Course à pied',
        emoji: '🏃',
        durationMin: 30,
        caloriesBurned: 315,
        met: 9.8,
      },
    ],
  };

  const twoDaysAgoLog: DayLog = {
    date: twoDaysAgo,
    meals: {
      breakfast: [
        createMealEntryFromFood(findFood('skyr-nature'), 150, 'database'),
        createMealEntryFromFood(findFood('flocons-avoine'), 50, 'database'),
        createMealEntryFromFood(findFood('banane'), 110, 'database'),
      ],
      lunch: [
        createMealEntryFromFood(findFood('poulet-grille'), 150, 'database'),
        createMealEntryFromFood(findFood('quinoa-cuit'), 160, 'database'),
      ],
      dinner: [
        createMealEntryFromFood(findFood('cabillaud'), 160, 'database'),
        createMealEntryFromFood(findFood('brocolis'), 180, 'database'),
      ],
      snack: [createMealEntryFromFood(findFood('skyr-nature'), 150, 'database')],
    },
    waterGlasses: 6,
    waterGoalGlasses,
    activities: [],
  };

  const threeDaysAgoLog: DayLog = {
    date: threeDaysAgo,
    meals: {
      breakfast: [
        createMealEntryFromFood(findFood('skyr-nature'), 170, 'database'),
        createMealEntryFromFood(findFood('flocons-avoine'), 40, 'database'),
        createMealEntryFromFood(findFood('myrtilles'), 85, 'database'),
      ],
      lunch: [],
      dinner: [],
      snack: [],
    },
    waterGlasses: 5,
    waterGoalGlasses,
    activities: [],
  };

  const seededDays: Record<string, DayLog> = {
    [threeDaysAgo]: threeDaysAgoLog,
    [twoDaysAgo]: twoDaysAgoLog,
    [yesterday]: yesterdayLog,
    [today]: todayLog,
  };

  let initialUsage: Record<string, FoodUsageStat> = {};
  for (const day of [threeDaysAgoLog, twoDaysAgoLog, yesterdayLog]) {
    const dayTs = new Date(`${day.date}T12:00:00`).getTime();
    const items: Array<{ foodId: string; grams: number }> = [];
    for (const mealType of MEAL_ORDER) {
      for (const entry of day.meals[mealType]) {
        items.push({ foodId: entry.foodId, grams: entry.grams });
      }
    }
    initialUsage = recordFoodUsage(initialUsage, items, dayTs);
  }

  const weightHistory: WeightEntry[] = [
    { id: 'w1', date: addDays(today, -28), weightKg: 66.8 },
    { id: 'w2', date: addDays(today, -21), weightKg: 66.1 },
    { id: 'w3', date: addDays(today, -14), weightKg: 65.4 },
    { id: 'w4', date: addDays(today, -7), weightKg: 64.9 },
    { id: 'w5', date: addDays(today, -2), weightKg: 64.5 },
    { id: 'w6', date: today, weightKg: 64.2 },
  ];

  return {
    profile: defaultProfile,
    customMacros: {
      enabled: false,
      protein: baseGoals.protein,
      carbs: baseGoals.carbs,
      fat: baseGoals.fat,
    },
    mealDistribution: { ...DEFAULT_MEAL_DISTRIBUTION },
    customFoods: [],
    scannedFoods: [],
    foodUsage: initialUsage,
    days: seededDays,
    weightHistory,
    garminByDate: {},
  };
}

function hydrateDayEntriesBrands(days: Record<string, DayLog>): Record<string, DayLog> {
  const brandById = new Map<string, string>();
  for (const food of FRENCH_FOODS_DB) {
    if (food.brand) brandById.set(food.id, food.brand);
  }

  const nextDays: Record<string, DayLog> = {};
  for (const [dateKey, day] of Object.entries(days)) {
    const updatedMeals = {} as Record<MealType, MealEntry[]>;
    for (const mealType of MEAL_ORDER) {
      updatedMeals[mealType] = (day.meals?.[mealType] ?? []).map((entry) => {
        if (entry.brand) return entry;
        const knownBrand = brandById.get(entry.foodId);
        return knownBrand ? { ...entry, brand: knownBrand } : entry;
      });
    }
    nextDays[dateKey] = {
      ...day,
      meals: updatedMeals,
    };
  }
  return nextDays;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildInitialState();
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (!parsed || !parsed.profile || !parsed.days) return buildInitialState();
    const baseGoals = calculateNutritionGoals(parsed.profile);
    const customMacros: CustomMacroTargets = parsed.customMacros
      ? {
          enabled: Boolean(parsed.customMacros.enabled),
          protein: Number(parsed.customMacros.protein) || baseGoals.protein,
          carbs: Number(parsed.customMacros.carbs) || baseGoals.carbs,
          fat: Number(parsed.customMacros.fat) || baseGoals.fat,
        }
      : {
          enabled: false,
          protein: baseGoals.protein,
          carbs: baseGoals.carbs,
          fat: baseGoals.fat,
        };

    const rawDist = parsed.mealDistribution;
    const mealDistribution: MealMacroDistribution =
      rawDist &&
      typeof rawDist.breakfast === 'number' &&
      typeof rawDist.lunch === 'number' &&
      typeof rawDist.dinner === 'number' &&
      typeof rawDist.snack === 'number'
        ? rawDist
        : { ...DEFAULT_MEAL_DISTRIBUTION };

    return {
      profile: parsed.profile,
      customMacros,
      mealDistribution,
      customFoods: Array.isArray(parsed.customFoods) ? parsed.customFoods : [],
      scannedFoods: Array.isArray(parsed.scannedFoods) ? parsed.scannedFoods : [],
      foodUsage: parsed.foodUsage && typeof parsed.foodUsage === 'object' ? parsed.foodUsage : {},
      days: hydrateDayEntriesBrands(parsed.days),
      weightHistory: Array.isArray(parsed.weightHistory) ? parsed.weightHistory : [],
      garminByDate:
        parsed.garminByDate && typeof parsed.garminByDate === 'object'
          ? parsed.garminByDate
          : {},
    };
  } catch {
    return buildInitialState();
  }
}

function loadInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

export function YazioProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(loadInitialTheme);
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [selectedDate, setSelectedDate] = useState<string>(() => toDateKey());
  const [garminConfig, setGarminConfig] = useState<GarminSyncConfig>(loadGarminConfig);
  const [garminSyncing, setGarminSyncing] = useState(false);
  const [garminError, setGarminError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const metaTheme = document.getElementById('meta-theme-color');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0F131A' : '#FFFFFF');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  const showToast = (text: string) => {
    const id = Date.now();
    setToast({ id, text });
    window.setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 2800);
  };

  const setTheme = (nextTheme: ThemeMode) => setThemeState(nextTheme);
  const toggleTheme = () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const updateGarminConfig = (patch: Partial<GarminSyncConfig>) => {
    setGarminError(null);
    setGarminConfig((prev) => {
      const next: GarminSyncConfig = { ...prev, ...patch };
      saveGarminConfig(next);
      return next;
    });
  };

  const applyGarminEnergy = (energy: GarminDailyEnergy) => {
    setGarminError(null);
    setState((prev) => ({
      ...prev,
      garminByDate: {
        ...prev.garminByDate,
        [energy.date]: energy,
      },
    }));
  };

  const clearGarminEnergyForDate = (dateKey: string = selectedDate) => {
    setGarminError(null);
    setState((prev) => {
      if (!prev.garminByDate[dateKey]) return prev;
      const next = { ...prev.garminByDate };
      delete next[dateKey];
      return { ...prev, garminByDate: next };
    });
  };

  const syncGarminForDate = async (
    dateKey: string = selectedDate,
    options?: { forceRefresh?: boolean }
  ): Promise<GarminDailyEnergy | null> => {
    if (!garminConfig.workerUrl.trim()) {
      const msg = 'Renseignez l’URL de votre Worker Cloudflare dans Profil → Garmin Connect.';
      setGarminError(msg);
      showToast('URL Worker Garmin manquante');
      return null;
    }

    setGarminSyncing(true);
    setGarminError(null);
    try {
      const energy = await fetchGarminDailyEnergy(garminConfig, dateKey, options);
      setState((prev) => ({
        ...prev,
        garminByDate: {
          ...prev.garminByDate,
          [energy.date]: energy,
        },
      }));
      showToast(
        `Garmin synchronisé : ${energy.bmrCalories} + ${energy.activeCalories} = ${energy.totalBurnedCalories} kcal`
      );
      return energy;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur de synchronisation Garmin.';
      setGarminError(msg);
      showToast('Échec synchro Garmin');
      return null;
    } finally {
      setGarminSyncing(false);
    }
  };

  const garminEnergyForSelectedDate = state.garminByDate[selectedDate] ?? null;

  useEffect(() => {
    if (!garminConfig.enabled || !garminConfig.autoSyncOnLoad || !garminConfig.workerUrl.trim()) {
      return;
    }
    const existing = state.garminByDate[selectedDate];
    if (existing?.source === 'simulation') {
      return;
    }
    const lastSyncMs = existing ? Date.parse(existing.syncedAt) : 0;
    const isFresh = Number.isFinite(lastSyncMs) && Date.now() - lastSyncMs < 10 * 60_000;
    if (isFresh) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setGarminSyncing(true);
      setGarminError(null);
      void fetchGarminDailyEnergy(garminConfig, selectedDate)
        .then((energy) => {
          if (cancelled) return;
          setState((prev) => ({
            ...prev,
            garminByDate: {
              ...prev.garminByDate,
              [energy.date]: energy,
            },
          }));
        })
        .catch((err) => {
          if (cancelled) return;
          const msg = err instanceof Error ? err.message : 'Erreur de synchronisation Garmin.';
          setGarminError(msg);
        })
        .finally(() => {
          if (!cancelled) {
            setGarminSyncing(false);
          }
        });
    }, 50);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    garminConfig,
    selectedDate,
    state.garminByDate,
  ]);

  const goals = useMemo(
    () =>
      resolveNutritionGoals(
        state.profile,
        state.customMacros,
        garminEnergyForSelectedDate,
        garminConfig
      ),
    [state.profile, state.customMacros, garminEnergyForSelectedDate, garminConfig]
  );

  const mealTargets = useMemo(
    () => calculateMealTargets(goals, state.mealDistribution),
    [goals, state.mealDistribution]
  );

  const allFoods = useMemo(() => {
    const seen = new Set<string>();
    const combined: FoodItem[] = [];
    for (const food of [...state.customFoods, ...state.scannedFoods, ...FRENCH_FOODS_DB]) {
      if (seen.has(food.id)) continue;
      seen.add(food.id);
      combined.push(food);
    }
    return combined;
  }, [state.customFoods, state.scannedFoods]);

  const frequentFoods = useMemo(
    () => getFrequentFoods(allFoods, state.days, state.foodUsage, 10),
    [allFoods, state.days, state.foodUsage]
  );

  const breakfastSuggestion = useMemo(
    () => analyzeBreakfastHabits(state.days, selectedDate, allFoods),
    [state.days, selectedDate, allFoods]
  );

  const waterGoalGlasses = Math.max(4, Math.round((state.profile.waterGoalLiters * 1000) / 250));

  const getDayLog = (dateKey: string): DayLog => {
    const existing = state.days[dateKey];
    if (existing) {
      return {
        ...existing,
        waterGoalGlasses,
      };
    }
    return makeEmptyDay(dateKey, waterGoalGlasses);
  };

  const currentDayLog = getDayLog(selectedDate);

  const updateProfile = (patch: Partial<UserProfile>) => {
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        ...patch,
      },
    }));
  };

  const setCustomMacros = (macros: { protein: number; carbs: number; fat: number }) => {
    setState((prev) => ({
      ...prev,
      customMacros: {
        enabled: true,
        protein: Math.max(20, Math.min(450, Math.round(macros.protein))),
        carbs: Math.max(10, Math.min(700, Math.round(macros.carbs))),
        fat: Math.max(15, Math.min(250, Math.round(macros.fat))),
      },
    }));
  };

  const resetCustomMacros = () => {
    setState((prev) => {
      const auto = calculateNutritionGoals(prev.profile);
      return {
        ...prev,
        customMacros: {
          enabled: false,
          protein: auto.protein,
          carbs: auto.carbs,
          fat: auto.fat,
        },
      };
    });
    showToast('Objectifs réinitialisés selon Mifflin-St Jeor');
  };

  const setMealDistribution = (distribution: MealMacroDistribution) => {
    setState((prev) => ({
      ...prev,
      mealDistribution: { ...distribution },
    }));
  };

  const addCustomFood = (food: Omit<FoodItem, 'id' | 'isCustom'>): FoodItem => {
    const newFood: FoodItem = {
      ...food,
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      isCustom: true,
    };
    setState((prev) => ({
      ...prev,
      customFoods: [newFood, ...prev.customFoods],
    }));
    return newFood;
  };

  const addMealEntry = (
    mealType: MealType,
    food: FoodItem,
    grams: number,
    source: MealEntry['source'] = 'database'
  ) => {
    const entry = createMealEntryFromFood(food, grams, source);
    setState((prev) => {
      const prevDay = prev.days[selectedDate] ?? makeEmptyDay(selectedDate, waterGoalGlasses);
      return {
        ...prev,
        scannedFoods: mergeScannedFoods(prev.scannedFoods, prev.customFoods, [food]),
        foodUsage: recordFoodUsage(prev.foodUsage, [{ foodId: food.id, grams: entry.grams }]),
        days: {
          ...prev.days,
          [selectedDate]: {
            ...prevDay,
            meals: {
              ...prevDay.meals,
              [mealType]: [...prevDay.meals[mealType], entry],
            },
          },
        },
      };
    });
    showToast(`${food.name} ajouté (+${entry.calories} kcal)`);
  };

  const addBatchMealEntries = (
    mealType: MealType,
    items: Array<{ food: FoodItem; grams: number; source?: MealEntry['source'] }>
  ) => {
    if (items.length === 0) return;
    const entries = items.map((item) => createMealEntryFromFood(item.food, item.grams, item.source ?? 'ai'));
    const totalCalories = entries.reduce((acc, e) => acc + e.calories, 0);

    setState((prev) => {
      const prevDay = prev.days[selectedDate] ?? makeEmptyDay(selectedDate, waterGoalGlasses);
      return {
        ...prev,
        scannedFoods: mergeScannedFoods(
          prev.scannedFoods,
          prev.customFoods,
          items.map((i) => i.food)
        ),
        foodUsage: recordFoodUsage(
          prev.foodUsage,
          entries.map((e) => ({ foodId: e.foodId, grams: e.grams }))
        ),
        days: {
          ...prev.days,
          [selectedDate]: {
            ...prevDay,
            meals: {
              ...prevDay.meals,
              [mealType]: [...prevDay.meals[mealType], ...entries],
            },
          },
        },
      };
    });
    showToast(
      `${entries.length} aliment${entries.length > 1 ? 's' : ''} ajouté${entries.length > 1 ? 's' : ''} (+${totalCalories} kcal)`
    );
  };

  const replaceMealEntries = (
    mealType: MealType,
    items: Array<{ food: FoodItem; grams: number; source?: MealEntry['source'] }>,
    customToast?: string
  ) => {
    const entries = items.map((item) =>
      createMealEntryFromFood(item.food, item.grams, item.source ?? 'menu')
    );
    const totalCalories = entries.reduce((acc, e) => acc + e.calories, 0);

    setState((prev) => {
      const prevDay = prev.days[selectedDate] ?? makeEmptyDay(selectedDate, waterGoalGlasses);
      return {
        ...prev,
        scannedFoods: mergeScannedFoods(
          prev.scannedFoods,
          prev.customFoods,
          items.map((i) => i.food)
        ),
        foodUsage: recordFoodUsage(
          prev.foodUsage,
          entries.map((e) => ({ foodId: e.foodId, grams: e.grams }))
        ),
        days: {
          ...prev.days,
          [selectedDate]: {
            ...prevDay,
            meals: {
              ...prevDay.meals,
              [mealType]: entries,
            },
          },
        },
      };
    });

    showToast(customToast ?? `Repas mis à jour (${totalCalories} kcal)`);
  };

  const applyFullDayMenu = (menuMeals: Record<MealType, Array<{ food: FoodItem; grams: number }>>) => {
    let totalCalories = 0;
    const builtMeals = {} as Record<MealType, MealEntry[]>;
    const allItems: FoodItem[] = [];
    const usageItems: Array<{ foodId: string; grams: number }> = [];

    for (const mealType of MEAL_ORDER) {
      const entries = (menuMeals[mealType] ?? []).map((item) => {
        const entry = createMealEntryFromFood(item.food, item.grams, 'menu');
        totalCalories += entry.calories;
        allItems.push(item.food);
        usageItems.push({ foodId: entry.foodId, grams: entry.grams });
        return entry;
      });
      builtMeals[mealType] = entries;
    }

    setState((prev) => {
      const prevDay = prev.days[selectedDate] ?? makeEmptyDay(selectedDate, waterGoalGlasses);
      return {
        ...prev,
        scannedFoods: mergeScannedFoods(prev.scannedFoods, prev.customFoods, allItems),
        foodUsage: recordFoodUsage(prev.foodUsage, usageItems),
        days: {
          ...prev.days,
          [selectedDate]: {
            ...prevDay,
            meals: builtMeals,
          },
        },
      };
    });
    showToast(`Menu complet appliqué au Journal (${totalCalories} kcal)`);
  };

  const updateMealEntryGrams = (mealType: MealType, entryId: string, grams: number) => {
    const safeGrams = Math.max(1, Math.round(grams));
    setState((prev) => {
      const prevDay = prev.days[selectedDate];
      if (!prevDay) return prev;
      return {
        ...prev,
        days: {
          ...prev.days,
          [selectedDate]: {
            ...prevDay,
            meals: {
              ...prevDay.meals,
              [mealType]: prevDay.meals[mealType].map((entry) => {
                if (entry.id !== entryId) return entry;
                const macros = computeMacrosForGrams(entry, safeGrams);
                return {
                  ...entry,
                  grams: safeGrams,
                  ...macros,
                };
              }),
            },
          },
        },
      };
    });
  };

  const removeMealEntry = (mealType: MealType, entryId: string) => {
    setState((prev) => {
      const prevDay = prev.days[selectedDate];
      if (!prevDay) return prev;
      return {
        ...prev,
        days: {
          ...prev.days,
          [selectedDate]: {
            ...prevDay,
            meals: {
              ...prevDay.meals,
              [mealType]: prevDay.meals[mealType].filter((e) => e.id !== entryId),
            },
          },
        },
      };
    });
  };

  const setWaterGlasses = (glasses: number) => {
    const safe = Math.max(0, Math.min(20, glasses));
    setState((prev) => {
      const prevDay = prev.days[selectedDate] ?? makeEmptyDay(selectedDate, waterGoalGlasses);
      return {
        ...prev,
        days: {
          ...prev.days,
          [selectedDate]: {
            ...prevDay,
            waterGlasses: safe,
          },
        },
      };
    });
  };

  const addActivity = (entry: Omit<ActivityEntry, 'id'>) => {
    const newEntry: ActivityEntry = {
      ...entry,
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    };
    setState((prev) => {
      const prevDay = prev.days[selectedDate] ?? makeEmptyDay(selectedDate, waterGoalGlasses);
      return {
        ...prev,
        days: {
          ...prev.days,
          [selectedDate]: {
            ...prevDay,
            activities: [...prevDay.activities, newEntry],
          },
        },
      };
    });
    showToast(`${entry.name} enregistrée (-${entry.caloriesBurned} kcal)`);
  };

  const removeActivity = (activityEntryId: string) => {
    setState((prev) => {
      const prevDay = prev.days[selectedDate];
      if (!prevDay) return prev;
      return {
        ...prev,
        days: {
          ...prev.days,
          [selectedDate]: {
            ...prevDay,
            activities: prevDay.activities.filter((a) => a.id !== activityEntryId),
          },
        },
      };
    });
  };

  const addWeightEntry = (weightKg: number, dateKey: string = toDateKey()) => {
    const rounded = Math.round(weightKg * 10) / 10;
    setState((prev) => {
      const filtered = prev.weightHistory.filter((w) => w.date !== dateKey);
      const nextHistory = [...filtered, { id: `w_${Date.now()}`, date: dateKey, weightKg: rounded }].sort((a, b) =>
        a.date.localeCompare(b.date)
      );
      const latest = nextHistory[nextHistory.length - 1];
      return {
        ...prev,
        weightHistory: nextHistory,
        profile: {
          ...prev.profile,
          weightKg: latest ? latest.weightKg : rounded,
        },
      };
    });
    showToast(`Pesée enregistrée : ${rounded.toFixed(1)} kg`);
  };

  const removeWeightEntry = (id: string) => {
    setState((prev) => {
      if (prev.weightHistory.length <= 1) return prev;
      const nextHistory = prev.weightHistory.filter((w) => w.id !== id);
      const latest = nextHistory[nextHistory.length - 1];
      return {
        ...prev,
        weightHistory: nextHistory,
        profile: {
          ...prev.profile,
          weightKg: latest ? latest.weightKg : prev.profile.weightKg,
        },
      };
    });
  };

  return (
    <YazioContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        selectedDate,
        setSelectedDate,
        profile: state.profile,
        updateProfile,
        goals,
        customMacros: state.customMacros,
        setCustomMacros,
        resetCustomMacros,
        mealDistribution: state.mealDistribution,
        setMealDistribution,
        mealTargets,
        allFoods,
        customFoods: state.customFoods,
        frequentFoods,
        breakfastSuggestion,
        addCustomFood,
        days: state.days,
        currentDayLog,
        getDayLog,
        addMealEntry,
        addBatchMealEntries,
        replaceMealEntries,
        applyFullDayMenu,
        updateMealEntryGrams,
        removeMealEntry,
        setWaterGlasses,
        addActivity,
        removeActivity,
        weightHistory: state.weightHistory,
        addWeightEntry,
        removeWeightEntry,
        garminConfig,
        updateGarminConfig,
        garminEnergyForSelectedDate,
        garminSyncing,
        garminError,
        syncGarminForDate,
        applyGarminEnergy,
        clearGarminEnergyForDate,
        toast,
        showToast,
      }}
    >
      {children}
    </YazioContext.Provider>
  );
}

export function useYazio(): YazioContextValue {
  const ctx = useContext(YazioContext);
  if (!ctx) {
    throw new Error('useYazio doit être utilisé à l’intérieur de YazioProvider');
  }
  return ctx;
}
