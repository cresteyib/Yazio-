import { AnimatePresence, motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { GlassNavBar } from './components/GlassNavBar';
import { JournalTab } from './components/JournalTab';
import { NutritionTab } from './components/NutritionTab';
import { ProfileTab } from './components/ProfileTab';
import { ProgressTab } from './components/ProgressTab';
import { useYazio } from './context/YazioContext';
import type { TabId } from './types';

const TAB_TITLES: Record<TabId, string> = {
  journal: 'Journal nutritionnel',
  nutrition: 'Nutrition & Macros',
  progress: 'Suivi & Progrès',
  profile: 'Mon profil',
};

export function App() {
  const { theme, toggleTheme, goals, customMacros, toast } = useYazio();
  const [activeTab, setActiveTab] = useState<TabId>('journal');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab]);

  return (
    <div className="iphone-shell">
      {/* Toast flottant */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-32px)] max-w-[390px] px-4 py-2.5 rounded-2xl text-xs font-bold text-white text-center shadow-lg"
            style={{ backgroundColor: 'var(--accent-emerald)' }}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* En-tête mobile iPhone ultra-net (sans aucun flou ni transparence) */}
      <header className="sticky top-0 z-30 safe-pt px-4 pb-3 yazio-header-crisp">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Logo vectoriel inline haute précision */}
            <svg
              width="34"
              height="34"
              viewBox="0 0 128 128"
              fill="none"
              shapeRendering="geometricPrecision"
              aria-hidden="true"
              className="shrink-0 rounded-xl"
            >
              <defs>
                <linearGradient id="yazioLogoBg" x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#0F131A" />
                  <stop offset="100%" stopColor="#1B2432" />
                </linearGradient>
                <linearGradient id="yazioLogoRing" x1="20" y1="16" x2="108" y2="112" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#10B981" />
                  <stop offset="100%" stopColor="#3B82F6" />
                </linearGradient>
              </defs>
              <rect width="128" height="128" rx="30" fill="url(#yazioLogoBg)" />
              <circle cx="64" cy="64" r="38" stroke="#283548" strokeWidth="11" />
              <circle
                cx="64"
                cy="64"
                r="38"
                stroke="url(#yazioLogoRing)"
                strokeWidth="11"
                strokeLinecap="round"
                strokeDasharray="186 240"
                transform="rotate(-90 64 64)"
              />
              <path
                d="M49 48L64 66L79 48M64 66V84"
                stroke="#F8FAFC"
                strokeWidth="8.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="96" cy="44" r="6" fill="#F59E0B" />
            </svg>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="font-display text-xs font-extrabold tracking-[0.16em] uppercase leading-none"
                  style={{ color: 'var(--accent-emerald)' }}
                >
                  YAZIO
                </span>
                {customMacros.enabled && (
                  <span
                    className="px-1.5 py-0.5 rounded-md text-[9px] font-bold leading-none"
                    style={{ backgroundColor: 'var(--accent-blue-soft)', color: 'var(--accent-blue)' }}
                  >
                    Macros perso
                  </span>
                )}
              </div>
              <h1
                className="font-display text-[17px] font-extrabold tracking-tight leading-snug truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('nutrition')}
              className="px-2.5 py-1.5 rounded-full text-[11px] font-bold tabular-nums yazio-elevated transition-transform active:scale-95"
              title="Configurer les objectifs nutritionnels"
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

      {/* Contenu principal avec transition nette sans flou */}
      <main className="flex-1 px-4 pt-4 pb-28">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeTab === 'journal' && <JournalTab onOpenNutrition={() => setActiveTab('nutrition')} />}
            {activeTab === 'nutrition' && <NutritionTab onNavigateToJournal={() => setActiveTab('journal')} />}
            {activeTab === 'progress' && <ProgressTab />}
            {activeTab === 'profile' && <ProfileTab />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Barre de navigation Apple / Liquid Glass */}
      <GlassNavBar activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}

export default App;
