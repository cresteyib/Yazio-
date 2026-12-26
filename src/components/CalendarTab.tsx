import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import { Calendar, ChevronLeft, ChevronRight, Droplets, Flame } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { DayLog } from '../types';
import {
  addDays,
  formatMonthYearFr,
  getFullDateFr,
  getRelativeDateLabel,
  getShortDayFr,
  MEAL_META,
  MEAL_ORDER,
  parseDateKey,
  toDateKey,
} from '../utils/nutrition';

type RangeMode = '7d' | '14d' | 'month';
type ChartMode = 'stacked' | 'overlay';
type MacroKey = 'protein' | 'carbs' | 'fat';
type SeriesKey = 'calories' | MacroKey;

interface DayTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  burned: number;
  waterLiters: number;
  itemCount: number;
}

interface SeriesConfig {
  key: SeriesKey;
  label: string;
  unit: string;
  stroke: string;
  softBg: string;
  textColor: string;
  gradId: string;
  fallbackMax: number;
}

const SERIES_CONFIGS: SeriesConfig[] = [
  {
    key: 'calories',
    label: 'Calories',
    unit: 'kcal',
    stroke: '#A855F7',
    softBg: 'rgba(168, 85, 247, 0.14)',
    textColor: '#C084FC',
    gradId: 'cal-curve-grad',
    fallbackMax: 2000,
  },
  {
    key: 'protein',
    label: 'Protéines',
    unit: 'g',
    stroke: '#00FF88',
    softBg: 'var(--accent-emerald-soft)',
    textColor: 'var(--accent-emerald)',
    gradId: 'pro-curve-grad',
    fallbackMax: 120,
  },
  {
    key: 'carbs',
    label: 'Glucides',
    unit: 'g',
    stroke: '#00E5FF',
    softBg: 'var(--accent-blue-soft)',
    textColor: 'var(--accent-blue)',
    gradId: 'carb-curve-grad',
    fallbackMax: 200,
  },
  {
    key: 'fat',
    label: 'Lipides',
    unit: 'g',
    stroke: '#FFB800',
    softBg: 'var(--accent-amber-soft)',
    textColor: 'var(--accent-amber)',
    gradId: 'fat-curve-grad',
    fallbackMax: 70,
  },
];

const MACRO_CONFIGS = SERIES_CONFIGS.filter(
  (s): s is SeriesConfig & { key: MacroKey } => s.key !== 'calories'
);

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

function getPeriodDays(anchorDate: string, rangeMode: RangeMode): string[] {
  const dt = parseDateKey(anchorDate);
  if (rangeMode === 'month') {
    const year = dt.getFullYear();
    const month = dt.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    return Array.from({ length: daysInMonth }, (_, i) =>
      toDateKey(new Date(year, month, i + 1, 12, 0, 0))
    );
  }

  const offsetToMonday = (dt.getDay() + 6) % 7;
  if (rangeMode === '7d') {
    const monday = addDays(anchorDate, -offsetToMonday);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }

  // '14d': 2 semaines complètes du lundi précédent au dimanche de la semaine d'ancrage
  const startMonday = addDays(anchorDate, -offsetToMonday - 7);
  return Array.from({ length: 14 }, (_, i) => addDays(startMonday, i));
}

function formatPeriodTitle(anchorDate: string, rangeMode: RangeMode, periodDays: string[]): string {
  if (rangeMode === 'month') {
    const dt = parseDateKey(anchorDate);
    return formatMonthYearFr(dt.getFullYear(), dt.getMonth());
  }

  if (periodDays.length === 0) return '';
  const startDt = parseDateKey(periodDays[0]);
  const endDt = parseDateKey(periodDays[periodDays.length - 1]);
  const sameMonth =
    startDt.getMonth() === endDt.getMonth() && startDt.getFullYear() === endDt.getFullYear();
  const endLabel = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(endDt);

  if (sameMonth) {
    return `${startDt.getDate()} – ${endLabel}`;
  }

  const startLabel = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
  }).format(startDt);
  return `${startLabel} – ${endLabel}`;
}

/**
 * Interpolation cubique monotone de Fritsch-Carlson (sans dépassement entre deux points)
 */
