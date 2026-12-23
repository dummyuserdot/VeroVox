#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3.10+ is required."
  exit 1
fi

if [[ ! -d ".venv" ]]; then
  python3 -m venv .venv
fi

.venv/bin/python -m pip install --upgrade pip
.venv/bin/pip install -r requirements.txt

echo ""
echo "Local AI environment installed."
echo "Next steps:"
echo "  1. Download models once while online:"
echo "     .venv/bin/python download_models.py --whisper base --argos en:fr fr:en en:ur ur:en"
echo "  2. Place Piper .onnx + .onnx.json voice files in local-ai/models/piper/"
echo "  3. Start the companion server:"
echo "     .venv/bin/python server.py"
echo "  4. In VeroVox's root .env file, set:"
echo "     LOCAL_AI_URL=http://127.0.0.1:8090"
