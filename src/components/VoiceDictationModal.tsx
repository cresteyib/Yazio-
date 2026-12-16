import { motion } from 'framer-motion';
import { Check, Mic, MicOff, ShieldCheck, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useYazio } from '../context/YazioContext';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import type { AiParsedIngredient, MealType } from '../types';
import { parseFrenchMealDescription } from '../utils/aiMealParser';
import { computeMacrosForGrams, MEAL_META } from '../utils/nutrition';

interface VoiceDictationModalProps {
  isOpen: boolean;
  initialMealType: MealType;
  onClose: () => void;
}

const VOICE_EXAMPLES = [
  '150g de poulet grillé, 180g de riz basmati et un demi avocat',
  "150g de skyr, 50g de flocons d'avoine et une banane",
  '300g de hachis parmentier, une salade verte et une pomme',
];

function VoiceDictationContent({ initialMealType, onClose }: Omit<VoiceDictationModalProps, 'isOpen'>) {
  const { allFoods, addBatchMealEntries } = useYazio();
  const [transcript, setTranscript] = useState('');
  const [targetMeal, setTargetMeal] = useState<MealType>(initialMealType);
  const [parsedItems, setParsedItems] = useState<AiParsedIngredient[]>([]);
  const [gramDrafts, setGramDrafts] = useState<Record<string, string>>({});

  const {
    isSupported,
    isListening,
    micGranted,
    interimTranscript,
    error: speechError,
    clearError,
    startListening,
    stopListening,
    cancelListening,
  } = useSpeechRecognition();

  const decomposeTranscript = (text: string) => {
    const clean = text.trim();
    if (!clean) {
      setParsedItems([]);
      return;
    }
    const items = parseFrenchMealDescription(clean, allFoods);
    setParsedItems(items);
    setGramDrafts({});
  };

  const handleClose = () => {
    cancelListening();
    onClose();
  };

  const handleToggleVoice = () => {
    if (isListening) {
      stopListening();
      return;
    }

    clearError();
    startListening({
      initialText: '',
      onTranscript: (liveText) => {
        setTranscript(liveText);
        decomposeTranscript(liveText);
      },
      onComplete: (finalText) => {
        setTranscript(finalText);
        decomposeTranscript(finalText);
      },
    });
  };

  const handleTextChange = (nextText: string) => {
    setTranscript(nextText);
    decomposeTranscript(nextText);
  };

  const updateIngredientGrams = (id: string, grams: number) => {
    const safe = Math.max(5, Math.min(2000, Math.round(grams)));
    setParsedItems((prev) => prev.map((item) => (item.id === id ? { ...item, grams: safe } : item)));
  };

  const handleGramDraftChange = (id: string, raw: string) => {
    const clean = raw.replace(/[^0-9]/g, '');
    setGramDrafts((prev) => ({ ...prev, [id]: clean }));
    if (!clean) return;
    const val = parseInt(clean, 10);
    if (!Number.isNaN(val) && val >= 5 && val <= 2000) {
      updateIngredientGrams(id, val);
    }
  };

  const handleGramDraftBlur = (id: string) => {
    const raw = gramDrafts[id];
    if (raw !== undefined && raw !== '') {
      const val = parseInt(raw, 10);
      if (!Number.isNaN(val)) {
        updateIngredientGrams(id, val);
      }
    }
    setGramDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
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
    handleClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-[430px] max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 animate-sheet-up"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* En-tête */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
            >
              <Mic className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight">Dictée vocale</h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Dictez vos aliments, les macros se calculent en direct
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fermer la dictée vocale"
            className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Bouton principal microphone */}
        <div className="p-4 rounded-2xl yazio-elevated mb-4 text-center space-y-3">
          <button
            type="button"
            onClick={handleToggleVoice}
            disabled={!isSupported}
            aria-label={isListening ? 'Terminer la dictée vocale' : 'Appuyer pour dicter votre repas'}
            className="w-full py-3.5 px-4 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98] disabled:opacity-50"
            style={{
              backgroundColor: isListening ? 'var(--accent-danger)' : 'var(--accent-emerald)',
            }}
          >
            {isListening ? (
              <>
                <motion.span
                  className="w-2.5 h-2.5 rounded-full bg-white"
                  animate={{ scale: [1, 1.5, 1], opacity: [1, 0.45, 1] }}
                  transition={{ duration: 0.9, repeat: Infinity }}
                />
                <MicOff className="w-4 h-4" />
                <span>Terminer la dictée</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                <span>Appuyer pour dicter votre repas</span>
              </>
            )}
          </button>

          {isListening && (
            <p className="text-xs font-semibold" style={{ color: 'var(--accent-emerald)' }}>
              {interimTranscript
                ? `En écoute : « ${interimTranscript} »`
                : 'Parlez naturellement (ex : 150 g de poulet, 180 g de riz)...'}
            </p>
          )}

          {!isListening && micGranted && (
            <div className="inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent-emerald)' }} />
              <span>Autorisation microphone mémorisée</span>
            </div>
          )}

          {!isSupported && (
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              La reconnaissance vocale Web Speech n’est pas disponible sur ce navigateur (saisie texte possible ci-dessous).
            </p>
          )}

          {speechError && (
            <div
              className="p-2.5 rounded-xl text-[11px] font-semibold text-left"
              style={{ backgroundColor: 'var(--accent-danger-soft)', color: 'var(--accent-danger)' }}
            >
              {speechError}
            </div>
          )}
        </div>

        {/* Transcription / édition directe */}
        <div className="mb-3">
          <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Transcription du repas
          </label>
          <textarea
            rows={3}
            value={transcript}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Ex : 150g de poulet grillé, 180g de riz basmati et un demi avocat"
            className="w-full p-3.5 rounded-2xl text-sm outline-none resize-none"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: isListening
                ? '1.5px solid var(--accent-emerald)'
                : '1px solid var(--border-subtle)',
            }}
          />
        </div>

        {/* Exemples rapides */}
        {parsedItems.length === 0 && (
          <div className="mb-4">
            <p className="text-[11px] font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>
              Exemples à tester :
            </p>
            <div className="flex flex-col gap-1.5">
              {VOICE_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => handleTextChange(ex)}
                  className="text-left px-3 py-2 rounded-xl text-xs yazio-elevated transition-transform active:scale-[0.99]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  « {ex} »
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Résultat décomposé automatiquement */}
        {parsedItems.length > 0 && (
          <div className="pt-4 border-t space-y-3" style={{ borderColor: 'var(--border-color)' }}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold" style={{ color: 'var(--accent-emerald)' }}>
                ✓ {parsedItems.length} aliment{parsedItems.length > 1 ? 's' : ''} reconnu{parsedItems.length > 1 ? 's' : ''}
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

            {/* Liste des aliments détectés */}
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

                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={gramDrafts[item.id] ?? String(item.grams)}
                        onChange={(e) => handleGramDraftChange(item.id, e.target.value)}
                        onBlur={() => handleGramDraftBlur(item.id)}
                        aria-label={`Grammes pour ${item.food.name}`}
                        className="w-14 text-right text-xs font-bold rounded-lg px-1.5 py-1 tabular-nums outline-none"
                        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                      />
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        g
                      </span>
                      <button
                        type="button"
                        onClick={() => removeIngredient(item.id)}
                        aria-label="Retirer l’aliment"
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
                <span style={{ color: 'var(--text-muted)' }}>Protéines </span>
                <strong style={{ color: 'var(--accent-emerald)' }}>{totals.protein} g</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Glucides </span>
                <strong style={{ color: 'var(--accent-blue)' }}>{totals.carbs} g</strong>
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
              Ajouter à {MEAL_META[targetMeal].label} en 1 clic ({totals.calories} kcal)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function VoiceDictationModal({ isOpen, initialMealType, onClose }: VoiceDictationModalProps) {
  if (!isOpen) return null;
  return (
    <VoiceDictationContent
      key={initialMealType}
      initialMealType={initialMealType}
      onClose={onClose}
    />
  );
}
