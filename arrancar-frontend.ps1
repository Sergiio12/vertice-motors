<#
.SYNOPSIS
    Prepara, sincroniza y arranca el frontend de VÉRTICE Motors (React + TypeScript + Vite).

.DESCRIPTION
    Ejecuta automáticamente todos los pasos necesarios tras realizar cambios en el código:
      1. Opcionalmente descarga cambios de Git (-Pull).
      2. Verifica Node.js y npm.
      3. Instala o actualiza dependencias npm solo si cambiaron package.json / package-lock.json (o con -ForceInstall).
      4. Limpia automáticamente la caché de Vite (.vite) si cambiaron vite.config.ts o tsconfig*.json.
      5. Opcionalmente ejecuta validación completa TypeScript + tests + build (-Check).
      6. Libera instancias previas de Node en el puerto destino para garantizar el puerto 5173 (CORS/CSRF).
      7. Comprueba si el backend API está escuchando en 127.0.0.1:8000 y arranca el servidor Vite.

.EXAMPLE
    .\arrancar-frontend.ps1

.EXAMPLE
    .\arrancar-frontend.ps1 -Check -OpenBrowser

.EXAMPLE
    .\arrancar-frontend.ps1 -PreviewProd
#>
[CmdletBinding()]
param(
    [switch]$Pull,
    [switch]$Check,
    [switch]$ForceInstall,
    [switch]$PreviewProd,
    [switch]$OpenBrowser,
    [switch]$NoKillPort,
    [string]$BindHost = "0.0.0.0",
    [int]$Port = 0,
    [int]$ApiPort = 8000
)

Set-StrictMode -Version Latest
$global:LASTEXITCODE = 0
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$IsWinPlatform = ($env:OS -eq "Windows_NT") -or ([System.Environment]::OSVersion.Platform -eq "Win32NT")
$RepoRoot = $PSScriptRoot
$FrontendDir = Join-Path $RepoRoot "frontend"

if ($Port -le 0) {
    $Port = if ($PreviewProd) { 4173 } else { 5173 }
}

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

function Test-TcpPortOpen {
    param([string]$TargetHost, [int]$TargetPort, [int]$TimeoutMs = 450)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect($TargetHost, $TargetPort, $null, $null)
        $connected = $async.AsyncWaitHandle.WaitOne($TimeoutMs, $false)
        if (-not $connected) {
            return $false
        }
        $client.EndConnect($async)
        return $true
    }
    catch {
        return $false
    }
    finally {
        $client.Close()
    }
}

