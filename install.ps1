#requires -Version 5.1
<#
.SYNOPSIS
  Instalador do Dados360 para Windows + Docker Desktop.

.DESCRIPTION
  Verifica (e instala, quando possível) o Docker Desktop, baixa a aplicação se
  necessário, configura o .env, constrói a imagem, sobe o container e valida o
  healthcheck. Os XMLs são lidos de uma pasta local e nunca são enviados ao Git.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install.ps1 -XmlPath "C:\NotasFiscais"

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install.ps1 -XmlPath "C:\notas" -Port 8080 -NoBrowser
#>
[CmdletBinding()]
param(
  [string]$XmlPath = "",
  [int]$Port = 0,
  [string]$InstallDir = "",
  [switch]$NoBrowser,
  [switch]$SkipDockerInstall,
  [switch]$Recreate,
  [switch]$DryRun,
  [switch]$Uninstall
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$AppName = "Dados360"
$Repo = "SamuelNoia/dados360"
$Branch = "main"
$DefaultPort = 3600
$ContainerName = "dados360"

function Write-Step([string]$Message) {
  Write-Host ""
  Write-Host "==> $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
  Write-Host " OK  $Message" -ForegroundColor Green
}

function Write-Warn([string]$Message) {
  Write-Host "AVISO $Message" -ForegroundColor Yellow
}

function Fail([string]$Message) {
  Write-Host ""
  Write-Host "ERRO $Message" -ForegroundColor Red
  exit 1
}

function Get-EnvValue([string]$FilePath, [string]$Key) {
  if (-not (Test-Path -LiteralPath $FilePath)) { return "" }
  $line = Get-Content -LiteralPath $FilePath -ErrorAction SilentlyContinue |
    Where-Object { $_ -match "^$([regex]::Escape($Key))=" } |
    Select-Object -Last 1
  if (-not $line) { return "" }
  return ($line -replace "^$([regex]::Escape($Key))=", "").Trim().Trim('"', "'")
}

function Test-DockerCli {
  return [bool](Get-Command docker -ErrorAction SilentlyContinue)
}

function Test-DockerDaemon {
  if (-not (Test-DockerCli)) { return $false }
  & docker info *> $null
  return ($LASTEXITCODE -eq 0)
}

function Refresh-DockerPath {
  $candidates = @()
  if ($env:ProgramFiles) {
    $candidates += (Join-Path $env:ProgramFiles "Docker\Docker\resources\bin")
  }
  $programFilesX86 = [Environment]::GetEnvironmentVariable("ProgramFiles(x86)")
  if ($programFilesX86) {
    $candidates += (Join-Path $programFilesX86 "Docker\Docker\resources\bin")
  }
  foreach ($candidate in $candidates) {
    if ((Test-Path -LiteralPath $candidate) -and ($env:Path -notlike "*$candidate*")) {
      $env:Path = "$candidate;$env:Path"
    }
  }
}

function Wait-DockerDaemon([int]$TimeoutSeconds = 300) {
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  $lastNotice = Get-Date
  while ((Get-Date) -lt $deadline) {
    if (Test-DockerDaemon) { return $true }
    if (((Get-Date) - $lastNotice).TotalSeconds -ge 20) {
      Write-Host "    aguardando o Docker Desktop iniciar..." -ForegroundColor DarkGray
      $lastNotice = Get-Date
    }
    Start-Sleep -Seconds 3
  }
  return $false
}

function Copy-Application([string]$Source, [string]$Destination) {
  New-Item -ItemType Directory -Force -Path $Destination | Out-Null
  $excludeDirs = @(".git", "node_modules", "data", "tmp", "coverage")
  $excludeFiles = @(".env")
  $copyArgs = @(
    $Source,
    $Destination,
    "/E",
    "/R:2",
    "/W:1",
    "/NFL",
    "/NDL",
    "/NJH",
    "/NJS",
    "/NP",
    "/XD"
  ) + $excludeDirs + @("/XF") + $excludeFiles

  & robocopy @copyArgs | Out-Null
  if ($LASTEXITCODE -gt 7) {
    throw "Falha ao copiar os arquivos da aplicação (robocopy $LASTEXITCODE)."
  }
}

# ---------- Localizar a aplicação ----------

$SourceDir = ""
if ($PSScriptRoot -and (Test-Path -LiteralPath (Join-Path $PSScriptRoot "compose.yaml"))) {
  $SourceDir = (Resolve-Path -LiteralPath $PSScriptRoot).Path
} elseif (Test-Path -LiteralPath (Join-Path (Get-Location).Path "compose.yaml")) {
  $SourceDir = (Get-Location).Path
}

if ($InstallDir) {
  $InstallDir = [IO.Path]::GetFullPath($InstallDir)
} elseif ($SourceDir) {
  $InstallDir = $SourceDir
} else {
  $InstallDir = Join-Path $env:USERPROFILE "Dados360"
}

$envFile = Join-Path $InstallDir ".env"
if ($Port -eq 0) {
  $existingPort = Get-EnvValue $envFile "APP_PORT"
  if ($existingPort -match '^\d+$') { $Port = [int]$existingPort } else { $Port = $DefaultPort }
}
if ($Port -lt 1 -or $Port -gt 65535) { Fail "Porta inválida: $Port" }

if (-not $XmlPath) {
  $XmlPath = Get-EnvValue $envFile "XML_DATA_DIR"
}
if (-not $XmlPath) {
  $XmlPath = Join-Path $InstallDir "data\xml"
}
if (Test-Path -LiteralPath $XmlPath) {
  $XmlPath = (Resolve-Path -LiteralPath $XmlPath).Path
} else {
  $XmlPath = [IO.Path]::GetFullPath($XmlPath)
}

$ImportDir = Get-EnvValue $envFile "IMPORT_DATA_DIR"
if (-not $ImportDir) {
  $ImportDir = Join-Path $InstallDir "data\imports"
}
if (Test-Path -LiteralPath $ImportDir) {
  $ImportDir = (Resolve-Path -LiteralPath $ImportDir).Path
} else {
  $ImportDir = [IO.Path]::GetFullPath($ImportDir)
}
$envFile = Join-Path $InstallDir ".env"

$originLabel = if ($SourceDir) { $SourceDir } else { "download de github.com/$Repo" }
$dockerLabel = if (Test-DockerCli) { (& docker --version 2>$null) } else { "será instalado via winget" }

Write-Host ""
Write-Host "  Dados360 — instalador Windows" -ForegroundColor White
Write-Host "  Origem:      $originLabel"
Write-Host "  Instalação:  $InstallDir"
Write-Host "  XMLs:        $XmlPath"
Write-Host "  Importações: $ImportDir"
Write-Host "  Porta:       $Port"
Write-Host "  Docker:      $dockerLabel"

if ($DryRun) {
  Write-Host ""
  Write-Host "  Nenhuma alteração foi feita. Remova -DryRun para instalar." -ForegroundColor Yellow
  Write-Host ""
  exit 0
}

if (-not (Test-Path -LiteralPath $XmlPath)) {
  try {
    New-Item -ItemType Directory -Force -Path $XmlPath | Out-Null
  } catch {
    Fail "Não foi possível criar a pasta de XMLs: $XmlPath"
  }
}

if (-not (Test-Path -LiteralPath $ImportDir)) {
  try {
    New-Item -ItemType Directory -Force -Path $ImportDir | Out-Null
  } catch {
    Fail "Não foi possível criar a pasta de importações: $ImportDir"
  }
}

# ---------- Docker Desktop ----------

Refresh-DockerPath

if (-not (Test-DockerCli)) {
  if ($SkipDockerInstall) {
    Fail "Docker não está instalado e -SkipDockerInstall foi usado."
  }

  $winget = Get-Command winget -ErrorAction SilentlyContinue
  if (-not $winget) {
    Fail "Docker Desktop não está instalado e o winget não está disponível. Instale o Docker Desktop e execute novamente."
  }

  $isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
  )
  if (-not $isAdmin) {
    Fail "Docker Desktop não está instalado. Abra o PowerShell como Administrador e execute este script novamente."
  }

  Write-Step "Instalando Docker Desktop via winget…"
  & winget install --id Docker.DockerDesktop -e --silent --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) {
    Fail "O winget não conseguiu instalar o Docker Desktop (código $LASTEXITCODE). Instale manualmente e execute novamente."
  }
  Refresh-DockerPath
}

