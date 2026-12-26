import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  Check,
  Minus,
  PieChart,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  Wand2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { MealType, MenuDietStyle } from '../types';
import { AnimatedNumber } from './AppleMotion';
import {
  getRelativeDateLabel,
  MEAL_META,
  MEAL_ORDER,
  rebalanceMealDistribution,
} from '../utils/nutrition';
import {
  analyzeAndOptimizeMeal,
  computeMacrosFromPreset,
  DIET_STYLE_META,
  generatePersonalizedMenu,
  MACRO_PRESETS,
  MEAL_SPLIT_PRESETS,
} from '../utils/nutritionOptimizer';

type NutritionSubTab = 'goals' | 'meals' | 'menus';
type MacroKey = 'protein' | 'carbs' | 'fat';

interface MacroCardConfig {
  key: MacroKey;
  label: string;
  color: string;
  softBg: string;
  rangeClass: string;
  min: number;
  max: number;
  kcalPerGram: number;
}

const MACRO_CONFIGS: MacroCardConfig[] = [
  {
    key: 'protein',
    label: 'Protéines',
    color: 'var(--accent-emerald)',
    softBg: 'var(--accent-emerald-soft)',
    rangeClass: 'macro-range-protein',
    min: 30,
    max: 320,
    kcalPerGram: 4,
  },
  {
    key: 'carbs',
    label: 'Glucides',
    color: 'var(--accent-blue)',
    softBg: 'var(--accent-blue-soft)',
    rangeClass: 'macro-range-carbs',
    min: 20,
    max: 500,
    kcalPerGram: 4,
  },
  {
    key: 'fat',
    label: 'Lipides',
    color: 'var(--accent-amber)',
    softBg: 'var(--accent-amber-soft)',
    rangeClass: 'macro-range-fat',
    min: 20,
    max: 180,
    kcalPerGram: 9,
  },
];

const DIET_STYLES: MenuDietStyle[] = ['equilibre', 'proteine', 'vegetarien', 'express'];

interface NutritionTabProps {
  onNavigateToJournal: () => void;
}

