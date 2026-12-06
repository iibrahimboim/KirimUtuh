'use client';

import { attachLiquidGlass, type LiquidGlassOptions } from '@/lib/ui/liquid-glass';
import React, { useEffect, useRef } from 'react';

interface LiquidGlassCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'article' | 'section' | 'div' | 'aside';
  refract?: boolean;
  glassOptions?: LiquidGlassOptions;
}

/**
 * Semantic Liquid Glass Card (<article> default with CSS container-type: inline-size).
 * Combines rim-confined SVG sRGB refraction (from the liquid-glass skill) with
 * oklab specular glass material dressing and automatic frosted fallback.
 */
export function LiquidGlassCard({
  as: Tag = 'article',
  refract = false,
  glassOptions,
  className = '',
  children,
  ...rest
}: LiquidGlassCardProps) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || !refract) return;

    const instance = attachLiquidGlass(node, glassOptions);
    return () => instance.destroy();
  }, [refract, glassOptions]);

  return (
    <Tag
      ref={ref as React.RefObject<never>}
      className={`ku-liquid-card ${className}`.trim()}
      {...rest}
    >
      {children}
    </Tag>
  );
}
