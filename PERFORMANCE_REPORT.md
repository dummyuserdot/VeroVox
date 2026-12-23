# VeroVox — Performance Report (Round 2)

**Date:** 2026-12-21  
**Build Tool:** Vite `v8.4.5`  
**Build Status:** Passed in `813ms`, **0 warnings**, **0 errors**.

---

## 1. Measured Production Bundle Breakdown (`npm run build`)

| Asset | Raw Size | Gzip Size |
| :--- | ---: | ---: |
| `dist/assets/index-Bperc7uf.js` (main shell) | `499.71 kB` | `152.71 kB` |
| `dist/assets/SettingsView-CF8RrbYF.js` (lazy) | `32.42 kB` | `5.85 kB` |
| `dist/assets/TranslateView-C5k5gVEt.js` (lazy) | `22.83 kB` | `5.46 kB` |
| `dist/assets/CallView-D0BjhAf1.js` (lazy) | `20.76 kB` | `4.94 kB` |
| `dist/assets/PhrasebookView-ZPsjlKnB.js` (lazy) | `17.92 kB` | `4.08 kB` |
| `dist/assets/HistoryView-DnxX8T2i.js` (lazy) | `17.01 kB` | `4.36 kB` |
| `dist/assets/DashboardView-DCqfWKap.js` (lazy) | `13.72 kB` | `2.70 kB` |
| `dist/assets/DevicesView-3OFqY2Kx.js` (lazy) | `12.32 kB` | `2.91 kB` |
| `dist/assets/index-BIm20OCB.css` | `34.61 kB` | `7.20 kB` |
| `dist/index.html` | `1.93 kB` | `0.76 kB` |
| `dist/manifest.webmanifest` | `0.60 kB` | — |
| **PWA Precache Total** | **35 entries (`698.89 KiB`)** | — |

Main chunk remains under Vite's `500 kB` threshold (`499.71 kB`, down from `628.83 kB` pre-audit).

---

## 2. Architecture Optimizations Verified in Code

- **Off-main-thread mic capture:** `AudioWorkletNode` (`/public/pcm-processor.js`) with fallback to `ScriptProcessorNode`.
- **Audio node leak prevention:** Single `outputAnalyser.connect(destination)` per session; per-chunk `source.disconnect()` and `gain.disconnect()` on playback `onended`.
- **Storage scaling:** Translation/call transcripts persist in IndexedDB (`verovox_db`) instead of 5 MB `localStorage`; singleton cached `dbPromise`.
- **Voice catalog caching:** `/api/voices` caches prebuilt voices for 10 minutes server-side and caches client-side in `localStorage`.
- **Signaling rate limiting:** `80 msgs / 2s` per device (excluding high-frequency `call:translated-audio` and `pong`).

---

## 3. Metrics Unavailable in This Environment (Require Real Browser / Hardware)

The following metrics **cannot** be honestly measured inside this headless `gvisor` container (no Chromium, Lighthouse, physical mic, or second LAN peer):

- Lighthouse scores (Performance, Accessibility, Best Practices, SEO, PWA installability)
- First Contentful Paint (FCP), Largest Contentful Paint (LCP), Interaction to Next Paint (INP), Cumulative Layout Shift (CLS)
- Runtime JS heap / CPU utilization during sustained AudioWorklet + video call
- WebRTC `getStats()` RTT, packet loss %, bitrate kbps, and frame rate over Wi-Fi
- End-to-end Gemini Live voice translation latency (Urdu↔English / French↔Urdu)

Measure these on your Windows PC + phone using Chrome DevTools (`chrome://webrtc-internals` and Lighthouse) once real LAN testing runs.