export function NutritionTab({ onNavigateToJournal }: NutritionTabProps) {
  const {
    selectedDate,
    profile,
    goals,
    customMacros,
    setCustomMacros,
    resetCustomMacros,
    mealDistribution,
    setMealDistribution,
    mealTargets,
    allFoods,
    currentDayLog,
    addBatchMealEntries,
    replaceMealEntries,
    applyFullDayMenu,
    showToast,
  } = useYazio();

  const [subTab, setSubTab] = useState<NutritionSubTab>('goals');
  const [macroDrafts, setMacroDrafts] = useState<Partial<Record<MacroKey, string>>>({});
  const [dietStyle, setDietStyle] = useState<MenuDietStyle>('equilibre');
  const [variantOffsets, setVariantOffsets] = useState<Record<MealType, number>>({
    breakfast: 0,
    lunch: 0,
    dinner: 0,
    snack: 0,
  });

  const totalMacroKcal = Math.max(1, goals.protein * 4 + goals.carbs * 4 + goals.fat * 9);
  const proteinPct = Math.round(((goals.protein * 4) / totalMacroKcal) * 100);
  const carbsPct = Math.round(((goals.carbs * 4) / totalMacroKcal) * 100);
  const fatPct = Math.max(0, 100 - proteinPct - carbsPct);

  const handleMacroValueChange = (key: MacroKey, nextVal: number) => {
    const cfg = MACRO_CONFIGS.find((c) => c.key === key)!;
    const clamped = Math.max(cfg.min, Math.min(cfg.max, Math.round(nextVal)));
    setCustomMacros({
      protein: key === 'protein' ? clamped : goals.protein,
      carbs: key === 'carbs' ? clamped : goals.carbs,
      fat: key === 'fat' ? clamped : goals.fat,
    });
  };

  const handleMacroTextChange = (key: MacroKey, raw: string) => {
    const sanitized = raw.replace(/[^0-9]/g, '');
    setMacroDrafts((prev) => ({ ...prev, [key]: sanitized }));
    if (!sanitized) return;
    const parsed = parseInt(sanitized, 10);
    const cfg = MACRO_CONFIGS.find((c) => c.key === key)!;
    if (!Number.isNaN(parsed) && parsed >= cfg.min && parsed <= cfg.max) {
      handleMacroValueChange(key, parsed);
    }
  };

  const handleMacroTextBlur = (key: MacroKey) => {
    const raw = macroDrafts[key];
    if (raw !== undefined && raw !== '') {
      const parsed = parseInt(raw, 10);
      if (!Number.isNaN(parsed)) {
        handleMacroValueChange(key, parsed);
      }
    }
    setMacroDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  // Analyses par repas pour le jour actif
  const mealOptimizations = useMemo(
    () =>
      MEAL_ORDER.map((mealType) =>
        analyzeAndOptimizeMeal(mealType, currentDayLog.meals[mealType], mealTargets[mealType], allFoods)
      ),
    [currentDayLog.meals, mealTargets, allFoods]
  );

  // Générateur de menu complet
  const generatedMenu = useMemo(
    () => generatePersonalizedMenu(allFoods, mealTargets, dietStyle, variantOffsets),
    [allFoods, mealTargets, dietStyle, variantOffsets]
  );

  const handleRegenerateAllMeals = () => {
    setVariantOffsets((prev) => ({
      breakfast: prev.breakfast + 1,
      lunch: prev.lunch + 1,
      dinner: prev.dinner + 1,
      snack: prev.snack + 1,
    }));
    showToast('Nouveau menu complet généré');
  };

  const handleCycleMealVariant = (mealType: MealType) => {
    setVariantOffsets((prev) => ({
      ...prev,
      [mealType]: prev[mealType] + 1,
    }));
  };

  const handleApplyPortionAdjustment = (mealType: MealType) => {
    const analysis = mealOptimizations.find((m) => m.mealType === mealType);
    if (!analysis || analysis.portionAdjustments.length === 0) return;

    const adjMap = new Map(analysis.portionAdjustments.map((a) => [a.entryId, a.recommendedGrams]));
    const updatedItems = currentDayLog.meals[mealType]
      .map((entry) => {
        const food = allFoods.find((f) => f.id === entry.foodId);
        const fallbackFood = food ?? {
          id: entry.foodId,
          name: entry.name,
          brand: entry.brand,
          emoji: entry.emoji,
          category: 'Personnalisé' as const,
          caloriesPer100g: entry.caloriesPer100g,
          carbsPer100g: entry.carbsPer100g,
          proteinPer100g: entry.proteinPer100g,
          fatPer100g: entry.fatPer100g,
          defaultGrams: entry.grams,
          portionLabel: `${entry.grams} g`,
        };
        return {
          food: fallbackFood,
          grams: adjMap.get(entry.id) ?? entry.grams,
          source: 'optimizer' as const,
        };
      });

    replaceMealEntries(
      mealType,
      updatedItems,
      `Portions de ${MEAL_META[mealType].label} optimisées`
    );
  };

  const handleApplyFullDayMenu = () => {
    const payload = {
      breakfast: generatedMenu.meals.breakfast.items.map((i) => ({ food: i.food, grams: i.grams })),
      lunch: generatedMenu.meals.lunch.items.map((i) => ({ food: i.food, grams: i.grams })),
      dinner: generatedMenu.meals.dinner.items.map((i) => ({ food: i.food, grams: i.grams })),
      snack: generatedMenu.meals.snack.items.map((i) => ({ food: i.food, grams: i.grams })),
    };
    applyFullDayMenu(payload);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Bandeau synthèse macros dynamique et coloré */}
      <section className="yazio-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Cible quotidienne
              </span>
              <span
                className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                style={{
                  backgroundColor: customMacros.enabled ? 'var(--accent-blue-soft)' : 'var(--accent-emerald-soft)',
                  color: customMacros.enabled ? 'var(--accent-blue)' : 'var(--accent-emerald)',
                }}
              >
                {customMacros.enabled ? 'Personnalisé' : 'Auto · Mifflin-St Jeor'}
              </span>
            </div>
            <div className="text-2xl font-extrabold tabular-nums mt-0.5">
              <AnimatedNumber value={goals.calories} />{' '}
              <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                kcal / jour
              </span>
            </div>
          </div>

          {customMacros.enabled && (
            <button
              type="button"
              onClick={resetCustomMacros}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 yazio-elevated"
              style={{ color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="w-3 h-3" /> Auto
            </button>
          )}
        </div>

        {/* Barre empilée tricolore P / G / L */}
        <div className="h-3 rounded-full overflow-hidden flex gap-0.5" style={{ backgroundColor: 'var(--ring-track)' }}>
          <motion.div
            className="h-full rounded-l-full"
            style={{ backgroundColor: 'var(--accent-emerald)' }}
            animate={{ width: `${proteinPct}%` }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
          />
          <motion.div
            className="h-full"
            style={{ backgroundColor: 'var(--accent-blue)' }}
            animate={{ width: `${carbsPct}%` }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
          />
          <motion.div
            className="h-full rounded-r-full"
            style={{ backgroundColor: 'var(--accent-amber)' }}
            animate={{ width: `${fatPct}%` }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
          />
        </div>

        <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
          <div className="p-2 rounded-xl" style={{ backgroundColor: 'var(--accent-emerald-soft)' }}>
            <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--accent-emerald)' }}>
              Protéines · {proteinPct}%
            </div>
            <div className="text-sm font-extrabold">
              <AnimatedNumber value={goals.protein} /> g
            </div>
          </div>
          <div className="p-2 rounded-xl" style={{ backgroundColor: 'var(--accent-blue-soft)' }}>
            <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--accent-blue)' }}>
              Glucides · {carbsPct}%
            </div>
            <div className="text-sm font-extrabold">
              <AnimatedNumber value={goals.carbs} /> g
            </div>
          </div>
          <div className="p-2 rounded-xl" style={{ backgroundColor: 'var(--accent-amber-soft)' }}>
            <div className="text-[10px] font-bold uppercase" style={{ color: 'var(--accent-amber)' }}>
              Lipides · {fatPct}%
            </div>
            <div className="text-sm font-extrabold">
              <AnimatedNumber value={goals.fat} /> g
            </div>
          </div>
        </div>
      </section>

      {/* Sélecteur d'outils nutritionnels avec Framer Motion */}
      <LayoutGroup id="nutrition-subtabs">
        <div className="yazio-card p-1.5 grid grid-cols-3 gap-1">
          {(
            [
              { id: 'goals', label: 'Objectifs', icon: SlidersHorizontal },
              { id: 'meals', label: 'Par repas', icon: PieChart },
              { id: 'menus', label: 'Menus', icon: Wand2 },
            ] as Array<{ id: NutritionSubTab; label: string; icon: typeof SlidersHorizontal }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className="relative py-2 px-2 rounded-2xl flex items-center justify-center gap-1.5 text-xs font-bold transition-colors"
                style={{ color: active ? 'var(--on-emerald)' : 'var(--text-secondary)' }}
              >
                {active && (
                  <motion.div
                    layoutId="nutrition-subtab"
                    className="absolute inset-0 rounded-2xl"
                    style={{
                      backgroundColor: 'var(--accent-emerald)',
                      boxShadow: '0 0 18px -4px rgba(0, 255, 136, 0.55)',
                    }}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      {/* Sous-vue 1 : Objectifs macros dynamiques & colorés */}
      <AnimatePresence mode="wait" initial={false}>
        {subTab === 'goals' && (
          <motion.div
            key="sub-goals"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            {/* Préréglages rapides */}
            <section className="yazio-card p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Préréglages de répartition</h2>
                <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  Base {goals.calories} kcal
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {MACRO_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      const next = computeMacrosFromPreset(goals.calories, preset);
                      setCustomMacros(next);
                      setMacroDrafts({});
                      showToast(`Profil ${preset.label} appliqué`);
                    }}
                    className="p-2.5 rounded-2xl text-left yazio-elevated transition-transform active:scale-[0.98]"
                  >
                    <div className="text-xs font-bold">{preset.label}</div>
                    <div className="text-[10px] mt-0.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {preset.desc}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Cartes interactives Protéines, Glucides, Lipides */}
            <section className="space-y-3">
              {MACRO_CONFIGS.map((cfg) => {
                const currentVal = goals[cfg.key];
                const kcalFromMacro = currentVal * cfg.kcalPerGram;
                const pctOfCalories = Math.round((kcalFromMacro / totalMacroKcal) * 100);
                const gramsPerKg = profile.weightKg > 0 ? (currentVal / profile.weightKg).toFixed(1) : '—';
                const sliderPct = Math.max(
                  0,
                  Math.min(100, ((currentVal - cfg.min) / (cfg.max - cfg.min)) * 100)
                );
                const draftVal = macroDrafts[cfg.key] ?? String(currentVal);

                return (
                  <div key={cfg.key} className="yazio-card p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3 h-8 rounded-full shrink-0"
                          style={{ backgroundColor: cfg.color }}
                        />
                        <div>
                          <div className="text-sm font-bold">{cfg.label}</div>
                          <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            {kcalFromMacro} kcal ({pctOfCalories} %) · {gramsPerKg} g/kg
                          </div>
                        </div>
                      </div>

                      {/* Contrôles -5g / saisie texte / +5g */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setMacroDrafts((prev) => {
                              const next = { ...prev };
                              delete next[cfg.key];
                              return next;
                            });
                            handleMacroValueChange(cfg.key, currentVal - 5);
                          }}
                          aria-label={`Diminuer ${cfg.label} de 5 g`}
                          className="w-8 h-8 rounded-xl flex items-center justify-center yazio-elevated active:scale-90 transition-transform"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>

                        <div
                          className="flex items-center rounded-xl px-2 py-1"
                          style={{ backgroundColor: cfg.softBg }}
                        >
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="off"
                            value={draftVal}
                            onChange={(e) => handleMacroTextChange(cfg.key, e.target.value)}
                            onBlur={() => handleMacroTextBlur(cfg.key)}
                            aria-label={`Objectif ${cfg.label} en grammes`}
                            className="w-11 text-center text-sm font-extrabold tabular-nums bg-transparent outline-none"
                            style={{ color: cfg.color }}
                          />
                          <span className="text-[11px] font-bold" style={{ color: cfg.color }}>
                            g
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setMacroDrafts((prev) => {
                              const next = { ...prev };
                              delete next[cfg.key];
                              return next;
                            });
                            handleMacroValueChange(cfg.key, currentVal + 5);
                          }}
                          aria-label={`Augmenter ${cfg.label} de 5 g`}
                          className="w-8 h-8 rounded-xl flex items-center justify-center yazio-elevated active:scale-90 transition-transform"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Curseur coloré dynamique */}
                    <input
                      type="range"
                      min={cfg.min}
                      max={cfg.max}
                      step={1}
                      value={Math.min(cfg.max, Math.max(cfg.min, currentVal))}
                      onChange={(e) => {
                        setMacroDrafts((prev) => {
                          const next = { ...prev };
                          delete next[cfg.key];
                          return next;
                        });
                        handleMacroValueChange(cfg.key, parseInt(e.target.value, 10));
                      }}
                      aria-label={`Curseur ${cfg.label}`}
                      className={`macro-range ${cfg.rangeClass}`}
                      style={{
                        background: `linear-gradient(to right, ${cfg.color} ${sliderPct}%, var(--ring-track) ${sliderPct}%)`,
                      }}
                    />
                  </div>
                );
              })}
            </section>
          </motion.div>
        )}

        {/* Sous-vue 2 : Répartition et optimisation par repas */}
        {subTab === 'meals' && (
          <motion.div
            key="sub-meals"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="space-y-4"
          >
            {/* Configurateur de répartition par repas */}
            <section className="yazio-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Répartition sur la journée</h2>
                <span
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
                >
                  Total 100 %
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {MEAL_SPLIT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setMealDistribution(preset.distribution);
                      showToast(`Répartition ${preset.label} appliquée`);
                    }}
                    className="p-2.5 rounded-xl text-left yazio-elevated transition-transform active:scale-[0.98]"
                  >
                    <div className="text-xs font-bold">{preset.label}</div>
                    <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {preset.desc} %
                    </div>
                  </button>
                ))}
              </div>

              <div className="space-y-2 pt-1">
                {MEAL_ORDER.map((mealType) => {
                  const meta = MEAL_META[mealType];
                  const pct = mealDistribution[mealType];
                  const t = mealTargets[mealType];

                  return (
                    <div
                      key={mealType}
                      className="p-2.5 rounded-2xl yazio-elevated flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-lg shrink-0">{meta.emoji}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{meta.label}</div>
                          <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            {t.calories} kcal ·{' '}
                            <span style={{ color: 'var(--accent-emerald)' }}>P {t.protein}g</span> ·{' '}
                            <span style={{ color: 'var(--accent-blue)' }}>G {t.carbs}g</span> ·{' '}
                            <span style={{ color: 'var(--accent-amber)' }}>L {t.fat}g</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setMealDistribution(rebalanceMealDistribution(mealDistribution, mealType, pct - 5))
                          }
                          disabled={pct <= 0}
                          aria-label={`Réduire part ${meta.label}`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center yazio-card disabled:opacity-40"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-9 text-center text-xs font-extrabold tabular-nums">{pct}%</span>
                        <button
                          type="button"
                          onClick={() =>
                            setMealDistribution(rebalanceMealDistribution(mealDistribution, mealType, pct + 5))
                          }
                          disabled={pct >= 70}
                          aria-label={`Augmenter part ${meta.label}`}
                          className="w-7 h-7 rounded-lg flex items-center justify-center yazio-card disabled:opacity-40"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Optimisation en direct des repas du jour */}
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-bold">
                  Optimisation · {getRelativeDateLabel(selectedDate)}
                </h2>
                <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Macros consommées vs cible
                </span>
              </div>

              {mealOptimizations.map((analysis) => {
                const meta = MEAL_META[analysis.mealType];
                const statusBadge =
                  analysis.status === 'optimal'
                    ? { text: 'Équilibré', bg: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }
                    : analysis.status === 'over'
                    ? { text: 'Excès', bg: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }
                    : analysis.status === 'empty'
                    ? { text: 'À planifier', bg: 'var(--bg-elevated)', color: 'var(--text-muted)' }
                    : { text: `Score ${analysis.score}%`, bg: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' };

                return (
                  <div key={analysis.mealType} className="yazio-card p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xl shrink-0">{meta.emoji}</span>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold truncate">{meta.label}</h3>
                          <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            {analysis.consumed.calories} / {analysis.target.calories} kcal ({analysis.target.pct}%)
                          </p>
                        </div>
                      </div>
                      <span
                        className="px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0"
                        style={{ backgroundColor: statusBadge.bg, color: statusBadge.color }}
                      >
                        {statusBadge.text}
                      </span>
                    </div>

                    {/* 3 mini barres P / G / L */}
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        {
                          label: 'Protéines',
                          val: analysis.consumed.protein,
                          target: analysis.target.protein,
                          color: 'var(--accent-emerald)',
                        },
                        {
                          label: 'Glucides',
                          val: analysis.consumed.carbs,
                          target: analysis.target.carbs,
                          color: 'var(--accent-blue)',
                        },
                        {
                          label: 'Lipides',
                          val: analysis.consumed.fat,
                          target: analysis.target.fat,
                          color: 'var(--accent-amber)',
                        },
                      ].map((m) => {
                        const pct = m.target > 0 ? Math.min(100, Math.round((m.val / m.target) * 100)) : 0;
                        return (
                          <div key={m.label} className="p-2 rounded-xl yazio-elevated">
                            <div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                              {m.label}
                            </div>
                            <div className="h-1.5 rounded-full overflow-hidden my-1" style={{ backgroundColor: 'var(--ring-track)' }}>
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{ width: `${pct}%`, backgroundColor: m.color }}
                              />
                            </div>
                            <div className="text-[11px] font-bold tabular-nums">
                              {Math.round(m.val)}
                              <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                                /{m.target}g
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Option A : Ajuster les portions existantes */}
                    {analysis.portionAdjustments.length > 0 && analysis.adjustedTotals && (
                      <div
                        className="p-3 rounded-2xl space-y-2"
                        style={{ backgroundColor: 'var(--accent-emerald-soft)' }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold flex items-center gap-1.5" style={{ color: 'var(--accent-emerald)' }}>
                            <Sparkles className="w-3.5 h-3.5" /> Ajustement optimal des portions
                          </span>
                          <span className="text-[10px] font-bold tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            → {analysis.adjustedTotals.calories} kcal
                          </span>
                        </div>

                        <div className="space-y-1">
                          {analysis.portionAdjustments.map((adj) => (
                            <div key={adj.entryId} className="flex items-center justify-between text-[11px]">
                              <span className="truncate pr-2">
                                {adj.emoji} {adj.name}
                              </span>
                              <span className="font-bold tabular-nums shrink-0">
                                {adj.currentGrams} g →{' '}
                                <span style={{ color: 'var(--accent-emerald)' }}>{adj.recommendedGrams} g</span>
                              </span>
                            </div>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleApplyPortionAdjustment(analysis.mealType)}
                          className="w-full py-2 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-transform active:scale-[0.99]"
                          style={{ backgroundColor: 'var(--accent-emerald)' }}
                        >
                          <Check className="w-3.5 h-3.5" /> Appliquer les portions ajustées
                        </button>
                      </div>
                    )}

                    {/* Option B : Compléter les macros manquantes */}
                    {analysis.suggestedAdditions.length > 0 && (
                      <div className="p-3 rounded-2xl yazio-elevated space-y-2">
                        <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: 'var(--accent-blue)' }}>
                          <Utensils className="w-3.5 h-3.5" /> Compléter ce repas selon vos cibles
                        </div>

                        <div className="space-y-1.5">
                          {analysis.suggestedAdditions.map((sug) => (
                            <div key={sug.food.id} className="flex items-center justify-between gap-2 text-[11px]">
                              <div className="min-w-0">
                                <span className="font-semibold truncate block">
                                  {sug.food.emoji} {sug.food.name}
                                </span>
                                {sug.food.brand && (
                                  <span className="text-[10px] font-medium truncate block" style={{ color: 'var(--text-muted)' }}>
                                    {sug.food.brand}
                                  </span>
                                )}
                                <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                  {sug.reason} · P {sug.protein}g · G {sug.carbs}g · L {sug.fat}g
                                </span>
                              </div>
                              <span className="font-bold tabular-nums shrink-0">
                                {sug.grams} g ({sug.calories} kcal)
                              </span>
                            </div>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            addBatchMealEntries(
                              analysis.mealType,
                              analysis.suggestedAdditions.map((s) => ({
                                food: s.food,
                                grams: s.grams,
                                source: 'optimizer',
                              }))
                            )
                          }
                          className="w-full py-2 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-transform active:scale-[0.99]"
                          style={{ backgroundColor: 'var(--accent-blue)' }}
                        >
                          <Plus className="w-3.5 h-3.5" /> Ajouter au {meta.shortLabel.toLowerCase()}
                        </button>
                      </div>
                    )}

                    {analysis.status === 'optimal' && (
                      <div
                        className="text-[11px] font-semibold flex items-center gap-1.5"
                        style={{ color: 'var(--accent-emerald)' }}
                      >
                        <Check className="w-3.5 h-3.5" /> Ce repas correspond parfaitement à vos objectifs macros.
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          </motion.div>
        )}

        {/* Sous-vue 3 : Générateur de menus personnalisés */}
        {subTab === 'menus' && (
          <motion.div
            key="sub-menus"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="space-y-4"
          >
            {/* Choix du profil de menu */}
            <section className="yazio-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold">Générateur de menus sur mesure</h2>
                  <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Portions calculées pour vos {goals.calories} kcal et macros
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRegenerateAllMeals}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 yazio-elevated transition-transform active:scale-95"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Nouveau
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {DIET_STYLES.map((styleKey) => {
                  const info = DIET_STYLE_META[styleKey];
                  const active = dietStyle === styleKey;
                  return (
                    <button
                      key={styleKey}
                      type="button"
                      onClick={() => setDietStyle(styleKey)}
                      className="p-2.5 rounded-2xl text-left transition-all"
                      style={{
                        backgroundColor: active ? 'var(--accent-emerald-soft)' : 'var(--bg-elevated)',
                        border: active ? '1.5px solid var(--accent-emerald)' : '1px solid var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold">{info.label}</span>
                        <span
                          className="text-[9px] font-bold px-1.5 py-0.5 rounded-full"
                          style={{
                            backgroundColor: active ? 'var(--accent-emerald)' : 'var(--bg-card)',
                            color: active ? '#FFFFFF' : 'var(--text-muted)',
                          }}
                        >
                          {info.badge}
                        </span>
                      </div>
                      <p className="text-[10px] mt-0.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
                        {info.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Bilan journée générée + bouton appliquer */}
              <div className="p-3 rounded-2xl yazio-elevated space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: 'var(--text-secondary)' }}>Total menu généré</span>
                  <span className="font-extrabold tabular-nums">
                    {generatedMenu.totals.calories} kcal{' '}
                    <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                      / {goals.calories}
                    </span>
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
                  <div>
                    <span style={{ color: 'var(--accent-emerald)' }} className="font-bold">
                      P {Math.round(generatedMenu.totals.protein)}g
                    </span>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>/ {goals.protein}g</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--accent-blue)' }} className="font-bold">
                      G {Math.round(generatedMenu.totals.carbs)}g
                    </span>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>/ {goals.carbs}g</span>
                  </div>
                  <div>
                    <span style={{ color: 'var(--accent-amber)' }} className="font-bold">
                      L {Math.round(generatedMenu.totals.fat)}g
                    </span>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>/ {goals.fat}g</span>
                  </div>
                </div>

                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <button
                    type="button"
                    onClick={handleApplyFullDayMenu}
                    className="py-2.5 px-3 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-transform active:scale-[0.99]"
                    style={{ backgroundColor: 'var(--accent-emerald)' }}
                  >
                    <Check className="w-4 h-4" /> Appliquer au {getRelativeDateLabel(selectedDate).toLowerCase()}
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateToJournal}
                    className="py-2.5 px-3 rounded-xl text-xs font-bold yazio-card transition-transform active:scale-95"
                  >
                    Voir Journal
                  </button>
                </div>
              </div>
            </section>

            {/* Détail des 4 repas générés */}
            <section className="space-y-3">
              {MEAL_ORDER.map((mealType) => {
                const plan = generatedMenu.meals[mealType];
                const meta = MEAL_META[mealType];

                return (
                  <div key={mealType} className="yazio-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xl shrink-0">{meta.emoji}</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                              {meta.label}
                            </span>
                            <span
                              className="text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                              style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
                            >
                              {plan.matchScore}% aligné
                            </span>
                          </div>
                          <h3 className="text-sm font-bold truncate">{plan.title}</h3>
                        </div>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-sm font-extrabold">{plan.totals.calories} kcal</div>
                        <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          Cible {plan.target.calories}
                        </div>
                      </div>
                    </div>

                    {plan.items.length > 0 && (
                      <>
                        <div className="flex flex-wrap gap-1.5 text-[10px] font-bold tabular-nums">
                          <span
                            className="px-2 py-0.5 rounded-full"
                            style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
                          >
                            Protéines {Math.round(plan.totals.protein)}g
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-full"
                            style={{ backgroundColor: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
                          >
                            Glucides {Math.round(plan.totals.carbs)}g
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-full"
                            style={{ backgroundColor: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
                          >
                            Lipides {Math.round(plan.totals.fat)}g
                          </span>
                        </div>

                        <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                          {plan.items.map((item) => (
                            <div key={item.food.id} className="flex items-center justify-between gap-2 text-xs">
                              <div className="min-w-0 pr-2">
                                <span className="truncate block">
                                  {item.food.emoji} {item.food.name}
                                </span>
                                {item.food.brand && (
                                  <span className="text-[10px] font-medium truncate block" style={{ color: 'var(--text-muted)' }}>
                                    {item.food.brand}
                                  </span>
                                )}
                              </div>
                              <span className="font-bold tabular-nums shrink-0" style={{ color: 'var(--text-secondary)' }}>
                                {item.grams} g · {item.calories} kcal
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleCycleMealVariant(mealType)}
                            className="py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 yazio-elevated active:scale-95 transition-transform"
                          >
                            <RefreshCw className="w-3.5 h-3.5" /> Variante
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              replaceMealEntries(
                                mealType,
                                plan.items.map((i) => ({ food: i.food, grams: i.grams, source: 'menu' })),
                                `${meta.label} appliqué au Journal (${plan.totals.calories} kcal)`
                              )
                            }
                            className="py-2 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5 active:scale-95 transition-transform"
                            style={{ backgroundColor: 'var(--accent-blue)' }}
                          >
                            <Plus className="w-3.5 h-3.5" /> Appliquer ce repas
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </section>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
