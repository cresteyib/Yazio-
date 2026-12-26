import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Eraser,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import type { AiParsedIngredient, ExtractedNutritionItem, MealType } from '../types';
import { AppleAccordion, AppleBottomSheet, AppleCollapse } from './AppleMotion';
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
  extractMealFromAudioWithConfiguredEngine,
  extractMealWithConfiguredEngine,
  loadVoiceExtractorConfig,
  saveVoiceExtractorConfig,
  supportsDirectAudioExtraction,
  testVoiceExtractorConnection,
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
  'poulet riz basmati brocolis avocat',
  'skyr flocons d’avoine myrtillus banane',
];

const WAVEFORM_WEIGHTS = [0.38, 0.58, 0.82, 0.96, 0.72, 1.0, 0.88, 0.64, 0.92, 0.76, 0.54, 0.4];

const PROVIDER_OPTIONS: Array<{
  id: VoiceExtractorProvider;
  label: string;
  defaultModel: string;
}> = [
  { id: 'local', label: 'Local (0 €)', defaultModel: 'local' },
  { id: 'gemini', label: 'Gemini 2.5 Flash', defaultModel: 'gemini-2.5-flash' },
  { id: 'groq', label: 'Groq Whisper+120B', defaultModel: 'openai/gpt-oss-120b' },
  { id: 'openrouter', label: 'OpenRouter Free', defaultModel: 'openrouter/free' },
  { id: 'openai_compatible', label: 'Custom API', defaultModel: 'gpt-4o-mini' },
];

const FREE_API_KEY_LINKS = [
  {
    id: 'gemini' as VoiceExtractorProvider,
    name: 'Gemini (Audio direct)',
    url: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'groq' as VoiceExtractorProvider,
    name: 'Groq (Whisper v3 + 120B)',
    url: 'https://console.groq.com/keys',
  },
  {
    id: 'openrouter' as VoiceExtractorProvider,
    name: 'OpenRouter Free',
    url: 'https://openrouter.ai/keys',
  },
];

function formatUnitQty(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : String(qty).replace('.', ',');
}

function formatExtractedBadge(item: ExtractedNutritionItem, grams: number): string {
  const unitLabel = item.unité === 'pièce' && item.quantité > 1 ? 'pièces' : item.unité;
  return `${formatUnitQty(item.quantité)} ${unitLabel} → ${grams} g`;
}

function formatElapsedTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getActiveEngineBadge(config: VoiceExtractorConfig): {
  label: string;
  isAiActive: boolean;
} {
  const hasKey = config.apiKey.trim().length > 0;
  if (config.provider === 'gemini' && hasKey) {
    return { label: 'Gemini 2.5 Flash · Audio direct', isAiActive: true };
  }
  if (config.provider === 'groq' && hasKey) {
    return { label: 'Groq Whisper v3 + 120B', isAiActive: true };
  }
  if (config.provider === 'openrouter' && hasKey) {
    return { label: 'OpenRouter Free', isAiActive: true };
  }
  if (config.provider === 'openai_compatible' && hasKey) {
    return { label: 'API perso', isAiActive: true };
  }
  return { label: 'Mode Local Ultra', isAiActive: false };
}

