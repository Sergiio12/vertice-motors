<#
.SYNOPSIS
    Prepara, sincroniza y arranca el backend de VÉRTICE Motors (Django + DRF).

.DESCRIPTION
    Ejecuta automáticamente todos los pasos necesarios tras realizar cambios en el código:
      1. Opcionalmente descarga cambios de Git (-Pull).
      2. Crea o activa el entorno virtual Python (.venv).
      3. Crea el archivo .env local con claves criptográficas únicas si aún no existe.
      4. Instala o actualiza dependencias pip solo si cambiaron requirements*.txt (o con -ForceInstall).
      5. Genera migraciones si cambiaron modelos (models.py) y aplica migrate.
      6. Sincroniza roles y configuración base (seed_vertice, con datos demo en el primer arranque o con -DemoData).
      7. Verifica el estado de Django y la cadena de auditoría SHA-256 (y ejecuta ruff + pytest si se pasa -Check).
      8. Libera instancias previas de Python en el puerto indicado y levanta runserver.

.EXAMPLE
    .\arrancar-backend.ps1

.EXAMPLE
    .\arrancar-backend.ps1 -Pull -Check

.EXAMPLE
    .\arrancar-backend.ps1 -DemoData

.EXAMPLE
    .\arrancar-backend.ps1 -ResetLocalDb
#>
[CmdletBinding()]
param(
    [switch]$Pull,
    [switch]$DemoData,
    [switch]$NoDemoData,
    [switch]$ResetLocalDb,
    [switch]$Check,
    [switch]$ForceInstall,
    [switch]$NoKillPort,
    [string]$BindHost = "127.0.0.1",
    [int]$Port = 8000
)

Set-StrictMode -Version Latest
$global:LASTEXITCODE = 0
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$IsWinPlatform = ($env:OS -eq "Windows_NT") -or ([System.Environment]::OSVersion.Platform -eq "Win32NT")
$RepoRoot = $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$VenvDir = Join-Path $RepoRoot ".venv"

function Write-Step {
    param([string]$Tag, [string]$Message)
    Write-Host ""
    Write-Host "[$Tag] $Message" -ForegroundColor Cyan
}

function Write-Ok {
    param([string]$Message)
    Write-Host "  OK  $Message" -ForegroundColor Green
}

function Write-WarnMsg {
    param([string]$Message)
    Write-Host "  AVISO  $Message" -ForegroundColor Yellow
}

function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [string[]]$Arguments = @(),
        [string]$ErrorMessage = "El comando falló."
    )
    $prevPref = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        & $FilePath @Arguments
        $exitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $prevPref
    }
    if ($exitCode -ne 0) {
        throw "$ErrorMessage (código de salida: $exitCode)"
    }
}

function Get-CombinedSha256 {
    param([string[]]$Paths)
    $parts = @()
    foreach ($p in $Paths) {
        if (Test-Path -LiteralPath $p) {
            $hash = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash
            $parts += "$([System.IO.Path]::GetFileName($p)):$hash"
        }
    }
    return ($parts -join "|")
}

function Resolve-SystemPython {
    $candidates = @(
        @{ Exe = "py"; BaseArgs = @("-3.11") },
        @{ Exe = "py"; BaseArgs = @("-3") },
        @{ Exe = "python3"; BaseArgs = @() },
        @{ Exe = "python"; BaseArgs = @() }
    )
    foreach ($cand in $candidates) {
        $cmd = Get-Command $cand.Exe -ErrorAction SilentlyContinue
        if ($null -eq $cmd) {
            continue
        }
        $prevPref = $ErrorActionPreference
        try {
            $ErrorActionPreference = "Continue"
            $checkArgs = @() + $cand.BaseArgs + @("-c", "import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)")
            & $cand.Exe @checkArgs *> $null
            if ($LASTEXITCODE -eq 0) {
                return $cand
            }
        }
        catch {
            # Continuar probando el siguiente candidato
        }
        finally {
            $ErrorActionPreference = $prevPref
        }
    }
    throw "No se encontró Python 3.11 o superior en el PATH. Instálalo desde https://www.python.org/downloads/ marcando 'Add Python to PATH'."
}

