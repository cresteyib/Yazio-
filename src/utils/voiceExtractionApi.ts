import type {
  AiParsedIngredient,
  ExtractedNutritionItem,
  FoodItem,
} from '../types';
import {
  extractNutritionItemsLocally,
  getStandardProductWeightGrams,
  isMeaningfulBrand,
  NUTRITION_EXTRACTION_SYSTEM_PROMPT,
  parseStrictNutritionJson,
  resolveExtractedItemsToIngredients,
} from './aiMealParser';

export type VoiceExtractorProvider =
  | 'local'
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'openai_compatible';

export interface VoiceExtractorConfig {
  provider: VoiceExtractorProvider;
  apiKey: string;
  model: string;
  endpoint: string;
}

const STORAGE_KEY = 'yazio_voice_llm_config_v1';

export const DEFAULT_VOICE_EXTRACTOR_CONFIG: VoiceExtractorConfig = {
  provider: 'local',
  apiKey: '',
  model: 'gemini-2.5-flash',
  endpoint: 'https://api.openai.com/v1/chat/completions',
};

function defaultModelForProvider(provider: VoiceExtractorProvider): string {
  switch (provider) {
    case 'gemini':
      return 'gemini-2.5-flash';
    case 'groq':
      return 'openai/gpt-oss-120b';
    case 'openrouter':
      return 'openrouter/free';
    case 'openai_compatible':
      return 'gpt-4o-mini';
    default:
      return 'gemini-2.5-flash';
  }
}

export function loadVoiceExtractorConfig(): VoiceExtractorConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VOICE_EXTRACTOR_CONFIG };
    const parsed = JSON.parse(raw) as Partial<VoiceExtractorConfig>;
    const provider: VoiceExtractorProvider =
      parsed.provider === 'gemini' ||
      parsed.provider === 'groq' ||
      parsed.provider === 'openrouter' ||
      parsed.provider === 'openai_compatible'
        ? parsed.provider
        : 'local';

    return {
      provider,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model
          : defaultModelForProvider(provider),
      endpoint:
        typeof parsed.endpoint === 'string' && parsed.endpoint.trim()
          ? parsed.endpoint
          : DEFAULT_VOICE_EXTRACTOR_CONFIG.endpoint,
    };
  } catch {
    return { ...DEFAULT_VOICE_EXTRACTOR_CONFIG };
  }
}

export function saveVoiceExtractorConfig(config: VoiceExtractorConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Stockage local indisponible
  }
}

export function supportsDirectAudioExtraction(config: VoiceExtractorConfig): boolean {
  return (config.provider === 'gemini' || config.provider === 'groq') && config.apiKey.trim().length > 0;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiExtraction(
  transcript: string,
  config: VoiceExtractorConfig
): Promise<ExtractedNutritionItem[]> {
  const models = Array.from(
    new Set([config.model.trim() || 'gemini-2.5-flash', 'gemini-2.5-flash-lite'])
  );
  const key = encodeURIComponent(config.apiKey.trim());
  let lastError: Error | null = null;

  for (const modelName of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${key}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: NUTRITION_EXTRACTION_SYSTEM_PROMPT }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: transcript }],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
      },
      12000
    );

    if (!res.ok) {
      lastError = new Error(`HTTP ${res.status}`);
      if (res.status === 404 || res.status === 429 || res.status === 503) {
        continue;
      }
      throw lastError;
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const items = parseStrictNutritionJson(rawText);
    if (items.length === 0) {
      throw new Error('Liste JSON vide');
    }
    return items;
  }

  throw lastError ?? new Error('Gemini indisponible');
}

