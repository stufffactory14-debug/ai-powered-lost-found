param([switch]$Optional)

$ErrorActionPreference = 'Stop'
# The root dev command uses --kill-others. Keep its optional service slot
# alive on failure so a missing vector server cannot take down the API.
trap {
  if (-not $Optional) { break }
  Write-Warning 'ChromaDB unavailable. Basic text search remains available. Run npm run chroma from server to retry.'
  while ($true) { Start-Sleep -Seconds 10 }
}
$chromaExecutable = Join-Path $env:USERPROFILE 'chroma-venv\Scripts\chroma.exe'
$dataDirectory = Join-Path (Split-Path -Parent $PSScriptRoot) 'chroma-data'
$heartbeat = 'http://127.0.0.1:8000/api/v2/heartbeat'

if (-not (Test-Path -LiteralPath $chromaExecutable -PathType Leaf)) {
  throw "Chroma executable was not found in the existing virtual environment."
}
if (-not (Test-Path -LiteralPath $dataDirectory -PathType Container)) {
  throw "The existing Chroma data directory was not found."
}

try {
  Invoke-RestMethod -Uri $heartbeat -TimeoutSec 2 | Out-Null
  Write-Host 'ChromaDB is already running on port 8000. Reusing that instance.'
  while ($true) { Start-Sleep -Seconds 2 }
} catch [System.Net.WebException] {
  # No healthy Chroma server responded. Confirm the port is free before starting.
} catch [System.TimeoutException] {
  # No healthy Chroma server responded. Confirm the port is free before starting.
}

$occupiedPort = Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue
if ($occupiedPort) {
  throw 'Port 8000 is already in use by another service. ChromaDB was not started.'
}

Write-Host "Starting ChromaDB with the existing persistent data directory."
& $chromaExecutable run --path $dataDirectory --host 127.0.0.1 --port 8000
if ($Optional) { throw 'ChromaDB stopped.' }
exit $LASTEXITCODE
