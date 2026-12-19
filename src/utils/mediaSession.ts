const cameraReleasers = new Set<() => void>();
const micReleasers = new Set<() => void>();

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ se présente comme MacIntel avec écran tactile
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches)
  );
}

export function registerCameraReleaser(fn: () => void): () => void {
  cameraReleasers.add(fn);
  return () => {
    cameraReleasers.delete(fn);
  };
}

export function releaseActiveCamera(): void {
  cameraReleasers.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
}

export function registerMicReleaser(fn: () => void): () => void {
  micReleasers.add(fn);
  return () => {
    micReleasers.delete(fn);
  };
}

export function releaseActiveMic(): void {
  micReleasers.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
}

function getErrorName(err: unknown): string {
  if (!err || typeof err !== 'object') return '';
  if ('name' in err && typeof (err as { name?: unknown }).name === 'string') {
    return (err as { name: string }).name;
  }
  return '';
}

function isNonRetryableMediaError(name: string): boolean {
  return name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError';
}

function isRetryableConstraintError(name: string): boolean {
  return (
    name === 'OverconstrainedError' ||
    name === 'TypeError' ||
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'NotReadableError' ||
    name === 'TrackStartError'
  );
}

export async function getUserMediaWithFallback(
  constraintsList: MediaStreamConstraints[]
): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('MEDIA_DEVICES_UNSUPPORTED');
  }

  let lastError: unknown = new Error('MEDIA_DEVICES_UNSUPPORTED');
  for (const constraints of constraintsList) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const name = getErrorName(err);
      if (isNonRetryableMediaError(name)) {
        throw err;
      }
      if (!isRetryableConstraintError(name)) {
        throw err;
      }
    }
  }

  throw lastError;
}

export function describeMediaPermissionError(
  err: unknown,
  device: 'camera' | 'microphone'
): string {
  const isCam = device === 'camera';
  const label = isCam ? 'la caméra' : 'le microphone';
  const name = getErrorName(err);
  const msg = err instanceof Error ? err.message : '';
  const standaloneIos = isIOSDevice() && isStandalonePWA();

  if (msg === 'MEDIA_DEVICES_UNSUPPORTED' || !name) {
    if (standaloneIos) {
      return isCam
        ? 'La caméra en direct est restreinte par iOS en mode écran d’accueil. Utilisez « Prendre une photo » ci-dessous ou ouvrez le site dans Safari.'
        : 'Le micro direct est restreint par iOS en mode écran d’accueil. Ouvrez le site dans Safari ou utilisez le micro du clavier iPhone.';
    }
    return isCam
      ? 'La caméra n’est pas prise en charge dans ce contexte (HTTPS requis). Utilisez l’import photo ou le code EAN-13.'
      : 'Le microphone n’est pas pris en charge dans ce contexte (HTTPS requis). Utilisez le micro du clavier.';
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    if (standaloneIos) {
      return isCam
        ? 'Accès à la caméra refusé sur iPhone (mode écran d’accueil). Allez dans Réglages iOS > Safari > Appareil photo > Autoriser (ou ouvrez dans Safari), puis utilisez « Prendre une photo ».'
        : 'Accès au micro refusé sur iPhone (mode écran d’accueil). Allez dans Réglages iOS > Safari > Microphone > Autoriser (ou ouvrez dans Safari).';
    }
    return isCam
      ? 'Accès à la caméra refusé. Sur iPhone : touchez aA / réglages du site dans Safari > Appareil photo > Autoriser, puis réessayez.'
      : 'Accès au microphone refusé. Sur iPhone : touchez aA / réglages du site dans Safari > Microphone > Autoriser, puis réessayez.';
  }

  if (name === 'SecurityError') {
    return `Accès à ${label} bloqué par la sécurité du navigateur (connexion HTTPS requise).`;
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return isCam
      ? 'Aucune caméra détectée sur cet appareil.'
      : 'Aucun microphone détecté sur cet appareil.';
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return isCam
      ? 'La caméra est déjà utilisée par une autre application. Fermez-la puis réessayez.'
      : 'Le microphone est déjà utilisé par une autre application. Fermez-la puis réessayez.';
  }

  if (name === 'OverconstrainedError') {
    return isCam
      ? 'Résolution caméra incompatible sur cet appareil. Appuyez sur « Réessayer / Autoriser ».'
      : 'Paramètres micro incompatibles sur cet appareil.';
  }

  return `Impossible d’accéder à ${label}. Vérifiez vos autorisations navigateur et réessayez.`;
}