async function callGeminiAudioExtraction(
  base64Audio: string,
  mimeType: string,
  config: VoiceExtractorConfig
): Promise<ExtractedNutritionItem[]> {
  const models = Array.from(
    new Set([config.model.trim() || 'gemini-2.5-flash', 'gemini-2.5-flash-lite'])
  );
  const cleanMime = (mimeType || 'audio/webm').split(';')[0] || 'audio/webm';
  const key = encodeURIComponent(config.apiKey.trim());
  let lastError: Error | null = null;

  for (const modelName of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${key}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: NUTRITION_EXTRACTION_SYSTEM_PROMPT }],
          },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inline_data: {
                    mime_type: cleanMime,
                    data: base64Audio,
                  },
                },
                {
                  text: "Écoute attentivement cet enregistrement vocal en français décrivant un repas et extrais tous les aliments mentionnés au format JSON strict demandé.",
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
      },
      16000
    );

    if (!res.ok) {
      lastError = new Error(`HTTP ${res.status}`);
      if (res.status === 404 || res.status === 429 || res.status === 503) {
        continue;
      }
      throw lastError;
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const items = parseStrictNutritionJson(rawText);
    if (items.length === 0) {
      throw new Error('Aucun aliment détecté dans l’audio');
    }
    return items;
  }

  throw lastError ?? new Error('Gemini audio indisponible');
}

