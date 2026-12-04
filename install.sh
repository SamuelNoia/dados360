#!/usr/bin/env bash
#
# Dados360 — instalador para Linux + Docker
# https://github.com/SamuelNoia/dados360
#
# Uso:
#   sudo bash install.sh --xml-dir /srv/nfe
#   curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install.sh \
#     | sudo bash -s -- --xml-dir /srv/nfe
#
set -Eeuo pipefail

APP_NAME="Dados360"
REPO="SamuelNoia/dados360"
BRANCH="main"
DEFAULT_PORT="3600"
DEFAULT_INSTALL_DIR="/opt/dados360"
COMPOSE_PROJECT="dados360"

XML_DIR_ARG=""
PORT_ARG=""
INSTALL_DIR_ARG=""
SKIP_DOCKER_INSTALL=0
DRY_RUN=0
UNINSTALL=0

if [[ -t 1 ]]; then
  C_RESET=$'\033[0m'; C_CYAN=$'\033[36m'; C_GREEN=$'\033[32m'; C_YELLOW=$'\033[33m'; C_RED=$'\033[31m'; C_BOLD=$'\033[1m'
else
  C_RESET=""; C_CYAN=""; C_GREEN=""; C_YELLOW=""; C_RED=""; C_BOLD=""
fi

log() { printf '%s==>%s %s\n' "$C_CYAN" "$C_RESET" "$*"; }
ok() { printf '%s OK %s %s\n' "$C_GREEN" "$C_RESET" "$*"; }
warn() { printf '%sAVISO%s %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2; }
die() { printf '%sERRO%s %s\n' "$C_RED" "$C_RESET" "$*" >&2; exit 1; }
show_command() { printf '    %s[dry-run]%s %s\n' "$C_YELLOW" "$C_RESET" "$*"; }

usage() {
  cat <<'EOF'
Dados360 — instalação em um comando (Linux + Docker)

Uso:
  sudo bash install.sh [opções]

Opções:
  --xml-dir CAMINHO     Pasta com os XMLs de NF-e (padrão: <install-dir>/data/xml)
  --port PORTA          Porta publicada no host (padrão: 3600 ou APP_PORT do .env)
  --install-dir CAMINHO Onde instalar a aplicação (padrão: pasta atual do projeto
                        ou /opt/dados360 quando o script é baixado sozinho)
  --skip-docker-install Não instala Docker/Compose; falha se não estiverem prontos
  --dry-run             Mostra o plano completo sem alterar nada
  --uninstall           Para e remove o container (XMLs e .env são preservados)
  -h, --help            Mostra esta ajuda

Exemplos:
  sudo bash install.sh --xml-dir /srv/nfe
  sudo bash install.sh --xml-dir /srv/nfe --port 8080
  bash install.sh --dry-run --xml-dir ./data/xml

O instalador:
  1. instala Docker Engine + Compose plugin quando necessário (distribuições suportadas);
  2. baixa/copia a aplicação, se necessário;
  3. grava o .env com a pasta de XMLs e a porta;
  4. constrói a imagem e sobe o container com healthcheck;
  5. valida /api/health e exibe a URL.

Os XMLs são montados como somente leitura e nunca são copiados para o Git.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --xml-dir)
      [[ $# -ge 2 ]] || die "--xml-dir exige um caminho."
      XML_DIR_ARG="$2"; shift 2 ;;
    --port)
      [[ $# -ge 2 ]] || die "--port exige um número."
      PORT_ARG="$2"; shift 2 ;;
    --install-dir)
      [[ $# -ge 2 ]] || die "--install-dir exige um caminho."
      INSTALL_DIR_ARG="$2"; shift 2 ;;
    --skip-docker-install)
      SKIP_DOCKER_INSTALL=1; shift ;;
    --dry-run)
      DRY_RUN=1; shift ;;
    --uninstall)
      UNINSTALL=1; shift ;;
    -h|--help)
      usage; exit 0 ;;
    *)
      die "Opção desconhecida: $1 (use --help)." ;;
  esac
done

[[ "$(uname -s)" == "Linux" ]] || die "Este instalador é para Linux. No Windows, use install.ps1."

SUDO=()
if [[ $EUID -ne 0 ]]; then
  command -v sudo >/dev/null 2>&1 || die "Execute como root ou instale sudo."
  SUDO=(sudo)
fi

TARGET_USER="${SUDO_USER:-$(id -un)}"
TARGET_GROUP="$(id -gn "$TARGET_USER" 2>/dev/null || printf '%s' "$TARGET_USER")"

