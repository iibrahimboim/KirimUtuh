# KirimUtuh Design System & Direction

## Identity & Character
- **Product**: KirimUtuh, a P2P cross-border remittance and mid-market currency swap platform with simultaneous family Auto-Split settlement.
- **Audience**: Indonesian migrant workers (PMI), remote global freelancers, domestic FX seekers (students, Umrah pilgrims, import SMEs), and competition technical evaluators.
- **Visual Language**: Precision financial instrument. Calm dark obsidian depth paired with high-legibility tabular numbers and emerald settlement signals.
- **Dial**: `ENERGY 2 / RHYTHM 3 / MOTION 2`

## One-Line Decision Log (R-31 & R-37)
- **Color Palette (R-01, R-25, R-29)**: Deep Obsidian (`#07090E` dark / `#F6F8FB` light) reduces glare on dense numerical telemetry, Emerald (`#10B981` / `#047857`) signals verified zero-spread settlement, and Cyan (`#06B6D4` / `#0E7490`) distinguishes active P2P corridor arcs.
- **Theme Support (R-21, R-34)**: Ships Deep Obsidian dark mode by default with a working Light/Dark toggle across `(landing)` and `/docs`, maintaining WCAG AA contrast (`>= 4.5:1`) in both modes.
- **Typography (R-06)**: `Plus Jakarta Sans` provides clear Indonesian/English UI legibility at compact sizes, paired with `IBM Plex Mono` (`tabular-nums`) so live currency rates and Rupiah split columns align vertically.
- **Layout & Rhythm (R-05 owner override, RHYTHM 3)**: Varies composition across three distinct sections: a 2-column Hero with interactive 3D globe, an asymmetric Bento Grid (kept via explicit owner override for Proposal Bab 3.7), and a split tabular Live Kurs + P2P Order Book desk.
- **Glassmorphism Dose Cap (R-10)**: `.liquid-glass` (`backdrop-filter: blur(20px)`) is restricted strictly to 2 focal elements (the floating header navigation and the 3D Hero telemetry overlay), while Bento cards use solid layered surfaces.
- **Glow Dose Cap (R-13)**: Soft emerald/cyan radial lighting is used only once behind the 3D Remittance Globe focal stage.
- **Border Radius Hierarchy (R-11)**: `16px` (`rounded-2xl`) for primary structural containers, `12px` (`rounded-xl`) for inner data sub-panels, and `8px` (`rounded-lg`) for interactive buttons and corridor tabs; zero all-pill monotony.
- **Icons & Logo (R-04, R-23)**: Custom inline geometric SVG swap emblem and corridor/ledger glyphs tied directly to escrow locking, currency exchange, and family account splitting.
- **Motion & Accessibility (R-19, R-32, R-39)**: Pointer-driven 3D globe tilt and mount transitions guide focus to live corridor routes, halt automatically under `prefers-reduced-motion: reduce`, and expose a dedicated 44px Pause/Play button for continuous rotation.
