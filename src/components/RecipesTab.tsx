import { Check, Clock, Flame, Plus, Search, UtensilsCrossed, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import { RECIPES_DB } from '../data/recipes';
import type { MealType, Recipe } from '../types';
import { MEAL_META, normalizeText } from '../utils/nutrition';

type FilterType = 'Tout' | 'Petit-déj' | 'Déjeuner' | 'Dîner' | 'Riche en protéines';

const FILTERS: FilterType[] = ['Tout', 'Petit-déj', 'Déjeuner', 'Dîner', 'Riche en protéines'];

export function RecipesTab() {
  const { addRecipeToJournal } = useYazio();
  const [activeFilter, setActiveFilter] = useState<FilterType>('Tout');
  const [search, setSearch] = useState('');
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [servings, setServings] = useState(1);
  const [targetMeal, setTargetMeal] = useState<MealType>('lunch');

  const filteredRecipes = useMemo(() => {
    const q = normalizeText(search);
    return RECIPES_DB.filter((r) => {
      if (activeFilter === 'Riche en protéines' && !r.highProtein) return false;
      if (activeFilter !== 'Tout' && activeFilter !== 'Riche en protéines' && r.category !== activeFilter) {
        return false;
      }
      if (!q) return true;
      return normalizeText(`${r.title} ${r.subtitle} ${r.ingredients.join(' ')}`).includes(q);
    });
  }, [activeFilter, search]);

  const openRecipeDetail = (recipe: Recipe) => {
    setSelectedRecipe(recipe);
    setServings(1);
    setTargetMeal(recipe.defaultMeal);
  };

  const getAccentBg = (accent: Recipe['accentColor']) => {
    if (accent === 'blue') return 'var(--accent-blue-soft)';
    if (accent === 'amber') return 'var(--accent-amber-soft)';
    return 'var(--accent-emerald-soft)';
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Recherche + Filtres */}
      <section className="space-y-2.5">
        <div
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl yazio-card"
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une recette saine (saumon, skyr, poulet...)"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {FILTERS.map((f) => {
            const active = activeFilter === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setActiveFilter(f)}
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all"
                style={{
                  backgroundColor: active ? 'var(--accent-emerald)' : 'var(--bg-card)',
                  border: active ? '1px solid var(--accent-emerald)' : '1px solid var(--border-color)',
                  color: active ? '#FFFFFF' : 'var(--text-secondary)',
                }}
              >
                {f}
              </button>
            );
          })}
        </div>
      </section>

      {/* Grille des recettes */}
      <section className="space-y-3">
        {filteredRecipes.map((recipe) => (
          <article
            key={recipe.id}
            onClick={() => openRecipeDetail(recipe)}
            className="yazio-card p-4 cursor-pointer transition-transform active:scale-[0.99]"
          >
            <div className="flex items-start gap-3.5">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl shrink-0"
                style={{ backgroundColor: getAccentBg(recipe.accentColor) }}
              >
                {recipe.emoji}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap mb-1">
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-bold"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                  >
                    {recipe.category}
                  </span>
                  {recipe.highProtein && (
                    <span
                      className="px-2 py-0.5 rounded-md text-[10px] font-bold"
                      style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
                    >
                      Riche en protéines
                    </span>
                  )}
                </div>

                <h3 className="text-sm font-bold leading-snug">{recipe.title}</h3>
                <p className="text-xs mt-0.5 line-clamp-1" style={{ color: 'var(--text-secondary)' }}>
                  {recipe.subtitle}
                </p>

                <div className="flex items-center justify-between mt-2.5 pt-2.5 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="flex items-center gap-3 text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                    <span className="flex items-center gap-1 font-semibold">
                      <Flame className="w-3.5 h-3.5" style={{ color: 'var(--accent-emerald)' }} />
                      {recipe.caloriesPerServing} kcal
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {recipe.prepMinutes} min
                    </span>
                    <span className="font-semibold" style={{ color: 'var(--accent-emerald)' }}>
                      P {recipe.proteinPerServing}g
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      addRecipeToJournal(recipe, 1, recipe.defaultMeal);
                    }}
                    aria-label={`Ajouter ${recipe.title} au journal`}
                    className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-white flex items-center gap-1 shrink-0"
                    style={{ backgroundColor: 'var(--accent-emerald)' }}
                  >
                    <Plus className="w-3.5 h-3.5" /> 1 clic
                  </button>
                </div>
              </div>
            </div>
          </article>
        ))}
      </section>

      {/* Modale détail recette + ajustement portions */}
      {selectedRecipe && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
          onClick={() => setSelectedRecipe(null)}
        >
          <div
            className="w-full max-w-[430px] max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 animate-sheet-up"
            style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0"
                  style={{ backgroundColor: getAccentBg(selectedRecipe.accentColor) }}
                >
                  {selectedRecipe.emoji}
                </div>
                <div>
                  <h3 className="text-base font-bold leading-snug">{selectedRecipe.title}</h3>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {selectedRecipe.category} · {selectedRecipe.prepMinutes} min de préparation
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRecipe(null)}
                aria-label="Fermer la recette"
                className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Ajustement du nombre de portions */}
            <div className="p-4 rounded-2xl yazio-elevated mb-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <UtensilsCrossed className="w-3.5 h-3.5" style={{ color: 'var(--accent-emerald)' }} />
                  Nombre de portions
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setServings((s) => Math.max(0.5, Math.round((s - 0.5) * 2) / 2))}
                    className="w-8 h-8 rounded-lg font-bold flex items-center justify-center"
                    style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                  >
                    −
                  </button>
                  <span className="w-10 text-center text-sm font-extrabold tabular-nums">{servings}</span>
                  <button
                    type="button"
                    onClick={() => setServings((s) => Math.min(6, Math.round((s + 0.5) * 2) / 2))}
                    className="w-8 h-8 rounded-lg font-bold flex items-center justify-center"
                    style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Calories
                  </div>
                  <div className="text-sm font-extrabold tabular-nums" style={{ color: 'var(--accent-emerald)' }}>
                    {Math.round(selectedRecipe.caloriesPerServing * servings)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Glucides
                  </div>
                  <div className="text-sm font-bold tabular-nums" style={{ color: 'var(--accent-blue)' }}>
                    {Math.round(selectedRecipe.carbsPerServing * servings)}g
                  </div>
                </div>
                <div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Protéines
                  </div>
                  <div className="text-sm font-bold tabular-nums" style={{ color: 'var(--accent-emerald)' }}>
                    {Math.round(selectedRecipe.proteinPerServing * servings)}g
                  </div>
                </div>
                <div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Lipides
                  </div>
                  <div className="text-sm font-bold tabular-nums" style={{ color: 'var(--accent-amber)' }}>
                    {Math.round(selectedRecipe.fatPerServing * servings)}g
                  </div>
                </div>
              </div>
            </div>

            {/* Ingrédients & Préparation */}
            <div className="space-y-3 mb-4">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  Ingrédients (pour 1 portion)
                </h4>
                <ul className="space-y-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {selectedRecipe.ingredients.map((ing) => (
                    <li key={ing} className="flex items-start gap-2">
                      <span style={{ color: 'var(--accent-emerald)' }}>•</span>
                      <span>{ing}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-muted)' }}>
                  Préparation
                </h4>
                <ol className="space-y-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {selectedRecipe.steps.map((step, i) => (
                    <li key={step} className="flex items-start gap-2">
                      <span
                        className="w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5"
                        style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                      >
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Repas cible */}
            <div className="grid grid-cols-4 gap-1.5 mb-3">
              {(['breakfast', 'lunch', 'dinner', 'snack'] as MealType[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTargetMeal(m)}
                  className="py-1.5 rounded-xl text-[11px] font-semibold"
                  style={{
                    backgroundColor: targetMeal === m ? 'var(--accent-blue)' : 'var(--bg-elevated)',
                    color: targetMeal === m ? '#FFFFFF' : 'var(--text-secondary)',
                  }}
                >
                  {MEAL_META[m].shortLabel}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                addRecipeToJournal(selectedRecipe, servings, targetMeal);
                setSelectedRecipe(null);
              }}
              className="w-full py-3.5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2"
              style={{ backgroundColor: 'var(--accent-emerald)' }}
            >
              <Check className="w-4 h-4" />
              Ajouter au journal en 1 clic ({Math.round(selectedRecipe.caloriesPerServing * servings)} kcal)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
