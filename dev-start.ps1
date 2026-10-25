# dev-start.ps1  —  Atharva Society development launcher
# Run this script once per terminal session to start both servers and tunnels.
# Usage:  .\dev-start.ps1
#
# What it does:
#   1. Starts the Express backend  (port 4000)
#   2. Starts the Next.js frontend (port 3000)
#   3. Creates two Cloudflare Quick Tunnels and captures their public URLs
#   4. Updates BACKEND_INTERNAL_URL in client/.env.local (the ONLY value that
#      must change when tunnels restart — NEXT_PUBLIC_API_URL stays /api/backend)
#   5. Prints the frontend tunnel URL to open on your phone
#
# Requirements: cloudflared must be on PATH  (winget install Cloudflare.cloudflared)

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "=== Atharva Society — Dev Launcher ===" -ForegroundColor Cyan

# ── 1. Kill any existing servers on 3000 / 4000 ─────────────────────────────
Write-Host "`n[1/5] Stopping any existing servers on ports 3000 and 4000..." -ForegroundColor Yellow
@(3000, 4000) | ForEach-Object {
    $port = $_
    $pids = (netstat -ano | Select-String ":$port\s" | ForEach-Object {
        ($_ -split '\s+')[-1]
    } | Sort-Object -Unique | Where-Object { $_ -match '^\d+$' -and $_ -ne '0' })
    $pids | ForEach-Object {
        try { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } catch {}
    }
}
Start-Sleep -Seconds 1

# ── 2. Start Express backend ──────────────────────────────────────────────────
Write-Host "[2/5] Starting Express backend on port 4000..." -ForegroundColor Yellow
$serverJob = Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\server'; node server.js" -PassThru
Start-Sleep -Seconds 3

# ── 3. Start Next.js frontend ─────────────────────────────────────────────────
Write-Host "[3/5] Starting Next.js frontend on port 3000..." -ForegroundColor Yellow
$clientJob = Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PSScriptRoot\client'; npx next dev" -PassThru
Start-Sleep -Seconds 2

# ── 4. Create Cloudflare tunnels ──────────────────────────────────────────────
Write-Host "[4/5] Creating Cloudflare tunnels (this takes ~15 seconds)..." -ForegroundColor Yellow

# Helper: launch a tunnel and parse the .trycloudflare.com URL from its output
function Get-TunnelUrl($port) {
    $tmpFile = [System.IO.Path]::GetTempFileName()
    $proc = Start-Process cloudflared -ArgumentList "tunnel --url http://localhost:$port" `
        -RedirectStandardError $tmpFile -PassThru
    
    $url = $null
    $deadline = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $deadline -and -not $url) {
        Start-Sleep -Milliseconds 500
        if (Test-Path $tmpFile) {
            $lines = Get-Content $tmpFile -ErrorAction SilentlyContinue
            foreach ($line in $lines) {
                if ($line -match 'https://[a-z0-9-]+\.trycloudflare\.com') {
                    $url = $Matches[0]
                    break
                }
            }
        }
    }
    return @{ Proc = $proc; Url = $url; LogFile = $tmpFile }
}

$backendTunnel  = Get-TunnelUrl 4000
$frontendTunnel = Get-TunnelUrl 3000

$backendUrl  = $backendTunnel.Url
$frontendUrl = $frontendTunnel.Url

if (-not $backendUrl)  { Write-Host "WARNING: Could not detect backend tunnel URL.  Check cloudflared output." -ForegroundColor Red }
if (-not $frontendUrl) { Write-Host "WARNING: Could not detect frontend tunnel URL. Check cloudflared output." -ForegroundColor Red }

# ── 5. Update client/.env.local ───────────────────────────────────────────────
Write-Host "[5/5] Updating client/.env.local with backend tunnel URL..." -ForegroundColor Yellow

$envPath = "$PSScriptRoot\client\.env.local"
$envContent = Get-Content -Raw $envPath

# Only BACKEND_INTERNAL_URL needs to be updated; NEXT_PUBLIC_API_URL stays /api/backend
if ($backendUrl) {
    $envContent = $envContent -replace '(?m)^BACKEND_INTERNAL_URL=.*', "BACKEND_INTERNAL_URL=$backendUrl"
    [System.IO.File]::WriteAllText($envPath, $envContent, [System.Text.Encoding]::UTF8)
    Write-Host "  BACKEND_INTERNAL_URL set to: $backendUrl" -ForegroundColor Green
} else {
    Write-Host "  BACKEND_INTERNAL_URL NOT updated (tunnel URL not found). Using existing value." -ForegroundColor Yellow
}

# ── Summary ───────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "======================================================" -ForegroundColor Cyan
Write-Host " SETUP COMPLETE" -ForegroundColor Green
Write-Host "======================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host " Local frontend : http://localhost:3000"
Write-Host " Local backend  : http://localhost:4000"
Write-Host ""
if ($frontendUrl) {
    Write-Host " *** Open this URL on your phone: ***" -ForegroundColor Green
    Write-Host " $frontendUrl" -ForegroundColor Yellow
    Write-Host ""
}
Write-Host " NOTE: The NEXT.js dev server must reload once after the env"
Write-Host "       change takes effect (~30 s). If login still fails, press"
Write-Host "       Ctrl+S in any client file to trigger a hot reload."
Write-Host ""
Write-Host " To STOP everything: close the two PowerShell windows that"
Write-Host " opened, then press Ctrl+C here."
Write-Host "======================================================" -ForegroundColor Cyan
