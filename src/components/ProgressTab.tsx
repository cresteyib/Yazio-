import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Scale, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import { calculateBmi, parseDateKey, toDateKey } from '../utils/nutrition';
import { AnimatedNumber } from './AppleMotion';

export function ProgressTab() {
  const { profile, weightHistory, addWeightEntry, removeWeightEntry } = useYazio();
  const [newWeight, setNewWeight] = useState(() => String(profile.weightKg));
  const [newDate, setNewDate] = useState(() => toDateKey());
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);

  const sorted = useMemo(
    () => [...weightHistory].sort((a, b) => a.date.localeCompare(b.date)),
    [weightHistory]
  );

  const firstWeight = sorted[0]?.weightKg ?? profile.weightKg;
  const currentWeight = sorted[sorted.length - 1]?.weightKg ?? profile.weightKg;
  const totalDelta = Math.round((currentWeight - firstWeight) * 10) / 10;
  const toGoal = Math.round((currentWeight - profile.targetWeightKg) * 10) / 10;
  const bmi = calculateBmi(currentWeight, profile.heightCm);

  // Dimensions SVG de la courbe
  const width = 340;
  const height = 175;
  const padL = 34;
  const padR = 16;
  const padT = 18;
  const padB = 26;

  const allValues = [...sorted.map((w) => w.weightKg), profile.targetWeightKg];
  const minVal = Math.floor((Math.min(...allValues) - 1) * 2) / 2;
  const maxVal = Math.ceil((Math.max(...allValues) + 1) * 2) / 2;
  const valRange = Math.max(1, maxVal - minVal);

  const chartPoints = sorted.map((entry, idx) => {
    const x =
      sorted.length === 1
        ? padL + (width - padL - padR) / 2
        : padL + (idx / (sorted.length - 1)) * (width - padL - padR);
    const y = padT + (1 - (entry.weightKg - minVal) / valRange) * (height - padT - padB);
    return { ...entry, x, y };
  });

  const targetY = padT + (1 - (profile.targetWeightKg - minVal) / valRange) * (height - padT - padB);

  const polylinePoints = chartPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    chartPoints.length > 0
      ? `M ${chartPoints[0].x.toFixed(1)} ${(height - padB).toFixed(1)} ` +
        chartPoints.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') +
        ` L ${chartPoints[chartPoints.length - 1].x.toFixed(1)} ${(height - padB).toFixed(1)} Z`
      : '';

  const activePoint =
    chartPoints.find((p) => p.id === selectedPointId) ?? chartPoints[chartPoints.length - 1];

  const handleAddWeight = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(newWeight.replace(',', '.'));
    if (Number.isNaN(parsed) || parsed < 30 || parsed > 250) return;
    addWeightEntry(parsed, newDate);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Cartes récapitulatives */}
      <section className="grid grid-cols-3 gap-2.5">
        <div className="yazio-card p-3.5 text-center">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Poids actuel
          </div>
          <div className="text-lg font-extrabold tabular-nums mt-0.5">
            <AnimatedNumber value={currentWeight} decimals={1} /> kg
          </div>
          <div className="text-[10px] mt-0.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            Obj. {profile.targetWeightKg.toFixed(1)} kg
          </div>
        </div>

        <div className="yazio-card p-3.5 text-center">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Évolution totale
          </div>
          <div
            className="text-lg font-extrabold tabular-nums mt-0.5 flex items-center justify-center gap-1"
            style={{ color: totalDelta <= 0 ? 'var(--accent-emerald)' : 'var(--accent-amber)' }}
          >
            {totalDelta <= 0 ? <TrendingDown className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
            {totalDelta > 0 ? `+${totalDelta.toFixed(1)}` : totalDelta.toFixed(1)} kg
          </div>
          <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Depuis le début
          </div>
        </div>

        <div className="yazio-card p-3.5 text-center">
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            IMC
          </div>
          <div className="text-lg font-extrabold tabular-nums mt-0.5" style={{ color: 'var(--accent-blue)' }}>
            <AnimatedNumber value={bmi.value} decimals={1} />
          </div>
          <div className="text-[10px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
            {toGoal === 0 ? 'Objectif atteint' : `${toGoal > 0 ? '-' : '+'}${Math.abs(toGoal).toFixed(1)} kg rest.`}
          </div>
        </div>
      </section>

      {/* Courbe SVG interactive */}
      <section className="yazio-card p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-base font-bold">Courbe d’évolution du poids</h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Touchez un point pour voir le détail
            </p>
          </div>
          {activePoint && (
            <div
              className="px-2.5 py-1 rounded-xl text-xs font-bold tabular-nums"
              style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
            >
              {new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(
                parseDateKey(activePoint.date)
              )}{' '}
              · {activePoint.weightKg.toFixed(1)} kg
            </div>
          )}
        </div>

        <div className="w-full overflow-hidden">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
            <defs>
              <linearGradient id="weightAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00FF88" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#00FF88" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Lignes horizontales de grille */}
            {[0, 0.5, 1].map((t) => {
              const y = padT + t * (height - padT - padB);
              const label = (maxVal - t * valRange).toFixed(1);
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={width - padR}
                    y2={y}
                    stroke="var(--border-color)"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="9"
                    fill="var(--text-muted)"
                    className="tabular-nums"
                  >
                    {label}
                  </text>
                </g>
              );
            })}

            {/* Ligne objectif */}
            <line
              x1={padL}
              y1={targetY}
              x2={width - padR}
              y2={targetY}
              stroke="var(--accent-blue)"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />
            <text x={width - padR} y={targetY - 4} textAnchor="end" fontSize="9" fill="var(--accent-blue)">
              Obj. {profile.targetWeightKg} kg
            </text>

            {/* Aire dégradée */}
            {areaPath && <path d={areaPath} fill="url(#weightAreaGrad)" />}

            {/* Ligne */}
            {chartPoints.length > 1 && (
              <polyline
                fill="none"
                stroke="var(--accent-emerald)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polylinePoints}
                style={{ filter: 'drop-shadow(0 0 6px rgba(0, 255, 136, 0.48))' }}
              />
            )}

            {/* Points interactifs */}
            {chartPoints.map((pt) => {
              const isSelected = activePoint?.id === pt.id;
              return (
                <g key={pt.id} onClick={() => setSelectedPointId(pt.id)} className="cursor-pointer">
                  <circle cx={pt.x} cy={pt.y} r="14" fill="transparent" />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 5.5 : 4}
                    fill={isSelected ? 'var(--accent-emerald)' : 'var(--bg-card)'}
                    stroke="var(--accent-emerald)"
                    strokeWidth="2.5"
                  />
                  <text
                    x={pt.x}
                    y={height - 6}
                    textAnchor="middle"
                    fontSize="9"
                    fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                  >
                    {new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit' }).format(
                      parseDateKey(pt.date)
                    )}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Formulaire nouvelle pesée */}
      <section className="yazio-card p-4">
        <div className="flex items-center gap-2 mb-3">
          <Scale className="w-4 h-4" style={{ color: 'var(--accent-emerald)' }} />
          <h3 className="text-sm font-bold">Ajouter une nouvelle pesée</h3>
        </div>

        <form onSubmit={handleAddWeight} className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-semibold block mb-1" style={{ color: 'var(--text-muted)' }}>
                Poids (kg)
              </label>
              <input
                type="text"
                autoComplete="off"
                value={newWeight}
                onChange={(e) => {
                  const clean = e.target.value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
                  const dotIdx = clean.indexOf('.');
                  setNewWeight(dotIdx === -1 ? clean : clean.slice(0, dotIdx + 1) + clean.slice(dotIdx + 1).replace(/\./g, ''));
                }}
                placeholder="64.2"
                className="w-full px-3 py-2.5 rounded-xl text-sm font-bold tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold block mb-1" style={{ color: 'var(--text-muted)' }}>
                Date
              </label>
              <input
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl text-xs font-semibold tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full h-[42px] px-4 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-transform active:scale-[0.99]"
            style={{ backgroundColor: 'var(--accent-emerald)' }}
          >
            <Plus className="w-4 h-4" /> Enregistrer la pesée
          </button>
        </form>
      </section>

      {/* Historique des pesées */}
      <section className="yazio-card p-4">
        <h3 className="text-sm font-bold mb-3">Historique des pesées</h3>
        <div className="space-y-2">
          <AnimatePresence initial={false}>
            {[...sorted].reverse().map((item, idx, arr) => {
              const prev = arr[idx + 1];
              const diff = prev ? Math.round((item.weightKg - prev.weightKg) * 10) / 10 : 0;
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -16, scale: 0.96, transition: { duration: 0.2 } }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  className="flex items-center justify-between p-2.5 rounded-xl yazio-elevated text-xs"
                >
                  <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {new Intl.DateTimeFormat('fr-FR', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'long',
                    }).format(parseDateKey(item.date))}
                  </span>
                  <div className="flex items-center gap-2.5">
                    {prev && diff !== 0 && (
                      <span
                        className="text-[11px] font-semibold tabular-nums"
                        style={{ color: diff < 0 ? 'var(--accent-emerald)' : 'var(--accent-amber)' }}
                      >
                        {diff > 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1)} kg
                      </span>
                    )}
                    <span className="font-extrabold tabular-nums">{item.weightKg.toFixed(1)} kg</span>
                    {sorted.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeWeightEntry(item.id)}
                        aria-label="Supprimer cette pesée"
                        className="p-1 rounded-md"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </section>
    </div>
  );
}
