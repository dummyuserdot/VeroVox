# VeroVox — Remaining Issues & Production Readiness Blockers

**Date:** 2026-12-21  
**Overall Verdict:** **NOT yet marked production-ready.** All automatable code, signaling, TLS-startup, and local-AI-probe checks pass; the items below require physical devices, real audio hardware, upstream npm releases, or future feature wiring.

---

## 1. Release Blockers (Must Complete on Real Hardware Before Production Sign-Off)

| ID | Area | What Remains | How to Complete |
| :--- | :--- | :--- | :--- |
| **BLK-1** | **Multi-Device LAN Calling** | Two-device Wi-Fi test of discovery, audio/video WebRTC media tracks, mute, camera toggle/switch, screen share, reconnection after Wi-Fi toggle, and `chrome://webrtc-internals` stats. | Run VeroVox on your Windows PC + a phone/second laptop following `docs/LAN_AND_WINDOWS_SETUP.md`. |
| **BLK-2** | **LAN HTTPS Certificate Trust** | Verify `mkcert` CA trust and zero-warning `getUserMedia()` mic/camera access on Windows, Android, and iOS. | Run `scripts/https/setup-https-windows.ps1` (or `setup-https-unix.sh`), install `certs/verovox-rootCA.crt` per `scripts/https/README.md`, set `SSL_CERT_PATH`/`SSL_KEY_PATH`. |
| **BLK-3** | **Real Audio Bidirectional AI Translation** | Live mic/speaker tests for Urdu↔English and French↔Urdu, male/female/mirror voices, interruption handling, transcript sync, and mid-call language switching. | Test live calls in Online AI Mode with `GEMINI_API_KEY` set on both devices. |

---

## 2. Known Non-Blocking Gaps / Upstream Limitations

| ID | Area | Status & Details |
| :--- | :--- | :--- |
| **GAP-1** | **Browser Streaming to Local AI Companion** | `/local-ai/` (`server.py` with `faster-whisper`, `argostranslate`, `piper-tts`) and honest `/api/local-ai/status` probing are implemented, and `TranslateView` now blocks accidental cloud fallback in Local AI Mode. However, real-time browser microphone WebSocket streaming is currently wired to Gemini Live (`/ws/translate`) only — a WebSocket-to-`/asr`+`/translate`+`/tts` bridge is not yet built. |
| **GAP-2** | **3 Moderate Build-Time Advisories** | `glob@11.1.0` and `minimatch@10.2.6, 5.1.9` under `vite-plugin-pwa@2.0.0 > workbox-build@7.4.1` (both latest published versions). Build-time only; never executed by Express or bundled to clients. Re-audit when `workbox-build` upgrades `glob` to `>=13.0.7`. |
| **GAP-3** | **Browser Profiling & Responsive Screenshots** | Lighthouse scores, FCP/LCP/INP/CLS, sustained call CPU/RAM, and visual checks at `360px`–`1440px` could not run without Chromium/Playwright. |
| **GAP-4** | **No LAN Auth / No TURN Relay** | By design for trusted home/office Wi-Fi LANs (`iceServers: []`, optional public STUN toggle). Adding user login/pairing PINs and TURN would be needed before untrusted or cross-network deployment. |
| **GAP-5** | **Local AI Model Availability** | `local-ai/server.py` has been syntax-checked only; installing `faster-whisper`, `argostranslate`, and `piper-tts` plus downloading Urdu/English/French models must run on the target PC with sufficient RAM/disk (see `local-ai/README.md`). |
