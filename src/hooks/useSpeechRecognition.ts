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
  instance.maxAlternatives = 1;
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
      return 'Aucune parole détectée. Réessayez en parlant distinctement.';
    case 'audio-capture':
      return 'Aucun microphone détecté sur cet appareil.';
    case 'network':
      return 'La dictée vocale nécessite une connexion active.';
    case 'aborted':
      return '';
    default:
      return 'Impossible de capter votre voix. Réessayez ou tapez votre repas.';
  }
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
  const latestTextRef = useRef('');

  const stopListening = useCallback(() => {
    const recognition = sharedRecognitionInstance;
    if (!recognition || !activeListeningRef.current) return;
    try {
      recognition.stop();
    } catch {
      // ignore if already stopped
    }
  }, []);

  const cancelListening = useCallback(() => {
    cancelledRef.current = true;
    activeListeningRef.current = false;
    setIsListening(false);
    setInterimTranscript('');
    const recognition = sharedRecognitionInstance;
    if (!recognition) return;
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    return () => {
      if (activeListeningRef.current && sharedRecognitionInstance) {
        cancelledRef.current = true;
        activeListeningRef.current = false;
        try {
          sharedRecognitionInstance.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const startListening = useCallback((options?: StartListeningOptions) => {
    const recognition = getSharedRecognition();
    if (!recognition) {
      setError('La dictée vocale n’est pas prise en charge par ce navigateur.');
      return;
    }

    if (activeListeningRef.current) {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    }

    cancelledRef.current = false;
    setError('');
    setInterimTranscript('');

    const basePrefix = options?.initialText?.trim() ?? '';
    latestTextRef.current = basePrefix;

    recognition.lang = 'fr-FR';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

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
        const part = res[0]?.transcript?.trim() ?? '';
        if (!part) continue;
        if (res.isFinal) {
          finals.push(part);
        } else {
          interims.push(part);
        }
      }

      const interimText = interims.join(' ').trim();
      const spoken = [...finals, interimText].filter(Boolean).join(' ').trim();
      const combined = [basePrefix, spoken].filter(Boolean).join(', ').trim();

      latestTextRef.current = combined;
      setInterimTranscript(interimText);

      if (spoken) {
        options?.onTranscript?.(combined);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      const msg = mapSpeechErrorFr(event.error);
      if (msg) setError(msg);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setMicGranted(false);
        saveMicGrantedFlag(false);
      }
      if (event.error === 'aborted') {
        cancelledRef.current = true;
      }
    };

    recognition.onend = () => {
      activeListeningRef.current = false;
      setIsListening(false);
      setInterimTranscript('');

      const finalText = latestTextRef.current.trim();
      if (!cancelledRef.current && finalText) {
        options?.onComplete?.(finalText);
      }
    };

    try {
      recognition.start();
    } catch {
      activeListeningRef.current = false;
      setIsListening(false);
      setError('Impossible de démarrer le microphone. Réessayez.');
    }
  }, []);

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
