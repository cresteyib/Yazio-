import { motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Loader2,
  Mic,
  MicOff,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import type { AiParsedIngredient, ExtractedNutritionItem, MealType } from '../types';
import {
  extractNutritionItemsLocally,
  formatStrictNutritionJson,
  getStandardProductWeightGrams,
  isMeaningfulBrand,
  NUTRITION_EXTRACTION_SYSTEM_PROMPT,
  resolveExtractedItemsToIngredients,
} from '../utils/aiMealParser';
import { computeMacrosForGrams, MEAL_META } from '../utils/nutrition';
import {
  enrichEstimatedIngredientsFromOpenFoodFacts,
  extractMealWithConfiguredEngine,
  loadVoiceExtractorConfig,
  saveVoiceExtractorConfig,
  type VoiceExtractorConfig,
  type VoiceExtractorProvider,
} from '../utils/voiceExtractionApi';

interface VoiceDictationModalProps {
  isOpen: boolean;
  initialMealType: MealType;
  onClose: () => void;
}

const VOICE_EXAMPLES = [
  '2 petits-suisses Gervais, 50g de flocons d’avoine Bjorg et 80g de myrtilles',
  '150g de poulet grillé, 180g de riz basmati et un yaourt nature Danone',
  '2 œufs, 2 tranches de pain complet et 250 ml de lait Lactel',
];

function formatUnitQty(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : String(qty).replace('.', ',');
}

function formatExtractedBadge(item: ExtractedNutritionItem, grams: number): string {
  const unitLabel =
    item.unité === 'pièce' && item.quantité > 1 ? 'pièces' : item.unité;
  return `${formatUnitQty(item.quantité)} ${unitLabel} → ${grams} g`;
}

function VoiceDictationContent({ initialMealType, onClose }: Omit<VoiceDictationModalProps, 'isOpen'>) {
  const { allFoods, addBatchMealEntries } = useYazio();
  const [transcript, setTranscript] = useState('');
  const [targetMeal, setTargetMeal] = useState<MealType>(initialMealType);
  const [parsedItems, setParsedItems] = useState<AiParsedIngredient[]>([]);
  const [gramDrafts, setGramDrafts] = useState<Record<string, string>>({});
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractNotice, setExtractNotice] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [extractorConfig, setExtractorConfig] = useState<VoiceExtractorConfig>(() =>
    loadVoiceExtractorConfig()
  );

  const requestSeqRef = useRef(0);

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

  const applyLocalExtraction = (text: string) => {
    const clean = text.trim();
    if (!clean) {
      setParsedItems([]);
      setGramDrafts({});
      return;
    }
    const extracted = extractNutritionItemsLocally(clean, allFoods);
    const items = resolveExtractedItemsToIngredients(extracted, allFoods);
    setParsedItems(items);
    setGramDrafts({});
  };

  const runDeepExtraction = async (text: string) => {
    const clean = text.trim();
    if (!clean) {
      requestSeqRef.current += 1;
      setParsedItems([]);
      setGramDrafts({});
      setIsExtracting(false);
      setExtractNotice(null);
      return;
    }

    const reqId = ++requestSeqRef.current;
    applyLocalExtraction(clean);
    setExtractNotice(null);

    const needsAsync =
      (extractorConfig.provider !== 'local' && extractorConfig.apiKey.trim().length > 0) ||
      extractNutritionItemsLocally(clean, allFoods).some((it) => {
        const resolved = resolveExtractedItemsToIngredients([it], allFoods);
        return resolved[0]?.food.id.startsWith('ai-custom-');
      });

    if (!needsAsync) {
      setIsExtracting(false);
      return;
    }

    setIsExtracting(true);
    try {
      const res = await extractMealWithConfiguredEngine(clean, allFoods, extractorConfig);
      if (requestSeqRef.current !== reqId) return;

      setParsedItems(res.ingredients);
      setGramDrafts({});
      setExtractNotice(res.fallbackNotice ?? null);

      const enriched = await enrichEstimatedIngredientsFromOpenFoodFacts(res.ingredients);
      if (requestSeqRef.current !== reqId) return;
      setParsedItems(enriched);
    } finally {
      if (requestSeqRef.current === reqId) {
        setIsExtracting(false);
      }
    }
  };

  const handleClose = () => {
    requestSeqRef.current += 1;
    cancelListening();
    onClose();
  };

  const handleToggleVoice = () => {
    if (isListening) {
      stopListening();
      return;
    }

    clearError();
    setExtractNotice(null);
    startListening({
      initialText: '',
      onTranscript: (liveText) => {
        requestSeqRef.current += 1;
        setIsExtracting(false);
        setTranscript(liveText);
        applyLocalExtraction(liveText);
      },
      onComplete: (finalText) => {
        setTranscript(finalText);
        void runDeepExtraction(finalText);
      },
    });
  };

  const handleTextChange = (nextText: string) => {
    requestSeqRef.current += 1;
    setIsExtracting(false);
    setExtractNotice(null);
    setTranscript(nextText);
    applyLocalExtraction(nextText);
  };

  const handleUpdateConfig = (patch: Partial<VoiceExtractorConfig>) => {
    setExtractorConfig((prev) => {
      const next: VoiceExtractorConfig = { ...prev, ...patch };
      if (patch.provider && patch.provider !== prev.provider) {
        if (patch.provider === 'gemini' && (!prev.model || prev.model === 'gpt-4o-mini')) {
          next.model = 'gemini-2.5-flash';
        } else if (
          patch.provider === 'openai_compatible' &&
          (!prev.model || prev.model === 'gemini-2.5-flash')
        ) {
          next.model = 'gpt-4o-mini';
        }
      }
      saveVoiceExtractorConfig(next);
      return next;
    });
  };

  const updateIngredientGrams = (id: string, grams: number) => {
    const safe = Math.max(5, Math.min(2000, Math.round(grams)));
    setParsedItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextExtracted =
          item.extracted && item.extracted.unité === 'g'
            ? { ...item.extracted, quantité: safe }
            : item.extracted;
        return { ...item, grams: safe, extracted: nextExtracted };
      })
    );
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

  const strictJsonItems: ExtractedNutritionItem[] = parsedItems.map(
    (item) =>
      item.extracted ?? {
        aliment: item.food.name,
        marque: item.food.brand ?? '',
        quantité: item.grams,
        unité: 'g',
      }
  );
  const strictJsonText = formatStrictNutritionJson(strictJsonItems);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(strictJsonText);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Presse-papiers indisponible
    }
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
        <div className="flex items-center justify-between mb-4 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
            >
              <Mic className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold tracking-tight">Dictée vocale</h3>
              <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                Extraction structurée en temps réel (g, ml, pièce)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              aria-label="Configurer l'extraction JSON"
              className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
              style={{
                color:
                  showSettings || extractorConfig.provider !== 'local'
                    ? 'var(--accent-emerald)'
                    : 'var(--text-secondary)',
              }}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Fermer la dictée vocale"
              className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Configuration optionnelle du moteur d'extraction JSON */}
        {showSettings && (
          <div
            className="p-3.5 rounded-2xl yazio-elevated mb-4 space-y-2.5 text-xs"
            style={{ border: '1px solid var(--border-color)' }}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold">Moteur d’extraction JSON</span>
              <span className="text-[10px] font-semibold" style={{ color: 'var(--accent-emerald)' }}>
                Schéma strict
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'local', label: 'Local (sans clé)' },
                  { id: 'gemini', label: 'Gemini API' },
                  { id: 'openai_compatible', label: 'OpenAI / Groq' },
                ] as Array<{ id: VoiceExtractorProvider; label: string }>
              ).map((opt) => {
                const active = extractorConfig.provider === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleUpdateConfig({ provider: opt.id })}
                    className="py-1.5 px-2 rounded-xl text-[11px] font-bold transition-all"
                    style={{
                      backgroundColor: active ? 'var(--accent-emerald)' : 'var(--bg-card)',
                      color: active ? '#FFFFFF' : 'var(--text-secondary)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {extractorConfig.provider !== 'local' && (
              <div className="space-y-2 pt-1">
                <div>
                  <label className="text-[10px] font-semibold block mb-1" style={{ color: 'var(--text-muted)' }}>
                    Clé API (stockée uniquement dans votre navigateur)
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={extractorConfig.apiKey}
                    onChange={(e) => handleUpdateConfig({ apiKey: e.target.value })}
                    placeholder={
                      extractorConfig.provider === 'gemini' ? 'AIza...' : 'sk-... / gsk_...'
                    }
                    className="w-full px-3 py-2 rounded-xl text-xs outline-none"
                    style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                  />
                </div>

                <div className={extractorConfig.provider === 'openai_compatible' ? 'grid grid-cols-2 gap-2' : ''}>
                  <div>
                    <label className="text-[10px] font-semibold block mb-1" style={{ color: 'var(--text-muted)' }}>
                      Modèle
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={extractorConfig.model}
                      onChange={(e) => handleUpdateConfig({ model: e.target.value })}
                      placeholder={
                        extractorConfig.provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl text-xs outline-none"
                      style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                    />
                  </div>

                  {extractorConfig.provider === 'openai_compatible' && (
                    <div>
                      <label className="text-[10px] font-semibold block mb-1" style={{ color: 'var(--text-muted)' }}>
                        Endpoint
                      </label>
                      <input
                        type="text"
                        autoComplete="off"
                        value={extractorConfig.endpoint}
                        onChange={(e) => handleUpdateConfig({ endpoint: e.target.value })}
                        placeholder="https://api.openai.com/v1/chat/completions"
                        className="w-full px-2.5 py-1.5 rounded-xl text-xs outline-none"
                        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            <details className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              <summary className="cursor-pointer font-semibold">Voir le prompt système intégré</summary>
              <pre
                className="mt-1.5 p-2 rounded-xl whitespace-pre-wrap leading-relaxed"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
              >
                {NUTRITION_EXTRACTION_SYSTEM_PROMPT}
              </pre>
            </details>
          </div>
        )}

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
                : 'Parlez naturellement (ex : 150 g de poulet, 2 œufs, 250 ml de lait)...'}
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
        <div className="mb-3 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Transcription du repas
            </label>
            {isExtracting && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: 'var(--accent-emerald)' }}>
                <Loader2 className="w-3 h-3 animate-spin" />
                Extraction…
              </span>
            )}
          </div>
          <textarea
            rows={3}
            value={transcript}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Ex : 150g de poulet grillé 180g de riz basmati et un demi avocat"
            className="w-full p-3.5 rounded-2xl text-sm outline-none resize-none"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: isListening
                ? '1.5px solid var(--accent-emerald)'
                : '1px solid var(--border-subtle)',
            }}
          />

          {transcript.trim().length > 0 && !isListening && (
            <button
              type="button"
              onClick={() => void runDeepExtraction(transcript)}
              disabled={isExtracting}
              className="w-full py-2 rounded-xl text-xs font-bold yazio-elevated flex items-center justify-center gap-1.5 transition-transform active:scale-[0.99] disabled:opacity-60"
              style={{ color: 'var(--accent-emerald)' }}
            >
              {isExtracting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Analyser la dictée</span>
            </button>
          )}

          {extractNotice && (
            <p className="text-[11px] font-medium" style={{ color: 'var(--accent-amber)' }}>
              {extractNotice}
            </p>
          )}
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
                  onClick={() => {
                    setTranscript(ex);
                    void runDeepExtraction(ex);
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

        {/* Résultat décomposé automatiquement */}
        {parsedItems.length > 0 && (
          <div className="pt-4 border-t space-y-3" style={{ borderColor: 'var(--border-color)' }}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold" style={{ color: 'var(--accent-emerald)' }}>
                ✓ {parsedItems.length} aliment{parsedItems.length > 1 ? 's' : ''} extrait{parsedItems.length > 1 ? 's' : ''}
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
                const showUnitConversion =
                  item.extracted && item.extracted.unité !== 'g';
                const displayBrand =
                  item.extracted && isMeaningfulBrand(item.extracted.marque)
                    ? item.extracted.marque
                    : item.food.brand;
                const stdGrams = item.extracted
                  ? getStandardProductWeightGrams(
                      `${item.extracted.aliment} ${displayBrand ?? ''}`
                    )
                  : null;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-2xl yazio-elevated"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span className="text-xl shrink-0">{item.food.emoji}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{item.food.name}</div>
                        {displayBrand && (
                          <div className="text-[10px] font-semibold truncate" style={{ color: 'var(--text-muted)' }}>
                            {displayBrand}
                          </div>
                        )}
                        {showUnitConversion && item.extracted ? (
                          <div className="text-[10px] font-semibold truncate tabular-nums" style={{ color: 'var(--accent-blue)' }}>
                            {formatExtractedBadge(item.extracted, item.grams)}
                          </div>
                        ) : (
                          stdGrams !== null && (
                            <div className="text-[10px] font-medium truncate tabular-nums" style={{ color: 'var(--accent-blue)' }}>
                              Poids standard : {stdGrams} g/unité
                            </div>
                          )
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

            {/* Aperçu JSON strict repliable */}
            <div className="rounded-2xl yazio-elevated overflow-hidden">
              <button
                type="button"
                onClick={() => setShowJson((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span className="flex items-center gap-1.5">
                  <Code2 className="w-3.5 h-3.5" style={{ color: 'var(--accent-blue)' }} />
                  JSON extrait ({strictJsonItems.length})
                </span>
                {showJson ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showJson && (
                <div className="px-3 pb-3 space-y-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Clés strictes : aliment · marque · quantité · unité
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyJson()}
                      className="px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1"
                      style={{ backgroundColor: 'var(--bg-card)', color: 'var(--accent-emerald)' }}
                    >
                      {copiedJson ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedJson ? 'Copié' : 'Copier'}
                    </button>
                  </div>
                  <pre
                    className="p-2.5 rounded-xl text-[11px] overflow-x-auto leading-relaxed tabular-nums"
                    style={{ backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)' }}
                  >
                    {strictJsonText}
                  </pre>
                </div>
              )}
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
