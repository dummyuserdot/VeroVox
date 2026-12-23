# VeroVox — Bug Fix Report (Round 1 + Round 2 Verification)

**Date:** 2026-12-21  
All 15 Round 1 fixes were re-inspected directly in the latest source files and confirmed intact. **4 additional subtle bugs / hardening gaps** were caught during Round 2 inspection and fixed cleanly.

---

## 1. Round 1 Fixes — Re-Verified Intact in Current Source

| # | File | Verified Behavior |
| :--- | :--- | :--- |
| 1 | `server.ts` | Security headers (`nosniff`, `Referrer-Policy`, `Permissions-Policy`), `x-powered-by` disabled, `X-Frame-Options` intentionally omitted for iframe compatibility. |
| 2 | `server.ts` | Malformed JSON body returns HTTP `400`; global error handler returns HTTP `500`; `unhandledRejection` logged safely. |
| 3 | `server.ts` | WebSocket upgrade URL parsing wrapped in `try/catch`; invalid URLs destroy socket safely. |
| 4 | `server.ts` | Frame caps enforced (`256 KB` `/ws/translate` audio, `512 KB` `call:translated-audio`, `2 MB` WS `maxPayload`). |
| 5 | `server.ts` | Cross-IP `deviceId` hijack blocked when an active socket is open from a different IP. |
| 6 | `server.ts` | Whitelisted relay payloads for `webrtc:offer`/`answer`/`ice`, `call:transcript` (preserves `isComplete` & `sourceLanguageCode`, forces `speaker: 'remote'`), `call:translated-audio`, `call:interrupted`. |
| 7 | `server.ts` | `/api/voices` uses strict TypeScript predicate filter ensuring string `id`. |
| 8 | `server.ts` | `sessionGen` guard in `/ws/translate` prevents stop-during-connect race leaks. |
| 9 | `vite.config.ts` | `fileURLToPath(import.meta.url)` replaces `__dirname`; `devOptions.enabled` gated behind `VITE_SW_DEV === 'true'`; `pcm-processor.js` precached. |
| 10 | `src/hooks/useLiveTranslator.ts` | `runIdRef` stop-during-permission guard, `appendSmartSpacing` sentence boundary check, `createAudioContextSafe()`, single `outputAnalyser.connect(destination)` + node disconnect, `activeTurnEntryRef` outside React state updater, `AudioWorkletNode` with fallback. |
| 11 | `src/hooks/useWebRTCCall.ts` | `mediaAcquirePromiseRef` single-acquire guard, stale `callIdRef !== cid` track teardown, streamless `ontrack` fallback, `AudioContext` fallback + per-chunk disconnect, `iceRestartCountRef` capped at 3. |
| 12 | `src/hooks/useCallSignaling.ts` | `reconnectNow(overrideServerUrl?)` removes 60ms timeout race. |
| 13 | `src/lib/idb.ts` | Cached singleton `dbPromise` resets on `onversionchange`/`onclose`/`onerror`/`onblocked`. |
| 14 | `src/lib/storage.ts` | `clamp()`, `dedupeById()`, `sanitizeSettings()`, runtime guards on `loadPhrases`, `loadGlossary`, `loadLegacySessions`, `loadCachedVoices`, `parseBackupPayload`. |
| 15 | `src/App.tsx` | `React.lazy` + `Suspense` splitting across all 7 views, persistent `remoteAudioElRef.current.srcObject` sync, `aria-current="page"`, mid-call `callTranslator` restart when peer target language/voice changes. |

---

## 2. Round 2 Additional Bugs & Gaps Fixed

| # | Severity | File(s) | Issue & Fix |
| :--- | :--- | :--- | :--- |
| 16 | **High (Privacy / UX)** | `src/components/TranslateView.tsx`, `src/App.tsx` | When `settings.aiMode === 'local'`, `TranslateView` ignored `aiMode` and still allowed starting `/ws/translate` (silently streaming mic audio to Online Gemini). **Fixed:** Passed `localAiStatus` + `onOpenSettings`, displayed an honest notice banner, and disabled cloud Start in Local AI Mode. |
| 17 | **Medium (Race)** | `src/hooks/useCallSignaling.ts` | Inside `reconnectNow()`, closing the previous socket left its `onclose`/`onerror` handlers attached; if fired asynchronously after the new socket started, it could reset `status` to `'disconnected'` and schedule a duplicate reconnect timer. **Fixed:** Added `if (wsRef.current !== ws) return;` in both handlers and detached old socket listeners before closing. |
| 18 | **Medium (Security)** | `server.ts` | (a) `normalizeClientIp()` trusted `X-Forwarded-For` unconditionally even on direct LAN connections (allowing header spoofing against the cross-IP `deviceId` hijack guard). **Fixed:** Only trust `X-Forwarded-For` when `TRUST_PROXY=true` or the peer IP is loopback. (b) Relayed `call:translated-audio`, `call:transcript`, and `call:interrupted` did not require `call.state === 'active'`. **Fixed:** Added strict `call.state === 'active'` guard (and `active \|\| ringing` for `webrtc:*`). (c) `probeLocalEndpoint()` treated any status `< 500` (including `404`) as reachable. **Fixed:** Require HTTP `2xx` and honor JSON `ready`/`ok` booleans; added `LOCAL_AI_URL` fallback. |
| 19 | **Low (WebRTC / Validation)** | `src/hooks/useWebRTCCall.ts`, `src/lib/storage.ts` | (a) `screenTrack.onended` only called `sender.replaceTrack(camTrack)` when `camTrack` was truthy, leaving a dead track on audio-only calls stopped via browser UI. **Fixed:** Pass `camTrack ?? null` unconditionally. (b) `sanitizeSettings()` accepted any `deviceId` of length ≥ 8 instead of matching `server.ts`'s `/^[a-zA-Z0-9_-]{8,64}$/`. **Fixed:** Aligned client regex with server. |
| 20 | **Gap Closed (TLS)** | `server.ts`, `.env.example`, `scripts/https/*` | Added optional native Node.js HTTPS (`SSL_CERT_PATH` / `SSL_KEY_PATH`), fail-fast on half-config, `protocol`/`tlsEnabled` fields in `/api/health` and `/api/network/info`, and Windows/Unix `mkcert` + Caddy + CA trust docs. |
