# WorkSphere — Design System Specification

**Aesthetic Direction:** Editorial, calm, architectural SaaS—designed for focused daily institutional work. Avoids neon gradients, purple/indigo defaults, and cluttered glassmorphism.

---

## 1. Brand Identity

- **Name:** WorkSphere
- **Tagline:** *Plan. Connect. Achieve.*
- **Visual Symbol:** A precision-drawn geometric sphere enclosing interconnected teamwork nodes that subtly trace a **W** monogram, symbolizing coordinated progress and collective execution.

### Brand Assets
| Asset | Purpose | Path |
| :--- | :--- | :--- |
| Primary Logo (Light BG) | Auth screens, printed reports, documentation | `public/branding/logo.svg` |
| Light Logo (Dark BG) | Deep Forest Green sidebar & dark headers | `public/branding/logo-light.svg` |
| Dark Logo (Monochrome/Print) | Formal exports & dark-ink contexts | `public/branding/logo-dark.svg` |
| Logomark | Collapsed sidebar, mobile header, loading screen | `public/branding/logomark.svg` |
| Favicon | Browser tab icon | `public/favicon.svg` |

---

## 2. Colour System

### Core Palette
| Token | Hex | Usage |
| :--- | :--- | :--- |
| **Deep Forest Green** | `#12372A` | Primary sidebar background, dark brand accents, primary CTA buttons |
| **Secondary Green** | `#245542` | Hover states on primary buttons, active sidebar pills, secondary emphasis |
| **Warm Ivory** | `#FAF8EF` | Main application canvas background |
| **White Surface** | `#FFFFFF` | Cards, Kanban columns, modals, drawers, tables |
| **Golden Yellow** | `#F4CF55` | Brand highlight, active focus accent, In Progress indicator |
| **Primary Text** | `#24332B` | Headings, body copy, primary labels (WCAG AAA on white/ivory) |
| **Secondary Text** | `#78847C` | Metadata, timestamps, helper text, muted labels |
| **Border** | `#E3E7DC` | Card dividers, input borders, table rules |

### Semantic Status Tokens (Color + Icon + Label)
Status is **never** communicated by color alone; every badge pairs an icon, distinct label, and high-contrast surface/text pair.

| Status / State | Surface | Text / Border | Icon |
| :--- | :--- | :--- | :--- |
| **To Do** | `#F1F3EE` (Muted Slate) | `#47554D` | `Circle` |
| **In Progress** | `#FEF7DC` (Soft Gold) | `#7A5C00` (border `#F4CF55`) | `Clock` / `PlayCircle` |
| **Under Review** | `#FDF0E2` (Warm Amber) | `#9A4D0C` | `Eye` |
| **Completed** | `#E7F3EC` (Forest Tint) | `#1B5E3F` | `CheckCircle2` |
| **Overdue** | `#FBEAEA` (Muted Red) | `#9E2A2B` | `AlertTriangle` |

### Priority Tokens
- **Low:** `#F1F3EE` / `#55635B`
- **Medium:** `#FEF7DC` / `#7A5C00`
- **High:** `#FDF0E2` / `#9A4D0C`
- **Urgent:** `#FBEAEA` / `#9E2A2B`

---

## 3. Typography

- **Display / Page Headings:** `DM Serif Display` (Google Fonts) — used for page titles (`h1`), section titles (`h2` where editorial), and login hero headings.
- **Body & UI Text:** `Inter` — 400 regular for descriptions, 500 medium for navigation, buttons, and table headers, 600 semibold for card titles and badges.
- **Scale:**
  - Page Title: `28px–32px` (`1.75rem–2rem`), `DM Serif Display`, line-height `1.2`
  - Section Heading: `18px–20px` (`1.125rem–1.25rem`), `Inter` 600
  - Body: `14px` (`0.875rem`), `Inter` 400, line-height `1.5`
  - Metadata / Caption: `12px` (`0.75rem`), `Inter` 500

---

## 4. Spacing, Elevation & Motion

- **Layout Grid:** Collapsible `256px` (expanded) / `72px` (collapsed) Deep Forest Green sidebar on desktop; responsive slide-over drawer on mobile (`< 1024px`).
- **Border Radii:** `12px` (`rounded-xl`) for cards and modals, `8px` (`rounded-lg`) for inputs/buttons, `9999px` (`rounded-full`) for status pills and avatars.
- **Elevation:** Minimal hairline borders (`1px solid #E3E7DC`) paired with subtle soft shadows (`0 1px 3px rgba(18, 55, 42, 0.05)`) rather than heavy drop shadows.
- **Motion:** Restrained 150ms–200ms cubic-bezier transitions for sidebar collapse, drawer slide-ins, and Kanban card hover states. Respects `prefers-reduced-motion`.

---

## 5. Accessibility Standards

- Visible focus rings (`2px` `#245542` / `#F4CF55` depending on surface).
- Keyboard-accessible Kanban task movement via status dropdown + `dnd-kit` keyboard sensor (`Space` / `Arrow` keys).
- All interactive icon-only buttons require `aria-label`.
- Confirmation dialogs for destructive actions (project/task/document deletion).
