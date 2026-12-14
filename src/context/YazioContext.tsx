import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { FRENCH_FOODS_DB } from '../data/foods';
import type {
  ActivityEntry,
  DayLog,
  FastingProtocolId,
  FastingState,
  FoodItem,
  MealEntry,
  MealType,
  NutritionGoals,
  Recipe,
  ThemeMode,
  UserProfile,
  WeightEntry,
} from '../types';
import {
  addDays,
  calculateNutritionGoals,
  computeMacrosForGrams,
  createMealEntryFromFood,
  toDateKey,
} from '../utils/nutrition';

const STORAGE_KEY = 'yazio_fr_app_v1';
const THEME_STORAGE_KEY = 'yazio_theme_v1';

interface PersistedState {
  profile: UserProfile;
  customFoods: FoodItem[];
  days: Record<string, DayLog>;
  weightHistory: WeightEntry[];
  fasting: FastingState;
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
  allFoods: FoodItem[];
  customFoods: FoodItem[];
  addCustomFood: (food: Omit<FoodItem, 'id' | 'isCustom'>) => FoodItem;
  currentDayLog: DayLog;
  getDayLog: (dateKey: string) => DayLog;
  addMealEntry: (mealType: MealType, food: FoodItem, grams: number, source?: MealEntry['source']) => void;
  addBatchMealEntries: (
    mealType: MealType,
    items: Array<{ food: FoodItem; grams: number; source?: MealEntry['source'] }>
  ) => void;
  updateMealEntryGrams: (mealType: MealType, entryId: string, grams: number) => void;
  removeMealEntry: (mealType: MealType, entryId: string) => void;
  setWaterGlasses: (glasses: number) => void;
  addActivity: (entry: Omit<ActivityEntry, 'id'>) => void;
  removeActivity: (activityEntryId: string) => void;
  fasting: FastingState;
  setFastingProtocol: (protocol: FastingProtocolId) => void;
  startFasting: () => void;
  stopFasting: () => void;
  simulateFastingHours: (hours: number) => void;
  addRecipeToJournal: (recipe: Recipe, servings: number, mealType: MealType) => void;
  weightHistory: WeightEntry[];
  addWeightEntry: (weightKg: number, dateKey?: string) => void;
  removeWeightEntry: (id: string) => void;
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

function buildInitialState(): PersistedState {
  const today = toDateKey();
  const yesterday = addDays(today, -1);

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

  const waterGoalGlasses = Math.round((defaultProfile.waterGoalLiters * 1000) / 250);

  const todayLog: DayLog = {
    date: today,
    meals: {
      breakfast: [
        createMealEntryFromFood(findFood('skyr-nature'), 150, 'database'),
        createMealEntryFromFood(findFood('flocons-avoine'), 45, 'database'),
        createMealEntryFromFood(findFood('myrtilles'), 70, 'database'),
      ],
      lunch: [],
      dinner: [],
      snack: [],
    },
    waterGlasses: 3,
    waterGoalGlasses,
    activities: [],
  };

  const yesterdayLog: DayLog = {
    date: yesterday,
    meals: {
      breakfast: [
        createMealEntryFromFood(findFood('pain-complet'), 70, 'database'),
        createMealEntryFromFood(findFood('oeuf-entier'), 120, 'database'),
        createMealEntryFromFood(findFood('avocat'), 65, 'database'),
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
    customFoods: [],
    days: {
      [yesterday]: yesterdayLog,
      [today]: todayLog,
    },
    weightHistory,
    fasting: {
      protocol: '16:8',
      isActive: false,
      startTime: null,
      simulatedOffsetMs: 0,
      history: [
        {
          id: 'fast_seed_1',
          protocol: '16:8',
          startTime: Date.now() - 40 * 3600 * 1000,
          endTime: Date.now() - 24 * 3600 * 1000,
          durationHours: 16.2,
          completedTarget: true,
        },
      ],
    },
  };
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildInitialState();
    const parsed = JSON.parse(raw) as PersistedState;
    if (!parsed || !parsed.profile || !parsed.days) return buildInitialState();
    return parsed;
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

  const goals = useMemo(() => calculateNutritionGoals(state.profile), [state.profile]);
  const allFoods = useMemo(() => [...state.customFoods, ...FRENCH_FOODS_DB], [state.customFoods]);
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
    showToast(`${entries.length} aliment${entries.length > 1 ? 's' : ''} ajouté${entries.length > 1 ? 's' : ''} (+${totalCalories} kcal)`);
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

  const setFastingProtocol = (protocol: FastingProtocolId) => {
    setState((prev) => ({
      ...prev,
      fasting: {
        ...prev.fasting,
        protocol,
      },
    }));
  };

  const startFasting = () => {
    setState((prev) => ({
      ...prev,
      fasting: {
        ...prev.fasting,
        isActive: true,
        startTime: Date.now(),
        simulatedOffsetMs: 0,
      },
    }));
    showToast('Jeûne intermittent démarré !');
  };

  const stopFasting = () => {
    setState((prev) => {
      const { startTime, simulatedOffsetMs, protocol, history } = prev.fasting;
      if (!startTime) {
        return {
          ...prev,
          fasting: { ...prev.fasting, isActive: false, startTime: null, simulatedOffsetMs: 0 },
        };
      }
      const endTime = Date.now() + simulatedOffsetMs;
      const durationHours = Math.max(0.1, Math.round(((endTime - startTime) / 3600000) * 10) / 10);
      const targetHours = parseInt(protocol.split(':')[0], 10);
      const record = {
        id: `fast_${Date.now()}`,
        protocol,
        startTime,
        endTime,
        durationHours,
        completedTarget: durationHours >= targetHours,
      };
      return {
        ...prev,
        fasting: {
          ...prev.fasting,
          isActive: false,
          startTime: null,
          simulatedOffsetMs: 0,
          history: [record, ...history].slice(0, 10),
        },
      };
    });
    showToast('Session de jeûne enregistrée');
  };

  const simulateFastingHours = (hours: number) => {
    setState((prev) => {
      if (!prev.fasting.isActive) return prev;
      return {
        ...prev,
        fasting: {
          ...prev.fasting,
          simulatedOffsetMs: prev.fasting.simulatedOffsetMs + hours * 3600 * 1000,
        },
      };
    });
  };

  const addRecipeToJournal = (recipe: Recipe, servings: number, mealType: MealType) => {
    const safeServings = Math.max(0.5, servings);
    const totalGrams = Math.round(recipe.gramsPerServing * safeServings);
    const totalCals = Math.round(recipe.caloriesPerServing * safeServings);
    const totalCarbs = Math.round(recipe.carbsPerServing * safeServings * 10) / 10;
    const totalProt = Math.round(recipe.proteinPerServing * safeServings * 10) / 10;
    const totalFat = Math.round(recipe.fatPerServing * safeServings * 10) / 10;

    const factor = 100 / Math.max(1, totalGrams);
    const entry: MealEntry = {
      id: `recipe_entry_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      foodId: recipe.id,
      name: `${recipe.title} (${safeServings} port.)`,
      emoji: recipe.emoji,
      grams: totalGrams,
      calories: totalCals,
      carbs: totalCarbs,
      protein: totalProt,
      fat: totalFat,
      caloriesPer100g: Math.round(totalCals * factor),
      carbsPer100g: Math.round(totalCarbs * factor * 10) / 10,
      proteinPer100g: Math.round(totalProt * factor * 10) / 10,
      fatPer100g: Math.round(totalFat * factor * 10) / 10,
      source: 'recipe',
    };

    setState((prev) => {
      const prevDay = prev.days[selectedDate] ?? makeEmptyDay(selectedDate, waterGoalGlasses);
      return {
        ...prev,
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
    showToast(`${recipe.title} ajouté (+${totalCals} kcal)`);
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
        allFoods,
        customFoods: state.customFoods,
        addCustomFood,
        currentDayLog,
        getDayLog,
        addMealEntry,
        addBatchMealEntries,
        updateMealEntryGrams,
        removeMealEntry,
        setWaterGlasses,
        addActivity,
        removeActivity,
        fasting: state.fasting,
        setFastingProtocol,
        startFasting,
        stopFasting,
        simulateFastingHours,
        addRecipeToJournal,
        weightHistory: state.weightHistory,
        addWeightEntry,
        removeWeightEntry,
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
