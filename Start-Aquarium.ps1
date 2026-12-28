# Opens MONSTERRARIUM, the live tanks: full screen on the extra monitor, or in a normal window when there is one screen. It always starts with the Jurassic tank.
# (The first aquarium of 23 December is still there: old\Start-Aquarium_2312.ps1 and index.html.)
& (Join-Path $PSScriptRoot 'build\live_show.ps1')
