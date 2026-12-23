"""
VeroVox Optional Local AI Companion Server (FastAPI)

Provides optional, 100% open-source, self-hosted endpoints for:
  - VAD:       webrtcvad (BSD-3) — optional
  - ASR:       faster-whisper (MIT)
  - Translate: Argos Translate (MIT)
  - TTS:       Piper TTS (MIT)

Honesty guarantee:
  - Never fabricates or mocks translations, transcripts, or audio.
  - /health/<stage> returns HTTP 200 {"ready": true} ONLY when the real library
    and model files are actually available; otherwise HTTP 503 {"ready": false}.
  - Inference endpoints return HTTP 503 with an actionable JSON error if a
    stage is not installed or its model has not been downloaded yet.
"""

from __future__ import annotations

import base64
import io
import os
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

HOST = os.getenv("LOCAL_AI_HOST", "127.0.0.1")
PORT = int(os.getenv("LOCAL_AI_PORT", "8090"))
WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL", "base")
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cpu")
WHISPER_COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
MODELS_DIR = Path(os.getenv("LOCAL_AI_MODELS_DIR", str(Path(__file__).parent / "models")))
PIPER_BIN = os.getenv("PIPER_BIN", shutil.which("piper") or "")
PIPER_DEFAULT_VOICE = os.getenv("PIPER_DEFAULT_VOICE", "")

app = FastAPI(
    title="VeroVox Local AI Companion",
    version="1.0.0",
    description="Optional open-source local speech pipeline (faster-whisper + Argos Translate + Piper TTS).",
)

_whisper_model: Any = None
_whisper_error: str | None = None


def _check_vad_ready() -> tuple[bool, str]:
    try:
        import webrtcvad  # noqa: F401
        return True, "webrtcvad available"
    except Exception as exc:
        return False, f"webrtcvad not installed ({type(exc).__name__})"


def _check_asr_ready() -> tuple[bool, str]:
    try:
        import faster_whisper  # noqa: F401
    except Exception as exc:
        return False, f"faster-whisper not installed ({type(exc).__name__})"

    # Check either local cached directory or previously loaded model
    if _whisper_model is not None:
        return True, f"faster-whisper loaded ({WHISPER_MODEL_SIZE})"

    local_model_dir = MODELS_DIR / "whisper" / WHISPER_MODEL_SIZE
    hf_cache = Path.home() / ".cache" / "huggingface" / "hub"
    has_local = local_model_dir.exists()
    has_hf = hf_cache.exists() and any(
        f"whisper-{WHISPER_MODEL_SIZE}" in p.name.lower() for p in hf_cache.iterdir()
    )
    if has_local or has_hf:
        return True, f"faster-whisper model present ({WHISPER_MODEL_SIZE})"
    return False, (
        f"faster-whisper installed, but model '{WHISPER_MODEL_SIZE}' is not downloaded yet. "
        "Run download_models.py first."
    )


def _check_translate_ready() -> tuple[bool, str]:
    try:
        import argostranslate.package
        installed = argostranslate.package.get_installed_packages()
    except Exception as exc:
        return False, f"argostranslate not installed ({type(exc).__name__})"

    if installed:
        pairs = [f"{p.from_code}->{p.to_code}" for p in installed[:8]]
        return True, f"{len(installed)} Argos language pair(s) installed: {', '.join(pairs)}"
    return False, "argostranslate installed, but no language pairs are downloaded yet. Run download_models.py."


def _resolve_piper_voice(voice_path: str | None = None) -> Path | None:
    if voice_path:
        candidate = Path(voice_path)
        if candidate.exists() and candidate.suffix == ".onnx":
            return candidate
    if PIPER_DEFAULT_VOICE:
        candidate = Path(PIPER_DEFAULT_VOICE)
        if candidate.exists() and candidate.suffix == ".onnx":
            return candidate
    piper_dir = MODELS_DIR / "piper"
    if piper_dir.exists():
        matches = sorted(piper_dir.glob("*.onnx"))
        if matches:
            return matches[0]
    return None


def _check_tts_ready() -> tuple[bool, str]:
    if not PIPER_BIN:
        return False, "piper binary not installed or not on PATH (set PIPER_BIN in .env)"
    voice = _resolve_piper_voice()
    if voice is None:
        return False, f"piper binary found, but no .onnx voice model found in {MODELS_DIR / 'piper'}"
    return True, f"piper ready with voice {voice.name}"


def _stage_response(stage: str, ready: bool, detail: str) -> JSONResponse:
    return JSONResponse(
        status_code=200 if ready else 503,
        content={"stage": stage, "ready": ready, "detail": detail},
    )


@app.get("/health")
def health() -> JSONResponse:
    vad_ok, vad_detail = _check_vad_ready()
    asr_ok, asr_detail = _check_asr_ready()
    tr_ok, tr_detail = _check_translate_ready()
    tts_ok, tts_detail = _check_tts_ready()
    overall = asr_ok and tr_ok and tts_ok
    return JSONResponse(
        status_code=200 if overall else 503,
        content={
            "ready": overall,
            "stages": {
                "vad": {"ready": vad_ok, "detail": vad_detail},
                "asr": {"ready": asr_ok, "detail": asr_detail},
                "translate": {"ready": tr_ok, "detail": tr_detail},
                "tts": {"ready": tts_ok, "detail": tts_detail},
            },
        },
    )


@app.get("/health/vad")
def health_vad() -> JSONResponse:
    ok, detail = _check_vad_ready()
    return _stage_response("vad", ok, detail)


@app.get("/health/asr")
def health_asr() -> JSONResponse:
    ok, detail = _check_asr_ready()
    return _stage_response("asr", ok, detail)


