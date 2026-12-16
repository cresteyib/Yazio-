import { Calendar, ChevronLeft, ChevronRight, Droplets, Flame } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { DayLog } from '../types';
import {
  formatMonthYearFr,
  getCalendarMonthDays,
  getFullDateFr,
  getRelativeDateLabel,
  MEAL_META,
  MEAL_ORDER,
  parseDateKey,
  toDateKey,
} from '../utils/nutrition';

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

interface DayTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  burned: number;
  waterLiters: number;
  itemCount: number;
}

function summarizeDay(day: DayLog): DayTotals {
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let itemCount = 0;

  for (const mealType of MEAL_ORDER) {
    for (const entry of day.meals[mealType]) {
      calories += entry.calories;
      protein += entry.protein;
      carbs += entry.carbs;
      fat += entry.fat;
      itemCount += 1;
    }
  }

  const burned = day.activities.reduce((sum, a) => sum + a.caloriesBurned, 0);

  return {
    calories: Math.round(calories),
    protein: Math.round(protein * 10) / 10,
    carbs: Math.round(carbs * 10) / 10,
    fat: Math.round(fat * 10) / 10,
    burned: Math.round(burned),
    waterLiters: Math.round(day.waterGlasses * 0.25 * 100) / 100,
    itemCount,
  };
}

interface CalendarTabProps {
  onOpenDayInJournal: (dateKey: string) => void;
}

