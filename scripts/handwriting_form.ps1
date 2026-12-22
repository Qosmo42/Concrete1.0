param(
    [switch]$Print,
    [switch]$Preview,
    [string]$PrinterName = 'Pantum -Printer',
    [string]$OutDir = ''
)
# Handwriting sample form (A4). Draws with GDI+ in millimetres relative to the printable-area origin.
# Usage: powershell -ExecutionPolicy Bypass -File handwriting_form.ps1 -Preview [-Print]
Add-Type -AssemblyName System.Drawing

$script:LEFT = 0.8
$script:WIDTH = 198.4
$script:BORDER = [System.Drawing.Color]::FromArgb(35, 35, 35)
$script:GUIDE = [System.Drawing.Color]::FromArgb(178, 178, 178)
$script:HINT = [System.Drawing.Color]::FromArgb(88, 88, 88)
$script:LBL = [System.Drawing.Color]::FromArgb(45, 45, 45)

function New-Pen([System.Drawing.Color]$color, [single]$widthMm, [string]$dash = 'Solid') {
    $p = New-Object System.Drawing.Pen($color, $widthMm)
    if ($dash -ne 'Solid') { $p.DashStyle = [System.Drawing.Drawing2D.DashStyle]::$dash }
    return $p
}
function New-Fnt([single]$sizePt, [System.Drawing.FontStyle]$style = [System.Drawing.FontStyle]::Regular) {
    return New-Object System.Drawing.Font('Segoe UI', $sizePt, $style, [System.Drawing.GraphicsUnit]::Point)
}
function Draw-Str($g, [string]$text, $font, [System.Drawing.Color]$color, [single]$x, [single]$y, [single]$w, [single]$h, [string]$ha = 'Center', [string]$va = 'Center') {
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::$ha
    $sf.LineAlignment = [System.Drawing.StringAlignment]::$va
    $sf.FormatFlags = [System.Drawing.StringFormatFlags]::NoWrap -bor [System.Drawing.StringFormatFlags]::NoClip
    $brush = New-Object System.Drawing.SolidBrush($color)
    $rect = New-Object System.Drawing.RectangleF([single]$x, [single]$y, [single]$w, [single]$h)
    $g.DrawString($text, $font, $brush, $rect, $sf)
    $brush.Dispose(); $sf.Dispose()
}

function Draw-Section($g, [single]$y, [string]$title, [string]$hint) {
    $ft = New-Fnt 8.6 ([System.Drawing.FontStyle]::Bold)
    $fh = New-Fnt 6.6 ([System.Drawing.FontStyle]::Regular)
    Draw-Str $g $title $ft ([System.Drawing.Color]::FromArgb(20, 20, 20)) $script:LEFT $y $script:WIDTH 4.0 'Near' 'Center'
    Draw-Str $g $hint $fh $script:HINT $script:LEFT $y $script:WIDTH 4.0 'Far' 'Center'
    $ft.Dispose(); $fh.Dispose()
}

function Draw-Cell($g, [single]$x, [single]$y, [single]$w, [single]$h, [single]$lb, [string]$prompt, [string]$variant, [single]$desc, [single]$promptPt = 8.2) {
    $bp = $script:bp; $ip = $script:ip; $gp = $script:gp
    $g.DrawRectangle($bp, [single]$x, [single]$y, [single]$w, [single]$h)
    $g.DrawLine($ip, [single]$x, [single]($y + $lb), [single]($x + $w), [single]($y + $lb))
    $fp = New-Fnt $promptPt ([System.Drawing.FontStyle]::Bold)
    Draw-Str $g $prompt $fp $script:LBL $x $y $w $lb 'Center' 'Center'
    $fp.Dispose()
    if ($variant -ne '') {
        $fv = New-Fnt 5.6 ([System.Drawing.FontStyle]::Regular)
        Draw-Str $g $variant $fv ([System.Drawing.Color]::FromArgb(120, 120, 120)) ($x + $w - 3.0) $y 2.2 $lb 'Far' 'Center'
        $fv.Dispose()
    }
    # writing baseline guide
    $gy = $y + $h - $desc
    $g.DrawLine($gp, [single]($x + 1.0), [single]$gy, [single]($x + $w - 1.0), [single]$gy)
}

