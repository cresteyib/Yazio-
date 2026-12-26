import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Droplets,
  Dumbbell,
  Edit3,
  Flame,
  Mic,
  Plus,
  QrCode,
  RefreshCw,
  ScanBarcode,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { FoodItem, MealEntry, MealType } from '../types';
import { AnimatedNumber } from './AppleMotion';
import {
  addDays,
  getRelativeDateLabel,
  getShortDayFr,
  getWeekStrip,
  MEAL_META,
  MEAL_ORDER,
  toDateKey,
} from '../utils/nutrition';
import { ActivityModal } from './ActivityModal';
import { BreakfastSuggestionModal } from './BreakfastSuggestionModal';
import { CalendarModal } from './CalendarModal';
import { FoodModal } from './FoodModal';
import { VoiceDictationModal } from './VoiceDictationModal';

interface JournalTabProps {
  onOpenNutrition?: () => void;
  onOpenCalendar?: () => void;
  onOpenProfile?: () => void;
  onOpenScanner: (mealType: MealType) => void;
}

export function JournalTab({
  onOpenNutrition,
  onOpenCalendar,
  onOpenProfile,
  onOpenScanner,
}: JournalTabProps) {
  const {
    selectedDate,
    setSelectedDate,
    goals,
    mealTargets,
    breakfastSuggestion,
    currentDayLog,
    addBatchMealEntries,
    replaceMealEntries,
    removeMealEntry,
    setWaterGlasses,
    removeActivity,
    garminConfig,
    garminEnergyForSelectedDate,
    garminSyncing,
    garminError,
    syncGarminForDate,
  } = useYazio();

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [breakfastModalOpen, setBreakfastModalOpen] = useState(false);
  const [dismissedBreakfastDates, setDismissedBreakfastDates] = useState<Record<string, boolean>>({});
  const [foodModalState, setFoodModalState] = useState<{
    open: boolean;
    mealType: MealType;
    initialFood?: FoodItem | null;
    editingEntry?: { mealType: MealType; entry: MealEntry } | null;
  }>({ open: false, mealType: 'lunch' });
  const [voiceModalState, setVoiceModalState] = useState<{ open: boolean; mealType: MealType }>({
    open: false,
    mealType: 'lunch',
  });
  const [activityModalOpen, setActivityModalOpen] = useState(false);

  const todayKey = toDateKey();
  const weekDays = useMemo(() => getWeekStrip(selectedDate), [selectedDate]);

  // Calculs caloriques & macros du jour (sans double comptage si Garmin actif)
  const totals = useMemo(() => {
    let calories = 0;
    let carbs = 0;
    let protein = 0;
    let fat = 0;

    for (const mealType of MEAL_ORDER) {
      for (const entry of currentDayLog.meals[mealType]) {
        calories += entry.calories;
        carbs += entry.carbs;
        protein += entry.protein;
        fat += entry.fat;
      }
    }

    const manualBurned = currentDayLog.activities.reduce((sum, a) => sum + a.caloriesBurned, 0);
    const garminActive = goals.garminApplied ? (goals.garminActiveCalories ?? 0) : 0;
    const totalBudget = goals.calories + manualBurned;
    const remaining = totalBudget - calories;

    return {
      consumed: Math.round(calories),
      manualBurned: Math.round(manualBurned),
      burned: Math.round(garminActive + manualBurned),
      totalBudget: Math.round(totalBudget),
      remaining: Math.round(remaining),
      carbs: Math.round(carbs),
      protein: Math.round(protein),
      fat: Math.round(fat),
    };
  }, [currentDayLog, goals.calories, goals.garminApplied, goals.garminActiveCalories]);

  // Paramètres anneau SVG
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const rawProgress = totals.totalBudget > 0 ? totals.consumed / totals.totalBudget : 0;
  const clampedProgress = Math.max(0, Math.min(1, rawProgress));
  const strokeDashoffset = circumference * (1 - clampedProgress);
  const isOverBudget = totals.remaining < 0;

  const totalGlassSlots = Math.max(currentDayLog.waterGoalGlasses, currentDayLog.waterGlasses);
  const litersDrunk = (currentDayLog.waterGlasses * 0.25).toFixed(2).replace('.', ',');
  const litersGoal = (currentDayLog.waterGoalGlasses * 0.25).toFixed(1).replace('.', ',');

  const openFoodSearch = (mealType: MealType) => {
    setFoodModalState({ open: true, mealType, initialFood: null, editingEntry: null });
  };

  const openEditEntry = (mealType: MealType, entry: MealEntry) => {
    setFoodModalState({ open: true, mealType, initialFood: null, editingEntry: { mealType, entry } });
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Sélecteur de date interactif */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            aria-label="Jour précédent"
            className="w-9 h-9 rounded-full flex items-center justify-center yazio-card active:scale-95 transition-transform"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setCalendarOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-full yazio-card text-sm font-bold transition-transform active:scale-95"
          >
            <Calendar className="w-4 h-4" style={{ color: 'var(--accent-emerald)' }} />
            <span>{getRelativeDateLabel(selectedDate, todayKey)}</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            aria-label="Jour suivant"
            className="w-9 h-9 rounded-full flex items-center justify-center yazio-card active:scale-95 transition-transform"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Bande de 7 jours */}
        <div className="grid grid-cols-7 gap-1.5">
          {weekDays.map((dateKey) => {
            const { weekday, dayNum } = getShortDayFr(dateKey);
            const active = dateKey === selectedDate;
            const isToday = dateKey === todayKey;
            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => setSelectedDate(dateKey)}
                className="py-2 rounded-2xl flex flex-col items-center justify-center transition-all"
                style={{
                  backgroundColor: active
                    ? 'var(--accent-emerald)'
                    : isToday
                    ? 'var(--accent-emerald-soft)'
                    : 'var(--bg-card)',
                  border: active ? '1px solid var(--accent-emerald)' : '1px solid var(--border-color)',
                  color: active ? 'var(--on-emerald)' : isToday ? 'var(--accent-emerald)' : 'var(--text-secondary)',
                }}
              >
                <span className="text-[10px] font-semibold uppercase tracking-wide">{weekday}</span>
                <span
                  className="text-sm font-bold tabular-nums mt-0.5"
                  style={{ color: active ? 'var(--on-emerald)' : 'var(--text-primary)' }}
                >
                  {dayNum}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Tableau de bord supérieur fidèle à YAZIO */}
      <section className="yazio-card p-5">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 mb-5">
          {/* Calories consommées */}
          <div className="text-center">
            <div className="text-xl font-extrabold tabular-nums">
              <AnimatedNumber value={totals.consumed} />
            </div>
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Consommées
            </div>
          </div>

          {/* Anneau SVG central animé */}
          <div className="relative w-[144px] h-[144px] flex items-center justify-center">
            <svg
              className="w-full h-full -rotate-90"
              viewBox="0 0 140 140"
              aria-label="Anneau des calories restantes"
              style={{
                filter: isOverBudget
                  ? 'drop-shadow(0 0 8px rgba(255, 77, 106, 0.48))'
                  : 'drop-shadow(0 0 8px rgba(0, 255, 136, 0.44))',
              }}
            >
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="var(--ring-track)"
                strokeWidth="11"
              />
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={isOverBudget ? 'var(--accent-danger)' : 'var(--accent-emerald)'}
                strokeWidth="11"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                style={{ transition: 'stroke-dashoffset 0.6s cubic-bezier(0.22, 1, 0.36, 1), stroke 0.3s ease' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
              <span
                className="text-[28px] leading-none font-extrabold tabular-nums tracking-tight"
                style={{ color: isOverBudget ? 'var(--accent-danger)' : 'var(--text-primary)' }}
              >
                <AnimatedNumber value={Math.abs(totals.remaining)} />
              </span>
              <span className="text-[11px] font-semibold mt-1" style={{ color: 'var(--text-secondary)' }}>
                {isOverBudget ? 'kcal en trop' : 'Restantes'}
              </span>
              <span className="text-[10px] mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Obj. <AnimatedNumber value={goals.calories} /> kcal
              </span>
            </div>
          </div>

          {/* Calories brûlées / actives Garmin */}
          <div className="text-center">
            <div className="text-xl font-extrabold tabular-nums" style={{ color: 'var(--accent-amber)' }}>
              <AnimatedNumber value={totals.burned} />
            </div>
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              {goals.garminApplied && totals.manualBurned === 0 ? 'Actives Garmin' : 'Brûlées'}
            </div>
          </div>
        </div>

        {/* Bandeau Garmin Connect dynamique */}
        {(garminConfig.enabled || garminEnergyForSelectedDate) && (
          <div
            className="mb-4 px-3 py-2.5 rounded-2xl yazio-elevated flex items-center justify-between gap-2"
            style={{ border: '1px solid var(--border-subtle)' }}
          >
            <div className="min-w-0 flex items-center gap-2">
              <div
                className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
              >
                <Activity className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold">
                  <span>Garmin Connect</span>
                  {garminEnergyForSelectedDate?.source === 'simulation' && (
                    <span
                      className="px-1.5 py-0.5 rounded text-[9px] font-bold"
                      style={{ backgroundColor: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
                    >
                      Démo
                    </span>
                  )}
                </div>
                {garminEnergyForSelectedDate ? (
                  <p className="text-[10px] tabular-nums truncate" style={{ color: 'var(--text-secondary)' }}>
                    BMR {goals.garminBmrUsed ?? garminEnergyForSelectedDate.bmrCalories} + Actives{' '}
                    {garminEnergyForSelectedDate.activeCalories} ={' '}
                    {(goals.garminBmrUsed ?? garminEnergyForSelectedDate.bmrCalories) +
                      garminEnergyForSelectedDate.activeCalories}{' '}
                    kcal
                    {garminEnergyForSelectedDate.steps
                      ? ` · ${garminEnergyForSelectedDate.steps.toLocaleString('fr-FR')} pas`
                      : ''}
                  </p>
                ) : (
                  <p className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                    En attente de synchro Garmin pour ce jour
                  </p>
                )}
                {garminError && (
                  <p className="text-[10px] font-semibold mt-0.5" style={{ color: 'var(--accent-danger)' }}>
                    {garminError}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={garminSyncing}
              onClick={() => {
                if (!garminConfig.workerUrl.trim() && onOpenProfile) {
                  onOpenProfile();
                  return;
                }
                void syncGarminForDate(selectedDate, { forceRefresh: true });
              }}
              aria-label="Synchroniser Garmin Connect"
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform active:scale-90 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                color: 'var(--accent-emerald)',
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${garminSyncing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}

        {/* 3 Barres de macronutriments */}
        <div className="pt-4 border-t" style={{ borderColor: 'var(--border-color)' }}>
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Glucides', value: totals.carbs, target: goals.carbs, color: 'var(--accent-blue)' },
              { label: 'Protéines', value: totals.protein, target: goals.protein, color: 'var(--accent-emerald)' },
              { label: 'Lipides', value: totals.fat, target: goals.fat, color: 'var(--accent-amber)' },
            ].map((macro) => {
              const ratio = Math.max(0, Math.min(1, macro.value / Math.max(1, macro.target)));
              return (
                <div key={macro.label}>
                  <div className="flex items-center justify-between text-[11px] font-semibold mb-1.5">
                    <span style={{ color: 'var(--text-secondary)' }}>{macro.label}</span>
                  </div>
                  <div
                    className="h-2 rounded-full overflow-hidden mb-1.5"
                    style={{ backgroundColor: 'var(--ring-track)' }}
                  >
                    <div
                      className="h-full w-full rounded-full"
                      style={{
                        backgroundColor: macro.color,
                        transformOrigin: 'left center',
                        transform: `scaleX(${ratio})`,
                        boxShadow: ratio > 0 ? `0 0 10px -1px ${macro.color}` : 'none',
                        transition: 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
                        willChange: 'transform',
                      }}
                    />
                  </div>
                  <div className="text-[11px] font-bold tabular-nums">
                    <AnimatedNumber value={macro.value} />{' '}
                    <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                      / {macro.target} g
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {onOpenNutrition && (
            <button
              type="button"
              onClick={onOpenNutrition}
              className="mt-3 w-full py-2 px-3 rounded-xl yazio-elevated flex items-center justify-between text-[11px] font-bold transition-transform active:scale-[0.99]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span>Personnaliser les macros & générer un menu</span>
              <ChevronRight className="w-3.5 h-3.5" style={{ color: 'var(--accent-emerald)' }} />
            </button>
          )}
        </div>
      </section>

      {/* Raccourcis Dictée vocale & Scanner */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setVoiceModalState({ open: true, mealType: 'lunch' })}
          className="yazio-card p-3 flex items-center gap-2.5 text-left transition-transform active:scale-[0.98]"
        >
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
          >
            <Mic className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold leading-tight">Dictée vocale</div>
            <div className="text-[11px] leading-tight mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
              Dictez votre repas
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenScanner('snack')}
          className="yazio-card p-3 flex items-center gap-2.5 text-left transition-transform active:scale-[0.98]"
        >
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
          >
            <ScanBarcode className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold leading-tight">Scanner EAN</div>
            <div className="text-[11px] leading-tight mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Caméra ou photo
            </div>
          </div>
        </button>
      </section>

      {/* Proposition intelligente de petit-déjeuner basée sur les habitudes */}
      {breakfastSuggestion && !dismissedBreakfastDates[selectedDate] && (
        <section
          role="button"
          tabIndex={0}
          onClick={() => setBreakfastModalOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setBreakfastModalOpen(true);
            }
          }}
          className="yazio-card p-4 space-y-3 cursor-pointer transition-transform active:scale-[0.99]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
              >
                <Coffee className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">Proposition de petit-déjeuner</h3>
                <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                  {breakfastSuggestion.habitLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-xs font-extrabold tabular-nums" style={{ color: 'var(--accent-emerald)' }}>
                {breakfastSuggestion.totalCalories} kcal
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDismissedBreakfastDates((prev) => ({ ...prev, [selectedDate]: true }));
                }}
                aria-label="Masquer la proposition pour ce jour"
                className="p-1 rounded-lg"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {breakfastSuggestion.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base shrink-0">{item.food.emoji}</span>
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{item.food.name}</div>
                    {item.food.brand && (
                      <div className="text-[10px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                        {item.food.brand}
                      </div>
                    )}
                  </div>
                </div>
                <span className="text-[11px] font-bold tabular-nums shrink-0" style={{ color: 'var(--text-secondary)' }}>
                  {item.grams} g
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[10px] font-semibold flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              <Edit3 className="w-3 h-3" /> Touchez pour modifier
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const itemsPayload = breakfastSuggestion.items.map((it) => ({
                  food: it.food,
                  grams: it.grams,
                  source: 'database' as const,
                }));
                if (currentDayLog.meals.breakfast.length > 0) {
                  replaceMealEntries(
                    'breakfast',
                    itemsPayload,
                    `Petit-déjeuner remplacé (${breakfastSuggestion.totalCalories} kcal)`
                  );
                } else {
                  addBatchMealEntries('breakfast', itemsPayload);
                }
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-white flex items-center gap-1 shrink-0 transition-transform active:scale-95"
              style={{ backgroundColor: 'var(--accent-emerald)' }}
            >
              <Check className="w-3.5 h-3.5" />{' '}
              {currentDayLog.meals.breakfast.length > 0 ? 'Remplacer en 1 clic' : 'Ajouter en 1 clic'}
            </button>
          </div>
        </section>
      )}

      {/* 4 Sections de repas */}
      <section className="space-y-3">
        {MEAL_ORDER.map((mealType) => {
          const meta = MEAL_META[mealType];
          const entries = currentDayLog.meals[mealType];
          const mealTarget = mealTargets[mealType];
          const mealCalories = Math.round(entries.reduce((sum, item) => sum + item.calories, 0));
          const mealProtein = Math.round(entries.reduce((sum, item) => sum + item.protein, 0));
          const mealCarbs = Math.round(entries.reduce((sum, item) => sum + item.carbs, 0));
          const mealFat = Math.round(entries.reduce((sum, item) => sum + item.fat, 0));

          return (
            <div key={mealType} className="yazio-card p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-2xl flex items-center justify-center text-xl shrink-0 yazio-elevated"
                  >
                    {meta.emoji}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold truncate">{meta.label}</h3>
                    <p className="text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {mealCalories > 0
                        ? `${mealCalories} / ${mealTarget.calories} kcal · ${mealTarget.pct}%`
                        : `Cible : ${mealTarget.calories} kcal (${mealTarget.pct}%)`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenScanner(mealType)}
                    aria-label={`Scanner pour ${meta.label}`}
                    className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated transition-transform active:scale-90"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <QrCode className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openFoodSearch(mealType)}
                    aria-label={`Ajouter un aliment à ${meta.label}`}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white transition-transform active:scale-90"
                    style={{ backgroundColor: 'var(--accent-emerald)' }}
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="mt-2.5 flex items-center gap-2 text-[10px] font-bold tabular-nums">
                <span
                  className="px-2 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
                >
                  P {mealProtein}/{mealTarget.protein}g
                </span>
                <span
                  className="px-2 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
                >
                  G {mealCarbs}/{mealTarget.carbs}g
                </span>
                <span
                  className="px-2 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
                >
                  L {mealFat}/{mealTarget.fat}g
                </span>
              </div>

              {entries.length > 0 && (
                <div className="mt-3 pt-3 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
                  <AnimatePresence initial={false}>
                    {entries.map((entry) => (
                      <motion.div
                        key={entry.id}
                        layout
                        initial={{ opacity: 0, y: 8, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, x: -16, scale: 0.96, transition: { duration: 0.2 } }}
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        onClick={() => openEditEntry(mealType, entry)}
                        className="mtrack-pressable flex items-center justify-between gap-2 py-1.5 px-2 -mx-2 rounded-xl cursor-pointer transition-colors hover:bg-white/[0.03]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-lg shrink-0">{entry.emoji}</span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{entry.name}</div>
                            {entry.brand && (
                              <div className="text-[10px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                                {entry.brand}
                              </div>
                            )}
                            <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                              {entry.grams} g · P {entry.protein}g · G {entry.carbs}g · L {entry.fat}g
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-bold tabular-nums">{entry.calories} kcal</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeMealEntry(mealType, entry.id);
                            }}
                            aria-label={`Supprimer ${entry.name}`}
                            className="p-1.5 rounded-lg"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Suivi d'hydratation interactif (verres de 250 ml) */}
      <section className="yazio-card p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
            >
              <Droplets className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Hydratation</h3>
              <p className="text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {litersDrunk} / {litersGoal} L ({currentDayLog.waterGlasses} × 250 ml)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setWaterGlasses(currentDayLog.waterGlasses + 1)}
            aria-label="Ajouter un verre d’eau de 250 ml"
            className="px-3 py-1.5 rounded-full text-xs font-bold text-white flex items-center gap-1"
            style={{ backgroundColor: 'var(--accent-blue)' }}
          >
            <Plus className="w-3.5 h-3.5" /> 250 ml
          </button>
        </div>

        <div className="grid grid-cols-8 gap-2">
          {Array.from({ length: totalGlassSlots }).map((_, idx) => {
            const glassNum = idx + 1;
            const filled = glassNum <= currentDayLog.waterGlasses;
            return (
              <button
                key={glassNum}
                type="button"
                onClick={() =>
                  setWaterGlasses(filled && glassNum === currentDayLog.waterGlasses ? glassNum - 1 : glassNum)
                }
                aria-label={`Verre d’eau ${glassNum} (250 ml)`}
                className="h-12 rounded-xl relative overflow-hidden flex items-end justify-center"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: filled ? '1.5px solid var(--accent-blue)' : '1px solid var(--border-subtle)',
                  boxShadow: filled ? '0 0 12px -4px rgba(0, 229, 255, 0.55)' : 'none',
                }}
              >
                <div
                  className={`w-full h-full ${filled ? 'animate-water-fill' : ''}`}
                  style={{
                    transformOrigin: 'bottom center',
                    transform: filled ? 'scaleY(0.84)' : 'scaleY(0)',
                    background: 'linear-gradient(180deg, #00E5FF 0%, #0284C7 100%)',
                    opacity: filled ? 0.92 : 0,
                    transition:
                      'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease',
                    willChange: 'transform, opacity',
                  }}
                />
                <span
                  className="absolute inset-0 flex items-center justify-center text-[10px] font-bold tabular-nums"
                  style={{ color: filled ? 'var(--on-blue)' : 'var(--text-muted)' }}
                >
                  {filled ? '✓' : '250'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Suivi des activités physiques */}
      <section className="yazio-card p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
            >
              <Dumbbell className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Activités physiques</h3>
              <p className="text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {totals.burned > 0 ? `${totals.burned} kcal créditées au journal` : 'Ajoutez une séance sportive'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActivityModalOpen(true)}
            aria-label="Ajouter une activité sportive"
            className="w-9 h-9 rounded-full flex items-center justify-center text-white"
            style={{ backgroundColor: 'var(--accent-amber)' }}
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        {currentDayLog.activities.length === 0 ? (
          <button
            type="button"
            onClick={() => setActivityModalOpen(true)}
            className="w-full py-2.5 px-3 rounded-xl text-xs font-semibold yazio-elevated flex items-center justify-center gap-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Flame className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
            Course, marche, musculation, vélo, natation...
          </button>
        ) : (
          <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <AnimatePresence initial={false}>
              {currentDayLog.activities.map((act) => (
                <motion.div
                  key={act.id}
                  layout
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -16, scale: 0.96, transition: { duration: 0.2 } }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="flex items-center justify-between py-1"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-lg">{act.emoji}</span>
                    <div>
                      <div className="text-xs font-semibold">{act.name}</div>
                      <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {act.durationMin} min
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold tabular-nums" style={{ color: 'var(--accent-amber)' }}>
                      +{act.caloriesBurned} kcal
                    </span>
                    <button
                      type="button"
                      onClick={() => removeActivity(act.id)}
                      aria-label={`Supprimer ${act.name}`}
                      className="p-1.5 rounded-lg"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {!garminConfig.enabled && onOpenProfile && (
          <button
            type="button"
            onClick={onOpenProfile}
            className="mt-2.5 w-full py-2 px-3 rounded-xl text-[11px] font-bold flex items-center justify-between yazio-elevated transition-transform active:scale-[0.99]"
            style={{ color: 'var(--accent-emerald)', border: '1px solid var(--border-subtle)' }}
          >
            <span className="inline-flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              Connecter Garmin Connect (Worker)
            </span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </section>

      {/* Modales */}
      <CalendarModal
        isOpen={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        onOpenFullCalendar={onOpenCalendar}
      />
      <FoodModal
        isOpen={foodModalState.open}
        initialMealType={foodModalState.mealType}
        initialFood={foodModalState.initialFood}
        editingEntry={foodModalState.editingEntry}
        onClose={() => setFoodModalState((prev) => ({ ...prev, open: false }))}
      />
      <VoiceDictationModal
        isOpen={voiceModalState.open}
        initialMealType={voiceModalState.mealType}
        onClose={() => setVoiceModalState((prev) => ({ ...prev, open: false }))}
      />
      <ActivityModal isOpen={activityModalOpen} onClose={() => setActivityModalOpen(false)} />
      <BreakfastSuggestionModal
        isOpen={breakfastModalOpen}
        suggestion={breakfastSuggestion}
        hasExistingBreakfast={currentDayLog.meals.breakfast.length > 0}
        onClose={() => setBreakfastModalOpen(false)}
      />
    </div>
  );
}
