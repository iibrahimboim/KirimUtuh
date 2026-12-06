'use client';

import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useTheme } from 'next-themes';
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(useGSAP);
}

/**
 * Procedural 3D particle currency symbol.
 * Every glyph is rasterised once on an offscreen canvas, sampled into N points,
 * and the same N particles morph between glyphs on the GPU. Scroll progress
 * pulls the current foreign symbol into the Rupiah glyph ("Rp").
 */

export interface ParticleGlyph {
  id: string;
  text: string;
}

interface CurrencyParticleFieldProps {
  glyphs: ParticleGlyph[];
  activeId: string;
  destinationGlyph: ParticleGlyph;
  scrollProgressRef: React.MutableRefObject<number>;
  paused: boolean;
  className?: string;
  onReadyChange?: (ready: boolean) => void;
}

interface ThemeTargets {
  material: THREE.ShaderMaterial;
  uniforms: {
    uColorA: { value: THREE.Color };
    uColorB: { value: THREE.Color };
    uColorC: { value: THREE.Color };
    uOpacity: { value: number };
  };
  dustMaterial: THREE.PointsMaterial;
}

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute vec3 aDest;
  attribute float aSeed;
  attribute float aSize;

  uniform float uTime;
  uniform float uMorph;
  uniform float uScroll;
  uniform float uMotion;
  uniform float uPixelRatio;
  uniform float uSize;
  uniform vec3 uPointer;
  uniform float uPointerStrength;

  varying float vTone;
  varying float vAlpha;

  void main() {
    vec3 dir = normalize(vec3(
      sin(aSeed * 12.9898),
      cos(aSeed * 78.233),
      sin(aSeed * 39.425)
    ) + 0.0001);

    // Morph between foreign glyphs with a short scatter burst mid-flight
    vec3 p = mix(aFrom, aTo, uMorph);
    p += dir * sin(uMorph * 3.14159) * 0.6 * uMotion;

    // Scroll pulls every particle into the Rupiah glyph
    p = mix(p, aDest, uScroll);
    p += dir * sin(uScroll * 3.14159) * 0.45;

    // Idle breathing drift
    p += vec3(
      sin(uTime * 0.7 + aSeed * 6.2831),
      cos(uTime * 0.55 + aSeed * 4.1),
      sin(uTime * 0.45 + aSeed * 9.3)
    ) * 0.022 * uMotion;

    // Pointer repulsion on the glyph plane
    vec2 away = p.xy - uPointer.xy;
    float dist = length(away);
    float force = (1.0 - smoothstep(0.0, 0.85, dist)) * uPointerStrength;
    p.xy += normalize(away + 0.0001) * force * 0.5;
    p.z += force * 0.35;

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = uSize * aSize * uPixelRatio * (1.0 / -mvPosition.z);

    vTone = clamp((p.x + 2.0) / 4.0 + (p.y * 0.08), 0.0, 1.0);
    vAlpha = 0.55 + 0.45 * fract(aSeed * 3.71);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uColorC;
  uniform float uOpacity;

  varying float vTone;
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.0, d);
    vec3 col = vTone < 0.5
      ? mix(uColorA, uColorB, vTone * 2.0)
      : mix(uColorB, uColorC, (vTone - 0.5) * 2.0);
    gl_FragColor = vec4(col, soft * vAlpha * uOpacity);
  }
