import { useCallback, useEffect, useRef, useState } from 'react';
import {
  describeMediaPermissionError,
  getUserMediaWithFallback,
  registerMicReleaser,
  releaseActiveCamera,
} from '../utils/mediaSession';

const MIC_GRANTED_STORAGE_KEY = 'yazio_mic_granted_v1';

let sharedAudioStream: MediaStream | null = null;
let pageHideRegistered = false;

export interface RecordedAudioResult {
  blob: Blob;
  mimeType: string;
  base64: string;
  durationMs: number;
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

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Impossible de lire l’enregistrement audio.'));
    reader.readAsDataURL(blob);
  });
}

function releaseSharedAudioStream(): void {
  if (!sharedAudioStream) return;
  sharedAudioStream.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // ignore
    }
  });
  sharedAudioStream = null;
}

export function useAudioRecorder() {
  const [isSupported] = useState<boolean>(
    () =>
      typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia)
  );
  const [isRecording, setIsRecording] = useState(false);
  const [micGranted, setMicGranted] = useState<boolean>(loadMicGrantedFlag);
  const [audioLevel, setAudioLevel] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startTimeRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stopPromiseResolveRef = useRef<((val: RecordedAudioResult | null) => void) | null>(null);
  const cancelledRef = useRef(false);

  const cleanupMeterAndTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      void ctx.close().catch(() => undefined);
    }
    setAudioLevel(0);
  }, []);

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        cleanupMeterAndTimers();
        releaseSharedAudioStream();
        setIsRecording(false);
      }
    } else {
      cleanupMeterAndTimers();
      releaseSharedAudioStream();
      setIsRecording(false);
    }
  }, [cleanupMeterAndTimers]);

  useEffect(() => {
    if (typeof window !== 'undefined' && !pageHideRegistered) {
      pageHideRegistered = true;
      window.addEventListener('pagehide', releaseSharedAudioStream);
    }
    const unregister = registerMicReleaser(releaseSharedAudioStream);
    return () => {
      unregister();
      cleanupMeterAndTimers();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        cancelledRef.current = true;
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      releaseSharedAudioStream();
    };
  }, [cleanupMeterAndTimers]);

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      setError('Enregistrement audio non pris en charge sur ce navigateur.');
      return;
    }

    setError('');
    cancelledRef.current = false;
    // Libère la caméra pour éviter tout blocage matériel iOS
    releaseActiveCamera();

    try {
      releaseSharedAudioStream();
      sharedAudioStream = await getUserMediaWithFallback([
        {
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        },
        {
          audio: true,
          video: false,
        },
      ]);

      saveMicGrantedFlag(true);
      setMicGranted(true);

      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(sharedAudioStream, { mimeType })
        : new MediaRecorder(sharedAudioStream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const resolver = stopPromiseResolveRef.current;
        stopPromiseResolveRef.current = null;
        recorderRef.current = null;
        cleanupMeterAndTimers();
        releaseSharedAudioStream();
        setIsRecording(false);

        if (cancelledRef.current) {
          chunksRef.current = [];
          resolver?.(null);
          return;
        }

        const durationMs = Math.max(0, Date.now() - startTimeRef.current);
        const actualMime =
          (recorder.mimeType || mimeType || 'audio/webm').split(';')[0] || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: actualMime });
        chunksRef.current = [];

        if (blob.size < 256 || !resolver) {
          resolver?.(null);
          return;
        }

        void blobToBase64(blob)
          .then((base64) => {
            resolver({
              blob,
              mimeType: actualMime,
              base64,
              durationMs,
            });
          })
          .catch(() => {
            resolver(null);
          });
      };

      recorderRef.current = recorder;
      startTimeRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);

      timerRef.current = window.setInterval(() => {
        setElapsedSec(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 250);

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx && sharedAudioStream) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(sharedAudioStream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const updateLevel = () => {
            if (!audioCtxRef.current) return;
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i += 1) {
              sum += dataArray[i];
            }
            const avg = sum / Math.max(1, dataArray.length);
            setAudioLevel(Math.min(1, avg / 95));
            rafRef.current = window.requestAnimationFrame(updateLevel);
          };
          rafRef.current = window.requestAnimationFrame(updateLevel);
        }
      } catch {
        // Indicateur de niveau optionnel
      }

      recorder.start(250);
    } catch (err) {
      releaseSharedAudioStream();
      setIsRecording(false);
      const isPermErr =
        err &&
        typeof err === 'object' &&
        'name' in err &&
        ((err as { name?: string }).name === 'NotAllowedError' ||
          (err as { name?: string }).name === 'PermissionDeniedError');
      if (isPermErr) {
        setMicGranted(false);
        saveMicGrantedFlag(false);
      }
      setError(describeMediaPermissionError(err, 'microphone'));
    }
  }, [cleanupMeterAndTimers, isSupported]);

  const stopRecording = useCallback((): Promise<RecordedAudioResult | null> => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      cleanupMeterAndTimers();
      releaseSharedAudioStream();
      setIsRecording(false);
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      stopPromiseResolveRef.current = resolve;
      try {
        recorder.stop();
      } catch {
        stopPromiseResolveRef.current = null;
        recorderRef.current = null;
        cleanupMeterAndTimers();
        releaseSharedAudioStream();
        setIsRecording(false);
        resolve(null);
      }
    });
  }, [cleanupMeterAndTimers]);

  return {
    isSupported,
    isRecording,
    micGranted,
    audioLevel,
    elapsedSec,
    error,
    clearError: () => setError(''),
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
