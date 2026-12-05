<!DOCTYPE html><html lang="en" class="dark"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CueLab — Session Results</title>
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
          <span data-design-text-token="title-md" class="hidden sm:inline font-title text-title-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Session Results</span>
        </div>

        <div class="flex items-center gap-gutter-sm">
          <a href="../full-body-live/FullBodyLiveSession.html" data-component-id="button-primary" data-component-type="button" data-component-variant="primary" class="inline-flex items-center gap-gutter-sm px-gutter-md py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">replay</span>
            <span data-design-text-token="label-lg">Start New Set</span>
          </a>

          <button data-component-id="button-icon" data-component-type="button" data-component-variant="icon" type="button" aria-label="Toggle light or dark mode" onclick="document.documentElement.classList.toggle(&#39;dark&#39;)" class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change">
            <span class="material-symbols-outlined text-title-md">contrast</span>
          </button>
        </div>
      </div>
    </header>

    <main class="flex-1 max-w-[1360px] w-full mx-auto px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      <!-- Top Summary Header -->
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div class="flex flex-col gap-gutter-xs">
          <h1 data-design-text-token="headline-lg" class="font-headline text-headline-lg">Bodyweight Squat — Session Summary</h1>
          <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">12 Reps completed • 01:42 duration • Analysed on-device</p>
        </div>

        <div class="flex items-center gap-gutter-md p-gutter-md rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          <div class="flex flex-col">
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Overall Form Score</span>
            <span data-design-text-token="mono-lg" class="font-mono text-mono-lg tabular-nums text-light-primary dark:text-dark-primary">86 <span class="text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">/ 100</span></span>
          </div>
          <span data-component-id="badge-success" data-component-type="badge" data-component-variant="success" role="status" class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container font-label text-label-sm">
            <span class="w-2 h-2 rounded-full bg-light-status-ok dark:bg-dark-status-ok"></span>
            <span data-design-text-token="label-sm">Strong Set</span>
          </span>
        </div>
      </div>

      <!-- Main Grid: Whole-Body Diagram (4 cols) + Joint Angle Table & Timeline (8 cols) -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <!-- Whole-Body Joint Status Map -->
        <section class="lg:col-span-4 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md" aria-label="Whole-body joint status diagram">
          <h2 data-design-text-token="title-md" class="font-title text-title-md">Whole-Body Joint Map</h2>

          <div class="rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex items-center justify-center">
            <svg viewBox="0 0 280 400" class="w-full max-w-[240px] h-auto" role="img" aria-label="Whole-body joint diagram colored green, amber, and red">
              <!-- Skeleton Lines -->
              <line x1="140" y1="54" x2="140" y2="195" stroke="#475569" stroke-width="3"></line>
              <line x1="92" y1="96" x2="188" y2="96" stroke="#475569" stroke-width="3"></line>
              <polyline points="92,96 76,154 68,208" fill="none" stroke="#475569" stroke-width="3"></polyline>
              <polyline points="188,96 204,154 212,208" fill="none" stroke="#475569" stroke-width="3"></polyline>
              <line x1="108" y1="195" x2="172" y2="195" stroke="#475569" stroke-width="3"></line>
              <polyline points="108,195 104,282 100,362" fill="none" stroke="#475569" stroke-width="3"></polyline>
              <polyline points="172,195 176,282 180,362" fill="none" stroke="#475569" stroke-width="3"></polyline>

              <!-- Head -->
              <circle cx="140" cy="36" r="16" fill="none" stroke="#10B981" stroke-width="2.5"></circle>

              <!-- Shoulders (Green) -->
              <circle cx="92" cy="96" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
              <circle cx="188" cy="96" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>

              <!-- Spine / Mid-back (Green) -->
              <circle cx="140" cy="144" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>

              <!-- Hips (Green) -->
              <circle cx="108" cy="195" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
              <circle cx="172" cy="195" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>

              <!-- Knees (Left Amber, Right Green) -->
              <circle cx="104" cy="282" r="9" fill="#F59E0B" stroke="#080E1B" stroke-width="2"></circle>
              <circle cx="176" cy="282" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>

              <!-- Ankles (Left Red for mobility/heel lift, Right Green) -->
              <circle cx="100" cy="362" r="9" fill="#EF4444" stroke="#080E1B" stroke-width="2"></circle>
              <circle cx="180" cy="362" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
            </svg>
          </div>

          <div class="flex flex-wrap items-center justify-center gap-gutter-md">
            <span class="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span class="w-2.5 h-2.5 rounded-full bg-light-status-ok dark:bg-dark-status-ok"></span>
              <span>On Target</span>
            </span>
            <span class="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span class="w-2.5 h-2.5 rounded-full bg-light-status-warn dark:bg-dark-status-warn"></span>
              <span>Minor Drift</span>
            </span>
            <span class="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span class="w-2.5 h-2.5 rounded-full bg-light-status-alert dark:bg-dark-status-alert"></span>
              <span>Needs Focus</span>
            </span>
          </div>
        </section>

        <!-- Right Column: Per-Joint Angle Table + Flagged Timeline + Tips -->
        <div class="lg:col-span-8 flex flex-col gap-gutter-lg">
          <!-- Per-Joint Angle Table -->
          <section class="rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden" aria-label="Per-joint angle breakdown">
            <div class="px-gutter-lg py-gutter-md border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between">
              <h2 data-design-text-token="title-md" class="font-title text-title-md">Per-Joint Angle Breakdown</h2>
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Peak Rep Values</span>
            </div>

            <div data-component-id="table-standard" data-component-type="table" data-component-variant="standard" class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low">
                    <th scope="col" class="px-gutter-lg py-3 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Joint</th>
                    <th scope="col" class="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Measured</th>
                    <th scope="col" class="px-gutter-md py-3 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Target Range</th>
                    <th scope="col" class="px-gutter-lg py-3 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Status</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  <tr>
                    <td class="px-gutter-lg py-3.5 font-body text-body-md">Hip Flexion (Depth)</td>
                    <td class="px-gutter-md py-3.5 font-mono text-mono-sm tabular-nums">96.4°</td>
                    <td class="px-gutter-md py-3.5 font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">90° – 110°</td>
                    <td class="px-gutter-lg py-3.5"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container font-label text-label-sm">Optimal</span></td>
                  </tr>
                  <tr>
                    <td class="px-gutter-lg py-3.5 font-body text-body-md">Right Knee Alignment</td>
                    <td class="px-gutter-md py-3.5 font-mono text-mono-sm tabular-nums">1.9°</td>
                    <td class="px-gutter-md py-3.5 font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">&lt; 3.5° valgus</td>
                    <td class="px-gutter-lg py-3.5"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container font-label text-label-sm">Optimal</span></td>
                  </tr>
                  <tr>
                    <td class="px-gutter-lg py-3.5 font-body text-body-md">Left Knee Alignment</td>
                    <td class="px-gutter-md py-3.5 font-mono text-mono-sm tabular-nums text-light-status-warn dark:text-dark-status-warn">6.2°</td>
                    <td class="px-gutter-md py-3.5 font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">&lt; 3.5° valgus</td>
                    <td class="px-gutter-lg py-3.5"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-status-warn-container dark:bg-dark-status-warn-container text-light-on-status-warn-container dark:text-dark-on-status-warn-container font-label text-label-sm">Knee Drift</span></td>
                  </tr>
                  <tr>
                    <td class="px-gutter-lg py-3.5 font-body text-body-md">Left Ankle Dorsiflexion</td>
                    <td class="px-gutter-md py-3.5 font-mono text-mono-sm tabular-nums text-light-status-alert dark:text-dark-on-status-alert-container">14.1°</td>
                    <td class="px-gutter-md py-3.5 font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">20° – 35°</td>
                    <td class="px-gutter-lg py-3.5"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-status-alert-container dark:bg-dark-status-alert-container text-light-on-status-alert-container dark:text-dark-on-status-alert-container font-label text-label-sm">Limited</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Timeline of Flagged Moments -->
          <section class="rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md" aria-label="Timeline of flagged moments">
            <div class="flex items-center justify-between">
              <h2 data-design-text-token="title-md" class="font-title text-title-md">Timeline of Flagged Moments</h2>
              <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">00:00 — 01:42</span>
            </div>

            <!-- Timeline Bar -->
            <div class="relative h-3 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container-highest overflow-hidden">
              <div class="absolute left-[18%] w-3 h-3 rounded-full bg-light-status-warn dark:bg-dark-status-warn" title="0:18 Rep 3"></div>
              <div class="absolute left-[54%] w-3 h-3 rounded-full bg-light-status-alert dark:bg-dark-status-alert" title="0:55 Rep 7"></div>
              <div class="absolute left-[82%] w-3 h-3 rounded-full bg-light-status-warn dark:bg-dark-status-warn" title="1:24 Rep 10"></div>
            </div>

            <!-- Flagged Cards -->
            <div class="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              <div class="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                <div class="flex items-center justify-between">
                  <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums text-light-status-warn dark:text-dark-status-warn">0:18 • Rep 3</span>
                  <span class="w-2 h-2 rounded-full bg-light-status-warn dark:bg-dark-status-warn"></span>
                </div>
                <span data-design-text-token="title-md" class="font-title text-title-md">Left knee drift</span>
                <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Knee moved 6.2° inward at bottom of descent.</p>
              </div>

              <div class="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                <div class="flex items-center justify-between">
                  <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums text-light-status-alert dark:text-dark-status-alert">0:55 • Rep 7</span>
                  <span class="w-2 h-2 rounded-full bg-light-status-alert dark:bg-dark-status-alert"></span>
                </div>
                <span data-design-text-token="title-md" class="font-title text-title-md">Left heel lift</span>
                <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Ankle flexion capped at 14°, lifting heel slightly.</p>
              </div>

              <div class="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-xs">
                <div class="flex items-center justify-between">
                  <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums text-light-status-warn dark:text-dark-status-warn">1:24 • Rep 10</span>
                  <span class="w-2 h-2 rounded-full bg-light-status-warn dark:bg-dark-status-warn"></span>
                </div>
                <span data-design-text-token="title-md" class="font-title text-title-md">Fatigue lean</span>
                <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Torso leaned forward 5° more than early reps.</p>
              </div>
            </div>
          </section>

          <!-- Coaching Tips -->
          <section class="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-sm" aria-label="Coaching tips">
            <h2 data-design-text-token="title-md" class="font-title text-title-md">Coaching Tips for Your Next Set</h2>
            <ul class="grid grid-cols-1 md:grid-cols-2 gap-gutter-md text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <li class="flex items-start gap-gutter-sm">
                <span class="material-symbols-outlined text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true">tips_and_updates</span>
                <span>Warm up your left ankle with 30 seconds of knee-to-wall stretches before squatting.</span>
              </li>
              <li class="flex items-start gap-gutter-sm">
                <span class="material-symbols-outlined text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true">tips_and_updates</span>
                <span>Imagine screwing your feet into the floor to keep your knees tracking over your middle toes.</span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </main>
  </div>


</body></html>