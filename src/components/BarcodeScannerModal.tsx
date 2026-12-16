import { Html5Qrcode, Html5QrcodeScannerState } from 'html5-qrcode';
import { Camera, ImagePlus, Keyboard, Loader2, QrCode, Search, ShieldCheck, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FoodItem, MealType } from '../types';
import { getStandardProductWeightGrams } from '../utils/aiMealParser';
import { MEAL_META } from '../utils/nutrition';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  targetMeal: MealType;
  onClose: () => void;
  onProductFound: (food: FoodItem) => void;
}

type ScanTab = 'camera' | 'photo' | 'manual';

const CAM_GRANTED_STORAGE_KEY = 'yazio_cam_granted_v1';

const SAMPLE_BARCODES = [
  { code: '3017620422003', label: 'Nutella · 3017620422003' },
  { code: '3229820019307', label: "Flocons d'avoine Bjorg · 3229820019307" },
  { code: '3033710065967', label: 'Nesquik · 3033710065967' },
  { code: '3175680011480', label: 'Gerblé Sésame · 3175680011480' },
];

function loadCamGrantedFlag(): boolean {
  try {
    return localStorage.getItem(CAM_GRANTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveCamGrantedFlag(granted: boolean): void {
  try {
    if (granted) {
      localStorage.setItem(CAM_GRANTED_STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(CAM_GRANTED_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

function setReaderVideoTracksEnabled(enabled: boolean): void {
  const container = document.getElementById('yazio-qr-reader');
  const video = container?.querySelector('video');
  const stream = video?.srcObject as MediaStream | null | undefined;
  if (!stream) return;
  stream.getVideoTracks().forEach((track) => {
    track.enabled = enabled;
  });
}

function hasLiveReaderVideoTrack(): boolean {
  const container = document.getElementById('yazio-qr-reader');
  const video = container?.querySelector('video');
  const stream = video?.srcObject as MediaStream | null | undefined;
  if (!stream) return false;
  return stream.getVideoTracks().some((track) => track.readyState === 'live');
}

export function BarcodeScannerModal({
  isOpen,
  targetMeal,
  onClose,
  onProductFound,
}: BarcodeScannerModalProps) {
  const [scanTab, setScanTab] = useState<ScanTab>('camera');
  const [manualCode, setManualCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'starting' | 'active' | 'unavailable'>('idle');
  const [camGranted, setCamGranted] = useState<boolean>(loadCamGrantedFlag);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastScannedCode, setLastScannedCode] = useState('');
  const [retryCounter, setRetryCounter] = useState(0);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fetchingRef = useRef(false);
  const onProductFoundRef = useRef(onProductFound);
  const isOpenRef = useRef(isOpen);
  const scanTabRef = useRef(scanTab);

  useEffect(() => {
    onProductFoundRef.current = onProductFound;
  }, [onProductFound]);

  useEffect(() => {
    isOpenRef.current = isOpen;
    scanTabRef.current = scanTab;
  }, [isOpen, scanTab]);

  const pauseCamera = useCallback(() => {
    const instance = scannerRef.current;
    if (!instance) return;
    try {
      if (instance.getState() === Html5QrcodeScannerState.SCANNING) {
        instance.pause(true);
      }
    } catch {
      // ignore if not scanning
    }
    setReaderVideoTracksEnabled(false);
  }, []);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    scannerRef.current = null;
    try {
      const state = instance.getState();
      if (
        state === Html5QrcodeScannerState.SCANNING ||
        state === Html5QrcodeScannerState.PAUSED
      ) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // ignore cleanup error
    }
  }, []);

  const fetchOpenFoodFacts = useCallback(
    async (rawCode: string) => {
      const cleanCode = rawCode.replace(/\D/g, '').trim();
      if (!cleanCode || cleanCode.length < 6) {
        setErrorMsg('Veuillez saisir un code-barres EAN valide (8 à 13 chiffres).');
        return;
      }
      if (fetchingRef.current) return;
      fetchingRef.current = true;
      setLoading(true);
      setErrorMsg('');
      setLastScannedCode(cleanCode);

      try {
        const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(
          cleanCode
        )}.json?fields=product_name,product_name_fr,generic_name_fr,brands,quantity,serving_size,serving_quantity,image_front_small_url,nutriscore_grade,nutriments`;
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = (await response.json()) as {
          status?: number;
          product?: {
            product_name?: string;
            product_name_fr?: string;
            generic_name_fr?: string;
            brands?: string;
            quantity?: string;
            serving_size?: string;
            serving_quantity?: number | string;
            image_front_small_url?: string;
            nutriscore_grade?: string;
            nutriments?: Record<string, number | string | undefined>;
          };
        };

        if (data.status !== 1 || !data.product) {
          setErrorMsg(`Produit introuvable sur OpenFoodFacts pour le code ${cleanCode}.`);
          fetchingRef.current = false;
          setLoading(false);
          return;
        }

        const p = data.product;
        const n = p.nutriments ?? {};
        const rawKcal = Number(n['energy-kcal_100g']);
        const rawKj = Number(n['energy_100g']);
        const kcal100 = !Number.isNaN(rawKcal) && rawKcal > 0
          ? Math.round(rawKcal)
          : !Number.isNaN(rawKj) && rawKj > 0
          ? Math.round(rawKj / 4.184)
          : 0;

        const carbs100 = Math.round((Number(n.carbohydrates_100g) || 0) * 10) / 10;
        const protein100 = Math.round((Number(n.proteins_100g) || 0) * 10) / 10;
        const fat100 = Math.round((Number(n.fat_100g) || 0) * 10) / 10;
        const productName =
          p.product_name_fr?.trim() ||
          p.product_name?.trim() ||
          p.generic_name_fr?.trim() ||
          `Produit EAN ${cleanCode}`;

        const parsedServing = Number(p.serving_quantity);
        const servingSizeMatch = p.serving_size?.match(/(\d+(?:[.,]\d+)?)\s*(?:g|ml)\b/i);
        const parsedServingSize = servingSizeMatch
          ? parseFloat(servingSizeMatch[1].replace(',', '.'))
          : NaN;
        const stdWeight = getStandardProductWeightGrams(productName);
        const defaultGrams =
          !Number.isNaN(parsedServing) && parsedServing >= 5 && parsedServing <= 500
            ? Math.round(parsedServing)
            : !Number.isNaN(parsedServingSize) && parsedServingSize >= 5 && parsedServingSize <= 500
            ? Math.round(parsedServingSize)
            : stdWeight ?? 100;

        const preservedBrand = p.brands
          ? Array.from(
              new Map(
                p.brands
                  .split(',')
                  .map((b) => b.trim())
                  .filter(Boolean)
                  .map((b) => [b.toLowerCase(), b])
              ).values()
            ).join(', ')
          : '';

        const scannedFood: FoodItem = {
          id: `off_${cleanCode}`,
          name: productName,
          brand: preservedBrand || undefined,
          emoji: '🏷️',
          category: 'Scanné',
          caloriesPer100g: kcal100,
          carbsPer100g: carbs100,
          proteinPer100g: protein100,
          fatPer100g: fat100,
          defaultGrams,
          portionLabel: p.serving_size ? `${p.serving_size}` : `${defaultGrams} g`,
          imageUrl: p.image_front_small_url || undefined,
          nutriscore: p.nutriscore_grade?.toLowerCase(),
          barcode: cleanCode,
        };

        // Mettre simplement en pause (sans stopper la piste) pour ne pas redemander la permission
        pauseCamera();
        fetchingRef.current = false;
        setLoading(false);
        onProductFoundRef.current(scannedFood);
      } catch {
        setErrorMsg(
          'Impossible de joindre OpenFoodFacts pour le moment. Vérifiez votre connexion ou réessayez.'
        );
        fetchingRef.current = false;
        setLoading(false);
      }
    },
    [pauseCamera]
  );

  // Libération propre uniquement à la fermeture réelle de la page ou du composant
  useEffect(() => {
    const handlePageHide = () => {
      void stopCamera();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      void stopCamera();
    };
  }, [stopCamera]);

  // Démarrage unique de la caméra arrière, puis pause/resume sans redemander l'autorisation
  useEffect(() => {
    if (!isOpen || scanTab !== 'camera') {
      pauseCamera();
      return;
    }

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      if (cancelled || !isOpenRef.current || scanTabRef.current !== 'camera') return;
      const container = document.getElementById('yazio-qr-reader');
      if (!container) return;

      const existing = scannerRef.current;
      if (existing && hasLiveReaderVideoTrack()) {
        try {
          const state = existing.getState();
          setReaderVideoTracksEnabled(true);
          if (state === Html5QrcodeScannerState.PAUSED) {
            existing.resume();
          }
          if (!cancelled) {
            setCameraStatus('active');
          }
          return;
        } catch {
          await stopCamera();
        }
      } else if (existing) {
        await stopCamera();
      }

      if (cancelled) return;
      setCameraStatus('starting');

      try {
        const html5QrCode = new Html5Qrcode('yazio-qr-reader', { verbose: false });
        scannerRef.current = html5QrCode;
        await html5QrCode.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 230, height: 140 },
          },
          (decodedText) => {
            if (!cancelled && isOpenRef.current) {
              void fetchOpenFoodFacts(decodedText);
            }
          },
          () => {
            // callback silencieux pour chaque frame sans code détecté
          }
        );

        if (cancelled || !isOpenRef.current || scanTabRef.current !== 'camera') {
          pauseCamera();
          return;
        }

        saveCamGrantedFlag(true);
        setCamGranted(true);
        setCameraStatus('active');
      } catch {
        if (!cancelled) {
          saveCamGrantedFlag(false);
          setCamGranted(false);
          setCameraStatus('unavailable');
          scannerRef.current = null;
        }
      }
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, scanTab, retryCounter, pauseCamera, stopCamera, fetchOpenFoodFacts]);

  const handleClose = () => {
    setErrorMsg('');
    pauseCamera();
    onClose();
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setLoading(true);
    try {
      const fileScanner = new Html5Qrcode('yazio-qr-file-decoder', { verbose: false });
      const decodedText = await fileScanner.scanFile(file, false);
      fileScanner.clear();
      setLoading(false);
      await fetchOpenFoodFacts(decodedText);
    } catch {
      setLoading(false);
      setErrorMsg(
        'Aucun code-barres lisible détecté sur cette image. Essayez une photo plus nette ou saisissez le code EAN-13.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchOpenFoodFacts(manualCode);
  };

  return (
    <div
      className={
        isOpen
          ? 'fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs'
          : 'hidden'
      }
      aria-hidden={!isOpen}
      onClick={handleClose}
    >
      <div
        className="w-full max-w-[430px] max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 animate-sheet-up"
        style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-emerald-soft)', color: 'var(--accent-emerald)' }}
            >
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight">Scanner un code-barres</h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Ajout pour : {MEAL_META[targetMeal].label} · OpenFoodFacts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fermer le scanner"
            className="w-9 h-9 rounded-full flex items-center justify-center yazio-elevated"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sélecteur de mode */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl yazio-elevated mb-4">
          {[
            { id: 'camera' as ScanTab, label: 'Caméra', icon: Camera },
            { id: 'photo' as ScanTab, label: 'Photo', icon: ImagePlus },
            { id: 'manual' as ScanTab, label: 'Code EAN', icon: Keyboard },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = scanTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setErrorMsg('');
                  setScanTab(tab.id);
                }}
                className="py-2 px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                style={{
                  backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                  color: active ? 'var(--accent-emerald)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Contenu Caméra (conservé dans le DOM pour garder l'autorisation active) */}
        <div className={scanTab === 'camera' ? 'mb-4' : 'hidden'}>
          <div
            className="relative rounded-2xl overflow-hidden min-h-[230px] flex flex-col items-center justify-center"
            style={{ backgroundColor: '#090D12', border: '1px solid var(--border-color)' }}
          >
            <div id="yazio-qr-reader" className="w-full" />

            {cameraStatus === 'active' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-60 h-36 rounded-2xl border-2 border-emerald-400/80 relative overflow-hidden">
                  <div className="w-full h-0.5 bg-emerald-400 shadow-[0_0_8px_#10B981] animate-scan-line" />
                </div>
              </div>
            )}

            {cameraStatus === 'starting' && (
              <div className="p-6 text-center">
                <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-emerald-400" />
                <p className="text-xs text-slate-300">Activation de la caméra arrière...</p>
              </div>
            )}

            {cameraStatus === 'unavailable' && (
              <div className="p-5 text-center space-y-3">
                <Camera className="w-8 h-8 mx-auto text-slate-400" />
                <div>
                  <p className="text-sm font-semibold text-white">Caméra indisponible sur cet appareil</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Autorisez la caméra dans Safari ou utilisez l’import photo / la saisie du code EAN-13.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 justify-center">
                  <button
                    type="button"
                    onClick={() => setRetryCounter((c) => c + 1)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-slate-700"
                  >
                    Réessayer
                  </button>
                  <button
                    type="button"
                    onClick={() => setScanTab('photo')}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white"
                    style={{ backgroundColor: 'var(--accent-blue)' }}
                  >
                    Importer une photo
                  </button>
                  <button
                    type="button"
                    onClick={() => setScanTab('manual')}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white"
                    style={{ backgroundColor: 'var(--accent-emerald)' }}
                  >
                    Saisir EAN-13
                  </button>
                </div>
              </div>
            )}
          </div>

          {camGranted && cameraStatus === 'active' && (
            <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent-emerald)' }} />
              <span>Caméra active (autorisation mémorisée pour la session)</span>
            </div>
          )}
        </div>

        {/* Contenu Photo Galerie */}
        {scanTab === 'photo' && (
          <div className="mb-4">
            <div id="yazio-qr-file-decoder" className="hidden" />
            <label
              className="flex flex-col items-center justify-center gap-2.5 p-6 rounded-2xl border-2 border-dashed cursor-pointer text-center transition-colors"
              style={{
                borderColor: 'var(--accent-emerald)',
                backgroundColor: 'var(--accent-emerald-soft)',
              }}
            >
              <ImagePlus className="w-8 h-8" style={{ color: 'var(--accent-emerald)' }} />
              <div>
                <p className="text-sm font-bold">Choisir une photo de code-barres</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Galerie iPhone ou appareil photo (EAN-13, EAN-8, QR)
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
          </div>
        )}

        {/* Contenu Saisie manuelle EAN-13 */}
        {scanTab === 'manual' && (
          <form onSubmit={handleManualSubmit} className="mb-4 space-y-3">
            <div>
              <label className="text-xs font-semibold block mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Numéro de code-barres (EAN-13 / EAN-8)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Ex : 3017620422003"
                  className="flex-1 px-3.5 py-3 rounded-2xl text-sm font-semibold tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)' }}
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 rounded-2xl font-bold text-sm text-white flex items-center gap-1.5 shrink-0"
                  style={{ backgroundColor: 'var(--accent-emerald)' }}
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  Chercher
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Statut chargement API OpenFoodFacts */}
        {loading && (
          <div className="flex items-center justify-center gap-2 p-3 rounded-xl yazio-elevated mb-3 text-xs font-semibold">
            <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--accent-emerald)' }} />
            Recherche OpenFoodFacts pour {lastScannedCode}...
          </div>
        )}

        {/* Erreur */}
        {errorMsg && (
          <div
            className="p-3 rounded-xl text-xs font-semibold mb-3"
            style={{ backgroundColor: 'var(--accent-danger-soft)', color: 'var(--accent-danger)' }}
          >
            {errorMsg}
          </div>
        )}

        {/* Exemples rapides OpenFoodFacts */}
        <div className="pt-3 border-t" style={{ borderColor: 'var(--border-color)' }}>
          <p className="text-[11px] font-semibold mb-2" style={{ color: 'var(--text-muted)' }}>
            Tester en direct avec un vrai produit français (API OpenFoodFacts) :
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_BARCODES.map((sample) => (
              <button
                key={sample.code}
                type="button"
                onClick={() => {
                  setScanTab('manual');
                  setManualCode(sample.code);
                  void fetchOpenFoodFacts(sample.code);
                }}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium yazio-elevated transition-transform active:scale-95"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