async function callChatCompletionExtraction(
  endpoint: string,
  modelsToTry: string[],
  apiKey: string,
  transcript: string,
  extraHeaders?: Record<string, string>,
  timeoutMs: number = 12000
): Promise<ExtractedNutritionItem[]> {
  let lastError: Error | null = null;

  for (const modelName of modelsToTry) {
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.trim()}`,
          ...(extraHeaders ?? {}),
        },
        body: JSON.stringify({
          model: modelName,
          temperature: 0,
          messages: [
            { role: 'system', content: NUTRITION_EXTRACTION_SYSTEM_PROMPT },
            { role: 'user', content: transcript },
          ],
        }),
      },
      timeoutMs
    );

    if (!res.ok) {
      lastError = new Error(`HTTP ${res.status}`);
      if (res.status === 404 || res.status === 429 || res.status === 503) {
        continue;
      }
      throw lastError;
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: { content?: string };
      }>;
    };
    const rawText = data?.choices?.[0]?.message?.content ?? '';
    const items = parseStrictNutritionJson(rawText);
    if (items.length === 0) {
      throw new Error('Liste JSON vide');
    }
    return items;
  }

  throw lastError ?? new Error('API externe indisponible');
}

async function callGroqExtraction(
  transcript: string,
  config: VoiceExtractorConfig
): Promise<ExtractedNutritionItem[]> {
  const models = Array.from(
    new Set([
      config.model.trim() || 'openai/gpt-oss-120b',
      'qwen/qwen3-32b',
      'llama-3.3-70b-versatile',
    ])
  );
  return callChatCompletionExtraction(
    'https://api.groq.com/openai/v1/chat/completions',
    models,
    config.apiKey,
    transcript
  );
}

async function callOpenRouterExtraction(
  transcript: string,
  config: VoiceExtractorConfig
): Promise<ExtractedNutritionItem[]> {
  const models = Array.from(new Set([config.model.trim() || 'openrouter/free', 'openrouter/free']));
  return callChatCompletionExtraction(
    'https://openrouter.ai/api/v1/chat/completions',
    models,
    config.apiKey,
    transcript,
    { 'X-Title': 'M-Track Nutrition PWA' },
    14000
  );
}

async function callOpenAiCompatibleExtraction(
  transcript: string,
  config: VoiceExtractorConfig
): Promise<ExtractedNutritionItem[]> {
  const endpoint = config.endpoint.trim() || 'https://api.openai.com/v1/chat/completions';
  const model = config.model.trim() || 'gpt-4o-mini';
  return callChatCompletionExtraction(endpoint, [model], config.apiKey, transcript);
}

async function transcribeAudioWithGroqWhisper(
  blob: Blob,
  mimeType: string,
  apiKey: string
): Promise<string> {
  const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
  const file = new File([blob], `repas.${ext}`, { type: mimeType || 'audio/webm' });

  const form = new FormData();
  form.append('file', file);
  form.append('model', 'whisper-large-v3-turbo');
  form.append('language', 'fr');
  form.append('temperature', '0');
  form.append(
    'prompt',
    "Skyr, Gervais, petit-suisse, myrtilles, flocons d'avoine, Bjorg, Danone, HiPRO, YoPRO, whey, Fleury Michon, Lactel, yaourt grec, quinoa, avocat, poulet grillé, riz basmati"
  );

  const res = await fetchWithTimeout(
    'https://api.groq.com/openai/v1/audio/transcriptions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: form,
    },
    15000
  );

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const data = (await res.json()) as { text?: string };
  const text = typeof data.text === 'string' ? data.text.trim() : '';
  if (!text) {
    throw new Error('Transcription vide');
  }
  return text;
}

export interface VoiceExtractionResult {
  extracted: ExtractedNutritionItem[];
  ingredients: AiParsedIngredient[];
  engineUsed: VoiceExtractorProvider;
  fallbackNotice?: string;
}

export async function extractMealWithConfiguredEngine(
  transcript: string,
  allFoods: FoodItem[],
  config: VoiceExtractorConfig
): Promise<VoiceExtractionResult> {
  const clean = transcript.trim();
  if (!clean) {
    return { extracted: [], ingredients: [], engineUsed: 'local' };
  }

  if (config.provider !== 'local' && config.apiKey.trim()) {
    try {
      let extracted: ExtractedNutritionItem[];
      if (config.provider === 'gemini') {
        extracted = await callGeminiExtraction(clean, config);
      } else if (config.provider === 'groq') {
        extracted = await callGroqExtraction(clean, config);
      } else if (config.provider === 'openrouter') {
        extracted = await callOpenRouterExtraction(clean, config);
      } else {
        extracted = await callOpenAiCompatibleExtraction(clean, config);
      }
      return {
        extracted,
        ingredients: resolveExtractedItemsToIngredients(extracted, allFoods),
        engineUsed: config.provider,
      };
    } catch {
      const extracted = extractNutritionItemsLocally(clean, allFoods);
      return {
        extracted,
        ingredients: resolveExtractedItemsToIngredients(extracted, allFoods),
        engineUsed: 'local',
        fallbackNotice: 'API externe indisponible ou quota atteint : extraction locale utilisée.',
      };
    }
  }

  const extracted = extractNutritionItemsLocally(clean, allFoods);
  return {
    extracted,
    ingredients: resolveExtractedItemsToIngredients(extracted, allFoods),
    engineUsed: 'local',
  };
}

export async function extractMealFromAudioWithConfiguredEngine(
  audio: { blob: Blob; mimeType: string; base64: string },
  allFoods: FoodItem[],
  config: VoiceExtractorConfig
): Promise<VoiceExtractionResult & { transcript?: string }> {
  if (!config.apiKey.trim()) {
    return {
      extracted: [],
      ingredients: [],
      engineUsed: 'local',
      fallbackNotice: 'Ajoutez une clé API gratuite Gemini ou Groq dans les réglages.',
    };
  }

  if (config.provider === 'gemini') {
    try {
      const extracted = await callGeminiAudioExtraction(audio.base64, audio.mimeType, config);
      const summary = extracted
        .map((it) => {
          const unitStr = it.unité === 'pièce' ? ` ${it.unité}${it.quantité > 1 ? 's' : ''}` : it.unité;
          return `${it.quantité}${unitStr} ${it.aliment}${it.marque ? ` ${it.marque}` : ''}`;
        })
        .join(', ');
      return {
        extracted,
        ingredients: resolveExtractedItemsToIngredients(extracted, allFoods),
        engineUsed: 'gemini',
        transcript: summary,
      };
    } catch {
      return {
        extracted: [],
        ingredients: [],
        engineUsed: 'local',
        fallbackNotice:
          'Audio direct Gemini indisponible (quota ou réseau). Utilisez la saisie texte / dictée continue.',
      };
    }
  }

  if (config.provider === 'groq') {
    try {
      const spokenTranscript = await transcribeAudioWithGroqWhisper(
        audio.blob,
        audio.mimeType,
        config.apiKey
      );
      try {
        const extracted = await callGroqExtraction(spokenTranscript, config);
        return {
          extracted,
          ingredients: resolveExtractedItemsToIngredients(extracted, allFoods),
          engineUsed: 'groq',
          transcript: spokenTranscript,
        };
      } catch {
        const localFallback = extractNutritionItemsLocally(spokenTranscript, allFoods);
        return {
          extracted: localFallback,
          ingredients: resolveExtractedItemsToIngredients(localFallback, allFoods),
          engineUsed: 'local',
          transcript: spokenTranscript,
          fallbackNotice: 'Transcription Whisper OK · extraction JSON réalisée en local.',
        };
      }
    } catch {
      return {
        extracted: [],
        ingredients: [],
        engineUsed: 'local',
        fallbackNotice:
          'Groq Whisper bloqué par le navigateur ou quota atteint. Basculez sur Gemini 2.5 Flash (audio direct compatible CORS) ou le mode Local.',
      };
    }
  }

  return {
    extracted: [],
    ingredients: [],
    engineUsed: 'local',
    fallbackNotice: 'L’audio direct est pris en charge avec Gemini 2.5 Flash ou Groq Whisper.',
  };
}

export async function testVoiceExtractorConnection(
  config: VoiceExtractorConfig
): Promise<{ ok: boolean; message: string }> {
  if (config.provider === 'local') {
    return { ok: true, message: 'Moteur Local Ultra actif (0 € · sans clé API).' };
  }
  if (!config.apiKey.trim()) {
    return { ok: false, message: 'Saisissez d’abord votre clé API gratuite.' };
  }

  const probe = '2 petits-suisses Gervais et 80g de myrtillus';
  try {
    let items: ExtractedNutritionItem[];
    if (config.provider === 'gemini') {
      items = await callGeminiExtraction(probe, config);
    } else if (config.provider === 'groq') {
      items = await callGroqExtraction(probe, config);
    } else if (config.provider === 'openrouter') {
      items = await callOpenRouterExtraction(probe, config);
    } else {
      items = await callOpenAiCompatibleExtraction(probe, config);
    }
    return {
      ok: true,
      message: `✓ Connexion réussie (${items.length} aliments extraits au schéma JSON strict).`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur réseau';
    return { ok: false, message: `Échec du test (${msg}). Vérifiez la clé API.` };
  }
}

interface OffSearchProduct {
  code?: string;
  product_name?: string;
  product_name_fr?: string;
  brands?: string | string[];
  serving_size?: string;
  serving_quantity?: number | string;
  image_front_small_url?: string;
  nutriscore_grade?: string;
  nutriments?: Record<string, unknown>;
}

const searchCache = new Map<string, FoodItem | null>();

function deduplicateBrands(rawBrands?: string | string[]): string | undefined {
  if (!rawBrands) return undefined;
  const parts = Array.isArray(rawBrands) ? rawBrands : rawBrands.split(',');
  const deduped = Array.from(
    new Map(
      parts
        .map((b) => b.trim())
        .filter(Boolean)
        .map((b) => [b.toLowerCase(), b])
    ).values()
  ).join(', ');
  return deduped ? deduped.slice(0, 64) : undefined;
}

function parseOffSearchCandidate(
  p: OffSearchProduct,
  fallbackQuery: string,
  preservedBrand?: string
): FoodItem | null {
  const nutriments = p.nutriments ?? {};
  const kcal = Number(nutriments['energy-kcal_100g'] ?? nutriments['energy-kcal']);
  if (!Number.isFinite(kcal) || kcal <= 0) return null;

  const carbs = Math.max(0, Number(nutriments.carbohydrates_100g) || 0);
  const protein = Math.max(0, Number(nutriments.proteins_100g) || 0);
  const fat = Math.max(0, Number(nutriments.fat_100g) || 0);
  const name =
    (typeof p.product_name_fr === 'string' && p.product_name_fr.trim()) ||
    (typeof p.product_name === 'string' && p.product_name.trim()) ||
    fallbackQuery;
  const offBrand = deduplicateBrands(p.brands);
  const finalBrand =
    preservedBrand && isMeaningfulBrand(preservedBrand)
      ? preservedBrand.trim()
      : offBrand;
  const stdGrams = getStandardProductWeightGrams(name) ?? 100;

  return {
    id: `off-voice-${p.code || Date.now()}`,
    name: name.slice(0, 58),
    brand: finalBrand,
    emoji: '🍽️',
    category: 'Scanné',
    caloriesPer100g: Math.round(kcal),
    carbsPer100g: Math.round(carbs * 10) / 10,
    proteinPer100g: Math.round(protein * 10) / 10,
    fatPer100g: Math.round(fat * 10) / 10,
    defaultGrams: stdGrams,
    portionLabel: typeof p.serving_size === 'string' && p.serving_size ? p.serving_size : `${stdGrams} g`,
    imageUrl: typeof p.image_front_small_url === 'string' ? p.image_front_small_url : undefined,
    nutriscore: typeof p.nutriscore_grade === 'string' ? p.nutriscore_grade.toLowerCase() : undefined,
    barcode: typeof p.code === 'string' ? p.code : undefined,
  };
}

async function lookupOpenFoodFactsByName(
  query: string,
  preservedBrand?: string
): Promise<FoodItem | null> {
  const cacheKey = `${query.toLowerCase()}|${(preservedBrand ?? '').toLowerCase()}`;
  if (searchCache.has(cacheKey)) {
    return searchCache.get(cacheKey) ?? null;
  }

  // 1. Moteur Elasticsearch rapide Search-a-licious (FR)
  try {
    const searchUrl =
      `https://search.openfoodfacts.org/search?q=${encodeURIComponent(query)}` +
      '&langs=fr&fields=code,product_name,product_name_fr,brands,nutriments,serving_size,serving_quantity,image_front_small_url,nutriscore_grade&page_size=5';

    const res = await fetchWithTimeout(searchUrl, { method: 'GET' }, 3500);
    if (res.ok) {
      const data = (await res.json()) as { hits?: OffSearchProduct[] };
      const hits = Array.isArray(data.hits) ? data.hits : [];
      for (const hit of hits) {
        const parsed = parseOffSearchCandidate(hit, query, preservedBrand);
        if (parsed) {
          searchCache.set(cacheKey, parsed);
          return parsed;
        }
      }
    }
  } catch {
    // Repli sur CGI FR
  }

  // 2. Repli legacy fr.openfoodfacts.org
  try {
    const cgiUrl =
      `https://fr.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}` +
      '&search_simple=1&action=process&json=1&page_size=4&fields=product_name,brands,nutriments,code,serving_size';

    const res = await fetchWithTimeout(cgiUrl, { method: 'GET' }, 3500);
    if (res.ok) {
      const data = (await res.json()) as { products?: OffSearchProduct[] };
      const products = Array.isArray(data.products) ? data.products : [];
      for (const p of products) {
        const parsed = parseOffSearchCandidate(p, query, preservedBrand);
        if (parsed) {
          searchCache.set(cacheKey, parsed);
          return parsed;
        }
      }
    }
  } catch {
    // offline
  }

  searchCache.set(cacheKey, null);
  return null;
}