function buildMonotoneCubicPath(pts: Array<{ x: number; y: number }>): string {
  const n = pts.length;
  if (n === 0) return '';
  if (n === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;

  const d: number[] = [];
  for (let k = 0; k < n - 1; k++) {
    const dx = Math.max(0.001, pts[k + 1].x - pts[k].x);
    d.push((pts[k + 1].y - pts[k].y) / dx);
  }

  const m: number[] = new Array(n).fill(0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];

  for (let k = 1; k < n - 1; k++) {
    if (d[k - 1] * d[k] <= 0) {
      m[k] = 0;
    } else {
      m[k] = (d[k - 1] + d[k]) / 2;
    }
  }

  for (let k = 0; k < n - 1; k++) {
    if (Math.abs(d[k]) < 1e-6) {
      m[k] = 0;
      m[k + 1] = 0;
    } else {
      const alpha = m[k] / d[k];
      const beta = m[k + 1] / d[k];
      const sq = alpha * alpha + beta * beta;
      if (sq > 9) {
        const tau = 3 / Math.sqrt(sq);
        m[k] = tau * alpha * d[k];
        m[k + 1] = tau * beta * d[k];
      }
    }
  }

  let path = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let k = 0; k < n - 1; k++) {
    const dx = (pts[k + 1].x - pts[k].x) / 3;
    const cp1x = pts[k].x + dx;
    const cp1y = pts[k].y + m[k] * dx;
    const cp2x = pts[k + 1].x - dx;
    const cp2y = pts[k + 1].y - m[k + 1] * dx;
    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)} ${cp2x.toFixed(1)} ${cp2y.toFixed(1)} ${pts[k + 1].x.toFixed(1)} ${pts[k + 1].y.toFixed(1)}`;
  }

  return path;
}

function buildMonotoneAreaPath(pts: Array<{ x: number; y: number }>, baselineY: number): string {
  if (pts.length === 0) return '';
  const curve = buildMonotoneCubicPath(pts);
  const firstX = pts[0].x.toFixed(1);
  const lastX = pts[pts.length - 1].x.toFixed(1);
  const base = baselineY.toFixed(1);
  return `${curve} L ${lastX} ${base} L ${firstX} ${base} Z`;
}

interface CalendarTabProps {
  onOpenDayInJournal: (dateKey: string) => void;
}

export function CalendarTab({ onOpenDayInJournal }: CalendarTabProps) {
  const { days, selectedDate, setSelectedDate, getDayLog, goals } = useYazio();
  const [anchorDate, setAnchorDate] = useState<string>(() => selectedDate);
  const [rangeMode, setRangeMode] = useState<RangeMode>('7d');
  const [chartMode, setChartMode] = useState<ChartMode>('stacked');
  const [enabledMacros, setEnabledMacros] = useState<Record<MacroKey, boolean>>({
    protein: true,
    carbs: true,
    fat: true,
  });

  const scrollRefs = useRef<Array<HTMLDivElement | null>>([]);
  const dayRibbonRef = useRef<HTMLDivElement | null>(null);
  const syncingRef = useRef(false);

  const todayKey = toDateKey();

  const periodDays = useMemo(() => getPeriodDays(anchorDate, rangeMode), [anchorDate, rangeMode]);

  const periodData = useMemo(
    () =>
      periodDays.map((dateKey) => ({
        dateKey,
        short: getShortDayFr(dateKey),
        stats: summarizeDay(getDayLog(dateKey)),
      })),
    [periodDays, getDayLog]
  );

  const periodTitle = useMemo(
    () => formatPeriodTitle(anchorDate, rangeMode, periodDays),
    [anchorDate, rangeMode, periodDays]
  );

  const activePeriodStats = useMemo(() => {
    const active = periodData.filter((d) => d.stats.itemCount > 0 || d.stats.burned > 0);
    if (active.length === 0) {
      return {
        activeCount: 0,
        averages: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      };
    }
    const sum = active.reduce(
      (acc, d) => ({
        calories: acc.calories + d.stats.calories,
        protein: acc.protein + d.stats.protein,
        carbs: acc.carbs + d.stats.carbs,
        fat: acc.fat + d.stats.fat,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
    return {
      activeCount: active.length,
      averages: {
        calories: Math.round(sum.calories / active.length),
        protein: Math.round(sum.protein / active.length),
        carbs: Math.round(sum.carbs / active.length),
        fat: Math.round(sum.fat / active.length),
      },
    };
  }, [periodData]);

  // Liste complète de tous les jours enregistrés (du plus récent au plus ancien)
  const loggedDaysList = useMemo(() => {
    return Object.values(days)
      .map((d) => ({ day: d, stats: summarizeDay(d) }))
      .filter(({ stats }) => stats.itemCount > 0 || stats.burned > 0 || stats.waterLiters > 0)
      .sort((a, b) => b.day.date.localeCompare(a.day.date));
  }, [days]);

  const focusedDay = getDayLog(selectedDate);
  const focusedStats = useMemo(() => summarizeDay(focusedDay), [focusedDay]);

  const selectDay = (dateKey: string) => {
    setSelectedDate(dateKey);
    if (!periodDays.includes(dateKey)) {
      setAnchorDate(dateKey);
    }
  };

  const goPrevPeriod = () => {
    if (rangeMode === 'month') {
      const dt = parseDateKey(anchorDate);
      const prevFirst = toDateKey(new Date(dt.getFullYear(), dt.getMonth() - 1, 1, 12, 0, 0));
      setAnchorDate(prevFirst);
      setSelectedDate(prevFirst);
      return;
    }
    const delta = rangeMode === '7d' ? -7 : -14;
    const nextAnchor = addDays(anchorDate, delta);
    const nextSelected = periodDays.includes(selectedDate) ? addDays(selectedDate, delta) : nextAnchor;
    setAnchorDate(nextAnchor);
    setSelectedDate(nextSelected);
  };

  const goNextPeriod = () => {
    if (rangeMode === 'month') {
      const dt = parseDateKey(anchorDate);
      const nextFirst = toDateKey(new Date(dt.getFullYear(), dt.getMonth() + 1, 1, 12, 0, 0));
      setAnchorDate(nextFirst);
      setSelectedDate(nextFirst);
      return;
    }
    const delta = rangeMode === '7d' ? 7 : 14;
    const nextAnchor = addDays(anchorDate, delta);
    const nextSelected = periodDays.includes(selectedDate) ? addDays(selectedDate, delta) : nextAnchor;
    setAnchorDate(nextAnchor);
    setSelectedDate(nextSelected);
  };

  const goToday = () => {
    setAnchorDate(todayKey);
    setSelectedDate(todayKey);
  };

  const toggleMacro = (key: MacroKey) => {
    setEnabledMacros((prev) => {
      const activeCount = Object.values(prev).filter(Boolean).length;
      if (prev[key] && activeCount <= 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  };

  const svgWidth = rangeMode === '7d' ? 340 : Math.max(340, periodDays.length * 32);
  const padL = 30;
  const padR = 14;
  const plotW = svgWidth - padL - padR;
  const colW = periodDays.length > 1 ? plotW / (periodDays.length - 1) : plotW;
  const selectedIdx = periodDays.indexOf(selectedDate);

  const getX = (index: number) => {
    if (periodDays.length <= 1) return padL + plotW / 2;
    return padL + (index / (periodDays.length - 1)) * plotW;
  };

  const handleSyncedScroll = (sourceIdx: number) => {
    if (syncingRef.current) return;
    const source = scrollRefs.current[sourceIdx];
    if (!source) return;
    syncingRef.current = true;
    const left = source.scrollLeft;
    scrollRefs.current.forEach((el, idx) => {
      if (el && idx !== sourceIdx) {
        el.scrollLeft = left;
      }
    });
    requestAnimationFrame(() => {
      syncingRef.current = false;
    });
  };

  // Recentrage automatique horizontal des courbes sur le jour sélectionné lors du changement de période
  useEffect(() => {
    if (rangeMode === '7d') return;
    const targetIdx = periodDays.indexOf(selectedDate);
    if (targetIdx < 0) return;

    const targetX =
      periodDays.length <= 1
        ? padL + plotW / 2
        : padL + (targetIdx / (periodDays.length - 1)) * plotW;

    scrollRefs.current.forEach((el) => {
      if (!el || el.clientWidth >= svgWidth) return;
      const desiredLeft = Math.max(0, Math.min(svgWidth - el.clientWidth, targetX - el.clientWidth / 2));
      el.scrollTo({ left: desiredLeft, behavior: 'smooth' });
    });

    if (dayRibbonRef.current) {
      const activeBtn = dayRibbonRef.current.querySelector<HTMLElement>('[data-selected-day="true"]');
      if (activeBtn) {
        activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
  }, [rangeMode, anchorDate, chartMode, selectedDate, periodDays, plotW, svgWidth]);

  // Helper de rendu d'une courbe horizontale individuelle (Calories ou P/G/L)
  const renderSingleCurveCard = (series: SeriesConfig, refIdx: number) => {
    const height = 108;
    const padT = 16;
    const padB = 22;
    const plotH = height - padT - padB;
    const baselineY = padT + plotH;

    const goal = Math.max(1, goals[series.key]);
    const values = periodData.map((d) => d.stats[series.key]);
    const maxVal = Math.max(0, ...values);
    const yMax = Math.max(goal * 1.15, maxVal * 1.12, series.fallbackMax);

    const getY = (val: number) => padT + (1 - Math.max(0, val) / Math.max(1, yMax)) * plotH;

    const points = periodData.map((d, i) => ({
      ...d,
      value: d.stats[series.key],
      x: getX(i),
      y: getY(d.stats[series.key]),
    }));

    const linePath = buildMonotoneCubicPath(points);
    const areaPath = buildMonotoneAreaPath(points, baselineY);
    const yGoal = getY(goal);
    const selectedValue = focusedStats[series.key];
    const selectedPct = Math.round((selectedValue / goal) * 100);
    const avgValue = activePeriodStats.averages[series.key];
    const selectedPt = selectedIdx >= 0 ? points[selectedIdx] : null;
    const goalLabelY = yGoal - padT < 11 ? yGoal + 10 : yGoal - 4;

    return (
      <article key={series.key} className="yazio-card p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: series.stroke }}
            />
            <div className="min-w-0">
              <div className="text-xs font-extrabold leading-tight">{series.label}</div>
              <div className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                Moy. {avgValue} {series.unit}/j
              </div>
            </div>
          </div>

          <div
            className="px-2.5 py-1 rounded-xl text-[11px] font-bold tabular-nums shrink-0"
            style={{ backgroundColor: series.softBg, color: series.textColor }}
          >
            {Math.round(selectedValue)} / {goal} {series.unit} · {selectedPct}%
          </div>
        </div>

        <div
          ref={(el) => {
            scrollRefs.current[refIdx] = el;
          }}
          onScroll={() => handleSyncedScroll(refIdx)}
          className="overflow-x-auto [&::-webkit-scrollbar]:hidden"
          style={{ scrollbarWidth: 'none' }}
        >
          <svg
            viewBox={`0 0 ${svgWidth} ${height}`}
            style={{ width: rangeMode === '7d' ? '100%' : `${svgWidth}px`, minWidth: '100%' }}
            className="h-auto block overflow-visible"
          >
            <defs>
              <linearGradient id={series.gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={series.stroke} stopOpacity="0.28" />
                <stop offset="100%" stopColor={series.stroke} stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Ligne haute et ligne de base */}
            <line
              x1={padL}
              y1={padT}
              x2={svgWidth - padR}
              y2={padT}
              stroke="var(--border-subtle)"
              strokeWidth="1"
            />
            <line
              x1={padL}
              y1={baselineY}
              x2={svgWidth - padR}
              y2={baselineY}
              stroke="var(--border-color)"
              strokeWidth="1"
            />
            <text
              x={padL - 5}
              y={padT + 3}
              textAnchor="end"
              fontSize="8.5"
              fill="var(--text-muted)"
              className="tabular-nums"
            >
              {Math.round(yMax)}
            </text>
            <text
              x={padL - 5}
              y={baselineY + 3}
              textAnchor="end"
              fontSize="8.5"
              fill="var(--text-muted)"
              className="tabular-nums"
            >
              0
            </text>

            {/* Ligne d'objectif en pointillés */}
            <line
              x1={padL}
              y1={yGoal}
              x2={svgWidth - padR}
              y2={yGoal}
              stroke={series.stroke}
              strokeOpacity="0.55"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />
            <text
              x={svgWidth - padR}
              y={goalLabelY}
              textAnchor="end"
              fontSize="8.5"
              fontWeight="600"
              fill={series.stroke}
              className="tabular-nums"
            >
              Obj. {goal}
            </text>

            {/* Curseur vertical du jour sélectionné */}
            {selectedPt && (
              <line
                x1={selectedPt.x}
                y1={padT}
                x2={selectedPt.x}
                y2={baselineY}
                stroke={series.stroke}
                strokeOpacity="0.38"
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
            )}

            {/* Aire dégradée et courbe horizontale lissée */}
            {areaPath && <path d={areaPath} fill={`url(#${series.gradId})`} />}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke={series.stroke}
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Points interactifs par jour */}
            {points.map((pt) => {
              const isSelected = pt.dateKey === selectedDate;
              const isEmpty = pt.value <= 0;
              return (
                <g
                  key={pt.dateKey}
                  onClick={() => selectDay(pt.dateKey)}
                  className="cursor-pointer"
                >
                  <rect
                    x={pt.x - colW / 2}
                    y={0}
                    width={colW}
                    height={height}
                    fill="transparent"
                  />
                  {isSelected && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="8.5"
                      fill={series.stroke}
                      fillOpacity="0.18"
                    />
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 4.8 : isEmpty ? 2.2 : 3.3}
                    fill={
                      isSelected
                        ? series.stroke
                        : isEmpty
                        ? 'var(--text-muted)'
                        : 'var(--bg-card)'
                    }
                    fillOpacity={isEmpty && !isSelected ? 0.45 : 1}
                    stroke={isEmpty && !isSelected ? 'none' : series.stroke}
                    strokeWidth="2"
                  />
                  <text
                    x={pt.x}
                    y={height - 5}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight={isSelected ? '700' : '500'}
                    fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                    className="tabular-nums"
                  >
                    {rangeMode === '7d' ? `${pt.short.weekday} ${pt.short.dayNum}` : pt.short.dayNum}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </article>
    );
  };

  // Helper de rendu de la courbe combinée P/G/L normalisée en % de l'objectif
  const renderOverlayMacroCard = () => {
    const height = 185;
    const padT = 18;
    const padB = 24;
    const plotH = height - padT - padB;
    const baselineY = padT + plotH;

    const activeMacros = MACRO_CONFIGS.filter((m) => enabledMacros[m.key]);

    let maxPct = 100;
    for (const macro of activeMacros) {
      const g = Math.max(1, goals[macro.key]);
      for (const d of periodData) {
        const pct = (d.stats[macro.key] / g) * 100;
        if (pct > maxPct) maxPct = pct;
      }
    }
    const yMaxPct = Math.max(120, Math.ceil((maxPct * 1.1) / 10) * 10);
    const getY = (pct: number) => padT + (1 - Math.max(0, pct) / Math.max(1, yMaxPct)) * plotH;
    const y100 = getY(100);
    const selectedX = selectedIdx >= 0 ? getX(selectedIdx) : null;

    return (
      <article className="yazio-card p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold">Courbes macros superposées (% objectif)</h3>
            <p className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {getRelativeDateLabel(selectedDate, todayKey)} · P {Math.round(focusedStats.protein)}g · G{' '}
              {Math.round(focusedStats.carbs)}g · L {Math.round(focusedStats.fat)}g
            </p>
          </div>
        </div>

        {/* Puces interactives de légende */}
        <div className="flex flex-wrap gap-1.5">
          {MACRO_CONFIGS.map((macro) => {
            const active = enabledMacros[macro.key];
            const goalVal = Math.max(1, goals[macro.key]);
            const pct = Math.round((focusedStats[macro.key] / goalVal) * 100);
            return (
              <button
                key={macro.key}
                type="button"
                onClick={() => toggleMacro(macro.key)}
                className="px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 transition-all tabular-nums"
                style={{
                  backgroundColor: active ? macro.softBg : 'var(--bg-elevated)',
                  color: active ? macro.textColor : 'var(--text-muted)',
                  opacity: active ? 1 : 0.6,
                  border: active ? `1px solid ${macro.stroke}` : '1px solid transparent',
                }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: macro.stroke }}
                />
                {macro.label} ({pct}%)
              </button>
            );
          })}
        </div>

        <div
          ref={(el) => {
            scrollRefs.current[0] = el;
          }}
          onScroll={() => handleSyncedScroll(0)}
          className="overflow-x-auto [&::-webkit-scrollbar]:hidden"
          style={{ scrollbarWidth: 'none' }}
        >
          <svg
            viewBox={`0 0 ${svgWidth} ${height}`}
            style={{ width: rangeMode === '7d' ? '100%' : `${svgWidth}px`, minWidth: '100%' }}
            className="h-auto block overflow-visible"
          >
            {/* Grille horizontale 0%, 100%, max% */}
            <line
              x1={padL}
              y1={padT}
              x2={svgWidth - padR}
              y2={padT}
              stroke="var(--border-subtle)"
              strokeWidth="1"
            />
            <line
              x1={padL}
              y1={baselineY}
              x2={svgWidth - padR}
              y2={baselineY}
              stroke="var(--border-color)"
              strokeWidth="1"
            />
            <text
              x={padL - 5}
              y={padT + 3}
              textAnchor="end"
              fontSize="8.5"
              fill="var(--text-muted)"
              className="tabular-nums"
            >
              {yMaxPct}%
            </text>
            <text
              x={padL - 5}
              y={baselineY + 3}
              textAnchor="end"
              fontSize="8.5"
              fill="var(--text-muted)"
              className="tabular-nums"
            >
              0%
            </text>

            {/* Ligne cible 100% */}
            <line
              x1={padL}
              y1={y100}
              x2={svgWidth - padR}
              y2={y100}
              stroke="var(--text-secondary)"
              strokeOpacity="0.45"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />
            <text
              x={svgWidth - padR}
              y={y100 - 4}
              textAnchor="end"
              fontSize="8.5"
              fontWeight="600"
              fill="var(--text-secondary)"
            >
              100 % obj.
            </text>

            {/* Curseur vertical jour sélectionné */}
            {selectedX !== null && (
              <line
                x1={selectedX}
                y1={padT}
                x2={selectedX}
                y2={baselineY}
                stroke="var(--text-secondary)"
                strokeOpacity="0.35"
                strokeWidth="1.2"
                strokeDasharray="3 3"
              />
            )}

            {/* Courbes superposées P / G / L */}
            {activeMacros.map((macro) => {
              const goalVal = Math.max(1, goals[macro.key]);
              const pts = periodData.map((d, i) => ({
                dateKey: d.dateKey,
                value: d.stats[macro.key],
                x: getX(i),
                y: getY((d.stats[macro.key] / goalVal) * 100),
              }));
              const curvePath = buildMonotoneCubicPath(pts);

              return (
                <g key={macro.key}>
                  <path
                    d={curvePath}
                    fill="none"
                    stroke={macro.stroke}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pts.map((pt) => {
                    const isSelected = pt.dateKey === selectedDate;
                    const isEmpty = pt.value <= 0;
                    return (
                      <circle
                        key={`${macro.key}-${pt.dateKey}`}
                        cx={pt.x}
                        cy={pt.y}
                        r={isSelected ? 4.5 : isEmpty ? 2 : 3}
                        fill={isSelected ? macro.stroke : 'var(--bg-card)'}
                        stroke={macro.stroke}
                        strokeWidth={isEmpty && !isSelected ? '1.2' : '2'}
                        opacity={isEmpty && !isSelected ? 0.55 : 1}
                      />
                    );
                  })}
                </g>
              );
            })}

            {/* Zones de clic par jour & étiquettes axe X */}
            {periodData.map((d, i) => {
              const x = getX(i);
              const isSelected = d.dateKey === selectedDate;
              return (
                <g
                  key={d.dateKey}
                  onClick={() => selectDay(d.dateKey)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x - colW / 2}
                    y={0}
                    width={colW}
                    height={height}
                    fill="transparent"
                  />
                  <text
                    x={x}
                    y={height - 5}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight={isSelected ? '700' : '500'}
                    fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                    className="tabular-nums"
                  >
                    {rangeMode === '7d' ? `${d.short.weekday} ${d.short.dayNum}` : d.short.dayNum}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-4 pb-6">
      {/* En-tête de période + sélecteurs + ruban horizontal des jours */}
      <section className="yazio-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={goPrevPeriod}
              aria-label="Période précédente"
              className="w-8 h-8 rounded-full flex items-center justify-center yazio-elevated shrink-0 transition-transform active:scale-90"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0 px-1">
              <h2 className="text-sm font-bold truncate">{periodTitle}</h2>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                {activePeriodStats.activeCount > 0
                  ? `${activePeriodStats.activeCount} jour${activePeriodStats.activeCount > 1 ? 's' : ''} suivi${activePeriodStats.activeCount > 1 ? 's' : ''} sur la période`
                  : 'Aucune donnée enregistrée sur cette période'}
              </p>
            </div>
            <button
              type="button"
              onClick={goNextPeriod}
              aria-label="Période suivante"
              className="w-8 h-8 rounded-full flex items-center justify-center yazio-elevated shrink-0 transition-transform active:scale-90"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={goToday}
            className="px-3 py-1.5 rounded-xl text-xs font-bold yazio-elevated shrink-0 transition-transform active:scale-95"
            style={{ color: 'var(--accent-emerald)' }}
          >
            Aujourd’hui
          </button>
        </div>

        {/* Sélecteur de période & mode de courbes */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <LayoutGroup id="calendar-range-group">
            <div className="inline-flex p-1 rounded-xl yazio-elevated gap-1">
              {(
                [
                  { id: '7d', label: '7 jours' },
                  { id: '14d', label: '14 jours' },
                  { id: 'month', label: 'Mois' },
                ] as const
              ).map((opt) => {
                const active = rangeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRangeMode(opt.id)}
                    className="relative px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors"
                    style={{
                      color: active ? 'var(--on-emerald)' : 'var(--text-secondary)',
                    }}
                  >
                    {active && (
                      <motion.div
                        layoutId="calendar-range-pill"
                        className="absolute inset-0 rounded-lg"
                        style={{
                          backgroundColor: 'var(--accent-emerald)',
                          boxShadow: '0 0 14px -4px rgba(0, 255, 136, 0.55)',
                        }}
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>

          <LayoutGroup id="calendar-chart-group">
            <div className="inline-flex p-1 rounded-xl yazio-elevated gap-1">
              {(
                [
                  { id: 'stacked', label: 'Séparées' },
                  { id: 'overlay', label: 'Superposées' },
                ] as const
              ).map((opt) => {
                const active = chartMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setChartMode(opt.id)}
                    className="relative px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors"
                    style={{
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {active && (
                      <motion.div
                        layoutId="calendar-chart-pill"
                        className="absolute inset-0 rounded-lg"
                        style={{
                          backgroundColor: 'var(--bg-card)',
                          border: '1px solid rgba(0, 255, 136, 0.34)',
                          boxShadow: '0 0 12px -5px rgba(0, 255, 136, 0.45)',
                        }}
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </LayoutGroup>
        </div>

        {/* Ruban horizontal des jours de la période */}
        <div
          ref={dayRibbonRef}
          className="flex gap-1.5 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden"
          style={{ scrollbarWidth: 'none' }}
        >
          {periodData.map((d) => {
            const isSelected = d.dateKey === selectedDate;
            const isToday = d.dateKey === todayKey;
            const hasData = d.stats.calories > 0;
            return (
              <button
                key={d.dateKey}
                type="button"
                data-selected-day={isSelected ? 'true' : undefined}
                onClick={() => selectDay(d.dateKey)}
                className="min-w-[44px] py-1.5 px-2 rounded-xl flex flex-col items-center justify-center shrink-0 tabular-nums"
                style={{
                  backgroundColor: isSelected
                    ? 'var(--accent-emerald)'
                    : hasData
                    ? 'var(--bg-elevated)'
                    : 'transparent',
                  border:
                    isToday && !isSelected
                      ? '1px solid var(--accent-emerald)'
                      : '1px solid transparent',
                  color: isSelected ? 'var(--on-emerald)' : 'var(--text-primary)',
                }}
              >
                <span
                  className="text-[10px] font-medium leading-none"
                  style={{ color: isSelected ? 'var(--on-emerald)' : 'var(--text-muted)' }}
                >
                  {d.short.weekday}
                </span>
                <span className="text-xs font-extrabold leading-tight mt-0.5">{d.short.dayNum}</span>
                <span
                  className="w-1.5 h-1.5 rounded-full mt-0.5"
                  style={{
                    backgroundColor: hasData
                      ? isSelected
                        ? 'var(--on-emerald)'
                        : 'var(--accent-emerald)'
                      : 'transparent',
                  }}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* Section courbes horizontales Calories & Macronutriments */}
      <section className="space-y-3">
        <AnimatePresence mode="wait" initial={false}>
          {chartMode === 'stacked' ? (
            <motion.div
              key="chart-stacked"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-3"
            >
              {SERIES_CONFIGS.map((series, idx) => renderSingleCurveCard(series, idx))}
            </motion.div>
          ) : (
            <motion.div
              key="chart-overlay"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-3"
            >
              {renderOverlayMacroCard()}
              {renderSingleCurveCard(SERIES_CONFIGS[0], 1)}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Détail complet du jour sélectionné avec barres horizontales */}
      <section className="yazio-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div
              className="text-[11px] font-bold uppercase tracking-wide"
              style={{ color: 'var(--accent-emerald)' }}
            >
              {getRelativeDateLabel(selectedDate, todayKey)}
            </div>
            <h3 className="text-sm font-extrabold">{getFullDateFr(selectedDate)}</h3>
          </div>
          <button
            type="button"
            onClick={() => onOpenDayInJournal(selectedDate)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0"
            style={{ backgroundColor: 'var(--accent-emerald)', color: 'var(--on-emerald)' }}
          >
            <Calendar className="w-3.5 h-3.5" /> Ouvrir dans Journal
          </button>
        </div>

        {/* 4 barres horizontales Calories, Protéines, Glucides, Lipides */}
        <div className="space-y-2.5 tabular-nums">
          {SERIES_CONFIGS.map((series) => {
            const val = Math.round(focusedStats[series.key]);
            const goal = Math.max(1, goals[series.key]);
            const pct = Math.round((val / goal) * 100);
            const barWidth = Math.min(100, Math.max(0, pct));

            return (
              <div key={series.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: series.stroke }}
                    />
                    {series.label}
                  </span>
                  <span className="font-bold">
                    {val} <span style={{ color: 'var(--text-muted)' }}>/ {goal} {series.unit}</span>{' '}
                    <span
                      className="ml-1 text-[11px] font-extrabold"
                      style={{ color: series.textColor }}
                    >
                      ({pct}%)
                    </span>
                  </span>
                </div>
                <div
                  className="h-2 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-elevated)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${barWidth}%`,
                      backgroundColor: series.stroke,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div
          className="flex items-center justify-between text-xs px-1 tabular-nums"
          style={{ color: 'var(--text-secondary)' }}
        >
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
                <div
                  key={mealType}
                  className="flex items-center justify-between text-xs p-2 rounded-xl yazio-elevated"
                >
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

      {/* Historique rapide des journées enregistrées avec barre horizontale P/G/L */}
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
            const totalMacro = Math.max(1, stats.protein + stats.carbs + stats.fat);
            const pWidth = (stats.protein / totalMacro) * 100;
            const cWidth = (stats.carbs / totalMacro) * 100;
            const fWidth = Math.max(0, 100 - pWidth - cWidth);

            return (
              <button
                key={day.date}
                type="button"
                onClick={() => selectDay(day.date)}
                className="w-full p-3 rounded-2xl text-left transition-all space-y-2"
                style={{
                  backgroundColor: active ? 'var(--accent-emerald-soft)' : 'var(--bg-elevated)',
                  border: active ? '1.5px solid var(--accent-emerald)' : '1px solid var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{getRelativeDateLabel(day.date, todayKey)}</span>
                  <span className="text-xs font-extrabold tabular-nums">
                    {stats.calories} kcal
                    {stats.burned > 0 ? ` · -${stats.burned} sport` : ''}
                  </span>
                </div>

                {/* Barre horizontale proportionnelle des macros */}
                <div
                  className="h-1.5 w-full rounded-full overflow-hidden flex"
                  style={{ backgroundColor: 'var(--bg-card)' }}
                >
                  <span style={{ width: `${pWidth}%`, backgroundColor: '#10B981' }} />
                  <span style={{ width: `${cWidth}%`, backgroundColor: '#3B82F6' }} />
                  <span style={{ width: `${fWidth}%`, backgroundColor: '#F59E0B' }} />
                </div>

                <div className="flex items-center justify-between text-[10px] font-bold tabular-nums">
                  <div className="flex items-center gap-3">
                    <span style={{ color: 'var(--accent-emerald)' }}>P {Math.round(stats.protein)}g</span>
                    <span style={{ color: 'var(--accent-blue)' }}>G {Math.round(stats.carbs)}g</span>
                    <span style={{ color: 'var(--accent-amber)' }}>L {Math.round(stats.fat)}g</span>
                  </div>
                  <span style={{ color: 'var(--text-muted)' }}>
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
