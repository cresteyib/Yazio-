import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useState } from 'react';
import { useYazio } from '../context/YazioContext';
import {
  addDays,
  formatMonthYearFr,
  getCalendarMonthDays,
  MEAL_ORDER,
  parseDateKey,
  toDateKey,
} from '../utils/nutrition';

interface CalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenFullCalendar?: () => void;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export function CalendarModal({ isOpen, onClose, onOpenFullCalendar }: CalendarModalProps) {
  const { selectedDate, setSelectedDate, getDayLog } = useYazio();
  const initialDate = parseDateKey(selectedDate);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  if (!isOpen) return null;

  const todayKey = toDateKey();
  const yesterdayKey = addDays(todayKey, -1);
  const tomorrowKey = addDays(todayKey, 1);
  const days = getCalendarMonthDays(viewYear, viewMonth);

  const summarize = (dateKey: string) => {
    const log = getDayLog(dateKey);
    let calories = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    for (const meal of MEAL_ORDER) {
      for (const e of log.meals[meal]) {
        calories += e.calories;
        protein += e.protein;
        carbs += e.carbs;
        fat += e.fat;
      }
    }
    return {
      calories: Math.round(calories),
      protein: Math.round(protein),
      carbs: Math.round(carbs),
      fat: Math.round(fat),
    };
  };

  const selectedStats = summarize(selectedDate);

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

  const handleSelect = (dateKey: string) => {
    setSelectedDate(dateKey);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[430px] rounded-t-3xl sm:rounded-3xl p-5 animate-sheet-up"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold tracking-tight">Calendrier du journal</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le calendrier"
            className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Raccourcis Hier / Aujourd'hui / Demain */}
        <div className="grid grid-cols-3 gap-2 mb-3">
          {[
            { label: 'Hier', key: yesterdayKey },
            { label: "Aujourd'hui", key: todayKey },
            { label: 'Demain', key: tomorrowKey },
          ].map((item) => {
            const active = selectedDate === item.key;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleSelect(item.key)}
                className="py-2 px-3 rounded-xl text-xs font-semibold transition-all"
                style={{
                  backgroundColor: active ? 'var(--accent-emerald)' : 'var(--bg-elevated)',
                  color: active ? '#FFFFFF' : 'var(--text-primary)',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Récapitulatif rapide du jour sélectionné */}
        <div className="grid grid-cols-4 gap-1.5 text-center p-2 rounded-2xl yazio-elevated mb-3 text-[11px] tabular-nums">
          <div>
            <span className="font-extrabold">{selectedStats.calories}</span>{' '}
            <span style={{ color: 'var(--text-muted)' }}>kcal</span>
          </div>
          <div style={{ color: 'var(--accent-emerald)' }} className="font-bold">
            P {selectedStats.protein}g
          </div>
          <div style={{ color: 'var(--accent-blue)' }} className="font-bold">
            G {selectedStats.carbs}g
          </div>
          <div style={{ color: 'var(--accent-amber)' }} className="font-bold">
            L {selectedStats.fat}g
          </div>
        </div>

        {/* Navigation mois */}
        <div className="flex items-center justify-between mb-3 px-1">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Mois précédent"
            className="w-8 h-8 rounded-full flex items-center justify-center yazio-elevated"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-semibold text-sm">{formatMonthYearFr(viewYear, viewMonth)}</span>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Mois suivant"
            className="w-8 h-8 rounded-full flex items-center justify-center yazio-elevated"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Jours de la semaine */}
        <div className="grid grid-cols-7 gap-1 text-center mb-2">
          {WEEKDAYS.map((wd) => (
            <span key={wd} className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              {wd}
            </span>
          ))}
        </div>

        {/* Grille du mois avec kcal */}
        <div className="grid grid-cols-7 gap-1.5">
          {days.map((dateKey, idx) => {
            if (!dateKey) return <div key={`empty-${idx}`} className="h-11" />;
            const dayNum = Number(dateKey.split('-')[2]);
            const isSelected = dateKey === selectedDate;
            const isToday = dateKey === todayKey;
            const stats = summarize(dateKey);

            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => handleSelect(dateKey)}
                className="h-11 rounded-xl flex flex-col items-center justify-center text-xs font-semibold relative transition-transform active:scale-95 tabular-nums"
                style={{
                  backgroundColor: isSelected
                    ? 'var(--accent-emerald)'
                    : isToday
                    ? 'var(--accent-emerald-soft)'
                    : stats.calories > 0
                    ? 'var(--bg-elevated)'
                    : 'transparent',
                  color: isSelected
                    ? '#FFFFFF'
                    : isToday
                    ? 'var(--accent-emerald)'
                    : 'var(--text-primary)',
                }}
              >
                <span>{dayNum}</span>
                {stats.calories > 0 && (
                  <span
                    className="text-[8px] font-bold leading-none mt-0.5"
                    style={{ color: isSelected ? '#FFFFFF' : 'var(--accent-emerald)' }}
                  >
                    {stats.calories}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {onOpenFullCalendar && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullCalendar();
            }}
            className="mt-4 w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 yazio-elevated"
            style={{ color: 'var(--accent-emerald)' }}
          >
            <Calendar className="w-3.5 h-3.5" />
            Voir tout le calendrier détaillé (Calories & Macros)
          </button>
        )}
      </div>
    </div>
  );
}
