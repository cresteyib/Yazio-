import { Flame, Timer, X } from 'lucide-react';
import { useState } from 'react';
import { useYazio } from '../context/YazioContext';
import { ACTIVITIES_DB, estimateActivityCalories } from '../data/activities';
import type { ActivityDefinition } from '../types';

interface ActivityModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ActivityModal({ isOpen, onClose }: ActivityModalProps) {
  const { profile, addActivity } = useYazio();
  const [selected, setSelected] = useState<ActivityDefinition>(ACTIVITIES_DB[0]);
  const [minutes, setMinutes] = useState<number>(ACTIVITIES_DB[0].defaultMinutes);

  if (!isOpen) return null;

  const caloriesBurned = estimateActivityCalories(selected.met, profile.weightKg, minutes);

  const handleSelectActivity = (act: ActivityDefinition) => {
    setSelected(act);
    setMinutes(act.defaultMinutes);
  };

  const handleAdd = () => {
    addActivity({
      activityId: selected.id,
      name: selected.name,
      emoji: selected.emoji,
      durationMin: Math.max(1, minutes),
      caloriesBurned,
      met: selected.met,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 animate-sheet-up"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold tracking-tight">Ajouter une activité physique</h3>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Les calories brûlées s’ajoutent automatiquement à votre objectif du jour
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Grille des sports */}
        <div className="grid grid-cols-2 gap-2.5 mb-5">
          {ACTIVITIES_DB.map((act) => {
            const active = selected.id === act.id;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => handleSelectActivity(act)}
                className="flex items-center gap-2.5 p-3 rounded-2xl text-left transition-all"
                style={{
                  backgroundColor: active ? 'var(--accent-emerald-soft)' : 'var(--bg-elevated)',
                  border: active ? '1.5px solid var(--accent-emerald)' : '1px solid var(--border-subtle)',
                }}
              >
                <span className="text-2xl">{act.emoji}</span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold leading-tight">{act.name}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {act.category} · MET {act.met}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Durée */}
        <div className="p-4 rounded-2xl yazio-elevated mb-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
              <Timer className="w-4 h-4" /> Durée de la séance
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={360}
                value={minutes}
                onChange={(e) => setMinutes(Math.max(1, Number(e.target.value) || 0))}
                className="w-16 text-right font-bold text-base rounded-lg px-2 py-1 tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
              />
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                min
              </span>
            </div>
          </div>

          <div className="flex gap-2">
            {[15, 30, 45, 60, 90].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMinutes(m)}
                className="flex-1 py-1.5 rounded-xl text-xs font-semibold tabular-nums transition-all"
                style={{
                  backgroundColor: minutes === m ? 'var(--accent-blue)' : 'var(--bg-card)',
                  color: minutes === m ? '#FFFFFF' : 'var(--text-secondary)',
                }}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>

        {/* Résumé brûlé */}
        <div
          className="flex items-center justify-between p-4 rounded-2xl mb-5"
          style={{ backgroundColor: 'var(--accent-amber-soft)' }}
        >
          <div className="flex items-center gap-2.5">
            <Flame className="w-5 h-5" style={{ color: 'var(--accent-amber)' }} />
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Dépense estimée ({profile.weightKg.toFixed(1)} kg)
              </div>
              <div className="text-sm font-bold">{selected.name}</div>
            </div>
          </div>
          <div className="text-xl font-extrabold tabular-nums" style={{ color: 'var(--accent-amber)' }}>
            +{caloriesBurned} kcal
          </div>
        </div>

        <button
          type="button"
          onClick={handleAdd}
          className="w-full py-3.5 rounded-2xl font-bold text-sm text-white transition-transform active:scale-[0.99]"
          style={{ backgroundColor: 'var(--accent-emerald)' }}
        >
          Enregistrer l’activité (+{caloriesBurned} kcal brûlées)
        </button>
      </div>
    </div>
  );
}
