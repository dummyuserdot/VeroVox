# VeroVox — Security Audit Report (Round 2)

**Date:** 2026-12-21  
**Scope:** `server.ts`, WebSocket signaling/relay, TLS configuration, `local-ai/server.py`, client storage/validation, and `bun audit` dependency graph.

---

## 1. Security Controls Implemented & Verified

| Control | Implementation | Verification |
| :--- | :--- | :--- |
| Secret Isolation | `GEMINI_API_KEY` stays server-side only in `server.ts`; no client key UI or `VITE_` secret exposure. | Static inspection + `/api/health` returns boolean `hasApiKey` only. |
| HTTP Headers | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: microphone=(self), camera=(self)`, `x-powered-by` disabled. `X-Frame-Options` intentionally omitted for preview iframe compatibility. | Verified via `curl -D -` on port `3000`. |
| Input & Payload Validation | `express.json({ limit: '256kb' })`, HTTP `400` on malformed JSON, `MAX_WS_MESSAGE_BYTES = 2 MB`, `/ws/translate` audio cap `256 KB`, `call:translated-audio` cap `512 KB`, strict `sanitizeText`/`sanitizeLang`/`sanitizeDeviceId` regexes (now aligned in `src/lib/storage.ts`). | Verified malformed JSON `400` + unit tests. |
| Signaling Auth & Anti-Spoofing | 24-byte random `sessionToken` verified on every post-register frame; cross-IP active `deviceId` hijack blocked; `X-Forwarded-For` now trusted **only** when `TRUST_PROXY=true` or peer is loopback (`127.0.0.1` / `::1`). | Verified spoofed token rejected. |
| Active-Call Relay Guard & Whitelisting | `call:translated-audio`, `call:transcript`, and `call:interrupted` require `call.state === 'active'`; `webrtc:*` requires `active \|\| ringing`; relay payloads explicitly constructed (extra fields stripped, `speaker` forced to `'remote'`). | Verified pre-accept audio dropped, `evilField` stripped, `speaker='remote'` forced. |
| Rate Limiting | `80 msgs / 2s` per registered device (excluding `call:translated-audio` and `pong`). | Verified triggered at 90 rapid `device:update` messages. |
| Optional Native TLS | `SSL_CERT_PATH` + `SSL_KEY_PATH` enable `https.createServer` + `wss://`; half-configured env fails fast (exit code `1`). `certs/` added to `.gitignore`. | Verified fail-fast + HTTPS/WSS handshake on ephemeral port `3099` with temp `openssl` cert (cleaned up after test). |
| Local AI Hardening | `local-ai/server.py` defaults to `127.0.0.1`, validates base64 & 10 MB cap on `/asr`, strips directory traversal via `Path(req.voice_model).name` on `/tts`, and uses argument array `subprocess.run([...])` (no shell). | Syntax compiled + probe tested. |

---

## 2. Dependency Audit (`bun audit` — Build-Time Only)

Latest `bun audit` output reports **3 moderate** build-time advisories:

| Package | Advisory | Dependency Path |
| :--- | :--- | :--- |
| `glob@11.1.0` | `GHSA-3g3m-2fjr-6pw4` (`>=9.0.0 <13.0.7`) | `vite-plugin-pwa@2.0.0 > workbox-build@7.4.1 > glob` |
| `minimatch@10.2.6, 5.1.9` | `GHSA-g3hv-75wg-m249` (`>=7.0.0 <11.0.1`) | `vite-plugin-pwa@2.0.0 > workbox-build@7.4.1 > glob > minimatch` |
| `minimatch@10.2.6, 5.1.9` | `GHSA-c859-jr93-m5j4` (`>=7.4.0 <=11.0.7`) | `vite-plugin-pwa@2.0.0 > workbox-build@7.4.1 > glob > minimatch` |

**Upstream investigation result:**
- Latest published `vite-plugin-pwa` is **`2.0.0`**.
- Latest published `workbox-build` is **`7.4.1`** (still declares `glob: '^11.0.1'`).
- These packages run **only at Vite build time** to generate the Workbox service worker — they are never imported by `server.ts` at runtime or bundled into client browser code.
- **No blind `overrides` were added** because forcing `glob@13` / `minimatch@11` across major versions risks breaking `workbox-build@7.4.1`. Re-check when `workbox-build` ships a release upgrading `glob` to `>=13.0.7`.

---

## 3. Residual Security Limitations to Address Before Public/Enterprise Use

- **No user authentication on LAN signaling:** Any device that can reach port `3000` can register and call online devices (appropriate only for trusted private home/office Wi-Fi).
- **Plain HTTP/WS unless TLS is configured:** Enable `SSL_CERT_PATH`/`SSL_KEY_PATH` (or Caddy HTTPS) on shared Wi-Fi networks so signaling tokens and transcripts are encrypted in transit.
- **No TURN server:** Calls work LAN-direct (`iceServers: []`) with optional public STUN toggle; symmetric NAT / cross-VLAN calls are outside scope.
