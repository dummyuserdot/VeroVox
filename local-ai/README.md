# VeroVox Optional Local AI Companion (Offline Speech Pipeline)

This folder provides an **optional, self-hosted, open-source** companion server (`server.py`) for offline speech-to-text, text translation, and text-to-speech. It uses zero paid APIs and never fakes outputs.

> **Current integration status:**
> - `server.ts`'s `/api/local-ai/status` genuinely probes `LOCAL_AI_URL` (`/health/vad`, `/health/asr`, `/health/translate`, `/health/tts`) and reports `localAiReady: true` **only** when ASR, Translation, and TTS all return HTTP 200 with `{"ready": true}`.
> - `TranslateView` respects Local AI Mode and refuses to silently send mic audio to Gemini Live cloud.
> - **Limitation:** Real-time browser microphone streaming inside `TranslateView` and `CallView` is **not yet bridged** to `/asr` + `/translate` + `/tts` (only Gemini Live WebSocket streaming is wired for live speech-to-speech calls). You can call `/asr`, `/translate`, and `/tts` directly via HTTP or wire a future adapter in `server.ts`.

---

## Components & Licenses

| Stage | Package | License |
| :--- | :--- | :--- |
| VAD (optional) | `webrtcvad-wheels` | BSD-3-Clause |
| Speech-to-Text (ASR) | `faster-whisper` | MIT |
| Text Translation | `argostranslate` | MIT |
| Text-to-Speech (TTS) | `piper-tts` | MIT |
| HTTP Server | `fastapi` + `uvicorn` | MIT / BSD-3 |

---

## Hardware Requirements (Realistic Estimates)

| Tier | CPU / GPU | RAM | Disk | Expected Latency (per sentence) |
| :--- | :--- | :--- | :--- | :--- |
| Minimum (`whisper base` + Argos + Piper) | 4-core CPU | 4–8 GB | ~1.5 GB | ~2–5 s |
| Recommended (`whisper small` + Argos + Piper) | 6+ core CPU or NVIDIA GPU (4 GB+ VRAM) | 8–16 GB | ~3 GB | ~0.8–2 s (GPU) / ~3–7 s (CPU) |
| High Accuracy (`whisper medium` / `large-v3`) | NVIDIA GPU (8 GB+ VRAM) | 16 GB+ | ~6–10 GB | ~0.5–1.5 s (GPU) |

> **Language coverage note:** Availability of specific Argos Translate pairs (e.g., Urdu ↔ English) and Piper TTS voices varies by community release. Run `download_models.py` while online to see which exact official pairs are currently available, and check the official [Piper Voices catalog](https://github.com/rhasspy/piper/blob/master/VOICES.md) for `.onnx` voice models.

---

## Setup Instructions

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File local-ai\install-windows.ps1
local-ai\.venv\Scripts\python.exe local-ai\download_models.py --whisper base --argos en:ur ur:en en:fr fr:en
local-ai\.venv\Scripts\python.exe local-ai\server.py
```

### Linux / macOS
```bash
chmod +x local-ai/install-unix.sh
./local-ai/install-unix.sh
local-ai/.venv/bin/python local-ai/download_models.py --whisper base --argos en:ur ur:en en:fr fr:en
local-ai/.venv/bin/python local-ai/server.py
```

Then configure VeroVox's root `.env`:
```env
LOCAL_AI_URL=http://127.0.0.1:8090
```

Restart VeroVox and open **Settings → AI Processing Mode → Local AI** (click Refresh) to inspect per-stage readiness.
