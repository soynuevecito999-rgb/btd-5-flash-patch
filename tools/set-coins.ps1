# NKPS - fija las monedas Mochi en data.json
# Uso: powershell -File tools\set-coins.ps1 -Coins 999
param([int]$Coins = 999999)
$ErrorActionPreference = 'Stop'

$f = Join-Path $env:APPDATA 'Ninja Kiwi Archive\nkps\data.json'
if (-not (Test-Path $f)) {
  Write-Host "ERROR: no existe $f"
  Write-Host "Abre el juego una vez con NKPS instalado y vuelve a intentarlo."
  exit 2
}

$raw  = [System.IO.File]::ReadAllText($f)
$j    = ConvertFrom-Json -InputObject $raw
if ($null -eq $j.wallet) {
  $j | Add-Member -NotePropertyName wallet -NotePropertyValue (New-Object PSObject -Property @{ coins = 0 }) -Force
}

$antes = $j.wallet.coins
$j.wallet.coins = $Coins

# JSON.stringify del servidor usa UTF-8 SIN BOM; si escribimos BOM, JSON.parse
# del servidor falla y se pierde todo el progreso.
$json = ConvertTo-Json -InputObject $j -Depth 12
[System.IO.File]::WriteAllText($f, $json, (New-Object System.Text.UTF8Encoding($false)))

Write-Host ("OK  monedas: {0} -> {1}" -f $antes, $j.wallet.coins)
