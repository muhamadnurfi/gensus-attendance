# GENSUS Attendance System --- DESIGN.md

> **Purpose:** This document defines the visual language, interaction
> patterns, and UI quality standards for GENSUS Attendance System. Use
> it as design guidance when building or refining the product---not as
> permission to change established business rules or workflows.
>
> **Product:** GENSUS Attendance System\
> **Primary users:** Admin and Panitia\
> **Timezone:** Asia/Jakarta\
> **UI stack:** React + TypeScript, TanStack Start, Tailwind CSS,
> shadcn/ui\
> **Status:** Living design document; update it when a deliberate design
> decision changes.

---

## 1. Product Design Intent

GENSUS is an attendance and session-management tool used by an
organization. It should feel:

-   **Clear:** users can understand the current state of a session or
    attendance record at a glance.
-   **Reliable:** actions have predictable outcomes, confirmations where
    needed, and clear feedback.
-   **Efficient:** common tasks such as starting a session, recording
    attendance, and checking summaries require minimal friction.
-   **Professional, calm, and welcoming:** a modern administrative
    interface without looking sterile, overly playful, or crowded.
-   **Accessible and responsive:** comfortable to use on desktop,
    tablet, and mobile.

The interface should prioritize operational clarity over decorative
visuals. Avoid unnecessary animation, oversized marketing-style
headings, excessive gradients, or ornamental dashboard cards that do not
help users make decisions.

## 2. Design Principles

1.  **Clarity before density.** Show the information users need for the
    current task; place secondary details behind a detail view or
    expandable area.
2.  **Consistent patterns.** Use the same button hierarchy, status
    badges, form behavior, and table actions throughout the app.
3.  **Actionable dashboards.** Metrics should explain the current
    situation and link to a relevant list or workflow where practical.
4.  **Safe administration.** Destructive or consequential actions
    require clear labels and appropriate confirmation.
5.  **Accessible color.** Never communicate status using color alone;
    pair color with text, icon, or other visual cue.
6.  **Preserve established rules.** UI improvements must not alter role
    permissions, session lifecycle, attendance calculations, or audit
    requirements.
7.  **Progressive enhancement.** The main workflow must remain usable
    when a chart, QR camera, or other optional browser capability is
    unavailable.

## 3. Visual Foundation

### 3.1 Brand character

GENSUS uses the **Eco-Tech** visual identity: a calm sage-stone outer canvas (`#CED1C3`), generous warm off-white cards (`#FAFBF8`), soft sage pill-row tables (`#F1F3EC`), an isolated dark charcoal navigation rail (`#191C21`), and crisp Eco-Tech sage CTA controls (`#B6CC9D` / `#A1B887` with `#000000` ink).

### 3.2 Color tokens

Use CSS variables / semantic Tailwind tokens defined in `src/styles/app.css` rather than scattering raw hex values through components.

