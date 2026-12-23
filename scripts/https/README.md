# Local HTTPS Setup & Device Certificate Trust Guide

Browsers block `navigator.mediaDevices.getUserMedia` (microphone and camera) on plain `http://192.168.x.x:3000` LAN addresses. Only `localhost` and trusted `https://` origins allow camera/microphone capture.

VeroVox supports **two** local HTTPS options:
1. **Native Node.js HTTPS (Recommended — single process)** via `SSL_CERT_PATH` and `SSL_KEY_PATH` in `.env`.
2. **Optional Caddy Reverse Proxy** via `scripts/https/Caddyfile.lan` (terminates TLS on port `3443` and proxies to `127.0.0.1:3000`).

> **Honesty note:** The scripts and config files in this directory are tested scaffolding. Certificate trust has **not** been tested on your physical Windows, Android, or iOS devices from this build environment.

---

## 1. Generate Local Certificates with `mkcert`

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File scripts/https/setup-https-windows.ps1
```

### Linux / macOS
```bash
chmod +x scripts/https/setup-https-unix.sh
./scripts/https/setup-https-unix.sh
```

Both scripts generate:
- `certs/lan-cert.pem`
- `certs/lan-key.pem`
- `certs/verovox-rootCA.crt` (the public root CA certificate to install on other LAN devices — **never** share `rootCA-key.pem` or `lan-key.pem`!)

Then add to `.env` on the host machine:
```env
SSL_CERT_PATH=certs/lan-cert.pem
SSL_KEY_PATH=certs/lan-key.pem
```

Start VeroVox (`npm run build && npm start` or `npm run dev`). The console will confirm:
```
VeroVox server listening on https://localhost:3000 (TLS enabled)
LAN access URLs: https://192.168.x.x:3000
```

Keep `certs/` in `.gitignore` so private keys are never committed.

---

## 2. Trust `verovox-rootCA.crt` on Each Client Device

Only copy the **public** file `certs/verovox-rootCA.crt`.

### Windows (other PCs on the LAN)
1. Double-click `verovox-rootCA.crt`.
2. Choose **Install Certificate…** → **Local Machine** (or Current User) → **Place all certificates in the following store** → **Trusted Root Certification Authorities**.
3. Restart Chrome/Edge and open `https://<HOST-IP>:3000`.

### Android (Chrome / Edge / Firefox)
1. Copy `verovox-rootCA.crt` to the phone (USB, Quick Share, or local download).
2. Open **Settings → Security & privacy → More security settings → Encryption & credentials → Install a certificate → CA certificate**.
3. Tap **Install anyway** and select `verovox-rootCA.crt`.
4. Note: Firefox on Android uses its own trust store; enable `security.enterprise_roots.enabled` in `about:config` (Nightly/Beta) or use Chrome/Edge.
5. Open `https://<HOST-IP>:3000` and grant microphone/camera permissions.

### iOS / iPadOS (Safari)
1. Transfer `verovox-rootCA.crt` to the device (AirDrop or Files app) and tap it to download the profile.
2. Open **Settings → General → VPN & Device Management** and install the downloaded profile.
3. **Critical extra step:** Open **Settings → General → About → Certificate Trust Settings** and toggle **ON** full trust for the mkcert root CA.
4. Open `https://<HOST-IP>:3000` in Safari.

---

## 3. Optional Caddy Alternative

If you prefer Caddy to manage local TLS:
1. Install Caddy (`winget install CaddyServer.Caddy` on Windows, `brew install caddy` on macOS).
2. Edit `scripts/https/Caddyfile.lan` to replace `192.168.1.42` with your host LAN IP.
3. Run VeroVox on HTTP (`PORT=3000`, leave `SSL_CERT_PATH`/`SSL_KEY_PATH` empty).
4. Run `caddy run --config scripts/https/Caddyfile.lan`.
5. Open `https://<HOST-IP>:3443` on LAN devices after trusting Caddy's local root CA.

---

## 4. Cleanup / Security Reminder

When you finish testing on a device you no longer want trusting the local CA, remove the mkcert certificate from that device's Trusted Root store. Keep `rootCA-key.pem` and `certs/lan-key.pem` strictly on the host machine.
