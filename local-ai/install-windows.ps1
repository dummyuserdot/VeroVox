<#
.SYNOPSIS
  Creates a Python virtual environment and installs VeroVox optional Local AI dependencies.
#>
$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $scriptDir

if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
  Write-Host "Python 3.10+ is required. Install from https://www.python.org/downloads/" -ForegroundColor Yellow
  exit 1
}

if (-not (Test-Path ".venv")) {
  python -m venv .venv
}

& ".venv\Scripts\python.exe" -m pip install --upgrade pip
& ".venv\Scripts\pip.exe" install -r requirements.txt

Write-Host ""
Write-Host "Local AI environment installed." -ForegroundColor Green
Write-Host "Next steps:"
Write-Host "  1. Download models once while online:"
Write-Host "     .venv\Scripts\python.exe download_models.py --whisper base --argos en:fr fr:en en:ur ur:en"
Write-Host "  2. Place Piper .onnx + .onnx.json voice files in local-ai\models\piper\"
Write-Host "  3. Start the companion server:"
Write-Host "     .venv\Scripts\python.exe server.py"
Write-Host "  4. In VeroVox's root .env file, set:"
Write-Host "     LOCAL_AI_URL=http://127.0.0.1:8090"
