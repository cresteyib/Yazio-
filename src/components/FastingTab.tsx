import { Clock, FastForward, Flame, History, Play, ShieldCheck, Sparkles, Square, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { FastingProtocol, FastingProtocolId } from '../types';

const PROTOCOLS: FastingProtocol[] = [
  { id: '16:8', label: '16:8', fastHours: 16, eatHours: 8, tagline: 'Classique YAZIO', difficulty: 'Équilibré' },
  { id: '18:6', label: '18:6', fastHours: 18, eatHours: 6, tagline: 'Brûlage avancé', difficulty: 'Intermédiaire' },
  { id: '20:4', label: '20:4', fastHours: 20, eatHours: 4, tagline: 'Warrior / Intense', difficulty: 'Avancé' },
  { id: '14:10', label: '14:10', fastHours: 14, eatHours: 10, tagline: 'Doux & progressif', difficulty: 'Débutant' },
];

interface MetabolicPhase {
  id: string;
  title: string;
  rangeLabel: string;
  minHour: number;
  maxHour: number;
  description: string;
  color: string;
  icon: typeof Flame;
}

const METABOLIC_PHASES: MetabolicPhase[] = [
  {
    id: 'digestion',
    title: 'Digestion & assimilation',
    rangeLabel: '0h – 4h',
    minHour: 0,
    maxHour: 4,
    description: 'Le corps digère le dernier repas et utilise le glucose sanguin.',
    color: '#3B82F6',
    icon: Clock,
  },
  {
    id: 'insulin',
    title: 'Stabilisation de l’insuline',
    rangeLabel: '4h – 12h',
    minHour: 4,
    maxHour: 12,
    description: 'La glycémie redescend, l’insuline diminue et le glycogène est mobilisé.',
    color: '#10B981',
    icon: ShieldCheck,
  },
  {
    id: 'fatburn',
    title: 'Combustion des graisses',
    rangeLabel: '12h – 16h',
    minHour: 12,
    maxHour: 16,
    description: 'Bascule métabolique vers les acides gras et production de cétones.',
    color: '#F59E0B',
    icon: Flame,
  },
  {
    id: 'autophagy',
    title: 'Autophagie cellulaire',
    rangeLabel: '16h+',
    minHour: 16,
    maxHour: 24,
    description: 'Recyclage cellulaire profond, clarté mentale et renouvellement tissulaire.',
    color: '#10B981',
    icon: Sparkles,
  },
];

function formatDurationHMS(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatHourFr(timestampMs: number): string {
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(timestampMs));
}

export function FastingTab() {
  const { fasting, setFastingProtocol, startFasting, stopFasting, simulateFastingHours } = useYazio();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!fasting.isActive) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [fasting.isActive]);

  const currentProtocol = PROTOCOLS.find((p) => p.id === fasting.protocol) ?? PROTOCOLS[0];
  const targetMs = currentProtocol.fastHours * 3600 * 1000;
  const elapsedMs =
    fasting.isActive && fasting.startTime
      ? Math.max(0, now + fasting.simulatedOffsetMs - fasting.startTime)
      : 0;
  const elapsedHours = elapsedMs / 3600000;
  const remainingMs = Math.max(0, targetMs - elapsedMs);
  const progress = fasting.isActive ? Math.min(1, elapsedMs / targetMs) : 0;
  const pct = Math.round(progress * 100);

  const activePhase =
    METABOLIC_PHASES.find((phase) => elapsedHours >= phase.minHour && elapsedHours < phase.maxHour) ??
    (elapsedHours >= 16 ? METABOLIC_PHASES[3] : METABOLIC_PHASES[0]);

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  const plannedEndTime =
    fasting.isActive && fasting.startTime ? fasting.startTime + targetMs : now + targetMs;

  return (
    <div className="space-y-4 pb-6">
      {/* Sélection du protocole */}
      <section className="yazio-card p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-base font-bold">Protocole de jeûne</h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {currentProtocol.tagline} · {currentProtocol.fastHours}h jeûne / {currentProtocol.eatHours}h repas
            </p>
          </div>
          <span
            className="px-2.5 py-1 rounded-full text-[11px] font-bold"
            style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
          >
            {currentProtocol.difficulty}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {PROTOCOLS.map((p) => {
            const active = fasting.protocol === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setFastingProtocol(p.id as FastingProtocolId)}
                className="py-2.5 px-2 rounded-2xl text-center transition-all active:scale-95"
                style={{
                  backgroundColor: active ? 'var(--accent-emerald)' : 'var(--bg-elevated)',
                  color: active ? '#FFFFFF' : 'var(--text-primary)',
                  border: active ? '1px solid var(--accent-emerald)' : '1px solid var(--border-subtle)',
                }}
              >
                <div className="text-sm font-extrabold tabular-nums">{p.label}</div>
                <div
                  className="text-[10px] mt-0.5"
                  style={{ color: active ? 'rgba(255,255,255,0.85)' : 'var(--text-muted)' }}
                >
                  {p.fastHours}h / {p.eatHours}h
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Chronomètre circulaire SVG */}
      <section className="yazio-card p-5 flex flex-col items-center">
        <div className="relative w-[220px] h-[220px] flex items-center justify-center mb-4">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200" aria-label="Chronomètre de jeûne intermittent">
            <circle cx="100" cy="100" r={radius} fill="none" stroke="var(--ring-track)" strokeWidth="13" />
            <circle
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke={fasting.isActive ? activePhase.color : 'var(--accent-emerald)'}
              strokeWidth="13"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              style={{ transition: 'stroke-dashoffset 0.5s ease, stroke 0.35s ease' }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
            <span
              className="text-[11px] font-bold uppercase tracking-wider mb-1"
              style={{ color: fasting.isActive ? activePhase.color : 'var(--text-muted)' }}
            >
              {fasting.isActive ? `Phase : ${activePhase.rangeLabel}` : `Prêt · ${currentProtocol.label}`}
            </span>
            <span className="text-[32px] font-extrabold tabular-nums tracking-tight leading-none">
              {fasting.isActive ? formatDurationHMS(elapsedMs) : '00:00:00'}
            </span>
            <span className="text-xs font-medium mt-2 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {fasting.isActive
                ? remainingMs > 0
                  ? `Reste ${formatDurationHMS(remainingMs)}`
                  : 'Objectif atteint ! 🎉'
                : `Objectif : ${currentProtocol.fastHours} heures`}
            </span>
            {fasting.isActive && (
              <span
                className="mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold tabular-nums"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--accent-emerald)' }}
              >
                {pct}% complété
              </span>
            )}
          </div>
        </div>

        {/* Heures début / fin */}
        <div className="w-full grid grid-cols-2 gap-2.5 mb-4">
          <div className="p-3 rounded-2xl yazio-elevated text-center">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Début du jeûne
            </div>
            <div className="text-sm font-bold tabular-nums mt-0.5">
              {fasting.isActive && fasting.startTime ? formatHourFr(fasting.startTime) : 'Maintenant'}
            </div>
          </div>
          <div className="p-3 rounded-2xl yazio-elevated text-center">
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Fin prévue
            </div>
            <div className="text-sm font-bold tabular-nums mt-0.5">{formatHourFr(plannedEndTime)}</div>
          </div>
        </div>

        {/* Boutons Démarrer/Terminer & Simulation +2h */}
        <div className="w-full flex gap-2.5">
          {!fasting.isActive ? (
            <button
              type="button"
              onClick={startFasting}
              className="flex-1 py-3.5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
              style={{ backgroundColor: 'var(--accent-emerald)' }}
            >
              <Play className="w-4 h-4 fill-current" />
              Démarrer le jeûne ({currentProtocol.label})
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={stopFasting}
                className="flex-1 py-3.5 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                style={{ backgroundColor: 'var(--accent-danger)' }}
              >
                <Square className="w-4 h-4 fill-current" />
                Terminer
              </button>
              <button
                type="button"
                onClick={() => simulateFastingHours(2)}
                className="px-4 py-3.5 rounded-2xl font-bold text-sm flex items-center justify-center gap-1.5 yazio-elevated transition-transform active:scale-95"
                style={{ color: 'var(--accent-amber)', border: '1px solid var(--accent-amber)' }}
              >
                <FastForward className="w-4 h-4" />
                Simuler +2h
              </button>
            </>
          )}
        </div>
      </section>

      {/* Phases métaboliques dynamiques */}
      <section className="yazio-card p-4">
        <div className="flex items-center gap-2 mb-3">
          <Zap className="w-4 h-4" style={{ color: 'var(--accent-amber)' }} />
          <h3 className="text-sm font-bold">Phases métaboliques en direct</h3>
        </div>

        <div className="space-y-2.5">
          {METABOLIC_PHASES.map((phase) => {
            const Icon = phase.icon;
            const isCurrent = fasting.isActive && activePhase.id === phase.id;
            const isCompleted = fasting.isActive && elapsedHours >= phase.maxHour;

            return (
              <div
                key={phase.id}
                className="p-3.5 rounded-2xl transition-all"
                style={{
                  backgroundColor: isCurrent ? 'var(--accent-emerald-soft)' : 'var(--bg-elevated)',
                  border: isCurrent ? `1.5px solid ${phase.color}` : '1px solid var(--border-subtle)',
                  opacity: fasting.isActive && !isCurrent && !isCompleted ? 0.65 : 1,
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-7 h-7 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: 'var(--bg-card)', color: phase.color }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-bold">{phase.title}</span>
                  </div>
                  <span
                    className="text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums"
                    style={{
                      backgroundColor: isCompleted ? 'var(--accent-emerald)' : 'var(--bg-card)',
                      color: isCompleted ? '#FFFFFF' : phase.color,
                    }}
                  >
                    {isCompleted ? '✓ Validée' : isCurrent ? `En cours · ${phase.rangeLabel}` : phase.rangeLabel}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed pl-9" style={{ color: 'var(--text-secondary)' }}>
                  {phase.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Historique récent */}
      {fasting.history.length > 0 && (
        <section className="yazio-card p-4">
          <div className="flex items-center gap-2 mb-3">
            <History className="w-4 h-4" style={{ color: 'var(--accent-blue)' }} />
            <h3 className="text-sm font-bold">Sessions récentes</h3>
          </div>
          <div className="space-y-2">
            {fasting.history.slice(0, 4).map((item) => (
              <div key={item.id} className="flex items-center justify-between p-2.5 rounded-xl yazio-elevated text-xs">
                <div>
                  <span className="font-bold">{item.protocol}</span>
                  <span className="ml-2" style={{ color: 'var(--text-muted)' }}>
                    {new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(
                      new Date(item.endTime)
                    )}
                  </span>
                </div>
                <span
                  className="font-bold tabular-nums"
                  style={{ color: item.completedTarget ? 'var(--accent-emerald)' : 'var(--accent-amber)' }}
                >
                  {item.durationHours} h {item.completedTarget ? '✓' : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
