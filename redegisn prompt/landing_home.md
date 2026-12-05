<!DOCTYPE html><html lang="en" class="dark"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CueLab — AI Posture &amp; Movement Coach</title>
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
    <!-- Top Navigation -->
    <header class="sticky top-0 z-30 border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface/90 dark:bg-dark-surface/90 backdrop-blur-md">
      <div class="max-w-[1360px] mx-auto px-page-margin py-gutter-md flex items-center justify-between gap-gutter-md">
        <a href="LandingHome.html" class="flex items-center gap-gutter-sm">
          <span class="w-9 h-9 rounded-md bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center">
            <span class="material-symbols-outlined text-headline-sm">accessibility_new</span>
          </span>
          <span data-design-text-token="headline-sm" class="font-headline text-headline-sm tracking-tight">CueLab</span>
        </a>

        <nav class="hidden md:flex items-center gap-gutter-lg" aria-label="Primary">
          <a href="../spine-scan/SpineScan.html" data-design-text-token="label-lg" class="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary transition-colors duration-state-change">Spine Scan</a>
          <a href="../full-body-live/FullBodyLiveSession.html" data-design-text-token="label-lg" class="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary transition-colors duration-state-change">Full-Body Check</a>
          <a href="#how-it-works" data-design-text-token="label-lg" class="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary transition-colors duration-state-change">How It Works</a>
        </nav>

        <div class="flex items-center gap-gutter-sm">
          <!-- Privacy Badge -->
          <span data-component-id="badge-privacy" data-component-type="badge" data-component-variant="success" role="status" class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container font-label text-label-sm">
            <span class="material-symbols-outlined text-label-lg" aria-hidden="true">lock</span>
            <span data-design-text-token="label-sm">Video never leaves your device</span>
          </span>

          <!-- Theme Toggle -->
          <button data-component-id="button-icon" data-component-type="button" data-component-variant="icon" type="button" aria-label="Toggle light or dark mode" onclick="document.documentElement.classList.toggle(&#39;dark&#39;)" class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change">
            <span class="material-symbols-outlined text-title-md">contrast</span>
          </button>
        </div>
      </div>
    </header>

    <!-- Hero Section -->
    <main class="flex-1">
      <section class="max-w-[1360px] mx-auto px-page-margin py-section">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-center">
          <!-- Left Column: Copy & Primary Actions -->
          <div class="lg:col-span-6 flex flex-col gap-gutter-lg">
            <div class="inline-flex items-center gap-gutter-sm self-start px-3 py-1 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
              <span class="w-2 h-2 rounded-full bg-light-primary dark:bg-dark-primary"></span>
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">In-Browser 3D Pose &amp; Posture Coach</span>
            </div>

            <h1 data-component-id="typography-display" data-component-type="typography" data-component-variant="display" data-design-text-token="display-lg" class="font-display text-display-lg-mobile lg:text-display-lg text-balance text-light-on-surface dark:text-dark-on-surface">Check your posture and movement with just a webcam</h1>

            <p data-design-text-token="body-lg" class="font-body text-body-lg text-pretty max-w-prose text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Stand in front of your laptop or phone camera. CueLab tracks your 3D skeleton in real time to flag posture imbalances, scoliosis signs, and squat or lunge form cues—without uploading a single frame of video.
            </p>

            <!-- Two Main Actions -->
            <div class="flex flex-wrap items-center gap-gutter-md pt-gutter-xs">
              <a href="../spine-scan/SpineScan.html" data-component-id="button-with-icon" data-component-type="button" data-component-variant="with-icon" class="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 active:scale-[0.98] transition-transform duration-state-change">
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">accessibility_new</span>
                <span data-design-text-token="label-lg">Spine Scan</span>
              </a>

              <a href="../full-body-live/FullBodyLiveSession.html" data-component-id="button-secondary" data-component-type="button" data-component-variant="secondary" class="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-3.5 rounded-md bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-lg hover:bg-light-surface-container-highest dark:hover:bg-dark-surface-container-highest active:scale-[0.98] transition-transform duration-state-change">
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">directions_run</span>
                <span data-design-text-token="label-lg">Full-Body Check</span>
              </a>
            </div>

            <!-- Mobile Privacy Pill & Quick Stats -->
            <div class="flex flex-wrap items-center gap-gutter-lg pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
              <div class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-light-status-ok dark:text-dark-status-ok text-title-md" aria-hidden="true">verified_user</span>
                <span data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">100% On-Device WebGL</span>
              </div>
              <div class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-light-primary dark:text-dark-primary text-title-md" aria-hidden="true">speed</span>
                <span data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">30 FPS Joint Angle Tracking</span>
              </div>
              <div class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-light-primary dark:text-dark-primary text-title-md" aria-hidden="true">devices</span>
                <span data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Laptop &amp; Mobile Ready</span>
              </div>
            </div>
          </div>

          <!-- Right Column: Live Webcam Preview Mock -->
          <div class="lg:col-span-6">
            <div class="relative rounded-xl overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low">
              <img src="https://lh3.googleusercontent.com/aida/ALJJyrCQKWPtOqihc1rz4Kc4nBYgBuvcjADRQXZQS7Nn-01K-DOxVW2tkgG0lB4ktEBmWRGND4p_HAMmsmy8o-3UHZjcnm9EWt81uRPivMZ84RMD172UN5Mn6Cd9eV2mpSdkNpkJ2dKJaGUIhts9D6wL_UXAA10O22NnvznCFCaqfu-Re2tt02tHuN7E6x2ytm61TBxTveSYNlcDBjlPXbCsJaHTJhZVTGcdEZeEYe3Bp5XJEgkUtHdxBicJm588k4UK2w" alt="Live webcam posture tracking preview showing a user standing in front of a laptop camera" class="w-full h-[420px] object-cover object-top">
              <!-- Pose Overlay SVG -->
              <svg viewBox="0 0 640 420" class="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                <!-- Plumb reference line -->
                <line x1="320" y1="36" x2="320" y2="390" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="5 5" opacity="0.65"></line>
                <!-- Shoulder & Hip Alignment Lines -->
                <line x1="252" y1="138" x2="388" y2="144" stroke="#46F1C5" stroke-width="3" stroke-linecap="round"></line>
                <line x1="276" y1="262" x2="364" y2="264" stroke="#46F1C5" stroke-width="3" stroke-linecap="round"></line>
                <!-- Spine Axis -->
                <polyline points="320,86 320,141 322,202 320,263" fill="none" stroke="#F59E0B" stroke-width="3" stroke-linecap="round"></polyline>
                <!-- Joint Nodes -->
                <circle cx="320" cy="86" r="6" fill="#46F1C5" stroke="#080E1B" stroke-width="2"></circle>
                <circle cx="252" cy="138" r="6" fill="#46F1C5" stroke="#080E1B" stroke-width="2"></circle>
                <circle cx="388" cy="144" r="6" fill="#46F1C5" stroke="#080E1B" stroke-width="2"></circle>
                <circle cx="322" cy="202" r="6" fill="#F59E0B" stroke="#080E1B" stroke-width="2"></circle>
                <circle cx="276" cy="262" r="6" fill="#46F1C5" stroke="#080E1B" stroke-width="2"></circle>
                <circle cx="364" cy="264" r="6" fill="#46F1C5" stroke="#080E1B" stroke-width="2"></circle>
              </svg>

              <!-- Top Glassmorphic HUD -->
              <div class="absolute top-4 left-4 right-4 flex items-center justify-between gap-gutter-sm">
                <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dark-surface/75 backdrop-blur-md text-dark-on-surface border border-dark-outline-variant font-label text-label-sm">
                  <span class="w-2 h-2 rounded-full bg-dark-status-ok"></span>
                  <span data-design-text-token="label-sm">On-Device Pose Active</span>
                </span>
                <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dark-surface/75 backdrop-blur-md text-dark-primary border border-dark-outline-variant font-mono text-mono-sm tabular-nums">
                  <span data-design-text-token="mono-sm">30 FPS</span>
                </span>
              </div>

              <!-- Bottom Glassmorphic Readout Strip -->
              <div class="absolute bottom-4 left-4 right-4 grid grid-cols-3 gap-gutter-sm p-gutter-md rounded-lg bg-dark-surface-container-lowest/90 backdrop-blur-md border border-dark-outline-variant">
                <div class="flex flex-col">
                  <span data-design-text-token="label-sm" class="font-label text-label-sm text-dark-on-surface-variant">Shoulder Tilt</span>
                  <span data-design-text-token="mono-md" class="font-mono text-mono-md tabular-nums text-dark-on-status-ok-container">1.8°</span>
                </div>
                <div class="flex flex-col">
                  <span data-design-text-token="label-sm" class="font-label text-label-sm text-dark-on-surface-variant">Hip Tilt</span>
                  <span data-design-text-token="mono-md" class="font-mono text-mono-md tabular-nums text-dark-on-status-ok-container">1.1°</span>
                </div>
                <div class="flex flex-col">
                  <span data-design-text-token="label-sm" class="font-label text-label-sm text-dark-on-surface-variant">Trunk Lean</span>
                  <span data-design-text-token="mono-md" class="font-mono text-mono-md tabular-nums text-dark-on-status-warn-container">4.8°</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- How It Works (3-Step Section) -->
      <section id="how-it-works" class="border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low py-section">
        <div class="max-w-[1360px] mx-auto px-page-margin flex flex-col gap-gutter-xl">
          <div class="flex flex-col gap-gutter-xs max-w-2xl">
            <h2 data-design-text-token="headline-lg" class="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">How CueLab works</h2>
            <p data-design-text-token="body-lg" class="font-body text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">No wearables, no clinic bookings, and no cloud video uploads. Built for quick desk breaks and gym sets.</p>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
            <!-- Step 1 -->
            <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="h-full rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
              <div class="w-11 h-11 rounded-md bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center">
                <span class="material-symbols-outlined text-headline-sm" aria-hidden="true">videocam</span>
              </div>
              <div class="flex flex-col gap-gutter-xs">
                <h3 data-design-text-token="title-md" class="font-title text-title-md">1. Open your camera locally</h3>
                <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Position your laptop or phone 1.5m away. All pose estimation runs inside your browser—video never leaves your device.</p>
              </div>
            </article>

            <!-- Step 2 -->
            <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="h-full rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
              <div class="w-11 h-11 rounded-md bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center">
                <span class="material-symbols-outlined text-headline-sm" aria-hidden="true">skeleton</span>
              </div>
              <div class="flex flex-col gap-gutter-xs">
                <h3 data-design-text-token="title-md" class="font-title text-title-md">2. Track 33 3D landmarks</h3>
                <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">CueLab maps your spine, shoulders, hips, and knees in 3D, measuring degree symmetry and movement depth in real time.</p>
              </div>
            </article>

            <!-- Step 3 -->
            <article data-component-id="card-elevated" data-component-type="card" data-component-variant="elevated" class="h-full rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
              <div class="w-11 h-11 rounded-md bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center">
                <span class="material-symbols-outlined text-headline-sm" aria-hidden="true">insights</span>
              </div>
              <div class="flex flex-col gap-gutter-xs">
                <h3 data-design-text-token="title-md" class="font-title text-title-md">3. Get clear coaching cues</h3>
                <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">Receive plain-language posture notes, live rep feedback, and a flagged-moment timeline to improve safely.</p>
              </div>
            </article>
          </div>
        </div>
      </section>
    </main>

    <!-- Footer -->
    <footer class="border-t border-light-outline-variant dark:border-dark-outline-variant py-gutter-lg">
      <div class="max-w-[1360px] mx-auto px-page-margin flex flex-col sm:flex-row items-center justify-between gap-gutter-md">
        <p data-design-text-token="body-md" class="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          CueLab — Built for students, desk workers, and athletes across Malaysia.
        </p>
        <p data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Wellness &amp; movement coaching only — not a medical diagnosis.
        </p>
      </div>
    </footer>
  </div>


</body></html>