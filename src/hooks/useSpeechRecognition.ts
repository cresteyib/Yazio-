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

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function mapSpeechErrorFr(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Accès au microphone refusé. Autorisez le micro dans votre navigateur.';
    case 'no-speech':
      return 'Aucune parole détectée. Réessayez en parlant distinctement.';
    case 'audio-capture':
      return 'Aucun microphone détecté sur cet appareil.';
    case 'network':
      return 'La reconnaissance vocale nécessite une connexion active.';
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
  const [interimTranscript, setInterimTranscript] = useState('');
  const [error, setError] = useState('');

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const cancelledRef = useRef(false);
  const latestTextRef = useRef('');

  const stopListening = useCallback(() => {
    const instance = recognitionRef.current;
    if (!instance) return;
    try {
      instance.stop();
    } catch {
      // ignore if already stopped
    }
  }, []);

  const abortListening = useCallback(() => {
    cancelledRef.current = true;
    const instance = recognitionRef.current;
    if (!instance) return;
    try {
      instance.abort();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    };
  }, []);

  const startListening = useCallback((options?: StartListeningOptions) => {
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      setError('La dictée vocale n’est pas prise en charge par ce navigateur.');
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }

    cancelledRef.current = false;
    setError('');
    setInterimTranscript('');

    const basePrefix = options?.initialText?.trim() ?? '';
    latestTextRef.current = basePrefix;
    let finalSegments = '';

    const recognition = new Ctor();
    recognition.lang = 'fr-FR';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const part = res[0]?.transcript?.trim() ?? '';
        if (!part) continue;
        if (res.isFinal) {
          finalSegments = finalSegments ? `${finalSegments} ${part}` : part;
        } else {
          interim = interim ? `${interim} ${part}` : part;
        }
      }

      const spoken = [finalSegments, interim].filter(Boolean).join(' ').trim();
      const combined = [basePrefix, spoken].filter(Boolean).join(', ').trim();
      latestTextRef.current = combined;
      setInterimTranscript(interim);

      if (spoken) {
        options?.onTranscript?.(combined);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      const msg = mapSpeechErrorFr(event.error);
      if (msg) setError(msg);
      if (event.error === 'aborted') {
        cancelledRef.current = true;
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;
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
      recognitionRef.current = null;
      setIsListening(false);
      setError('Impossible de démarrer le microphone. Réessayez.');
    }
  }, []);

  return {
    isSupported,
    isListening,
    interimTranscript,
    error,
    clearError: () => setError(''),
    startListening,
    stopListening,
    abortListening,
  };
}