abs_path() {
  local input="$1" resolved
  [[ "$input" == /* ]] || input="$PWD/$input"
  if [[ -d "$input" ]]; then
    (cd "$input" && pwd)
    return 0
  fi
  if command -v realpath >/dev/null 2>&1; then
    if resolved="$(realpath -m "$input" 2>/dev/null)"; then
      printf '%s\n' "$resolved"
      return 0
    fi
  fi
  printf '%s\n' "${input%/}"
}

read_env_value() {
  local key="$1" file="$2"
  [[ -f "$file" ]] || return 0
  sed -n "s/^${key}=//p" "$file" | tail -n 1 | tr -d '\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
}

ensure_dir() {
  local dir="$1"
  if [[ ! -d "$dir" ]]; then
    if (( DRY_RUN )); then show_command "mkdir -p $dir"; else "${SUDO[@]}" mkdir -p "$dir"; fi
  fi
}

TMP_DIRS=()
cleanup() {
  local dir
  for dir in "${TMP_DIRS[@]:-}"; do
    [[ -n "$dir" ]] && rm -rf "$dir" 2>/dev/null || true
  done
}
trap cleanup EXIT

# ---------- Localizar a aplicação ----------

SOURCE_DIR=""
if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
  candidate="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  [[ -f "$candidate/compose.yaml" ]] && SOURCE_DIR="$candidate"
fi
if [[ -z "$SOURCE_DIR" && -f "$PWD/compose.yaml" ]]; then
  SOURCE_DIR="$PWD"
fi

if [[ -n "$INSTALL_DIR_ARG" ]]; then
  INSTALL_DIR="$(abs_path "$INSTALL_DIR_ARG")"
elif [[ -n "$SOURCE_DIR" ]]; then
  INSTALL_DIR="$SOURCE_DIR"
else
  INSTALL_DIR="$DEFAULT_INSTALL_DIR"
fi

if [[ -z "$PORT_ARG" ]]; then
  PORT="$(read_env_value APP_PORT "$INSTALL_DIR/.env")"
  PORT="${PORT:-$DEFAULT_PORT}"
else
  PORT="$PORT_ARG"
fi
if [[ ! "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1 || PORT > 65535 )); then
  die "Porta inválida: $PORT"
fi

if [[ -n "$XML_DIR_ARG" ]]; then
  XML_DIR="$(abs_path "$XML_DIR_ARG")"
elif [[ -n "$(read_env_value XML_DATA_DIR "$INSTALL_DIR/.env")" ]]; then
  XML_DIR="$(read_env_value XML_DATA_DIR "$INSTALL_DIR/.env")"
else
  XML_DIR="$INSTALL_DIR/data/xml"
fi

if [[ -n "$(read_env_value IMPORT_DATA_DIR "$INSTALL_DIR/.env")" ]]; then
  IMPORT_DATA_DIR="$(read_env_value IMPORT_DATA_DIR "$INSTALL_DIR/.env")"
else
  IMPORT_DATA_DIR="$INSTALL_DIR/data/imports"
fi

if (( DRY_RUN )); then
  printf '\n%s%s%s — plano de instalação\n' "$C_BOLD" "$APP_NAME" "$C_RESET"
  printf '  Sistema:       Linux (%s)\n' "$(uname -m)"
  printf '  Origem:        %s\n' "${SOURCE_DIR:-download de https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz}"
  printf '  Instalação:    %s\n' "$INSTALL_DIR"
  printf '  XMLs:          %s\n' "$XML_DIR"
  printf '  Importações:   %s\n' "$IMPORT_DATA_DIR"
  printf '  Porta:         %s\n' "$PORT"
  printf '  Ação:          %s\n' "$( ((UNINSTALL)) && printf 'desinstalar o container' || printf 'instalar/atualizar' )"
  printf '  Docker:        %s\n' "$(command -v docker >/dev/null 2>&1 && docker --version 2>/dev/null || printf 'será instalado')"
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    printf '  Compose:       %s\n' "$(docker compose version 2>/dev/null | head -n 1)"
  else
    printf '  Compose:       será instalado\n'
  fi
  printf '\n  Nenhuma alteração foi feita. Remova --dry-run para instalar.\n\n'
  exit 0
fi

# ---------- Docker ----------

install_prereqs() {
  log "Instalando pré-requisitos (curl, tar, certificados)…"
  if command -v apt-get >/dev/null 2>&1; then
    "${SUDO[@]}" apt-get update
    "${SUDO[@]}" env DEBIAN_FRONTEND=noninteractive apt-get install -y ca-certificates curl tar
  elif command -v dnf >/dev/null 2>&1; then
    "${SUDO[@]}" dnf install -y ca-certificates curl tar
  elif command -v yum >/dev/null 2>&1; then
    "${SUDO[@]}" yum install -y ca-certificates curl tar
  elif command -v apk >/dev/null 2>&1; then
    "${SUDO[@]}" apk add --no-cache ca-certificates curl tar
  else
    warn "Gerenciador de pacotes não reconhecido; confirme se curl, tar e certificados existem."
  fi
}

download() {
  local url="$1" output="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --retry 3 --connect-timeout 20 -o "$output" "$url"
  elif command -v wget >/dev/null 2>&1; then
    wget -q -O "$output" "$url"
  else
    die "curl ou wget é necessário para baixar $url"
  fi
}

install_docker() {
  log "Docker não encontrado. Instalando Docker Engine…"
  install_prereqs
  local installer
  installer="$(mktemp)"
  download "https://get.docker.com" "$installer"
  "${SUDO[@]}" sh "$installer"
  rm -f "$installer"
  if command -v systemctl >/dev/null 2>&1; then
    "${SUDO[@]}" systemctl enable --now docker || true
  elif command -v service >/dev/null 2>&1; then
    "${SUDO[@]}" service docker start || true
  fi
}

if ! command -v docker >/dev/null 2>&1; then
  if (( SKIP_DOCKER_INSTALL )); then
    die "Docker não está instalado e --skip-docker-install foi usado."
  fi
  install_docker
fi

if ! docker info >/dev/null 2>&1; then
  if command -v systemctl >/dev/null 2>&1; then
    "${SUDO[@]}" systemctl enable --now docker >/dev/null 2>&1 || true
  elif command -v service >/dev/null 2>&1; then
    "${SUDO[@]}" service docker start >/dev/null 2>&1 || true
  fi
  for _ in $(seq 1 30); do
    docker info >/dev/null 2>&1 && break
    sleep 2
  done
fi

DOCKER=()
if docker info >/dev/null 2>&1; then
  DOCKER=(docker)
elif "${SUDO[@]}" docker info >/dev/null 2>&1; then
  DOCKER=("${SUDO[@]}" docker)
  if [[ -n "${SUDO_USER:-}" && "$SUDO_USER" != "root" ]]; then
    "${SUDO[@]}" usermod -aG docker "$SUDO_USER" >/dev/null 2>&1 || true
  fi
else
  die "O daemon do Docker não respondeu. Inicie o Docker e execute novamente."
fi

install_compose_plugin() {
  local arch compose_url
  case "$(uname -m)" in
    x86_64|amd64) arch="x86_64" ;;
    aarch64|arm64) arch="aarch64" ;;
    armv7l|armv7) arch="armv7" ;;
    *) die "Arquitetura não suportada para instalar o Compose: $(uname -m)" ;;
  esac
  compose_url="https://github.com/docker/compose/releases/latest/download/docker-compose-linux-${arch}"
  log "Instalando Docker Compose plugin…"
  install_prereqs
  local temp_bin
  temp_bin="$(mktemp)"
  download "$compose_url" "$temp_bin"
  "${SUDO[@]}" mkdir -p /usr/local/lib/docker/cli-plugins
  "${SUDO[@]}" install -m 0755 "$temp_bin" /usr/local/lib/docker/cli-plugins/docker-compose
  rm -f "$temp_bin"
}

if ! "${DOCKER[@]}" compose version >/dev/null 2>&1; then
  if (( SKIP_DOCKER_INSTALL )); then
    die "Docker Compose plugin não está disponível e --skip-docker-install foi usado."
  fi
  install_compose_plugin
  "${DOCKER[@]}" compose version >/dev/null 2>&1 || die "Não foi possível habilitar o Docker Compose."
fi

# ---------- Desinstalação ----------

if (( UNINSTALL )); then
  [[ -f "$INSTALL_DIR/compose.yaml" ]] || die "compose.yaml não encontrado em $INSTALL_DIR."
  cd "$INSTALL_DIR"
  log "Parando e removendo o container…"
  "${DOCKER[@]}" compose down --remove-orphans
  ok "Container removido. XMLs em $XML_DIR e o .env foram preservados."
  exit 0
fi

# ---------- Código da aplicação ----------

if [[ -z "$SOURCE_DIR" ]]; then
  log "Baixando a aplicação de github.com/$REPO…"
  repo_tmp="$(mktemp -d)"
  TMP_DIRS+=("$repo_tmp")
  archive="$repo_tmp/dados360.tar.gz"
  download "https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz" "$archive"
  tar -xzf "$archive" -C "$repo_tmp"
  SOURCE_DIR="$repo_tmp/dados360-$BRANCH"
  [[ -f "$SOURCE_DIR/compose.yaml" ]] || die "O pacote baixado não contém compose.yaml."
fi

ensure_dir "$INSTALL_DIR"
if [[ "$(abs_path "$SOURCE_DIR")" != "$(abs_path "$INSTALL_DIR")" ]]; then
  log "Copiando a aplicação para $INSTALL_DIR…"
  tar -C "$SOURCE_DIR" \
    --exclude=.git --exclude=node_modules --exclude=.env \
    --exclude=tmp --exclude=data --exclude=coverage \
    -cf - . | "${SUDO[@]}" tar -C "$INSTALL_DIR" -xf -
fi
[[ -f "$INSTALL_DIR/compose.yaml" ]] || die "compose.yaml não encontrado em $INSTALL_DIR."

xml_dir_existed=0
[[ -d "$XML_DIR" ]] && xml_dir_existed=1
ensure_dir "$XML_DIR"
if (( ! xml_dir_existed )); then
  "${SUDO[@]}" chown "$TARGET_USER:$TARGET_GROUP" "$XML_DIR" 2>/dev/null || true
fi
if [[ "$XML_DIR" == "$INSTALL_DIR"/* ]]; then
  "${SUDO[@]}" chown -R "$TARGET_USER:$TARGET_GROUP" "$INSTALL_DIR" 2>/dev/null || true
fi

ensure_dir "$IMPORT_DATA_DIR"
# O container roda como UID 1000 (node) e precisa gravar as importações.
"${SUDO[@]}" chown -R 1000:1000 "$IMPORT_DATA_DIR" 2>/dev/null || true
"${SUDO[@]}" chmod 775 "$IMPORT_DATA_DIR" 2>/dev/null || true

log "Gravando configuração em $INSTALL_DIR/.env…"
printf "APP_PORT=%s\nXML_DATA_DIR='%s'\nIMPORT_DATA_DIR='%s'\n" "$PORT" "$XML_DIR" "$IMPORT_DATA_DIR" | "${SUDO[@]}" tee "$INSTALL_DIR/.env" >/dev/null
"${SUDO[@]}" chown "$TARGET_USER:$TARGET_GROUP" "$INSTALL_DIR/.env" 2>/dev/null || true

xml_count="$(find "$XML_DIR" -type f -iname '*.xml' 2>/dev/null | wc -l | tr -d ' ')"
if [[ "$xml_count" == "0" ]]; then
  warn "Nenhum XML encontrado em $XML_DIR. O painel vai subir vazio até você adicionar notas."
else
  ok "$xml_count XML(s) encontrados em $XML_DIR."
fi

# ---------- Subir ----------

cd "$INSTALL_DIR"
log "Construindo a imagem e subindo o container…"
"${DOCKER[@]}" compose up -d --build --remove-orphans

log "Aguardando o healthcheck…"
healthy=0
for _ in $(seq 1 75); do
  status="$("${DOCKER[@]}" inspect --format '{{.State.Health.Status}}' "$COMPOSE_PROJECT" 2>/dev/null || true)"
  if [[ "$status" == "healthy" ]]; then healthy=1; break; fi
  sleep 2
done

if (( ! healthy )); then
  warn "O healthcheck não ficou saudável. Últimas linhas do log:"
  "${DOCKER[@]}" compose logs --tail=80 || true
  die "Falha ao iniciar. Verifique as permissões de leitura dos XMLs e a porta $PORT."
fi

LOCAL_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
printf '\n%s%s instalado e saudável.%s\n' "$C_BOLD" "$APP_NAME" "$C_RESET"
printf '  Painel local:   http://localhost:%s\n' "$PORT"
if [[ -n "$LOCAL_IP" ]]; then
  printf '  Na rede:        http://%s:%s\n' "$LOCAL_IP" "$PORT"
fi
printf '  XMLs:           %s (%s arquivo(s))\n' "$XML_DIR" "$xml_count"
printf '  Importações:    %s\n' "$IMPORT_DATA_DIR"
printf '  Compose:        %s/compose.yaml\n' "$INSTALL_DIR"
printf '  Container:      %s\n' "$COMPOSE_PROJECT"
printf '\nComandos úteis:\n'
if [[ "${DOCKER[0]}" == "sudo" ]]; then
  printf '  cd %s && sudo docker compose logs -f\n' "$INSTALL_DIR"
  printf '  cd %s && sudo docker compose down\n' "$INSTALL_DIR"
  printf '  curl -X POST http://localhost:%s/api/reload\n' "$PORT"
else
  printf '  cd %s && docker compose logs -f\n' "$INSTALL_DIR"
  printf '  cd %s && docker compose down\n' "$INSTALL_DIR"
  printf '  curl -X POST http://localhost:%s/api/reload\n' "$PORT"
fi
if [[ "${DOCKER[0]}" == "sudo" && -n "${SUDO_USER:-}" ]]; then
  printf '\nO usuário %s foi adicionado ao grupo docker. Saia e entre novamente para usar docker sem sudo.\n' "$SUDO_USER"
fi
if [[ -n "$LOCAL_IP" ]]; then
  printf '\nPara acesso externo, libere a porta %s/tcp no firewall (ex.: ufw allow %s/tcp).\n' "$PORT" "$PORT"
fi
