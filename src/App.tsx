import { BookOpen, Moon, Sun, Timer, TrendingUp, User, Utensils } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FastingTab } from './components/FastingTab';
import { JournalTab } from './components/JournalTab';
import { ProfileTab } from './components/ProfileTab';
import { ProgressTab } from './components/ProgressTab';
import { RecipesTab } from './components/RecipesTab';
import { useYazio } from './context/YazioContext';
import type { TabId } from './types';

const NAV_TABS: Array<{ id: TabId; label: string; title: string; icon: typeof BookOpen }> = [
  { id: 'journal', label: 'Journal', title: 'Journal', icon: BookOpen },
  { id: 'fasting', label: 'Jeûne', title: 'Jeûne intermittent', icon: Timer },
  { id: 'recipes', label: 'Recettes', title: 'Recettes saines', icon: Utensils },
  { id: 'progress', label: 'Progrès', title: 'Suivi & Progrès', icon: TrendingUp },
  { id: 'profile', label: 'Profil', title: 'Mon profil', icon: User },
];

export function App() {
  const { theme, toggleTheme, goals, fasting, toast } = useYazio();
  const [activeTab, setActiveTab] = useState<TabId>('journal');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab]);

  const currentTabMeta = NAV_TABS.find((t) => t.id === activeTab) ?? NAV_TABS[0];

  return (
    <div className="iphone-shell">
      {/* Toast flottant */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-32px)] max-w-[390px] px-4 py-2.5 rounded-2xl text-xs font-bold text-white text-center shadow-lg animate-fade-pop"
          style={{ backgroundColor: 'var(--accent-emerald)' }}
        >
          {toast.text}
        </div>
      )}

      {/* En-tête mobile iPhone */}
      <header
        className="sticky top-0 z-30 safe-pt px-4 pb-3 border-b backdrop-blur-xl"
        style={{ backgroundColor: 'var(--bg-nav)', borderColor: 'var(--border-color)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="Logo YAZIO" className="w-8 h-8 rounded-xl shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-extrabold tracking-widest uppercase" style={{ color: 'var(--accent-emerald)' }}>
                  YAZIO
                </span>
                {fasting.isActive && (
                  <span
                    className="px-1.5 py-0.5 rounded-full text-[9px] font-bold"
                    style={{ backgroundColor: 'var(--accent-amber-soft)', color: 'var(--accent-amber)' }}
                  >
                    Jeûne actif
                  </span>
                )}
              </div>
              <h1 className="text-base font-extrabold tracking-tight leading-tight truncate">
                {currentTabMeta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="px-2.5 py-1.5 rounded-full text-[11px] font-bold tabular-nums yazio-elevated transition-transform active:scale-95"
              title="Objectif calorique quotidien"
            >
              {goals.calories} kcal
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Passer au thème clair Yazio' : 'Passer au mode sombre moderne'}
              title={theme === 'dark' ? 'Thème clair Yazio' : 'Mode sombre moderne'}
              className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated transition-transform active:scale-90"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" style={{ color: 'var(--accent-amber)' }} />
              ) : (
                <Moon className="w-4 h-4" style={{ color: 'var(--accent-blue)' }} />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Contenu principal */}
      <main className="flex-1 px-4 pt-4 pb-24">
        {activeTab === 'journal' && <JournalTab />}
        {activeTab === 'fasting' && <FastingTab />}
        {activeTab === 'recipes' && <RecipesTab />}
        {activeTab === 'progress' && <ProgressTab />}
        {activeTab === 'profile' && <ProfileTab />}
      </main>

      {/* Barre d'onglets iOS inférieure */}
      <nav
        aria-label="Navigation principale"
        className="fixed bottom-0 left-1/2 -translate-x-1/2 z-40 w-full max-w-[430px] border-t backdrop-blur-xl safe-pb pt-1.5 px-2"
        style={{ backgroundColor: 'var(--bg-nav)', borderColor: 'var(--border-color)' }}
      >
        <div className="grid grid-cols-5 gap-1">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className="flex flex-col items-center justify-center py-1 rounded-2xl transition-all active:scale-95"
                style={{
                  color: active ? 'var(--accent-emerald)' : 'var(--text-muted)',
                }}
              >
                <div
                  className="w-10 h-7 rounded-full flex items-center justify-center transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-emerald-soft)' : 'transparent',
                  }}
                >
                  <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.4 : 1.9} />
                </div>
                <span className={`text-[10px] mt-0.5 ${active ? 'font-bold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
