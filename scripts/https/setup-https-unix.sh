#!/usr/bin/env bash
set -euo pipefail

# Generates locally trusted HTTPS certificates for VeroVox LAN testing using mkcert.
# Usage: ./scripts/https/setup-https-unix.sh [output-dir] [extra-hostname-or-ip]

OUT_DIR="${1:-certs}"
EXTRA_HOST="${2:-}"

if ! command -v mkcert >/dev/null 2>&1; then
  echo "mkcert is not installed."
  echo "Install it via your package manager:"
  echo "  macOS:  brew install mkcert nss"
  echo "  Debian/Ubuntu: sudo apt install libnss3-tools mkcert"
  echo "  Arch:   sudo pacman -S mkcert"
  exit 1
fi

mkdir -p "$OUT_DIR"

echo "Installing local mkcert root CA into this machine's trust store..."
mkcert -install

HOSTS=("localhost" "127.0.0.1" "::1")

if command -v hostname >/dev/null 2>&1; then
  for ip in $(hostname -I 2>/dev/null || true); do
    if [[ "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] && [[ "$ip" != 127.* ]]; then
      HOSTS+=("$ip")
    fi
  done
fi

if [[ -n "$EXTRA_HOST" ]]; then
  HOSTS+=("$EXTRA_HOST")
fi

CERT_PATH="${OUT_DIR}/lan-cert.pem"
KEY_PATH="${OUT_DIR}/lan-key.pem"

echo "Generating certificate for: ${HOSTS[*]}"
mkcert -cert-file "$CERT_PATH" -key-file "$KEY_PATH" "${HOSTS[@]}"

CA_ROOT="$(mkcert -CAROOT)"
if [[ -f "${CA_ROOT}/rootCA.pem" ]]; then
  cp "${CA_ROOT}/rootCA.pem" "${OUT_DIR}/verovox-rootCA.crt"
fi

echo ""
echo "Certificates generated:"
echo "  Cert:   $CERT_PATH"
echo "  Key:    $KEY_PATH"
echo "  RootCA: ${OUT_DIR}/verovox-rootCA.crt (install on phones/tablets)"
echo ""
echo "Add these lines to your .env file to enable native HTTPS in server.ts:"
echo "  SSL_CERT_PATH=${CERT_PATH}"
echo "  SSL_KEY_PATH=${KEY_PATH}"
