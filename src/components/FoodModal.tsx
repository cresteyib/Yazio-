import { ArrowLeft, Check, Plus, Search, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { FoodCategory, FoodItem, MealEntry, MealType } from '../types';
import { computeMacrosForGrams, MEAL_META, normalizeText } from '../utils/nutrition';

interface FoodModalProps {
  isOpen: boolean;
  initialMealType: MealType;
  initialFood?: FoodItem | null;
  editingEntry?: { mealType: MealType; entry: MealEntry } | null;
  onClose: () => void;
}

const CATEGORIES: Array<'Tout' | FoodCategory> = [
  'Tout',
  'Plats français',
  'Viandes & Poissons',
  'Féculents & Pains',
  'Produits laitiers',
  'Fruits & Légumes',
  'Petit-déj & Collations',
  'Personnalisé',
];

const CUSTOM_EMOJIS = ['🍽️', '🥗', '🍲', '🥩', '🍗', '🐟', '🥐', '🥣', '🍓', '🧀', '🍫', '🥤'];

export function FoodModal({ isOpen, initialMealType, initialFood, editingEntry, onClose }: FoodModalProps) {
  const { allFoods, addCustomFood, addMealEntry, updateMealEntryGrams } = useYazio();

  const [mode, setMode] = useState<'search' | 'create'>('search');
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Tout' | FoodCategory>('Tout');
  const [targetMeal, setTargetMeal] = useState<MealType>(initialMealType);
  const [pickedFood, setPickedFood] = useState<FoodItem | null>(initialFood ?? null);
  const [grams, setGrams] = useState<number>(initialFood?.defaultGrams ?? 100);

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

  useEffect(() => {
    if (!isOpen) return;
    setTargetMeal(editingEntry?.mealType ?? initialMealType);
    if (editingEntry) {
      const e = editingEntry.entry;
      setPickedFood({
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
      });
      setGrams(e.grams);
    } else if (initialFood) {
      setPickedFood(initialFood);
      setGrams(initialFood.defaultGrams || 100);
    } else {
      setPickedFood(null);
      setQuery('');
      setMode('search');
    }
  }, [isOpen, initialMealType, initialFood, editingEntry]);

  const filteredFoods = useMemo(() => {
    const q = normalizeText(query);
    return allFoods.filter((food) => {
      if (selectedCategory !== 'Tout' && food.category !== selectedCategory) return false;
      if (!q) return true;
      const haystack = normalizeText(
        `${food.name} ${food.brand ?? ''} ${food.category} ${(food.keywords ?? []).join(' ')}`
      );
      return haystack.includes(q);
    });
  }, [allFoods, query, selectedCategory]);

  if (!isOpen) return null;

  const handleSelectFood = (food: FoodItem) => {
    setPickedFood(food);
    setGrams(food.defaultGrams);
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
    setMode('search');
  };

  // Écran 2 : Choix de portion (également utilisé après scan code-barres ou création d'aliment)
  if (pickedFood) {
    const live = computeMacrosForGrams(pickedFood, grams);
    const quickPresets = Array.from(new Set([50, 100, 150, 200, pickedFood.defaultGrams])).sort((a, b) => a - b);

    return (
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs"
        onClick={onClose}
      >
        <div
          className="w-full max-w-[430px] max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 animate-sheet-up"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
          onClick={(e) => e.stopPropagation()}
        >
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
                <p className="text-xs font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
                  {pickedFood.brand}
                </p>
              )}
              <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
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
                onClick={() => setGrams((g) => Math.max(5, g - 10))}
                className="w-11 h-11 rounded-xl font-bold text-lg flex items-center justify-center"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
              >
                −
              </button>
              <div className="flex-1 relative">
                <input
                  type="number"
                  min={1}
                  max={2500}
                  value={grams}
                  onChange={(e) => setGrams(Math.max(1, Number(e.target.value) || 0))}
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
                onClick={() => setGrams((g) => Math.min(2500, g + 10))}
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
                  onClick={() => setGrams(preset)}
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
                {live.calories}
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
                {live.carbs}g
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
                {live.protein}g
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
                {live.fat}g
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {Math.round((live.fat * 9 * 100) / Math.max(1, live.calories))}%
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleConfirmPortion}
            className="w-full py-3.5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
            style={{ backgroundColor: 'var(--accent-emerald)' }}
          >
            <Check className="w-4 h-4" />
            {editingEntry
              ? `Mettre à jour (${live.calories} kcal)`
              : `Ajouter à ${MEAL_META[targetMeal].label} (${live.calories} kcal)`}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl overflow-hidden animate-sheet-up"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 pb-3 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-lg font-bold tracking-tight">Ajouter à {MEAL_META[targetMeal].label}</h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {allFoods.length} aliments français & plats enregistrés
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
          <div className="grid grid-cols-2 p-1 rounded-2xl yazio-elevated">
            <button
              type="button"
              onClick={() => setMode('search')}
              className="py-2 rounded-xl text-xs font-bold transition-all"
              style={{
                backgroundColor: mode === 'search' ? 'var(--bg-card)' : 'transparent',
                color: mode === 'search' ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              Rechercher un aliment
            </button>
            <button
              type="button"
              onClick={() => setMode('create')}
              className="py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5"
              style={{
                backgroundColor: mode === 'create' ? 'var(--bg-card)' : 'transparent',
                color: mode === 'create' ? 'var(--accent-emerald)' : 'var(--text-secondary)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Créer un aliment
            </button>
          </div>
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
                  placeholder="Rechercher : hachis parmentier, skyr, saumon..."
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
            <div className="flex-1 overflow-y-auto px-4 pb-5 space-y-2">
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
                filteredFoods.map((food) => {
                  const defaultMacros = computeMacrosForGrams(food, food.defaultGrams);
                  return (
                    <div
                      key={food.id}
                      onClick={() => handleSelectFood(food)}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl yazio-elevated cursor-pointer transition-transform active:scale-[0.99]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-2xl shrink-0">{food.emoji}</span>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{food.name}</div>
                          <div className="text-xs truncate tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            {food.portionLabel} · {defaultMacros.calories} kcal · P {defaultMacros.protein}g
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
                            food.defaultGrams,
                            food.isCustom ? 'custom' : 'database'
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
                })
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
                  type="number"
                  min={0}
                  step="1"
                  value={customKcal}
                  onChange={(e) => setCustomKcal(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl text-sm tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                />
              </div>
              <div>
                <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Portion type (g)
                </label>
                <input
                  type="number"
                  min={5}
                  step="5"
                  value={customDefaultGrams}
                  onChange={(e) => setCustomDefaultGrams(e.target.value)}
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
                  type="number"
                  min={0}
                  step="0.1"
                  value={customCarbs}
                  onChange={(e) => setCustomCarbs(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl text-sm tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                />
              </div>
              <div>
                <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--accent-emerald)' }}>
                  Protéines (g)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={customProtein}
                  onChange={(e) => setCustomProtein(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl text-sm tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                />
              </div>
              <div>
                <label className="text-xs font-semibold block mb-1" style={{ color: 'var(--accent-amber)' }}>
                  Lipides (g)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={customFat}
                  onChange={(e) => setCustomFat(e.target.value)}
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
    </div>
  );
}
