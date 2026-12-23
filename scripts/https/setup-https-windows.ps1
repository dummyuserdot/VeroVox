<#
.SYNOPSIS
  Generates a locally trusted HTTPS certificate for VeroVox LAN testing using mkcert.
.DESCRIPTION
  Creates certs/lan-cert.pem and certs/lan-key.pem covering localhost, 127.0.0.1,
  and your detected LAN IPv4 address(es), plus copies rootCA.pem for mobile device trust.
  Does NOT modify system firewall rules automatically — prints exact command instead.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/https/setup-https-windows.ps1
#>

param(
  [string]$OutDir = "certs",
  [string]$ExtraHost = ""
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command mkcert -ErrorAction SilentlyContinue)) {
  Write-Host "mkcert is not installed." -ForegroundColor Yellow
  Write-Host "Install it using ONE of:"
  Write-Host "  winget install FiloSottile.mkcert"
  Write-Host "  choco install mkcert"
  Write-Host "  scoop install mkcert"
  exit 1
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

Write-Host "Installing local mkcert root CA into Windows trust store..." -ForegroundColor Cyan
mkcert -install

$ips = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -ne "127.0.0.1" -and $_.IPAddress -notlike "169.254.*" } |
  Select-Object -ExpandProperty IPAddress -Unique

$hosts = @("localhost", "127.0.0.1", "::1")
if ($ips) { $hosts += $ips }
if ($ExtraHost) { $hosts += $ExtraHost }

$certPath = Join-Path $OutDir "lan-cert.pem"
$keyPath = Join-Path $OutDir "lan-key.pem"

Write-Host "Generating certificate for: $($hosts -join ', ')" -ForegroundColor Cyan
& mkcert -cert-file $certPath -key-file $keyPath @hosts

$caRoot = (& mkcert -CAROOT).Trim()
$caFile = Join-Path $caRoot "rootCA.pem"
$caCopy = Join-Path $OutDir "verovox-rootCA.crt"
if (Test-Path $caFile) {
  Copy-Item -Force $caFile $caCopy
}

Write-Host ""
Write-Host "Certificates generated successfully:" -ForegroundColor Green
Write-Host "  Cert:   $certPath"
Write-Host "  Key:    $keyPath"
Write-Host "  RootCA: $caCopy (install on phones/tablets so browsers trust HTTPS)"
Write-Host ""
Write-Host "Add these lines to your .env file to enable native HTTPS in server.ts:"
Write-Host "  SSL_CERT_PATH=$certPath"
Write-Host "  SSL_KEY_PATH=$keyPath"
Write-Host ""
Write-Host "To allow LAN devices on a Private Wi-Fi network (run PowerShell as Administrator):"
Write-Host '  netsh advfirewall firewall add rule name="VeroVox LAN" dir=in action=allow protocol=TCP localport=3000 profile=private'
