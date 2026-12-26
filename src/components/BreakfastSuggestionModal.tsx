import { AnimatePresence, motion } from 'framer-motion';
import { Check, Coffee, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { BreakfastSuggestion, FoodItem, SuggestedBreakfastItem } from '../types';
import { computeMacrosForGrams, normalizeText } from '../utils/nutrition';
import { AnimatedNumber, AppleBottomSheet, AppleCollapse, AppleStaggerItem, AppleStaggerList } from './AppleMotion';

interface BreakfastSuggestionModalProps {
  isOpen: boolean;
  suggestion: BreakfastSuggestion | null;
  hasExistingBreakfast?: boolean;
  onClose: () => void;
}

function BreakfastSuggestionSheet({
  suggestion,
  hasExistingBreakfast,
  onClose,
}: {
  suggestion: BreakfastSuggestion;
  hasExistingBreakfast?: boolean;
  onClose: () => void;
}) {
  const { allFoods, frequentFoods, addBatchMealEntries, replaceMealEntries } = useYazio();
  const [items, setItems] = useState<SuggestedBreakfastItem[]>(() =>
    suggestion.items.map((item) => ({ ...item }))
  );
  const [gramDrafts, setGramDrafts] = useState<Record<string, string>>({});
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const updateItemGrams = (id: string, nextGrams: number) => {
    const safe = Math.max(5, Math.min(1000, Math.round(nextGrams)));
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, grams: safe } : it)));
  };

  const handleDraftChange = (id: string, raw: string) => {
    const clean = raw.replace(/[^0-9]/g, '');
    setGramDrafts((prev) => ({ ...prev, [id]: clean }));
    if (!clean) return;
    const val = parseInt(clean, 10);
    if (!Number.isNaN(val) && val >= 5 && val <= 1000) {
      updateItemGrams(id, val);
    }
  };

  const handleDraftBlur = (id: string) => {
    const raw = gramDrafts[id];
    if (raw !== undefined && raw !== '') {
      const val = parseInt(raw, 10);
      if (!Number.isNaN(val)) {
        updateItemGrams(id, val);
      }
    }
    setGramDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleAddFood = (food: FoodItem, preferredGrams?: number) => {
    const existing = items.find((i) => i.food.id === food.id);
    if (existing) {
      updateItemGrams(existing.id, existing.grams + (preferredGrams ?? food.defaultGrams));
    } else {
      setItems((prev) => [
        ...prev,
        {
          id: `bf_edit_${food.id}_${Date.now()}`,
          food,
          grams: preferredGrams ?? food.defaultGrams,
          occurrences: 1,
        },
      ]);
    }
    setShowAddPicker(false);
    setSearchQuery('');
  };

  const addableFoods = useMemo(() => {
    const q = normalizeText(searchQuery);
    const freqMap = new Map(frequentFoods.map((f) => [f.food.id, f]));

    if (!q) {
      const frequentList = frequentFoods.slice(0, 6).map((f) => ({
        food: f.food,
        grams: f.preferredGrams,
        badge: `${f.count}×`,
      }));
      if (frequentList.length > 0) return frequentList;
    }

    return allFoods
      .filter((food) => {
        if (!q) return true;
        const hay = normalizeText(`${food.name} ${food.brand ?? ''} ${food.category}`);
        return hay.includes(q);
      })
      .slice(0, 12)
      .map((food) => {
        const freq = freqMap.get(food.id);
        return {
          food,
          grams: freq?.preferredGrams ?? food.defaultGrams,
          badge: freq ? `${freq.count}×` : undefined,
        };
      });
  }, [allFoods, frequentFoods, searchQuery]);

  const totals = items.reduce(
    (acc, item) => {
      const m = computeMacrosForGrams(item.food, item.grams);
      return {
        calories: acc.calories + m.calories,
        protein: Math.round((acc.protein + m.protein) * 10) / 10,
        carbs: Math.round((acc.carbs + m.carbs) * 10) / 10,
        fat: Math.round((acc.fat + m.fat) * 10) / 10,
      };
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const handleConfirm = () => {
    if (items.length === 0) return;
    const payload = items.map((it) => ({
      food: it.food,
      grams: it.grams,
      source: 'database' as const,
    }));
    if (hasExistingBreakfast) {
      replaceMealEntries('breakfast', payload, `Petit-déjeuner remplacé (${totals.calories} kcal)`);
    } else {
      addBatchMealEntries('breakfast', payload);
    }
    onClose();
  };

  return (
    <div className="space-y-0">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
          >
            <Coffee className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold tracking-tight truncate">
              Personnaliser le petit-déjeuner
            </h3>
            <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
              {suggestion.habitLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer la proposition de petit-déjeuner"
          className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Liste des aliments modifiables */}
      <div className="space-y-2.5 mb-3.5">
        {items.length === 0 ? (
          <div className="p-4 rounded-2xl yazio-elevated text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
            Tous les aliments ont été retirés. Ajoutez un aliment ci-dessous.
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {items.map((item) => {
              const m = computeMacrosForGrams(item.food, item.grams);
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.96, transition: { duration: 0.2 } }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="p-3 rounded-2xl yazio-elevated space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xl shrink-0">{item.food.emoji}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{item.food.name}</div>
                        {item.food.brand && (
                          <div className="text-[10px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                            {item.food.brand}
                          </div>
                        )}
                        <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {m.calories} kcal · P {m.protein}g · G {m.carbs}g · L {m.fat}g
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                      aria-label={`Retirer ${item.food.name}`}
                      className="p-1.5 rounded-lg shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setGramDrafts((prev) => {
                          const next = { ...prev };
                          delete next[item.id];
                          return next;
                        });
                        updateItemGrams(item.id, item.grams - 10);
                      }}
                      aria-label={`Diminuer ${item.food.name}`}
                      className="w-7 h-7 rounded-lg flex items-center justify-center yazio-card"
                    >
                      <Minus className="w-3 h-3" />
                    </button>

                    <div className="flex items-center rounded-lg px-2 py-1 yazio-card">
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={gramDrafts[item.id] ?? String(item.grams)}
                        onChange={(e) => handleDraftChange(item.id, e.target.value)}
                        onBlur={() => handleDraftBlur(item.id)}
                        aria-label={`Portion en grammes pour ${item.food.name}`}
                        className="w-12 text-right text-xs font-bold tabular-nums bg-transparent outline-none"
                      />
                      <span className="text-[10px] ml-1" style={{ color: 'var(--text-muted)' }}>
                        g
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setGramDrafts((prev) => {
                          const next = { ...prev };
                          delete next[item.id];
                          return next;
                        });
                        updateItemGrams(item.id, item.grams + 10);
                      }}
                      aria-label={`Augmenter ${item.food.name}`}
                      className="w-7 h-7 rounded-lg flex items-center justify-center yazio-card"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>

      {/* Ajouter un aliment à la proposition */}
      <div className="mb-4">
        {!showAddPicker && (
          <button
            type="button"
            onClick={() => setShowAddPicker(true)}
            className="w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 yazio-elevated"
            style={{ color: 'var(--accent-blue)' }}
          >
            <Plus className="w-3.5 h-3.5" /> Ajouter un autre aliment
          </button>
        )}
        <AppleCollapse isOpen={showAddPicker}>
          <div className="p-3 rounded-2xl yazio-elevated space-y-2">
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-xl yazio-card">
                <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un aliment ou une marque..."
                  className="w-full text-xs bg-transparent outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddPicker(false);
                  setSearchQuery('');
                }}
                className="text-xs font-semibold px-2 py-1"
                style={{ color: 'var(--text-muted)' }}
              >
                Fermer
              </button>
            </div>

            <AppleStaggerList className="max-h-40 overflow-y-auto space-y-1">
              {addableFoods.map(({ food, grams, badge }) => (
                <AppleStaggerItem key={food.id}>
                  <button
                    type="button"
                    onClick={() => handleAddFood(food, grams)}
                    className="w-full p-2 rounded-xl yazio-card flex items-center justify-between gap-2 text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base shrink-0">{food.emoji}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{food.name}</div>
                        {food.brand && (
                          <div className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                            {food.brand}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold tabular-nums shrink-0" style={{ color: 'var(--accent-emerald)' }}>
                      {badge ? `${badge} · ` : ''}+{grams} g
                    </span>
                  </button>
                </AppleStaggerItem>
              ))}
            </AppleStaggerList>
          </div>
        </AppleCollapse>
      </div>

      {/* Total macros */}
      <div className="grid grid-cols-4 gap-2 text-center p-3 rounded-2xl yazio-elevated mb-4 tabular-nums">
        <div>
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            Total
          </div>
          <div className="text-sm font-extrabold">
            <AnimatedNumber value={totals.calories} /> kcal
          </div>
        </div>
        <div>
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            Protéines
          </div>
          <div className="text-sm font-bold" style={{ color: 'var(--accent-emerald)' }}>
            <AnimatedNumber value={totals.protein} decimals={1} /> g
          </div>
        </div>
        <div>
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            Glucides
          </div>
          <div className="text-sm font-bold" style={{ color: 'var(--accent-blue)' }}>
            <AnimatedNumber value={totals.carbs} decimals={1} /> g
          </div>
        </div>
        <div>
          <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
            Lipides
          </div>
          <div className="text-sm font-bold" style={{ color: 'var(--accent-amber)' }}>
            <AnimatedNumber value={totals.fat} decimals={1} /> g
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={handleConfirm}
        disabled={items.length === 0}
        className="w-full py-3.5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 disabled:opacity-45"
        style={{ backgroundColor: 'var(--accent-emerald)' }}
      >
        <Check className="w-4 h-4" />
        {hasExistingBreakfast
          ? `Remplacer le Petit-déjeuner (${totals.calories} kcal)`
          : `Valider et ajouter au Petit-déjeuner (${totals.calories} kcal)`}
      </button>
    </div>
  );
}

export function BreakfastSuggestionModal({
  isOpen,
  suggestion,
  hasExistingBreakfast,
  onClose,
}: BreakfastSuggestionModalProps) {
  return (
    <AppleBottomSheet
      isOpen={isOpen && Boolean(suggestion)}
      onClose={onClose}
      ariaLabel="Personnaliser le petit-déjeuner"
    >
      {suggestion && (
        <BreakfastSuggestionSheet
          key={`${suggestion.analyzedDaysCount}-${suggestion.totalCalories}-${suggestion.items.length}`}
          suggestion={suggestion}
          hasExistingBreakfast={hasExistingBreakfast}
          onClose={onClose}
        />
      )}
    </AppleBottomSheet>
  );
}