function Draw-Form($g) {
    $g.PageUnit = [System.Drawing.GraphicsUnit]::Millimeter
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::None
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic

    $script:bp = New-Pen $script:BORDER 0.28
    $script:ip = New-Pen $script:BORDER 0.22
    $script:gp = New-Pen $script:GUIDE 0.16
    $L = $script:LEFT; $W = $script:WIDTH
    $gap = 0.6; $secH = 4.0

    # ---------- Header ----------
    $ft = New-Fnt 13.5 ([System.Drawing.FontStyle]::Bold)
    Draw-Str $g 'Бланк образцов почерка' $ft ([System.Drawing.Color]::FromArgb(15, 15, 15)) $L 0.2 $W 5.6 'Near' 'Center'
    $ft.Dispose()
    $fsmall = New-Fnt 7.0 ([System.Drawing.FontStyle]::Regular)
    Draw-Str $g 'лист 1 / 1' $fsmall $script:HINT $L 0.2 $W 5.6 'Far' 'Center'
    $fsmall.Dispose()
    $fins = New-Fnt 6.8 ([System.Drawing.FontStyle]::Regular)
    Draw-Str $g 'Пиши своей обычной ручкой (лучше синей), как в тетради, не старайся «красиво». Заполняй нижние прямоугольники под подсказками, опираясь на серую линию.' $fins ([System.Drawing.Color]::FromArgb(55, 55, 55)) $L 5.4 $W 3.8 'Near' 'Center'
    $fins.Dispose()

    # ---------- Lowercase: 3 blocks x (variant 1 row, variant 2 row) ----------
    $y = 9.8
    Draw-Section $g $y 'СТРОЧНЫЕ БУКВЫ — 2 варианта' 'в строке «1» — первый вариант буквы, в строке «2» — второй, чуть иначе'
    $rowsY = $y + $secH + 0.2
    $cellH = 14.2; $lb = 3.5; $desc = 2.8
    $cw = $W / 11.0
    $groups = @(
        @('а','б','в','г','д','е','ё','ж','з','и','й'),
        @('к','л','м','н','о','п','р','с','т','у','ф'),
        @('х','ц','ч','ш','щ','ъ','ы','ь','э','ю','я')
    )
    $row = 0
    foreach ($grp in $groups) {
        for ($v = 0; $v -lt 2; $v++) {
            for ($i = 0; $i -lt 11; $i++) {
                $cx = $L + $i * $cw
                $cy = $rowsY + $row * $cellH
                Draw-Cell $g $cx $cy $cw $cellH $lb $grp[$i] ([string]($v + 1)) $desc 8.4
            }
            $row++
        }
    }
    $y = $rowsY + $row * $cellH + $gap

    # ---------- Uppercase ----------
    Draw-Section $g $y 'ПРОПИСНЫЕ (ЗАГЛАВНЫЕ) БУКВЫ' 'по одному разу каждую'
    $rowsY = $y + $secH + 0.2
    $cellH = 14.6; $lb = 3.5; $desc = 3.0
    $groupsU = @(
        @('А','Б','В','Г','Д','Е','Ё','Ж','З','И','Й'),
        @('К','Л','М','Н','О','П','Р','С','Т','У','Ф'),
        @('Х','Ц','Ч','Ш','Щ','Ъ','Ы','Ь','Э','Ю','Я')
    )
    for ($r = 0; $r -lt 3; $r++) {
        for ($i = 0; $i -lt 11; $i++) {
            $cx = $L + $i * $cw
            $cy = $rowsY + $r * $cellH
            Draw-Cell $g $cx $cy $cw $cellH $lb $groupsU[$r][$i] '' $desc 8.4
        }
    }
    $y = $rowsY + 3 * $cellH + $gap

    # ---------- Digits & punctuation: 3 rows x 12 ----------
    Draw-Section $g $y 'ЦИФРЫ И ЗНАКИ' 'пиши так, как обычно пишешь в конспекте'
    $rowsY = $y + $secH + 0.2
    $cellH = 13.8; $lb = 3.3; $desc = 2.6
    $cw2 = $W / 12.0
    $rowsDP = @(
        @('0','1','2','3','4','5','6','7','8','9','%','№'),
        @('.',',',';',':','!','?','…','-','–','—','(',')'),
        @('«','»','"',"'",'/','+','=','[',']','±','°','*')
    )
    for ($r = 0; $r -lt 3; $r++) {
        for ($i = 0; $i -lt 12; $i++) {
            $cx = $L + $i * $cw2
            $cy = $rowsY + $r * $cellH
            Draw-Cell $g $cx $cy $cw2 $cellH $lb $rowsDP[$r][$i] '' $desc 8.4
        }
    }
    $y = $rowsY + 3 * $cellH + $gap

    # ---------- Connections / ligatures: 3 rows x 8 ----------
    Draw-Section $g $y 'СВЯЗКИ И СОЕДИНЕНИЯ' 'напиши так, как эти буквы соединяются у тебя в словах'
    $rowsY = $y + $secH + 0.2
    $cellH = 14.4; $lb = 3.3; $desc = 3.0
    $cw3 = $W / 8.0
    $rowsC = @(
        @('на','но','не','по','то','от','ос','со'),
        @('пр','ра','ро','ко','ка','ли','ил','ми'),
        @('ши','ен','ни','ий','ть','ся','ого','его')
    )
    for ($r = 0; $r -lt 3; $r++) {
        for ($i = 0; $i -lt 8; $i++) {
            $cx = $L + $i * $cw3
            $cy = $rowsY + $r * $cellH
            Draw-Cell $g $cx $cy $cw3 $cellH $lb $rowsC[$r][$i] '' $desc 8.2
        }
    }
    $y = $rowsY + 3 * $cellH + $gap

    # ---------- Free text lines ----------
    Draw-Section $g $y 'СВОБОДНЫЙ ТЕКСТ' '2 строки обычного текста, как пишешь в тетради — не старайся'
    $rowsY = $y + $secH + 0.3
    $lineH = 15.2
    for ($i = 0; $i -lt 2; $i++) {
        $gy = $rowsY + $i * $lineH + ($lineH - 3.2)
        $g.DrawLine($script:gp, [single]$L, [single]$gy, [single]($L + $W), [single]$gy)
    }
    $bottom = $rowsY + 2 * $lineH
    $script:FORM_BOTTOM = $bottom

    $script:bp.Dispose(); $script:ip.Dispose(); $script:gp.Dispose()
    $script:bp = $null; $script:ip = $null; $script:gp = $null
    return $bottom
}

