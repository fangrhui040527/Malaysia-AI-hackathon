---
name: calm-cobalt-care
description: "Use when creating or refining an interface in a calm, clinical dashboard style with cobalt navigation, pale grey workspace surfaces, expressive plum/lilac gradients, rounded cards, compact typography, and responsive workspace layouts."
reference: "https://github.com/saee1251080279/trails-monitor-patient-tracking-and-outcomes-managemant-system"
---

# Calm Cobalt Care

Create interfaces that feel reassuring, focused, and operational without becoming sterile. The visual system combines cobalt and blue-gradient backgrounds with quiet grey page surfaces, bright white information cards, and soft plum, pink, and blue-violet gradients that give key moments warmth and depth.

## Core visual language

- Use a pale neutral page background rather than pure white. Keep the main content area quiet so cards and the navigation rail carry the hierarchy.
- Make cobalt blue the primary action and navigation color. Use it for the persistent rail, active controls, links, focus rings, and key data emphasis.
- Use a blue gradient as a visible background treatment in the shell or a major workspace region, not only as a button color. Blend cobalt into a lighter sky or blue-violet tone so the result feels dimensional and calm.
- Use plum for one welcoming or human feature surface. Lavender and soft pink are supporting accents for panels, icons, and illustrative tiles.
- Make at least one prominent feature surface visually expressive with a soft gradient, such as lavender-to-pink, blue-violet-to-lilac, or plum with a subtle tonal shift. The gradient should be a clear background treatment, not merely a tiny accent.
- Keep content cards white with very light borders or restrained shadows. Avoid heavy outlines and dense dashboard chrome.
- Use generous rounded geometry throughout: roughly 12px for small controls, 16px for medium elements, and 24–28px for major cards, panels, and shell transitions.
- Prefer compact, high-legibility sans-serif typography. The reference uses Montserrat, a small body baseline around 13px, medium-weight headings, and uppercase micro-labels with generous breathing room.

## Layout and composition

- On wide screens, use a persistent left navigation rail around 220px wide, a narrow patient or context column around 350px wide, and a flexible detail canvas.
- Give the navigation rail a full-height cobalt field, a simple icon-mark brand, rounded active navigation treatment, and a restrained lower reassurance or status area.
- Put a low, thin header above the content with breadcrumb context, a page title, date or account metadata, and one prominent sign-in or primary action.
- Separate the context column from the detail canvas with a subtle change in background tone rather than a hard divider. A rounded upper-left transition on the detail canvas is a recurring softening device.
- Organize detail content into stacked cards and panels. Use a small eyebrow, a clear section title, and a quiet qualifier or status badge to establish each panel.
- Let one visual welcome block or quote card lead a page before dense forms or data. This is a contextual pattern for onboarding or landing states, not a requirement for every screen.
- Give the lead block a strong visual anchor: a gradient background, a large readable value or statement, and one quiet illustration, icon, ring, or decorative mark. Keep the foreground sparse so the gradient reads as intentional rather than decorative noise.
- Keep operational controls close to their data: filters above lists, segmented choices in panel headers, and action buttons aligned with explanatory helper text.

## Surfaces, color, and data emphasis

- Suggested relationships:
  - page background: very light neutral grey
  - primary: saturated medium cobalt blue
  - detail surface: pale blue-grey
  - primary text: dark blue-grey
  - muted text: desaturated blue-grey
  - accent surface: very pale blue/lavender
  - warm feature surface: muted plum
  - positive status: quiet green
- Use soft tinted gradients as a recurring signature for distinct feature panels, welcome blocks, progress summaries, or illustrative tiles. Prefer `linear-gradient(125deg, ...)` or a similarly broad diagonal blend with low saturation; avoid flat, unstyled colored rectangles.
- Use the blue gradient behind the navigation shell, top-level background, or a broad hero region when it is part of the visual identity. Layer pale grey workspace surfaces and white cards above it so dense data remains easy to scan.
- Keep gradients controlled: use one dominant blue blend plus one supporting plum/lilac blend instead of many unrelated colors or abrupt rainbow transitions.
- Pair a gradient feature surface with white cards and a muted detail surface. The contrast between expressive focus areas and quiet work areas is central to the style.
- Reserve saturated blue for actions, selected states, focus, and meaningful data emphasis. Do not spread it across every surface.
- Express status with a compact pill and a tiny colored dot. Keep positive states calm; use amber or red sparingly for explicit review or error states.
- For charts and progress rings, use the primary blue stroke over a quiet grid or pale track. Keep data visuals simple and low-noise.
- For progress or completion visuals, a conic ring or short rounded meter can sit inside a plum or gradient hero. Use one clear percentage or state rather than several competing metrics.

## Components and interaction

- Use pill-shaped primary actions with an icon and short label. Secondary actions can be soft white or pale accent pills.
- Use rounded search inputs with an inset search icon and low-contrast placeholder text.
- Represent list selection with a white card, a subtle primary-tinted border or shadow, and a trailing chevron rather than a loud fill.
- Use compact status tags, metadata labels, and uppercase qualifiers to distinguish operational state from content.
- Animate only small state changes: a short upward fade for page or selection changes, a gentle skeleton pulse while loading, and smooth progress-ring updates. Respect `prefers-reduced-motion`.
- Make focus visible with a clear primary outline and offset. Preserve keyboard access for navigation, patient selection, segmented choices, dialogs, and forms.
- For authentication or sensitive actions, use a centered rounded dialog with the same white-card language and a direct primary button; keep the surrounding interface visible when possible.

## Responsive behavior

- At medium widths, narrow the navigation and context columns, hide secondary header metadata, and reduce panel padding before changing the overall information order.
- At small widths, turn the navigation rail into a compact horizontal header with the brand at left and icon-only navigation at right.
- Stack the context and detail columns vertically on mobile. Keep the welcome/current-item block before the queue, then place the detail canvas in a rounded-top section below.
- Collapse two-column forms to one column and keep the patient list in a bounded scroll region so the detail content remains reachable.
- Preserve the same card radii, status vocabulary, and primary/secondary color roles across breakpoints; responsiveness should change density and flow, not the visual identity.

## Imagery and iconography

- Use friendly, human photography only in a clearly bounded welcome or profile treatment. Crop images into rounded or circular shapes and let them support hierarchy rather than dominate it.
- Use a consistent thin-line icon family with rounded visual weight. Icons should clarify navigation, status, search, dates, reports, and actions; avoid decorative icon clutter.
- For health or body illustrations, prefer simplified, non-photorealistic diagrams with the active region highlighted in primary blue and surrounding anatomy subdued.

## Avoid

- Do not introduce dark-mode styling, glassmorphism, noisy shadows, sharp square cards, or neon multi-color dashboards unless the surrounding product explicitly establishes them.
- Do not turn sample-specific copy, data, medical concepts, or page names into reusable layout rules.
- Do not make every card lavender or every action cobalt; the calm contrast depends on a blue-gradient field balanced by neutral surfaces and white cards.
