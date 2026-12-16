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

export type VoiceExtractorProvider = 'local' | 'gemini' | 'openai_compatible';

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

export function loadVoiceExtractorConfig(): VoiceExtractorConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VOICE_EXTRACTOR_CONFIG };
    const parsed = JSON.parse(raw) as Partial<VoiceExtractorConfig>;
    const provider: VoiceExtractorProvider =
      parsed.provider === 'gemini' || parsed.provider === 'openai_compatible'
        ? parsed.provider
        : 'local';
    return {
      provider,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model
          : provider === 'openai_compatible'
          ? 'gpt-4o-mini'
          : DEFAULT_VOICE_EXTRACTOR_CONFIG.model,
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
  const model = encodeURIComponent(config.model.trim() || 'gemini-2.5-flash');
  const key = encodeURIComponent(config.apiKey.trim());
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;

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
    throw new Error(`HTTP ${res.status}`);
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

async function callOpenAiCompatibleExtraction(
  transcript: string,
  config: VoiceExtractorConfig
): Promise<ExtractedNutritionItem[]> {
  const endpoint = config.endpoint.trim() || 'https://api.openai.com/v1/chat/completions';
  const model = config.model.trim() || 'gpt-4o-mini';

  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [
          { role: 'system', content: NUTRITION_EXTRACTION_SYSTEM_PROMPT },
          { role: 'user', content: transcript },
        ],
      }),
    },
    12000
  );

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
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

  if (config.provider === 'gemini' && config.apiKey.trim()) {
    try {
      const extracted = await callGeminiExtraction(clean, config);
      return {
        extracted,
        ingredients: resolveExtractedItemsToIngredients(extracted, allFoods),
        engineUsed: 'gemini',
      };
    } catch {
      const extracted = extractNutritionItemsLocally(clean, allFoods);
      return {
        extracted,
        ingredients: resolveExtractedItemsToIngredients(extracted, allFoods),
        engineUsed: 'local',
        fallbackNotice: 'Gemini indisponible, extraction locale utilisée.',
      };
    }
  }

  if (config.provider === 'openai_compatible' && config.apiKey.trim()) {
    try {
      const extracted = await callOpenAiCompatibleExtraction(clean, config);
      return {
        extracted,
        ingredients: resolveExtractedItemsToIngredients(extracted, allFoods),
        engineUsed: 'openai_compatible',
      };
    } catch {
      const extracted = extractNutritionItemsLocally(clean, allFoods);
      return {
        extracted,
        ingredients: resolveExtractedItemsToIngredients(extracted, allFoods),
        engineUsed: 'local',
        fallbackNotice: 'API externe indisponible, extraction locale utilisée.',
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

interface OffSearchProduct {
  code?: string;
  product_name?: string;
  brands?: string;
  nutriments?: Record<string, unknown>;
}

function deduplicateBrands(rawBrands?: string): string | undefined {
  if (!rawBrands) return undefined;
  const deduped = Array.from(
    new Map(
      rawBrands
        .split(',')
        .map((b) => b.trim())
        .filter(Boolean)
        .map((b) => [b.toLowerCase(), b])
    ).values()
  ).join(', ');
  return deduped ? deduped.slice(0, 64) : undefined;
}

async function lookupOpenFoodFactsByName(
  query: string,
  preservedBrand?: string
): Promise<FoodItem | null> {
  try {
    const url =
      `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}` +
      '&search_simple=1&action=process&json=1&page_size=3&fields=product_name,brands,nutriments,code';

    const res = await fetchWithTimeout(url, { method: 'GET' }, 3500);
    if (!res.ok) return null;

    const data = (await res.json()) as { products?: OffSearchProduct[] };
    const products = Array.isArray(data.products) ? data.products : [];

    for (const p of products) {
      const nutriments = p.nutriments ?? {};
      const kcal = Number(nutriments['energy-kcal_100g']);
      if (!Number.isFinite(kcal) || kcal <= 0) continue;

      const carbs = Math.max(0, Number(nutriments.carbohydrates_100g) || 0);
      const protein = Math.max(0, Number(nutriments.proteins_100g) || 0);
      const fat = Math.max(0, Number(nutriments.fat_100g) || 0);
      const name =
        typeof p.product_name === 'string' && p.product_name.trim()
          ? p.product_name.trim()
          : query;
      const offBrand = deduplicateBrands(typeof p.brands === 'string' ? p.brands : undefined);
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
        portionLabel: `${stdGrams} g`,
        barcode: typeof p.code === 'string' ? p.code : undefined,
      };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Enrichit les aliments non reconnus localement ("ai-custom-*") via OpenFoodFacts (max 3 requêtes parallèles)
 */
export async function enrichEstimatedIngredientsFromOpenFoodFacts(
  ingredients: AiParsedIngredient[]
): Promise<AiParsedIngredient[]> {
  const customIndices = ingredients
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.food.id.startsWith('ai-custom-'))
    .slice(0, 3);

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
