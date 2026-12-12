# Design System Master — 多組別才藝比賽實時評分系統 (`gradingsys`)

> **Source of Truth** — Generated & structured following `ui-ux-pro-max`, `design-system` (three-layer tokens), and `ui-styling` skills, aligned with `.agent/rules/scoring-rules.md`.

## 1. Visual Direction: Refined Stage Editorial

- **Identity**: Warm Ivory canvas + Obsidian Stage Ink, unified across all three portals (`/`, `/admin`, `/judge`).
- **Role-Differentiated Brand Accents**:
  - **Admin Console (`/admin`)**: Stage Vermilion (`#E85D2A`, hover `#D14D1D`) paired with Obsidian (`#0D0D0F`) sidebar and Warm Ivory (`#F2ECE7`) workspace.
  - **Judge Mobile (`/judge`)**: Stage Amber-Gold (`#FFB300`, hover `#F5A300`, dark-surface highlight `#FFD54F`) paired with pure high-legibility Light (`#FFFFFF`) and OLED Dark (`#0E0E10`) modes.
  - **Anti-Error Sticky Banner**: Always Obsidian (`#101013`) + Amber-Gold (`#FFB300`) bottom border + `#FFD54F` bold typography (`text-2xl`–`text-4xl`) for maximum contrast in both sunlit and dimly lit auditoriums.

## 2. Three-Layer Token Architecture (`src/app/tokens.css`)

1. **Primitive Layer (`--palette-*`)**: Raw warm-stone neutral scale, Stage Vermilion, Stage Amber-Gold, and semantic status palettes (Emerald, Rose, Sky).
2. **Semantic Layer**:
   - Surfaces: `--surface-canvas`, `--surface-elevated`, `--surface-subtle`, `--surface-muted`, `--surface-inverse`
   - Ink: `--ink-primary`, `--ink-secondary`, `--ink-muted`, `--ink-inverse`
   - Borders: `--border-default`, `--border-strong`, `--border-subtle`
   - Brand & Focus: `--brand-accent`, `--brand-accent-hover`, `--brand-accent-soft`, `--brand-accent-ink`, `--focus-ring`
3. **Component Layer**:
   - `--card-radius`, `--btn-radius`, `--input-radius`, `--modal-scrim`, `--sticky-header-offset`
   - Motion: `--duration-fast` (`150ms`), `--duration-base` (`220ms`), `--ease-standard` (`cubic-bezier(0.2, 0, 0, 1)`)

## 3. Typography (`next/font/google`)

- **UI / Display**: `Plus Jakarta Sans` + `Noto Sans TC` (`--font-sans`)
- **Tabular / Codes / Scores**: `JetBrains Mono` (`--font-mono`), paired with `tabular-nums` on all scores, weights, and progress counters.
- **Scale**: Base `16px` (`1rem`), line-height `1.5`. Minimum readable label `12px` (`text-xs`).

## 4. Accessibility & Interaction Contract (Non-Negotiable)

- **Contrast**: Normal text `>= 4.5:1`, large text & UI borders/icons `>= 3:1` in **both** Light and Judge Dark modes.
- **Touch Targets**: `>= 44×44px` (`min-h-[44px] min-w-[44px]`) on all interactive controls, with `>= 8px` (`gap-2`) spacing between adjacent targets.
- **Viewport & Safe Areas**: Never disable pinch-to-zoom (`maximumScale: 1` prohibited). Respect `env(safe-area-inset-bottom)` on fixed bottom bars and bottom-sheet modals.
- **Focus Not Obscured (WCAG 2.2 AA)**: Apply `scroll-padding-top: var(--sticky-header-offset)` globally and override per-route where sticky headers are taller (e.g. Judge `ScoringForm`).
- **Keyboard & Modals**: Every modal supports `Escape` to close (when not busy), focus restoration, `role="dialog"`, `aria-modal="true"`, and visible `:focus-visible` rings.
- **Icons**: Lucide SVG icons only (no emojis as structural icons). Decorative icons beside visible text must include `aria-hidden="true"`.
- **Reduced Motion**: Respect `@media (prefers-reduced-motion: reduce)` across all transitions and animations.
