import { type RefObject, useEffect } from 'react';

/**
 * Scroll Reveal bidirectionnel (IntersectionObserver sans jamais unobserve).
 * - Les éléments déjà visibles à l'écran s'affichent immédiatement.
 * - Un léger décalage en cascade est appliqué uniquement lors de la première apparition.
 * - Chaque carte sortie intégralement de l'écran est réinitialisée discrètement
 *   pour réapparaître selon la direction de défilement (bas: +18px, haut: -14px).
 */
export function useBidirectionalScrollReveal(
  containerRef: RefObject<HTMLElement | null>,
  watchKey: string
): void {
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      container.querySelectorAll<HTMLElement>('.yazio-card, [data-reveal]').forEach((el) => {
        el.dataset.revealState = 'visible';
        el.style.transitionDelay = '0ms';
      });
      return;
    }

    let lastScrollY = window.scrollY;
    let scrollDir: 'down' | 'up' = 'down';
    const observed = new WeakSet<HTMLElement>();

    const onScroll = () => {
      const y = window.scrollY;
      if (y > lastScrollY + 1) scrollDir = 'down';
      else if (y < lastScrollY - 1) scrollDir = 'up';
      lastScrollY = y;
    };

    window.addEventListener('scroll', onScroll, { passive: true });

    const observer = new IntersectionObserver(
      (entries) => {
        let firstRevealBatchIdx = 0;

        for (const entry of entries) {
          const el = entry.target as HTMLElement;

          if (entry.isIntersecting && entry.intersectionRatio >= 0.06) {
            if (el.dataset.revealState !== 'visible') {
              if (!el.dataset.revealedOnce) {
                const delay = Math.min(firstRevealBatchIdx * 55, 220);
                el.style.transitionDelay = `${delay}ms`;
                el.dataset.revealedOnce = '1';
                firstRevealBatchIdx += 1;
              } else {
                el.style.transitionDelay = '0ms';
              }
              el.dataset.revealState = 'visible';
            }
          } else if (!entry.isIntersecting) {
            const rect = entry.boundingClientRect;
            const vh = window.innerHeight || document.documentElement.clientHeight || 800;
            // Réinitialisation uniquement quand complètement sorti de l'écran
            if (rect.top >= vh) {
              el.dataset.revealDir = 'down';
            } else if (rect.bottom <= 0) {
              el.dataset.revealDir = 'up';
            } else {
              el.dataset.revealDir = scrollDir;
            }
            el.style.transitionDelay = '0ms';
            el.dataset.revealState = 'hidden';
          }
        }
      },
      {
        threshold: [0, 0.06],
      }
    );

    const registerElements = () => {
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      const targets = container.querySelectorAll<HTMLElement>('.yazio-card, [data-reveal]');

      targets.forEach((el) => {
        if (observed.has(el)) return;
        observed.add(el);

        // Ne pas masquer les cartes imbriquées dans une modale ouverte
        if (el.closest('[data-mtrack-modal="true"]')) {
          el.dataset.revealState = 'visible';
          return;
        }

        const rect = el.getBoundingClientRect();
        const isInViewport = rect.top < vh * 0.98 && rect.bottom > 0;

        if (isInViewport) {
          el.dataset.revealState = 'visible';
          el.dataset.revealedOnce = '1';
          el.style.transitionDelay = '0ms';
        } else {
          el.dataset.revealDir = rect.bottom <= 0 ? 'up' : 'down';
          el.dataset.revealState = 'hidden';
          el.style.transitionDelay = '0ms';
        }

        observer.observe(el);
      });
    };

    registerElements();

    const rafId = window.requestAnimationFrame(registerElements);

    const mutationObserver = new MutationObserver(() => {
      registerElements();
    });
    mutationObserver.observe(container, {
      childList: true,
      subtree: true,
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      mutationObserver.disconnect();
      observer.disconnect();
    };
  }, [containerRef, watchKey]);
}
