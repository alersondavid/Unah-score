import { useEffect, useRef, useState } from 'react';

interface UseInViewScrollOptions {
  threshold?: number;
  rootMargin?: string;
  replayOnReenter?: boolean;
}

export function useInViewScroll<T extends HTMLElement = HTMLElement>(
  options: UseInViewScrollOptions = {}
) {
  const {
    threshold = 0.18,
    rootMargin = '0px 0px -30px 0px',
    replayOnReenter = true,
  } = options;

  const ref = useRef<T | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [inView, setInView] = useState<boolean>(() => prefersReducedMotion);
  const [animationKey, setAnimationKey] = useState<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (ev: MediaQueryListEvent) => {
      setPrefersReducedMotion(ev.matches);
      if (ev.matches) setInView(true);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion) {
      setInView(true);
      return;
    }

    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    let wasVisible = false;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const visibleNow = entry.isIntersecting && entry.intersectionRatio >= threshold;

        if (visibleNow) {
          if (!wasVisible) {
            wasVisible = true;
            setInView(true);
            setAnimationKey((k) => k + 1);
          }
          if (!replayOnReenter) {
            observer.disconnect();
          }
        } else if (!entry.isIntersecting && replayOnReenter && wasVisible) {
          wasVisible = false;
          setInView(false);
        }
      },
      {
        threshold: [0, threshold],
        rootMargin,
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [prefersReducedMotion, threshold, rootMargin, replayOnReenter]);

  return { ref, inView, animationKey, prefersReducedMotion };
}

export function useScrollAnimatedNumber(
  target: number,
  active: boolean,
  durationMs = 820,
  disabled = false
): number {
  const [displayValue, setDisplayValue] = useState<number>(() =>
    disabled || !active ? (disabled ? target : 0) : 0
  );

  useEffect(() => {
    if (disabled) {
      setDisplayValue(target);
      return;
    }
    if (!active) {
      setDisplayValue(0);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(target * eased);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setDisplayValue(target);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, active, durationMs, disabled]);

  return displayValue;
}
