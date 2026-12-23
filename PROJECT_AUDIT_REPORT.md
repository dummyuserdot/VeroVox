# VeroVox — Project Audit Report (Round 2: Final Readiness Verification)

**Date:** 2026-12-21  
**Verdict:** **Code-ready for local LAN testing — NOT yet marked production-ready.**  
Physical two-device LAN calls, Windows/Android/iOS HTTPS certificate trust, live microphone Urdu↔English / French↔Urdu Gemini translation, and Lighthouse/browser runtime profiling require real hardware and could not run in this single-container Linux environment.

---

## 1. Test Environment

| Property | Value |
| :--- | :--- |
| OS / Kernel | Linux (`4.19.0-gvisor`, `x86_64`) |
| Runtimes | Node.js `v22.24.0`, Bun `1.4.5` |
| Available Tools | `openssl`, `python3`, `bash`, `curl`, `tsx`, `vite` (`8.4.5`) |
| Unavailable Tools | Chromium / Chrome, Playwright, Lighthouse, `mkcert`, Caddy, second LAN device, physical mic/camera, local GPU / Whisper / Piper models |

---

## 2. Task-by-Task Status

| Task | Scope | Status |
| :--- | :--- | :--- |
| **Task 1** | Verify 15 previously fixed issues directly in current source code | **DONE** — all 15 confirmed intact; 4 additional subtle gaps discovered and fixed (see `BUG_FIX_REPORT.md`). |
| **Task 2** | Real two-device LAN testing | **BLOCKED (hardware)** — server signaling lifecycle, busy/reject/cancel, disconnect cleanup, and whitelist relay verified via automated multi-client WebSocket tests; physical Wi-Fi peer calls & WebRTC media tracks require 2 devices. |
| **Task 3** | Native HTTPS & local CA trust setup | **IMPLEMENTED & TLS-TESTED (localhost)** — optional native HTTPS added to `server.ts` (`SSL_CERT_PATH` / `SSL_KEY_PATH`) plus `scripts/https/` (`setup-https-windows.ps1`, `setup-https-unix.sh`, `Caddyfile.lan`, `README.md`). Verified HTTPS + WSS startup with ephemeral `openssl` cert on port `3099`. Trust installation on Windows/Android/iOS remains untested on real devices. |
| **Task 4** | Live bidirectional AI translation verification | **BLOCKED (hardware)** — no microphone/speakers in container; code paths verified (`useLiveTranslator`, `server.ts` `/ws/translate`, `call:transcript` / `call:translated-audio` / `call:interrupted` relay). Actual Urdu↔English and French↔Urdu audio tests require physical hardware. |
| **Task 5** | Optional offline Local AI companion | **SCAFFOLDED & PROBE-TESTED** — `/local-ai/` (`server.py` FastAPI wrapping `faster-whisper`, `argostranslate`, `piper-tts`, `webrtcvad`; downloader, installers, `.env.local-ai.example`, README). `/api/local-ai/status` updated to check `2xx` + `ready` boolean and support unified `LOCAL_AI_URL`. `TranslateView` now blocks cloud fallback in Local AI Mode. Live browser audio streaming to `/local-ai/` is **not yet wired**. |
| **Task 6** | Dependency security investigation | **INVESTIGATED (upstream-blocked)** — 3 moderate build-time advisories (`glob@11.1.0`, `minimatch@10.2.6, 5.1.9`) come from `vite-plugin-pwa@2.0.0 > workbox-build@7.4.1`, both currently at latest published versions. No blind overrides added. |
| **Task 7** | Performance verification | **PARTIAL** — Vite production build & bundle metrics measured (0 warnings, `499.71 kB` main chunk / `152.71 kB` gzip). Lighthouse, CPU/RAM, and WebRTC `getStats()` require a real browser + peer device. |
| **Task 8** | Regression & security testing | **DONE (automated)** — build, `tsc --noEmit`, `node --check server.ts`, `py_compile`, `bash -n`, TLS + WSS test, Local AI probe tests (`200 ready:true`, `503`, `200 ready:false`, `404`), 11-step `/ws/signaling` lifecycle/security test, and unit tests all passed. |
| **Task 9** | Update all 7 project reports | **DONE** — all 7 reports updated with Round 2 evidence and remaining blockers. |

---

## 3. Architecture & File Additions (Round 2)

- **Modified:** `server.ts`, `src/types.ts`, `src/lib/storage.ts`, `src/hooks/useCallSignaling.ts`, `src/hooks/useWebRTCCall.ts`, `src/components/TranslateView.tsx`, `src/App.tsx`, `.env.example`, `.gitignore`, `docs/LAN_AND_WINDOWS_SETUP.md`.
- **Added (`scripts/https/`):** `Caddyfile.lan`, `setup-https-windows.ps1`, `setup-https-unix.sh`, `README.md`.
- **Added (`local-ai/`):** `server.py`, `requirements.txt`, `download_models.py`, `install-windows.ps1`, `install-unix.sh`, `.env.local-ai.example`, `README.md`.