if (-not (Test-DockerDaemon)) {
  $desktop = Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"
  if (Test-Path -LiteralPath $desktop) {
    Write-Step "Iniciando Docker Desktop…"
    Start-Process -FilePath $desktop | Out-Null
  } else {
    Fail "Docker Desktop não foi encontrado em $desktop. Instale/reabra o Docker Desktop e execute novamente."
  }

  Write-Host "    aguardando o daemon do Docker (pode levar alguns minutos)…"
  if (-not (Wait-DockerDaemon -TimeoutSeconds 360)) {
    Fail "O Docker Desktop não iniciou. Abra-o manualmente, aceite os termos e execute o script novamente."
  }
}

if (-not (Test-DockerCli)) { Refresh-DockerPath }
& docker compose version *> $null
if ($LASTEXITCODE -ne 0) {
  Fail "Docker Compose não está disponível. Atualize o Docker Desktop e execute novamente."
}

if ($Uninstall) {
  if (-not (Test-Path -LiteralPath (Join-Path $InstallDir "compose.yaml"))) {
    Fail "compose.yaml não encontrado em $InstallDir."
  }
  Write-Step "Parando e removendo o container…"
  Push-Location $InstallDir
  try {
    & docker compose down --remove-orphans
    if ($LASTEXITCODE -ne 0) { Fail "Falha ao remover o container." }
  } finally {
    Pop-Location
  }
  Write-Ok "Container removido. XMLs em $XmlPath e o .env foram preservados."
  exit 0
}

