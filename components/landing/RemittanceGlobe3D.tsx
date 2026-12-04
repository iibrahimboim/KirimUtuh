'use client';

import type { ExchangeRateQuote, FxCurrencyCode } from '@/lib/types/domain';
import { useTheme } from 'next-themes';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';

interface CorridorNode {
  code: FxCurrencyCode;
  city: string;
  country: string;
  lat: number;
  lon: number;
  targetRotY: number;
}

const JAKARTA_COORDS = { lat: -6.2088, lon: 106.8456 };

const CORRIDOR_NODES: CorridorNode[] = [
  { code: 'USD', city: 'New York', country: 'Amerika Serikat', lat: 40.7128, lon: -74.006, targetRotY: -1.35 },
  { code: 'JPY', city: 'Tokyo', country: 'Jepang', lat: 35.6762, lon: 139.6503, targetRotY: -2.15 },
  { code: 'SAR', city: 'Riyadh', country: 'Arab Saudi', lat: 24.7136, lon: 46.6753, targetRotY: -1.45 },
  { code: 'SGD', city: 'Singapura', country: 'Singapura', lat: 1.3521, lon: 103.8198, targetRotY: -1.85 },
  { code: 'MYR', city: 'Kuala Lumpur', country: 'Malaysia', lat: 3.139, lon: 101.6869, targetRotY: -1.82 },
  { code: 'EUR', city: 'Frankfurt', country: 'Jerman (ECB)', lat: 50.1109, lon: 8.6821, targetRotY: -1.18 },
];

function latLonToVector3(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lon + 180) * (Math.PI / 180);

  const x = -(radius * Math.sin(phi) * Math.cos(theta));
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

interface RemittanceGlobe3DProps {
  quotes: Record<FxCurrencyCode, ExchangeRateQuote>;
  selectedCorridor: FxCurrencyCode;
  onSelectCorridor: (code: FxCurrencyCode) => void;
}

