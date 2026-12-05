<!DOCTYPE html><html lang="en" class="dark"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CueLab — Spine Scan</title>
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
          <span data-design-text-token="title-md" class="hidden sm:inline font-title text-title-md text-light-primary dark:text-dark-primary">Spine Scan</span>
        </div>

        <div class="flex items-center gap-gutter-sm">
          <span data-component-id="badge-success" data-component-type="badge" data-component-variant="success" role="status" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container font-label text-label-sm">
            <span class="material-symbols-outlined text-label-lg" aria-hidden="true">lock</span>
            <span data-design-text-token="label-sm">On-Device Only</span>
          </span>

          <button data-component-id="button-icon" data-component-type="button" data-component-variant="icon" type="button" aria-label="Toggle light or dark mode" onclick="document.documentElement.classList.toggle(&#39;dark&#39;)" class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change">
            <span class="material-symbols-outlined text-title-md">contrast</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Main Split Layout -->
    <main class="flex-1 max-w-[1360px] w-full mx-auto px-page-margin py-gutter-lg">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <!-- Large Webcam View (8 cols) -->
        <section class="lg:col-span-8 flex flex-col gap-gutter-md" aria-label="Webcam pose capture">
          <div class="relative rounded-xl overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant bg-dark-surface-container-lowest">
            <img src="https://lh3.googleusercontent.com/aida/ALJJyrCQKWPtOqihc1rz4Kc4nBYgBuvcjADRQXZQS7Nn-01K-DOxVW2tkgG0lB4ktEBmWRGND4p_HAMmsmy8o-3UHZjcnm9EWt81uRPivMZ84RMD172UN5Mn6Cd9eV2mpSdkNpkJ2dKJaGUIhts9D6wL_UXAA10O22NnvznCFCaqfu-Re2tt02tHuN7E6x2ytm61TBxTveSYNlcDBjlPXbCsJaHTJhZVTGcdEZeEYe3Bp5XJEgkUtHdxBicJm588k4UK2w" alt="Standing posture webcam feed with live spine alignment overlay" class="w-full h-[580px] object-cover object-top">

            <!-- Clinical Pose Overlay SVG -->
            <svg viewBox="0 0 800 580" class="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
              <!-- Vertical Plumb Line -->
              <line x1="400" y1="32" x2="400" y2="548" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="6 6" opacity="0.6"></line>
              <!-- Horizontal Reference Guides -->
              <line x1="250" y1="186" x2="550" y2="186" stroke="#94A3B8" stroke-width="1" stroke-dasharray="4 4" opacity="0.45"></line>
              <line x1="280" y1="362" x2="520" y2="362" stroke="#94A3B8" stroke-width="1" stroke-dasharray="4 4" opacity="0.45"></line>

              <!-- Measured Shoulder Line (2.4 deg) -->
              <line x1="316" y1="182" x2="484" y2="190" stroke="#46F1C5" stroke-width="3.5" stroke-linecap="round"></line>
              <!-- Measured Hip Line (1.1 deg) -->
              <line x1="342" y1="361" x2="458" y2="364" stroke="#46F1C5" stroke-width="3.5" stroke-linecap="round"></line>
              <!-- Spine Curve (4.8 deg trunk lean) -->
              <polyline points="400,114 400,186 406,272 400,362" fill="none" stroke="#F59E0B" stroke-width="3.5" stroke-linecap="round"></polyline>

              <!-- Key Landmarks -->
              <circle cx="400" cy="114" r="7" fill="#46F1C5" stroke="#080E1B" stroke-width="2.5"></circle>
              <circle cx="316" cy="182" r="7" fill="#46F1C5" stroke="#080E1B" stroke-width="2.5"></circle>
              <circle cx="484" cy="190" r="7" fill="#46F1C5" stroke="#080E1B" stroke-width="2.5"></circle>
              <circle cx="406" cy="272" r="7" fill="#F59E0B" stroke="#080E1B" stroke-width="2.5"></circle>
              <circle cx="342" cy="361" r="7" fill="#46F1C5" stroke="#080E1B" stroke-width="2.5"></circle>
              <circle cx="458" cy="364" r="7" fill="#46F1C5" stroke="#080E1B" stroke-width="2.5"></circle>
            </svg>

            <!-- Top Glassmorphic HUD -->
            <div class="absolute top-4 left-4 right-4 flex items-center justify-between gap-gutter-sm">
              <div class="inline-flex items-center gap-gutter-sm px-3.5 py-2 rounded-full bg-dark-surface/75 backdrop-blur-md border border-dark-outline-variant text-dark-on-surface">
                <span class="w-2.5 h-2.5 rounded-full bg-dark-primary"></span>
                <span data-design-text-token="label-sm" class="font-label text-label-sm">Frontal View • Distance Optimal (1.5m)</span>
              </div>

              <!-- Countdown Pill -->
              <div class="inline-flex items-center gap-gutter-sm px-4 py-2 rounded-full bg-dark-surface/80 backdrop-blur-md border border-dark-primary text-dark-primary">
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">timer</span>
                <span data-design-text-token="mono-md" id="countdown-readout" class="font-mono text-mono-md tabular-nums">03</span>
              </div>
            </div>

            <!-- Bottom Glassmorphic Capture Bar -->
            <div class="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-gutter-md p-gutter-md rounded-lg bg-dark-surface/80 backdrop-blur-md border border-dark-outline-variant">
              <div class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-dark-primary" aria-hidden="true">center_focus_strong</span>
                <span data-design-text-token="body-md" class="font-body text-body-md text-dark-on-surface">Hold still and look straight ahead for capture</span>
              </div>

              <div class="flex items-center gap-gutter-sm">
                <a href="../spine-results/SpineResults.html" data-component-id="button-with-icon" data-component-type="button" data-component-variant="with-icon" class="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-md bg-dark-primary text-dark-on-primary font-label text-label-lg hover:opacity-90 active:scale-[0.98] transition-transform duration-state-change">
                  <span class="material-symbols-outlined text-title-md" aria-hidden="true">photo_camera</span>
                  <span data-design-text-token="label-lg">Capture Spine</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        <!-- Side Panel: Live Readouts (4 cols) -->
        <aside class="lg:col-span-4 flex flex-col gap-gutter-md" aria-label="Live spine telemetry">
          <div class="flex items-center justify-between">
            <h1 data-design-text-token="headline-sm" class="font-headline text-headline-sm">Live Alignment Readouts</h1>
            <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">30 FPS</span>
          </div>

          <!-- Shoulder Tilt Card -->
          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
            <header class="flex items-center justify-between gap-gutter-sm">
              <span data-design-text-token="title-md" class="font-title text-title-md">Shoulder Tilt</span>
              <span data-design-text-token="label-sm" class="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container">Normal</span>
            </header>
            <p data-design-text-token="mono-lg" class="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">2.4°</p>
            <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Target &lt; 3.0°. Left shoulder is slightly higher.</p>
          </article>

          <!-- Hip Tilt Card -->
          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
            <header class="flex items-center justify-between gap-gutter-sm">
              <span data-design-text-token="title-md" class="font-title text-title-md">Hip Tilt</span>
              <span data-design-text-token="label-sm" class="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container">Normal</span>
            </header>
            <p data-design-text-token="mono-lg" class="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">1.1°</p>
            <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Target &lt; 3.0°. Pelvis is level and balanced.</p>
          </article>

          <!-- Trunk Lean Card -->
          <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-xs">
            <header class="flex items-center justify-between gap-gutter-sm">
              <span data-design-text-token="title-md" class="font-title text-title-md">Trunk Lean</span>
              <span data-design-text-token="label-sm" class="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-status-warn-container dark:bg-dark-status-warn-container text-light-on-status-warn-container dark:text-dark-on-status-warn-container">Mild Shift</span>
            </header>
            <p data-design-text-token="mono-lg" class="font-mono text-mono-lg tabular-nums text-light-status-warn dark:text-dark-status-warn">4.8°</p>
            <p data-design-text-token="body-md" class="font-body text-body-md text-balance text-light-on-surface-variant dark:text-dark-on-surface-variant">Slight right lateral lean from vertical plumb line.</p>
          </article>

          <!-- Coaching Checklist -->
          <div class="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
            <span data-design-text-token="label-lg" class="font-label text-label-lg">Scan Tips</span>
            <ul class="flex flex-col gap-gutter-xs text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <li class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-light-status-ok dark:text-dark-status-ok text-title-md" aria-hidden="true">check_circle</span>
                <span>Feet shoulder-width apart</span>
              </li>
              <li class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-light-status-ok dark:text-dark-status-ok text-title-md" aria-hidden="true">check_circle</span>
                <span>Arms relaxed at your sides</span>
              </li>
              <li class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-light-primary dark:text-dark-primary text-title-md" aria-hidden="true">light_mode</span>
                <span>Even front lighting detected</span>
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </main>
  </div>


</body></html>