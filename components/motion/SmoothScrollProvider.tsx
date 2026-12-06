'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { usePathname } from 'next/navigation';
import React, { useEffect, useRef } from 'react';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger, useGSAP);
}

interface SmoothScrollProviderProps {
  children: React.ReactNode;
}

/**
 * Provides site-wide inertial smooth scrolling via Lenis synchronized directly
 * to GSAP's ticker and ScrollTrigger. Automatically disables smooth inertia
 * when `prefers-reduced-motion: reduce` is active (R-39).
 */
export function SmoothScrollProvider({ children }: SmoothScrollProviderProps) {
  const pathname = usePathname();
  const lenisRef = useRef<Lenis | null>(null);

  useGSAP(() => {
    const mm = gsap.matchMedia();

    mm.add('(prefers-reduced-motion: no-preference)', () => {
      const lenis = new Lenis({
        lerp: 0.095,
        smoothWheel: true,
        wheelMultiplier: 0.95,
        touchMultiplier: 1.4,
        autoRaf: false,
        allowNestedScroll: true,
        anchors: { offset: -88 },
        prevent: (node) => {
          if (!node?.closest) return false;
          if (node.closest('dialog[open], [data-lenis-prevent]')) return true;
          const sidebarEl = node.closest('[data-sidebar-scroll]') as HTMLElement | null;
          return Boolean(sidebarEl && sidebarEl.scrollHeight > sidebarEl.clientHeight + 2);
        },
      });

      lenisRef.current = lenis;
      lenis.on('scroll', ScrollTrigger.update);

      const onTick = (time: number) => {
        lenis.raf(time * 1000);
      };

      gsap.ticker.add(onTick);
      gsap.ticker.lagSmoothing(0);

      return () => {
        gsap.ticker.remove(onTick);
        lenis.destroy();
        lenisRef.current = null;
      };
    });

    return () => {
      mm.revert();
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.location.hash) {
      lenisRef.current?.scrollTo(0, { immediate: true });
    }
    const timer = window.setTimeout(() => {
      ScrollTrigger.refresh();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  return <>{children}</>;
}
