import { Camera, Check, ImagePlus, Loader2, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { AiParsedIngredient, MealType } from '../types';
import {
  analyzeMealPhotoContext,
  parseFrenchMealDescription,
  PHOTO_ANALYSIS_PRESETS,
} from '../utils/aiMealParser';
import { computeMacrosForGrams, MEAL_META } from '../utils/nutrition';

interface AiMealModalProps {
  isOpen: boolean;
  initialMealType: MealType;
  onClose: () => void;
}

const EXAMPLE_PROMPTS = [
  '300g de hachis parmentier, une salade verte et une pomme',
  '150g de poulet grillé, 180g de riz basmati et un demi avocat',
  "150g de skyr, 50g de flocons d'avoine et une banane",
];

export function AiMealModal({ isOpen, initialMealType, onClose }: AiMealModalProps) {
  const { allFoods, addBatchMealEntries } = useYazio();
  const [inputMode, setInputMode] = useState<'text' | 'photo'>('text');
  const [description, setDescription] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFileName, setPhotoFileName] = useState('');
  const [targetMeal, setTargetMeal] = useState<MealType>(initialMealType);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisSummary, setAnalysisSummary] = useState('');
  const [parsedItems, setParsedItems] = useState<AiParsedIngredient[]>([]);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = (overrideText?: string) => {
    const textToUse = overrideText ?? description;
    if (inputMode === 'text' && !textToUse.trim()) return;
    if (inputMode === 'photo' && !photoPreview && !textToUse.trim()) return;

    setAnalyzing(true);
    window.setTimeout(() => {
      if (inputMode === 'photo') {
        const res = analyzeMealPhotoContext(photoFileName, textToUse, allFoods);
        setAnalysisSummary(res.summary);
        setParsedItems(res.ingredients);
      } else {
        const items = parseFrenchMealDescription(textToUse, allFoods);
        setAnalysisSummary(`${items.length} ingrédient${items.length > 1 ? 's' : ''} détecté${items.length > 1 ? 's' : ''}`);
        setParsedItems(items);
      }
      setAnalyzing(false);
    }, 450);
  };

  const updateIngredientGrams = (id: string, grams: number) => {
    const safe = Math.max(5, Math.round(grams));
    setParsedItems((prev) => prev.map((item) => (item.id === id ? { ...item, grams: safe } : item)));
  };

  const removeIngredient = (id: string) => {
    setParsedItems((prev) => prev.filter((item) => item.id !== id));
  };

  const totals = parsedItems.reduce(
    (acc, item) => {
      const m = computeMacrosForGrams(item.food, item.grams);
      return {
        calories: acc.calories + m.calories,
        carbs: Math.round((acc.carbs + m.carbs) * 10) / 10,
        protein: Math.round((acc.protein + m.protein) * 10) / 10,
        fat: Math.round((acc.fat + m.fat) * 10) / 10,
      };
    },
    { calories: 0, carbs: 0, protein: 0, fat: 0 }
  );

  const handleAddAll = () => {
    if (parsedItems.length === 0) return;
    addBatchMealEntries(
      targetMeal,
      parsedItems.map((item) => ({
        food: item.food,
        grams: item.grams,
        source: 'ai',
      }))
    );
    setDescription('');
    setPhotoPreview(null);
    setPhotoFileName('');
    setParsedItems([]);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 animate-sheet-up"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight">Assistant Repas IA</h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Décomposez un repas par texte ou photo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l’assistant IA"
            className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Texte / Photo */}
        <div className="grid grid-cols-2 p-1 rounded-2xl yazio-elevated mb-4">
          <button
            type="button"
            onClick={() => setInputMode('text')}
            className="py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
            style={{
              backgroundColor: inputMode === 'text' ? 'var(--bg-card)' : 'transparent',
              color: inputMode === 'text' ? 'var(--accent-blue)' : 'var(--text-secondary)',
            }}
          >
            <Wand2 className="w-3.5 h-3.5" />
            Description texte
          </button>
          <button
            type="button"
            onClick={() => setInputMode('photo')}
            className="py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all"
            style={{
              backgroundColor: inputMode === 'photo' ? 'var(--bg-card)' : 'transparent',
              color: inputMode === 'photo' ? 'var(--accent-blue)' : 'var(--text-secondary)',
            }}
          >
            <Camera className="w-3.5 h-3.5" />
            Photo du plat
          </button>
        </div>

        {/* Zone Photo */}
        {inputMode === 'photo' && (
          <div className="mb-3.5 space-y-2.5">
            {photoPreview ? (
              <div className="relative rounded-2xl overflow-hidden border" style={{ borderColor: 'var(--border-color)' }}>
                <img src={photoPreview} alt="Aperçu du repas" className="w-full h-44 object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setPhotoPreview(null);
                    setPhotoFileName('');
                    if (fileRef.current) fileRef.current.value = '';
                  }}
                  className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center"
                  aria-label="Retirer la photo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <label
                className="flex flex-col items-center justify-center gap-2 p-5 rounded-2xl border-2 border-dashed cursor-pointer text-center"
                style={{ borderColor: 'var(--accent-blue)', backgroundColor: 'var(--accent-blue-soft)' }}
              >
                <ImagePlus className="w-7 h-7" style={{ color: 'var(--accent-blue)' }} />
                <div>
                  <p className="text-sm font-bold">Joindre une photo de votre assiette</p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Appareil photo iPhone ou galerie
                  </p>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
              </label>
            )}

            {/* Présets de démo photo */}
            <div>
              <p className="text-[11px] font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>
                Ou simuler la reconnaissance d’une photo type :
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PHOTO_ANALYSIS_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setDescription(preset.description);
                      handleAnalyze(preset.description);
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold yazio-elevated flex items-center gap-1"
                  >
                    <span>{preset.emoji}</span>
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Champ description naturelle */}
        <div className="mb-3">
          <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            {inputMode === 'photo'
              ? 'Précision facultative sur le plat photographié'
              : 'Décrivez votre repas en français'}
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex : 300g de hachis parmentier, une salade verte et une pomme"
            className="w-full p-3.5 rounded-2xl text-sm outline-none resize-none"
            style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
          />
        </div>

        {/* Exemples rapides en mode texte */}
        {inputMode === 'text' && (
          <div className="mb-4">
            <p className="text-[11px] font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>
              Exemples à tester :
            </p>
            <div className="flex flex-col gap-1.5">
              {EXAMPLE_PROMPTS.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setDescription(ex);
                    handleAnalyze(ex);
                  }}
                  className="text-left px-3 py-2 rounded-xl text-xs yazio-elevated transition-transform active:scale-[0.99]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  « {ex} »
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => handleAnalyze()}
          disabled={analyzing || (inputMode === 'text' ? !description.trim() : !photoPreview && !description.trim())}
          className="w-full py-3 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 disabled:opacity-45 transition-all mb-4"
          style={{ backgroundColor: 'var(--accent-blue)' }}
        >
          {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {analyzing ? 'Analyse nutritionnelle en cours...' : 'Analyser & estimer les macros'}
        </button>

        {/* Résultat décomposé */}
        {parsedItems.length > 0 && (
          <div className="pt-4 border-t space-y-3" style={{ borderColor: 'var(--border-color)' }}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold" style={{ color: 'var(--accent-emerald)' }}>
                ✓ {analysisSummary}
              </span>
              <span className="text-sm font-extrabold tabular-nums">Total : {totals.calories} kcal</span>
            </div>

            {/* Sélecteur de repas cible */}
            <div className="grid grid-cols-4 gap-1.5">
              {(['breakfast', 'lunch', 'dinner', 'snack'] as MealType[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTargetMeal(m)}
                  className="py-1.5 rounded-xl text-[11px] font-semibold transition-all"
                  style={{
                    backgroundColor: targetMeal === m ? 'var(--accent-emerald)' : 'var(--bg-elevated)',
                    color: targetMeal === m ? '#FFFFFF' : 'var(--text-secondary)',
                  }}
                >
                  {MEAL_META[m].shortLabel}
                </button>
              ))}
            </div>

            {/* Ingrédients */}
            <div className="space-y-2">
              {parsedItems.map((item) => {
                const m = computeMacrosForGrams(item.food, item.grams);
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-2xl yazio-elevated"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="text-xl shrink-0">{item.food.emoji}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{item.food.name}</div>
                        <div className="text-[11px] tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {m.calories} kcal · G {m.carbs}g · P {m.protein}g · L {m.fat}g
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={5}
                        max={2000}
                        value={item.grams}
                        onChange={(e) => updateIngredientGrams(item.id, Number(e.target.value) || 5)}
                        className="w-14 text-right text-xs font-bold rounded-lg px-1.5 py-1 tabular-nums outline-none"
                        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                      />
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        g
                      </span>
                      <button
                        type="button"
                        onClick={() => removeIngredient(item.id)}
                        aria-label="Retirer l’ingrédient"
                        className="p-1.5 rounded-lg"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Résumé global macros */}
            <div className="grid grid-cols-3 gap-2 text-center p-2.5 rounded-2xl yazio-elevated text-xs tabular-nums">
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Glucides </span>
                <strong style={{ color: 'var(--accent-blue)' }}>{totals.carbs} g</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Protéines </span>
                <strong style={{ color: 'var(--accent-emerald)' }}>{totals.protein} g</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Lipides </span>
                <strong style={{ color: 'var(--accent-amber)' }}>{totals.fat} g</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddAll}
              className="w-full py-3.5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
              style={{ backgroundColor: 'var(--accent-emerald)' }}
            >
              <Check className="w-4 h-4" />
              Tout ajouter à {MEAL_META[targetMeal].label} en 1 clic ({totals.calories} kcal)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
