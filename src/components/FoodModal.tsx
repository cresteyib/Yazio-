import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { ArrowLeft, Check, Plus, Search, Sparkles, Star, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { FoodCategory, FoodItem, MealEntry, MealType } from '../types';
import { computeMacrosForGrams, MEAL_META, normalizeText } from '../utils/nutrition';
import { AnimatedNumber, AppleBottomSheet } from './AppleMotion';

interface FoodModalProps {
  isOpen: boolean;
  initialMealType: MealType;
  initialFood?: FoodItem | null;
  editingEntry?: { mealType: MealType; entry: MealEntry } | null;
  onClose: () => void;
}

type CategoryFilter = 'Tout' | 'Fréquents' | FoodCategory;

const CATEGORIES: CategoryFilter[] = [
  'Tout',
  'Fréquents',
  'Plats français',
  'Viandes & Poissons',
  'Féculents & Pains',
  'Produits laitiers',
  'Fruits & Légumes',
  'Petit-déj & Collations',
  'Personnalisé',
];

const CUSTOM_EMOJIS = ['🍽️', '🥗', '🍲', '🥩', '🍗', '🐟', '🥐', '🥣', '🍓', '🧀', '🍫', '🥤'];

function buildInitialPickedFood(
  initialFood?: FoodItem | null,
  editingEntry?: { mealType: MealType; entry: MealEntry } | null
): FoodItem | null {
  if (editingEntry) {
    const e = editingEntry.entry;
    return {
      id: e.foodId,
      name: e.name,
      brand: e.brand,
      emoji: e.emoji,
      category: 'Plats français',
      caloriesPer100g: e.caloriesPer100g,
      carbsPer100g: e.carbsPer100g,
      proteinPer100g: e.proteinPer100g,
      fatPer100g: e.fatPer100g,
      defaultGrams: e.grams,
      portionLabel: `${e.grams} g`,
    };
  }
  return initialFood ?? null;
}

function FoodModalContent({
  initialMealType,
  initialFood,
  editingEntry,
  onClose,
}: Omit<FoodModalProps, 'isOpen'>) {
  const { allFoods, frequentFoods, addCustomFood, addMealEntry, updateMealEntryGrams } = useYazio();

  const [mode, setMode] = useState<'search' | 'create'>('search');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('Tout');
  const [targetMeal, setTargetMeal] = useState<MealType>(
    editingEntry?.mealType ?? initialMealType
  );
  const [pickedFood, setPickedFood] = useState<FoodItem | null>(() =>
    buildInitialPickedFood(initialFood, editingEntry)
  );
  const [grams, setGrams] = useState<number>(() =>
    editingEntry ? editingEntry.entry.grams : initialFood?.defaultGrams || 100
  );
  const [gramsDraft, setGramsDraft] = useState<string | null>(null);

  // Formulaire "Créer un aliment"
  const [customName, setCustomName] = useState('');
  const [customBrand, setCustomBrand] = useState('');
  const [customEmoji, setCustomEmoji] = useState('🍽️');
  const [customKcal, setCustomKcal] = useState('160');
  const [customCarbs, setCustomCarbs] = useState('18');
  const [customProtein, setCustomProtein] = useState('10');
  const [customFat, setCustomFat] = useState('5');
  const [customDefaultGrams, setCustomDefaultGrams] = useState('150');
  const [customError, setCustomError] = useState('');

  const freqMap = useMemo(
    () => new Map(frequentFoods.map((f) => [f.food.id, f])),
    [frequentFoods]
  );

  const filteredFoods = useMemo(() => {
    const q = normalizeText(query);

    if (selectedCategory === 'Fréquents') {
      return frequentFoods
        .filter(({ food }) => {
          if (!q) return true;
          const haystack = normalizeText(
            `${food.name} ${food.brand ?? ''} ${food.category} ${(food.keywords ?? []).join(' ')}`
          );
          return haystack.includes(q);
        })
        .map((f) => f.food);
    }

    const list = allFoods.filter((food) => {
      if (selectedCategory !== 'Tout' && food.category !== selectedCategory) return false;
      if (!q) return true;
      const haystack = normalizeText(
        `${food.name} ${food.brand ?? ''} ${food.category} ${(food.keywords ?? []).join(' ')}`
      );
      return haystack.includes(q);
    });

    if (!q && selectedCategory === 'Tout') return list;

    return [...list].sort((a, b) => {
      const ca = freqMap.get(a.id)?.count ?? 0;
      const cb = freqMap.get(b.id)?.count ?? 0;
      return cb - ca;
    });
  }, [allFoods, frequentFoods, freqMap, query, selectedCategory]);

  const handleSelectFood = (food: FoodItem, overrideGrams?: number) => {
    setPickedFood(food);
    setGrams(overrideGrams ?? freqMap.get(food.id)?.preferredGrams ?? food.defaultGrams);
    setGramsDraft(null);
  };

  const handleGramsInputChange = (raw: string) => {
    const clean = raw.replace(/[^0-9]/g, '');
    setGramsDraft(clean);
    if (!clean) return;
    const val = parseInt(clean, 10);
    if (!Number.isNaN(val) && val >= 1 && val <= 2500) {
      setGrams(val);
    }
  };

  const handleGramsInputBlur = () => {
    if (gramsDraft !== null && gramsDraft !== '') {
      const val = parseInt(gramsDraft, 10);
      if (!Number.isNaN(val)) {
        setGrams(Math.max(1, Math.min(2500, val)));
      }
    }
    setGramsDraft(null);
  };

  const handleConfirmPortion = () => {
    if (!pickedFood) return;
    const safeGrams = Math.max(1, Math.round(grams));
    if (editingEntry) {
      updateMealEntryGrams(editingEntry.mealType, editingEntry.entry.id, safeGrams);
    } else {
      const source = pickedFood.barcode ? 'barcode' : pickedFood.isCustom ? 'custom' : 'database';
      addMealEntry(targetMeal, pickedFood, safeGrams, source);
    }
    onClose();
  };

  const handleCreateCustomFood = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) {
      setCustomError('Veuillez saisir le nom de l’aliment.');
      return;
    }
    const kcal = Math.max(0, parseFloat(customKcal) || 0);
    const carbs = Math.max(0, parseFloat(customCarbs) || 0);
    const protein = Math.max(0, parseFloat(customProtein) || 0);
    const fat = Math.max(0, parseFloat(customFat) || 0);
    const defG = Math.max(10, Math.round(parseFloat(customDefaultGrams) || 100));

    const created = addCustomFood({
      name: customName.trim(),
      brand: customBrand.trim() || undefined,
      emoji: customEmoji,
      category: 'Personnalisé',
      caloriesPer100g: kcal,
      carbsPer100g: carbs,
      proteinPer100g: protein,
      fatPer100g: fat,
      defaultGrams: defG,
      portionLabel: `1 portion (${defG} g)`,
    });

    setCustomError('');
    setCustomName('');
    setCustomBrand('');
    setPickedFood(created);
    setGrams(defG);
    setGramsDraft(null);
    setMode('search');
  };

  // Écran 2 : Choix de portion (également utilisé après scan code-barres ou création d'aliment)
  if (pickedFood) {
    const live = computeMacrosForGrams(pickedFood, grams);
    const quickPresets = Array.from(new Set([50, 100, 150, 200, pickedFood.defaultGrams])).sort((a, b) => a - b);

    return (
      <motion.div
        key="food-portion"
        initial={{ opacity: 0, x: 16 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 16 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-h-[86dvh] overflow-y-auto p-5"
      >
        <div>
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={() => {
                if (editingEntry || initialFood) onClose();
                else setPickedFood(null);
              }}
              className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
              aria-label="Retour"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-bold">
              {editingEntry ? 'Modifier la portion' : 'Choix de la portion'}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Fiche produit */}
          <div className="flex items-center gap-3.5 p-3.5 rounded-2xl yazio-elevated mb-4">
            {pickedFood.imageUrl ? (
              <img
                src={pickedFood.imageUrl}
                alt={pickedFood.name}
                className="w-14 h-14 rounded-xl object-cover shrink-0 bg-white"
              />
            ) : (
              <div
                className="w-14 h-14 rounded-xl flex items-center justify-center text-3xl shrink-0"
                style={{ backgroundColor: 'var(--bg-card)' }}
              >
                {pickedFood.emoji}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-base truncate">{pickedFood.name}</h4>
                {pickedFood.nutriscore && (
                  <span
                    className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase text-white shrink-0"
                    style={{
                      backgroundColor:
                        pickedFood.nutriscore === 'a' || pickedFood.nutriscore === 'b'
                          ? 'var(--accent-emerald)'
                          : pickedFood.nutriscore === 'c'
                          ? 'var(--accent-amber)'
                          : 'var(--accent-danger)',
                    }}
                  >
                    Nutri {pickedFood.nutriscore}
                  </span>
                )}
              </div>
              {pickedFood.brand && (
                <p className="text-[11px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                  {pickedFood.brand}
                </p>
              )}
              <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                Pour 100 g : {pickedFood.caloriesPer100g} kcal · G {pickedFood.carbsPer100g}g · P{' '}
                {pickedFood.proteinPer100g}g · L {pickedFood.fatPer100g}g
              </p>
            </div>
          </div>

          {/* Repas cible (si ajout) */}
          {!editingEntry && (
            <div className="mb-4">
              <label className="text-xs font-semibold block mb-2" style={{ color: 'var(--text-secondary)' }}>
                Repas cible
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['breakfast', 'lunch', 'dinner', 'snack'] as MealType[]).map((m) => {
                  const active = targetMeal === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setTargetMeal(m)}
                      className="py-2 px-1 rounded-xl text-[11px] font-semibold transition-all"
                      style={{
                        backgroundColor: active ? 'var(--accent-emerald)' : 'var(--bg-elevated)',
                        color: active ? '#FFFFFF' : 'var(--text-secondary)',
                      }}
                    >
                      {MEAL_META[m].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Contrôle du grammage */}
          <div className="p-4 rounded-2xl yazio-elevated mb-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Quantité consommée (en grammes)
              </span>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {pickedFood.portionLabel}
              </span>
            </div>

            <div className="flex items-center gap-2 mb-3">
              <button
                type="button"
                onClick={() => {
                  setGramsDraft(null);
                  setGrams((g) => Math.max(5, g - 10));
                }}
                className="w-11 h-11 rounded-xl font-bold text-lg flex items-center justify-center"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
              >
                −
              </button>
              <div className="flex-1 relative">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={gramsDraft ?? String(grams)}
                  onChange={(e) => handleGramsInputChange(e.target.value)}
                  onBlur={handleGramsInputBlur}
                  aria-label="Quantité en grammes"
                  className="w-full h-11 text-center text-xl font-extrabold rounded-xl tabular-nums outline-none pr-7"
                  style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                />
                <span
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold"
                  style={{ color: 'var(--text-muted)' }}
                >
                  g
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setGramsDraft(null);
                  setGrams((g) => Math.min(2500, g + 10));
                }}
                className="w-11 h-11 rounded-xl font-bold text-lg flex items-center justify-center"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
              >
                +
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {quickPresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setGramsDraft(null);
                    setGrams(preset);
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums transition-all"
                  style={{
                    backgroundColor: grams === preset ? 'var(--accent-blue)' : 'var(--bg-card)',
                    color: grams === preset ? '#FFFFFF' : 'var(--text-secondary)',
                  }}
                >
                  {preset} g
                </button>
              ))}
            </div>
          </div>

          {/* Macros dynamiques */}
          <div className="grid grid-cols-4 gap-2 mb-5">
            <div className="p-3 rounded-2xl text-center yazio-elevated">
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Calories
              </div>
              <div className="text-base font-extrabold tabular-nums mt-0.5" style={{ color: 'var(--accent-emerald)' }}>
                <AnimatedNumber value={live.calories} />
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                kcal
              </div>
            </div>
            <div className="p-3 rounded-2xl text-center yazio-elevated">
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Glucides
              </div>
              <div className="text-base font-bold tabular-nums mt-0.5" style={{ color: 'var(--accent-blue)' }}>
                <AnimatedNumber value={live.carbs} decimals={1} />g
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {Math.round((live.carbs * 4 * 100) / Math.max(1, live.calories))}%
              </div>
            </div>
            <div className="p-3 rounded-2xl text-center yazio-elevated">
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Protéines
              </div>
              <div className="text-base font-bold tabular-nums mt-0.5" style={{ color: 'var(--accent-emerald)' }}>
                <AnimatedNumber value={live.protein} decimals={1} />g
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {Math.round((live.protein * 4 * 100) / Math.max(1, live.calories))}%
              </div>
            </div>
            <div className="p-3 rounded-2xl text-center yazio-elevated">
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Lipides
              </div>
              <div className="text-base font-bold tabular-nums mt-0.5" style={{ color: 'var(--accent-amber)' }}>
                <AnimatedNumber value={live.fat} decimals={1} />g
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {Math.round((live.fat * 9 * 100) / Math.max(1, live.calories))}%
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleConfirmPortion}
            className="w-full py-3.5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2"
            style={{ backgroundColor: 'var(--accent-emerald)' }}
          >
            <Check className="w-4 h-4" />
            {editingEntry
              ? `Mettre à jour (${live.calories} kcal)`
              : `Ajouter à ${MEAL_META[targetMeal].label} (${live.calories} kcal)`}
          </button>
        </div>
      </motion.div>
    );
  }

  const showFrequentSection = selectedCategory === 'Tout' && !query.trim() && frequentFoods.length > 0;

  return (
    <motion.div
      key="food-search"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="w-full h-[84dvh] flex flex-col overflow-hidden"
    >
      <div className="flex-1 flex flex-col min-h-0">
        {/* Header */}
        <div className="p-4 pb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-lg font-bold tracking-tight">Ajouter à {MEAL_META[targetMeal].label}</h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {allFoods.length} aliments & produits enregistrés
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Switch Rechercher / Créer un aliment */}
          <LayoutGroup id="food-modal-mode">
            <div className="grid grid-cols-2 p-1 rounded-2xl yazio-elevated gap-1">
              <button
                type="button"
                onClick={() => setMode('search')}
                className="relative py-2 rounded-xl text-xs font-bold transition-colors"
                style={{
                  color: mode === 'search' ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {mode === 'search' && (
                  <motion.div
                    layoutId="food-modal-mode-pill"
                    className="absolute inset-0 rounded-xl"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid rgba(0, 255, 136, 0.28)',
                      boxShadow: '0 0 14px -6px rgba(0, 255, 136, 0.45)',
                    }}
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  />
                )}
                <span className="relative z-10">Rechercher un aliment</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('create')}
                className="relative py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                style={{
                  color: mode === 'create' ? 'var(--accent-emerald)' : 'var(--text-secondary)',
                }}
              >
                {mode === 'create' && (
                  <motion.div
                    layoutId="food-modal-mode-pill"
                    className="absolute inset-0 rounded-xl"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid rgba(0, 255, 136, 0.36)',
                      boxShadow: '0 0 14px -6px rgba(0, 255, 136, 0.5)',
                    }}
                    transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  />
                )}
                <Sparkles className="relative z-10 w-3.5 h-3.5" />
                <span className="relative z-10">Créer un aliment</span>
              </button>
            </div>
          </LayoutGroup>
        </div>

        {mode === 'search' ? (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Recherche + filtres */}
            <div className="p-4 pb-2 space-y-2.5">
              <div
                className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl"
                style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
              >
                <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Rechercher : skyr, Danone, Bjorg, saumon..."
                  className="w-full bg-transparent text-sm outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="text-xs px-1.5 py-0.5 rounded-md"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Effacer
                  </button>
                )}
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className="px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all shrink-0"
                      style={{
                        backgroundColor: active ? 'var(--accent-emerald)' : 'var(--bg-elevated)',
                        color: active ? '#FFFFFF' : 'var(--text-secondary)',
                      }}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Liste */}
            <div className="flex-1 overflow-y-auto px-4 pb-5 space-y-3">
              {/* Section Aliments fréquents prioritaire */}
              {showFrequentSection && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between px-0.5">
                    <span className="text-xs font-bold flex items-center gap-1.5" style={{ color: 'var(--accent-amber)' }}>
                      <Star className="w-3.5 h-3.5" /> Aliments fréquents
                    </span>
                    <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Vos favoris enregistrés
                    </span>
                  </div>

                  <div className="space-y-2">
                    {frequentFoods.slice(0, 5).map(({ food, count, preferredGrams }) => {
                      const prefMacros = computeMacrosForGrams(food, preferredGrams);
                      return (
                        <div
                          key={`freq_${food.id}`}
                          onClick={() => handleSelectFood(food, preferredGrams)}
                          className="flex items-center justify-between gap-3 p-3 rounded-2xl cursor-pointer transition-transform active:scale-[0.99]"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            border: '1px solid var(--border-color)',
                          }}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-2xl shrink-0">{food.emoji}</span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold truncate">{food.name}</span>
                                <span
                                  className="px-1.5 py-0.5 rounded-full text-[9px] font-bold tabular-nums shrink-0"
                                  style={{ backgroundColor: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
                                >
                                  {count}×
                                </span>
                              </div>
                              {food.brand && (
                                <div className="text-[10px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                                  {food.brand}
                                </div>
                              )}
                              <div className="text-xs truncate tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                                {preferredGrams} g · {prefMacros.calories} kcal · P {prefMacros.protein}g
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              addMealEntry(
                                targetMeal,
                                food,
                                preferredGrams,
                                food.barcode ? 'barcode' : food.isCustom ? 'custom' : 'database'
                              );
                              onClose();
                            }}
                            aria-label={`Ajout rapide ${food.name}`}
                            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-white"
                            style={{ backgroundColor: 'var(--accent-emerald)' }}
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-1 text-xs font-bold px-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Tous les aliments
                  </div>
                </div>
              )}

              {filteredFoods.length === 0 ? (
                <div className="text-center py-10">
                  <p className="text-sm font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>
                    Aucun aliment trouvé pour « {query} »
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomName(query);
                      setMode('create');
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white"
                    style={{ backgroundColor: 'var(--accent-emerald)' }}
                  >
                    + Créer « {query || 'Nouvel aliment'} »
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredFoods.map((food) => {
                    const freq = freqMap.get(food.id);
                    const portionG = freq?.preferredGrams ?? food.defaultGrams;
                    const defaultMacros = computeMacrosForGrams(food, portionG);
                    return (
                      <div
                        key={food.id}
                        onClick={() => handleSelectFood(food, portionG)}
                        className="flex items-center justify-between gap-3 p-3 rounded-2xl yazio-elevated cursor-pointer transition-transform active:scale-[0.99]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-2xl shrink-0">{food.emoji}</span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold truncate">{food.name}</span>
                              {freq && (
                                <span
                                  className="px-1.5 py-0.5 rounded-full text-[9px] font-bold tabular-nums shrink-0"
                                  style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
                                >
                                  {freq.count}×
                                </span>
                              )}
                            </div>
                            {food.brand && (
                              <div className="text-[10px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                                {food.brand}
                              </div>
                            )}
                            <div className="text-xs truncate tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                              {freq ? `${portionG} g` : food.portionLabel} · {defaultMacros.calories} kcal · P {defaultMacros.protein}g
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            addMealEntry(
                              targetMeal,
                              food,
                              portionG,
                              food.barcode ? 'barcode' : food.isCustom ? 'custom' : 'database'
                            );
                            onClose();
                          }}
                          aria-label={`Ajout rapide ${food.name}`}
                          className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-white"
                          style={{ backgroundColor: 'var(--accent-emerald)' }}
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreateCustomFood} className="flex-1 overflow-y-auto p-4 space-y-3.5">
            {customError && (
              <div
                className="p-3 rounded-xl text-xs font-semibold"
                style={{ backgroundColor: 'var(--accent-danger-soft)', color: 'var(--accent-danger)' }}
              >
                {customError}
              </div>
            )}

            <div>
              <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Icône de l’aliment
              </label>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {CUSTOM_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setCustomEmoji(em)}
                    className="w-10 h-10 rounded-xl text-xl flex items-center justify-center shrink-0 transition-all"
                    style={{
                      backgroundColor: customEmoji === em ? 'var(--accent-emerald-soft)' : 'var(--bg-elevated)',
                      border: customEmoji === em ? '1.5px solid var(--accent-emerald)' : '1px solid transparent',
                    }}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--text-secondary)' }}>
                Nom de l’aliment *
              </label>
              <input
                type="text"
                required
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Ex : Bowl protéiné maison"
                className="w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
                style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
              />
            </div>

            <div>
              <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--text-secondary)' }}>
                Marque (optionnel)
              </label>
              <input
                type="text"
                value={customBrand}
                onChange={(e) => setCustomBrand(e.target.value)}
                placeholder="Ex : Fait maison, Bjorg..."
                className="w-full px-3.5 py-2.5 rounded-xl text-sm outline-none"
                style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Calories / 100 g (kcal)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={customKcal}
                  onChange={(e) => setCustomKcal(e.target.value.replace(/[^0-9.]/g, ''))}
                  className="w-full px-3 py-2.5 rounded-xl text-sm tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                />
              </div>
              <div>
                <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Portion type (g)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={customDefaultGrams}
                  onChange={(e) => setCustomDefaultGrams(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full px-3 py-2.5 rounded-xl text-sm tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--accent-blue)' }}>
                  Glucides (g)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={customCarbs}
                  onChange={(e) => setCustomCarbs(e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, ''))}
                  className="w-full px-3 py-2.5 rounded-xl text-sm tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                />
              </div>
              <div>
                <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--accent-emerald)' }}>
                  Protéines (g)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={customProtein}
                  onChange={(e) => setCustomProtein(e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, ''))}
                  className="w-full px-3 py-2.5 rounded-xl text-sm tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                />
              </div>
              <div>
                <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--accent-amber)' }}>
                  Lipides (g)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={customFat}
                  onChange={(e) => setCustomFat(e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, ''))}
                  className="w-full px-3 py-2.5 rounded-xl text-sm tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-2xl font-bold text-sm text-white mt-2"
              style={{ backgroundColor: 'var(--accent-emerald)' }}
            >
              Enregistrer et choisir la portion
            </button>
          </form>
        )}
      </div>
    </motion.div>
  );
}

export function FoodModal({
  isOpen,
  initialMealType,
  initialFood,
  editingEntry,
  onClose,
}: FoodModalProps) {
  const modalKey = `${initialMealType}-${initialFood?.id ?? 'none'}-${editingEntry?.entry.id ?? 'new'}`;

  return (
    <AppleBottomSheet
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Ajouter un aliment"
      sheetClassName="w-full max-w-[430px] max-h-[92dvh] rounded-t-3xl sm:rounded-3xl overflow-hidden pt-2"
    >
      <AnimatePresence mode="wait" initial={false}>
        <FoodModalContent
          key={modalKey}
          initialMealType={initialMealType}
          initialFood={initialFood}
          editingEntry={editingEntry}
          onClose={onClose}
        />
      </AnimatePresence>
    </AppleBottomSheet>
  );
}
