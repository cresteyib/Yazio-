export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface GarminProxyEnv {
  GARMIN_TOKENS_KV?: KVNamespaceLike;
  ALLOWED_ORIGINS?: string;
  PROXY_API_KEY?: string;
  GARMIN_CLIENT_ID?: string;
  GARMIN_CLIENT_SECRET?: string;
  GARMIN_TOKEN_URL?: string;
  GARMIN_API_BASE?: string;
  GARMIN_REFRESH_TOKEN?: string;
  GARMIN_ACCESS_TOKEN?: string;
  GARMIN_DISPLAY_NAME?: string;
  CACHE_TTL_SECONDS?: string;
}

export interface StoredGarminTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // ms epoch
  refreshExpiresAt?: number; // ms epoch
  displayName?: string;
  clientId?: string;
  updatedAt: string;
}

export interface GarminDailyEnergyPayload {
  date: string;
  bmrCalories: number;
  activeCalories: number;
  projectedFullDayBmr: number;
  totalBurnedCalories: number;
  projectedTotalCalories: number;
  garminTotalCalories: number;
  steps: number;
  stepsGoal: number;
  hasData: boolean;
  syncedAt: string;
  tokenRefreshed: boolean;
  source: 'garmin-connect';
}

interface GarminOAuthTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
}

interface GarminUserSummaryRaw {
  calendarDate?: string;
  bmrKilocalories?: number | null;
  activeKilocalories?: number | null;
  totalKilocalories?: number | null;
  totalSteps?: number | null;
  dailyStepGoal?: number | null;
  durationInSeconds?: number | null;
  measurableAsleepDuration?: number | null;
}

const DEFAULT_ALLOWED_ORIGINS =
  'https://cresteyib.github.io,http://localhost:5173,http://127.0.0.1:5173';
const DEFAULT_CLIENT_ID = 'GARMIN_CONNECT_MOBILE_ANDROID_DI_2025Q2';
const BOOTSTRAP_CLIENT_IDS = [
  'GARMIN_CONNECT_MOBILE_ANDROID_DI_2025Q2',
  'GARMIN_CONNECT_MOBILE_ANDROID_DI_2024Q4',
  'GARMIN_CONNECT_MOBILE_ANDROID_DI',
];
const DEFAULT_TOKEN_URL = 'https://diauth.garmin.com/di-oauth2-service/oauth/token';
const DEFAULT_API_BASE = 'https://connectapi.garmin.com';
const DEFAULT_CACHE_TTL_SECONDS = 180;
const KV_TOKENS_KEY = 'garmin:oauth2:tokens';
const TOKEN_REFRESH_MARGIN_MS = 120_000;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// Repli mémoire intra-isolat quand aucun KV namespace n'est lié
let memoryTokens: StoredGarminTokens | null = null;

function parseAllowedOrigins(raw?: string): string[] {
  const source = (raw ?? DEFAULT_ALLOWED_ORIGINS).trim();
  if (!source) return [];
  return source
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function buildCorsHeaders(
  request: Request,
  env: GarminProxyEnv
): { headers: Headers; allowed: boolean } {
  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  const origin = request.headers.get('Origin');
  const headers = new Headers();

  if (!origin) {
    return { headers, allowed: true };
  }

  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowedOrigins.includes('*')) {
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Proxy-Key');
    headers.set('Access-Control-Max-Age', '86400');
    return { headers, allowed: true };
  }

  if (allowedOrigins.includes(normalized)) {
    headers.set('Access-Control-Allow-Origin', normalized);
    headers.set('Vary', 'Origin');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Proxy-Key');
    headers.set('Access-Control-Max-Age', '86400');
    return { headers, allowed: true };
  }

  return { headers, allowed: false };
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Headers,
  extraHeaders?: Record<string, string>
): Response {
  const headers = new Headers(corsHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function constantTimeEquals(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i += 1) {
    const codeA = i < a.length ? a.charCodeAt(i) : 0;
    const codeB = i < b.length ? b.charCodeAt(i) : 0;
    diff |= codeA ^ codeB;
  }
  return diff === 0;
}

function isAuthorizedRequest(request: Request, env: GarminProxyEnv): boolean {
  const expected = env.PROXY_API_KEY?.trim() ?? '';
  if (!expected) return true;

  const headerKey = request.headers.get('X-Proxy-Key')?.trim() ?? '';
  if (headerKey && constantTimeEquals(headerKey, expected)) {
    return true;
  }

  const authHeader = request.headers.get('Authorization')?.trim() ?? '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer && constantTimeEquals(bearer, expected)) {
      return true;
    }
  }

  return false;
}

function getTodayParisDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function toSafeNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function normalizeGarminDailySummary(
  raw: GarminUserSummaryRaw,
  requestedDate: string,
  meta: { tokenRefreshed: boolean; syncedAt?: string }
): GarminDailyEnergyPayload {
  const bmrCalories = Math.round(toSafeNumber(raw.bmrKilocalories));
  const activeCalories = Math.round(toSafeNumber(raw.activeKilocalories));
  const garminTotalCalories = Math.round(toSafeNumber(raw.totalKilocalories));
  const durationSeconds = toSafeNumber(raw.durationInSeconds);

  let projectedFullDayBmr = bmrCalories;
  if (bmrCalories > 0 && durationSeconds >= 3600 && durationSeconds <= 82800) {
    projectedFullDayBmr = Math.round((bmrCalories / durationSeconds) * 86400);
  }

  const totalBurnedCalories = bmrCalories + activeCalories;
  const projectedTotalCalories = projectedFullDayBmr + activeCalories;
  const steps = Math.round(toSafeNumber(raw.totalSteps));
  const stepsGoal = Math.round(toSafeNumber(raw.dailyStepGoal));
  const hasData = bmrCalories > 0 || activeCalories > 0 || garminTotalCalories > 0 || steps > 0;

  return {
    date: raw.calendarDate && DATE_REGEX.test(raw.calendarDate) ? raw.calendarDate : requestedDate,
    bmrCalories,
    activeCalories,
    projectedFullDayBmr,
    totalBurnedCalories,
    projectedTotalCalories,
    garminTotalCalories,
    steps,
    stepsGoal,
    hasData,
    syncedAt: meta.syncedAt ?? new Date().toISOString(),
    tokenRefreshed: meta.tokenRefreshed,
    source: 'garmin-connect',
  };
}

async function loadStoredTokens(env: GarminProxyEnv): Promise<StoredGarminTokens | null> {
  if (env.GARMIN_TOKENS_KV) {
    try {
      const raw = await env.GARMIN_TOKENS_KV.get(KV_TOKENS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredGarminTokens>;
        if (parsed && typeof parsed.refreshToken === 'string' && parsed.refreshToken.trim()) {
          const loaded: StoredGarminTokens = {
            accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : '',
            refreshToken: parsed.refreshToken,
            expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0,
            refreshExpiresAt:
              typeof parsed.refreshExpiresAt === 'number' ? parsed.refreshExpiresAt : undefined,
            displayName:
              typeof parsed.displayName === 'string' && parsed.displayName.trim()
                ? parsed.displayName.trim()
                : env.GARMIN_DISPLAY_NAME?.trim(),
            clientId:
              typeof parsed.clientId === 'string' && parsed.clientId.trim()
                ? parsed.clientId.trim()
                : env.GARMIN_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID,
            updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
          };
          memoryTokens = loaded;
          return loaded;
        }
      }
    } catch {
      // Poursuivre avec le repli mémoire / secrets d'environnement
    }
  }

  if (memoryTokens && memoryTokens.refreshToken) {
    return memoryTokens;
  }

  const envRefresh = env.GARMIN_REFRESH_TOKEN?.trim() ?? '';
  const envAccess = env.GARMIN_ACCESS_TOKEN?.trim() ?? '';
  if (envRefresh || envAccess) {
    const seeded: StoredGarminTokens = {
      accessToken: envAccess,
      refreshToken: envRefresh,
      expiresAt: envAccess ? Date.now() + 60_000 : 0,
      displayName: env.GARMIN_DISPLAY_NAME?.trim() || undefined,
      clientId: env.GARMIN_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID,
      updatedAt: new Date().toISOString(),
    };
    memoryTokens = seeded;
    return seeded;
  }

  return null;
}

async function saveStoredTokens(env: GarminProxyEnv, tokens: StoredGarminTokens): Promise<void> {
  memoryTokens = tokens;
  if (env.GARMIN_TOKENS_KV) {
    await env.GARMIN_TOKENS_KV.put(KV_TOKENS_KEY, JSON.stringify(tokens));
  }
}

