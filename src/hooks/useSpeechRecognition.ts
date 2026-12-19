import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isIOSDevice,
  isStandalonePWA,
  registerMicReleaser,
  releaseActiveCamera,
} from '../utils/mediaSession';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((ev: Event) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: ((ev: Event) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

const MIC_GRANTED_STORAGE_KEY = 'yazio_mic_granted_v1';
const MAX_EMPTY_RESTARTS = 3;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function loadMicGrantedFlag(): boolean {
  try {
    return localStorage.getItem(MIC_GRANTED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMicGrantedFlag(granted: boolean): void {
  try {
    if (granted) {
      localStorage.setItem(MIC_GRANTED_STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(MIC_GRANTED_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

function mapSpeechErrorFr(code: string): string {
  const standaloneIos = isIOSDevice() && isStandalonePWA();
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      if (standaloneIos) {
        return 'Accès au micro bloqué sur iPhone en mode écran d’accueil. Vérifiez Réglages iOS > Safari > Microphone > Autoriser, ouvrez dans Safari ou utilisez le micro du clavier iPhone.';
      }
      return 'Accès au microphone refusé. Sur iPhone : touchez aA / réglages du site > Microphone > Autoriser (et activez Dictée dans Réglages > Clavier), ou utilisez le micro du clavier.';
    case 'no-speech':
      return '';
    case 'audio-capture':
      return 'Aucun microphone détecté ou micro occupé par une autre application.';
    case 'network':
      return 'La dictée vocale nécessite une connexion active.';
    case 'aborted':
      return '';
    default:
      return 'Impossible de capter votre voix. Réessayez ou utilisez le micro du clavier.';
  }
}

const NUTRITION_SCORING_REGEX =
  /\b(?:skyr|myrtill|gervais|bjorg|danone|yoplait|hipro|yopro|lactel|whey|quinoa|avocat|poulet|yaourt|petit[- ]suisse|flocons|avoine|banane|pomme|riz|oeuf|œuf)\b/i;

function scoreTranscriptAlternative(text: string): number {
  let score = 0;
  if (/\d/.test(text)) score += 3;
  if (/\b(?:g|gr|grammes?|ml|cl|kg|pi[èe]ces?|tranches?)\b/i.test(text)) score += 4;
  if (NUTRITION_SCORING_REGEX.test(text)) score += 3;
  return score;
}

function pickBestAlternative(res: SpeechRecognitionResultLike): string {
  const bestDefault = res[0]?.transcript?.trim() ?? '';
  if (!res.isFinal || res.length <= 1) {
    return bestDefault;
  }

  let bestText = bestDefault;
  let bestScore = scoreTranscriptAlternative(bestDefault) + (res[0]?.confidence ?? 0.5);

  for (let i = 1; i < Math.min(3, res.length); i += 1) {
    const candidate = res[i]?.transcript?.trim() ?? '';
    if (!candidate) continue;
    const score = scoreTranscriptAlternative(candidate) + (res[i]?.confidence ?? 0.3);
    if (score > bestScore + 1.5) {
      bestScore = score;
      bestText = candidate;
    }
  }
  return bestText;
}

function mergeCommittedAndSegment(prefix: string, nextSegment: string): string {
  const p = prefix.trim();
  const s = nextSegment.trim();
  if (!p) return s;
  if (!s) return p;

  const pLower = p.toLowerCase();
  const sLower = s.toLowerCase();
  if (sLower.startsWith(pLower)) return s;
  if (pLower.endsWith(sLower)) return p;

  // Évite la duplication partielle aux bornes lors du redémarrage sur Android Chrome
  const pWords = p.split(/\s+/);
  const sWords = s.split(/\s+/);
  const maxOverlap = Math.min(4, pWords.length, sWords.length);
  for (let k = maxOverlap; k >= 1; k -= 1) {
    const pTail = pWords.slice(-k).join(' ').toLowerCase();
    const sHead = sWords.slice(0, k).join(' ').toLowerCase();
    if (pTail === sHead) {
      return [...pWords, ...sWords.slice(k)].join(' ');
    }
  }

  return `${p}, ${s}`;
}

export interface StartListeningOptions {
  initialText?: string;
  onTranscript?: (text: string) => void;
  onComplete?: (finalText: string) => void;
}

function detachAndAbort(instance: SpeechRecognitionInstance | null): void {
  if (!instance) return;
  instance.onstart = null;
  instance.onresult = null;
  instance.onerror = null;
  instance.onend = null;
  try {
    instance.abort();
  } catch {
    try {
      instance.stop();
    } catch {
      // ignore
    }
  }
}

export function useSpeechRecognition() {
  const [isSupported] = useState<boolean>(() => getSpeechRecognitionConstructor() !== null);
  const [isListening, setIsListening] = useState(false);
  const [micGranted, setMicGranted] = useState<boolean>(loadMicGrantedFlag);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState('');

  const activeRecognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const cancelledRef = useRef(false);
  const shouldKeepListeningRef = useRef(false);
  const hadFatalErrorRef = useRef(false);
  const emptyRestartCountRef = useRef(0);
  const committedTextRef = useRef('');
  const latestSessionChunkRef = useRef('');
  const latestCombinedRef = useRef('');
  const restartTimerRef = useRef<number | null>(null);
  const optionsRef = useRef<StartListeningOptions | undefined>(undefined);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    shouldKeepListeningRef.current = false;
    clearRestartTimer();
    const recognition = activeRecognitionRef.current;
    if (!recognition) {
      setIsListening(false);
      setInterimTranscript('');
      const finalText = latestCombinedRef.current.trim();
      if (!cancelledRef.current && finalText) {
        optionsRef.current?.onComplete?.(finalText);
      }
      return;
    }
    try {
      recognition.stop();
    } catch {
      detachAndAbort(recognition);
      activeRecognitionRef.current = null;
      setIsListening(false);
      setInterimTranscript('');
    }
  }, [clearRestartTimer]);

  const cancelListening = useCallback(() => {
    cancelledRef.current = true;
    shouldKeepListeningRef.current = false;
    clearRestartTimer();
    setIsListening(false);
    setInterimTranscript('');
    const recognition = activeRecognitionRef.current;
    activeRecognitionRef.current = null;
    detachAndAbort(recognition);
  }, [clearRestartTimer]);

  useEffect(() => {
    const unregister = registerMicReleaser(cancelListening);
    return () => {
      unregister();
      clearRestartTimer();
      const recognition = activeRecognitionRef.current;
      activeRecognitionRef.current = null;
      detachAndAbort(recognition);
    };
  }, [cancelListening, clearRestartTimer]);

  const startListening = useCallback(
    (options?: StartListeningOptions) => {
      const Ctor = getSpeechRecognitionConstructor();
      if (!Ctor) {
        setError('La dictée vocale n’est pas prise en charge par ce navigateur.');
        return;
      }

      // Libère la caméra immédiatement pour éviter le deadlock AVAudioSession sur iOS
      releaseActiveCamera();
      clearRestartTimer();
      optionsRef.current = options;

      // Nettoie toute instance précédente au lieu de réutiliser un singleton potentiellement figé sur iOS
      if (activeRecognitionRef.current) {
        detachAndAbort(activeRecognitionRef.current);
        activeRecognitionRef.current = null;
      }

      const ios = isIOSDevice();
      cancelledRef.current = false;
      hadFatalErrorRef.current = false;
      emptyRestartCountRef.current = 0;
      shouldKeepListeningRef.current = !ios;
      setError('');
      setInterimTranscript('');

      const basePrefix = options?.initialText?.trim() ?? '';
      committedTextRef.current = basePrefix;
      latestSessionChunkRef.current = '';
      latestCombinedRef.current = basePrefix;

      const launchInstance = () => {
        const recognition = new Ctor();
        recognition.lang = 'fr-FR';
        // Sur iOS Safari, continuous=false sans auto-restart évite les blocages SFSpeechRecognizer
        recognition.continuous = !ios;
        recognition.interimResults = true;
        recognition.maxAlternatives = ios ? 1 : 3;

        activeRecognitionRef.current = recognition;

        recognition.onstart = () => {
          if (activeRecognitionRef.current !== recognition) return;
          setIsListening(true);
          setMicGranted(true);
          saveMicGrantedFlag(true);
        };

        recognition.onresult = (event: SpeechRecognitionEventLike) => {
          if (activeRecognitionRef.current !== recognition) return;
          const finals: string[] = [];
          const interims: string[] = [];

          for (let i = 0; i < event.results.length; i += 1) {
            const res = event.results[i];
            const part = res.isFinal
              ? pickBestAlternative(res)
              : res[0]?.transcript?.trim() ?? '';
            if (!part) continue;
            if (res.isFinal) {
              finals.push(part);
            } else {
              interims.push(part);
            }
          }

          const interimText = interims.join(' ').trim();
          const sessionSpoken = [...finals, interimText].filter(Boolean).join(' ').trim();
          latestSessionChunkRef.current = sessionSpoken;

          if (sessionSpoken) {
            emptyRestartCountRef.current = 0;
          }

          const combined = mergeCommittedAndSegment(committedTextRef.current, sessionSpoken);
          latestCombinedRef.current = combined;
          setInterimTranscript(interimText);

          if (sessionSpoken) {
            optionsRef.current?.onTranscript?.(combined);
          }
        };

        recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
          if (activeRecognitionRef.current !== recognition) return;

          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            hadFatalErrorRef.current = true;
            shouldKeepListeningRef.current = false;
            setMicGranted(false);
            saveMicGrantedFlag(false);
          } else if (event.error === 'audio-capture' || event.error === 'network') {
            hadFatalErrorRef.current = true;
            shouldKeepListeningRef.current = false;
          } else if (event.error === 'aborted') {
            cancelledRef.current = true;
            shouldKeepListeningRef.current = false;
          } else if (event.error !== 'no-speech') {
            hadFatalErrorRef.current = true;
            shouldKeepListeningRef.current = false;
          }

          const msg = mapSpeechErrorFr(event.error);
          if (msg) setError(msg);
        };

        recognition.onend = () => {
          if (activeRecognitionRef.current !== recognition) return;
          activeRecognitionRef.current = null;

          // Auto-restart uniquement hors iOS et tant qu'il n'y a pas d'erreur bloquante
          if (!ios && shouldKeepListeningRef.current && !cancelledRef.current && !hadFatalErrorRef.current) {
            const hadChunk = Boolean(latestSessionChunkRef.current);
            if (hadChunk) {
              committedTextRef.current = mergeCommittedAndSegment(
                committedTextRef.current,
                latestSessionChunkRef.current
              );
              latestCombinedRef.current = committedTextRef.current;
              latestSessionChunkRef.current = '';
              emptyRestartCountRef.current = 0;
            } else {
              emptyRestartCountRef.current += 1;
            }

            if (emptyRestartCountRef.current <= MAX_EMPTY_RESTARTS) {
              setInterimTranscript('');
              restartTimerRef.current = window.setTimeout(() => {
                if (!shouldKeepListeningRef.current || cancelledRef.current || hadFatalErrorRef.current) {
                  return;
                }
                try {
                  launchInstance();
                } catch {
                  shouldKeepListeningRef.current = false;
                  setIsListening(false);
                }
              }, 140);
              return;
            }
          }

          shouldKeepListeningRef.current = false;
          setIsListening(false);
          setInterimTranscript('');

          const finalText = latestCombinedRef.current.trim();
          if (!cancelledRef.current && finalText) {
            optionsRef.current?.onComplete?.(finalText);
          }
        };

        recognition.start();
      };

      try {
        // Appel synchrone dans le geste utilisateur (obligatoire sur iOS Safari)
        launchInstance();
      } catch {
        activeRecognitionRef.current = null;
        shouldKeepListeningRef.current = false;
        setIsListening(false);
        setError('Impossible de démarrer le microphone. Réessayez ou utilisez le micro du clavier.');
      }
    },
    [clearRestartTimer]
  );

  return {
    isSupported,
    isListening,
    micGranted,
    interimTranscript,
    error,
    clearError: () => setError(''),
    startListening,
    stopListening,
    cancelListening,
  };
}
