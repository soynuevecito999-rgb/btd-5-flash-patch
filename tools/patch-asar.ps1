#requires -Version 5.1
<#
  NKPS asar patcher.
  Injects two hooks into the archive's main.js inside app.asar:
    - loads resources/nkps/router.js and starts resources/nkps/server.js
    - lets the router rewrite dead-domain https requests to the local server
  Keeps a byte-exact backup (app.asar.nkps-backup) and is fully reversible.
  Header surgery is text-level on purpose: fast and low memory on a 100MB archive.
#>
param(
  [Parameter(Mandatory = $true)][string]$Asar,
  [switch]$Restore
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Asar)) { throw "app.asar not found: $Asar" }
$backup = "$Asar.nkps-backup"

if ($Restore) {
  if (Test-Path -LiteralPath $backup) {
    Copy-Item -LiteralPath $backup -Destination $Asar -Force
    Remove-Item -LiteralPath $backup -Force
    Write-Host "Restored original app.asar."
  } else {
    Write-Host "No backup present, nothing to restore."
  }
  return
}

$fs = [System.IO.File]::OpenRead($Asar)
try {
  $prefix = New-Object byte[] 16
  $null = $fs.Read($prefix, 0, 16)
  $headerLen = [BitConverter]::ToUInt32($prefix, 12)
  $headerBytes = New-Object byte[] $headerLen
  $read = 0
  while ($read -lt $headerLen) {
    $n = $fs.Read($headerBytes, $read, $headerLen - $read)
    if ($n -le 0) { break }
    $read += $n
  }
} finally { $fs.Close() }

$header = [System.Text.Encoding]::UTF8.GetString($headerBytes)
$dataStart = 16 + $headerLen

$key = '"main.js":{'
$i = $header.IndexOf($key)
if ($i -lt 0) { throw "main.js not found inside app.asar" }
$start = $i + $key.Length - 1

$depth = 0; $end = -1
for ($j = $start; $j -lt $header.Length; $j++) {
  $c = $header[$j]
  if ($c -eq '{') { $depth++ }
  elseif ($c -eq '}') { $depth--; if ($depth -eq 0) { $end = $j; break } }
}
if ($end -lt 0) { throw "unbalanced header entry" }

$frag = $header.Substring($start, $end - $start + 1)
$mainOffset = [int64]([regex]::Match($frag, '"offset":"(\d+)"').Groups[1].Value)
$mainSize = [int64]([regex]::Match($frag, '"size":(\d+)').Groups[1].Value)
$absMainStart = $dataStart + $mainOffset
$absMainEnd = $absMainStart + $mainSize

# read main.js
$fs = [System.IO.File]::OpenRead($Asar)
try {
  $null = $fs.Seek($absMainStart, 'Begin')
  $mainBytes = New-Object byte[] $mainSize
  $read = 0
  while ($read -lt $mainSize) {
    $n = $fs.Read($mainBytes, $read, $mainSize - $read)
    if ($n -le 0) { break }
    $read += $n
  }
} finally { $fs.Close() }

$mainText = [System.Text.Encoding]::UTF8.GetString($mainBytes)

if ($mainText.Contains('__NKPS')) {
  Write-Host "app.asar is already patched."
  return
}

$bootstrap = ';try{global.__NKPS=require(require("path").join(__dirname,"..","nkps","router.js"));require(require("path").join(__dirname,"..","nkps","server.js")).start()}catch(e){console.error("[NKPS] bootstrap failed",e)};'
$hookFrom = 'let np=function(url){'
$hookTo = 'let np=function(url){if(global.__NKPS){let __nkps=global.__NKPS(url);if(__nkps)return __nkps;}'

if (-not $mainText.Contains($hookFrom)) { throw "https interception anchor not found - archive version not supported" }

$patchedBytes = [System.Text.Encoding]::UTF8.GetBytes($bootstrap + $mainText.Replace($hookFrom, $hookTo))
$delta = [int64]$patchedBytes.Length - $mainSize