export function RemittanceGlobe3D({
  quotes,
  selectedCorridor,
  onSelectCorridor,
}: RemittanceGlobe3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const selectedCorridorRef = useRef<FxCurrencyCode>(selectedCorridor);
  const isPausedRef = useRef(false);

  const { resolvedTheme } = useTheme();
  const [isPaused, setIsPaused] = useState(false);
  const [webglReady, setWebglReady] = useState(true);
  const [tiltHud, setTiltHud] = useState({ x: 0, y: 0 });

  useEffect(() => {
    selectedCorridorRef.current = selectedCorridor;
  }, [selectedCorridor]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (media.matches) {
      setIsPaused(true);
      isPausedRef.current = true;
    }
    const onChange = (e: MediaQueryListEvent) => {
      setIsPaused(e.matches);
      isPausedRef.current = e.matches;
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  const activeNode = useMemo(
    () => CORRIDOR_NODES.find((n) => n.code === selectedCorridor) ?? CORRIDOR_NODES[0],
    [selectedCorridor]
  );

  const activeQuote = quotes[selectedCorridor];

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isDark = resolvedTheme !== 'light';
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglReady(false);
      return;
    }

    const width = container.clientWidth || 440;
    const height = container.clientHeight || 420;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0.25, 4.35);

    const rootGroup = new THREE.Group();
    const globeGroup = new THREE.Group();
    // Initial orientation facing Southeast Asia / Indian Ocean
    globeGroup.rotation.y = -1.85;
    globeGroup.rotation.x = 0.18;
    rootGroup.add(globeGroup);
    scene.add(rootGroup);

    const radius = 1.32;
    const disposables: Array<{ dispose: () => void }> = [];

    // 1. Inner Core Sphere (Deep Obsidian Blue / Slate depth)
    const coreGeo = new THREE.SphereGeometry(radius * 0.985, 40, 40);
    const coreMat = new THREE.MeshBasicMaterial({
      color: isDark ? 0x060913 : 0xe6eef9,
      transparent: true,
      opacity: isDark ? 0.92 : 0.88,
    });
    globeGroup.add(new THREE.Mesh(coreGeo, coreMat));
    disposables.push(coreGeo, coreMat);

    // 2. Subtle Graticule Wireframe Shell
    const wireGeo = new THREE.SphereGeometry(radius * 0.992, 24, 16);
    const wireMat = new THREE.MeshBasicMaterial({
      color: isDark ? 0x1e2b4a : 0x94a3b8,
      wireframe: true,
      transparent: true,
      opacity: isDark ? 0.24 : 0.22,
    });
    globeGroup.add(new THREE.Mesh(wireGeo, wireMat));
    disposables.push(wireGeo, wireMat);

    // 3. Fibonacci Lattice Surface Point Cloud (1,350 points)
    const pointCount = 1350;
    const positions = new Float32Array(pointCount * 3);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < pointCount; i++) {
      const y = 1 - (i / (pointCount - 1)) * 2;
      const rSlice = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;
      positions[i * 3] = Math.cos(theta) * rSlice * radius;
      positions[i * 3 + 1] = y * radius;
      positions[i * 3 + 2] = Math.sin(theta) * rSlice * radius;
    }

    const latticeGeo = new THREE.BufferGeometry();
    latticeGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const latticeMat = new THREE.PointsMaterial({
      color: isDark ? 0x3b82f6 : 0x1d4ed8,
      size: 0.018,
      transparent: true,
      opacity: isDark ? 0.45 : 0.4,
    });
    globeGroup.add(new THREE.Points(latticeGeo, latticeMat));
    disposables.push(latticeGeo, latticeMat);

    // 4. Destination Hub Marker: Jakarta / Indonesia
    const jakartaPos = latLonToVector3(JAKARTA_COORDS.lat, JAKARTA_COORDS.lon, radius);
    const hubGeo = new THREE.SphereGeometry(0.042, 16, 16);
    const hubMat = new THREE.MeshBasicMaterial({
      color: isDark ? 0x3b82f6 : 0x1d4ed8,
    });
    const jakartaMesh = new THREE.Mesh(hubGeo, hubMat);
    jakartaMesh.position.copy(jakartaPos);
    globeGroup.add(jakartaMesh);
    disposables.push(hubGeo, hubMat);

    const haloGeo = new THREE.RingGeometry(0.058, 0.085, 24);
    const haloMat = new THREE.MeshBasicMaterial({
      color: isDark ? 0x06b6d4 : 0x0e7490,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.copy(jakartaPos.clone().multiplyScalar(1.005));
    haloMesh.lookAt(jakartaPos.clone().multiplyScalar(2));
    globeGroup.add(haloMesh);
    disposables.push(haloGeo, haloMat);

    // 5. Remittance Corridor Great-Circle Arcs + Animated Pulse Packets
    const arcEntries: Array<{
      code: FxCurrencyCode;
      curve: THREE.QuadraticBezierCurve3;
      lineMat: THREE.LineBasicMaterial;
      packetMesh: THREE.Mesh;
      originMat: THREE.MeshBasicMaterial;
      phaseOffset: number;
    }> = [];

    CORRIDOR_NODES.forEach((node, idx) => {
      const originPos = latLonToVector3(node.lat, node.lon, radius);
      const distance = originPos.distanceTo(jakartaPos);
      const midPoint = originPos
        .clone()
        .add(jakartaPos)
        .multiplyScalar(0.5)
        .normalize()
        .multiplyScalar(radius + distance * 0.34);

      const curve = new THREE.QuadraticBezierCurve3(originPos, midPoint, jakartaPos);
      const arcPoints = curve.getPoints(56);
      const arcGeo = new THREE.BufferGeometry().setFromPoints(arcPoints);
      const lineMat = new THREE.LineBasicMaterial({
        color: isDark ? 0x6366f1 : 0x4338ca,
        transparent: true,
        opacity: 0.35,
      });
      const arcLine = new THREE.Line(arcGeo, lineMat);
      globeGroup.add(arcLine);
      disposables.push(arcGeo, lineMat);

      const originGeo = new THREE.SphereGeometry(0.028, 12, 12);
      const originMat = new THREE.MeshBasicMaterial({
        color: isDark ? 0x6366f1 : 0x4338ca,
      });
      const originMesh = new THREE.Mesh(originGeo, originMat);
      originMesh.position.copy(originPos);
      globeGroup.add(originMesh);
      disposables.push(originGeo, originMat);

      const packetGeo = new THREE.SphereGeometry(0.032, 12, 12);
      const packetMat = new THREE.MeshBasicMaterial({
        color: isDark ? 0x22d3ee : 0x0e7490,
      });
      const packetMesh = new THREE.Mesh(packetGeo, packetMat);
      packetMesh.position.copy(curve.getPoint(0.5));
      globeGroup.add(packetMesh);
      disposables.push(packetGeo, packetMat);

      arcEntries.push({
        code: node.code,
        curve,
        lineMat,
        packetMesh,
        originMat,
        phaseOffset: idx * 0.17,
      });
    });

    // 6. Outer Orbital Ring Accent
    const orbitGeo = new THREE.RingGeometry(radius * 1.16, radius * 1.168, 72);
    const orbitMat = new THREE.MeshBasicMaterial({
      color: isDark ? 0x6366f1 : 0x4338ca,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isDark ? 0.24 : 0.18,
    });
    const orbitMesh = new THREE.Mesh(orbitGeo, orbitMat);
    orbitMesh.rotation.x = Math.PI / 2.35;
    orbitMesh.rotation.y = 0.28;
    rootGroup.add(orbitMesh);
    disposables.push(orbitGeo, orbitMat);

    let frameId = 0;
    let elapsed = 0;
    let prevTime = performance.now();

    const animate = (now: number) => {
      frameId = window.requestAnimationFrame(animate);
      const dt = Math.min((now - prevTime) / 1000, 0.05);
      prevTime = now;

      if (!isPausedRef.current) {
        elapsed += dt;
      }

      const activeCode = selectedCorridorRef.current;
      const targetCorridor =
        CORRIDOR_NODES.find((c) => c.code === activeCode) ?? CORRIDOR_NODES[0];

      const gentleSpin = isPausedRef.current ? 0 : Math.sin(elapsed * 0.35) * 0.16;
      const desiredRotY = targetCorridor.targetRotY + gentleSpin + pointerTargetRef.current.x * 0.45;
      const desiredRotX = 0.18 + pointerTargetRef.current.y * 0.28;

      globeGroup.rotation.y += (desiredRotY - globeGroup.rotation.y) * 0.06;
      globeGroup.rotation.x += (desiredRotX - globeGroup.rotation.x) * 0.06;

      const pulseScale = 1 + Math.sin(elapsed * 3.2) * 0.18;
      haloMesh.scale.set(pulseScale, pulseScale, 1);

      for (const entry of arcEntries) {
        const isSelected = entry.code === activeCode;
        entry.lineMat.opacity = isSelected ? 0.95 : 0.24;
        entry.lineMat.color.setHex(
          isSelected
            ? isDark
              ? 0x06b6d4
              : 0x1d4ed8
            : isDark
              ? 0x6366f1
              : 0x4338ca
        );
        entry.originMat.color.setHex(
          isSelected
            ? isDark
              ? 0x3b82f6
              : 0x1d4ed8
            : isDark
              ? 0x818cf8
              : 0x4338ca
        );

        const t = isPausedRef.current
          ? isSelected
            ? 0.62
            : 0.3
          : (elapsed * (isSelected ? 0.42 : 0.22) + entry.phaseOffset) % 1;
        entry.packetMesh.position.copy(entry.curve.getPoint(t));
        entry.packetMesh.scale.setScalar(isSelected ? 1.25 : 0.72);
      }

      renderer.render(scene, camera);
    };

    frameId = window.requestAnimationFrame(animate);

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width === 0 || rect.height === 0) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height);
    });
    resizeObserver.observe(container);

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      for (const item of disposables) {
        item.dispose();
      }
      renderer.dispose();
    };
  }, [resolvedTheme]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const normY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    pointerTargetRef.current = { x: normX, y: normY };
    setTiltHud({ x: normX * 5, y: normY * -5 });
  };

  const handlePointerLeave = () => {
    pointerTargetRef.current = { x: 0, y: 0 };
    setTiltHud({ x: 0, y: 0 });
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="obsidian-surface relative flex min-h-[430px] flex-col justify-between overflow-hidden rounded-2xl p-4 sm:min-h-[470px] sm:p-5"
    >
      {/* R-13: Single focal ambient radial backdrop limited strictly to the 3D Hero stage */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-65"
        style={{
          background:
            'radial-gradient(circle at 52% 46%, rgba(59, 130, 246, 0.22), rgba(99, 102, 241, 0.12) 44%, transparent 74%)',
        }}
      />

      {/* Top Controls: Corridor Label + R-39 Mandatory 44px Pause/Play Motion Button */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--ku-accent-solid)]"
          />
          <span className="font-mono text-xs font-medium text-[var(--ku-text-secondary)]">
            KORIDOR AKTIF: {activeNode.city.toUpperCase()} KE JAKARTA
          </span>
        </div>

        <button
          type="button"
          onClick={() => setIsPaused((prev) => !prev)}
          aria-pressed={isPaused}
          aria-label={isPaused ? 'Putar rotasi globe 3D' : 'Jeda rotasi globe 3D'}
          className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-lg border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] px-3 text-xs font-semibold text-[var(--ku-text-primary)] transition-colors hover:border-[var(--ku-border-strong)]"
        >
          {isPaused ? (
            <>
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5.5v13l10.5-6.5L8 5.5z" />
              </svg>
              <span>Putar 3D</span>
            </>
          ) : (
            <>
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
              <span>Jeda 3D</span>
            </>
          )}
        </button>
      </div>

      {/* Three.js WebGL Viewport with Non-Zero Reserved Height (R-40) */}
      <div
        ref={mountRef}
        role="img"
        aria-label={`Visualisasi bola dunia 3D jaluran remitansi dari ${activeNode.city} (${selectedCorridor}) menuju Jakarta (IDR)`}
        className="relative z-0 mx-auto my-1 h-[250px] w-full max-w-[440px] sm:h-[275px]"
      >
        {!webglReady && (
          <div className="flex h-full items-center justify-center rounded-xl border border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] p-4 text-center text-sm text-[var(--ku-text-secondary)]">
            Mode grafis 2D aktif: Koridor {activeNode.city} ({selectedCorridor}) ke Jakarta (IDR)
          </div>
        )}
      </div>

      {/* R-10 Focal Element #2 of 2: Floating .liquid-glass Live Mid-Market Corridor Card */}
      <div
        className="liquid-glass relative z-10 rounded-xl p-3.5 transition-transform duration-200 ease-out"
        style={{
          transform: `perspective(800px) rotateX(${tiltHud.y}deg) rotateY(${tiltHud.x}deg)`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[var(--ku-text-muted)]">
              Kurs Tengah Live ({activeNode.country} ke Indonesia)
            </p>
            <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[var(--ku-text-primary)] sm:text-xl">
              1 {selectedCorridor} = Rp{' '}
              {activeQuote
                ? activeQuote.mid_market_rate.toLocaleString('id-ID', {
                    maximumFractionDigits: selectedCorridor === 'JPY' ? 2 : 0,
                  })
                : '0'}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--ku-border-strong)] bg-[var(--ku-accent-soft)] px-2.5 py-1.5 text-right">
            <p className="font-mono text-[11px] font-semibold text-[var(--ku-accent-text)]">
              0% SPREAD
            </p>
            <p className="font-mono text-[10px] text-[var(--ku-text-secondary)]">
              {activeQuote?.rate_date ?? 'ECB / Frankfurter v2'}
            </p>
          </div>
        </div>

        {/* Interactive Corridor Selector Tabs (44px Touch Targets per R-03) */}
        <div
          role="tablist"
          aria-label="Pilih koridor mata uang pada globe 3D"
          className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-6"
        >
          {CORRIDOR_NODES.map((node) => {
            const selected = node.code === selectedCorridor;
            return (
              <button
                key={node.code}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onSelectCorridor(node.code)}
                className={`min-h-[44px] rounded-lg border px-2 font-mono text-xs font-semibold transition-all ${
                  selected
                    ? 'border-[var(--ku-border-strong)] bg-[var(--ku-accent-solid)] text-[var(--ku-accent-on-solid)]'
                    : 'border-[var(--ku-border)] bg-[var(--ku-bg-subtle)] text-[var(--ku-text-secondary)] hover:border-[var(--ku-border-strong)] hover:text-[var(--ku-text-primary)]'
                }`}
              >
                {node.code}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