# ---------------- Preview ----------------
if ($Preview -or -not $Print) {
    # Preview of the printable area only: 200 x 282 mm at 10 px/mm (254 dpi).
    $pw = 2000; $ph = 2820
    $bmp = New-Object System.Drawing.Bitmap($pw, $ph, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $bmp.SetResolution(254, 254)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.Clear([System.Drawing.Color]::White)
    $bottom = Draw-Form $g
    $g.Dispose()
    if (-not $OutDir) { $OutDir = Join-Path $PSScriptRoot '..\out' }
    New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
    $previewPath = Join-Path $OutDir 'handwriting_form_preview.png'
    $bmp.Save($previewPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Output ("Preview saved: " + $previewPath + "; form bottom (mm from printable origin): " + [math]::Round($bottom, 2))
}

# ---------------- Print ----------------
if ($Print) {
    $doc = New-Object System.Drawing.Printing.PrintDocument
    $doc.DocumentName = 'Handwriting form A4'
    $doc.PrinterSettings.PrinterName = $PrinterName
    if (-not $doc.PrinterSettings.IsValid) { throw ("Printer $PrinterName is not valid") }
    $a4 = $doc.PrinterSettings.PaperSizes | Where-Object { $_.RawKind -eq 9 } | Select-Object -First 1
    if (-not $a4) { throw 'A4 paper size not found in driver' }
    $doc.DefaultPageSettings.PaperSize = $a4
    $doc.DefaultPageSettings.Landscape = $false
    $res = $doc.PrinterSettings.PrinterResolutions | Where-Object { $_.X -eq 600 -and $_.Y -eq 600 } | Select-Object -First 1
    if ($res) { $doc.DefaultPageSettings.PrinterResolution = $res }
    $doc.OriginAtMargins = $false
    $doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
    $doc.Add_PrintPage({
        param($sender, $e)
        try {
            $b = Draw-Form $e.Graphics
            Write-Output ("PrintPage rendered; form bottom mm: " + [math]::Round($b, 2))
        } catch {
            Write-Output ("PrintPage ERROR: " + $_.Exception.Message)
        }
        $e.HasMorePages = $false
    })
    $doc.Print()
    $doc.Dispose()
    Start-Sleep -Seconds 2
    Get-PrintJob -PrinterName $PrinterName -ErrorAction SilentlyContinue | Select-Object ID, DocumentName, JobStatus, TotalPages, PagesPrinted | Format-List
    Write-Output 'Print job submitted.'
}