# --- rebuild the main.js header fragment ---
$newFrag = [regex]::Replace($frag, '"size":\d+', ('"size":' + $patchedBytes.Length), 1)

$intKey = ',"integrity":'
$ii = $newFrag.IndexOf($intKey)
if ($ii -ge 0) {
  $braceStart = $newFrag.IndexOf('{', $ii)
  $d2 = 0; $braceEnd = -1
  for ($k = $braceStart; $k -lt $newFrag.Length; $k++) {
    $c = $newFrag[$k]
    if ($c -eq '{') { $d2++ }
    elseif ($c -eq '}') { $d2--; if ($d2 -eq 0) { $braceEnd = $k; break } }
  }
  if ($braceEnd -gt 0) {
    $newFrag = $newFrag.Substring(0, $ii) + $newFrag.Substring($braceEnd + 1)
  }
}

$newHeaderText = $header.Substring(0, $start) + $newFrag + $header.Substring($end + 1)

# --- shift every entry that lives after main.js ---
$shiftDelta = $delta
$evaluator = {
  param($m)
  $v = [int64]$m.Groups[1].Value
  if ($v -gt $mainOffset) { return '"offset":"' + ($v + $shiftDelta) + '"' }
  return $m.Value
}
$newHeaderText = [regex]::Replace($newHeaderText, '"offset":"(\d+)"', $evaluator)

$newHeaderBytes = [System.Text.Encoding]::UTF8.GetBytes($newHeaderText)
$newHeaderLen = $newHeaderBytes.Length

# Pickle prefix: [4, headerLen+8, headerLen+4, headerLen]
[BitConverter]::GetBytes([uint32]4).CopyTo($prefix, 0)
[BitConverter]::GetBytes([uint32]($newHeaderLen + 8)).CopyTo($prefix, 4)
[BitConverter]::GetBytes([uint32]($newHeaderLen + 4)).CopyTo($prefix, 8)
[BitConverter]::GetBytes([uint32]$newHeaderLen).CopyTo($prefix, 12)

if (-not (Test-Path -LiteralPath $backup)) {
  Copy-Item -LiteralPath $Asar -Destination $backup
}

$tmp = "$Asar.nkps-tmp"
$out = [System.IO.File]::Open($tmp, 'Create', 'Write')
try {
  $out.Write($prefix, 0, 16)
  $out.Write($newHeaderBytes, 0, $newHeaderLen)

  $in = [System.IO.File]::OpenRead($Asar)
  try {
    $buf = New-Object byte[] (1MB)
    $null = $in.Seek($dataStart, 'Begin')
    $remaining = $absMainStart - $dataStart
    while ($remaining -gt 0) {
      $toRead = [int][Math]::Min($buf.Length, $remaining)
      $n = $in.Read($buf, 0, $toRead)
      if ($n -le 0) { break }
      $out.Write($buf, 0, $n)
      $remaining -= $n
    }
  } finally { $in.Close() }

  $out.Write($patchedBytes, 0, $patchedBytes.Length)

  $in2 = [System.IO.File]::OpenRead($Asar)
  try {
    $buf2 = New-Object byte[] (1MB)
    $null = $in2.Seek($absMainEnd, 'Begin')
    $remaining = $in2.Length - $absMainEnd
    while ($remaining -gt 0) {
      $toRead = [int][Math]::Min($buf2.Length, $remaining)
      $n = $in2.Read($buf2, 0, $toRead)
      if ($n -le 0) { break }
      $out.Write($buf2, 0, $n)
      $remaining -= $n
    }
  } finally { $in2.Close() }
} finally { $out.Close() }

Move-Item -LiteralPath $tmp -Destination $Asar -Force

Write-Host ("Patched app.asar: main.js {0:N0} -> {1:N0} bytes, header {2:N0} bytes." -f $mainSize, $patchedBytes.Length, $newHeaderLen)
