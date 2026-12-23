"""
Downloads open-source local AI models for VeroVox's optional companion server.
Requires internet access ONCE during setup; afterwards inference runs fully offline.

Examples:
  python download_models.py --whisper base --argos en:ur ur:en en:fr fr:en
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

MODELS_DIR = Path(__file__).parent / "models"


def download_whisper(model_size: str) -> None:
    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print("faster-whisper is not installed. Run pip install -r requirements.txt first.")
        return

    target = MODELS_DIR / "whisper" / model_size
    target.mkdir(parents=True, exist_ok=True)
    print(f"Downloading faster-whisper model '{model_size}' into {target}...")
    WhisperModel(model_size, device="cpu", compute_type="int8", download_root=str(target))
    print(f"Whisper model '{model_size}' ready.")


def download_argos_pairs(pairs: list[str]) -> None:
    try:
        import argostranslate.package
    except ImportError:
        print("argostranslate is not installed. Run pip install -r requirements.txt first.")
        return

    print("Updating Argos Translate package index...")
    argostranslate.package.update_package_index()
    available = argostranslate.package.get_available_packages()

    for pair in pairs:
        if ":" not in pair:
            print(f"Skipping invalid pair '{pair}' (expected format src:dst, e.g. en:ur).")
            continue
        src, dst = [p.strip().lower() for p in pair.split(":", 1)]
        match = next((p for p in available if p.from_code == src and p.to_code == dst), None)
        if not match:
            print(f"No official Argos package found for {src}->{dst}.")
            continue
        print(f"Downloading and installing Argos model {src}->{dst}...")
        argostranslate.package.install_from_path(match.download())
        print(f"Installed {src}->{dst}.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Download local open-source models for VeroVox.")
    parser.add_argument("--whisper", default="base", help="Whisper size: tiny, base, small, medium, large-v3")
    parser.add_argument(
        "--argos",
        nargs="*",
        default=[],
        help="Language pairs in src:dst format, e.g. en:ur ur:en en:fr fr:en",
    )
    parser.add_argument("--skip-whisper", action="store_true")
    args = parser.parse_args()

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    (MODELS_DIR / "piper").mkdir(parents=True, exist_ok=True)

    if not args.skip_whisper:
        download_whisper(args.whisper)
    if args.argos:
        download_argos_pairs(args.argos)

    print("")
    print(f"Piper TTS voices directory: {MODELS_DIR / 'piper'}")
    print("Place downloaded Piper .onnx + .onnx.json voice files there from:")
    print("  https://github.com/rhasspy/piper/blob/master/VOICES.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
