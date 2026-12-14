# get-tunnel.ps1
# Downloads cloudflared.exe into .\tunnel\ so that 异地联机.bat can publish the
# game to a free https://<random>.trycloudflare.com address.
#
# Usage (double-click or from PowerShell):
#     powershell -NoProfile -ExecutionPolicy Bypass -File .\get-tunnel.ps1
#
# Notes:
#   * Messages are kept ASCII on purpose: Windows PowerShell 5.1 may misread
#     UTF-8 source without BOM.
#   * Quick tunnels are free and need no account and no domain, but the public
#     address changes every time cloudflared restarts (free-tier limit).
#   * tunnel\ is NOT tracked by git; it only holds the downloaded binary.

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Dir = Join-Path $Root "tunnel"
$Target = Join-Path $Dir "cloudflared.exe"

if (Test-Path -LiteralPath $Target) {
    Write-Host "[ok] cloudflared already present:" $Target
    exit 0
}

New-Item -ItemType Directory -Force -Path $Dir | Out-Null

$Sources = @(
    "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
)

$tmp = Join-Path $env:TEMP "cloudflared-windows-amd64.exe"

Write-Host "[..] downloading cloudflared (tens of MB), please wait..."

$downloaded = $false
foreach ($url in $Sources) {
    try {
        Write-Host "     trying $url"
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri $url -OutFile $tmp -UseBasicParsing -TimeoutSec 600
        if ((Get-Item -LiteralPath $tmp).Length -gt 10MB) {
            $downloaded = $true
            break
        }
    } catch {
        Write-Host ("     failed: " + $_.Exception.Message)
        if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
    }
}

if (-not $downloaded) {
    Write-Host ""
    Write-Host "[x] Could not download cloudflared. Do it by hand:" -ForegroundColor Red
    Write-Host "    1. open https://github.com/cloudflare/cloudflared/releases/latest"
    Write-Host "    2. download cloudflared-windows-amd64.exe"
    Write-Host "    3. rename it to cloudflared.exe and put it here:"
    Write-Host "       $Dir"
    Write-Host ""
    Write-Host "    (a phone hotspot usually gets around a blocked office/school network)"
    exit 1
}

Move-Item -LiteralPath $tmp -Destination $Target -Force
Write-Host "[ok] saved to $Target"
& $Target --version
