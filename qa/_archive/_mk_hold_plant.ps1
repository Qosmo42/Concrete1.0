param(
  [string]$Species = 'spring_樱花',
  [string]$Scene = 'pond',
  [int]$Minutes = 100
)
$tpl = Get-Content 'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\_hold-land.js' -Raw
$code = $tpl -replace "const sceneWanted = 'pond';", "const sceneWanted = '$Scene';" `
             -replace "const species = 'spring_樱花';", "const species = '$Species';" `
             -replace "const minutes = 40;", "const minutes = $Minutes;"
$out = Join-Path 'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa' ('_hold-plant-' + $Species + '.js')
Set-Content -LiteralPath $out -Value $code -Encoding UTF8
$out