async function refreshGarminTokens(
  env: GarminProxyEnv,
  current: StoredGarminTokens
): Promise<StoredGarminTokens> {
  if (!current.refreshToken) {
    throw new Error('MISSING_REFRESH_TOKEN');
  }

  const tokenUrl = env.GARMIN_TOKEN_URL?.trim() || DEFAULT_TOKEN_URL;
  const clientId = current.clientId?.trim() || env.GARMIN_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID;
  const clientSecret = env.GARMIN_CLIENT_SECRET?.trim() ?? '';

  const form = new URLSearchParams();
  form.set('grant_type', 'refresh_token');
  form.set('client_id', clientId);
  form.set('refresh_token', current.refreshToken);

  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
    Accept: 'application/json',
  };

  if (clientSecret) {
    form.set('client_secret', clientSecret);
  } else {
    headers.Authorization = `Basic ${btoa(`${clientId}:`)}`;
  }

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers,
    body: form.toString(),
  });

  if (!response.ok) {
    throw new Error(`TOKEN_REFRESH_FAILED_${response.status}`);
  }

  const data = (await response.json()) as GarminOAuthTokenResponse;
  if (!data.access_token) {
    throw new Error('TOKEN_REFRESH_EMPTY_ACCESS_TOKEN');
  }

  const expiresInSec = Math.max(60, Number(data.expires_in) || 3600);
  const refreshExpiresSec = Number(data.refresh_token_expires_in) || 0;

  const updated: StoredGarminTokens = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token?.trim() || current.refreshToken,
    expiresAt: Date.now() + expiresInSec * 1000,
    refreshExpiresAt:
      refreshExpiresSec > 0 ? Date.now() + refreshExpiresSec * 1000 : current.refreshExpiresAt,
    displayName: current.displayName || env.GARMIN_DISPLAY_NAME?.trim() || undefined,
    clientId,
    updatedAt: new Date().toISOString(),
  };

  await saveStoredTokens(env, updated);
  return updated;
}

function buildGarminApiHeaders(accessToken: string): Record<string, string> {
  return {
    Authorization: `Bearer ${accessToken}`,
    'DI-Backend': 'connectapi.garmin.com',
    Accept: 'application/json',
    'User-Agent': 'GCM-iOS-5.7.2.1',
  };
}

async function fetchGarminDisplayName(apiBase: string, accessToken: string): Promise<string> {
  const res = await fetch(`${apiBase}/userprofile-service/socialProfile`, {
    method: 'GET',
    headers: buildGarminApiHeaders(accessToken),
  });

  if (res.status === 401) {
    throw new Error('GARMIN_UNAUTHORIZED');
  }
  if (!res.ok) {
    throw new Error(`GARMIN_PROFILE_HTTP_${res.status}`);
  }

  const profile = (await res.json()) as { displayName?: string; userName?: string };
  const resolved = profile.displayName?.trim() || profile.userName?.trim() || '';
  if (!resolved) {
    throw new Error('GARMIN_PROFILE_MISSING_DISPLAY_NAME');
  }
  return resolved;
}

async function fetchGarminSummary(
  apiBase: string,
  displayName: string,
  date: string,
  accessToken: string
): Promise<GarminUserSummaryRaw> {
  const url = `${apiBase}/usersummary-service/usersummary/daily/${encodeURIComponent(
    displayName
  )}?calendarDate=${encodeURIComponent(date)}`;

  const res = await fetch(url, {
    method: 'GET',
    headers: buildGarminApiHeaders(accessToken),
  });

  if (res.status === 401) {
    throw new Error('GARMIN_UNAUTHORIZED');
  }
  if (res.status === 204) {
    return { calendarDate: date };
  }
  if (res.status === 429) {
    throw new Error('GARMIN_RATE_LIMIT');
  }
  if (!res.ok) {
    throw new Error(`GARMIN_SUMMARY_HTTP_${res.status}`);
  }

  return (await res.json()) as GarminUserSummaryRaw;
}