function getApiKeyPlaceholder(provider: VoiceExtractorProvider): string {
  switch (provider) {
    case 'gemini':
      return 'AIza...';
    case 'groq':
      return 'gsk_...';
    case 'openrouter':
      return 'sk-or-v1-...';
    default:
      return 'sk-...';
  }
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
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionResult, setConnectionResult] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [extractorConfig, setExtractorConfig] = useState<VoiceExtractorConfig>(() =>
    loadVoiceExtractorConfig()
  );

  const requestSeqRef = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const speech = useSpeechRecognition();
  const audioRecorder = useAudioRecorder();

  const directAudioEnabled =
    supportsDirectAudioExtraction(extractorConfig) && audioRecorder.isSupported;
  const anyRecording = audioRecorder.isRecording || speech.isListening;
  const micGranted = audioRecorder.micGranted || speech.micGranted;
  const micError = audioRecorder.error || speech.error;
  const engineBadge = getActiveEngineBadge(extractorConfig);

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
    speech.cancelListening();
    audioRecorder.cancelRecording();
    onClose();
  };

  const handleClearAll = () => {
    requestSeqRef.current += 1;
    speech.clearError();
    audioRecorder.clearError();
    setTranscript('');
    setParsedItems([]);
    setGramDrafts({});
    setIsExtracting(false);
    setExtractNotice(null);
  };

  const handleFinishAudioRecording = async () => {
    const recorded = await audioRecorder.stopRecording();
    if (!recorded || recorded.blob.size === 0) {
      return;
    }

    const reqId = ++requestSeqRef.current;
    setIsExtracting(true);
    setExtractNotice(null);

    try {
      const res = await extractMealFromAudioWithConfiguredEngine(
        recorded,
        allFoods,
        extractorConfig
      );
      if (requestSeqRef.current !== reqId) return;

      if (res.transcript) {
        setTranscript((prev) =>
          prev.trim() ? `${prev.trim()}, ${res.transcript}` : res.transcript ?? ''
        );
      }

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

  const handleToggleVoice = () => {
    if (audioRecorder.isRecording) {
      void handleFinishAudioRecording();
      return;
    }

    if (speech.isListening) {
      speech.stopListening();
      return;
    }

    speech.clearError();
    audioRecorder.clearError();
    setExtractNotice(null);

    if (directAudioEnabled) {
      void audioRecorder.startRecording();
      return;
    }

    speech.startListening({
      initialText: transcript.trim(),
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
    setConnectionResult(null);
    setExtractorConfig((prev) => {
      const next: VoiceExtractorConfig = { ...prev, ...patch };
      if (patch.provider && patch.provider !== prev.provider) {
        const meta = PROVIDER_OPTIONS.find((opt) => opt.id === patch.provider);
        if (meta && patch.provider !== 'local') {
          next.model = meta.defaultModel;
        }
      }
      saveVoiceExtractorConfig(next);
      return next;
    });
  };

  const handleTestConnection = async () => {
    setIsTestingConnection(true);
    setConnectionResult(null);
    try {
      const result = await testVoiceExtractorConnection(extractorConfig);
      setConnectionResult(result);
    } finally {
      setIsTestingConnection(false);
    }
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

  const canUseMic = directAudioEnabled ? audioRecorder.isSupported : speech.isSupported;

  return (
    <div className="w-full">
      <div>
        {/* En-tête */}
        <div className="flex items-center justify-between mb-3 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
            >
              <Mic className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold tracking-tight">Dictée vocale</h3>
              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold"
                  style={{
                    backgroundColor: engineBadge.isAiActive
                      ? 'var(--accent-emerald-soft)'
                      : 'var(--accent-blue-soft)',
                    color: engineBadge.isAiActive ? 'var(--accent-emerald)' : 'var(--accent-blue)',
                  }}
                >
                  <Sparkles className="w-2.5 h-2.5" />
                  {engineBadge.label}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              aria-label="Configurer l'extraction JSON et IA gratuite"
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

        {/* 4 règles d'or */}
        <div className="flex flex-wrap gap-1 mb-3">
          {['JSON strict 4 clés', 'Poids standard', 'Marques conservées', 'Fruits normalisés'].map(
            (badge) => (
              <span
                key={badge}
                className="px-2 py-0.5 rounded-full text-[10px] font-semibold yazio-elevated"
                style={{ color: 'var(--text-muted)' }}
              >
                {badge}
              </span>
            )
          )}
        </div>

        {/* Configuration du moteur d'extraction JSON / IA gratuite (0 € sans CB) */}
        <AppleCollapse isOpen={showSettings}>
          <div
            className="p-3.5 rounded-2xl yazio-elevated mb-4 space-y-2.5 text-xs"
            style={{ border: '1px solid var(--border-color)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">Moteur IA / JSON strict</span>
              <span className="text-[10px] font-semibold" style={{ color: 'var(--accent-emerald)' }}>
                0 € · Sans carte bancaire
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PROVIDER_OPTIONS.map((opt) => {
                const active = extractorConfig.provider === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleUpdateConfig({ provider: opt.id })}
                    className="py-1.5 px-2.5 rounded-xl text-[11px] font-bold transition-all"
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
                    Clé API gratuite (stockée localement uniquement)
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    value={extractorConfig.apiKey}
                    onChange={(e) => handleUpdateConfig({ apiKey: e.target.value })}
                    placeholder={getApiKeyPlaceholder(extractorConfig.provider)}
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
                        PROVIDER_OPTIONS.find((p) => p.id === extractorConfig.provider)?.defaultModel ??
                        'gemini-2.5-flash'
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

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleTestConnection()}
                    disabled={isTestingConnection}
                    className="px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition-transform active:scale-95 disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      color: 'var(--accent-blue)',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    {isTestingConnection ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wifi className="w-3.5 h-3.5" />
                    )}
                    Tester la clé
                  </button>
                </div>

                {connectionResult && (
                  <p
                    className="text-[11px] font-semibold"
                    style={{
                      color: connectionResult.ok ? 'var(--accent-emerald)' : 'var(--accent-danger)',
                    }}
                  >
                    {connectionResult.message}
                  </p>
                )}

                <div
                  className="p-2.5 rounded-xl space-y-1"
                  style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
                >
                  <p className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                    Obtenir une clé 100 % gratuite (aucune carte requise) :
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {FREE_API_KEY_LINKS.map((link) => (
                      <a
                        key={link.id}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] font-bold underline"
                        style={{ color: 'var(--accent-blue)' }}
                      >
                        {link.name}
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <AppleAccordion
              className="text-[10px]"
              summary="Voir le prompt système intégré"
              summaryClassName="w-full flex items-center justify-between gap-2 text-left cursor-pointer font-semibold"
            >
              <pre
                className="mt-1.5 p-2 rounded-xl whitespace-pre-wrap leading-relaxed"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                {NUTRITION_EXTRACTION_SYSTEM_PROMPT}
              </pre>
            </AppleAccordion>
          </div>
        </AppleCollapse>

        {/* Bouton principal microphone + onde audio en direct */}
        <div className="p-4 rounded-2xl yazio-elevated mb-4 text-center space-y-3">
          <button
            type="button"
            onClick={handleToggleVoice}
            disabled={!canUseMic || isExtracting}
            aria-label={
              audioRecorder.isRecording
                ? "Terminer et analyser l'audio"
                : speech.isListening
                ? 'Terminer la dictée vocale'
                : transcript.trim().length > 0 && !directAudioEnabled
                ? 'Dicter / Compléter'
                : 'Appuyer pour dicter votre repas'
            }
            className="w-full py-3.5 px-4 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98] disabled:opacity-50"
            style={{
              backgroundColor: anyRecording ? 'var(--accent-danger)' : 'var(--accent-emerald)',
            }}
          >
            {audioRecorder.isRecording ? (
              <>
                <motion.span
                  className="w-2.5 h-2.5 rounded-full bg-white"
                  animate={{ scale: [1, 1.5, 1], opacity: [1, 0.45, 1] }}
                  transition={{ duration: 0.9, repeat: Infinity }}
                />
                <MicOff className="w-4 h-4" />
                <span>
                  Terminer et analyser l’audio ({formatElapsedTime(audioRecorder.elapsedSec)})
                </span>
              </>
            ) : speech.isListening ? (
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
                <span>
                  {directAudioEnabled
                    ? 'Dicter en audio HD (IA directe)'
                    : transcript.trim().length > 0
                    ? 'Dicter / Compléter'
                    : 'Appuyer pour dicter votre repas'}
                </span>
              </>
            )}
          </button>

          {/* Visualiseur 12 barres pendant l'enregistrement audio direct */}
          {audioRecorder.isRecording && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-center gap-1 h-7" aria-hidden="true">
                {WAVEFORM_WEIGHTS.map((weight, idx) => {
                  const pct = Math.max(
                    18,
                    Math.min(100, Math.round((0.18 + audioRecorder.audioLevel * weight * 1.15) * 100))
                  );
                  return (
                    <span
                      key={idx}
                      className="w-1.5 rounded-full transition-all duration-75"
                      style={{
                        height: `${pct}%`,
                        backgroundColor: 'var(--accent-emerald)',
                      }}
                    />
                  );
                })}
              </div>
              <p className="text-[11px] font-semibold" style={{ color: 'var(--accent-emerald)' }}>
                Capture audio HD active · parlez sans vous presser ({formatElapsedTime(audioRecorder.elapsedSec)})
              </p>
            </div>
          )}

          {speech.isListening && (
            <p className="text-xs font-semibold" style={{ color: 'var(--accent-emerald)' }}>
              {speech.interimTranscript
                ? `En écoute : « ${speech.interimTranscript} »`
                : 'Parlez naturellement (ex : 150 g de poulet, 2 œufs, 250 ml de lait)...'}
            </p>
          )}

          {!anyRecording && (
            <div className="flex items-center justify-center gap-3 flex-wrap">
              {micGranted && (
                <div className="inline-flex items-center gap-1 text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent-emerald)' }} />
                  <span>Autorisation microphone mémorisée</span>
                </div>
              )}

              {extractorConfig.provider === 'local' && !showSettings && (
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="text-[11px] font-semibold underline transition-opacity hover:opacity-80"
                  style={{ color: 'var(--accent-blue)' }}
                >
                  Activer IA gratuite (Gemini / Groq · 0 €)
                </button>
              )}
            </div>
          )}

          {!canUseMic && (
            <div className="space-y-2">
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                La capture micro n’est pas disponible sur ce navigateur. Utilisez le micro du clavier iPhone ci-dessous.
              </p>
              <button
                type="button"
                onClick={() => textareaRef.current?.focus()}
                className="px-3 py-1.5 rounded-xl text-[11px] font-bold yazio-surface"
                style={{ color: 'var(--accent-blue)', border: '1px solid var(--border-color)' }}
              >
                Dicter avec le micro du clavier
              </button>
            </div>
          )}

          {micError && (
            <div
              className="p-2.5 rounded-xl text-[11px] font-semibold text-left space-y-2"
              style={{ backgroundColor: 'var(--accent-danger-soft)', color: 'var(--accent-danger)' }}
            >
              <p className="leading-relaxed">{micError}</p>
              <button
                type="button"
                onClick={() => textareaRef.current?.focus()}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold"
                style={{ backgroundColor: 'var(--bg-card)', color: 'var(--accent-blue)' }}
              >
                Dicter avec le micro du clavier
              </button>
            </div>
          )}
        </div>

        {/* Transcription / édition directe */}
        <div className="mb-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Transcription du repas
            </label>
            <div className="flex items-center gap-2">
              {isExtracting && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: 'var(--accent-emerald)' }}>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Extraction…
                </span>
              )}
              {(transcript.trim().length > 0 || parsedItems.length > 0) && !anyRecording && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold yazio-elevated"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Eraser className="w-3 h-3" />
                  Effacer
                </button>
              )}
            </div>
          </div>

          <textarea
            ref={textareaRef}
            rows={3}
            value={transcript}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Ex : poulet riz basmati brocolis avocat"
            className="w-full p-3.5 rounded-2xl text-sm outline-none resize-none"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: anyRecording
                ? '1.5px solid var(--accent-emerald)'
                : '1px solid var(--border-subtle)',
            }}
          />

          {transcript.trim().length > 0 && !anyRecording && (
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
              <AnimatePresence initial={false}>
              {parsedItems.map((item) => {
                const m = computeMacrosForGrams(item.food, item.grams);
                const showUnitConversion = item.extracted && item.extracted.unité !== 'g';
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
                  <motion.div
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.96, transition: { duration: 0.18 } }}
                    transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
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
                  </motion.div>
                );
              })}
              </AnimatePresence>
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

              <AppleCollapse isOpen={showJson}>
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
              </AppleCollapse>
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
              className="w-full py-3.5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2"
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
  return (
    <AppleBottomSheet isOpen={isOpen} onClose={onClose} ariaLabel="Dictée vocale">
      <VoiceDictationContent
        key={initialMealType}
        initialMealType={initialMealType}
        onClose={onClose}
      />
    </AppleBottomSheet>
  );
}
