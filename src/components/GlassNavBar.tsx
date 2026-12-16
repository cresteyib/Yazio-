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
                  transition={{ type: 'spring', stiffness: 520, damping: 32 }}
                  className="relative flex flex-col items-center justify-center py-2 px-0.5 rounded-[22px] select-none outline-none"
                  style={{
                    color: active ? 'var(--accent-emerald)' : 'var(--text-secondary)',
                  }}
                >
                  {active && (
                    <motion.div
                      layoutId="apple-glass-nav-pill"
                      className="absolute inset-0 rounded-[22px] apple-glass-active-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }}
                    />
                  )}

                  <motion.div
                    className="relative z-10 flex items-center justify-center"
                    animate={{
                      y: active ? -1.5 : 0,
                      scale: active ? 1.08 : 1,
                    }}
                    transition={{ type: 'spring', stiffness: 460, damping: 26 }}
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
