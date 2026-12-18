import type { FoodItem } from '../types';
import { getStandardProductWeightGrams } from './aiMealParser';

const EAN_CACHE_STORAGE_KEY = 'yazio_ean_cache_v1';
const MAX_CACHED_EAN_ENTRIES = 250;

const PRODUCT_FIELDS =
  'code,product_name,product_name_fr,generic_name_fr,brands,quantity,serving_size,serving_quantity,image_front_small_url,nutriscore_grade,nutriments';

interface CachedEanEntry {
  food: FoodItem;
  cachedAt: number;
}

interface OffProductRaw {
  code?: string;
  product_name?: string;
  product_name_fr?: string;
  generic_name_fr?: string;
  brands?: string;
  quantity?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  image_front_small_url?: string;
  nutriscore_grade?: string;
  nutriments?: Record<string, number | string | undefined>;
}

const memoryCache = new Map<string, FoodItem>();

function readCacheStorage(): Record<string, CachedEanEntry> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(EAN_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedEanEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCacheStorage(data: Record<string, CachedEanEntry>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(EAN_CACHE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Quota localStorage dépassé
  }
}

export function buildBarcodeCandidates(rawCode: string): string[] {
  const digits = rawCode.replace(/\D/g, '').trim();
  if (!digits) {
    const fallback = rawCode.trim();
    return fallback ? [fallback] : [];
  }

  const list: string[] = [digits];
  if (digits.length === 12) {
    list.push(`0${digits}`);
  } else if (digits.length === 13 && digits.startsWith('0')) {
    list.push(digits.slice(1));
  } else if (digits.length === 14 && digits.startsWith('0')) {
    list.push(digits.slice(1));
  }

  return Array.from(new Set(list));
}

export function getCachedBarcodeProduct(code: string): FoodItem | null {
  const candidates = buildBarcodeCandidates(code);
  for (const key of candidates) {
    const mem = memoryCache.get(key);
    if (mem) return mem;
  }

  const stored = readCacheStorage();
  for (const key of candidates) {
    const entry = stored[key];
    if (entry?.food) {
      memoryCache.set(key, entry.food);
      return entry.food;
    }
  }
  return null;
}

export function cacheBarcodeProduct(food: FoodItem): void {
  const code = (food.barcode ?? '').replace(/\D/g, '').trim();
  if (!code) return;

  memoryCache.set(code, food);
  const stored = readCacheStorage();
  stored[code] = {
    food,
    cachedAt: Date.now(),
  };

  const keys = Object.keys(stored);
  if (keys.length > MAX_CACHED_EAN_ENTRIES) {
    keys.sort((a, b) => (stored[a]?.cachedAt ?? 0) - (stored[b]?.cachedAt ?? 0));
    const toRemove = keys.length - MAX_CACHED_EAN_ENTRIES;
    for (let i = 0; i < toRemove; i += 1) {
      delete stored[keys[i]];
    }
  }

  writeCacheStorage(stored);
}

function parseOpenFoodFactsProduct(cleanCode: string, p: OffProductRaw): FoodItem {
  const n = p.nutriments ?? {};
  const carbs100 = Math.round((Number(n.carbohydrates_100g) || 0) * 10) / 10;
  const protein100 = Math.round((Number(n.proteins_100g) || 0) * 10) / 10;
  const fat100 = Math.round((Number(n.fat_100g) || 0) * 10) / 10;

  const rawKcal100 = Number(n['energy-kcal_100g']);
  const rawKcalAlt = Number(n['energy-kcal']);
  const rawKcalVal = Number(n['energy-kcal_value']);
  const rawKj100 = Number(n['energy-kj_100g']);
  const rawEnergy100 = Number(n['energy_100g']);

  let kcal100 = 0;
  if (!Number.isNaN(rawKcal100) && rawKcal100 > 0) {
    kcal100 = Math.round(rawKcal100);
  } else if (!Number.isNaN(rawKcalAlt) && rawKcalAlt > 0) {
    kcal100 = Math.round(rawKcalAlt);
  } else if (!Number.isNaN(rawKcalVal) && rawKcalVal > 0) {
    kcal100 = Math.round(rawKcalVal);
  } else if (!Number.isNaN(rawKj100) && rawKj100 > 0) {
    kcal100 = Math.round(rawKj100 / 4.184);
  } else if (!Number.isNaN(rawEnergy100) && rawEnergy100 > 0) {
    kcal100 = Math.round(rawEnergy100 / 4.184);
  } else if (protein100 > 0 || carbs100 > 0 || fat100 > 0) {
    kcal100 = Math.round(protein100 * 4 + carbs100 * 4 + fat100 * 9);
  }

  const productName =
    p.product_name_fr?.trim() ||
    p.product_name?.trim() ||
    p.generic_name_fr?.trim() ||
    `Produit EAN ${cleanCode}`;

  const parsedServing = Number(p.serving_quantity);
  const servingSizeMatch = p.serving_size?.match(/(\d+(?:[.,]\d+)?)\s*(?:g|ml)\b/i);
  const parsedServingSize = servingSizeMatch
    ? parseFloat(servingSizeMatch[1].replace(',', '.'))
    : NaN;
  const stdWeight = getStandardProductWeightGrams(productName);
  const defaultGrams =
    !Number.isNaN(parsedServing) && parsedServing >= 5 && parsedServing <= 500
      ? Math.round(parsedServing)
      : !Number.isNaN(parsedServingSize) && parsedServingSize >= 5 && parsedServingSize <= 500
      ? Math.round(parsedServingSize)
      : stdWeight ?? 100;

  const preservedBrand = p.brands
    ? Array.from(
        new Map(
          p.brands
            .split(',')
            .map((b) => b.trim())
            .filter(Boolean)
            .map((b) => [b.toLowerCase(), b])
        ).values()
      ).join(', ')
    : '';

  return {
    id: `off_${cleanCode}`,
    name: productName,
    brand: preservedBrand || undefined,
    emoji: '🏷️',
    category: 'Scanné',
    caloriesPer100g: kcal100,
    carbsPer100g: carbs100,
    proteinPer100g: protein100,
    fatPer100g: fat100,
    defaultGrams,
    portionLabel: p.serving_size ? `${p.serving_size}` : `${defaultGrams} g`,
    imageUrl: p.image_front_small_url || undefined,
    nutriscore: p.nutriscore_grade?.toLowerCase(),
    barcode: cleanCode,
  };
}

interface EndpointAttemptOutcome {
  food: FoodItem | null;
  responded: boolean;
}

async function fetchProductEndpoint(
  url: string,
  code: string,
  timeoutMs: number
): Promise<EndpointAttemptOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'GET', signal: controller.signal });
    if (res.status === 404) {
      return { food: null, responded: true };
    }
    if (!res.ok) {
      return { food: null, responded: false };
    }
    const data = (await res.json()) as { status?: number; product?: OffProductRaw };
    if (data.status !== 1 || !data.product) {
      return { food: null, responded: true };
    }
    return {
      food: parseOpenFoodFactsProduct(code, data.product),
      responded: true,
    };
  } catch {
    return { food: null, responded: false };
  } finally {
    clearTimeout(timer);
  }
}

