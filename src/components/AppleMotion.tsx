import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

const APPLE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const SPRING_SNAPPY = { type: 'spring' as const, stiffness: 520, damping: 30, mass: 0.75 };

interface AppleBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  sheetClassName?: string;
  backdropClassName?: string;
  ariaLabel?: string;
  children: ReactNode;
}

/**
 * Feuille modale style iOS (Bottom Sheet) avec flou d'arrière-plan progressif blur(14px).
 */
export function AppleBottomSheet({
  isOpen,
  onClose,
  sheetClassName = 'w-full max-w-[430px] max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5',
  backdropClassName = 'fixed inset-0 z-50 flex items-end sm:items-center justify-center',
  ariaLabel,
  children,
}: AppleBottomSheetProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="apple-sheet-backdrop"
          data-mtrack-modal="true"
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          className={backdropClassName}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: APPLE_EASE }}
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.68)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
          }}
          onClick={onClose}
        >
          <motion.div
            key="apple-sheet-panel"
            className={`mtrack-sheet-surface relative ${sheetClassName}`}
            initial={{ y: '100%', opacity: 0.88 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.72 }}
            transition={{ duration: 0.36, ease: APPLE_EASE }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="w-9 h-1 rounded-full mx-auto mb-3 opacity-35 sm:hidden"
              style={{ backgroundColor: 'var(--text-secondary)' }}
              aria-hidden="true"
            />
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface AppleCollapseProps {
  isOpen: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Ouverture/fermeture douce de panneau déroulant, tiroir ou accordéon.
 */
export function AppleCollapse({ isOpen, className = '', children }: AppleCollapseProps) {
  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          initial={{ height: 0, opacity: 0, scale: 0.985 }}
          animate={{ height: 'auto', opacity: 1, scale: 1 }}
          exit={{ height: 0, opacity: 0, scale: 0.985 }}
          transition={{ duration: 0.32, ease: APPLE_EASE }}
          className={`overflow-hidden ${className}`}
          style={{ transformOrigin: 'top center' }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface AppleStaggerListProps {
  className?: string;
  children: ReactNode;
}

export function AppleStaggerList({ className = '', children }: AppleStaggerListProps) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.04,
          },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

interface AppleStaggerItemProps {
  className?: string;
  children: ReactNode;
}

export function AppleStaggerItem({ className = '', children }: AppleStaggerItemProps) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 8 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.28, ease: APPLE_EASE },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

interface AppleAccordionProps {
  summary: ReactNode;
  className?: string;
  summaryClassName?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

/**
 * Accordéon fluide style Apple (remplace <details> sans coupure brutale).
 */
export function AppleAccordion({
  summary,
  className = '',
  summaryClassName = 'w-full flex items-center justify-between gap-2 text-left cursor-pointer font-semibold',
  defaultOpen = false,
  children,
}: AppleAccordionProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={summaryClassName}
      >
        <span className="min-w-0 flex-1">{summary}</span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.26, ease: APPLE_EASE }}
          className="shrink-0 inline-flex"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </motion.span>
      </button>
      <AppleCollapse isOpen={open}>
        <div>{children}</div>
      </AppleCollapse>
    </div>
  );
}

interface AppleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  size?: 'md' | 'sm';
}

/**
 * Interrupteur iOS fluide avec ressort élastique et halo #00FF88 actif.
 */
export function AppleSwitch({
  checked,
  onChange,
  ariaLabel,
  size = 'md',
}: AppleSwitchProps) {
  const isSm = size === 'sm';
  const trackW = isSm ? 'w-9 h-5' : 'w-11 h-6';
  const thumbSize = isSm ? 'w-4 h-4' : 'w-5 h-5';
  const shift = isSm ? 16 : 20;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`${trackW} rounded-full p-0.5 transition-all duration-300 shrink-0 relative outline-none`}
      style={{
        backgroundColor: checked ? 'var(--accent-emerald)' : 'var(--ring-track)',
        boxShadow: checked ? '0 0 14px -2px rgba(0, 255, 136, 0.58)' : 'none',
      }}
    >
      <motion.div
        className={`${thumbSize} rounded-full bg-white shadow`}
        animate={{ x: checked ? shift : 0 }}
        transition={SPRING_SNAPPY}
      />
    </button>
  );
}

export interface AppleSelectOption<T extends string> {
  value: T;
  label: string;
  description?: string;
}

interface AppleSelectProps<T extends string> {
  value: T;
  options: Array<AppleSelectOption<T>>;
  onChange: (value: T) => void;
  ariaLabel?: string;
}

/**
 * Menu déroulant animé style Apple avec stagger des options et halo #00FF88.
 */
export function AppleSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: AppleSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const activeOption = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2.5 rounded-xl text-xs font-semibold outline-none flex items-center justify-between gap-2 text-left"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          border: open ? '1px solid var(--accent-emerald)' : '1px solid var(--border-subtle)',
          boxShadow: open ? '0 0 14px -4px rgba(0, 255, 136, 0.4)' : 'none',
        }}
      >
        <span className="truncate">
          {activeOption.label}
          {activeOption.description ? ` — ${activeOption.description}` : ''}
        </span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.24, ease: APPLE_EASE }}
          className="shrink-0 inline-flex"
          style={{ color: open ? 'var(--accent-emerald)' : 'var(--text-muted)' }}
        >
          <ChevronDown className="w-4 h-4" />
        </motion.span>
      </button>

      <AppleCollapse isOpen={open} className="mt-1.5">
        <AppleStaggerList className="p-1.5 rounded-2xl space-y-1 mtrack-sheet-surface">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <AppleStaggerItem key={opt.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className="w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 text-xs transition-all"
                  style={{
                    backgroundColor: active ? 'var(--accent-emerald-soft)' : 'transparent',
                    border: active
                      ? '1px solid rgba(0, 255, 136, 0.42)'
                      : '1px solid transparent',
                    boxShadow: active ? '0 0 14px -6px rgba(0, 255, 136, 0.5)' : 'none',
                    color: active ? 'var(--accent-emerald)' : 'var(--text-primary)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="font-bold truncate">{opt.label}</div>
                    {opt.description && (
                      <div
                        className="text-[10.5px] truncate mt-0.5"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {opt.description}
                      </div>
                    )}
                  </div>
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              </AppleStaggerItem>
            );
          })}
        </AppleStaggerList>
      </AppleCollapse>
    </div>
  );
}

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  durationMs?: number;
  className?: string;
}

/**
 * Compteur numérique fluide 60 fps (DOM direct via rAF, zéro re-render React)
 * avec micro-pulsation néon #00FF88 lors d'une mise à jour.
 */
export function AnimatedNumber({
  value,
  decimals = 0,
  durationMs = 460,
  className = '',
}: AnimatedNumberProps) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const prevRef = useRef<number>(value);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;

    const from = prevRef.current;
    const to = value;
    prevRef.current = value;

    const format = (n: number) =>
      decimals > 0 ? n.toFixed(decimals) : String(Math.round(n));

    if (from === to) {
      el.textContent = format(to);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      el.textContent = format(to);
      return;
    }

    // Déclenche la micro-pulsation néon #00FF88
    el.classList.remove('mtrack-value-pulse');
    void el.offsetWidth;
    el.classList.add('mtrack-value-pulse');

    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = from + (to - from) * eased;
      el.textContent = format(current);
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        el.textContent = format(to);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [value, decimals, durationMs]);

  const initialText = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));

  return (
    <span ref={spanRef} className={`tabular-nums ${className}`}>
      {initialText}
    </span>
  );
}
