import type {
  CustomMacroTargets,
  GarminDailyEnergy,
  GarminSyncConfig,
  NutritionGoals,
  UserProfile,
} from '../types';

const GARMIN_CONFIG_STORAGE_KEY = 'yazio_garmin_sync_config_v1';

const GOAL_KCAL_DELTA: Record<UserProfile['goal'], number> = {
  lose: -500,
  maintain: 0,
  gain: 300,
};

export const DEFAULT_GARMIN_CONFIG: GarminSyncConfig = {
  enabled: false,
  workerUrl: '',
  proxyApiKey: '',
  autoSyncOnLoad: true,
  applyGoalAdjustment: true,
  useProjectedFullDayBmr: true,
};

export function loadGarminConfig(): GarminSyncConfig {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_GARMIN_CONFIG };
    const raw = localStorage.getItem(GARMIN_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GARMIN_CONFIG };
    const parsed = JSON.parse(raw) as Partial<GarminSyncConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      workerUrl: typeof parsed.workerUrl === 'string' ? parsed.workerUrl : '',
      proxyApiKey: typeof parsed.proxyApiKey === 'string' ? parsed.proxyApiKey : '',
      autoSyncOnLoad:
        typeof parsed.autoSyncOnLoad === 'boolean'
          ? parsed.autoSyncOnLoad
          : DEFAULT_GARMIN_CONFIG.autoSyncOnLoad,
      applyGoalAdjustment:
        typeof parsed.applyGoalAdjustment === 'boolean'
          ? parsed.applyGoalAdjustment
          : DEFAULT_GARMIN_CONFIG.applyGoalAdjustment,
      useProjectedFullDayBmr:
        typeof parsed.useProjectedFullDayBmr === 'boolean'
          ? parsed.useProjectedFullDayBmr
          : DEFAULT_GARMIN_CONFIG.useProjectedFullDayBmr,
    };
  } catch {
    return { ...DEFAULT_GARMIN_CONFIG };
  }
}

export function saveGarminConfig(config: GarminSyncConfig): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(GARMIN_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Stockage local indisponible
  }
}

export function normalizeWorkerBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Veuillez saisir l’URL de votre Worker Cloudflare.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL du Worker invalide (ex : https://yazio-garmin-proxy.xxx.workers.dev).');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('L’URL du Worker doit commencer par https:// ou http://.');
  }

  const cleanPath = parsed.pathname
    .replace(/\/+$/, '')
    .replace(/\/api\/garmin\/daily$/i, '')
    .replace(/\/api\/daily$/i, '')
    .replace(/\/health$/i, '');

  return `${parsed.origin}${cleanPath}`;
}

function buildProxyHeaders(config: GarminSyncConfig): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  const key = config.proxyApiKey.trim();
  if (key) {
    headers['X-Proxy-Key'] = key;
  }
  return headers;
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

function toPositiveRound(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

function parseGarminEnergyPayload(
  raw: Record<string, unknown>,
  fallbackDate: string
): GarminDailyEnergy {
  const bmrCalories = toPositiveRound(raw.bmrCalories ?? raw.bmrKilocalories);
  const activeCalories = toPositiveRound(raw.activeCalories ?? raw.activeKilocalories);
  const projectedFullDayBmr = toPositiveRound(raw.projectedFullDayBmr) || bmrCalories;
  const totalBurnedCalories = bmrCalories + activeCalories;
  const projectedTotalCalories = projectedFullDayBmr + activeCalories;
  const garminTotalCalories = toPositiveRound(raw.garminTotalCalories ?? raw.totalKilocalories);
  const steps = toPositiveRound(raw.steps ?? raw.totalSteps);
  const stepsGoal = toPositiveRound(raw.stepsGoal ?? raw.dailyStepGoal);

  return {
    date: typeof raw.date === 'string' && raw.date ? raw.date : fallbackDate,
    bmrCalories,
    activeCalories,
    projectedFullDayBmr,
    totalBurnedCalories,
    projectedTotalCalories,
    garminTotalCalories: garminTotalCalories > 0 ? garminTotalCalories : undefined,
    steps: steps > 0 ? steps : undefined,
    stepsGoal: stepsGoal > 0 ? stepsGoal : undefined,
    hasData:
      typeof raw.hasData === 'boolean'
        ? raw.hasData
        : bmrCalories > 0 || activeCalories > 0 || steps > 0,
    syncedAt:
      typeof raw.syncedAt === 'string' && raw.syncedAt ? raw.syncedAt : new Date().toISOString(),
    tokenRefreshed: Boolean(raw.tokenRefreshed),
    source: 'garmin-connect',
  };
}

export async function fetchGarminDailyEnergy(
  config: GarminSyncConfig,
  dateKey: string,
  options?: { forceRefresh?: boolean }
): Promise<GarminDailyEnergy> {
  const baseUrl = normalizeWorkerBaseUrl(config.workerUrl);
  const query = new URLSearchParams({ date: dateKey });
  if (options?.forceRefresh) {
    query.set('refresh', '1');
  }
  const url = `${baseUrl}/api/garmin/daily?${query.toString()}`;

  let res: Response;
  try {
    res = await fetchWithTimeout(
      url,
      {
        method: 'GET',
        mode: 'cors',
        headers: buildProxyHeaders(config),
      },
      12_000
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Délai dépassé lors de la connexion au Worker Garmin (12 s).');
    }
    throw new Error(
      'Impossible de joindre le Worker Cloudflare (vérifiez l’URL, votre connexion ou CORS).'
    );
  }

  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Accès refusé (401) : clé proxy invalide ou jeton Garmin expiré.');
    }
    if (res.status === 403) {
      throw new Error('Origine refusée par la politique CORS du Worker (403).');
    }
    if (res.status === 429) {
      throw new Error('Limite de requêtes Garmin atteinte (429). Réessayez dans quelques minutes.');
    }
    let detail = '';
    try {
      const errBody = (await res.json()) as { message?: string };
      detail = errBody.message ? ` : ${errBody.message}` : '';
    } catch {
      // ignore
    }
    throw new Error(`Erreur Worker Garmin (HTTP ${res.status})${detail}`);
  }

  const raw = (await res.json()) as Record<string, unknown>;
  return parseGarminEnergyPayload(raw, dateKey);
}