| Token                             | Value                 | Role & Measured Contrast                                                                                                                     |
| --------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `--background`                    | `#CED1C3`             | Outer sage-stone app canvas (`#111827` text = **11.43:1 AAA**)                                                                               |
| `--card`                          | `#FAFBF8`             | Warm off-white modular cards & dialogs (`#111827` = **17.08:1 AAA**)                                                                         |
| `--secondary` / `--pill-row-tint` | `#F1F3EC`             | Alternating pill-row fill & nested tiles (`#111827` = **15.86:1 AAA**)                                                                       |
| `--field`                         | `#FFFFFF`             | Form inputs and selects on light cards                                                                                                       |
| `--foreground`                    | `#111827`             | Primary text on canvas and cards                                                                                                             |
| `--muted-foreground`              | `#4B5563`             | Secondary text (**4.87:1 AA** on canvas, **7.28:1 AAA** on cards)                                                                            |
| `--cta` / `--cta-hover`           | `#B6CC9D` / `#A1B887` | Primary pill CTA buttons & active sidebar pill (`#000000` ink = **12.11:1 / 9.72:1 AAA**)                                                    |
| `--primary` / `--brand-strong`    | `#2F4B26`             | Deep forest green links, icons, charts, & PDF headers (**9.38:1 AAA** on cards)                                                              |
| `--brand-soft`                    | `#EBF1E2`             | Avatar chips, icon medallions, highlight KPI tiles                                                                                           |
| `--brand-mid`                     | `#CDD8BF`             | Subtle sage borders & print accents                                                                                                          |
| `[data-surface="dark"]`           | `#191C21`             | Isolated dark sidebar, mobile drawer, & mobile top bar (`#F4F6F0` = **15.69:1 AAA**, `#AEB6A8` = **8.18:1 AAA**, `#B6CC9D` = **9.85:1 AAA**) |
| `--status-positive-bg` / `-fg`    | `#E7F3E6` / `#1F5129` | Present / Active / Sampai Selesai (**8.10:1 AAA**)                                                                                           |
| `--status-warning-bg` / `-fg`     | `#FDF3DC` / `#7A4A0B` | Sick / Pulang Awal (**6.77:1 AA+**)                                                                                                          |
| `--status-info-bg` / `-fg`        | `#E7F1FC` / `#1D4E89` | Excused / Scheduled (**7.34:1 AAA**)                                                                                                         |
| `--status-danger-bg` / `-fg`      | `#FCEAEA` / `#9F2225` | Absent / Cancelled / Errors (**6.63:1 AA+**)                                                                                                 |
| `--status-neutral-bg` / `-fg`     | `#ECEFE6` / `#3E453B` | Completed / Inactive / Unconfirmed (**8.52:1 AAA**)                                                                                          |

**Color implementation notes**

- Never use pale sage (`#B6CC9D`) as text on light cards (`#FAFBF8`); reserve `#B6CC9D` for filled CTA pills with `#000000` ink and dark-sidebar accents (`[data-surface="dark"]`).
- Always keep a solid `#FFFFFF` background behind QR code images (`src/components/shared/qr-card.tsx`) for optical camera reliability.
- Print stylesheets (`@media print`) and PDF exports (`src/lib/export/*.ts`) use `#2F4B26` deep forest headers and `#F1F3EC` summary tiles on pure white paper.

## 4. Typography

- **Display headings & metric numerals:** `Gloock` (`.eco-display`, `.eco-metric-value`) for page titles, card headers, and primary KPI values.
- **Body & UI copy:** `Inter` (`400`, `500`, `600`, `700`) for readable tables, forms, and descriptions.
- **Technical labels, IDs, dates & badges:** `JetBrains Mono` (`.eco-mono-label`) for eyebrows, Participant IDs (`GNS-01`), timestamps, and KPI labels.
- Always pair numeric metrics, dates, and percentages with `tabular-nums`.

## 5. Spacing, Shape, Elevation & Pill-Row Tables

- **Card radius (`--radius-card`):** `24px` (`1.5rem`) on mobile, `32px` (`2rem`) on `sm:` desktop (`rounded-xl`).
- **Control radius:** `31px` pill buttons (`rounded-[31px]`), `14px` inputs/selects (`--radius: 0.875rem`), `18px` inner KPI tiles (`.eco-inner-tile`), and `9999px` badges.
- **Elevation:** Soft warm drop shadow (`.eco-surface`) with subtle `-2px` hover lift on clickable cards (`prefers-reduced-motion` respected).
- **Eco-Tech Pill-Row Table Pattern (`.eco-pill-table`, `src/components/shared/eco-table.tsx`):**
  - `EcoTableCard` + `EcoCardHeader` (Gloock title on the leading edge, inline KPI counters separated by vertical hairlines on the trailing edge).
  - Borderless muted column headers (`--pill-header-fg: #5C6458`) with no heavy header fill or horizontal row dividers.
  - Capsule rows (`border-radius: 28px`, `border-spacing: 0 8px`) alternating `#F1F3EC` and `#FAFBF8`, paired with circular `EcoAvatarChip` (`flex-shrink: 0`) and two-line primary/secondary leading cells.
  - Exception: Monthly Recap matrix (`src/routes/_app/recap.tsx`) uses a compact grid table inside `EcoTableCard` so multi-session horizontal columns remain legible.

