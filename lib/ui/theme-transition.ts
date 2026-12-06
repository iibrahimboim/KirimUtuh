'use client';

import type React from 'react';
import { flushSync } from 'react-dom';

type SetThemeFn = (theme: string) => void;

interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
}

/**
 * Transitions between Dark Obsidian and Light Silk modes using the View
 * Transitions API (GPU radial reveal from the clicked toggle button), falling
 * back cleanly to timed CSS surface transitions or instant switching under
 * `prefers-reduced-motion: reduce`.
 */
export function toggleThemeSmoothly(
  nextTheme: 'light' | 'dark',
  setTheme: SetThemeFn,
  event?: React.MouseEvent<HTMLElement>
): void {
  if (typeof window === 'undefined') {
    setTheme(nextTheme);
    return;
  }

  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reduceMotion) {
    setTheme(nextTheme);
    return;
  }

  const rect = event?.currentTarget?.getBoundingClientRect();
  const originX = rect ? rect.left + rect.width / 2 : window.innerWidth - 48;
  const originY = rect ? rect.top + rect.height / 2 : 36;
  const endRadius = Math.hypot(
    Math.max(originX, window.innerWidth - originX),
    Math.max(originY, window.innerHeight - originY)
  );

  const doc = document as Document & {
    startViewTransition?: (callback: () => void) => ViewTransitionLike;
  };

  if (typeof doc.startViewTransition === 'function') {
    root.classList.add('ku-vt-active');

    const transition = doc.startViewTransition(() => {
      flushSync(() => {
        setTheme(nextTheme);
      });
      root.classList.toggle('dark', nextTheme === 'dark');
      root.style.colorScheme = nextTheme;
    });

    transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [
              `circle(0px at ${originX}px ${originY}px)`,
              `circle(${endRadius}px at ${originX}px ${originY}px)`,
            ],
          },
          {
            duration: 540,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {
        // Ignore interrupted transitions when user toggles rapidly
      });

    transition.finished.finally(() => {
      root.classList.remove('ku-vt-active');
    });
    return;
  }

  // Fallback crossfade for browsers without document.startViewTransition
  root.classList.add('ku-theme-fade');
  setTheme(nextTheme);
  window.setTimeout(() => {
    root.classList.remove('ku-theme-fade');
  }, 460);
}
