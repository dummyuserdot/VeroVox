# VeroVox — LAN Setup, Windows Guide & Local AI Architecture

## 1. Architecture Summary

```
[ Browser / PWA Device A ]                [ Browser / PWA Device B ]
  - React 19 + Vite 8 + Tailwind v4         - React 19 + Vite 8 + Tailwind v4
  - AudioWorklet 16kHz PCM Capture          - AudioWorklet 16kHz PCM Capture
  - WebRTC P2P Audio/Video (LAN-first)      - WebRTC P2P Audio/Video (LAN-first)
  - IndexedDB (history) + localStorage      - IndexedDB (history) + localStorage
         |            ^                            |            ^
         | WebRTC P2P | (direct LAN media)         |            |
         +------------+----------------------------+            |
         |                                                      |
         v /ws/signaling (device registry, offers/ICE, relay)   v
  +-------------------------------------------------------------------+
  | VeroVox Node.js + Express Server (server.ts, port 3000)           |
  | - /api/network/info     (OS IPv4 interfaces & optional UDP status)|
  | - /api/local-ai/status  (honest probe of local AI endpoints)      |
  | - /api/voices           (prebuilt voice catalog + 10m cache)      |
  | - /ws/signaling         (authenticated device registry & calls)   |
  | - /ws/translate         (Gemini Live v1beta speech translation)   |
  | - Optional UDP multicast beacon (ENABLE_UDP_DISCOVERY=true)       |
  +-------------------------------------------------------------------+
```

## 2. Updated Folder Structure

```
server.ts                           Express + signaling + LAN discovery + Gemini Live bridge
public/pcm-processor.js             AudioWorkletProcessor (off-main-thread mic capture)
public/icon.svg, pwa-*.png          PWA icons (192, 512, maskable 512, apple-touch 180)
src/types.ts                        Shared TypeScript contracts
src/data/languages.ts               40-language registry + RTL metadata + speech locales
src/data/seedPhrases.ts             Pre-seeded offline phrasebook
src/lib/idb.ts                      IndexedDB wrapper for call history & transcripts
src/lib/storage.ts                  localStorage preferences, deviceId, cached voices, backup
src/lib/voices.ts                   Male/Female/Natural/Mirror/Preset voice resolver & preview
src/hooks/useMediaDevices.ts        Microphone, camera, and speaker enumeration
src/hooks/useCallSignaling.ts       Authenticated LAN signaling & device presence
src/hooks/useWebRTCCall.ts          P2P audio/video, screen share, stats, recording, playback
src/hooks/useLiveTranslator.ts      AudioWorklet + Gemini Live + bidirectional call relay
src/components/DashboardView.tsx    Device identity, IP, readiness, devices, recent activity
src/components/DevicesView.tsx      LAN discovery cards, editable name, manual IP fallback
src/components/CallView.tsx         Audio/Video meeting screen, RTL transcript, call controls
src/components/CallModal.tsx        Global incoming/outgoing call notification modal
src/components/TranslateView.tsx    Solo live speech-to-speech translator
src/components/PhrasebookView.tsx   Offline phrasebook CRUD + SpeechSynthesis playback
src/components/HistoryView.tsx      IndexedDB call/solo history, rename, filter, TXT/JSON export
src/components/SettingsView.tsx     AI mode, voices, A/V devices, glossary, storage & backup
```

## 3. Windows LAN Quick Start

1. Install **Node.js 22.x LTS** (required for `npm start` running `node server.ts`).
2. Install dependencies:
   ```powershell
   npm install
   ```
3. Copy `.env.example` to `.env`:
   ```powershell
   copy .env.example .env
   ```
4. Set `ENABLE_UDP_DISCOVERY=true` in `.env` if you want optional LAN multicast server discovery.
5. Start the development server:
   ```powershell
   npm run dev
   ```
   Or build and run production:
   ```powershell
   npm run build
   npm start
   ```
6. Find the printed LAN URL (e.g. `http://192.168.1.42:3000`).
7. Allow TCP port `3000` (and UDP `41234` if multicast is enabled) through **Windows Defender Firewall** on your Private network:
   ```powershell
   netsh advfirewall firewall add rule name="VeroVox LAN" dir=in action=allow protocol=TCP localport=3000 profile=private
   ```
8. Open that LAN URL on phones, tablets, or laptops connected to the same Wi-Fi/LAN.

## 4. Important Browser Security Requirement (Mic & Camera on LAN)

