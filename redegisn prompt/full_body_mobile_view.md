<!DOCTYPE html><html lang="en" class="dark"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>CueLab — Mobile Live Session</title>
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
<body class="bg-dark-surface-container-lowest text-dark-on-surface font-body antialiased">
  <div class="min-h-[884px] relative flex flex-col justify-between overflow-hidden bg-dark-surface-container-lowest" data-stitch-vh="min-h-[884px]===min-h-screen">
    <!-- Portrait Camera Feed (Full Bleed) -->
    <img src="https://lh3.googleusercontent.com/aida/ALJJyrDixWz0fGZWELrfhLgMG0DIgKJUlBk70UcOkdYxSpgXVFxf_w01ocElMkBhy7gPAZoIlZxtQKi9HIuIbyTQE90bDeZRua8qfaiATyiSQahbRjh5k1ba_Sk5pMCRYxGr5YPkCfYYj57HKCMzuHqIhPnKEWHh_hM-2bj3-oQ99jP_9yE-CB44smvK8WlqLwynRbyDi_5N1G03tKrbyuT16TtEMcHpFrrc59fdDWxpCtWSBLd0ndzOHJ7ptI_L4g" alt="Portrait smartphone camera feed tracking a bodyweight squat" class="absolute inset-0 w-full h-full object-cover object-center">

    <!-- Pose Overlay SVG -->
    <svg viewBox="0 0 390 884" class="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
      <!-- Shoulders & Torso -->
      <line x1="142" y1="242" x2="248" y2="242" stroke="#10B981" stroke-width="3.5" stroke-linecap="round"></line>
      <line x1="195" y1="242" x2="195" y2="384" stroke="#10B981" stroke-width="3.5" stroke-linecap="round"></line>
      <line x1="158" y1="384" x2="232" y2="384" stroke="#10B981" stroke-width="3.5" stroke-linecap="round"></line>

      <!-- Left Leg (Amber Knee) -->
      <polyline points="158,384 166,482 140,584" fill="none" stroke="#F59E0B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></polyline>
      <!-- Right Leg (Green) -->
      <polyline points="232,384 244,482 250,584" fill="none" stroke="#10B981" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"></polyline>

      <!-- Key Landmarks -->
      <circle cx="195" cy="186" r="6" fill="#46F1C5" stroke="#080E1B" stroke-width="2"></circle>
      <circle cx="142" cy="242" r="6" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
      <circle cx="248" cy="242" r="6" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
      <circle cx="158" cy="384" r="6" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
      <circle cx="232" cy="384" r="6" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
      <circle cx="166" cy="482" r="9" fill="#F59E0B" stroke="#080E1B" stroke-width="2.5"></circle>
      <circle cx="244" cy="482" r="6" fill="#10B981" stroke="#080E1B" stroke-width="2"></circle>
    </svg>

    <!-- Top Glassmorphic Bar -->
    <header class="relative z-20 px-gutter-md pt-gutter-md flex flex-col gap-gutter-sm">
      <div class="flex items-center justify-between gap-gutter-sm">
        <a href="../landing/LandingHome.html" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-dark-surface/75 backdrop-blur-md border border-dark-outline-variant text-dark-on-surface">
          <span class="w-2 h-2 rounded-full bg-dark-status-ok"></span>
          <span data-design-text-token="label-sm" class="font-label text-label-sm">On-Device</span>
        </a>

        <span class="px-3 py-1.5 rounded-full bg-dark-surface/75 backdrop-blur-md border border-dark-outline-variant font-label text-label-sm text-dark-on-surface">
          Bodyweight Squat
        </span>

        <button data-component-id="button-icon" data-component-type="button" data-component-variant="icon" type="button" aria-label="Flip camera" class="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-dark-outline-variant text-dark-on-surface">
          <span class="material-symbols-outlined text-title-md">flip_camera_ios</span>
        </button>
      </div>

      <!-- Compact Floating Telemetry Pills -->
      <div class="flex items-center justify-between gap-gutter-sm">
        <div class="px-3.5 py-2 rounded-lg bg-dark-surface-container-lowest/90 backdrop-blur-md border border-dark-outline-variant flex items-baseline gap-1.5">
          <span data-design-text-token="label-sm" class="font-label text-label-sm text-dark-on-surface">REPS</span>
          <span data-design-text-token="mono-lg-mobile" class="font-mono text-mono-lg-mobile tabular-nums text-dark-primary">08</span>
          <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums text-dark-on-surface">/12</span>
        </div>

        <div class="px-3.5 py-2 rounded-lg bg-dark-surface-container-lowest/90 backdrop-blur-md border border-dark-outline-variant flex items-baseline gap-1.5">
          <span data-design-text-token="label-sm" class="font-label text-label-sm text-dark-on-surface">SCORE</span>
          <span data-design-text-token="mono-lg-mobile" class="font-mono text-mono-lg-mobile tabular-nums text-dark-on-surface">86</span>
        </div>
      </div>
    </header>

    <!-- Bottom Sheet for Live Coaching Cues -->
    <section class="relative z-20 mt-auto rounded-t-xl bg-dark-surface/90 backdrop-blur-md border-t border-dark-outline-variant px-gutter-md pt-3 pb-gutter-lg flex flex-col gap-gutter-md" aria-label="Live coaching cues">
      <!-- Drag Handle -->
      <div class="w-10 h-1 rounded-full bg-dark-outline-variant mx-auto"></div>

      <div class="flex items-center justify-between">
        <h1 data-design-text-token="title-md" class="font-title text-title-md text-dark-on-surface">Live Coaching Cues</h1>
        <span data-design-text-token="mono-sm" class="font-mono text-mono-sm tabular-nums text-dark-primary">00:42</span>
      </div>

      <!-- Primary Active Cue -->
      <div class="flex items-center gap-gutter-sm p-gutter-md rounded-lg bg-dark-status-warn-container border border-dark-status-warn text-dark-on-status-warn-container">
        <span class="material-symbols-outlined text-dark-status-warn shrink-0" aria-hidden="true">warning</span>
        <div class="flex flex-col">
          <span data-design-text-token="title-md" class="font-title text-title-md">Knees caving in</span>
          <span data-design-text-token="body-md" class="font-body text-body-md">Push your left knee gently over your toes</span>
        </div>
      </div>

      <!-- Secondary Cue -->
      <div class="flex items-center gap-gutter-sm p-gutter-sm rounded-md bg-dark-status-ok-container text-dark-on-status-ok-container">
        <span class="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">check_circle</span>
        <span data-design-text-token="body-md" class="font-body text-body-md">Keep chest up — torso steady</span>
      </div>

      <!-- Bottom Controls -->
      <div class="grid grid-cols-2 gap-gutter-sm pt-gutter-xs">
        <button type="button" class="inline-flex items-center justify-center gap-gutter-sm py-3 rounded-md bg-dark-surface-container-high border border-dark-outline-variant text-dark-on-surface font-label text-label-lg">
          <span class="material-symbols-outlined text-title-md" aria-hidden="true">pause</span>
          <span data-design-text-token="label-lg">Pause</span>
        </button>

        <a href="../session-results/SessionResults.html" class="inline-flex items-center justify-center gap-gutter-sm py-3 rounded-md bg-dark-primary text-dark-on-primary font-label text-label-lg">
          <span class="material-symbols-outlined text-title-md" aria-hidden="true">stop_circle</span>
          <span data-design-text-token="label-lg">End Set</span>
        </a>
      </div>
    </section>
  </div>


</body></html>