export function CalendarTab({ onOpenDayInJournal }: CalendarTabProps) {
  const { days, selectedDate, setSelectedDate, getDayLog, goals } = useYazio();
  const initialDate = parseDateKey(selectedDate);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  const todayKey = toDateKey();
  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const monthCells = useMemo(() => getCalendarMonthDays(viewYear, viewMonth), [viewYear, viewMonth]);

  // Synthèse du mois affiché
  const monthSummary = useMemo(() => {
    const activeDays = Object.values(days)
      .filter((d) => d.date.startsWith(monthPrefix))
      .map((d) => ({ date: d.date, stats: summarizeDay(d) }))
      .filter((x) => x.stats.itemCount > 0 || x.stats.burned > 0);

    if (activeDays.length === 0) {
      return { activeCount: 0, avgCalories: 0, avgProtein: 0, avgCarbs: 0, avgFat: 0 };
    }

    const total = activeDays.reduce(
      (acc, d) => ({
        calories: acc.calories + d.stats.calories,
        protein: acc.protein + d.stats.protein,
        carbs: acc.carbs + d.stats.carbs,
        fat: acc.fat + d.stats.fat,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );

    return {
      activeCount: activeDays.length,
      avgCalories: Math.round(total.calories / activeDays.length),
      avgProtein: Math.round(total.protein / activeDays.length),
      avgCarbs: Math.round(total.carbs / activeDays.length),
      avgFat: Math.round(total.fat / activeDays.length),
    };
  }, [days, monthPrefix]);

  // Liste complète de tous les jours avec données (du plus récent au plus ancien)
  const loggedDaysList = useMemo(() => {
    return Object.values(days)
      .map((d) => ({ day: d, stats: summarizeDay(d) }))
      .filter(({ stats }) => stats.itemCount > 0 || stats.burned > 0 || stats.waterLiters > 0)
      .sort((a, b) => b.day.date.localeCompare(a.day.date));
  }, [days]);

  const focusedDay = getDayLog(selectedDate);
  const focusedStats = useMemo(() => summarizeDay(focusedDay), [focusedDay]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const dt = parseDateKey(todayKey);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
    setSelectedDate(todayKey);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Moyennes mensuelles */}
      <section className="yazio-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">{formatMonthYearFr(viewYear, viewMonth)}</h2>
            <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {monthSummary.activeCount > 0
                ? `Moyenne sur ${monthSummary.activeCount} jour${monthSummary.activeCount > 1 ? 's' : ''} enregistré${monthSummary.activeCount > 1 ? 's' : ''}`
                : 'Aucune donnée enregistrée ce mois-ci'}
            </p>
          </div>
          <button
            type="button"
            onClick={goToday}
            className="px-3 py-1.5 rounded-xl text-xs font-bold yazio-elevated transition-transform active:scale-95"
            style={{ color: 'var(--accent-emerald)' }}
          >
            Aujourd’hui
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
          <div className="p-2.5 rounded-xl yazio-elevated">
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              Calories
            </div>
            <div className="text-sm font-extrabold">{monthSummary.avgCalories}</div>
            <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
              kcal/j
            </div>
          </div>
          <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--accent-emerald-soft)' }}>
            <div className="text-[10px] font-bold" style={{ color: 'var(--accent-emerald)' }}>
              Protéines
            </div>
            <div className="text-sm font-extrabold">{monthSummary.avgProtein}g</div>
            <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
              moy/j
            </div>
          </div>
          <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--accent-blue-soft)' }}>
            <div className="text-[10px] font-bold" style={{ color: 'var(--accent-blue)' }}>
              Glucides
            </div>
            <div className="text-sm font-extrabold">{monthSummary.avgCarbs}g</div>
            <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
              moy/j
            </div>
          </div>
          <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--accent-amber-soft)' }}>
            <div className="text-[10px] font-bold" style={{ color: 'var(--accent-amber)' }}>
              Lipides
            </div>
            <div className="text-sm font-extrabold">{monthSummary.avgFat}g</div>
            <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
              moy/j
            </div>
          </div>
        </div>
      </section>

      {/* Grille mensuelle avec calories et macros P/G/L */}
      <section className="yazio-card p-4">
        <div className="flex items-center justify-between mb-3">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Mois précédent"
            className="w-8 h-8 rounded-full flex items-center justify-center yazio-elevated"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-bold text-sm">{formatMonthYearFr(viewYear, viewMonth)}</span>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Mois suivant"
            className="w-8 h-8 rounded-full flex items-center justify-center yazio-elevated"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center mb-1.5">
          {WEEKDAYS.map((wd) => (
            <span key={wd} className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              {wd}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {monthCells.map((dateKey, idx) => {
            if (!dateKey) return <div key={`empty-${idx}`} className="h-14" />;
            const dayNum = Number(dateKey.split('-')[2]);
            const isSelected = dateKey === selectedDate;
            const isToday = dateKey === todayKey;
            const stats = summarizeDay(getDayLog(dateKey));
            const hasFood = stats.calories > 0;
            const totalMacroG = Math.max(1, stats.protein + stats.carbs + stats.fat);
            const pPct = Math.round((stats.protein / totalMacroG) * 100);
            const cPct = Math.round((stats.carbs / totalMacroG) * 100);
            const fPct = Math.max(0, 100 - pPct - cPct);

            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => setSelectedDate(dateKey)}
                className="h-14 p-1 rounded-xl flex flex-col items-center justify-between transition-transform active:scale-95 tabular-nums"
                style={{
                  backgroundColor: isSelected
                    ? 'var(--accent-emerald)'
                    : hasFood
                    ? 'var(--bg-elevated)'
                    : isToday
                    ? 'var(--accent-emerald-soft)'
                    : 'transparent',
                  border:
                    isToday && !isSelected
                      ? '1px solid var(--accent-emerald)'
                      : '1px solid transparent',
                  color: isSelected ? '#FFFFFF' : 'var(--text-primary)',
                }}
              >
                <span className="text-xs font-bold leading-none mt-0.5">{dayNum}</span>

                {hasFood ? (
                  <div className="w-full space-y-1">
                    <div
                      className="text-[9px] font-extrabold leading-none truncate"
                      style={{
                        color: isSelected
                          ? '#FFFFFF'
                          : stats.calories > goals.calories * 1.1
                          ? 'var(--accent-amber)'
                          : 'var(--accent-emerald)',
                      }}
                    >
                      {stats.calories}
                    </div>
                    <div className="h-1 w-full rounded-full overflow-hidden flex">
                      <span style={{ width: `${pPct}%`, backgroundColor: isSelected ? '#FFFFFF' : 'var(--accent-emerald)' }} />
                      <span style={{ width: `${cPct}%`, backgroundColor: isSelected ? 'rgba(255,255,255,0.7)' : 'var(--accent-blue)' }} />
                      <span style={{ width: `${fPct}%`, backgroundColor: isSelected ? 'rgba(255,255,255,0.45)' : 'var(--accent-amber)' }} />
                    </div>
                  </div>
                ) : (
                  <span className="text-[9px] leading-none" style={{ color: isSelected ? '#FFFFFF' : 'var(--text-muted)' }}>
                    —
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Détail complet du jour sélectionné */}
      <section className="yazio-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--accent-emerald)' }}>
              {getRelativeDateLabel(selectedDate, todayKey)}
            </div>
            <h3 className="text-sm font-extrabold">{getFullDateFr(selectedDate)}</h3>
          </div>
          <button
            type="button"
            onClick={() => onOpenDayInJournal(selectedDate)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold text-white flex items-center gap-1 shrink-0 transition-transform active:scale-95"
            style={{ backgroundColor: 'var(--accent-emerald)' }}
          >
            <Calendar className="w-3.5 h-3.5" /> Ouvrir dans Journal
          </button>
        </div>

        {/* Chiffres complets Calories, Protéines, Glucides, Lipides */}
        <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
          <div className="p-2.5 rounded-xl yazio-elevated">
            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              Calories
            </div>
            <div className="text-sm font-extrabold">{focusedStats.calories}</div>
            <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
              / {goals.calories}
            </div>
          </div>
          <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--accent-emerald-soft)' }}>
            <div className="text-[10px] font-bold" style={{ color: 'var(--accent-emerald)' }}>
              Protéines
            </div>
            <div className="text-sm font-extrabold">{Math.round(focusedStats.protein)}g</div>
            <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
              / {goals.protein}g
            </div>
          </div>
          <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--accent-blue-soft)' }}>
            <div className="text-[10px] font-bold" style={{ color: 'var(--accent-blue)' }}>
              Glucides
            </div>
            <div className="text-sm font-extrabold">{Math.round(focusedStats.carbs)}g</div>
            <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
              / {goals.carbs}g
            </div>
          </div>
          <div className="p-2.5 rounded-xl" style={{ backgroundColor: 'var(--accent-amber-soft)' }}>
            <div className="text-[10px] font-bold" style={{ color: 'var(--accent-amber)' }}>
              Lipides
            </div>
            <div className="text-sm font-extrabold">{Math.round(focusedStats.fat)}g</div>
            <div className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
              / {goals.fat}g
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs px-1 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
          <span className="flex items-center gap-1">
            <Droplets className="w-3.5 h-3.5" style={{ color: 'var(--accent-blue)' }} />
            Eau : <strong>{focusedStats.waterLiters.toFixed(2).replace('.', ',')} L</strong>
          </span>
          <span className="flex items-center gap-1">
            <Flame className="w-3.5 h-3.5" style={{ color: 'var(--accent-amber)' }} />
            Sport : <strong>{focusedStats.burned} kcal</strong>
          </span>
        </div>

        {/* Résumé par repas */}
        {focusedStats.itemCount > 0 ? (
          <div className="space-y-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {MEAL_ORDER.map((mealType) => {
              const entries = focusedDay.meals[mealType];
              if (entries.length === 0) return null;
              const meta = MEAL_META[mealType];
              const mCal = Math.round(entries.reduce((s, e) => s + e.calories, 0));
              const mP = Math.round(entries.reduce((s, e) => s + e.protein, 0));
              const mG = Math.round(entries.reduce((s, e) => s + e.carbs, 0));
              const mL = Math.round(entries.reduce((s, e) => s + e.fat, 0));
              return (
                <div key={mealType} className="flex items-center justify-between text-xs p-2 rounded-xl yazio-elevated">
                  <span className="font-semibold">
                    {meta.emoji} {meta.label} ({entries.length})
                  </span>
                  <span className="tabular-nums text-[11px] font-bold">
                    {mCal} kcal ·{' '}
                    <span style={{ color: 'var(--accent-emerald)' }}>P {mP}g</span>{' '}
                    <span style={{ color: 'var(--accent-blue)' }}>G {mG}g</span>{' '}
                    <span style={{ color: 'var(--accent-amber)' }}>L {mL}g</span>
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-center py-2" style={{ color: 'var(--text-muted)' }}>
            Aucun repas enregistré pour cette journée.
          </p>
        )}
      </section>

      {/* Liste récapitulative de toutes les journées enregistrées */}
      <section className="yazio-card p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Récapitulatif par jour</h3>
          <span className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {loggedDaysList.length} jour{loggedDaysList.length > 1 ? 's' : ''}
          </span>
        </div>

        <div className="space-y-2">
          {loggedDaysList.map(({ day, stats }) => {
            const active = day.date === selectedDate;
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => {
                  const dt = parseDateKey(day.date);
                  setViewYear(dt.getFullYear());
                  setViewMonth(dt.getMonth());
                  setSelectedDate(day.date);
                }}
                className="w-full p-3 rounded-2xl text-left transition-all"
                style={{
                  backgroundColor: active ? 'var(--accent-emerald-soft)' : 'var(--bg-elevated)',
                  border: active ? '1.5px solid var(--accent-emerald)' : '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-bold">{getRelativeDateLabel(day.date, todayKey)}</span>
                  <span className="text-xs font-extrabold tabular-nums">
                    {stats.calories} kcal
                    {stats.burned > 0 ? ` · -${stats.burned} sport` : ''}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-[10px] font-bold tabular-nums">
                  <span style={{ color: 'var(--accent-emerald)' }}>P {Math.round(stats.protein)} g</span>
                  <span style={{ color: 'var(--accent-blue)' }}>G {Math.round(stats.carbs)} g</span>
                  <span style={{ color: 'var(--accent-amber)' }}>L {Math.round(stats.fat)} g</span>
                  <span className="text-right" style={{ color: 'var(--text-muted)' }}>
                    {stats.waterLiters.toFixed(1).replace('.', ',')} L
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
