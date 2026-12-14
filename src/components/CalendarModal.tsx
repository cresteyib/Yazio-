import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useState } from 'react';
import { useYazio } from '../context/YazioContext';
import { addDays, formatMonthYearFr, getCalendarMonthDays, parseDateKey, toDateKey } from '../utils/nutrition';

interface CalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export function CalendarModal({ isOpen, onClose }: CalendarModalProps) {
  const { selectedDate, setSelectedDate, getDayLog } = useYazio();
  const initialDate = parseDateKey(selectedDate);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  if (!isOpen) return null;

  const todayKey = toDateKey();
  const yesterdayKey = addDays(todayKey, -1);
  const tomorrowKey = addDays(todayKey, 1);
  const days = getCalendarMonthDays(viewYear, viewMonth);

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
        <div className="grid grid-cols-3 gap-2 mb-4">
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

        {/* Grille du mois */}
        <div className="grid grid-cols-7 gap-1.5">
          {days.map((dateKey, idx) => {
            if (!dateKey) return <div key={`empty-${idx}`} className="h-10" />;
            const dayNum = Number(dateKey.split('-')[2]);
            const isSelected = dateKey === selectedDate;
            const isToday = dateKey === todayKey;
            const dayLog = getDayLog(dateKey);
            const hasData =
              dayLog.meals.breakfast.length +
                dayLog.meals.lunch.length +
                dayLog.meals.dinner.length +
                dayLog.meals.snack.length +
                dayLog.activities.length >
              0;

            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => handleSelect(dateKey)}
                className="h-10 rounded-xl flex flex-col items-center justify-center text-sm font-medium relative transition-transform active:scale-95 tabular-nums"
                style={{
                  backgroundColor: isSelected
                    ? 'var(--accent-emerald)'
                    : isToday
                    ? 'var(--accent-emerald-soft)'
                    : 'transparent',
                  color: isSelected
                    ? '#FFFFFF'
                    : isToday
                    ? 'var(--accent-emerald)'
                    : 'var(--text-primary)',
                }}
              >
                <span>{dayNum}</span>
                {hasData && (
                  <span
                    className="w-1 h-1 rounded-full mt-0.5"
                    style={{ backgroundColor: isSelected ? '#FFFFFF' : 'var(--accent-emerald)' }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
