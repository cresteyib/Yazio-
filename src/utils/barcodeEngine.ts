import {
  prepareZXingModule,
  purgeZXingModule,
  readBarcodes,
  type ReaderOptions,
  type ReadInputBarcodeFormat,
} from 'zxing-wasm/reader';
import zxingReaderWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { isIOSDevice } from './mediaSession';

const ZXING_FORMATS: ReadInputBarcodeFormat[] = [
  'EAN13',
  'EAN8',
  'UPCA',
  'UPCE',
  'Code128',
  'ITF',
  'DataBar',
  'DataBarExp',
  'DataBarLtd',
  'QRCode',
];

const VIDEO_READER_OPTIONS: ReaderOptions = {
  formats: ZXING_FORMATS,
  tryHarder: true,
  tryRotate: true,
  tryInvert: true,
  tryDownscale: true,
  binarizer: 'LocalAverage',
  minLineCount: 2,
  maxNumberOfSymbols: 1,
};

const FILE_READER_OPTIONS: ReaderOptions = {
  formats: ZXING_FORMATS,
  tryHarder: true,
  tryRotate: true,
  tryInvert: true,
  tryDownscale: true,
  binarizer: 'LocalAverage',
  maxNumberOfSymbols: 2,
};

interface NativeDetectedBarcode {
  rawValue?: string;
  format?: string;
}

interface NativeBarcodeDetectorLike {
  detect: (source: CanvasImageSource) => Promise<NativeDetectedBarcode[]>;
}

interface NativeBarcodeDetectorCtor {
  new (options?: { formats?: string[] }): NativeBarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

let wasmInitPromise: Promise<void> | null = null;
let nativeDetectorPromise: Promise<NativeBarcodeDetectorLike | null> | null = null;
let nativeDetectorActive = false;

function ensureEngineReady(): Promise<void> {
  if (!wasmInitPromise) {
    wasmInitPromise = prepareZXingModule({
      overrides: {
        locateFile: () => zxingReaderWasmUrl,
      },
      fireImmediately: true,
    })
      .then(() => undefined)
      .catch((err) => {
        purgeZXingModule();
        wasmInitPromise = null;
        throw err;
      });
  }
  return wasmInitPromise;
}

async function getNativeDetector(): Promise<NativeBarcodeDetectorLike | null> {
  if (nativeDetectorPromise) return nativeDetectorPromise;

  nativeDetectorPromise = (async () => {
    if (typeof window === 'undefined') return null;
    const w = window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor };
    const Ctor = w.BarcodeDetector;
    if (!Ctor) return null;

    try {
      const supported = (await Ctor.getSupportedFormats?.()) ?? [];
      if (!supported.includes('ean_13') || !supported.includes('ean_8')) {
        return null;
      }
      const wanted = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf', 'qr_code'];
      const formats = wanted.filter((f) => supported.includes(f));
      if (formats.length === 0) return null;
      const detector = new Ctor({ formats });
      nativeDetectorActive = true;
      return detector;
    } catch {
      return null;
    }
  })();

  return nativeDetectorPromise;
}

export async function warmupBarcodeEngine(): Promise<void> {
  await Promise.allSettled([ensureEngineReady(), getNativeDetector()]);
}

export function isNativeBarcodeDetectorActive(): boolean {
  return nativeDetectorActive;
}

/**
 * Normalise les chaînes GS1 / DataBar (ex: "(01)03017620422003", "]C101...") vers un EAN-13/GTIN exploitable
 */
export function normalizeScannedBarcode(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^\][A-Za-z0-9]{2}/, '')
    .split('\u001d')
    .join('');

  const parenGtinMatch = cleaned.match(/\(01\)(\d{14})/);
  if (parenGtinMatch) {
    const gtin = parenGtinMatch[1];
    return gtin.startsWith('0') ? gtin.slice(1) : gtin;
  }

  const aiGtinMatch = cleaned.match(/^01(\d{14})(?:$|[^\d])/);
  if (aiGtinMatch) {
    const gtin = aiGtinMatch[1];
    return gtin.startsWith('0') ? gtin.slice(1) : gtin;
  }

  // URL éventuelle d'un QR code contenant un code EAN-13 / EAN-8
  if (/^https?:\/\//i.test(cleaned)) {
    const urlEanMatch = cleaned.match(/(?:^|[^\d])(\d{13}|\d{8})(?:$|[^\d])/);
    if (urlEanMatch) {
      return urlEanMatch[1];
    }
  }

  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length >= 6 && /^[\d\s-]+$/.test(cleaned)) {
    if (digitsOnly.length === 14 && digitsOnly.startsWith('0')) {
      return digitsOnly.slice(1);
    }
    return digitsOnly;
  }

  return digitsOnly || cleaned;
}