function Stop-StaleFrontendPort {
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
            if ($proc.ProcessName -eq "node") {
                Write-WarnMsg "Cerrando instancia previa de Node.js (PID $procId) en el puerto $TargetPort..."
                Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
                Start-Sleep -Milliseconds 400
            }
            else {
                throw "El puerto $TargetPort está ocupado por '$($proc.ProcessName)' (PID $procId). Ciérralo antes de continuar."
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
    Write-Host "  VÉRTICE Motors — Arranque automatizado del Frontend (Web)   " -ForegroundColor Green
    Write-Host "==============================================================" -ForegroundColor DarkGreen

    $PkgJson = Join-Path $FrontendDir "package.json"
    if (-not (Test-Path -LiteralPath $PkgJson)) {
        throw "No se encontró frontend\package.json en '$RepoRoot'."
    }

    # 1. Actualización opcional desde Git
    if ($Pull) {
        Write-Step "1/6" "Descargando últimos cambios de Git..."
        Invoke-Native -FilePath "git" -Arguments @("pull", "--ff-only") -ErrorMessage "No se pudo completar 'git pull --ff-only'"
        Write-Ok "Repositorio actualizado."
    }
    else {
        Write-Step "1/6" "Comprobando repositorio local (usa -Pull si quieres hacer git pull)..."
        Write-Ok "Carpeta frontend detectada: $FrontendDir"
    }

    # 2. Verificación de Node.js y npm
    Write-Step "2/6" "Verificando entorno Node.js y npm..."
    $NodeCmd = Get-Command "node" -ErrorAction SilentlyContinue
    if ($null -eq $NodeCmd) {
        throw "No se encontró Node.js en el PATH. Instala Node.js LTS (v20/v22) desde https://nodejs.org/."
    }
    $NpmExe = if ($IsWinPlatform -and (Get-Command "npm.cmd" -ErrorAction SilentlyContinue)) {
        "npm.cmd"
    }
    elseif (Get-Command "npm" -ErrorAction SilentlyContinue) {
        "npm"
    }
    else {
        throw "No se encontró 'npm' en el PATH."
    }

    $nodeVer = (& node -v).Trim()
    $npmVer = (& $NpmExe -v).Trim()
    Write-Ok "Node $nodeVer · npm $npmVer"

    # 3. Sincronización inteligente de node_modules
    Set-Location $FrontendDir
    Write-Step "3/6" "Comprobando dependencias npm (package.json)..."
    $PkgLock = Join-Path $FrontendDir "package-lock.json"
    $NodeModulesDir = Join-Path $FrontendDir "node_modules"
    $VitePkgDir = Join-Path $NodeModulesDir "vite"
    $NpmStamp = Join-Path $NodeModulesDir ".vertice-npm.sha256"

    $CurrentNpmHash = Get-CombinedSha256 -Paths @($PkgJson, $PkgLock)
    $SavedNpmHash = if (Test-Path -LiteralPath $NpmStamp) {
        ([System.IO.File]::ReadAllText($NpmStamp, [System.Text.Encoding]::UTF8)).Trim()
    }
    else {
        ""
    }

    if ($ForceInstall -or (-not (Test-Path -LiteralPath $VitePkgDir)) -or ($CurrentNpmHash -ne $SavedNpmHash)) {
        if ((-not (Test-Path -LiteralPath $NodeModulesDir)) -and (Test-Path -LiteralPath $PkgLock) -and (-not $ForceInstall)) {
            Write-Host "  Instalando dependencias limpias con 'npm ci'..."
            Invoke-Native -FilePath $NpmExe -Arguments @("ci") -ErrorMessage "Falló 'npm ci'"
        }
        else {
            Write-Host "  Sincronizando dependencias con 'npm install'..."
            Invoke-Native -FilePath $NpmExe -Arguments @("install") -ErrorMessage "Falló 'npm install'"
        }
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText($NpmStamp, $CurrentNpmHash, $utf8NoBom)
        Write-Ok "Paquetes npm instalados y sincronizados."
    }
    else {
        Write-Ok "Dependencias npm sin cambios (instalación omitida)."
    }

    # 4. Limpieza automática de caché de Vite si cambió la configuración
    Write-Step "4/6" "Verificando configuración de compilación y caché Vite..."
    $ConfigStamp = Join-Path $NodeModulesDir ".vertice-vitecfg.sha256"
    $ConfigFiles = @(
        (Join-Path $FrontendDir "vite.config.ts"),
        (Join-Path $FrontendDir "tsconfig.json"),
        (Join-Path $FrontendDir "tsconfig.app.json")
    )
    $CurrentCfgHash = Get-CombinedSha256 -Paths $ConfigFiles
    $SavedCfgHash = if (Test-Path -LiteralPath $ConfigStamp) {
        ([System.IO.File]::ReadAllText($ConfigStamp, [System.Text.Encoding]::UTF8)).Trim()
    }
    else {
        ""
    }

    if ($CurrentCfgHash -ne $SavedCfgHash) {
        $ViteCacheDir = Join-Path $NodeModulesDir ".vite"
        if (Test-Path -LiteralPath $ViteCacheDir) {
            Remove-Item -LiteralPath $ViteCacheDir -Recurse -Force -ErrorAction SilentlyContinue
            Write-Host "  Caché previa de Vite limpiada tras cambio de configuración."
        }
        if (Test-Path -LiteralPath $NodeModulesDir) {
            $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
            [System.IO.File]::WriteAllText($ConfigStamp, $CurrentCfgHash, $utf8NoBom)
        }
    }
    Write-Ok "Configuración de Vite preparada."

    # 5. Validación opcional (-Check) o compilación previa (-PreviewProd)
    if ($Check) {
        Write-Step "5/6" "Ejecutando verificación estricta (typecheck + tests + build)..."
        Invoke-Native -FilePath $NpmExe -Arguments @("run", "typecheck") -ErrorMessage "Falló 'npm run typecheck'"
        Invoke-Native -FilePath $NpmExe -Arguments @("test") -ErrorMessage "Fallaron los tests de frontend"
        Invoke-Native -FilePath $NpmExe -Arguments @("run", "build") -ErrorMessage "Falló 'npm run build'"
        Write-Ok "Tipado, tests y compilación verificados sin errores."
    }
    elseif ($PreviewProd) {
        Write-Step "5/6" "Compilando bundle de producción ('npm run build')..."
        Invoke-Native -FilePath $NpmExe -Arguments @("run", "build") -ErrorMessage "Falló 'npm run build'"
        Write-Ok "Bundle de producción generado en frontend/dist."
    }
    else {
        Write-Step "5/6" "Modo desarrollo rápido activo (usa -Check para pasar tests y build antes de arrancar)."
    }

    # 6. Comprobación del Backend y arranque de Vite
    Write-Step "6/6" "Levantando interfaz web en http://localhost:${Port} ..."
    Stop-StaleFrontendPort -TargetPort $Port

    if (-not (Test-TcpPortOpen -TargetHost "127.0.0.1" -TargetPort $ApiPort)) {
        Write-WarnMsg "El backend aún no responde en 127.0.0.1:${ApiPort}. Recuerda ejecutar .\arrancar-backend.ps1 en otra consola de PowerShell."
    }
    else {
        Write-Ok "Backend detectado activo en http://127.0.0.1:${ApiPort}."
    }

    Write-Host "  Pulsa Ctrl+C para detener el servidor." -ForegroundColor Gray
    Write-Host ""

    $viteArgs = if ($PreviewProd) {
        @("run", "preview", "--", "--host", $BindHost, "--port", "$Port", "--strictPort")
    }
    else {
        @("run", "dev", "--", "--host", $BindHost, "--port", "$Port", "--strictPort")
    }
    if ($OpenBrowser) {
        $viteArgs += "--open"
    }

    $prevPref = $ErrorActionPreference
    try {
        $ErrorActionPreference = "Continue"
        & $NpmExe @viteArgs
        $srvCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $prevPref
    }
    if ($srvCode -ne 0 -and $srvCode -ne 130 -and $srvCode -ne -1073741510) {
        throw "El servidor frontend se detuvo con error (código de salida: $srvCode)"
    }
    Write-Host ""
    Write-Ok "Servidor frontend detenido correctamente."
}
catch {
    Write-Host ""
    Write-Host "[ERROR FRONTEND] $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
finally {
    Pop-Location
}