async function handleBootstrap(
  request: Request,
  env: GarminProxyEnv,
  corsHeaders: Headers
): Promise<Response> {
  let body: { serviceTicketId?: string; clientId?: string } = {};
  try {
    body = (await request.json()) as { serviceTicketId?: string; clientId?: string };
  } catch {
    return jsonResponse({ error: 'INVALID_JSON', message: 'Corps JSON invalide.' }, 400, corsHeaders);
  }

  const serviceTicketId = body.serviceTicketId?.trim() ?? '';
  if (!serviceTicketId) {
    return jsonResponse(
      { error: 'MISSING_SERVICE_TICKET', message: 'Champ serviceTicketId requis.' },
      400,
      corsHeaders
    );
  }

  const tokenUrl = env.GARMIN_TOKEN_URL?.trim() || DEFAULT_TOKEN_URL;
  const candidates = body.clientId?.trim()
    ? [body.clientId.trim(), ...BOOTSTRAP_CLIENT_IDS.filter((c) => c !== body.clientId?.trim())]
    : [env.GARMIN_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID, ...BOOTSTRAP_CLIENT_IDS];
  const uniqueClients = Array.from(new Set(candidates));

  let lastStatus = 502;
  for (const clientId of uniqueClients) {
    const form = new URLSearchParams();
    form.set('client_id', clientId);
    form.set('service_ticket', serviceTicketId);
    form.set('grant_type', 'https://connectapi.garmin.com/di-oauth2-service/oauth/grant/service_ticket');
    form.set('service_url', 'https://mobile.integration.garmin.com/gcm/android');

    const res = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${clientId}:`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: form.toString(),
    });

    if (!res.ok) {
      lastStatus = res.status;
      continue;
    }

    const data = (await res.json()) as GarminOAuthTokenResponse;
    if (!data.access_token || !data.refresh_token) {
      lastStatus = 502;
      continue;
    }

    const expiresInSec = Math.max(60, Number(data.expires_in) || 3600);
    const refreshExpiresSec = Number(data.refresh_token_expires_in) || 0;
    const saved: StoredGarminTokens = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + expiresInSec * 1000,
      refreshExpiresAt: refreshExpiresSec > 0 ? Date.now() + refreshExpiresSec * 1000 : undefined,
      displayName: env.GARMIN_DISPLAY_NAME?.trim() || undefined,
      clientId,
      updatedAt: new Date().toISOString(),
    };
    await saveStoredTokens(env, saved);

    return jsonResponse(
      {
        ok: true,
        clientId,
        kvPersisted: Boolean(env.GARMIN_TOKENS_KV),
        expiresAt: new Date(saved.expiresAt).toISOString(),
      },
      200,
      corsHeaders
    );
  }

  return jsonResponse(
    {
      error: 'BOOTSTRAP_FAILED',
      message: `Impossible d'échanger le serviceTicketId Garmin (HTTP ${lastStatus}).`,
    },
    502,
    corsHeaders
  );
}

