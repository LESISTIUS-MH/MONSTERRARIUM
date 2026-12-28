# (Re)opens the live tank: full screen on the extra monitor, or in a normal window that can be resized when there is one screen (or with -Window). Only closes the window this script opened before.
# Its Minimise and Maximise buttons work through tank_window.ps1.
param([string]$Scene = '', [switch]$Demo, [switch]$Window)   # no -Scene = the tank that was open last
$d = Split-Path $PSScriptRoot
Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object CommandLine -match 'AeroAquarium\\profile-live' | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction Ignore }
$c = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
Add-Type -AssemblyName System.Windows.Forms; $m = [Windows.Forms.Screen]::AllScreens | Where-Object { -not $_.Primary } | Select-Object -First 1
$place = if ($m -and -not $Window) { "--window-position=$($m.Bounds.X + 60),$($m.Bounds.Y + 40)", '--window-size=1016,850', '--start-fullscreen' } else { '--window-position=120,40', '--window-size=1016,850' }
Start-Sleep 2; Start-Process $c -ArgumentList (@("--app=$(([uri]"$d\live\index.html").AbsoluteUri)?$(if ($Scene) { "scene=$Scene" } else { 'last=1' })$(if ($Demo) { '&demo=1' })", "--user-data-dir=$d\profile-live", '--no-first-run', '--no-default-browser-check', '--disable-features=Translate') + $place)
Start-Sleep 7
$w = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object CommandLine -match 'AeroAquarium\\profile-live' | ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction Ignore } | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
if (-not $w) { "no tank window found"; return }
Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\tank_window.ps1`" -Window $($w.MainWindowHandle)"
"window '$($w.MainWindowTitle)' open, responding: $($w.Responding)"