export interface BarcodeLookupResult {
  food: FoodItem;
  source: 'local' | 'cache' | 'openfoodfacts';
}

export async function lookupBarcodeProduct(
  rawCode: string,
  allFoods: FoodItem[]
): Promise<BarcodeLookupResult | null> {
  const candidates = buildBarcodeCandidates(rawCode);
  if (candidates.length === 0) return null;

  // 1. Correspondance instantanée (0 ms) dans la base utilisateur (aliments scannés/personnalisés)
  for (const code of candidates) {
    const localHit = allFoods.find((f) => f.barcode === code);
    if (localHit) {
      return { food: localHit, source: 'local' };
    }
  }

  // 2. Cache persistant localStorage / mémoire (0 ms)
  for (const code of candidates) {
    const cached = getCachedBarcodeProduct(code);
    if (cached) {
      return { food: cached, source: 'cache' };
    }
  }

  // 3. Course parallèle FR + WORLD OpenFoodFacts API v2 sur le code principal
  const primary = candidates[0];
  let anyServerResponded = false;

  const v2Endpoints = [
    `https://fr.openfoodfacts.org/api/v2/product/${encodeURIComponent(primary)}.json?fields=${PRODUCT_FIELDS}`,
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(primary)}.json?fields=${PRODUCT_FIELDS}`,
  ];

  const v2Race = new Promise<FoodItem | null>((resolve) => {
    let pending = v2Endpoints.length;
    let settled = false;

    for (const url of v2Endpoints) {
      void fetchProductEndpoint(url, primary, 5000).then((outcome) => {
        if (outcome.responded) anyServerResponded = true;
        if (outcome.food && !settled) {
          settled = true;
          resolve(outcome.food);
          return;
        }
        pending -= 1;
        if (pending === 0 && !settled) {
          settled = true;
          resolve(null);
        }
      });
    }
  });

  const primaryHit = await v2Race;
  if (primaryHit) {
    cacheBarcodeProduct(primaryHit);
    return { food: primaryHit, source: 'openfoodfacts' };
  }

  // 4. Repli : variantes zéro-pad/tronquées et API v0 FR
  const fallbackTargets: Array<{ url: string; code: string }> = [
    {
      url: `https://fr.openfoodfacts.org/api/v0/product/${encodeURIComponent(primary)}.json`,
      code: primary,
    },
    ...candidates.slice(1).map((altCode) => ({
      url: `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(altCode)}.json?fields=${PRODUCT_FIELDS}`,
      code: altCode,
    })),
  ];

  const fallbackHit = await new Promise<FoodItem | null>((resolve) => {
    let pending = fallbackTargets.length;
    let settled = false;

    for (const target of fallbackTargets) {
      void fetchProductEndpoint(target.url, target.code, 4000).then((outcome) => {
        if (outcome.responded) anyServerResponded = true;
        if (outcome.food && !settled) {
          settled = true;
          resolve(outcome.food);
          return;
        }
        pending -= 1;
        if (pending === 0 && !settled) {
          settled = true;
          resolve(null);
        }
      });
    }
  });

  if (fallbackHit) {
    cacheBarcodeProduct(fallbackHit);
    return { food: fallbackHit, source: 'openfoodfacts' };
  }

  if (!anyServerResponded) {
    throw new Error('NETWORK_ERROR');
  }

  return null;
}