@app.get("/health/translate")
def health_translate() -> JSONResponse:
    ok, detail = _check_translate_ready()
    return _stage_response("translate", ok, detail)


@app.get("/health/tts")
def health_tts() -> JSONResponse:
    ok, detail = _check_tts_ready()
    return _stage_response("tts", ok, detail)


class AsrRequest(BaseModel):
    audio_base64: str = Field(..., description="Base64-encoded PCM16 mono 16kHz audio or WAV bytes")
    sample_rate: int = Field(16000, ge=8000, le=48000)
    language: str | None = Field(None, description="Optional ISO-639-1 hint (e.g. 'ur', 'en', 'fr')")
    is_wav: bool = Field(False, description="True if payload is a complete WAV container")


class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    source_lang: str = Field(..., min_length=2, max_length=12)
    target_lang: str = Field(..., min_length=2, max_length=12)


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    voice_model: str | None = Field(None, description="Optional filename inside models/piper/")


def _get_whisper_model() -> Any:
    global _whisper_model, _whisper_error
    if _whisper_model is not None:
        return _whisper_model
    ok, detail = _check_asr_ready()
    if not ok:
        raise HTTPException(status_code=503, detail=detail)
    try:
        from faster_whisper import WhisperModel
        local_model_dir = MODELS_DIR / "whisper" / WHISPER_MODEL_SIZE
        model_ref = str(local_model_dir) if local_model_dir.exists() else WHISPER_MODEL_SIZE
        _whisper_model = WhisperModel(
            model_ref,
            device=WHISPER_DEVICE,
            compute_type=WHISPER_COMPUTE_TYPE,
        )
        return _whisper_model
    except Exception as exc:
        _whisper_error = str(exc)
        raise HTTPException(status_code=503, detail=f"Failed to load faster-whisper: {_whisper_error}")


@app.post("/asr")
def transcribe(req: AsrRequest) -> dict[str, Any]:
    model = _get_whisper_model()
    try:
        raw_bytes = base64.b64decode(req.audio_base64, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 audio payload.")

    if len(raw_bytes) == 0 or len(raw_bytes) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Audio payload must be between 1 byte and 10 MB.")

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=True) as tmp:
        if req.is_wav:
            tmp.write(raw_bytes)
        else:
            with wave.open(tmp, "wb") as wav_out:
                wav_out.setnchannels(1)
                wav_out.setsampwidth(2)
                wav_out.setframerate(req.sample_rate)
                wav_out.writeframes(raw_bytes)
        tmp.flush()

        segments, info = model.transcribe(
            tmp.name,
            language=req.language or None,
            vad_filter=True,
        )
        text = " ".join(seg.text.strip() for seg in segments if seg.text.strip())
        return {
            "text": text,
            "language": info.language,
            "language_probability": round(float(info.language_probability), 4),
        }


@app.post("/translate")
def translate(req: TranslateRequest) -> dict[str, Any]:
    ok, detail = _check_translate_ready()
    if not ok:
        raise HTTPException(status_code=503, detail=detail)
    import argostranslate.translate

    src = req.source_lang.split("-")[0].lower()
    dst = req.target_lang.split("-")[0].lower()
    if src == dst:
        return {"translated_text": req.text, "source_lang": src, "target_lang": dst}

    installed_langs = argostranslate.translate.get_installed_languages()
    src_lang = next((l for l in installed_langs if l.code == src), None)
    dst_lang = next((l for l in installed_langs if l.code == dst), None)
    if not src_lang or not dst_lang:
        raise HTTPException(
            status_code=503,
            detail=f"Argos language pair {src}->{dst} is not installed locally. Run download_models.py.",
        )

    translation = src_lang.get_translation(dst_lang)
    if translation is None:
        raise HTTPException(
            status_code=503,
            detail=f"No direct or pivot translation model installed for {src}->{dst}.",
        )
    translated = translation.translate(req.text)
    return {"translated_text": translated, "source_lang": src, "target_lang": dst}


@app.post("/tts")
def synthesize(req: TtsRequest) -> dict[str, Any]:
    ok, detail = _check_tts_ready()
    if not ok:
        raise HTTPException(status_code=503, detail=detail)

    requested_voice: Path | None = None
    if req.voice_model:
        # Prevent path traversal by allowing basename only inside MODELS_DIR/piper
        safe_name = Path(req.voice_model).name
        candidate = MODELS_DIR / "piper" / safe_name
        if not candidate.exists():
            raise HTTPException(status_code=404, detail=f"Voice model '{safe_name}' not found.")
        requested_voice = candidate

    voice = _resolve_piper_voice(str(requested_voice) if requested_voice else None)
    if voice is None:
        raise HTTPException(status_code=503, detail="No Piper .onnx voice model available.")

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=True) as wav_file:
        proc = subprocess.run(
            [PIPER_BIN, "--model", str(voice), "--output_file", wav_file.name],
            input=req.text.encode("utf-8"),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=30,
            check=False,
        )
        if proc.returncode != 0:
            raise HTTPException(
                status_code=500,
                detail=f"Piper synthesis failed: {proc.stderr.decode('utf-8', errors='replace').strip()[:200]}",
            )
        wav_bytes = Path(wav_file.name).read_bytes()
        with wave.open(io.BytesIO(wav_bytes), "rb") as w:
            sample_rate = w.getframerate()

    return {
        "audio_wav_base64": base64.b64encode(wav_bytes).decode("ascii"),
        "sample_rate": sample_rate,
        "voice": voice.name,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host=HOST, port=PORT)