Modern browsers (Chrome, Edge, Safari) only allow `navigator.mediaDevices.getUserMedia` (microphone & camera) on **secure origins**:
- `http://localhost:3000` or `http://127.0.0.1:3000` works directly.
- Opening `http://192.168.x.x:3000` on another phone or PC over plain HTTP will block camera/microphone access unless you either:
  1. **Native Node.js HTTPS (Recommended):** Run `scripts/https/setup-https-windows.ps1` or `scripts/https/setup-https-unix.sh`, install `certs/verovox-rootCA.crt` on client devices, and set `SSL_CERT_PATH` and `SSL_KEY_PATH` in `.env` (full Windows/Android/iOS steps in `scripts/https/README.md`).
  2. **Optional Caddy reverse proxy:** Edit and run `scripts/https/Caddyfile.lan` to terminate TLS on port `3443`.
  3. For temporary testing on desktop Chrome/Edge only, add the LAN origin to `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.

## 5. Local AI Companion Model Guide (Offline Mode)

VeroVox never fakes offline AI results and never stores large models in `localStorage`. An optional self-hosted FastAPI companion server is provided in `local-ai/` (see `local-ai/README.md` for hardware tiers, licenses, and model download scripts).

Set `LOCAL_AI_URL=http://127.0.0.1:8090` in `.env` to probe all stages automatically, or override individual stages:

| Stage | Env Variable | Recommended Open-Source Options | License |
| :--- | :--- | :--- | :--- |
| VAD | `LOCAL_VAD_URL` | `webrtcvad`, Silero VAD | BSD-3 / MIT |
| Speech-to-Text | `LOCAL_ASR_URL` | `faster-whisper`, `whisper.cpp` | MIT |
| Translation | `LOCAL_TRANSLATE_URL` | Argos Translate, M2M100, NLLB-200 | MIT / MIT / CC-BY-NC 4.0 (non-commercial) |
| Text-to-Speech | `LOCAL_TTS_URL` | Piper TTS, Coqui-compatible TTS | MIT / check specific model card |

`/api/local-ai/status` only marks a stage reachable when it returns HTTP `2xx` (and `{"ready": true}` for JSON responses). When these endpoints are not configured or models are missing, Local AI Mode honestly reports **"Not running yet"** and `TranslateView` blocks cloud fallback while LAN WebRTC audio/video calling, Phrasebook, History, and browser `speechSynthesis` remain available locally.

## 6. Security & Privacy Notes

- **API keys stay server-side only** (`process.env.GEMINI_API_KEY`); no key is sent to the browser.
- **Per-connection signaling tokens** are generated in memory on registration and verified on every call/relay packet.
- **Input validation & rate limiting** protect `/ws/signaling` against malformed JSON, spoofed IDs, oversized frames, and message floods.
- **LAN-first WebRTC:** `iceServers` defaults to `[]` so peers negotiate directly on the local network unless the user explicitly enables public STUN fallback.
- **Optional consented recording:** Call recording is off by default and only downloads locally to the user's device when manually clicked.
- **Online AI transparency:** When Online AI Mode is active, microphone audio for live translation passes through the server to Gemini Live; this is clearly labeled in the UI.
- **Note on LAN encryption:** WebRTC encrypts media via DTLS-SRTP; however, plain `http://` / `ws://` signaling between browsers and your local server is unencrypted on the LAN unless wrapped in local HTTPS/WSS.

## 7. Real-Device Verification Checklist

- [ ] Start server on Windows PC and open on Device A (`localhost`) and Device B (same Wi-Fi, via HTTPS proxy).
- [ ] Verify Device A & B appear in **Devices** with unique IDs, IPs, and online status.
- [ ] Edit device name on Device A and verify it updates live on Device B.
- [ ] Place an **Audio Call** A → B, accept, test mute/unmute, speaker volume, and end call.
- [ ] Place a **Video Call** A → B, toggle camera, switch front/rear camera, screen share, PiP/fullscreen.
- [ ] Verify bidirectional live translation (e.g., Urdu ↔ English / French ↔ Urdu) with Male/Female/Mirror voices.
- [ ] Switch receiving language mid-call and verify the remote speaker's translator updates automatically.
- [ ] Disconnect Wi-Fi temporarily and verify offline banner, Phrasebook playback, History review, and reconnection.
- [ ] Export and re-import JSON backup in **Settings**.
