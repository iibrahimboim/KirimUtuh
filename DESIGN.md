# KirimUtuh Design System & Direction

## Identity & Character
- **Product**: KirimUtuh, a P2P cross-border remittance and mid-market currency swap platform with simultaneous family Auto-Split settlement.
- **Audience**: Indonesian migrant workers (PMI), remote global freelancers, domestic FX seekers (students, Umrah pilgrims, import SMEs), and competition technical evaluators.
- **Visual Language**: Precision financial instrument. Calm deep obsidian blue depth paired with high-legibility tabular numbers and Electric Blue / Indigo neo-bank settlement signals.
- **Dial**: `ENERGY 2 / RHYTHM 3 / MOTION 2`

## One-Line Decision Log (R-31 & R-37)
- **Color Palette (R-01 owner override via R-37, R-25, R-29)**: Deep Obsidian Blue (`#05070B` dark / `#EEF3FB` light) reduces glare on dense numerical telemetry; Electric Blue (`#3B82F6` glow / `#2563EB` WCAG AA button fill / `#1D4ED8` light) and Deep Indigo (`#6366F1` / `#4F46E5`) signal verified zero-spread settlement and blue-tinted `.liquid-glass` borders (per owner Cyber Blue Neo-Bank override), while Cyan (`#06B6D4` / `#22D3EE` / `#0E7490`) distinguishes active P2P corridor arcs.
- **Theme Support (R-21, R-34)**: Ships Deep Obsidian dark mode by default with a working Light/Dark toggle across `(landing)` and `/docs`, maintaining WCAG AA contrast (`>= 4.5:1`) in both modes.
- **Typography (R-06)**: `Plus Jakarta Sans` provides clear Indonesian/English UI legibility at compact sizes, paired with `IBM Plex Mono` (`tabular-nums`) so live currency rates and Rupiah split columns align vertically.
- **Layout & Rhythm (R-05 owner override, RHYTHM 3)**: Varies composition across three distinct sections: a 2-column Hero with interactive 3D globe, an asymmetric Bento Grid (kept via explicit owner override for Proposal Bab 3.7), and a split tabular Live Kurs + P2P Order Book desk.
- **Glassmorphism & Liquid Glass Override (R-10 owner override via R-37)**: On `(landing)`, `.liquid-glass` is capped to 2 focal elements; on `/dashboard`, the product owner explicitly requested Liquid Glass across all dashboard cards, implemented via rim-confined SVG refraction (`sRGB` displacement map + specular inset border + frosted fallback) over subtle `oklab` ambient lighting while keeping card interiors high-contrast and legible.
- **Glow Dose Cap (R-13)**: Soft Electric Blue and Indigo radial lighting is used behind the 3D Remittance Globe focal stage and as subtle blue-tinted ambient depth on `/dashboard`.
- **Border Radius Hierarchy (R-11)**: `16px` (`rounded-2xl`) for primary structural containers, `12px` (`rounded-xl`) for inner data sub-panels, and `8px` (`rounded-lg`) for interactive buttons and corridor tabs; zero all-pill monotony.
- **Icons & Logo (R-04, R-23)**: Custom inline geometric SVG swap emblem and corridor/ledger glyphs tied directly to escrow locking, currency exchange, and family account splitting.
- **Motion & Accessibility (R-19, R-32, R-39)**: Pointer-driven 3D globe tilt and mount transitions guide focus to live corridor routes, halt automatically under `prefers-reduced-motion: reduce`, and expose a dedicated 44px Pause/Play button for continuous rotation.
