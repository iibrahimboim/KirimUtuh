/**
 * TypeScript adaptation of .agents/skills/liquid-glass/liquid-glass.js
 * Preserves the exact SVG sRGB displacement-map refraction rim + frosted fallback.
 */

export interface LiquidGlassOptions {
  scale?: number;
  chroma?: number;
  border?: number;
  mapBlur?: number;
  blur?: number;
  saturate?: number;
  radius?: number | null;
  fallbackBlur?: number;
}

export interface LiquidGlassInstance {
  supported: boolean;
  refresh: () => void;
  destroy: () => void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
let filterUid = 0;
let sharedSvgDefs: SVGDefsElement | null = null;
let cachedSupport: boolean | null = null;

function isRefractionSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  if (cachedSupport !== null) {
    return cachedSupport;
  }

  const ua = navigator.userAgent;
  const isSafari = /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua);
  const isFirefox = /Firefox/.test(ua);
  if (isSafari || isFirefox) {
    cachedSupport = false;
    return false;
  }
  if (typeof CSS === 'undefined' || !CSS.supports('backdrop-filter', 'url(#lg)')) {
    cachedSupport = false;
    return false;
  }

  try {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      cachedSupport = false;
      return false;
    }
    ctx.getImageData(0, 0, 1, 1);
    cachedSupport = true;
    return true;
  } catch {
    cachedSupport = false;
    return false;
  }
}

function ensureSharedDefs(): SVGDefsElement {
  if (sharedSvgDefs && document.body.contains(sharedSvgDefs)) {
    return sharedSvgDefs;
  }
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.style.pointerEvents = 'none';

  const defs = document.createElementNS(SVG_NS, 'defs');
  svg.appendChild(defs);
  document.body.appendChild(svg);
  sharedSvgDefs = defs;
  return defs;
}

function makeDisplacementMap(
  w: number,
  h: number,
  radius: number,
  border: number,
  mapBlur: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const gx = ctx.createLinearGradient(0, 0, w, 0);
  gx.addColorStop(0, 'rgb(0,0,0)');
  gx.addColorStop(1, 'rgb(255,0,0)');
  ctx.fillStyle = gx;
  ctx.fillRect(0, 0, w, h);

  const gy = ctx.createLinearGradient(0, 0, 0, h);
  gy.addColorStop(0, 'rgb(0,0,0)');
  gy.addColorStop(1, 'rgb(0,0,255)');
  ctx.globalCompositeOperation = 'difference';
  ctx.fillStyle = gy;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'source-over';
  const inset = border * Math.min(w, h);
  ctx.filter = `blur(${mapBlur}px)`;
  ctx.fillStyle = 'rgba(128,128,128,0.94)';
  ctx.beginPath();
  ctx.roundRect(
    inset,
    inset,
    Math.max(4, w - inset * 2),
    Math.max(4, h - inset * 2),
    Math.max(radius - inset, 2)
  );
  ctx.fill();
  ctx.filter = 'none';
  return canvas.toDataURL();
}