export async function handleGarminProxyRequest(
  request: Request,
  env: GarminProxyEnv
): Promise<Response> {
  const { headers: corsHeaders, allowed } = buildCorsHeaders(request, env);
  if (!allowed) {
    return jsonResponse(
      { error: 'ORIGIN_NOT_ALLOWED', message: 'Origine non autorisée par la politique CORS.' },
      403,
      new Headers()
    );
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';

  if (request.method === 'GET' && path === '/health') {
    const tokens = await loadStoredTokens(env);
    return jsonResponse(
      {
        ok: true,
        service: 'yazio-garmin-proxy',
        kvBound: Boolean(env.GARMIN_TOKENS_KV),
        hasRefreshToken: Boolean(tokens?.refreshToken),
        hasAccessToken: Boolean(tokens?.accessToken),
        allowedOrigins: parseAllowedOrigins(env.ALLOWED_ORIGINS),
      },
      200,
      corsHeaders
    );
  }

  if (!isAuthorizedRequest(request, env)) {
    return jsonResponse(
      { error: 'UNAUTHORIZED', message: 'Clé proxy invalide ou manquante.' },
      401,
      corsHeaders
    );
  }

  if (request.method === 'POST' && path === '/api/garmin/bootstrap') {
    return handleBootstrap(request, env, corsHeaders);
  }

  if (
    request.method === 'GET' &&
    (path === '/' || path === '/api/daily' || path === '/api/garmin/daily')
  ) {
    const requestedDate = url.searchParams.get('date')?.trim() || getTodayParisDate();
    if (!DATE_REGEX.test(requestedDate)) {
      return jsonResponse(
        { error: 'INVALID_DATE', message: 'Format de date attendu : YYYY-MM-DD.' },
        400,
        corsHeaders
      );
    }

    const forceRefresh = url.searchParams.get('refresh') === '1';
    const cacheKey = `garmin:daily:${requestedDate}`;
    const cacheTtlSec = Math.max(
      30,
      Math.min(3600, Number(env.CACHE_TTL_SECONDS) || DEFAULT_CACHE_TTL_SECONDS)
    );

    if (!forceRefresh && env.GARMIN_TOKENS_KV) {
      try {
        const cached = await env.GARMIN_TOKENS_KV.get(cacheKey);
        if (cached) {
          return jsonResponse(JSON.parse(cached), 200, corsHeaders, { 'X-Cache': 'HIT' });
        }
      } catch {
        // Continuer vers l'appel Garmin live
      }
    }

    let tokens = await loadStoredTokens(env);
    if (!tokens) {
      return jsonResponse(
        {
          error: 'NOT_CONFIGURED',
          message:
            'Aucun jeton Garmin configuré. Définissez GARMIN_REFRESH_TOKEN ou appelez POST /api/garmin/bootstrap.',
        },
        503,
        corsHeaders
      );
    }

    let tokenRefreshed = false;
    const needsProactiveRefresh =
      !tokens.accessToken || Date.now() >= tokens.expiresAt - TOKEN_REFRESH_MARGIN_MS;

    if (needsProactiveRefresh) {
      if (!tokens.refreshToken) {
        return jsonResponse(
          { error: 'TOKEN_EXPIRED', message: 'Jeton expiré et aucun refresh_token disponible.' },
          401,
          corsHeaders
        );
      }
      try {
        tokens = await refreshGarminTokens(env, tokens);
        tokenRefreshed = true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'TOKEN_REFRESH_ERROR';
        return jsonResponse(
          { error: 'TOKEN_REFRESH_FAILED', message: `Échec du rafraîchissement Garmin (${msg}).` },
          401,
          corsHeaders
        );
      }
    }

    const apiBase = (env.GARMIN_API_BASE?.trim() || DEFAULT_API_BASE).replace(/\/+$/, '');

    const executeGarminFetch = async (activeTokens: StoredGarminTokens) => {
      let displayName = activeTokens.displayName || env.GARMIN_DISPLAY_NAME?.trim() || '';
      if (!displayName) {
        displayName = await fetchGarminDisplayName(apiBase, activeTokens.accessToken);
        const updatedWithName: StoredGarminTokens = {
          ...activeTokens,
          displayName,
          updatedAt: new Date().toISOString(),
        };
        await saveStoredTokens(env, updatedWithName);
      }
      return fetchGarminSummary(apiBase, displayName, requestedDate, activeTokens.accessToken);
    };

    try {
      let rawSummary: GarminUserSummaryRaw;
      try {
        rawSummary = await executeGarminFetch(tokens);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'GARMIN_UNAUTHORIZED' && !tokenRefreshed && tokens.refreshToken) {
          tokens = await refreshGarminTokens(env, tokens);
          tokenRefreshed = true;
          rawSummary = await executeGarminFetch(tokens);
        } else {
          throw err;
        }
      }

      const payload = normalizeGarminDailySummary(rawSummary, requestedDate, {
        tokenRefreshed,
      });

      if (env.GARMIN_TOKENS_KV) {
        await env.GARMIN_TOKENS_KV.put(cacheKey, JSON.stringify(payload), {
          expirationTtl: cacheTtlSec,
        });
      }

      return jsonResponse(payload, 200, corsHeaders, { 'X-Cache': 'MISS' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'UPSTREAM_ERROR';
      if (msg === 'GARMIN_RATE_LIMIT') {
        return jsonResponse(
          { error: 'GARMIN_RATE_LIMIT', message: 'Limite de requêtes Garmin atteinte (HTTP 429).' },
          429,
          corsHeaders
        );
      }
      if (msg === 'GARMIN_UNAUTHORIZED') {
        return jsonResponse(
          { error: 'GARMIN_UNAUTHORIZED', message: 'Session Garmin invalide ou expirée.' },
          401,
          corsHeaders
        );
      }
      return jsonResponse(
        { error: 'GARMIN_UPSTREAM_ERROR', message: `Erreur Garmin Connect (${msg}).` },
        502,
        corsHeaders
      );
    }
  }

  return jsonResponse({ error: 'NOT_FOUND', message: 'Route introuvable.' }, 404, corsHeaders);
}

export default {
  fetch: handleGarminProxyRequest,
};
