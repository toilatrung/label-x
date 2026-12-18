#Requires -Version 5.1
<#
.SYNOPSIS
  Khởi động / dừng LabelX + CVAT để demo từ Windows. Docker chạy trong WSL nên script này
  chỉ gọi scripts/demo/demo.sh bên trong WSL.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\demo\demo.ps1 start
  powershell -ExecutionPolicy Bypass -File scripts\demo\demo.ps1 start -SkipCvat
  powershell -ExecutionPolicy Bypass -File scripts\demo\demo.ps1 stop
  powershell -ExecutionPolicy Bypass -File scripts\demo\demo.ps1 status
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)][ValidateSet('start', 'stop', 'status', 'cvat-password')][string]$Action = 'start',
    [switch]$SkipCvat,
    [switch]$Detector,       # thêm detector Faster R-CNN chạy CPU
    [switch]$NoBrowser,
    [string]$Distro          # bỏ trống = distro WSL mặc định
)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) { Write-Host 'Không tìm thấy WSL.' -ForegroundColor Red; exit 1 }
$wslArgs = @(); if ($Distro) { $wslArgs += @('-d', $Distro) }

# Đường dẫn Windows -> WSL (H:\label-x -> /mnt/h/label-x)
$wslRoot = (& wsl.exe @wslArgs wslpath -a ($Root -replace '\\', '/')).Trim()
if ($LASTEXITCODE -ne 0 -or -not $wslRoot) { Write-Host 'Không đổi được đường dẫn sang WSL.' -ForegroundColor Red; exit 1 }

$extra = ''
if ($Action -eq 'start' -and $SkipCvat) { $extra += ' --skip-cvat' }
if ($Action -eq 'start' -and $Detector) { $extra += ' --detector' }

& wsl.exe @wslArgs bash -lc "cd '$wslRoot' && bash scripts/demo/demo.sh $Action$extra"
$code = $LASTEXITCODE

if ($code -eq 0 -and $Action -eq 'start' -and -not $NoBrowser) {
    Start-Process 'http://localhost:3000'
    if (-not $SkipCvat) { Start-Process 'http://localhost:8080' }
}
exit $code
