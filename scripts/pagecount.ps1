# 用本机 Word 读取 DOCX 的真实分页页数（Word 排版引擎为准）
param(
  [Parameter(Mandatory = $true)][string]$Path
)
$ErrorActionPreference = "Stop"
$word = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $doc = $word.Documents.Open($Path, $false, $true)
  # 刷新分页域后再取页数
  $doc.Repaginate()
  $pages = $doc.ComputeStatistics(2)
  $lines = $doc.ComputeStatistics(1)
  $chars = $doc.ComputeStatistics(3)
  $doc.Close($false)
  [pscustomobject]@{ Pages = $pages; Lines = $lines; Characters = $chars } | ConvertTo-Json -Compress
} finally {
  if ($word) { $word.Quit() ; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
}
