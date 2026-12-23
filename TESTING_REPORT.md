# VeroVox — Testing Report (Round 2: Final Verification)

**Date:** 2026-12-21  
**Environment:** Linux (`4.19.0-gvisor`, `x86_64`), Node.js `v22.24.0`, Bun `1.4.5`, Vite `v8.4.5`.

---

## 1. Automated Checks Executed & Results

| Test Suite / Command | Result | Exact Evidence |
| :--- | :---: | :--- |
| `compile_applet` | **PASS** | `Build succeeded - the applet is compiled` |
| `lint_applet` (`tsc --noEmit`) | **PASS** | Exit code `0`, 0 errors |
| `npm run build` | **PASS** | `vite v8.4.5`, `813ms`, 0 warnings, main chunk `499.71 kB` (gzip `152.71 kB`), PWA `35 entries (698.89 KiB)` |
| `node --check server.ts` | **PASS** | Native Node 22 erasable TS syntax check OK |
| `python3 -m py_compile local-ai/server.py local-ai/download_models.py` | **PASS** | Python syntax OK |
| `bash -n scripts/https/setup-https-unix.sh local-ai/install-unix.sh` | **PASS** | Shell syntax OK |
| HTTP headers & `/api/health` (`:3000`) | **PASS** | `200 OK`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `protocol: "http"`, `tlsEnabled: false`, `hasApiKey: true` |
| `/api/local-ai/status` unconfigured (`:3000`) | **PASS** | `localAiReady: false`, all 4 stages `configured: false, reachable: false` |
| Malformed JSON POST body (`:3000`) | **PASS** | HTTP `400`, `{"error":"Invalid JSON request body."}` |
| TLS half-config fail-fast (`:3096`) | **PASS** | Setting only `SSL_CERT_PATH` without `SSL_KEY_PATH` exited non-zero (`1`) |
| Native HTTPS `/api/health` (`:3099`, temp `openssl` cert) | **PASS** | `200 OK`, `protocol: "https"`, `tlsEnabled: true` (cert cleaned up) |
| Native WSS `/ws/signaling` register (`:3099`) | **PASS** | Received `registered` over `wss://` TLS socket |
| Local AI probe stub (`:3097` → `:3098`) | **PASS** | `200 {ready:true}` → `true`; `503` → `false`; `200 {ready:false}` → `false`; `404` → `false` |
| `/ws/signaling` spoofed token (`:3000`) | **PASS** | Rejected with `Unauthorized signaling request.` |
| `/ws/signaling` `call:busy` (`:3000`) | **PASS** | Third device calling ringing recipient received `call:busy` |
| `/ws/signaling` pre-accept audio guard (`:3000`) | **PASS** | `call:translated-audio` dropped while `call.state === 'ringing'` |
| `/ws/signaling` `call:reject` & `call:cancel` (`:3000`) | **PASS** | Both cleanly ended call with correct `reason` |
| `/ws/signaling` `webrtc:offer` whitelist (`:3000`) | **PASS** | Extra field `evilField` stripped before relay |
| `/ws/signaling` mid-call `device:update` (`:3000`) | **PASS** | Relayed `call:peer-prefs` (`fr`, `male`) to active peer |
| `/ws/signaling` `call:transcript` (`:3000`) | **PASS** | Preserved `isComplete: true` & `sourceLanguageCode: "ur"`, forced `speaker: "remote"` |
| `/ws/signaling` `call:interrupted` & `call:translated-audio` (`:3000`) | **PASS** | Relayed cleanly while `call.state === 'active'` |
| `/ws/signaling` mid-call disconnect (`:3000`) | **PASS** | Auto-ended call and notified peer with `call:ended` |
| `/ws/signaling` rate limit (`:3000`) | **PASS** | Triggered `Rate limit exceeded.` on 90 rapid `device:update` frames |
| Unit tests (`tsx`) | **PASS** | `storage.ts` (`parseBackupPayload`, invalid `deviceId`, range clamping, dedupe), `languages.ts` (`isRtlLanguage`), `voices.ts` (`resolveEffectiveVoiceName`) |
| `bun audit` | **INFO** | 3 moderate build-time advisories (upstream-blocked; see `SECURITY_AUDIT_REPORT.md`) |

---

## 2. Tests NOT Executed (Hardware / Environment Unavailable)

- Two physical devices connected to the same Wi-Fi LAN (auto-discovery UX, actual WebRTC audio/video media tracks, camera switch, screen share, reconnection after Wi-Fi drop).
- Windows, Android, and iOS CA root certificate installation & `getUserMedia()` prompt verification over LAN `https://`.
- Real microphone/speaker Gemini Live bidirectional translation (Urdu↔English, English↔Urdu, French↔Urdu, Urdu↔French), voice quality (male/female/mirror), interruption latency, and transcript sync.
- Actual Python runtime execution of `faster-whisper`, `argostranslate`, and `piper-tts` inference (packages/models not installed in container).
- Headless browser E2E (Playwright), Lighthouse audits, and real viewport screenshots.
