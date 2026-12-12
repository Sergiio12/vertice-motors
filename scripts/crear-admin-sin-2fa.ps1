<#
.SYNOPSIS
    Crea o actualiza una cuenta de administrador SIN verificación en dos pasos (2FA).

.DESCRIPTION
    Envuelve el comando interno create_admin_no_mfa de Django. Por defecto:
      - Crea o actualiza la cuenta con rol admin, is_staff e is_superuser.
      - Desactiva MFA y borra el secreto TOTP y los códigos de respaldo.
      - Publica security_critical.require_admin_mfa=false para que el login no exija TOTP.
      - Registra la creación y el cambio de política en la auditoría.

    Es una herramienta de soporte local. No uses -AllowProduction salvo decisión
    consciente del operador.

.PARAMETER Email
    Correo de la cuenta administrativa. Obligatorio.

.PARAMETER FullName
    Nombre visible. Por defecto: "Administrador local sin 2FA".

.PARAMETER Password
    Contraseña. Si se omite, se genera una contraseña aleatoria segura.

.PARAMETER KeepAdminMfaPolicy
    No desactiva la política global de MFA administrativo. La cuenta seguirá sin
    secreto TOTP, pero el login pedirá configurarlo si la política está activa.

.PARAMETER AllowProduction
    Permite crear la cuenta en producción. Requiere decisión explícita.

.EXAMPLE
    .\scripts\crear-admin-sin-2fa.ps1 -Email direccion@cliente.es

.EXAMPLE
    .\scripts\crear-admin-sin-2fa.ps1 -Email direccion@cliente.es -Password "MiClaveSegura!2026"
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Email,

    [string]$FullName = "Administrador local sin 2FA",

    [string]$Password,

    [switch]$KeepAdminMfaPolicy,

    [switch]$AllowProduction
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$env:PYTHONIOENCODING = "utf-8"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$VenvPython = Join-Path $RepoRoot ".venv\Scripts\python.exe"
$ManagePy = Join-Path $RepoRoot "backend\manage.py"

if (-not (Test-Path -LiteralPath $VenvPython)) {
    throw "No se encontró el entorno virtual en '$VenvPython'. Ejecuta primero .\arrancar-backend.ps1."
}
if (-not (Test-Path -LiteralPath $ManagePy)) {
    throw "No se encontró '$ManagePy'."
}
if ($Email -notmatch '^[^@\s]+@[^@\s]+\.[^@\s]+$') {
    throw "El correo '$Email' no tiene un formato válido."
}
if ($Password -and $Password.Length -lt 10) {
    throw "La contraseña debe tener al menos 10 caracteres."
}

$commandArgs = @(
    "create_admin_no_mfa",
    "--email", $Email,
    "--full-name", $FullName
)
if ($Password) {
    $commandArgs += @("--password", $Password)
}
if (-not $KeepAdminMfaPolicy) {
    $commandArgs += "--disable-admin-mfa-policy"
}
if ($AllowProduction) {
    $commandArgs += "--allow-production"
}

Write-Host ""
Write-Host "VÉRTICE Motors — Crear administrador sin 2FA" -ForegroundColor Green
Write-Host "AVISO: esta cuenta podrá entrar sin segundo factor. Cambia la contraseña tras el primer acceso." -ForegroundColor Yellow
Write-Host ""

& $VenvPython $ManagePy @commandArgs
if ($LASTEXITCODE -ne 0) {
    throw "El comando de creación falló con código de salida $LASTEXITCODE."
}

Write-Host ""
Write-Host "Listo. Accede en /acceso con el EMAIL y PASSWORD indicados." -ForegroundColor Green
if ($KeepAdminMfaPolicy) {
    Write-Host "La política global de MFA sigue activa: el login pedirá configurar TOTP." -ForegroundColor Yellow
}
