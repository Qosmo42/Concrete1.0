<#
.SYNOPSIS
    Instalador automático del Tutor Visual de Adobe para mini PC KAMRUI E3B
    (AMD Ryzen 5 7530U · 6 núcleos físicos · 16 GB LPDDR4X · Windows 11 Pro).
#>

$ErrorActionPreference = "Stop"

Write-Host "`n============================================================" -ForegroundColor Cyan
Write-Host "  Instalador Tutor Visual de Adobe — Perfil KAMRUI E3B" -ForegroundColor Cyan
Write-Host "============================================================`n" -ForegroundColor Cyan

# 1. Verificar Python
Write-Host "[1/6] Verificando Python..." -ForegroundColor Yellow
$pythonCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pythonCmd) {
    $pythonCmd = Get-Command py -ErrorAction SilentlyContinue
}
if (-not $pythonCmd) {
    Write-Host "ERROR: No se encontro Python instalado. Descarga Python 3.11+ desde https://www.python.org/downloads/ (marca 'Add python.exe to PATH')." -ForegroundColor Red
    exit 1
}
& $pythonCmd.Source --version

# 2. Verificar Ollama
Write-Host "`n[2/6] Verificando Ollama..." -ForegroundColor Yellow
$ollamaCmd = Get-Command ollama -ErrorAction SilentlyContinue
if (-not $ollamaCmd) {
    Write-Host "ERROR: No se encontro Ollama. Instalalo desde https://ollama.com/download/windows y vuelve a ejecutar este script." -ForegroundColor Red
    exit 1
}
& $ollamaCmd.Source --version

# 3. Configurar variables de entorno optimas para KAMRUI E3B (CPU-only, 16 GB RAM)
Write-Host "`n[3/6] Configurando variables de entorno de Ollama para KAMRUI E3B..." -ForegroundColor Yellow
$envVars = @{
    "OLLAMA_HOST"              = "127.0.0.1:11434"
    "OLLAMA_MAX_LOADED_MODELS" = "2"
    "OLLAMA_NUM_PARALLEL"      = "1"
    "OLLAMA_KEEP_ALIVE"        = "60m"
    "OLLAMA_FLASH_ATTENTION"   = "1"
}
foreach ($kv in $envVars.GetEnumerator()) {
    [System.Environment]::SetEnvironmentVariable($kv.Key, $kv.Value, "User")
    Set-Item -Path "Env:$($kv.Key)" -Value $kv.Value
    Write-Host "  + $($kv.Key)=$($kv.Value)" -ForegroundColor Gray
}

# 4. Crear entorno virtual e instalar dependencias Python
Write-Host "`n[4/6] Creando entorno virtual e instalando dependencias..." -ForegroundColor Yellow
if (-not (Test-Path ".\venv\Scripts\python.exe")) {
    & $pythonCmd.Source -m venv venv
}
.\venv\Scripts\python.exe -m pip install --upgrade pip
.\venv\Scripts\pip.exe install -r requirements.txt

# 5. Descargar modelos locales en Ollama
Write-Host "`n[5/6] Descargando modelos locales (bge-m3 y qwen2.5:3b)..." -ForegroundColor Yellow
ollama pull bge-m3
ollama pull qwen2.5:3b

# 6. Regla de Firewall para el puerto 8000 (solo si se ejecuta como Administrador)
Write-Host "`n[6/6] Configurando acceso de red Ethernet (puerto TCP 8000)..." -ForegroundColor Yellow
$esAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if ($esAdmin) {
    $reglaExistente = Get-NetFirewallRule -DisplayName "Tutor Adobe API (Puerto 8000)" -ErrorAction SilentlyContinue
    if (-not $reglaExistente) {
        New-NetFirewallRule `
            -DisplayName "Tutor Adobe API (Puerto 8000)" `
            -Direction Inbound `
            -Protocol TCP `
            -LocalPort 8000 `
            -Profile Private `
            -Action Allow | Out-Null
        Write-Host "  + Regla de Firewall creada para puerto 8000 (red Privada)." -ForegroundColor Green
    } else {
        Write-Host "  + Regla de Firewall ya existente." -ForegroundColor Green
    }
} else {
    Write-Host "  ! Ejecuta PowerShell como Administrador si necesitas abrir el puerto 8000 en el Firewall para el aula." -ForegroundColor DarkYellow
}

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host "  Instalacion completada." -ForegroundColor Green
Write-Host "  1) Reinicia Ollama desde la bandeja del sistema (para aplicar variables)." -ForegroundColor White
Write-Host "  2) Haz doble clic en 'iniciar_tutor.bat' para encender el servidor." -ForegroundColor White
Write-Host "============================================================`n" -ForegroundColor Green
