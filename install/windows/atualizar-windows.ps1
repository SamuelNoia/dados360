#requires -Version 5.1
<#
.SYNOPSIS
  Atualiza o Dados360 no Windows baixando o codigo mais recente do GitHub.

.DESCRIPTION
  Baixa o install.ps1 atualizado, executa-o apontando para a instalacao
  existente e reconstroi o container. A pasta data, o .env e os XMLs sao
  preservados.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install\windows\atualizar-windows.ps1
#>
param(
  [string]$InstallDir = "",
  [switch]$NoBrowser,
  [switch]$SemPausa
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = "SamuelNoia/dados360"
$RawInstaller = "https://raw.githubusercontent.com/$Repo/main/install.ps1"

function Write-Info([string]$Message) {
  Write-Host "    $Message" -ForegroundColor Gray
}

function Write-Ok([string]$Message) {
  Write-Host " OK  $Message" -ForegroundColor Green
}

function Write-Fail([string]$Message) {
  Write-Host " ERRO $Message" -ForegroundColor Red
}

function Get-InstallDir {
  if ($InstallDir) { return [IO.Path]::GetFullPath($InstallDir) }
  $root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
  if (Test-Path -LiteralPath (Join-Path $root "compose.yaml")) { return $root }
  return (Join-Path $env:USERPROFILE "Dados360")
}

$target = Get-InstallDir
Write-Host ""
Write-Host "  Dados360 - atualizacao" -ForegroundColor Cyan
Write-Info "Instalacao: $target"

if (-not (Test-Path -LiteralPath (Join-Path $target "compose.yaml"))) {
  Write-Fail "Instalacao nao encontrada em $target. Rode o INSTALAR.cmd primeiro."
  if (-not $SemPausa) { Read-Host "Enter para fechar" }
  exit 1
}

$temp = Join-Path $env:TEMP ("dados360-update-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $temp | Out-Null

try {
  $installer = Join-Path $temp "install.ps1"
  Write-Info "Baixando o instalador atualizado..."
  Invoke-WebRequest -Uri $RawInstaller -OutFile $installer -UseBasicParsing

  Write-Info "Baixando e aplicando a versao mais recente..."
  Push-Location $temp
  try {
    $installerArgs = @(
      "-NoProfile",
      "-ExecutionPolicy", "Bypass",
      "-File", $installer,
      "-InstallDir", $target,
      "-Recreate",
      "-NoBrowser"
    )
    & powershell @installerArgs
    if ($LASTEXITCODE -ne 0) {
      throw "O instalador retornou codigo $LASTEXITCODE."
    }
  } finally {
    Pop-Location
  }

  Write-Ok "Atualizacao concluida. Os dados existentes foram preservados."
  Write-Info "Abra o painel e use Ctrl+Shift+R para limpar o cache do navegador."
} catch {
  Write-Fail $_.Exception.Message
  Write-Info "Seus XMLs e importacoes nao foram removidos."
  if (-not $SemPausa) { Read-Host "Enter para fechar" }
  exit 1
} finally {
  Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
}

if (-not $SemPausa) { Read-Host "Enter para fechar" }
