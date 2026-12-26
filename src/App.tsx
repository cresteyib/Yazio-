import { AnimatePresence, motion } from 'framer-motion';
import { Moon, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AnimatedNumber } from './components/AppleMotion';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { CalendarTab } from './components/CalendarTab';
import { FoodModal } from './components/FoodModal';
import { GlassNavBar } from './components/GlassNavBar';
import { JournalTab } from './components/JournalTab';
import { NutritionTab } from './components/NutritionTab';
import { ProfileTab } from './components/ProfileTab';
import { ProgressTab } from './components/ProgressTab';
import { useYazio } from './context/YazioContext';
import type { FoodItem, MealType, TabId } from './types';
import { useBidirectionalScrollReveal } from './utils/scrollReveal';

const TAB_TITLES: Record<TabId, string> = {
  journal: 'Journal nutritionnel',
  calendar: 'Calendrier & Bilan',
  nutrition: 'Nutrition & Macros',
  progress: 'Suivi & Progrès',
  profile: 'Mon profil',
};

const TAB_ORDER: TabId[] = ['journal', 'calendar', 'nutrition', 'progress', 'profile'];

export function App() {
  const { theme, toggleTheme, goals, customMacros, setSelectedDate, toast } = useYazio();
  const [activeTab, setActiveTab] = useState<TabId>('journal');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [isScrolled, setIsScrolled] = useState(false);
  const prevTabRef = useRef<TabId>('journal');
  const mainRef = useRef<HTMLElement | null>(null);

  // Scanner code-barres persistant au niveau racine pour conserver l'autorisation caméra sur toute la session
  const [scannerState, setScannerState] = useState<{ open: boolean; mealType: MealType }>({
    open: false,
    mealType: 'lunch',
  });
  const [scannedFoodModal, setScannedFoodModal] = useState<{
    open: boolean;
    mealType: MealType;
    food: FoodItem | null;
  }>({ open: false, mealType: 'lunch', food: null });

  useBidirectionalScrollReveal(mainRef, activeTab);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      prevTabRef.current = activeTab;
      window.scrollTo(0, 0);
    }
  }, [activeTab]);

  const handleSelectTab = (nextTab: TabId) => {
    if (nextTab === activeTab) return;
    const prevIdx = TAB_ORDER.indexOf(activeTab);
    const nextIdx = TAB_ORDER.indexOf(nextTab);
    setTabDirection(nextIdx >= prevIdx ? 1 : -1);
    setActiveTab(nextTab);
  };

  const handleBarcodeProductFound = (food: FoodItem) => {
    const mealType = scannerState.mealType;
    setScannerState({ open: false, mealType });
    setScannedFoodModal({ open: true, mealType, food });
  };

  return (
    <div className="iphone-shell">
      {/* Toast flottant */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            initial={{ opacity: 0, y: -14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            className="fixed top-4 inset-x-0 mx-auto z-50 w-[calc(100%-32px)] max-w-[390px] px-4 py-2.5 rounded-2xl text-xs font-bold text-center shadow-lg"
            style={{
              backgroundColor: 'var(--accent-emerald)',
              color: 'var(--on-emerald)',
            }}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* En-tête mobile sticky verre dépoli au scroll */}
      <header
        className={`px-4 pb-3 yazio-header-crisp mtrack-header ios-safe-header-top ${
          isScrolled ? 'mtrack-header-scrolled' : ''
        }`}
      >
        <div className="mtrack-header-inner flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={`${import.meta.env.BASE_URL}icon-180.png?v=3`}
              width={36}
              height={36}
              alt=""
              aria-hidden="true"
              className="w-9 h-9 shrink-0 rounded-[10px] object-cover shadow-[0_0_14px_-3px_rgba(0,255,136,0.45)]"
            />

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="font-display text-[13px] font-extrabold tracking-[0.04em] leading-none"
                  style={{ color: 'var(--text-primary)' }}
                >
                  M<span style={{ color: '#00FF88' }}>-</span>Track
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
                className="font-display text-[17px] font-extrabold tracking-tight leading-[22px] truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSelectTab('nutrition')}
              className="px-2.5 py-1.5 rounded-full text-[11px] font-bold tabular-nums yazio-elevated flex items-center gap-1.5"
              title="Configurer les objectifs nutritionnels"
            >
              {goals.garminApplied && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-bold"
                  style={{ color: 'var(--accent-emerald)' }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor: 'var(--accent-emerald)',
                      boxShadow: '0 0 8px var(--accent-emerald)',
                    }}
                  />
                  Garmin
                </span>
              )}
              <span>
                <AnimatedNumber value={goals.calories} /> kcal
              </span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au mode sombre moderne'}
              title={theme === 'dark' ? 'Thème clair' : 'Mode sombre moderne'}
              className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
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

      {/* Contenu principal avec transition directionnelle fluide style Apple */}
      <main ref={mainRef} className="flex-1 px-4 pt-4 pb-28 overflow-x-clip">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, x: tabDirection * 14, y: 6 }}
            animate={{ opacity: 1, x: 0, y: 0 }}
            exit={{ opacity: 0, x: -tabDirection * 10, y: -4 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {activeTab === 'journal' && (
              <JournalTab
                onOpenNutrition={() => handleSelectTab('nutrition')}
                onOpenCalendar={() => handleSelectTab('calendar')}
                onOpenProfile={() => handleSelectTab('profile')}
                onOpenScanner={(mealType) => setScannerState({ open: true, mealType })}
              />
            )}
            {activeTab === 'calendar' && (
              <CalendarTab
                onOpenDayInJournal={(dateKey) => {
                  setSelectedDate(dateKey);
                  handleSelectTab('journal');
                }}
              />
            )}
            {activeTab === 'nutrition' && (
              <NutritionTab onNavigateToJournal={() => handleSelectTab('journal')} />
            )}
            {activeTab === 'progress' && <ProgressTab />}
            {activeTab === 'profile' && <ProfileTab />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Modales globales persistantes */}
      <BarcodeScannerModal
        isOpen={scannerState.open}
        targetMeal={scannerState.mealType}
        onClose={() => setScannerState((prev) => ({ ...prev, open: false }))}
        onProductFound={handleBarcodeProductFound}
      />
      <FoodModal
        isOpen={scannedFoodModal.open}
        initialMealType={scannedFoodModal.mealType}
        initialFood={scannedFoodModal.food}
        onClose={() => setScannedFoodModal((prev) => ({ ...prev, open: false }))}
      />

      {/* Barre de navigation Apple / Liquid Glass */}
      <GlassNavBar activeTab={activeTab} onSelectTab={handleSelectTab} />
    </div>
  );
}

export default App;