function hasValidGs1CheckDigit(digits: string): boolean {
  if (!/^\d+$/.test(digits) || digits.length < 2) return false;
  const checkDigit = Number(digits[digits.length - 1]);
  let sum = 0;
  let weight = 3;
  for (let i = digits.length - 2; i >= 0; i -= 1) {
    sum += Number(digits[i]) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  const computed = (10 - (sum % 10)) % 10;
  return computed === checkDigit;
}

/**
 * Rejette immédiatement les lectures fantômes (checksum GS1 Modulo-10 obligatoire sur EAN-8, UPC-A, EAN-13, GTIN-14)
 */
export function isValidRetailBarcode(code: string, format?: string): boolean {
  const clean = code.trim();
  if (!clean) return false;

  const fmt = (format ?? '').toLowerCase();
  if ((fmt === 'upce' || fmt === 'upc_e') && /^\d{6,8}$/.test(clean)) {
    return true;
  }

  if (/^\d+$/.test(clean)) {
    if (
      clean.length === 8 ||
      clean.length === 12 ||
      clean.length === 13 ||
      clean.length === 14
    ) {
      return hasValidGs1CheckDigit(clean);
    }
    if (fmt && fmt !== 'ean13' && fmt !== 'ean8' && fmt !== 'ean_13' && fmt !== 'ean_8') {
      return clean.length >= 6;
    }
    return false;
  }

  return Boolean(fmt && !fmt.includes('ean') && !fmt.includes('upc') && clean.length >= 4);
}

/**
 * Décode une frame vidéo (<video>) sur zone centrale rapide (82%x50%) ou pleine image (1 frame sur 3)
 */
export async function decodeVideoFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  fullFrame: boolean
): Promise<string | null> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (vw === 0 || vh === 0 || video.readyState < 2) {
    return null;
  }

  const sx = fullFrame ? 0 : Math.round(vw * 0.09);
  const sy = fullFrame ? 0 : Math.round(vh * 0.25);
  const sw = fullFrame ? vw : Math.max(1, Math.round(vw * 0.82));
  const sh = fullFrame ? vh : Math.max(1, Math.round(vh * 0.5));

  const maxTargetWidth = fullFrame ? 1024 : 960;
  const scale = sw > maxTargetWidth ? maxTargetWidth / sw : 1;
  const tw = Math.max(1, Math.round(sw * scale));
  const th = Math.max(1, Math.round(sh * scale));

  if (canvas.width !== tw) canvas.width = tw;
  if (canvas.height !== th) canvas.height = th;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, tw, th);

  const nativeDetector = await getNativeDetector();
  if (nativeDetector) {
    try {
      const nativeResults = await nativeDetector.detect(canvas);
      for (const hit of nativeResults) {
        if (!hit.rawValue) continue;
        const normalized = normalizeScannedBarcode(hit.rawValue);
        if (isValidRetailBarcode(normalized, hit.format)) {
          return normalized;
        }
      }
    } catch {
      // Basculer silencieusement sur zxing-wasm
    }
  }

  await ensureEngineReady();
  const imageData = ctx.getImageData(0, 0, tw, th);
  const results = await readBarcodes(imageData, VIDEO_READER_OPTIONS);

  for (const res of results) {
    if (!res.text) continue;
    const normalized = normalizeScannedBarcode(res.text);
    if (isValidRetailBarcode(normalized, res.format)) {
      return normalized;
    }
  }

  return null;
}

async function fileToResizedCanvas(file: File, maxEdge: number): Promise<HTMLCanvasElement | null> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      return canvas;
    } catch {
      // Repli HTMLImageElement
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    const scale = Math.min(
      1,
      maxEdge / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height)
    );
    canvas.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function decodeBarcodeFromFile(file: File): Promise<string | null> {
  // 1. Décodage direct du fichier via zxing-wasm
  try {
    await ensureEngineReady();
    const directResults = await readBarcodes(file, FILE_READER_OPTIONS);
    for (const res of directResults) {
      if (!res.text) continue;
      const normalized = normalizeScannedBarcode(res.text);
      if (isValidRetailBarcode(normalized, res.format)) {
        return normalized;
      }
    }
  } catch {
    // Repli sur canvas redimensionné (HEIC / photos 12-48 MP iPhone)
  }

  // 2. Replis multi-échelles (1600 px puis 1024 px) avec détecteur natif + zxing-wasm
  const nativeDetector = await getNativeDetector();
  for (const maxEdge of [1600, 1024]) {
    const canvas = await fileToResizedCanvas(file, maxEdge);
    if (!canvas) continue;

    if (nativeDetector) {
      try {
        const nativeResults = await nativeDetector.detect(canvas);
        for (const hit of nativeResults) {
          if (!hit.rawValue) continue;
          const normalized = normalizeScannedBarcode(hit.rawValue);
          if (isValidRetailBarcode(normalized, hit.format)) {
            return normalized;
          }
        }
      } catch {
        // Poursuivre avec zxing-wasm
      }
    }

    try {
      await ensureEngineReady();
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) continue;
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const fallbackResults = await readBarcodes(imageData, FILE_READER_OPTIONS);
      for (const res of fallbackResults) {
        if (!res.text) continue;
        const normalized = normalizeScannedBarcode(res.text);
        if (isValidRetailBarcode(normalized, res.format)) {
          return normalized;
        }
      }
    } catch {
      // Essayer l'échelle suivante
    }
  }

  return null;
}

export function playScanSuccessFeedback(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(35);
    }
  } catch {
    // ignore vibration errors
  }

  // Évite de basculer AVAudioSession iOS en mode Playback (ce qui fige ensuite webkitSpeechRecognition)
  if (isIOSDevice()) {
    return;
  }

  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1760, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.065);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.07);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 180);
  } catch {
    // AudioContext bloqué en mode silencieux
  }
}
