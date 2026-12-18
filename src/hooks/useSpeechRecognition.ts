import { useCallback, useEffect, useRef, useState } from 'react';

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

// Instance singleton persistante afin d'éviter toute nouvelle demande d'autorisation micro
let sharedRecognitionInstance: SpeechRecognitionInstance | null = null;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function getSharedRecognition(): SpeechRecognitionInstance | null {
  if (sharedRecognitionInstance) return sharedRecognitionInstance;
  const Ctor = getSpeechRecognitionConstructor();
  if (!Ctor) return null;

  const instance = new Ctor();
  instance.lang = 'fr-FR';
  instance.continuous = true;
  instance.interimResults = true;
  instance.maxAlternatives = 3;
  sharedRecognitionInstance = instance;
  return sharedRecognitionInstance;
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
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Accès au microphone refusé. Autorisez le micro dans les réglages de votre navigateur.';
    case 'no-speech':
      return '';
    case 'audio-capture':
      return 'Aucun microphone détecté sur cet appareil.';
    case 'network':
      return 'La dictée vocale nécessite une connexion active.';
    case 'aborted':
      return '';
    default:
      return 'Impossible de capter votre voix. Réessayez ou activez l’audio direct gratuit.';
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

export function useSpeechRecognition() {
  const [isSupported] = useState<boolean>(() => getSpeechRecognitionConstructor() !== null);
  const [isListening, setIsListening] = useState(false);
  const [micGranted, setMicGranted] = useState<boolean>(loadMicGrantedFlag);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState('');

  const cancelledRef = useRef(false);
  const activeListeningRef = useRef(false);
  const shouldKeepListeningRef = useRef(false);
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
    const recognition = sharedRecognitionInstance;
    if (!recognition) return;
    if (!activeListeningRef.current) {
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
      // ignore if already stopped
    }
  }, [clearRestartTimer]);

  const cancelListening = useCallback(() => {
    cancelledRef.current = true;
    shouldKeepListeningRef.current = false;
    activeListeningRef.current = false;
    clearRestartTimer();
    setIsListening(false);
    setInterimTranscript('');
    const recognition = sharedRecognitionInstance;
    if (!recognition) return;
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  }, [clearRestartTimer]);

  useEffect(() => {
    return () => {
      clearRestartTimer();
      if (activeListeningRef.current && sharedRecognitionInstance) {
        cancelledRef.current = true;
        shouldKeepListeningRef.current = false;
        activeListeningRef.current = false;
        try {
          sharedRecognitionInstance.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [clearRestartTimer]);

  const startListening = useCallback(
    (options?: StartListeningOptions) => {
      const recognition = getSharedRecognition();
      if (!recognition) {
        setError('La dictée vocale n’est pas prise en charge par ce navigateur.');
        return;
      }

      clearRestartTimer();
      optionsRef.current = options;

      if (activeListeningRef.current) {
        shouldKeepListeningRef.current = false;
        try {
          recognition.stop();
        } catch {
          // ignore
        }
      }

      cancelledRef.current = false;
      shouldKeepListeningRef.current = true;
      setError('');
      setInterimTranscript('');

      const basePrefix = options?.initialText?.trim() ?? '';
      committedTextRef.current = basePrefix;
      latestSessionChunkRef.current = '';
      latestCombinedRef.current = basePrefix;

      recognition.lang = 'fr-FR';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        activeListeningRef.current = true;
        setIsListening(true);
        setMicGranted(true);
        saveMicGrantedFlag(true);
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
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

        const combined = mergeCommittedAndSegment(committedTextRef.current, sessionSpoken);
        latestCombinedRef.current = combined;
        setInterimTranscript(interimText);

        if (sessionSpoken) {
          optionsRef.current?.onTranscript?.(combined);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          shouldKeepListeningRef.current = false;
          setMicGranted(false);
          saveMicGrantedFlag(false);
        } else if (event.error === 'audio-capture' || event.error === 'network') {
          shouldKeepListeningRef.current = false;
        } else if (event.error === 'aborted') {
          cancelledRef.current = true;
          shouldKeepListeningRef.current = false;
        }

        const msg = mapSpeechErrorFr(event.error);
        if (msg) setError(msg);
      };

      recognition.onend = () => {
        activeListeningRef.current = false;

        // Sur iOS Safari / Android Chrome, onend est déclenché après une pause respiratoire :
        // on fige le segment prononcé et on relance l'écoute automatiquement tant que l'utilisateur n'a pas arrêté.
        if (shouldKeepListeningRef.current && !cancelledRef.current) {
          if (latestSessionChunkRef.current) {
            committedTextRef.current = mergeCommittedAndSegment(
              committedTextRef.current,
              latestSessionChunkRef.current
            );
            latestCombinedRef.current = committedTextRef.current;
            latestSessionChunkRef.current = '';
          }
          setInterimTranscript('');

          restartTimerRef.current = window.setTimeout(() => {
            if (!shouldKeepListeningRef.current || cancelledRef.current) return;
            try {
              recognition.start();
            } catch {
              shouldKeepListeningRef.current = false;
              setIsListening(false);
            }
          }, 120);
          return;
        }

        setIsListening(false);
        setInterimTranscript('');

        const finalText = latestCombinedRef.current.trim();
        if (!cancelledRef.current && finalText) {
          optionsRef.current?.onComplete?.(finalText);
        }
      };

      try {
        recognition.start();
      } catch {
        activeListeningRef.current = false;
        shouldKeepListeningRef.current = false;
        setIsListening(false);
        setError('Impossible de démarrer le microphone. Réessayez.');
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
