# Proxy Cloudflare Workers — Garmin Connect

Ce Worker récupère votre bilan énergétique quotidien depuis l'API personnelle Garmin Connect (`usersummary-service/usersummary/daily`), gère automatiquement le **rafraîchissement du jeton OAuth2** (proactif avant expiration + réactif sur `401`) et expose les données en JSON avec **CORS** strictement configuré pour `https://cresteyib.github.io`.

## Données retournées (`GET /api/garmin/daily?date=YYYY-MM-DD`)

```json
{
  "date": "2026-12-19",
  "bmrCalories": 1720,
  "activeCalories": 540,
  "projectedFullDayBmr": 1720,
  "totalBurnedCalories": 2260,
  "projectedTotalCalories": 2260,
  "garminTotalCalories": 2260,
  "steps": 8650,
  "stepsGoal": 10000,
  "hasData": true,
  "syncedAt": "2026-12-19T18:00:00.000Z",
  "tokenRefreshed": false,
  "source": "garmin-connect"
}
```

Ajoutez `&refresh=1` pour ignorer le cache KV (TTL par défaut : `180 s`).

## Déploiement sur Cloudflare (5 minutes)

```bash
cd workers/garmin-proxy

# 1. Connexion à votre compte Cloudflare
npx wrangler login

# 2. Créer l'espace KV pour persister les jetons rafraîchis (et le cache court)
npx wrangler kv namespace create GARMIN_TOKENS_KV
# -> Reportez l'id affiché dans wrangler.toml (décommentez [[kv_namespaces]])

# 3. Enregistrer les secrets (jamais dans le code source)
npx wrangler secret put GARMIN_REFRESH_TOKEN
# (Optionnel mais recommandé pour sécuriser le Worker public)
npx wrangler secret put PROXY_API_KEY

# Optionnel : si vous connaissez déjà votre displayName / GUID Garmin
# npx wrangler secret put GARMIN_DISPLAY_NAME

# 4. Déployer le Worker
npx wrangler deploy
```

Une fois déployé, copiez l'URL `https://yazio-garmin-proxy.<votre-compte>.workers.dev` (et votre `PROXY_API_KEY` éventuelle) dans l'application YAZIO → **Profil → Garmin Connect**.

## Amorçage initial via `serviceTicketId` (alternative au refresh token)

Si vous démarrez sans `GARMIN_REFRESH_TOKEN`, le Worker expose aussi :

```bash
curl -X POST "https://yazio-garmin-proxy.<votre-compte>.workers.dev/api/garmin/bootstrap" \
  -H "Content-Type: application/json" \
  -H "X-Proxy-Key: <VOTRE_PROXY_API_KEY>" \
  -d '{"serviceTicketId": "ST-XXXXXXXX-xxxxxxxxxxxxxxxxxxxx-sso"}'
```

Le Worker échange immédiatement le ticket auprès de `diauth.garmin.com` (flux DI OAuth2) et sauvegarde `accessToken` + `refreshToken` dans KV pour les rafraîchissements automatiques futurs.

## Vérification rapide

```bash
curl "https://yazio-garmin-proxy.<votre-compte>.workers.dev/health"
```
