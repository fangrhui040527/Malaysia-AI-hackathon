# CueLab mobile: Expo Go app wrapping the web pages

Goal: a mobile app for the demo (6 Dec 2026, 12:00 MYT). An Expo app opened in Expo Go,
with native screens, and the camera / pose / 3D screens loaded from the existing web pages
in a WebView. Video stays on the phone. Cost: $0.

## Phase 1: Make the web pages work on phones (~1–2 h)
Files: `spine_service/static/body/`, `spine_service/static/scan/`.
1. Viewport meta with `viewport-fit=cover` on every page.
2. `playsinline muted autoplay` on every `<video>` (iOS black screen otherwise).
3. Camera request ~640×480, `facingMode`, front/back switch button, clear denied-permission message.
4. One-column layout on narrow screens, controls at the bottom, tap targets ≥ 44px,
   `100dvh`, `env(safe-area-inset-*)`, portrait and landscape.
5. Performance: three.js pixel ratio ≤ 2, pause rendering when the page is hidden.
6. Bridge: when `window.ReactNativeWebView` exists, `postMessage` the result (angles and flags only).
7. Run `pytest` and `node --test tests/js/*.test.mjs`.

## Phase 2: HTTPS link for the phone (~15 min)
8. `.venv/Scripts/python.exe -m spine_service.app --port 5173`
9. `cloudflared tunnel --url http://localhost:5173` (free, no account; link changes on restart).
10. Open `/body/` on the phone browser and confirm the camera works.

## Phase 3: Expo app in `mobile/` (~2–3 h)
11. `npx create-expo-app@latest mobile`, then
    `npx expo install react-native-webview expo-camera @react-native-async-storage/async-storage`.
12. `app.json`: name CueLab, icon, splash, camera permission text. Server URL in one config file.
13. Screens (expo-router tabs):
    - Home: intro, buttons "Body check" and "Spine scan".
    - Body check / Spine scan: native camera permission, then WebView (`allowsInlineMediaPlayback`,
      `mediaPlaybackRequiresUserAction={false}`, `mediaCapturePermissionGrantType="grant"`),
      loading spinner, error screen with retry.
    - Results: from WebView `onMessage`, shown natively.
    - History: saved with AsyncStorage.
14. `npx expo start`, scan the QR in Expo Go on Android and iPhone.

## Phase 4: Demo prep (~1 h)
15. Test good/poor light, both cameras, denied permission.
16. `.gitignore` `mobile/node_modules`, `mobile/.expo/`. Small commits.
17. README: server, tunnel, Expo Go.
18. Fallback: the tunnel link works as a plain mobile web page.

## Notes
- Keep the tunnel terminal open during the demo; the laptop must stay on.
- Fully native (dev build + vision-camera + pose plugin + expo-gl) is post-hackathon.
