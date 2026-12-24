param([string]$Out = 'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\bg110-pond.png')
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
$sig = @'
using System;
using System.Runtime.InteropServices;
public class Win32 {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
}
'@
if (-not ('Win32' -as [type])) { Add-Type -TypeDefinition $sig }
$p = Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { throw '未找到应用窗口' }
$h = $p.MainWindowHandle
[Win32]::ShowWindow($h, 9) | Out-Null
[Win32]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, 1620, 970, 0x0040) | Out-Null
[Win32]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 1200
$bmp = New-Object System.Drawing.Bitmap 1620, 970
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen(0, 0, 0, 0, (New-Object System.Drawing.Size 1620, 970))
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
(Get-Item -LiteralPath $Out).Length