# ---------- Baixar/copiar a aplicação ----------

if (-not $SourceDir) {
  Write-Step "Baixando a aplicação de github.com/$Repo…"
  $tempRoot = Join-Path $env:TEMP ("dados360-install-" + [Guid]::NewGuid().ToString("N"))
  $zipPath = Join-Path $tempRoot "dados360.zip"
  New-Item -ItemType Directory -Force -Path $tempRoot | Out-Null
  try {
    $archiveUrl = "https://github.com/$Repo/archive/refs/heads/$Branch.zip"
    Invoke-WebRequest -Uri $archiveUrl -OutFile $zipPath -UseBasicParsing
    Expand-Archive -LiteralPath $zipPath -DestinationPath $tempRoot -Force
    $SourceDir = Join-Path $tempRoot "dados360-$Branch"
    if (-not (Test-Path -LiteralPath (Join-Path $SourceDir "compose.yaml"))) {
      throw "O pacote baixado não contém compose.yaml."
    }
    Copy-Application -Source $SourceDir -Destination $InstallDir
  } finally {
    Remove-Item -LiteralPath $tempRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
} elseif ([IO.Path]::GetFullPath($SourceDir) -ne [IO.Path]::GetFullPath($InstallDir)) {
  Write-Step "Copiando a aplicação para $InstallDir…"
  Copy-Application -Source $SourceDir -Destination $InstallDir
}

if (-not (Test-Path -LiteralPath (Join-Path $InstallDir "compose.yaml"))) {
  Fail "compose.yaml não encontrado em $InstallDir."
}

New-Item -ItemType Directory -Force -Path (Join-Path $InstallDir "data\xml") | Out-Null
New-Item -ItemType Directory -Force -Path $XmlPath | Out-Null
New-Item -ItemType Directory -Force -Path $ImportDir | Out-Null

Write-Step "Gravando configuração em $envFile…"
$envContent = "APP_PORT=$Port`r`nXML_DATA_DIR='$XmlPath'`r`nIMPORT_DATA_DIR='$ImportDir'`r`n"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText($envFile, $envContent, $utf8NoBom)

$xmlCount = (Get-ChildItem -LiteralPath $XmlPath -Filter *.xml -File -Recurse -ErrorAction SilentlyContinue | Measure-Object).Count
if ($xmlCount -eq 0) {
  Write-Warn "Nenhum XML encontrado em $XmlPath. O painel vai subir vazio até você adicionar notas."
} else {
  Write-Ok "$xmlCount XML(s) encontrados em $XmlPath."
}

# ---------- Subir ----------

Write-Step "Construindo a imagem e subindo o container…"
$composeArgs = @("compose", "up", "-d", "--build", "--remove-orphans")
if ($Recreate) { $composeArgs += "--force-recreate" }

Push-Location $InstallDir
try {
  & docker @composeArgs
  if ($LASTEXITCODE -ne 0) {
    Fail "Falha ao construir/subir o container. Veja as mensagens acima."
  }
} finally {
  Pop-Location
}

Write-Step "Aguardando o healthcheck…"
$healthy = $false
for ($i = 0; $i -lt 75; $i++) {
  $status = (& docker inspect --format '{{.State.Health.Status}}' $ContainerName 2>$null)
  if ($status -eq "healthy") {
    $healthy = $true
    break
  }
  Start-Sleep -Seconds 2
}

if (-not $healthy) {
  Write-Warn "O healthcheck não ficou saudável. Últimas linhas do log:"
  Push-Location $InstallDir
  try { & docker compose logs --tail=80 } finally { Pop-Location }
  Fail "Falha ao iniciar. Verifique as permissões de leitura dos XMLs e se a porta $Port está livre."
}

$url = "http://localhost:$Port"
try {
  $health = Invoke-RestMethod -Uri "$url/api/health" -TimeoutSec 10 -UseBasicParsing
  Write-Ok "API respondeu: $($health.dataset.invoices) nota(s), $($health.dataset.items) item(ns)."
} catch {
  Write-Warn "O healthcheck do container passou, mas a API não respondeu em $url."
}

Write-Host ""
Write-Host "$AppName instalado e saudável." -ForegroundColor Green
Write-Host "  Painel:     $url"
Write-Host ("  XMLs:       {0} ({1} arquivo(s))" -f $XmlPath, $xmlCount)
Write-Host "  Importações: $ImportDir"
Write-Host "  Compose:    $(Join-Path $InstallDir 'compose.yaml')"
Write-Host "  Container:  $ContainerName"
Write-Host ""
Write-Host "Comandos úteis:"
Write-Host "  cd `"$InstallDir`""
Write-Host "  docker compose logs -f"
Write-Host "  docker compose down"
Write-Host "  Invoke-RestMethod -Method Post $url/api/reload"
Write-Host ""

if (-not $NoBrowser) {
  Start-Process $url
}
