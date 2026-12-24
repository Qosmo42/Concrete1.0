$ErrorActionPreference = "Stop"

if (-not (Get-Command mvn -ErrorAction SilentlyContinue)) {
    Write-Error "Maven ('mvn') is not installed or not on PATH. Install JDK 17+ and Maven first."
    exit 1
}

if ([string]::IsNullOrWhiteSpace($env:DB_PASSWORD)) {
    Write-Warning "DB_PASSWORD is empty. Set `$env:DB_PASSWORD if your MySQL account requires a password."
}

if ([string]::IsNullOrWhiteSpace($env:ADMIN_PASSWORD)) {
    Write-Warning "ADMIN_PASSWORD is empty. The default admin account (admin@helphands.demo) will not be seeded."
}

Push-Location $PSScriptRoot
try {
    mvn spring-boot:run
} finally {
    Pop-Location
}