/**
 * Enrichit les aliments non reconnus localement ("ai-custom-*") via Search-a-licious / OpenFoodFacts (max 6 en parallèle)
 */
export async function enrichEstimatedIngredientsFromOpenFoodFacts(
  ingredients: AiParsedIngredient[]
): Promise<AiParsedIngredient[]> {
  const customIndices = ingredients
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.food.id.startsWith('ai-custom-'))
    .slice(0, 6);

  if (customIndices.length === 0) {
    return ingredients;
  }

  const enrichedResults = await Promise.all(
    customIndices.map(async ({ item, idx }) => {
      const aliment = item.extracted?.aliment || item.food.name;
      const dictatedBrand = isMeaningfulBrand(item.extracted?.marque)
        ? item.extracted!.marque.trim()
        : '';
      const query = dictatedBrand ? `${aliment} ${dictatedBrand}` : aliment;
      const offFood = await lookupOpenFoodFactsByName(query, dictatedBrand || undefined);
      return { idx, offFood, dictatedBrand };
    })
  );

  let changed = false;
  const next = [...ingredients];
  for (const { idx, offFood, dictatedBrand } of enrichedResults) {
    if (!offFood) continue;
    changed = true;
    const prevExtracted = next[idx].extracted;
    const finalMarque = dictatedBrand || offFood.brand || '';
    next[idx] = {
      ...next[idx],
      food: dictatedBrand ? { ...offFood, brand: dictatedBrand } : offFood,
      confidence: 'exact',
      extracted: prevExtracted
        ? {
            ...prevExtracted,
            marque: isMeaningfulBrand(prevExtracted.marque)
              ? prevExtracted.marque
              : finalMarque,
          }
        : undefined,
    };
  }

  return changed ? next : ingredients;
}
