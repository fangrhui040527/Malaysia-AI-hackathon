<!DOCTYPE html><html lang="en" class="dark"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CueLab — Full-Body Live Session</title>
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
          <span data-design-text-token="title-md" class="hidden sm:inline font-title text-title-md text-light-primary dark:text-dark-primary">Full-Body Live Session</span>
        </div>

        <div class="flex items-center gap-gutter-sm">
          <span class="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container font-label text-label-sm">
            <span class="material-symbols-outlined text-label-lg" aria-hidden="true">lock</span>
            <span data-design-text-token="label-sm">Video never leaves device</span>
          </span>

          <a href="../session-results/SessionResults.html" data-component-id="button-primary" data-component-type="button" data-component-variant="primary" class="inline-flex items-center gap-gutter-sm px-gutter-md py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg hover:opacity-90 transition-opacity duration-state-change">
            <span class="material-symbols-outlined text-title-md" aria-hidden="true">stop_circle</span>
            <span data-design-text-token="label-lg">End Session</span>
          </a>

          <button data-component-id="button-icon" data-component-type="button" data-component-variant="icon" type="button" aria-label="Toggle light or dark mode" onclick="document.documentElement.classList.toggle(&#39;dark&#39;)" class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition-colors duration-state-change">
            <span class="material-symbols-outlined text-title-md">contrast</span>
          </button>
        </div>
      </div>
    </header>

    <main class="flex-1 max-w-[1360px] w-full mx-auto px-page-margin py-gutter-lg flex flex-col gap-gutter-lg">
      <!-- Top Telemetry Bar: Exercise, Rep Counter, Form Score -->
      <section class="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md" aria-label="Live session metrics">
        <!-- Current Exercise -->
        <div class="rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex items-center justify-between gap-gutter-sm">
          <div class="flex flex-col">
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Current Exercise</span>
            <span data-design-text-token="headline-sm" class="font-headline text-headline-sm">Bodyweight Squat</span>
          </div>
          <span class="w-10 h-10 rounded-md bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center">
            <span class="material-symbols-outlined" aria-hidden="true">fitness_center</span>
          </span>
        </div>

        <!-- Rep Counter -->
        <div class="rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex items-center justify-between gap-gutter-sm">
          <div class="flex flex-col">
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Rep Counter</span>
            <div class="flex items-baseline gap-1.5">
              <span data-design-text-token="mono-lg" class="font-mono text-mono-lg tabular-nums text-light-primary dark:text-dark-primary">08</span>
              <span data-design-text-token="mono-md" class="font-mono text-mono-md tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">/ 12</span>
            </div>
          </div>
          <span data-design-text-token="label-sm" class="font-label text-label-sm px-2.5 py-1 rounded-full bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container">Depth Good</span>
        </div>

        <!-- Form Score -->
        <div class="rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex items-center justify-between gap-gutter-sm">
          <div class="flex flex-col">
            <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">Live Form Score</span>
            <div class="flex items-baseline gap-1.5">
              <span data-design-text-token="mono-lg" class="font-mono text-mono-lg tabular-nums text-light-on-surface dark:text-dark-on-surface">86</span>
              <span data-design-text-token="mono-md" class="font-mono text-mono-md tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">/ 100</span>
            </div>
          </div>
          <span data-design-text-token="label-sm" class="font-label text-label-sm px-2.5 py-1 rounded-full bg-light-status-warn-container dark:bg-dark-status-warn-container text-light-on-status-warn-container dark:text-dark-on-status-warn-container">1 Active Cue</span>
        </div>
      </section>

      <!-- Split Screen: Webcam Feed (7 cols) + 3D Skeleton Viewer & Live Cues (5 cols) -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        <!-- Left: Live Webcam Feed with Pose Overlay -->
        <section class="lg:col-span-7 relative rounded-xl overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant bg-dark-surface-container-lowest min-h-[540px]" aria-label="Live webcam feed">
          <img src="https://lh3.googleusercontent.com/aida/ALJJyrBK6yngemBzC6iZ-OTsVORuuMtBQDwNmD4l00IMKxXHRoIvfTa-voVEQu03gJkIR2tZ_HvcnelQCRK4VCo1jam7uUG_l3iGabNkYOMSM37HO5IMpcJm3v2BrTPCy5WporIEJI9B1SdaNkklAq3KoNSJLV8Lx2SSvmdFv3UYIIxrtfRJy7qz1n1kBr_1wGCf-9Z3uxyaoiRt6txYmooNQ07NVdHoGg-79IGURtGNIvf6MhC85-8CBUfkJ96_su1C" alt="User performing a bodyweight squat in front of webcam with live pose tracking" class="w-full h-[560px] object-cover object-center">

          <!-- Pose Skeleton Overlay -->
          <svg viewBox="0 0 760 560" class="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
            <!-- Torso & Shoulders (Green) -->
            <line x1="312" y1="154" x2="448" y2="154" stroke="#10B981" stroke-width="4" stroke-linecap="round"></line>
            <line x1="380" y1="154" x2="380" y2="286" stroke="#10B981" stroke-width="4" stroke-linecap="round"></line>
            <line x1="332" y1="286" x2="428" y2="286" stroke="#10B981" stroke-width="4" stroke-linecap="round"></line>

            <!-- Arms -->
            <polyline points="312,154 274,218 320,248" fill="none" stroke="#46F1C5" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"></polyline>
            <polyline points="448,154 486,218 440,248" fill="none" stroke="#46F1C5" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"></polyline>

            <!-- Legs: Left Knee caving slightly inward (Amber) -->
            <polyline points="332,286 348,368 302,462" fill="none" stroke="#F59E0B" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"></polyline>
            <!-- Right Leg (Green) -->
            <polyline points="428,286 446,368 456,462" fill="none" stroke="#10B981" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"></polyline>

            <!-- Joint Nodes -->
            <circle cx="380" cy="108" r="7" fill="#46F1C5" stroke="#080E1B" stroke-width="2"></circle>
            <circle cx="312" cy="154" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
            <circle cx="448" cy="154" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
            <circle cx="332" cy="286" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
            <circle cx="428" cy="286" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
            <!-- Flagged Left Knee Node -->
            <circle cx="348" cy="368" r="10" fill="#F59E0B" stroke="#080E1B" stroke-width="2.5"></circle>
            <circle cx="446" cy="368" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
            <circle cx="302" cy="462" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
            <circle cx="456" cy="462" r="7" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
          </svg>

          <!-- Top Glassmorphic HUD -->
          <div class="absolute top-4 left-4 right-4 flex items-center justify-between gap-gutter-sm">
            <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dark-surface/75 backdrop-blur-md border border-dark-outline-variant text-dark-on-surface font-label text-label-sm">
              <span class="w-2 h-2 rounded-full bg-dark-primary"></span>
              <span data-design-text-token="label-sm">Webcam Tracking • 30 FPS</span>
            </span>

            <span class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dark-surface/75 backdrop-blur-md border border-dark-outline-variant text-dark-on-surface font-mono text-mono-sm tabular-nums">
              <span data-design-text-token="mono-sm">00:42</span>
            </span>
          </div>

          <!-- Floating Coaching Cue Overlay -->
          <div class="absolute bottom-4 left-4 right-4 flex flex-col gap-gutter-sm">
            <div class="flex items-center justify-between gap-gutter-md p-gutter-md rounded-lg bg-dark-status-warn-container/90 backdrop-blur-md border border-dark-status-warn text-dark-on-status-warn-container">
              <div class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-dark-status-warn" aria-hidden="true">warning</span>
                <div class="flex flex-col">
                  <span data-design-text-token="title-md" class="font-title text-title-md">Knees caving in</span>
                  <span data-design-text-token="body-md" class="font-body text-body-md">Gently push your left knee outward over your toes</span>
                </div>
              </div>
              <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums shrink-0">+6.2° valgus</span>
            </div>
          </div>
        </section>

        <!-- Right: Rotating 3D Skeleton Viewer & Coaching Cues -->
        <aside class="lg:col-span-5 flex flex-col gap-gutter-md">
          <!-- 3D Skeleton Viewer Card -->
          <div class="rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md flex-1">
            <div class="flex items-center justify-between gap-gutter-sm">
              <div class="flex items-center gap-gutter-sm">
                <span class="material-symbols-outlined text-light-primary dark:text-dark-primary" aria-hidden="true">3d_rotation</span>
                <h2 data-design-text-token="title-md" class="font-title text-title-md">3D Skeleton Viewer</h2>
              </div>
              <span data-design-text-token="mono-sm" id="angle-label" class="font-mono text-mono-sm tabular-nums text-light-primary dark:text-dark-primary">Orbit: 35°</span>
            </div>

            <!-- 3D Isometric Grid + Skeleton SVG -->
            <div class="relative rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex items-center justify-center min-h-[300px]">
              <svg id="skeleton-3d" viewBox="0 0 320 280" class="w-full max-w-[300px] h-auto transition-transform duration-state-change" role="img" aria-label="Interactive 3D skeleton squat pose">
                <!-- 3D Floor Grid -->
                <polygon points="160,180 280,220 160,260 40,220" fill="none" stroke="#2E384E" stroke-width="1.5"></polygon>
                <line x1="100" y1="200" x2="220" y2="240" stroke="#2E384E" stroke-width="1"></line>
                <line x1="220" y1="200" x2="100" y2="240" stroke="#2E384E" stroke-width="1"></line>

                <!-- Skeleton Group -->
                <g id="skeleton-figure">
                  <!-- Spine -->
                  <line x1="168" y1="74" x2="148" y2="148" stroke="#46F1C5" stroke-width="4" stroke-linecap="round"></line>
                  <!-- Shoulders -->
                  <line x1="138" y1="86" x2="196" y2="96" stroke="#10B981" stroke-width="4" stroke-linecap="round"></line>
                  <!-- Arms forward for balance -->
                  <polyline points="138,86 172,110 212,114" fill="none" stroke="#46F1C5" stroke-width="3.5" stroke-linecap="round"></polyline>
                  <polyline points="196,96 222,116 250,118" fill="none" stroke="#46F1C5" stroke-width="3.5" stroke-linecap="round"></polyline>
                  <!-- Hips -->
                  <line x1="128" y1="146" x2="168" y2="152" stroke="#10B981" stroke-width="4" stroke-linecap="round"></line>
                  <!-- Left Leg (Amber knee) -->
                  <polyline points="128,146 154,186 122,226" fill="none" stroke="#F59E0B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></polyline>
                  <!-- Right Leg (Green) -->
                  <polyline points="168,152 198,188 184,232" fill="none" stroke="#10B981" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></polyline>

                  <!-- Head & Joints -->
                  <circle cx="172" cy="54" r="12" fill="none" stroke="#46F1C5" stroke-width="3"></circle>
                  <circle cx="138" cy="86" r="5" fill="#10B981"></circle>
                  <circle cx="196" cy="96" r="5" fill="#10B981"></circle>
                  <circle cx="128" cy="146" r="5" fill="#10B981"></circle>
                  <circle cx="168" cy="152" r="5" fill="#10B981"></circle>
                  <circle cx="154" cy="186" r="7" fill="#F59E0B" stroke="#080E1B" stroke-width="2"></circle>
                  <circle cx="198" cy="188" r="5" fill="#10B981"></circle>
                  <circle cx="122" cy="226" r="5" fill="#10B981"></circle>
                  <circle cx="184" cy="232" r="5" fill="#10B981"></circle>
                </g>
              </svg>
            </div>

            <!-- Interactive Orbit Control -->
            <div class="flex items-center gap-gutter-md">
              <span data-design-text-token="label-sm" class="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">Rotate View</span>
              <input type="range" min="-45" max="45" value="35" aria-label="Rotate 3D skeleton view" oninput="document.getElementById(&#39;angle-label&#39;).textContent = &#39;Orbit: &#39; + this.value + &#39;°&#39;; document.getElementById(&#39;skeleton-figure&#39;).setAttribute(&#39;transform&#39;, &#39;skewX(&#39; + (this.value * 0.18) + &#39;)&#39;)" class="w-full accent-dark-primary cursor-pointer">
            </div>
          </div>

          <!-- Live Coaching Cues Stack -->
          <div class="rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-sm">
            <h2 data-design-text-token="title-md" class="font-title text-title-md">Live Coaching Cues</h2>

            <div class="flex items-center gap-gutter-sm p-gutter-sm rounded-md bg-light-status-warn-container dark:bg-dark-status-warn-container text-light-on-status-warn-container dark:text-dark-on-status-warn-container">
              <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">error_outline</span>
              <span data-design-text-token="body-md" class="font-body text-body-md">Knees caving in — keep knees aligned over toes</span>
            </div>

            <div class="flex items-center gap-gutter-sm p-gutter-sm rounded-md bg-light-status-ok-container dark:bg-dark-status-ok-container text-light-on-status-ok-container dark:text-dark-on-status-ok-container">
              <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">check_circle</span>
              <span data-design-text-token="body-md" class="font-body text-body-md">Keep chest up — torso angle is steady (18°)</span>
            </div>
          </div>
        </aside>
      </div>
    </main>
  </div>


</body></html>