## 6. Application Shell

### 6.1 Desktop layout

-   Use a persistent left sidebar for primary navigation.
-   Sidebar should have a clear active item, readable labels, and
    restrained iconography.
-   Main content should have a top header containing page context and
    relevant account/session controls.
-   Keep the content area centered or width-constrained when wide tables
    would otherwise become difficult to read.
-   Sidebar width may be around 240--260px; collapse or convert it to a
    drawer on smaller screens.

### 6.2 Mobile layout

-   Replace the desktop sidebar with a menu drawer or compact navigation
    pattern.
-   Ensure the drawer can both open and close, and closes after
    navigation when appropriate.
-   Keep primary actions reachable without horizontal scrolling.
-   Use stacked cards or responsive table patterns for narrow screens.
-   Avoid fixed-width forms, dialogs, and detail panels that overflow
    the viewport.

### 6.3 Navigation

Navigation should reflect product modules, for example: - Dashboard -
Peserta - Panitia - Sesi - Rekap / Laporan - Audit Log (Admin only)

Only show navigation items the current role is allowed to access, but
**also enforce authorization on the server**. Hiding a link is not a
security boundary.

## 7. Page Patterns

### 7.1 Dashboard

-   Start with a concise page title and a small set of meaningful
    summary metrics.
-   Metrics may include active participants, sessions completed,
    attendance rate, or current session status.
-   Add context such as date range or comparison period when a number
    could otherwise be misleading.
-   Use charts only when they help explain a trend or comparison.
-   Provide useful links from metrics to their underlying records.
-   Include a clear empty state when there is not enough data to
    calculate a metric.

Attendance Rate must follow the product rule: **Present ÷ completed
sessions × 100%** for the selected participant/report context, with
Sick, Excused, and Absent included in the denominator; cancelled and
incomplete sessions are excluded. Display **N/A** when there are no
completed sessions.

### 7.2 Data tables and lists

-   Use clear column labels, consistent row height, and predictable
    alignment.
-   Keep primary identifying information left-aligned; align numeric
    values consistently.
-   Put row actions in a dedicated action area or an overflow menu.
-   Provide search, filtering, and pagination only when they serve the
    dataset.
-   Make active filters visible and easy to clear.
-   Support loading, empty, error, and populated states.
-   On mobile, prioritize key fields and expose secondary details
    through a detail view rather than shrinking everything.

### 7.3 Forms

-   Use visible labels; placeholders are examples, not substitutes for
    labels.
-   Group related fields and keep form sections short.
-   Explain validation errors near the affected field.
-   Preserve entered values when validation fails.
-   Disable or show loading state on submit to prevent accidental
    duplicate requests.
-   Use clear action labels such as **Simpan**, **Simpan sebagai Draf**,
    **Batal**, or **Simpan Perubahan** according to the actual workflow.
-   Warn users before navigating away from unsaved changes when
    relevant.

### 7.4 Detail views

-   Present the most important summary first.
-   Separate primary information, status, and history into readable
    sections.
-   Keep actions near the object they affect.
-   Do not expose controls that the current role or lifecycle state
    cannot use.

## 8. Status and Attendance Visual Language

Badges should be compact, readable, and consistent. Always include text,
not just color.

### 8.1 Session lifecycle

Status Suggested treatment Meaning

---

Terjadwal Neutral / blue Session planned, not started
Berlangsung Green or strong accent Session currently active
Selesai Neutral green Session completed
Dibatalkan Muted red Session cancelled

Do not make a badge look like a clickable control unless it is
interactive.

### 8.2 Attendance

Status Suggested treatment

---

Hadir Green
Sakit Amber
Izin Blue
Tidak Hadir / Absen Red or neutral red

Use labels and, where useful, small icons. Maintain sufficient contrast
in all states.

### 8.3 Stayed Until the End

