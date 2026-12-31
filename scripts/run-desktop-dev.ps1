$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$mingwRoot = Join-Path $env:LOCALAPPDATA "feather-toolchain"
if (!(Test-Path $mingwRoot)) { $mingwRoot = Join-Path $env:LOCALAPPDATA "melune-toolchain" }
$mingwDirs = Get-ChildItem $mingwRoot -Directory -Filter "llvm-mingw*" -ErrorAction SilentlyContinue | Sort-Object Name -Descending
if ($mingwDirs) {
  $mingwBin = Join-Path $mingwDirs[0].FullName "bin"
  $env:PATH = "$cargoBin;$mingwBin;$env:PATH"
} else {
  $env:PATH = "$cargoBin;$env:PATH"
}

Set-Location $repoRoot

$debugDir = Join-Path $repoRoot "src-tauri\target\debug"
$exePath = Join-Path $debugDir "feather-desktop.exe"

Write-Host "[Feather Desktop] Compiling native Rust core (gnullvm)..." -ForegroundColor Cyan
cargo +stable-x86_64-pc-windows-gnullvm build --manifest-path src-tauri/Cargo.toml
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Ensure WebView2Loader.dll sits alongside feather-desktop.exe for dynamic gnullvm linking
$loaderDll = Get-ChildItem (Join-Path $debugDir "build\webview2-com-sys") -Recurse -Filter "WebView2Loader.dll" -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -match "\\x64\\" } |
  Select-Object -First 1
if ($loaderDll) {
  Copy-Item -Force $loaderDll.FullName (Join-Path $debugDir "WebView2Loader.dll")
}

Write-Host "[Feather Desktop] Launching native Windows app..." -ForegroundColor Green
& $exePath