export async function testGarminWorkerHealth(
  config: GarminSyncConfig
): Promise<{ ok: boolean; message: string }> {
  let baseUrl: string;
  try {
    baseUrl = normalizeWorkerBaseUrl(config.workerUrl);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'URL invalide.' };
  }

  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/health`,
      {
        method: 'GET',
        mode: 'cors',
        headers: buildProxyHeaders(config),
      },
      8_000
    );

    if (!res.ok) {
      return {
        ok: false,
        message: `Le Worker a répondu HTTP ${res.status}. Vérifiez ALLOWED_ORIGINS et l’URL.`,
      };
    }

    const data = (await res.json()) as {
      ok?: boolean;
      kvBound?: boolean;
      hasRefreshToken?: boolean;
      hasAccessToken?: boolean;
    };

    if (!data.ok) {
      return { ok: false, message: 'Réponse /health inattendue du Worker.' };
    }

    if (!data.hasRefreshToken && !data.hasAccessToken) {
      return {
        ok: true,
        message: 'Worker joignable · ajoutez GARMIN_REFRESH_TOKEN (ou appelez /api/garmin/bootstrap).',
      };
    }

    return {
      ok: true,
      message: data.kvBound
        ? '✓ Worker prêt (KV + jeton Garmin configurés).'
        : '✓ Worker joignable (jeton détecté, liez KV pour persister les rotations).',
    };
  } catch {
    return {
      ok: false,
      message: 'Impossible de joindre /health (vérifiez l’URL ou la configuration CORS du Worker).',
    };
  }
}

export function buildSimulatedGarminEnergy(
  profile: UserProfile,
  dateKey: string,
  activeCalories: number = 460
): GarminDailyEnergy {
  const genderConst = profile.gender === 'male' ? 5 : -161;
  const mifflinBmr = 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age + genderConst;
  const bmrCalories = Math.round(Math.max(1100, mifflinBmr * 1.05));
  const safeActive = Math.max(0, Math.round(activeCalories));
  const totalBurnedCalories = bmrCalories + safeActive;

  return {
    date: dateKey,
    bmrCalories,
    activeCalories: safeActive,
    projectedFullDayBmr: bmrCalories,
    totalBurnedCalories,
    projectedTotalCalories: totalBurnedCalories,
    garminTotalCalories: totalBurnedCalories,
    steps: 8650,
    stepsGoal: 10000,
    hasData: true,
    syncedAt: new Date().toISOString(),
    tokenRefreshed: false,
    source: 'simulation',
  };
}

/**
 * Additionne la dépense active au métabolisme de base Garmin et calcule l'objectif calorique + macros du jour
 */
export function computeGarminDynamicGoals(
  profile: UserProfile,
  energy: GarminDailyEnergy,
  config: GarminSyncConfig,
  customMacros?: CustomMacroTargets
): NutritionGoals {
  const genderConst = profile.gender === 'male' ? 5 : -161;
  const fallbackMifflinBmr = Math.round(
    10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age + genderConst
  );

  const effectiveBmr =
    config.useProjectedFullDayBmr && energy.projectedFullDayBmr > energy.bmrCalories
      ? Math.round(energy.projectedFullDayBmr)
      : energy.bmrCalories > 0
      ? Math.round(energy.bmrCalories)
      : fallbackMifflinBmr;

  const activeCalories = Math.max(0, Math.round(energy.activeCalories));
  const totalExpenditure = Math.round(effectiveBmr + activeCalories);
  const delta = config.applyGoalAdjustment ? GOAL_KCAL_DELTA[profile.goal] : 0;
  const minSafe = profile.gender === 'male' ? 1400 : 1200;
  const calories = Math.max(minSafe, Math.round(totalExpenditure + delta));

  let carbsRatio = 0.45;
  let proteinRatio = 0.25;
  let fatRatio = 0.3;

  if (customMacros?.enabled) {
    const customKcal =
      Math.max(20, customMacros.protein) * 4 +
      Math.max(10, customMacros.carbs) * 4 +
      Math.max(15, customMacros.fat) * 9;
    if (customKcal > 0) {
      proteinRatio = (Math.max(20, customMacros.protein) * 4) / customKcal;
      carbsRatio = (Math.max(10, customMacros.carbs) * 4) / customKcal;
      fatRatio = (Math.max(15, customMacros.fat) * 9) / customKcal;
    }
  } else if (profile.goal === 'lose') {
    carbsRatio = 0.4;
    proteinRatio = 0.3;
    fatRatio = 0.3;
  } else if (profile.goal === 'gain') {
    carbsRatio = 0.45;
    proteinRatio = 0.3;
    fatRatio = 0.25;
  }

  return {
    bmr: effectiveBmr,
    tdee: totalExpenditure,
    calories,
    carbs: Math.round((calories * carbsRatio) / 4),
    protein: Math.round((calories * proteinRatio) / 4),
    fat: Math.round((calories * fatRatio) / 9),
    garminApplied: true,
    garminActiveCalories: activeCalories,
    garminBmrUsed: effectiveBmr,
  };
}
