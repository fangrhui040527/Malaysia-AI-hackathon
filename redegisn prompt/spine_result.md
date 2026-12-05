<!DOCTYPE html><html lang="en" class="dark"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CueLab — Spine Results</title>
  <script src="https://cdn.tailwindcss.com?plugins=forms,container-queries"></script>
  <script id="tailwind-config">/** @type {import('tailwindcss').Config} */
globalThis.tailwind = globalThis.tailwind || {};
globalThis.tailwind.config = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        'accent': '#00D4AA',
        'light-primary': '#006B55',
        'light-on-primary': '#FFFFFF',
        'light-primary-container': '#00D4AA',
        'light-on-primary-container': '#00382B',
        'light-secondary': '#316857',
        'light-on-secondary': '#FFFFFF',
        'light-secondary-container': '#B5EFD9',
        'light-on-secondary-container': '#155040',
        'light-tertiary': '#8F4E00',
        'light-on-tertiary': '#FFFFFF',
        'light-tertiary-container': '#FFDCC1',
        'light-on-tertiary-container': '#4C2700',
        'light-error': '#BA1A1A',
        'light-on-error': '#FFFFFF',
        'light-error-container': '#FFDAD6',
        'light-on-error-container': '#410002',
        'light-background': '#F8FAFC',
        'light-on-background': '#0F172A',
        'light-surface': '#F8FAFC',
        'light-surface-dim': '#E2E8F0',
        'light-surface-bright': '#FFFFFF',
        'light-surface-container-lowest': '#FFFFFF',
        'light-surface-container-low': '#F1F5F9',
        'light-surface-container': '#E2E8F0',
        'light-surface-container-high': '#CBD5E1',
        'light-surface-container-highest': '#94A3B8',
        'light-on-surface': '#0F172A',
        'light-on-surface-variant': '#475569',
        'light-outline': '#64748B',
        'light-outline-variant': '#CBD5E1',
        'light-status-ok': '#059669',
        'light-on-status-ok': '#1C1C1C',
        'light-status-ok-container': '#D1FAE5',
        'light-on-status-ok-container': '#065F46',
        'light-status-warn': '#D97706',
        'light-on-status-warn': '#2A2A2A',
        'light-status-warn-container': '#FEF3C7',
        'light-on-status-warn-container': '#78350F',
        'light-status-alert': '#DC2626',
        'light-on-status-alert': '#FFFFFF',
        'light-status-alert-container': '#FEE2E2',
        'light-on-status-alert-container': '#7F1D1D',
        'dark-primary': '#46F1C5',
        'dark-on-primary': '#00382B',
        'dark-primary-container': '#00513F',
        'dark-on-primary-container': '#BAFFE6',
        'dark-secondary': '#99D2BD',
        'dark-on-secondary': '#00382B',
        'dark-secondary-container': '#155040',
        'dark-on-secondary-container': '#C3FDE7',
        'dark-tertiary': '#FFB77A',
        'dark-on-tertiary': '#4C2700',
        'dark-tertiary-container': '#6C3A00',
        'dark-on-tertiary-container': '#FFDCC1',
        'dark-error': '#FFB4AB',
        'dark-on-error': '#690005',
        'dark-error-container': '#93000A',
        'dark-on-error-container': '#FFDAD6',
        'dark-background': '#0D1320',
        'dark-on-background': '#E2E8F0',
        'dark-surface': '#0D1320',
        'dark-surface-dim': '#080E1B',
        'dark-surface-bright': '#242A38',
        'dark-surface-container-lowest': '#080E1B',
        'dark-surface-container-low': '#131A29',
        'dark-surface-container': '#1A2233',
        'dark-surface-container-high': '#232C3F',
        'dark-surface-container-highest': '#2E384E',
        'dark-on-surface': '#F1F5F9',
        'dark-on-surface-variant': '#94A3B8',
        'dark-outline': '#64748B',
        'dark-outline-variant': '#2E384E',
        'dark-status-ok': '#10B981',
        'dark-on-status-ok': '#022C22',
        'dark-status-ok-container': '#064E3B',
        'dark-on-status-ok-container': '#6EE7B7',
        'dark-status-warn': '#F59E0B',
        'dark-on-status-warn': '#271500',
        'dark-status-warn-container': '#451A03',
        'dark-on-status-warn-container': '#FCD34D',
        'dark-status-alert': '#EF4444',
        'dark-on-status-alert': '#1C1C1C',
        'dark-status-alert-container': '#450A0A',
        'dark-on-status-alert-container': '#FCA5A5',
      },
      borderRadius: {
        'sm': '6px',
        'DEFAULT': '10px',
        'md': '12px',
        'lg': '16px',
        'xl': '24px',
        'full': '9999px',
      },
      spacing: {
        'gutter-xs': '4px',
        'gutter-sm': '8px',
        'gutter-md': '16px',
        'gutter-lg': '24px',
        'gutter-xl': '32px',
        'section': '48px',
        'page-margin': '24px',
      },
      fontFamily: {
        'display': ['"Inter"', 'sans-serif'],
        'headline': ['"Inter"', 'sans-serif'],
        'title': ['"Inter"', 'sans-serif'],
        'body': ['"Inter"', 'sans-serif'],
        'label': ['"Inter"', 'sans-serif'],
        'mono': ['"Source Code Pro"', 'monospace'],
      },
      fontSize: {
        'display-lg': ['48px', { lineHeight: '56px', letterSpacing: '-0.75px', fontWeight: '700' }],
        'display-lg-mobile': ['32px', { lineHeight: '38px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'headline-lg': ['32px', { lineHeight: '40px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'headline-md': ['24px', { lineHeight: '32px', letterSpacing: '-0.25px', fontWeight: '600' }],
        'headline-sm': ['20px', { lineHeight: '28px', letterSpacing: '-0.1px', fontWeight: '600' }],
        'title-md': ['16px', { lineHeight: '24px', letterSpacing: '0px', fontWeight: '600' }],
        'body-lg': ['16px', { lineHeight: '24px', letterSpacing: '0px', fontWeight: '400' }],
        'body-md': ['14px', { lineHeight: '20px', letterSpacing: '0px', fontWeight: '400' }],
        'label-lg': ['14px', { lineHeight: '20px', letterSpacing: '0.1px', fontWeight: '600' }],
        'label-sm': ['12px', { lineHeight: '16px', letterSpacing: '0.2px', fontWeight: '500' }],
        'mono-lg': ['36px', { lineHeight: '42px', letterSpacing: '-0.5px', fontWeight: '700' }],
        'mono-lg-mobile': ['28px', { lineHeight: '34px', letterSpacing: '-0.25px', fontWeight: '700' }],
        'mono-md': ['20px', { lineHeight: '26px', letterSpacing: '0px', fontWeight: '600' }],
        'mono-sm': ['13px', { lineHeight: '18px', letterSpacing: '0px', fontWeight: '500' }],
      },
      transitionDuration: {
        'state-change': '120ms',
        'surface-enter': '240ms',
        'surface-exit': '160ms',
      },
      transitionDelay: {
        'state-change': '0ms',
        'surface-enter': '0ms',
        'surface-exit': '0ms',
      },
      transitionTimingFunction: {
        'state-change': 'ease-out',
        'surface-enter': 'cubic-bezier(0.2, 0, 0, 1)',
        'surface-exit': 'cubic-bezier(0.3, 0, 1, 1)',
      },
    },
  },
};
if (typeof module !== 'undefined') module.exports = globalThis.tailwind.config;
</script>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=Source+Code+Pro:wght@500;600;700&amp;display=swap" rel="stylesheet">
  <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&amp;display=block" rel="stylesheet">
  <style>.material-symbols-outlined, .material-symbols-rounded, .material-symbols-sharp, .material-icons { display: inline-block; width: 1em; height: 1em; line-height: 1 !important; box-sizing: content-box; overflow: hidden; white-space: nowrap; direction: ltr; vertical-align: middle; }</style>