`;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rasterises a glyph and returns `count` xyz points fitted into a world box. */
function sampleGlyph(text: string, count: number, seed: number): Float32Array {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const out = new Float32Array(count * 3);
  const rand = mulberry32(seed);

  if (!ctx) {
    for (let i = 0; i < count; i += 1) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * 1.2;
      out[i * 3] = Math.cos(a) * r;
      out[i * 3 + 1] = Math.sin(a) * r;
      out[i * 3 + 2] = (rand() - 0.5) * 0.4;
    }
    return out;
  }

  const family =
    '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", "Segoe UI", "Tahoma", "Arial", sans-serif';
  let fontSize = 400;
  ctx.font = `800 ${fontSize}px ${family}`;
  const measured = ctx.measureText(text).width || fontSize;
  if (measured > size * 0.86) {
    fontSize = Math.floor((fontSize * size * 0.86) / measured);
    ctx.font = `800 ${fontSize}px ${family}`;
  }

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, size / 2, size / 2);

  const data = ctx.getImageData(0, 0, size, size).data;
  const xs: number[] = [];
  const ys: number[] = [];
  let minX = size;
  let maxX = 0;
  let minY = size;
  let maxY = 0;

  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      if (data[(y * size + x) * 4 + 3] > 140) {
        xs.push(x);
        ys.push(y);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (xs.length === 0) {
    return sampleGlyph('$', count, seed + 1);
  }

  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const cx = minX + w / 2;
  const cy = minY + h / 2;
  // Fit into a 3.6 x 2.7 world-unit box so short and long glyphs read at similar weight
  const scale = Math.min(3.6 / w, 2.7 / h);

  for (let i = 0; i < count; i += 1) {
    const idx = Math.floor(rand() * xs.length);
    const jx = (rand() - 0.5) * 2;
    const jy = (rand() - 0.5) * 2;
    out[i * 3] = (xs[idx] + jx - cx) * scale;
    out[i * 3 + 1] = -(ys[idx] + jy - cy) * scale;
    out[i * 3 + 2] = (rand() - 0.5) * 0.42;
  }

  return out;
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function CurrencyParticleField({
  glyphs,
  activeId,
  destinationGlyph,
  scrollProgressRef,
  paused,
  className,
  onReadyChange,
}: CurrencyParticleFieldProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const activeIdRef = useRef(activeId);
  const pausedRef = useRef(paused);
  const scrollRef = useRef(scrollProgressRef);
  const themeTargetsRef = useRef<ThemeTargets | null>(null);
  const { resolvedTheme } = useTheme();
  const resolvedThemeRef = useRef(resolvedTheme);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    scrollRef.current = scrollProgressRef;
  }, [scrollProgressRef]);

  useEffect(() => {
    resolvedThemeRef.current = resolvedTheme;
  }, [resolvedTheme]);

  // Smooth GSAP tween on WebGL particle colors when switching Dark <-> Light (zero canvas rebuild)
  useGSAP(
    () => {
      const targets = themeTargetsRef.current;
      if (!targets) return;

      const isLight = resolvedTheme === 'light';
      const reduceMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const dur = reduceMotion ? 0 : 0.55;

      const cA = new THREE.Color(isLight ? '#1d4ed8' : '#3b82f6');
      const cB = new THREE.Color(isLight ? '#4338ca' : '#6366f1');
      const cC = new THREE.Color(isLight ? '#0e7490' : '#22d3ee');
      const cDust = new THREE.Color(isLight ? '#4338ca' : '#60a5fa');

      targets.material.blending = isLight
        ? THREE.NormalBlending
        : THREE.AdditiveBlending;
      targets.material.needsUpdate = true;

      gsap.to(targets.uniforms.uColorA.value, {
        r: cA.r,
        g: cA.g,
        b: cA.b,
        duration: dur,
        ease: 'power2.out',
        overwrite: 'auto',
      });
      gsap.to(targets.uniforms.uColorB.value, {
        r: cB.r,
        g: cB.g,
        b: cB.b,
        duration: dur,
        ease: 'power2.out',
        overwrite: 'auto',
      });
      gsap.to(targets.uniforms.uColorC.value, {
        r: cC.r,
        g: cC.g,
        b: cC.b,
        duration: dur,
        ease: 'power2.out',
        overwrite: 'auto',
      });
      gsap.to(targets.uniforms.uOpacity, {
        value: isLight ? 0.95 : 0.9,
        duration: dur,
        ease: 'power2.out',
        overwrite: 'auto',
      });
      gsap.to(targets.dustMaterial.color, {
        r: cDust.r,
        g: cDust.g,
        b: cDust.b,
        duration: dur,
        ease: 'power2.out',
        overwrite: 'auto',
      });
      gsap.to(targets.dustMaterial, {
        opacity: isLight ? 0.28 : 0.4,
        duration: dur,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    },
    { dependencies: [resolvedTheme] }
  );

  const glyphKey = glyphs.map((g) => `${g.id}:${g.text}`).join('|');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    let cleanupScene: (() => void) | null = null;
    const isLight = resolvedThemeRef.current === 'light';

    const start = async () => {
      try {
        if (document.fonts?.ready) {
          await document.fonts.ready;
        }
      } catch {
        // Continue with fallback font metrics
      }
      if (disposed) return;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: 'high-performance',
        });
      } catch {
        setFailed(true);
        onReadyChange?.(false);
        return;
      }

      const isCompact = window.matchMedia('(max-width: 767px)').matches;
      const count = isCompact ? 3200 : 6200;

      let width = container.clientWidth || 600;
      let height = container.clientHeight || 520;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height);
      renderer.domElement.setAttribute('aria-hidden', 'true');
      renderer.domElement.style.display = 'block';
      container.replaceChildren(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 50);
      camera.position.set(0, 0, 6.2);

      // Sample every glyph once
      const shapes = new Map<string, Float32Array>();
      glyphs.forEach((g, idx) => {
        shapes.set(g.id, sampleGlyph(g.text, count, 1000 + idx * 97));
      });
      const destShape = sampleGlyph(destinationGlyph.text, count, 4242);

      const firstShape = shapes.get(activeIdRef.current) ?? shapes.values().next().value!;
      const geometry = new THREE.BufferGeometry();
      const fromAttr = new THREE.BufferAttribute(new Float32Array(firstShape), 3);
      const toAttr = new THREE.BufferAttribute(new Float32Array(firstShape), 3);
      const seeds = new Float32Array(count);
      const sizes = new Float32Array(count);
      const rand = mulberry32(7);
      for (let i = 0; i < count; i += 1) {
        seeds[i] = rand();
        sizes[i] = 0.55 + rand() * 1.15;
      }

      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(firstShape), 3));
      geometry.setAttribute('aFrom', fromAttr);
      geometry.setAttribute('aTo', toAttr);
      geometry.setAttribute('aDest', new THREE.BufferAttribute(destShape, 3));
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
      geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);

      const uniforms = {
        uTime: { value: 0 },
        uMorph: { value: 1 },
        uScroll: { value: 0 },
        uMotion: { value: pausedRef.current ? 0 : 1 },
        uPixelRatio: { value: pixelRatio },
        uSize: { value: isCompact ? 30 : 34 },
        uPointer: { value: new THREE.Vector3(99, 99, 0) },
        uPointerStrength: { value: 0 },
        uColorA: { value: new THREE.Color(isLight ? '#1d4ed8' : '#3b82f6') },
        uColorB: { value: new THREE.Color(isLight ? '#4338ca' : '#6366f1') },
        uColorC: { value: new THREE.Color(isLight ? '#0e7490' : '#22d3ee') },
        uOpacity: { value: isLight ? 0.95 : 0.9 },
      };

      const material = new THREE.ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: isLight ? THREE.NormalBlending : THREE.AdditiveBlending,
      });

      const points = new THREE.Points(geometry, material);
      const group = new THREE.Group();
      group.add(points);
      scene.add(group);

      // Sparse depth dust behind the glyph
      const dustCount = isCompact ? 160 : 320;
      const dustPositions = new Float32Array(dustCount * 3);
      for (let i = 0; i < dustCount; i += 1) {
        dustPositions[i * 3] = (rand() - 0.5) * 11;
        dustPositions[i * 3 + 1] = (rand() - 0.5) * 7;
        dustPositions[i * 3 + 2] = -1.5 - rand() * 4;
      }
      const dustGeometry = new THREE.BufferGeometry();
      dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
      const dustMaterial = new THREE.PointsMaterial({
        color: isLight ? '#4338ca' : '#60a5fa',
        size: 0.028,
        transparent: true,
        opacity: isLight ? 0.28 : 0.4,
        depthWrite: false,
      });
      const dust = new THREE.Points(dustGeometry, dustMaterial);
      scene.add(dust);

      themeTargetsRef.current = { material, uniforms, dustMaterial };

      // Pointer tracking projected onto z = 0 plane in glyph-local space
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
      const hit = new THREE.Vector3();
      let pointerActive = false;
      const tilt = { x: 0, y: 0 };

      const onPointerMove = (event: PointerEvent) => {
        const rect = container.getBoundingClientRect();
        ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        tilt.x = ndc.x;
        tilt.y = ndc.y;
        raycaster.setFromCamera(ndc, camera);
        if (raycaster.ray.intersectPlane(plane, hit)) {
          points.worldToLocal(hit);
          uniforms.uPointer.value.copy(hit);
          pointerActive = true;
        }
      };
      const onPointerLeave = () => {
        pointerActive = false;
        tilt.x = 0;
        tilt.y = 0;
      };
      container.addEventListener('pointermove', onPointerMove);
      container.addEventListener('pointerleave', onPointerLeave);

      const onResize = () => {
        width = container.clientWidth || width;
        height = container.clientHeight || height;
        camera.aspect = width / height;
        // Pull the camera back on narrow canvases so wide glyphs never clip
        camera.position.z = camera.aspect < 0.9 ? 8.2 : 6.2;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
      };
      const resizeObserver = new ResizeObserver(onResize);
      resizeObserver.observe(container);
      onResize();

      // Only render while the hero is on screen and the tab is visible
      let inView = true;
      const io = new IntersectionObserver(
        (entries) => {
          inView = entries[0]?.isIntersecting ?? true;
        },
        { threshold: 0 }
      );
      io.observe(container);

      let currentId = activeIdRef.current;
      let morph = 1;
      let smoothedScroll = 0;
      let motionLevel = uniforms.uMotion.value;
      let lastFrameTime = performance.now();
      let elapsed = 0;

      const startMorph = (nextId: string) => {
        const nextShape = shapes.get(nextId);
        if (!nextShape) return;
        const fromShape = shapes.get(currentId) ?? nextShape;
        (fromAttr.array as Float32Array).set(fromShape);
        (toAttr.array as Float32Array).set(nextShape);
        fromAttr.needsUpdate = true;
        toAttr.needsUpdate = true;
        currentId = nextId;
        morph = 0;
      };

      const tick = () => {
        rafId = requestAnimationFrame(tick);
        const now = performance.now();
        const delta = Math.min(Math.max((now - lastFrameTime) / 1000, 0.001), 0.05);
        lastFrameTime = now;
        if (!inView || document.hidden) return;

        const isPaused = pausedRef.current;
        motionLevel += ((isPaused ? 0 : 1) - motionLevel) * Math.min(1, delta * 4);
        uniforms.uMotion.value = motionLevel;
        elapsed += delta * motionLevel;
        uniforms.uTime.value = elapsed;

        if (activeIdRef.current !== currentId) {
          startMorph(activeIdRef.current);
        }
        if (morph < 1) {
          morph = Math.min(1, morph + delta / (isPaused ? 0.45 : 1.5));
        }
        uniforms.uMorph.value = easeInOutCubic(morph);

        const targetScroll = Math.min(1, Math.max(0, scrollRef.current.current));
        smoothedScroll += (targetScroll - smoothedScroll) * Math.min(1, delta * 7);
        uniforms.uScroll.value = easeInOutCubic(smoothedScroll);

        const targetStrength = pointerActive ? 1 : 0;
        uniforms.uPointerStrength.value +=
          (targetStrength - uniforms.uPointerStrength.value) * Math.min(1, delta * 5);

        const idleSpin = Math.sin(elapsed * 0.35) * 0.22;
        group.rotation.y +=
          (tilt.x * 0.35 + idleSpin + smoothedScroll * 0.5 - group.rotation.y) *
          Math.min(1, delta * 3);
        group.rotation.x += (-tilt.y * 0.2 - group.rotation.x) * Math.min(1, delta * 3);
        dust.rotation.y = elapsed * 0.02;

        renderer.render(scene, camera);
      };

      tick();
      onReadyChange?.(true);

      cleanupScene = () => {
        themeTargetsRef.current = null;
        cancelAnimationFrame(rafId);
        resizeObserver.disconnect();
        io.disconnect();
        container.removeEventListener('pointermove', onPointerMove);
        container.removeEventListener('pointerleave', onPointerLeave);
        geometry.dispose();
        material.dispose();
        dustGeometry.dispose();
        dustMaterial.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      };
    };

    void start();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      cleanupScene?.();
    };
    // glyphKey captures glyph list changes without tearing down WebGL on theme switches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [glyphKey, destinationGlyph.text]);

  if (failed) {
    const active = glyphs.find((g) => g.id === activeId) ?? glyphs[0];
    return (
      <div
        className={`flex items-center justify-center ${className ?? ''}`}
        aria-hidden="true"
      >
        <span className="font-mono text-[9rem] font-extrabold leading-none text-[var(--ku-accent-text)] sm:text-[12rem]">
          {active?.text}
        </span>
      </div>
    );
  }

  return <div ref={mountRef} className={className} aria-hidden="true" />;
}
