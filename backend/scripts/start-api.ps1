param(
    [string]$HostAddress = "127.0.0.1",
    [ValidateRange(1, 65535)]
    [int]$Port = 8000,
    [switch]$Reload
)

$commandArguments = @(
    "-m", "app.server",
    "--host", $HostAddress,
    "--port", $Port
)
if ($Reload) {
    $commandArguments += "--reload"
}

$backendRoot = Split-Path -Parent $PSScriptRoot
$virtualenvPython = Join-Path $backendRoot ".venv\Scripts\python.exe"
$pythonCommand = if (Test-Path -LiteralPath $virtualenvPython) {
    $virtualenvPython
} else {
    "python"
}

Push-Location $backendRoot
try {
    & $pythonCommand @commandArguments
    $processExitCode = $LASTEXITCODE
} finally {
    Pop-Location
}
exit $processExitCode
