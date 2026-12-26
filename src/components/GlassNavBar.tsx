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
        <div className="grid grid-cols-5 gap-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className="mtrack-nav-btn relative flex flex-col items-center justify-center py-2 px-0.5 rounded-[22px] select-none outline-none"
                style={{
                  color: active ? 'var(--accent-emerald)' : 'var(--text-secondary)',
                }}
              >
                {active && (
                  <>
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-[22px] apple-glass-active-pill"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-full z-20"
                      style={{
                        backgroundColor: '#00FF88',
                        boxShadow: '0 0 10px rgba(0, 255, 136, 0.75)',
                      }}
                    />
                  </>
                )}

                <span className="relative z-10 flex items-center justify-center">
                  <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.4 : 1.9} />
                </span>

                <span
                  className={`relative z-10 text-[9.5px] leading-none mt-1 tracking-tight ${
                    active ? 'font-bold' : 'font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
