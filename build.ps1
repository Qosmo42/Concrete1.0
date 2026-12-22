$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $lean = Join-Path $PSScriptRoot 'lean-4.19.0-windows\bin\lean.exe'
    $leanc = Join-Path $PSScriptRoot 'lean-4.19.0-windows\bin\leanc.exe'
    New-Item -ItemType Directory -Path build -Force | Out-Null
    & $lean --c=build/LeanSNS.c LeanSNS.lean
    if ($LASTEXITCODE -ne 0) { throw 'Lean verification failed' }
    & $leanc -O3 -o build/lean-sns-engine.exe build/LeanSNS.c
    if ($LASTEXITCODE -ne 0) { throw 'Lean native compilation failed' }
    Move-Item -LiteralPath build/lean-sns-engine.exe -Destination lean-sns-engine.exe -Force
    if (!(Test-Path -LiteralPath web/node_modules/.bin/tsc.cmd)) {
        npm --prefix web ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'Web dependency installation failed' }
    }
    npm --prefix web run build
    if ($LASTEXITCODE -ne 0) { throw 'Web interface build failed' }
    go build -o sns.exe .
    if ($LASTEXITCODE -ne 0) { throw 'Go build failed' }
    go test -count=1 -v ./...
    if ($LASTEXITCODE -ne 0) { throw 'Integration tests failed' }
    cargo test --manifest-path rust-http/Cargo.toml
    if ($LASTEXITCODE -ne 0) { throw 'Rust HTTP tests failed' }
    $cargoMessages = cargo build --release --manifest-path rust-http/Cargo.toml --message-format=json
    if ($LASTEXITCODE -ne 0) { throw 'Rust HTTP build failed' }
    $gateway = $cargoMessages | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object {
        $_.reason -eq 'compiler-artifact' -and $_.target.name -eq 'gyeol-http' -and $_.executable
    } | Select-Object -Last 1
    if (!$gateway) { throw 'Rust HTTP executable not found in Cargo output' }
    Copy-Item -LiteralPath $gateway.executable -Destination gyeol-http.exe -Force
} finally {
    Pop-Location
}