function Stop-StaleBackendPort {
    param([int]$TargetPort)
    if (-not $IsWinPlatform -or $NoKillPort) {
        return
    }
    $getNetCmd = Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue
    if ($null -eq $getNetCmd) {
        return
    }
    try {
        $listeners = @(Get-NetTCPConnection -LocalPort $TargetPort -State Listen -ErrorAction SilentlyContinue)
        $pids = @($listeners | Select-Object -ExpandProperty OwningProcess -Unique)
        foreach ($procId in $pids) {
            if (-not $procId -or $procId -eq $PID) {
                continue
            }
            $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
            if ($null -eq $proc) {
                continue
            }
            if ($proc.ProcessName -match "^python") {
                Write-WarnMsg "Cerrando instancia previa de Python ($($proc.ProcessName), PID $procId) en el puerto $TargetPort..."
                Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
                Start-Sleep -Milliseconds 400
            }
            else {
                throw "El puerto $TargetPort está ocupado por '$($proc.ProcessName)' (PID $procId). Ciérralo o ejecuta .\arrancar-backend.ps1 -Port 8001."
            }
        }
    }
    catch {
        if ($_.Exception.Message -like "*está ocupado por*") {
            throw
        }
    }
}

Push-Location $RepoRoot
try {
    Write-Host "==============================================================" -ForegroundColor DarkGreen
    Write-Host "  VÉRTICE Motors — Arranque automatizado del Backend (API)    " -ForegroundColor Green
    Write-Host "==============================================================" -ForegroundColor DarkGreen

    if (-not (Test-Path -LiteralPath (Join-Path $BackendDir "manage.py"))) {
        throw "No se encontró backend\manage.py en '$RepoRoot'."
    }

    # 1. Actualización opcional desde Git
    if ($Pull) {
        Write-Step "1/7" "Descargando últimos cambios de Git..."
        Invoke-Native -FilePath "git" -Arguments @("pull", "--ff-only") -ErrorMessage "No se pudo completar 'git pull --ff-only'"
        Write-Ok "Repositorio actualizado."
    }
    else {
        Write-Step "1/7" "Comprobando repositorio local (usa -Pull si quieres hacer git pull)..."
        Write-Ok "Raíz detectada: $RepoRoot"
    }

    # 2. Entorno virtual (.venv)
    Write-Step "2/7" "Preparando entorno virtual Python (.venv)..."
    if ($IsWinPlatform) {
        $VenvPython = Join-Path $VenvDir "Scripts\python.exe"
        $VenvScriptsDir = Join-Path $VenvDir "Scripts"
    }
    else {
        $VenvPython = Join-Path $VenvDir "bin/python"
        $VenvScriptsDir = Join-Path $VenvDir "bin"
    }

    if (-not (Test-Path -LiteralPath $VenvPython)) {
        $sysPy = Resolve-SystemPython
        Write-Host "  Creando entorno virtual en $VenvDir..."
        $venvArgs = @() + $sysPy.BaseArgs + @("-m", "venv", $VenvDir)
        Invoke-Native -FilePath $sysPy.Exe -Arguments $venvArgs -ErrorMessage "No se pudo crear el entorno virtual .venv"
    }

    $env:VIRTUAL_ENV = $VenvDir
    $pathSep = [System.IO.Path]::PathSeparator
    if (-not (($env:PATH -split [regex]::Escape($pathSep)) -contains $VenvScriptsDir)) {
        $env:PATH = "$VenvScriptsDir$pathSep$env:PATH"
    }
    Write-Ok "Intérprete activo: $VenvPython"

    # 3. Configuración .env local
    Write-Step "3/7" "Verificando variables de entorno (.env)..."
    $EnvFile = Join-Path $RepoRoot ".env"
    $EnvExample = Join-Path $RepoRoot ".env.example"
    $SqliteDb = Join-Path $BackendDir "db.sqlite3"
    $FirstDatabaseBoot = -not (Test-Path -LiteralPath $SqliteDb)

    if (-not (Test-Path -LiteralPath $EnvFile)) {
        if ((Test-Path -LiteralPath $EnvExample) -and $FirstDatabaseBoot) {
            $rawTemplate = [System.IO.File]::ReadAllText($EnvExample, [System.Text.Encoding]::UTF8)
            $secretKey = (& $VenvPython -c "import secrets; print(secrets.token_urlsafe(50))").Trim()
            $fieldKey = (& $VenvPython -c "import secrets; print(secrets.token_urlsafe(50))").Trim()
            $generatedEnv = $rawTemplate.Replace(
                "CHANGE_ME_GENERATE_CRYPTOGRAPHIC_KEY_MIN_50_CHARS",
                $secretKey
            ).Replace(
                "CHANGE_ME_GENERATE_SEPARATE_FIELD_AEAD_KEY_MIN_50_CHARS",
                $fieldKey
            )
            $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
            [System.IO.File]::WriteAllText($EnvFile, $generatedEnv, $utf8NoBom)
            Write-Ok "Archivo .env creado automáticamente con claves criptográficas locales únicas."
        }
        else {
            Write-Ok "Usando valores de desarrollo por defecto (base de datos local existente respetada)."
        }
    }
    else {
        Write-Ok "Archivo .env existente detectado y respetado."
    }

    # 4. Instalación/actualización inteligente de dependencias
    Write-Step "4/7" "Comprobando dependencias Python (requirements)..."
    $ReqProd = Join-Path $BackendDir "requirements.txt"
    $ReqDev = Join-Path $BackendDir "requirements-dev.txt"
    $ReqStamp = Join-Path $VenvDir ".vertice-requirements.sha256"
    $TargetReqFile = if (Test-Path -LiteralPath $ReqDev) { $ReqDev } else { $ReqProd }
    $CurrentReqHash = Get-CombinedSha256 -Paths @($ReqProd, $ReqDev)
    $SavedReqHash = if (Test-Path -LiteralPath $ReqStamp) {
        ([System.IO.File]::ReadAllText($ReqStamp, [System.Text.Encoding]::UTF8)).Trim()
    }
    else {
        ""
    }

    $prevPref = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        & $VenvPython -c "import django, rest_framework, cryptography" *> $null
        $corePackagesReady = ($LASTEXITCODE -eq 0)
    }
    finally {
        $ErrorActionPreference = $prevPref
    }

    if ($ForceInstall -or (-not $corePackagesReady) -or ($CurrentReqHash -ne $SavedReqHash)) {
        Write-Host "  Instalando/actualizando paquetes desde $([System.IO.Path]::GetFileName($TargetReqFile))..."
        Invoke-Native -FilePath $VenvPython -Arguments @("-m", "pip", "install", "--upgrade", "pip") -ErrorMessage "Falló la actualización de pip"
        Invoke-Native -FilePath $VenvPython -Arguments @("-m", "pip", "install", "-r", $TargetReqFile) -ErrorMessage "Falló pip install"
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText($ReqStamp, $CurrentReqHash, $utf8NoBom)
        Write-Ok "Dependencias Python instaladas y sincronizadas."
    }
    else {
        Write-Ok "Dependencias sin cambios (instalación omitida)."
    }

    # 5. Migraciones y sincronización de base de datos
    Set-Location $BackendDir
    Write-Step "5/7" "Sincronizando migraciones y configuración base..."

    $isProdEnv = $false
    if ($env:DJANGO_ENV -and $env:DJANGO_ENV.Trim().ToLower() -eq "production") {
        $isProdEnv = $true
    }
    elseif (Test-Path -LiteralPath $EnvFile) {
        $envRaw = [System.IO.File]::ReadAllText($EnvFile, [System.Text.Encoding]::UTF8)
        if ($envRaw -match "(?m)^\s*DJANGO_ENV\s*=\s*['""]?production['""]?\s*$") {
            $isProdEnv = $true
        }
    }

    if ($ResetLocalDb) {
        if ($isProdEnv) {
            throw "No se permite usar -ResetLocalDb cuando DJANGO_ENV=production."
        }
        Stop-StaleBackendPort -TargetPort $Port
        foreach ($suffix in @("", "-wal", "-shm", "-journal")) {
            $dbTarget = "$SqliteDb$suffix"
            if (Test-Path -LiteralPath $dbTarget) {
                Remove-Item -LiteralPath $dbTarget -Force
            }
        }
        $FirstDatabaseBoot = $true
        Write-Ok "Base de datos SQLite local eliminada para regeneración limpia."
    }

    $prevPref = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        & $VenvPython "manage.py" "makemigrations" "--check" "--dry-run" *> $null
        $needsMakeMigrations = ($LASTEXITCODE -ne 0)
    }
    finally {
        $ErrorActionPreference = $prevPref
    }

    if ($needsMakeMigrations) {
        Write-Host "  Detectados cambios en modelos (models.py). Generando migraciones..."
        Invoke-Native -FilePath $VenvPython -Arguments @("manage.py", "makemigrations") -ErrorMessage "Falló manage.py makemigrations"
    }

    Invoke-Native -FilePath $VenvPython -Arguments @("manage.py", "migrate", "--noinput") -ErrorMessage "Falló manage.py migrate"

    $shouldSeedDemo = (-not $isProdEnv) -and (-not $NoDemoData) -and ($DemoData -or $FirstDatabaseBoot)

    if ($shouldSeedDemo) {
        Write-Host "  Inicializando roles, configuración base y datos locales de demostración..."
        Invoke-Native -FilePath $VenvPython -Arguments @("manage.py", "seed_vertice", "--with-demo-data") -ErrorMessage "Falló seed_vertice --with-demo-data"
    }
    else {
        Invoke-Native -FilePath $VenvPython -Arguments @("manage.py", "seed_vertice") -ErrorMessage "Falló seed_vertice"
    }
    Write-Ok "Base de datos, roles y configuración al día."

    # 6. Verificación de salud e integridad (y tests si se pasa -Check)
    Write-Step "6/7" "Ejecutando comprobaciones de integridad..."
    Invoke-Native -FilePath $VenvPython -Arguments @("manage.py", "check") -ErrorMessage "Falló manage.py check"

    $prevPref = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        $auditOut = & $VenvPython "manage.py" "verify_audit_chain" 2>&1
        $auditCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $prevPref
    }

    if ($auditCode -eq 0) {
        Write-Ok "Cadena de auditoría SHA-256 íntegra."
    }
    elseif ($isProdEnv -or $Check) {
        if ($auditOut) {
            $auditOut | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
        }
        throw "Falló la verificación de la cadena de auditoría (código de salida: $auditCode)"
    }
    else {
        Write-WarnMsg "La BD local contiene registros antiguos de auditoría de una clave .env o versión previa."
        Write-WarnMsg "El servidor arrancará normalmente. Si quieres regenerar limpia la BD local, ejecuta: .\arrancar-backend.ps1 -ResetLocalDb"
    }

    if ($Check) {
        Write-Host "  Ejecutando linter (ruff) y batería de pruebas (pytest)..."
        Invoke-Native -FilePath $VenvPython -Arguments @("-m", "ruff", "check", "vertice_config", "apps", "tests") -ErrorMessage "Ruff detectó errores de estilo"
        Invoke-Native -FilePath $VenvPython -Arguments @("-m", "pytest", "-q") -ErrorMessage "Fallaron tests de pytest"
    }
    Write-Ok "Comprobaciones superadas correctamente."

    # 7. Arranque del servidor Django
    Write-Step "7/7" "Levantando servidor API en http://${BindHost}:${Port} ..."
    Stop-StaleBackendPort -TargetPort $Port
    Write-Host "  Pulsa Ctrl+C para detener el servidor." -ForegroundColor Gray
    Write-Host ""
    $prevPref = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        & $VenvPython "manage.py" "runserver" "${BindHost}:${Port}"
        $srvCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $prevPref
    }
    if ($srvCode -ne 0 -and $srvCode -ne 130 -and $srvCode -ne -1073741510) {
        throw "El servidor Django se detuvo con error (código de salida: $srvCode)"
    }
    Write-Host ""
    Write-Ok "Servidor backend detenido correctamente."
}
catch {
    Write-Host ""
    Write-Host "[ERROR BACKEND] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
finally {
    Pop-Location
}
