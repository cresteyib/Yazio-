import { LayoutGroup, motion } from 'framer-motion';
import { BookOpen, Calendar, PieChart, TrendingUp, User } from 'lucide-react';
import type { TabId } from '../types';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof BookOpen }> = [
  { id: 'journal', label: 'Journal', icon: BookOpen },
  { id: 'calendar', label: 'Calendrier', icon: Calendar },
  { id: 'nutrition', label: 'Nutrition', icon: PieChart },
  { id: 'progress', label: 'Progrès', icon: TrendingUp },
  { id: 'profile', label: 'Profil', icon: User },
];

interface GlassNavBarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
}

export function GlassNavBar({ activeTab, onSelectTab }: GlassNavBarProps) {
  return (
    <nav
      aria-label="Navigation principale"
      className="fixed bottom-0 inset-x-0 mx-auto z-40 w-full max-w-[430px] px-3 pb-[max(12px,env(safe-area-inset-bottom))] pointer-events-none"
    >
      <div className="apple-glass-dock pointer-events-auto rounded-[28px] p-1.5">
        <LayoutGroup id="apple-glass-nav">
          <div className="grid grid-cols-5 gap-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;

              return (
                <motion.button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  whileTap={{ scale: 0.92 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 28 }}
                  className="relative flex flex-col items-center justify-center py-2 px-0.5 rounded-[22px] select-none outline-none"
                  style={{
                    color: active ? 'var(--accent-emerald)' : 'var(--text-secondary)',
                  }}
                >
                  {active && (
                    <>
                      <motion.div
                        layoutId="apple-glass-nav-pill"
                        className="absolute inset-0 rounded-[22px] apple-glass-active-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.8 }}
                      />
                      <motion.span
                        layoutId="apple-glass-nav-indicator"
                        aria-hidden="true"
                        className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-full z-20"
                        style={{
                          backgroundColor: '#00FF88',
                          boxShadow: '0 0 12px #00FF88, 0 0 4px #D1FFE9',
                        }}
                        transition={{ type: 'spring', stiffness: 460, damping: 30, mass: 0.7 }}
                      />
                    </>
                  )}

                  <motion.div
                    className="relative z-10 flex items-center justify-center"
                    animate={
                      active
                        ? {
                            y: [0, -3.5, 0, -1.5],
                            scale: [1, 1.24, 0.95, 1.08],
                          }
                        : { y: 0, scale: 1 }
                    }
                    transition={
                      active
                        ? { duration: 0.44, times: [0, 0.35, 0.68, 1], ease: [0.22, 1, 0.36, 1] }
                        : { type: 'spring', stiffness: 420, damping: 28 }
                    }
                    style={{
                      filter: active ? 'drop-shadow(0 0 7px rgba(0, 255, 136, 0.65))' : 'none',
                    }}
                  >
                    <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.4 : 1.9} />
                  </motion.div>

                  <span
                    className={`relative z-10 text-[9.5px] leading-none mt-1 tracking-tight ${
                      active ? 'font-bold' : 'font-medium'
                    }`}
                  >
                    {item.label}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>
    </nav>
  );
}