function buildRefractionFilter(id: string, scales: [number, number, number]) {
  const filter = document.createElementNS(SVG_NS, 'filter');
  filter.setAttribute('id', id);
  filter.setAttribute('x', '0');
  filter.setAttribute('y', '0');
  filter.setAttribute('width', '100%');
  filter.setAttribute('height', '100%');
  // Mandatory per liquid-glass skill: prevents neutral gray phantom offset
  filter.setAttribute('color-interpolation-filters', 'sRGB');

  const feImage = document.createElementNS(SVG_NS, 'feImage');
  feImage.setAttribute('x', '0');
  feImage.setAttribute('y', '0');
  feImage.setAttribute('result', 'map');
  feImage.setAttribute('preserveAspectRatio', 'none');
  filter.appendChild(feImage);

  const channelMatrices = [
    '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
    '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
    '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
  ];

  const channels: string[] = [];
  for (let i = 0; i < 3; i++) {
    const disp = document.createElementNS(SVG_NS, 'feDisplacementMap');
    disp.setAttribute('in', 'SourceGraphic');
    disp.setAttribute('in2', 'map');
    disp.setAttribute('scale', String(scales[i]));
    disp.setAttribute('xChannelSelector', 'R');
    disp.setAttribute('yChannelSelector', 'B');
    disp.setAttribute('result', `d${i}`);
    filter.appendChild(disp);

    const cm = document.createElementNS(SVG_NS, 'feColorMatrix');
    cm.setAttribute('in', `d${i}`);
    cm.setAttribute('type', 'matrix');
    cm.setAttribute('values', channelMatrices[i]);
    cm.setAttribute('result', `c${i}`);
    filter.appendChild(cm);
    channels.push(`c${i}`);
  }

  const blend1 = document.createElementNS(SVG_NS, 'feBlend');
  blend1.setAttribute('in', channels[0]);
  blend1.setAttribute('in2', channels[1]);
  blend1.setAttribute('mode', 'screen');
  blend1.setAttribute('result', 'c01');
  filter.appendChild(blend1);

  const blend2 = document.createElementNS(SVG_NS, 'feBlend');
  blend2.setAttribute('in', 'c01');
  blend2.setAttribute('in2', channels[2]);
  blend2.setAttribute('mode', 'screen');
  filter.appendChild(blend2);

  ensureSharedDefs().appendChild(filter);
  return { filter, feImage };
}

function resolveBorderRadius(
  el: HTMLElement,
  w: number,
  h: number,
  override?: number | null
): number {
  if (override != null) return override;
  const raw = window.getComputedStyle(el).borderTopLeftRadius || '16px';
  const val = parseFloat(raw) || 16;
  return raw.trim().endsWith('%') ? (val / 100) * Math.min(w, h) : val;
}

export function attachLiquidGlass(
  el: HTMLElement,
  opts?: LiquidGlassOptions
): LiquidGlassInstance {
  const o = {
    scale: -54,
    chroma: 4,
    border: 0.08,
    mapBlur: 11,
    blur: 14,
    saturate: 1.4,
    radius: null as number | null,
    fallbackBlur: 18,
    ...opts,
  };

  // Per liquid-glass skill: avoid heavy SVG map on elements > 800px per side; use frosted glass
  const initialMaxSide = Math.max(el.offsetWidth, el.offsetHeight);
  if (!isRefractionSupported() || initialMaxSide > 800) {
    const frosted = `blur(${o.fallbackBlur}px) saturate(${o.saturate})`;
    el.style.backdropFilter = frosted;
    el.style.setProperty('-webkit-backdrop-filter', frosted);
    return {
      supported: false,
      refresh: () => {},
      destroy: () => {
        el.style.backdropFilter = '';
        el.style.removeProperty('-webkit-backdrop-filter');
      },
    };
  }

  const id = `ku-lg-filter-${++filterUid}`;
  const scales: [number, number, number] = [
    o.scale,
    o.scale + o.chroma,
    o.scale + 2 * o.chroma,
  ];
  const parts = buildRefractionFilter(id, scales);

  const refresh = () => {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (!w || !h) return;

    if (Math.max(w, h) > 800) {
      const frosted = `blur(${o.fallbackBlur}px) saturate(${o.saturate})`;
      el.style.backdropFilter = frosted;
      el.style.setProperty('-webkit-backdrop-filter', frosted);
      return;
    }

    const radius = resolveBorderRadius(el, w, h, o.radius);
    const dataUrl = makeDisplacementMap(w, h, radius, o.border, o.mapBlur);
    if (dataUrl) {
      parts.feImage.setAttribute('href', dataUrl);
      parts.feImage.setAttribute('width', String(w));
      parts.feImage.setAttribute('height', String(h));
      el.style.backdropFilter = `url(#${id}) blur(${o.blur}px) saturate(${o.saturate})`;
    }
  };

  refresh();

  let timer: ReturnType<typeof setTimeout> | null = null;
  const ro = new ResizeObserver(() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(refresh, 140);
  });
  ro.observe(el);

  return {
    supported: true,
    refresh,
    destroy: () => {
      ro.disconnect();
      if (timer) clearTimeout(timer);
      parts.filter.remove();
      el.style.backdropFilter = '';
      el.style.removeProperty('-webkit-backdrop-filter');
    },
  };
}