</head>
<body class="bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body antialiased">
  <div class="min-h-[1024px] flex flex-col" data-stitch-vh="min-h-[1024px]===min-h-screen">
    <!-- App Header -->
    <header class="sticky top-0 z-30 border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface/90 dark:bg-dark-surface/90 backdrop-blur-md">
      <div class="max-w-[1360px] mx-auto px-page-margin py-gutter-md flex items-center justify-between gap-gutter-md">
        <div class="flex items-center gap-gutter-md">
          <a href="../landing/LandingHome.html" class="flex items-center gap-gutter-sm">
            <span class="w-9 h-9 rounded-md bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center">
              <span class="material-symbols-outlined text-headline-sm">accessibility_new</span>
            </span>
            <span data-design-text-token="headline-sm" class="font-headline text-headline-sm">CueLab</span>
          </a>
          <span class="hidden sm:inline-block h-5 w-px bg-light-outline-variant dark:bg-dark-outline-variant"></span>
          <span data-design-text-token="title-md" class="hidden sm:inline font-title text-title-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Spine Scan Results</span>
        </div>

        <div class="flex items-center gap-gutter-sm">
          <a href="../spine-scan/SpineScan.html" data-component-id="button-secondary" data-component-type="button" data-component-variant="secondary" class="inline-flex items-center gap-gutter-sm px-gutter-md py-2 rounded-md bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg hover:bg-light-surface-container-highest dark:hover:bg-dark-surface-container-highest transition-colors duration-state-change">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">refresh</span>
            <span data-design-text-token="label-lg">Rescan Spine</span>
          </a>

          <button data-component-id="button-icon" data-component-type="button" data-component-variant="icon" type="button" aria-label="Toggle light or dark mode" onclick="document.documentElement.classList.toggle(&#39;dark&#39;)" class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change">
            <span class="material-symbols-outlined text-title-md">contrast</span>
          </button>
        </div>
      </div>
    </header>

    <main class="flex-1 max-w-[1360px] w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      <!-- Top Summary Header & Risk Level -->
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div class="flex flex-col gap-gutter-xs">
          <h1 data-design-text-token="headline-lg" class="font-headline text-headline-lg">Posture &amp; Spine Summary</h1>
          <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Captured locally • Frontal &amp; upper-trunk alignment analysis</p>
        </div>

        <!-- Risk Level Scale -->
        <div class="flex items-center gap-gutter-sm p-gutter-sm rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          <span data-design-text-token="label-sm" class="font-label text-label-sm px-2 text-light-on-surface-variant dark:text-dark-on-surface-variant">Risk Level:</span>
          <span data-design-text-token="label-sm" class="font-label text-label-sm px-3 py-1 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant">Normal</span>
          <span data-component-id="badge-warning" data-component-type="badge" data-component-variant="warning" role="status" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-status-warn-container dark:bg-dark-status-warn-container text-light-on-status-warn-container dark:text-dark-on-status-warn-container font-label text-label-sm">
            <span class="w-2 h-2 rounded-full bg-light-status-warn dark:bg-dark-status-warn"></span>
            <span data-design-text-token="label-sm">Mild</span>
          </span>
          <span data-design-text-token="label-sm" class="font-label text-label-sm px-3 py-1 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant">See a professional</span>
        </div>
      </div>

      <!-- Main 12-Col Grid -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <!-- Spine Diagram Card (5 cols) -->
        <section class="lg:col-span-5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md" aria-label="Spine alignment diagram">
          <div class="flex items-center justify-between">
            <h2 data-design-text-token="title-md" class="font-title text-title-md">Highlighted Spine Map</h2>
            <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">Frontal Axis</span>
          </div>

          <div class="relative rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex items-center justify-center">
            <svg viewBox="0 0 360 440" class="w-full max-w-[320px] h-auto" role="img" aria-label="Spine diagram highlighting mild thoracic curve">
              <!-- Plumb Line -->
              <line x1="180" y1="20" x2="180" y2="420" stroke="#64748B" stroke-width="1.5" stroke-dasharray="5 5" opacity="0.5"></line>

              <!-- Subtle Torso Silhouette -->
              <path d="M105,115 C120,92 240,92 255,115 L245,235 L230,355 L130,355 L115,235 Z" fill="none" stroke="#2E384E" stroke-width="2"></path>

              <!-- Highlighted Mild Thoracic Zone -->
              <ellipse cx="188" cy="192" rx="34" ry="52" fill="#F59E0B" opacity="0.16"></ellipse>

              <!-- Cervical Vertebrae (Normal - Green) -->
              <rect x="172" y="54" width="16" height="10" rx="3" fill="#10B981"></rect>
              <rect x="172" y="68" width="16" height="10" rx="3" fill="#10B981"></rect>
              <rect x="172" y="82" width="16" height="10" rx="3" fill="#10B981"></rect>

              <!-- Thoracic Vertebrae (Mild Curve - Amber) -->
              <rect x="174" y="102" width="18" height="12" rx="3" fill="#10B981"></rect>
              <rect x="177" y="118" width="18" height="12" rx="3" fill="#F59E0B"></rect>
              <rect x="181" y="134" width="18" height="12" rx="3" fill="#F59E0B"></rect>
              <rect x="184" y="150" width="18" height="12" rx="3" fill="#F59E0B"></rect>
              <rect x="185" y="166" width="18" height="12" rx="3" fill="#F59E0B"></rect>
              <rect x="183" y="182" width="18" height="12" rx="3" fill="#F59E0B"></rect>
              <rect x="179" y="198" width="18" height="12" rx="3" fill="#F59E0B"></rect>
              <rect x="174" y="214" width="18" height="12" rx="3" fill="#10B981"></rect>

              <!-- Lumbar Vertebrae (Normal - Green) -->
              <rect x="170" y="232" width="20" height="14" rx="4" fill="#10B981"></rect>
              <rect x="170" y="250" width="20" height="14" rx="4" fill="#10B981"></rect>
              <rect x="170" y="268" width="20" height="14" rx="4" fill="#10B981"></rect>
              <rect x="170" y="286" width="20" height="14" rx="4" fill="#10B981"></rect>

              <!-- Pelvis / Sacrum -->
              <path d="M136,318 L224,318 L212,352 L148,352 Z" fill="none" stroke="#10B981" stroke-width="2.5"></path>

              <!-- Callout Labels -->
              <line x1="205" y1="168" x2="258" y2="150" stroke="#F59E0B" stroke-width="1.5"></line>
              <text x="264" y="148" fill="#F59E0B" font-family="Source Code Pro, monospace" font-size="13" font-weight="600">4.8°</text>
              <text x="264" y="164" fill="#94A3B8" font-family="Inter, sans-serif" font-size="11">Thoracic curve</text>

              <line x1="168" y1="268" x2="108" y2="268" stroke="#10B981" stroke-width="1.5"></line>
              <text x="36" y="264" fill="#10B981" font-family="Source Code Pro, monospace" font-size="13" font-weight="600">1.1°</text>
              <text x="36" y="280" fill="#94A3B8" font-family="Inter, sans-serif" font-size="11">Lumbar level</text>
            </svg>
          </div>

          <!-- Legend -->
          <div class="flex flex-wrap items-center justify-center gap-gutter-md">
            <span class="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span class="w-2.5 h-2.5 rounded-full bg-light-status-ok dark:bg-dark-status-ok"></span>
              <span>Normal (&lt;3°)</span>
            </span>
            <span class="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span class="w-2.5 h-2.5 rounded-full bg-light-status-warn dark:bg-dark-status-warn"></span>
              <span>Mild (3°–9°)</span>
            </span>
            <span class="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span class="w-2.5 h-2.5 rounded-full bg-light-status-alert dark:bg-dark-status-alert"></span>
              <span>Review (≥10°)</span>
            </span>
          </div>
        </section>

        <!-- Right Column: Named Conditions, Explanations & Disclaimer (7 cols) -->
        <section class="lg:col-span-7 flex flex-col gap-gutter-md" aria-label="Condition breakdown">
          <h2 data-design-text-token="headline-sm" class="font-headline text-headline-sm">What we observed</h2>

          <!-- Condition 1: Mild Thoracic Asymmetry -->
          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-sm">
            <header class="flex items-center justify-between gap-gutter-sm">
              <div class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-light-status-warn dark:text-dark-status-warn" aria-hidden="true">straighten</span>
                <h3 data-design-text-token="title-md" class="font-title text-title-md">Mild Thoracic Asymmetry</h3>
              </div>
              <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums px-2.5 py-1 rounded-full bg-light-status-warn-container dark:bg-dark-status-warn-container text-light-on-status-warn-container dark:text-dark-on-status-warn-container">4.8° Trunk Lean</span>
            </header>
            <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Your upper back leans slightly to the right. This is common for students and office workers who carry a bag on one shoulder or lean toward one side at a desk. Daily thoracic rotation stretches can help rebalance this.
            </p>
          </article>

          <!-- Condition 2: Shoulder & Hip Balance -->
          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-sm">
            <header class="flex items-center justify-between gap-gutter-sm">
              <div class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-light-status-ok dark:text-dark-status-ok" aria-hidden="true">balance</span>
                <h3 data-design-text-token="title-md" class="font-title text-title-md">Shoulder &amp; Pelvic Levelness</h3>
              </div>
              <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums px-2.5 py-1 rounded-full bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container">2.4° / 1.1° Normal</span>
            </header>
            <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Both your shoulder line and hip line sit well within the healthy 3° threshold, showing no strong signs of pelvic tilt or structural scoliosis.
            </p>
          </article>

          <!-- Next Action Card -->
          <article data-component-id="card-action" data-component-type="card" data-component-variant="action" class="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div class="flex flex-col gap-gutter-xs">
              <h3 data-design-text-token="title-md" class="font-title text-title-md">Ready to test movement stability?</h3>
              <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Check how your spine and knees hold alignment during squats or lunges.</p>
            </div>
            <a href="../full-body-live/FullBodyLiveSession.html" data-component-id="button-primary" data-component-type="button" data-component-variant="primary" class="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg whitespace-nowrap hover:opacity-90 transition-opacity duration-state-change">
              <span data-design-text-token="label-lg">Start Full-Body Check</span>
            </a>
          </article>

          <!-- Medical Disclaimer -->
          <div class="rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex items-start gap-gutter-sm">
            <span class="material-symbols-outlined text-light-on-surface-variant dark:text-dark-on-surface-variant text-title-md shrink-0" aria-hidden="true">info</span>
            <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <strong>Medical disclaimer:</strong> CueLab is a posture awareness and movement coaching tool, not a medical diagnosis. Camera angles and clothing can affect readings. If you have back pain or notice persistent asymmetry, please consult a physiotherapist or doctor.
            </p>
          </div>
        </section>
      </div>
    </main>
  </div>


</body></html>