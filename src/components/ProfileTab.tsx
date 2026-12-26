import {
  Activity,
  Calculator,
  Loader2,
  Moon,
  RefreshCw,
  Share,
  Smartphone,
  Sun,
  Trash2,
  User,
  Wifi,
} from 'lucide-react';
import { useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { ActivityLevel, Gender, WeightGoal } from '../types';
import {
  buildSimulatedGarminEnergy,
  testGarminWorkerHealth,
} from '../utils/garminSync';
import { ACTIVITY_MULTIPLIERS, calculateNutritionGoals, GOAL_ADJUSTMENTS } from '../utils/nutrition';

type NumericFieldKey = 'age' | 'heightCm' | 'weightKg' | 'targetWeightKg';

const FIELD_LIMITS: Record<NumericFieldKey, { min: number; max: number; decimals: number }> = {
  age: { min: 14, max: 99, decimals: 0 },
  heightCm: { min: 120, max: 230, decimals: 0 },
  weightKg: { min: 35, max: 220, decimals: 1 },
  targetWeightKg: { min: 35, max: 220, decimals: 1 },
};

function sanitizeTextNumeric(raw: string, allowDecimal: boolean): string {
  if (!allowDecimal) {
    return raw.replace(/[^0-9]/g, '');
  }
  const normalized = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dotIdx = normalized.indexOf('.');
  if (dotIdx === -1) return normalized;
  return normalized.slice(0, dotIdx + 1) + normalized.slice(dotIdx + 1).replace(/\./g, '');
}

export function ProfileTab() {
  const {
    theme,
    setTheme,
    selectedDate,
    profile,
    updateProfile,
    goals,
    customMacros,
    garminConfig,
    updateGarminConfig,
    garminEnergyForSelectedDate,
    garminSyncing,
    garminError,
    syncGarminForDate,
    applyGarminEnergy,
    clearGarminEnergyForDate,
    showToast,
  } = useYazio();
  const [drafts, setDrafts] = useState<Partial<Record<NumericFieldKey, string>>>({});
  const [refreshingCache, setRefreshingCache] = useState(false);
  const [testingWorker, setTestingWorker] = useState(false);
  const [workerTestResult, setWorkerTestResult] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const autoGoals = calculateNutritionGoals(profile);

  const handleNumericChange = (key: NumericFieldKey, raw: string) => {
    const { min, max, decimals } = FIELD_LIMITS[key];
    const clean = sanitizeTextNumeric(raw, decimals > 0);
    setDrafts((prev) => ({ ...prev, [key]: clean }));

    if (clean === '' || clean === '.') return;
    const parsed = parseFloat(clean);
    if (Number.isNaN(parsed)) return;

    if (parsed >= min && parsed <= max) {
      const value =
        decimals === 0 ? Math.round(parsed) : Math.round(parsed * 10) / 10;
      updateProfile({ [key]: value });
    }
  };

  const handleNumericBlur = (key: NumericFieldKey) => {
    const raw = drafts[key];
    if (raw !== undefined) {
      const { min, max, decimals } = FIELD_LIMITS[key];
      const parsed = parseFloat(raw);
      if (!Number.isNaN(parsed)) {
        const clamped = Math.max(min, Math.min(max, parsed));
        const value =
          decimals === 0 ? Math.round(clamped) : Math.round(clamped * 10) / 10;
        updateProfile({ [key]: value });
      }
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const fieldValue = (key: NumericFieldKey) => drafts[key] ?? String(profile[key]);

  return (
    <div className="space-y-4 pb-6">
      {/* Carte identité & objectif calculé */}
      <section className="yazio-card p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
          >
            <User className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <input
              type="text"
              value={profile.name}
              onChange={(e) => updateProfile({ name: e.target.value })}
              aria-label="Prénom"
              className="font-bold text-base bg-transparent outline-none w-full"
            />
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {GOAL_ADJUSTMENTS[profile.goal].label} · {goals.calories} kcal / jour
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Métabolisme
          </div>
          <div className="text-sm font-extrabold tabular-nums" style={{ color: 'var(--accent-emerald)' }}>
            {goals.bmr} kcal
          </div>
        </div>
      </section>

      {/* Sélecteur de thème */}
      <section className="yazio-card p-4">
        <h2 className="text-sm font-bold mb-3">Apparence & Thème</h2>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className="p-3.5 rounded-2xl text-left transition-all"
            style={{
              backgroundColor: theme === 'dark' ? 'var(--accent-emerald-soft)' : 'var(--bg-elevated)',
              border: theme === 'dark' ? '1.5px solid var(--accent-emerald)' : '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2 mb-1">
              <Moon className="w-4 h-4" style={{ color: 'var(--accent-emerald)' }} />
              <span className="text-xs font-bold">Sombre Moderne</span>
            </div>
            <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              Fond #0F131A · OLED doux
            </p>
          </button>

          <button
            type="button"
            onClick={() => setTheme('light')}
            className="p-3.5 rounded-2xl text-left transition-all"
            style={{
              backgroundColor: theme === 'light' ? 'var(--accent-emerald-soft)' : 'var(--bg-elevated)',
              border: theme === 'light' ? '1.5px solid var(--accent-emerald)' : '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2 mb-1">
              <Sun className="w-4 h-4" style={{ color: 'var(--accent-amber)' }} />
              <span className="text-xs font-bold">Mode Clair</span>
            </div>
            <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              Classique lumineux
            </p>
          </button>
        </div>
      </section>

      {/* Calculateur Mifflin-St Jeor avec champs texte standards */}
      <section className="yazio-card p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4" style={{ color: 'var(--accent-blue)' }} />
            <h2 className="text-sm font-bold">Calculateur Mifflin-St Jeor</h2>
          </div>
          <span
            className="text-[10px] font-bold px-2 py-0.5 rounded-full"
            style={{ backgroundColor: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
          >
            Synchro Journal
          </span>
        </div>

        {/* Sexe */}
        <div>
          <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Sexe biologique
          </label>
          <div className="grid grid-cols-2 gap-2">
            {([
              { id: 'female', label: 'Femme' },
              { id: 'male', label: 'Homme' },
            ] as Array<{ id: Gender; label: string }>).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => updateProfile({ gender: g.id })}
                className="py-2.5 rounded-xl text-xs font-bold transition-all"
                style={{
                  backgroundColor: profile.gender === g.id ? 'var(--accent-emerald)' : 'var(--bg-elevated)',
                  color: profile.gender === g.id ? '#FFFFFF' : 'var(--text-secondary)',
                }}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        {/* Âge / Taille / Poids / Cible : champs texte standards sans bugs de clavier */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="profile-age" className="text-xs font-semibold block mb-1" style={{ color: 'var(--text-secondary)' }}>
              Âge (ans)
            </label>
            <div
              className="flex items-center px-3 py-2.5 rounded-xl"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            >
              <input
                id="profile-age"
                type="text"
                autoComplete="off"
                value={fieldValue('age')}
                onChange={(e) => handleNumericChange('age', e.target.value)}
                onBlur={() => handleNumericBlur('age')}
                placeholder="29"
                className="w-full text-sm font-bold tabular-nums bg-transparent outline-none"
              />
              <span className="text-[11px] font-semibold shrink-0 ml-1" style={{ color: 'var(--text-muted)' }}>
                ans
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="profile-height" className="text-xs font-semibold block mb-1" style={{ color: 'var(--text-secondary)' }}>
              Taille (cm)
            </label>
            <div
              className="flex items-center px-3 py-2.5 rounded-xl"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            >
              <input
                id="profile-height"
                type="text"
                autoComplete="off"
                value={fieldValue('heightCm')}
                onChange={(e) => handleNumericChange('heightCm', e.target.value)}
                onBlur={() => handleNumericBlur('heightCm')}
                placeholder="168"
                className="w-full text-sm font-bold tabular-nums bg-transparent outline-none"
              />
              <span className="text-[11px] font-semibold shrink-0 ml-1" style={{ color: 'var(--text-muted)' }}>
                cm
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="profile-weight" className="text-xs font-semibold block mb-1" style={{ color: 'var(--text-secondary)' }}>
              Poids actuel (kg)
            </label>
            <div
              className="flex items-center px-3 py-2.5 rounded-xl"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            >
              <input
                id="profile-weight"
                type="text"
                autoComplete="off"
                value={fieldValue('weightKg')}
                onChange={(e) => handleNumericChange('weightKg', e.target.value)}
                onBlur={() => handleNumericBlur('weightKg')}
                placeholder="64.2"
                className="w-full text-sm font-bold tabular-nums bg-transparent outline-none"
              />
              <span className="text-[11px] font-semibold shrink-0 ml-1" style={{ color: 'var(--text-muted)' }}>
                kg
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="profile-target-weight" className="text-xs font-semibold block mb-1" style={{ color: 'var(--text-secondary)' }}>
              Poids cible (kg)
            </label>
            <div
              className="flex items-center px-3 py-2.5 rounded-xl"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            >
              <input
                id="profile-target-weight"
                type="text"
                autoComplete="off"
                value={fieldValue('targetWeightKg')}
                onChange={(e) => handleNumericChange('targetWeightKg', e.target.value)}
                onBlur={() => handleNumericBlur('targetWeightKg')}
                placeholder="60.0"
                className="w-full text-sm font-bold tabular-nums bg-transparent outline-none"
              />
              <span className="text-[11px] font-semibold shrink-0 ml-1" style={{ color: 'var(--text-muted)' }}>
                kg
              </span>
            </div>
          </div>
        </div>

        {/* Niveau d'activité */}
        <div>
          <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Niveau d’activité physique
          </label>
          <select
            value={profile.activityLevel}
            onChange={(e) => updateProfile({ activityLevel: e.target.value as ActivityLevel })}
            className="w-full px-3 py-2.5 rounded-xl text-xs font-semibold outline-none"
            style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
          >
            {(Object.keys(ACTIVITY_MULTIPLIERS) as ActivityLevel[]).map((lvl) => (
              <option key={lvl} value={lvl}>
                {ACTIVITY_MULTIPLIERS[lvl].label} — {ACTIVITY_MULTIPLIERS[lvl].desc}
              </option>
            ))}
          </select>
        </div>

        {/* Objectif */}
        <div>
          <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Votre objectif
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(['lose', 'maintain', 'gain'] as WeightGoal[]).map((g) => {
              const active = profile.goal === g;
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => updateProfile({ goal: g })}
                  className="py-2.5 px-2 rounded-xl text-[11px] font-bold transition-all text-center"
                  style={{
                    backgroundColor: active ? 'var(--accent-blue)' : 'var(--bg-elevated)',
                    color: active ? '#FFFFFF' : 'var(--text-secondary)',
                  }}
                >
                  {GOAL_ADJUSTMENTS[g].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Objectif hydratation */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Objectif eau quotidien
            </label>
            <span className="text-xs font-bold tabular-nums" style={{ color: 'var(--accent-blue)' }}>
              {profile.waterGoalLiters.toFixed(2).replace('.', ',')} L
            </span>
          </div>
          <input
            type="range"
            min={1.25}
            max={3.5}
            step={0.25}
            value={profile.waterGoalLiters}
            onChange={(e) => updateProfile({ waterGoalLiters: parseFloat(e.target.value) })}
            className="w-full accent-blue-500"
          />
        </div>

        {/* Résultat instantané Mifflin-St Jeor */}
        <div className="p-3.5 rounded-2xl yazio-elevated space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--text-secondary)' }}>Dépense de maintien (TDEE)</span>
            <span className="font-bold tabular-nums">{autoGoals.tdee} kcal / j</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="font-bold">
              {customMacros.enabled ? 'Objectif personnalisé actif' : 'Objectif Journal appliqué'}
            </span>
            <span className="font-extrabold text-base tabular-nums" style={{ color: 'var(--accent-emerald)' }}>
              {goals.calories} kcal / j
            </span>
          </div>
          {customMacros.enabled && (
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Estimation Mifflin-St Jeor : {autoGoals.calories} kcal / j (modifié dans l’onglet Nutrition)
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t text-center text-xs tabular-nums" style={{ borderColor: 'var(--border-subtle)' }}>
            <div>
              <div style={{ color: 'var(--text-muted)' }}>Glucides</div>
              <div className="font-bold" style={{ color: 'var(--accent-blue)' }}>
                {goals.carbs} g
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)' }}>Protéines</div>
              <div className="font-bold" style={{ color: 'var(--accent-emerald)' }}>
                {goals.protein} g
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--text-muted)' }}>Lipides</div>
              <div className="font-bold" style={{ color: 'var(--accent-amber)' }}>
                {goals.fat} g
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Garmin Connect · Objectif calorique dynamique via Cloudflare Worker */}
      <section className="yazio-card p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: garminConfig.enabled
                  ? 'var(--accent-emerald-soft)'
                  : 'var(--accent-blue-soft)',
                color: garminConfig.enabled ? 'var(--accent-emerald)' : 'var(--accent-blue)',
              }}
            >
              <Activity className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold leading-tight">Garmin Connect · Objectif dynamique</h2>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                Proxy Cloudflare Workers (BMR + actives)
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={garminConfig.enabled}
            aria-label="Activer la synchronisation Garmin Connect"
            onClick={() => updateGarminConfig({ enabled: !garminConfig.enabled })}
            className="w-11 h-6 rounded-full p-0.5 transition-colors shrink-0"
            style={{
              backgroundColor: garminConfig.enabled ? 'var(--accent-emerald)' : 'var(--ring-track)',
            }}
          >
            <div
              className="w-5 h-5 rounded-full bg-white shadow transition-transform"
              style={{
                transform: garminConfig.enabled ? 'translateX(20px)' : 'translateX(0px)',
              }}
            />
          </button>
        </div>

        {/* URL Worker + Clé proxy optionnelle */}
        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="garmin-worker-url"
              className="text-xs font-semibold block mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              URL du Worker Cloudflare
            </label>
            <input
              id="garmin-worker-url"
              type="text"
              autoComplete="off"
              value={garminConfig.workerUrl}
              onChange={(e) => {
                setWorkerTestResult(null);
                updateGarminConfig({ workerUrl: e.target.value });
              }}
              placeholder="https://yazio-garmin-proxy.<compte>.workers.dev"
              className="w-full px-3 py-2 rounded-xl text-xs font-medium outline-none"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            />
          </div>

          <div>
            <label
              htmlFor="garmin-proxy-key"
              className="text-xs font-semibold block mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              Clé proxy X-Proxy-Key (optionnelle)
            </label>
            <input
              id="garmin-proxy-key"
              type="password"
              autoComplete="off"
              value={garminConfig.proxyApiKey}
              onChange={(e) => {
                setWorkerTestResult(null);
                updateGarminConfig({ proxyApiKey: e.target.value });
              }}
              placeholder="Secret PROXY_API_KEY si configuré"
              className="w-full px-3 py-2 rounded-xl text-xs font-medium outline-none"
              style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
            />
          </div>
        </div>

        {/* Options de calcul */}
        <div className="space-y-2 text-xs">
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span style={{ color: 'var(--text-secondary)' }}>
              Appliquer l’ajustement objectif ({GOAL_ADJUSTMENTS[profile.goal].kcalDelta > 0 ? '+' : ''}
              {GOAL_ADJUSTMENTS[profile.goal].kcalDelta} kcal)
            </span>
            <input
              type="checkbox"
              checked={garminConfig.applyGoalAdjustment}
              onChange={(e) => updateGarminConfig({ applyGoalAdjustment: e.target.checked })}
              className="accent-emerald-500 w-4 h-4"
            />
          </label>

          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span style={{ color: 'var(--text-secondary)' }}>
              Projeter le BMR sur 24h en cours de journée
            </span>
            <input
              type="checkbox"
              checked={garminConfig.useProjectedFullDayBmr}
              onChange={(e) => updateGarminConfig({ useProjectedFullDayBmr: e.target.checked })}
              className="accent-emerald-500 w-4 h-4"
            />
          </label>

          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span style={{ color: 'var(--text-secondary)' }}>
              Synchronisation auto à l’ouverture
            </span>
            <input
              type="checkbox"
              checked={garminConfig.autoSyncOnLoad}
              onChange={(e) => updateGarminConfig({ autoSyncOnLoad: e.target.checked })}
              className="accent-emerald-500 w-4 h-4"
            />
          </label>
        </div>

        {/* Boutons d'action */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={garminSyncing}
            onClick={() => void syncGarminForDate(selectedDate, { forceRefresh: true })}
            className="py-2.5 px-3 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-transform active:scale-95 disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent-emerald)' }}
          >
            {garminSyncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{garminSyncing ? 'Synchro...' : 'Synchroniser'}</span>
          </button>

          <button
            type="button"
            disabled={testingWorker}
            onClick={() => {
              setTestingWorker(true);
              setWorkerTestResult(null);
              void testGarminWorkerHealth(garminConfig)
                .then((res) => setWorkerTestResult(res))
                .finally(() => setTestingWorker(false));
            }}
            className="py-2.5 px-3 rounded-xl text-xs font-bold yazio-elevated flex items-center justify-center gap-1.5 transition-transform active:scale-95 disabled:opacity-50"
            style={{ color: 'var(--accent-blue)', border: '1px solid var(--border-subtle)' }}
          >
            {testingWorker ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wifi className="w-3.5 h-3.5" />
            )}
            <span>Tester le Worker</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const simulated = buildSimulatedGarminEnergy(profile, selectedDate);
              applyGarminEnergy(simulated);
              updateGarminConfig({ enabled: true });
              showToast(
                `Bilan Garmin simulé : ${simulated.bmrCalories} + ${simulated.activeCalories} = ${simulated.totalBurnedCalories} kcal`
              );
            }}
            className="flex-1 py-2 px-3 rounded-xl text-[11px] font-bold yazio-elevated transition-transform active:scale-[0.99]"
            style={{ color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}
          >
            Simuler un bilan Garmin (test)
          </button>

          {garminEnergyForSelectedDate && (
            <button
              type="button"
              onClick={() => {
                clearGarminEnergyForDate(selectedDate);
                showToast('Bilan Garmin retiré pour ce jour');
              }}
              aria-label="Effacer le bilan Garmin du jour"
              className="py-2 px-3 rounded-xl text-[11px] font-bold yazio-elevated flex items-center gap-1"
              style={{ color: 'var(--accent-danger)', border: '1px solid var(--border-subtle)' }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Effacer
            </button>
          )}
        </div>

        {workerTestResult && (
          <div
            className="p-2.5 rounded-xl text-[11px] font-semibold"
            style={{
              backgroundColor: workerTestResult.ok
                ? 'var(--accent-emerald-soft)'
                : 'var(--accent-danger-soft)',
              color: workerTestResult.ok ? 'var(--accent-emerald)' : 'var(--accent-danger)',
            }}
          >
            {workerTestResult.message}
          </div>
        )}

        {garminError && (
          <div
            className="p-2.5 rounded-xl text-[11px] font-semibold"
            style={{ backgroundColor: 'var(--accent-danger-soft)', color: 'var(--accent-danger)' }}
          >
            {garminError}
          </div>
        )}

        {/* Détail dynamique du bilan du jour */}
        {garminEnergyForSelectedDate && (
          <div className="p-3 rounded-2xl yazio-elevated space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between text-[11px]">
              <span style={{ color: 'var(--text-secondary)' }}>Métabolisme de base (BMR)</span>
              <span className="font-bold">
                {goals.garminBmrUsed ?? garminEnergyForSelectedDate.bmrCalories} kcal
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span style={{ color: 'var(--text-secondary)' }}>+ Dépense active</span>
              <span className="font-bold" style={{ color: 'var(--accent-amber)' }}>
                +{garminEnergyForSelectedDate.activeCalories} kcal
              </span>
            </div>
            <div
              className="flex items-center justify-between text-xs pt-1.5 border-t"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span className="font-semibold">Dépense totale du jour</span>
              <span className="font-extrabold">
                {(goals.garminBmrUsed ?? garminEnergyForSelectedDate.bmrCalories) +
                  garminEnergyForSelectedDate.activeCalories}{' '}
                kcal
              </span>
            </div>
            {garminConfig.applyGoalAdjustment && GOAL_ADJUSTMENTS[profile.goal].kcalDelta !== 0 && (
              <div className="flex items-center justify-between text-[11px]">
                <span style={{ color: 'var(--text-secondary)' }}>
                  Ajustement ({GOAL_ADJUSTMENTS[profile.goal].label})
                </span>
                <span className="font-bold">
                  {GOAL_ADJUSTMENTS[profile.goal].kcalDelta > 0 ? '+' : ''}
                  {GOAL_ADJUSTMENTS[profile.goal].kcalDelta} kcal
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm pt-1">
              <span className="font-bold">
                Objectif du jour {garminConfig.enabled ? 'appliqué' : '(désactivé)'}
              </span>
              <span className="font-extrabold" style={{ color: 'var(--accent-emerald)' }}>
                {goals.calories} kcal
              </span>
            </div>
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              Source : {garminEnergyForSelectedDate.source === 'simulation' ? 'Simulation locale' : 'Garmin Connect API'}
              {garminEnergyForSelectedDate.steps
                ? ` · ${garminEnergyForSelectedDate.steps.toLocaleString('fr-FR')} pas`
                : ''}
              {' · '}Synchro {new Date(garminEnergyForSelectedDate.syncedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
        )}

        <details className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <summary className="cursor-pointer font-semibold">
            Déployer le proxy Cloudflare Workers (dossier workers/garmin-proxy/)
          </summary>
          <pre
            className="mt-2 p-2.5 rounded-xl text-[10px] overflow-x-auto leading-relaxed"
            style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
          >
{`cd workers/garmin-proxy
npx wrangler login
npx wrangler kv namespace create GARMIN_TOKENS_KV
npx wrangler secret put GARMIN_REFRESH_TOKEN
npx wrangler secret put PROXY_API_KEY
npx wrangler deploy`}
          </pre>
        </details>
      </section>

      {/* Guide installation PWA iPhone */}
      <section className="yazio-card p-4">
        <div className="flex items-start gap-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
          >
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-xs font-bold">Installer M-Track en plein écran sur iPhone</h3>
            <p className="text-[11px] leading-relaxed mt-1" style={{ color: 'var(--text-secondary)' }}>
              Dans Safari iOS, touchez l’icône{' '}
              <span className="inline-flex items-center font-semibold">
                Partager <Share className="w-3 h-3 mx-0.5" />
              </span>{' '}
              puis <strong>« Sur l’écran d’accueil »</strong> pour lancer l’application sans barre de navigation.
            </p>
          </div>
        </div>
      </section>

      {/* Version & Mise à jour PWA */}
      <section className="yazio-card p-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold">Version & Mise à jour</h3>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Version 2.6 · M-Track · Nutrition, Dictée vocale & Calendrier
          </p>
        </div>
        <button
          type="button"
          disabled={refreshingCache}
          onClick={() => {
            setRefreshingCache(true);
            const clearAndReload = async () => {
              try {
                if ('caches' in window) {
                  const keys = await caches.keys();
                  await Promise.all(keys.map((k) => caches.delete(k)));
                }
                if ('serviceWorker' in navigator) {
                  const regs = await navigator.serviceWorker.getRegistrations();
                  await Promise.all(regs.map((r) => r.unregister()));
                }
              } finally {
                window.location.reload();
              }
            };
            void clearAndReload();
          }}
          className="px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 yazio-elevated shrink-0 transition-transform active:scale-95 disabled:opacity-50"
          style={{ color: 'var(--accent-blue)' }}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshingCache ? 'animate-spin' : ''}`} />
          <span>{refreshingCache ? 'Actualisation...' : 'Forcer la mise à jour'}</span>
        </button>
      </section>
    </div>
  );
}