-   Show a clear yes/no state for confirmed values.
-   Show **Belum dikonfirmasi** for `NULL`.
-   Do not treat `NULL` as false.
-   Only show or allow this field when the participant's attendance
    status is Present.
-   When attendance changes away from Present, the established business
    rule resets this value to `NULL`.

## 9. Core Workflow UI

### 9.1 Session management

-   Session list should make date, name, lifecycle status, and available
    action obvious.
-   Use explicit action names: **Mulai Sesi**, **Selesaikan Sesi**,
    **Batalkan Sesi**, and **Lihat Detail**.
-   Confirm cancellation and other consequential actions with a dialog
    that explains the impact.
-   Keep lifecycle controls consistent and avoid presenting invalid
    transitions.
-   Both Admin and Panitia may create, start, and complete sessions, as
    defined in the product requirements.
-   Cancellation and deletion permissions remain Admin-only where
    specified by the business rules.

### 9.2 Attendance recording

-   Make the selected session obvious at all times.
-   Keep QR scanning and manual attendance entry easy to switch between.
-   QR scan feedback should clearly distinguish success, duplicate scan,
    invalid token, inactive participant, and technical failure.
-   Do not rely on color or sound alone for scan feedback.
-   Provide a manual fallback when camera permission or scanning
    hardware is unavailable.
-   Prevent duplicate attendance records and reflect server-confirmed
    results in the UI.
-   Avoid showing sensitive QR token data unnecessarily.

### 9.3 Closing roll call

-   Present a focused list of participants marked Present.
-   Make the Stayed Until the End value easy to update and easy to
    review.
-   Clearly distinguish confirmed Yes, confirmed No, and Unconfirmed.
-   Show progress or a count of unconfirmed records when useful.
-   Respect role and session state restrictions.

### 9.4 Session history and reports

-   Provide date-range and session filters with clear applied-filter
    summaries.
-   Use consistent date formatting appropriate for Indonesia, such as
    `19 Des 2026`.
-   Keep export actions visible but secondary to reviewing the data.
-   Before exporting, clarify the selected range or dataset when
    ambiguity is possible.
-   Ensure the exported information matches the visible filters and
    server-side authorization.

### 9.5 Audit Log

-   Admin-only view.
-   Read-only interface; no edit or delete controls.
-   Use a chronological table or timeline with timestamp, actor, action,
    target, and concise summary.
-   Provide detail access for before/after values where available.
-   Keep the UI neutral and factual; do not obscure important changes
    with decorative styling.

## 10. Components and Interaction Standards

Use shadcn/ui components as a consistent base and customize through
project tokens and variants. Avoid building a new component for every
page when an existing shared pattern is suitable.

Recommended shared components: - `PageHeader` - `StatCard` - `DataTable`
/ responsive list - `StatusBadge` - `ConfirmDialog` - `FormField` /
validation message - `EmptyState` - `ErrorState` - `LoadingState` /
skeleton - `Toast` or inline feedback - `SessionSelector` -
`AttendanceStatusControl` - `StayedUntilEndControl`

### Buttons

-   **Primary:** one clear primary action per region where practical.
-   **Secondary:** common alternatives or navigation actions.
-   **Destructive:** cancel/delete actions; use danger styling and
    confirmation as appropriate.
-   **Ghost / icon-only:** low-emphasis actions; icon-only buttons need
    accessible labels and tooltips.

### Dialogs and menus

-   Keep dialogs focused and concise.
-   Make the consequence of a destructive action explicit.
-   Ensure keyboard focus is managed and returned appropriately after
    closing.
-   Do not place long, multi-step workflows inside a tiny modal.

### Feedback

Every asynchronous operation should have a visible outcome: - Loading /
processing - Success - Validation error - Permission denied - Network or
server failure - Empty result

Use toast feedback for brief outcomes and inline messages for errors
users need to act on.

## 11. Accessibility

Target WCAG 2.2 AA principles where practical.

