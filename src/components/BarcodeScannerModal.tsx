import {
  Camera,
  Focus,
  ImagePlus,
  Keyboard,
  Loader2,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useYazio } from '../context/YazioContext';
import type { FoodItem, MealType } from '../types';
import {
  decodeBarcodeFromFile,
  decodeVideoFrame,
  isNativeBarcodeDetectorActive,
  playScanSuccessFeedback,
  warmupBarcodeEngine,
} from '../utils/barcodeEngine';
import { cacheBarcodeProduct, lookupBarcodeProduct } from '../utils/barcodeLookup';
import { MEAL_META } from '../utils/nutrition';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  targetMeal: MealType;
  onClose: () => void;
  onProductFound: (food: FoodItem) => void;
}

type ScanTab = 'camera' | 'photo' | 'manual';

interface ExtendedTrackCapabilities extends MediaTrackCapabilities {
  focusMode?: string[];
  torch?: boolean;
  zoom?: { min?: number; max?: number; step?: number };
}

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

export function BarcodeScannerModal({
  isOpen,
  targetMeal,
  onClose,
  onProductFound,
}: BarcodeScannerModalProps) {
  const { allFoods } = useYazio();
  const [scanTab, setScanTab] = useState<ScanTab>('camera');
  const [manualCode, setManualCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'starting' | 'active' | 'unavailable'>('idle');
  const [camGranted, setCamGranted] = useState<boolean>(loadCamGrantedFlag);
  const [nativeFastPath, setNativeFastPath] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastScannedCode, setLastScannedCode] = useState('');
  const [retryCounter, setRetryCounter] = useState(0);

  // Contrôles pro caméra (torche, zoom, focus tactile)
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [zoomLevels, setZoomLevels] = useState<number[]>([]);
  const [activeZoom, setActiveZoom] = useState<number>(1);
  const [focusTap, setFocusTap] = useState<{ x: number; y: number; key: number } | null>(null);

  // Création rapide 1-clic si le produit est absent d'OpenFoodFacts
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [quickName, setQuickName] = useState('');
  const [quickBrand, setQuickBrand] = useState('');
  const [quickKcal, setQuickKcal] = useState('200');
  const [quickProtein, setQuickProtein] = useState('8');
  const [quickCarbs, setQuickCarbs] = useState('22');
  const [quickFat, setQuickFat] = useState('8');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const scanLoopActiveRef = useRef(false);
  const decodingRef = useRef(false);
  const fetchingRef = useRef(false);
  const cooldownRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const allFoodsRef = useRef(allFoods);
  const onProductFoundRef = useRef(onProductFound);
  const isOpenRef = useRef(isOpen);
  const scanTabRef = useRef(scanTab);

  useEffect(() => {
    allFoodsRef.current = allFoods;
    onProductFoundRef.current = onProductFound;
  }, [allFoods, onProductFound]);

  useEffect(() => {
    isOpenRef.current = isOpen;
    scanTabRef.current = scanTab;
  }, [isOpen, scanTab]);

  // Pré-chauffage silencieux du module WASM au montage
  useEffect(() => {
    void warmupBarcodeEngine().then(() => {
      setNativeFastPath(isNativeBarcodeDetectorActive());
    });
  }, []);

  const pauseCamera = useCallback(() => {
    scanLoopActiveRef.current = false;
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    const stream = streamRef.current;
    if (stream) {
      stream.getVideoTracks().forEach((track) => {
        try {
          const caps = (track.getCapabilities?.() ?? {}) as ExtendedTrackCapabilities;
          if (caps.torch) {
            void track
              .applyConstraints({
                advanced: [{ torch: false } as unknown as MediaTrackConstraintSet],
              })
              .catch(() => undefined);
          }
        } catch {
          // ignore
        }
        track.enabled = false;
      });
    }
    setTorchEnabled(false);

    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
  }, []);

  const stopCamera = useCallback(() => {
    scanLoopActiveRef.current = false;
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleLookupCode = useCallback(
    async (rawCode: string) => {
      const cleanCode = rawCode.replace(/\D/g, '').trim() || rawCode.trim();
      if (!cleanCode || cleanCode.length < 4) {
        setErrorMsg('Veuillez saisir un code-barres EAN valide (8 à 13 chiffres).');
        return;
      }
      if (fetchingRef.current) return;
      fetchingRef.current = true;
      setLoading(true);
      setErrorMsg('');
      setNotFoundCode(null);
      setLastScannedCode(cleanCode);

      try {
        const result = await lookupBarcodeProduct(cleanCode, allFoodsRef.current);
        fetchingRef.current = false;
        setLoading(false);

        if (!result) {
          setNotFoundCode(cleanCode);
          setQuickName('');
          setQuickBrand('');
          return;
        }

        pauseCamera();
        onProductFoundRef.current(result.food);
      } catch {
        fetchingRef.current = false;
        setLoading(false);
        setErrorMsg(
          'Impossible de joindre OpenFoodFacts pour le moment. Vérifiez votre connexion ou saisissez le produit ci-dessous.'
        );
        setNotFoundCode(cleanCode);
      }
    },
    [pauseCamera]
  );

  // Libération définitive uniquement au déchargement complet de la page
  useEffect(() => {
    const handlePageHide = () => {
      stopCamera();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      stopCamera();
    };
  }, [stopCamera]);

  // Démarrage unique de la caméra arrière HD + boucle rAF ~20 FPS
  useEffect(() => {
    if (!isOpen || scanTab !== 'camera') {
      const t = window.setTimeout(() => pauseCamera(), 0);
      return () => window.clearTimeout(t);
    }

    let cancelled = false;

    const startScanLoop = () => {
      scanLoopActiveRef.current = true;
      let frameCount = 0;
      let lastTick = 0;

      const step = () => {
        if (cancelled || !scanLoopActiveRef.current || !isOpenRef.current || scanTabRef.current !== 'camera') {
          return;
        }

        const now = performance.now();
        const video = videoRef.current;
        const canvas = canvasRef.current;

        if (video && canvas && !decodingRef.current && !fetchingRef.current && now - lastTick >= 50) {
          decodingRef.current = true;
          lastTick = now;
          frameCount += 1;
          const useFullFrame = frameCount % 3 === 0;

          void decodeVideoFrame(video, canvas, useFullFrame)
            .then((decoded) => {
              if (!decoded || cancelled || !scanLoopActiveRef.current || !isOpenRef.current) {
                return;
              }
              const cd = cooldownRef.current;
              if (cd.code === decoded && performance.now() - cd.at < 2500) {
                return;
              }
              cooldownRef.current = { code: decoded, at: performance.now() };
              playScanSuccessFeedback();
              pauseCamera();
              void handleLookupCode(decoded);
            })
            .catch(() => undefined)
            .finally(() => {
              decodingRef.current = false;
            });
        }

        rafIdRef.current = window.requestAnimationFrame(step);
      };

      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
      rafIdRef.current = window.requestAnimationFrame(step);
    };

    const setupTrackControls = (track: MediaStreamTrack) => {
      try {
        const caps = (track.getCapabilities?.() ?? {}) as ExtendedTrackCapabilities;
        setTorchSupported(Boolean(caps.torch));

        if (caps.focusMode?.includes('continuous')) {
          void track
            .applyConstraints({
              advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet],
            })
            .catch(() => undefined);
        }

        if (
          caps.zoom &&
          typeof caps.zoom.min === 'number' &&
          typeof caps.zoom.max === 'number' &&
          caps.zoom.max > caps.zoom.min
        ) {
          const minZ = caps.zoom.min;
          const maxZ = caps.zoom.max;
          const levels = Array.from(
            new Set(
              [1, 1.5, 2].map((z) =>
                Math.round(Math.min(maxZ, Math.max(minZ, z)) * 10) / 10
              )
            )
          );
          setZoomLevels(levels.length > 1 ? levels : []);
          const currentSettings = (track.getSettings?.() ?? {}) as { zoom?: number };
          setActiveZoom(currentSettings.zoom ?? levels[0] ?? 1);
        } else {
          setZoomLevels([]);
        }
      } catch {
        setTorchSupported(false);
        setZoomLevels([]);
      }
    };

    const timer = window.setTimeout(async () => {
      if (cancelled || !isOpenRef.current || scanTabRef.current !== 'camera') return;
      const video = videoRef.current;
      if (!video) return;

      void warmupBarcodeEngine().then(() => {
        if (!cancelled) {
          setNativeFastPath(isNativeBarcodeDetectorActive());
        }
      });

      const existing = streamRef.current;
      const liveTrack = existing?.getVideoTracks().find((t) => t.readyState === 'live');
      if (existing && liveTrack) {
        try {
          existing.getVideoTracks().forEach((t) => {
            t.enabled = true;
          });
          if (video.srcObject !== existing) {
            video.srcObject = existing;
          }
          await video.play();
          if (!cancelled && isOpenRef.current && scanTabRef.current === 'camera') {
            setupTrackControls(liveTrack);
            setCameraStatus('active');
            startScanLoop();
          }
          return;
        } catch {
          stopCamera();
        }
      } else if (existing) {
        stopCamera();
      }

      if (cancelled) return;
      setCameraStatus('starting');

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('CAMERA_UNSUPPORTED');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920, min: 640 },
            height: { ideal: 1080, min: 480 },
          },
          audio: false,
        });

        if (cancelled || !isOpenRef.current || scanTabRef.current !== 'camera') {
          streamRef.current = stream;
          pauseCamera();
          return;
        }

        streamRef.current = stream;
        video.srcObject = stream;
        await video.play();

        const primaryTrack = stream.getVideoTracks()[0];
        if (primaryTrack) {
          setupTrackControls(primaryTrack);
        }

        saveCamGrantedFlag(true);
        setCamGranted(true);
        setCameraStatus('active');
        startScanLoop();
      } catch {
        if (!cancelled) {
          saveCamGrantedFlag(false);
          setCamGranted(false);
          setCameraStatus('unavailable');
        }
      }
    }, 30);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, scanTab, retryCounter, pauseCamera, stopCamera, handleLookupCode]);

  const handleClose = () => {
    setErrorMsg('');
    setNotFoundCode(null);
    pauseCamera();
    onClose();
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as unknown as MediaTrackConstraintSet],
      });
      setTorchEnabled(next);
    } catch {
      setTorchEnabled(false);
    }
  };

  const handleSelectZoom = async (zoomVal: number) => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: zoomVal } as unknown as MediaTrackConstraintSet],
      });
      setActiveZoom(zoomVal);
    } catch {
      // ignore if rejected
    }
  };

  const handleTapFocus = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    const key = Date.now();
    setFocusTap({ x, y, key });
    window.setTimeout(() => {
      setFocusTap((prev) => (prev && prev.key === key ? null : prev));
    }, 750);

    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const caps = (track.getCapabilities?.() ?? {}) as ExtendedTrackCapabilities;
      if (caps.focusMode?.includes('single-shot')) {
        void track
          .applyConstraints({
            advanced: [{ focusMode: 'single-shot' } as unknown as MediaTrackConstraintSet],
          })
          .then(() => {
            if (caps.focusMode?.includes('continuous')) {
              window.setTimeout(() => {
                void track
                  .applyConstraints({
                    advanced: [{ focusMode: 'continuous' } as unknown as MediaTrackConstraintSet],
                  })
                  .catch(() => undefined);
              }, 420);
            }
          })
          .catch(() => undefined);
      }
    } catch {
      // ignore
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setNotFoundCode(null);
    setLoading(true);
    try {
      const decoded = await decodeBarcodeFromFile(file);
      setLoading(false);
      if (!decoded) {
        setErrorMsg(
          'Aucun code-barres lisible détecté sur cette image. Essayez une photo plus nette ou saisissez le code EAN-13.'
        );
        return;
      }
      playScanSuccessFeedback();
      await handleLookupCode(decoded);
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
    void handleLookupCode(manualCode);
  };

  const handleQuickCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!notFoundCode) return;
    const cleanName = quickName.trim() || `Produit EAN ${notFoundCode}`;
    const kcal = Math.max(0, Math.round(parseFloat(quickKcal.replace(',', '.')) || 0));
    const protein = Math.max(0, Math.round((parseFloat(quickProtein.replace(',', '.')) || 0) * 10) / 10);
    const carbs = Math.max(0, Math.round((parseFloat(quickCarbs.replace(',', '.')) || 0) * 10) / 10);
    const fat = Math.max(0, Math.round((parseFloat(quickFat.replace(',', '.')) || 0) * 10) / 10);

    const createdFood: FoodItem = {
      id: `off_${notFoundCode}`,
      name: cleanName,
      brand: quickBrand.trim() || undefined,
      emoji: '🏷️',
      category: 'Scanné',
      caloriesPer100g: kcal,
      carbsPer100g: carbs,
      proteinPer100g: protein,
      fatPer100g: fat,
      defaultGrams: 100,
      portionLabel: '100 g',
      barcode: notFoundCode,
    };

    cacheBarcodeProduct(createdFood);
    setNotFoundCode(null);
    setErrorMsg('');
    pauseCamera();
    onProductFoundRef.current(createdFood);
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
                Ajout pour : {MEAL_META[targetMeal].label} · WASM Ultra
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
                  setNotFoundCode(null);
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

        {/* Canvas caché pour capture des frames vidéo */}
        <canvas ref={canvasRef} className="hidden" />

        {/* Contenu Caméra haute vitesse */}
        <div className={scanTab === 'camera' ? 'mb-4' : 'hidden'}>
          <div
            onClick={cameraStatus === 'active' ? handleTapFocus : undefined}
            className="relative rounded-2xl overflow-hidden min-h-[240px] flex flex-col items-center justify-center select-none"
            style={{ backgroundColor: '#090D12', border: '1px solid var(--border-color)' }}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={
                cameraStatus === 'active'
                  ? 'w-full h-[250px] object-cover block'
                  : 'w-full h-0 opacity-0 pointer-events-none'
              }
            />

            {cameraStatus === 'active' && (
              <>
                {/* Cadre de visée */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-64 h-36 rounded-2xl border-2 border-emerald-400/85 relative overflow-hidden shadow-[0_0_0_9999px_rgba(0,0,0,0.34)]">
                    <div className="w-full h-0.5 bg-emerald-400 shadow-[0_0_8px_#10B981] animate-scan-line" />
                  </div>
                </div>

                {/* Cible tactile autofocus */}
                {focusTap && (
                  <div
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-full border-2 border-emerald-400 flex items-center justify-center animate-ping"
                    style={{ left: `${focusTap.x}%`, top: `${focusTap.y}%` }}
                  >
                    <Focus className="w-4 h-4 text-emerald-300" />
                  </div>
                )}

                {/* Overlay contrôles caméra (torche + zoom) */}
                <div
                  className="absolute top-2.5 right-2.5 flex items-center gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {zoomLevels.length > 0 && (
                    <div className="flex items-center gap-1 p-1 rounded-full bg-black/60 backdrop-blur-xs">
                      {zoomLevels.map((z) => {
                        const isCur = Math.abs(activeZoom - z) < 0.15;
                        return (
                          <button
                            key={z}
                            type="button"
                            onClick={() => void handleSelectZoom(z)}
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums transition-colors"
                            style={{
                              backgroundColor: isCur ? 'var(--accent-emerald)' : 'transparent',
                              color: '#FFFFFF',
                            }}
                          >
                            {z}×
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {torchSupported && (
                    <button
                      type="button"
                      onClick={() => void handleToggleTorch()}
                      aria-label={torchEnabled ? 'Éteindre le flash' : 'Allumer le flash'}
                      className="w-8 h-8 rounded-full flex items-center justify-center bg-black/60 backdrop-blur-xs text-white"
                      style={
                        torchEnabled
                          ? { backgroundColor: 'var(--accent-amber)', color: '#111827' }
                          : undefined
                      }
                    >
                      {torchEnabled ? <Zap className="w-4 h-4" /> : <ZapOff className="w-4 h-4" />}
                    </button>
                  )}
                </div>

                <div className="pointer-events-none absolute bottom-2 inset-x-0 text-center">
                  <span className="px-2.5 py-0.5 rounded-full bg-black/55 text-[10px] font-medium text-slate-200">
                    Touchez l’écran pour refaire la mise au point
                  </span>
                </div>
              </>
            )}

            {cameraStatus === 'starting' && (
              <div className="p-6 text-center">
                <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-emerald-400" />
                <p className="text-xs text-slate-300">Activation de la caméra Full HD...</p>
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
              <span>
                {nativeFastPath
                  ? 'Moteur natif + WASM haute vitesse · Autorisation mémorisée'
                  : 'Moteur WASM haute vitesse · Autorisation mémorisée'}
              </span>
            </div>
          )}
        </div>

        {/* Contenu Photo Galerie */}
        {scanTab === 'photo' && (
          <div className="mb-4">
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
                  Galerie iPhone ou appareil photo (EAN-13, EAN-8, UPC, DataBar, QR)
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
                Numéro de code-barres (EAN-13 / EAN-8 / UPC)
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
            Recherche rapide pour {lastScannedCode}...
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

        {/* Formulaire création rapide si code absent d'OpenFoodFacts */}
        {notFoundCode && (
          <form
            onSubmit={handleQuickCreateSubmit}
            className="p-3.5 rounded-2xl yazio-elevated mb-3 space-y-2.5"
            style={{ border: '1px solid var(--border-color)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold">Produit absent d’OpenFoodFacts</p>
                <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  Ajouter ce code ({notFoundCode}) pour l’enregistrer à vie
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNotFoundCode(null);
                  setErrorMsg('');
                  setRetryCounter((c) => c + 1);
                }}
                className="shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-semibold yazio-surface"
                style={{ color: 'var(--accent-emerald)', border: '1px solid var(--border-color)' }}
              >
                Scanner un autre
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder="Nom du produit *"
                className="px-3 py-2 rounded-xl text-xs outline-none"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
              />
              <input
                type="text"
                value={quickBrand}
                onChange={(e) => setQuickBrand(e.target.value)}
                placeholder="Marque (optionnelle)"
                className="px-3 py-2 rounded-xl text-xs outline-none"
                style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
              />
            </div>

            <div className="grid grid-cols-4 gap-1.5 text-[10px]">
              <div>
                <label className="block mb-0.5 font-semibold" style={{ color: 'var(--text-muted)' }}>
                  kcal /100g
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={quickKcal}
                  onChange={(e) => setQuickKcal(e.target.value.replace(/[^0-9.,]/g, ''))}
                  className="w-full px-2 py-1.5 rounded-lg text-xs font-bold tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                />
              </div>
              <div>
                <label className="block mb-0.5 font-semibold" style={{ color: 'var(--accent-emerald)' }}>
                  Prot. (g)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={quickProtein}
                  onChange={(e) => setQuickProtein(e.target.value.replace(/[^0-9.,]/g, ''))}
                  className="w-full px-2 py-1.5 rounded-lg text-xs font-bold tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                />
              </div>
              <div>
                <label className="block mb-0.5 font-semibold" style={{ color: 'var(--accent-blue)' }}>
                  Gluc. (g)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={quickCarbs}
                  onChange={(e) => setQuickCarbs(e.target.value.replace(/[^0-9.,]/g, ''))}
                  className="w-full px-2 py-1.5 rounded-lg text-xs font-bold tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                />
              </div>
              <div>
                <label className="block mb-0.5 font-semibold" style={{ color: 'var(--accent-amber)' }}>
                  Lip. (g)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={quickFat}
                  onChange={(e) => setQuickFat(e.target.value.replace(/[^0-9.,]/g, ''))}
                  className="w-full px-2 py-1.5 rounded-lg text-xs font-bold tabular-nums outline-none"
                  style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5"
              style={{ backgroundColor: 'var(--accent-emerald)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              Enregistrer et ajouter ({notFoundCode})
            </button>
          </form>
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
                onClick={() => void handleLookupCode(sample.code)}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium yazio-elevated transition-transform active:scale-95"
                style={{ color: 'var(--text-secondary)' }}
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