-   All interactive controls must be keyboard accessible.
-   Show a visible focus indicator.
-   Use semantic headings, labels, buttons, and tables.
-   Provide accessible names for icon-only controls.
-   Do not convey status by color alone.
-   Ensure contrast for text and essential UI elements.
-   Respect reduced-motion preferences.
-   Use appropriate screen-reader announcements for scan results and
    asynchronous status changes.
-   Keep touch targets comfortably sized, especially on mobile.
-   Avoid autofocus that unexpectedly moves users away from context.

## 12. Responsive and Browser Behavior

-   Design and verify at narrow mobile, tablet, and desktop widths.
-   Avoid horizontal overflow except for data tables where a deliberate
    scroll container is acceptable.
-   Handle camera permission denial and unavailable devices gracefully.
-   Do not assume the browser can access a camera, print dialog, file
    download, or clipboard without user interaction.
-   Ensure timezone-sensitive dates and times are consistently
    interpreted using `Asia/Jakarta`.
-   Display dates and times in a familiar local format while preserving
    correct server-side values.

## 13. Motion

-   Use motion sparingly for drawers, dialogs, dropdowns, and state
    transitions.
-   Prefer short, subtle transitions (roughly 120--200ms).
-   Avoid animation that delays task completion or repeatedly draws
    attention.
-   Respect `prefers-reduced-motion`.
-   Do not animate data values in ways that make them harder to read.

## 14. Technical Design Guidance

-   Keep design tokens in a centralized theme / CSS variable layer.
-   Use semantic Tailwind classes and shared variants instead of
    repeated arbitrary values.
-   Prefer reusable, typed components with clear props.
-   Keep business logic, authorization decisions, and data calculations
    out of presentation-only components.
-   UI should display server-confirmed permission and state, but backend
    authorization remains authoritative.
-   Avoid introducing a new UI library or major layout system without a
    clear need.
-   Do not add visual dependencies solely for decoration.
-   If adding charts, use accessible labels and provide a data/table
    alternative when practical.

## 15. AI Coding Instructions

When an AI coding agent (including Antigravity) uses this document:

1.  Read the relevant PRD and current implementation before changing a
    page.
2.  Treat this file as visual guidance, and the PRD as the source of
    truth for product behavior.
3.  Prefer incremental improvements over a full redesign.
4.  Do not change routes, schema, role permissions, session lifecycle,
    attendance rules, or audit behavior as part of a visual-only task.
5.  Reuse existing components and patterns before introducing new
    dependencies.
6.  Keep changes responsive and accessible.
7.  Do not invent data, metrics, or business rules to make a screen look
    populated.
8.  Include loading, error, empty, and success states for new async
    interactions.
9.  Run relevant checks and tests after implementation; report what was
    changed and what was verified.
10. If a design decision conflicts with an established requirement, stop
    and ask for clarification rather than silently changing behavior.

## 16. Design Acceptance Checklist

Before considering a UI change complete, verify:

-   [ ] The page has a clear title and primary action.
-   [ ] Visual hierarchy is consistent with the rest of GENSUS.
-   [ ] Colors and typography use shared tokens.
-   [ ] Statuses are readable without relying on color alone.
-   [ ] Loading, error, empty, and success states are handled.
-   [ ] Forms have labels and actionable validation messages.
-   [ ] Destructive actions are clear and appropriately confirmed.
-   [ ] The page works at mobile, tablet, and desktop widths.
-   [ ] Keyboard navigation and visible focus work.
-   [ ] Role-based controls match requirements and are still enforced
        server-side.
-   [ ] Session and attendance business rules remain unchanged.
-   [ ] Existing tests pass and new behavior is covered where
        appropriate.

## 17. Reference and License Note

This is a project-specific design guide written for GENSUS. It is
informed by common open-source design-system practices and the project's
existing visual identity; it does not reproduce code or text from a
third-party repository.

The project owner may choose to license this document and original
project assets under the same license as the application repository.
Third-party components, templates, fonts, and assets retain their own
licenses and must be checked separately before reuse.

---

**Guiding sentence:** GENSUS should make attendance operations feel
simple, dependable, and clear---without sacrificing correctness,
accessibility, or the organization's established workflow.
