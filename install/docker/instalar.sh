#!/bin/sh
# =====================================================================
#  Dados360 - INSTALAR / ATUALIZAR via Docker
#
#  Uso:
#    curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/instalar.sh -o /tmp/dados360.sh
#    sudo sh /tmp/dados360.sh
#
#  Personalizacao:
#    PORT=8080 sh instalar.sh
#    XML_DIR=/srv/nfe sh instalar.sh
#    IMPORT_DIR=/srv/dados360/imports sh instalar.sh
#    IMAGE=ghcr.io/samuelnoia/dados360:1.2.0 sh instalar.sh
#
#  Rodar de novo atualiza o container e preserva os dados.
#  Em ZimaOS/CasaOS detecta /DATA/AppData/dados360 automaticamente.
# =====================================================================
set -eu

IMAGE="${IMAGE:-ghcr.io/samuelnoia/dados360:latest}"
NOME="${NOME:-dados360}"
PORT="${PORT:-}"
XML_DIR="${XML_DIR:-}"
IMPORT_DIR="${IMPORT_DIR:-}"
TZ="${TZ:-America/Sao_Paulo}"

info() { printf '\033[1;34m==>\033[0m %s\n' "$1"; }
ok() { printf '\033[1;32m OK \033[0m %s\n' "$1"; }
erro() { printf '\033[1;31mERRO:\033[0m %s\n' "$1" >&2; exit 1; }

usage() {
  cat <<'EOF'
Dados360 - instalar/atualizar com Docker

Uso:
  sudo sh instalar.sh [opcoes]

Opcoes:
  --port PORTA          Porta publicada no host (padrao: 3600 ou a atual)
  --xml-dir CAMINHO     Pasta com os XMLs de NF-e
  --import-dir CAMINHO  Pasta persistente das importacoes
  --image IMAGEM        Imagem Docker (padrao: ghcr.io/samuelnoia/dados360:latest)
  --container NOME      Nome do container (padrao: dados360)
  -h, --help            Mostra esta ajuda

Em ZimaOS/CasaOS os caminhos padrao sao:
  /DATA/AppData/dados360/xml
  /DATA/AppData/dados360/imports

Este comando baixa a imagem mais nova e recria o container mantendo os dados.
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --port)
      [ "$#" -ge 2 ] || erro "--port exige um numero."
      PORT="$2"; shift 2 ;;
    --xml-dir)
      [ "$#" -ge 2 ] || erro "--xml-dir exige um caminho."
      XML_DIR="$2"; shift 2 ;;
    --import-dir)
      [ "$#" -ge 2 ] || erro "--import-dir exige um caminho."
      IMPORT_DIR="$2"; shift 2 ;;
    --image)
      [ "$#" -ge 2 ] || erro "--image exige uma imagem."
      IMAGE="$2"; shift 2 ;;
    --container)
      [ "$#" -ge 2 ] || erro "--container exige um nome."
      NOME="$2"; shift 2 ;;
    -h|--help)
      usage; exit 0 ;;
    *)
      erro "Opcao desconhecida: $1 (use --help)." ;;
  esac
done

# Em ZimaOS/CasaOS o HOME pode apontar para /DATA, onde o Docker nao
# consegue ler o config.json. Um diretorio temporario evita o aviso.
if [ -z "${DOCKER_CONFIG:-}" ]; then
  if [ -d /DATA/AppData/dados360 ] && [ -w /DATA/AppData/dados360 ]; then
    export DOCKER_CONFIG="/DATA/AppData/dados360/.docker"
  else
    export DOCKER_CONFIG="${TMPDIR:-/tmp}/docker-dados360"
  fi
  mkdir -p "$DOCKER_CONFIG" 2>/dev/null || true
fi

command -v docker >/dev/null 2>&1 || erro "Docker nao encontrado. Use o ZimaOS ou instale o Docker Engine."
docker info >/dev/null 2>&1 || erro "Sem permissao no Docker. Rode com sudo."

# No ZimaOS o app e gerenciado por um compose interno. Atualizar por esse
# arquivo preserva os labels e o tile do aplicativo, em vez de deixar um
# container manual "orfao" no painel.
APP_COMPOSE=""
if [ "$NOME" = "dados360" ] && [ -d /DATA/.casaos/apps ] && docker compose version >/dev/null 2>&1; then
  APP_COMPOSE="$(find /DATA/.casaos/apps -maxdepth 3 -type f -name 'docker-compose.yml' -exec grep -l 'samuelnoia/dados360' {} \; 2>/dev/null | head -n 1 || true)"
fi

EXISTE=0
OLD_NAME="$NOME"
if docker inspect "$NOME" >/dev/null 2>&1; then
  EXISTE=1
elif [ "$NOME" = "dados360" ]; then
  # O YAML antigo nao tinha container_name; o Compose pode ter criado
  # "dados360-dados360-1". Localiza pelo nome da imagem para preservar os volumes.
  for candidate in $(docker ps -a --format '{{.Names}}'); do
    candidate_image="$(docker inspect --format '{{.Config.Image}}' "$candidate" 2>/dev/null || true)"
    case "$candidate_image" in
      *dados360*)
        OLD_NAME="$candidate"
        EXISTE=1
        break
        ;;
    esac
  done
fi

if [ "$EXISTE" = "1" ]; then
  if [ -z "$XML_DIR" ]; then
    XML_DIR="$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/data/xml"}}{{.Source}}{{end}}{{end}}' "$OLD_NAME" 2>/dev/null || true)"
  fi
  if [ -z "$IMPORT_DIR" ]; then
    IMPORT_DIR="$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/data/imports"}}{{.Source}}{{end}}{{end}}' "$OLD_NAME" 2>/dev/null || true)"
  fi
  if [ -z "$PORT" ]; then
    PORT="$(docker inspect --format '{{with (index .HostConfig.PortBindings "3600/tcp")}}{{(index . 0).HostPort}}{{end}}' "$OLD_NAME" 2>/dev/null || true)"
  fi
fi

if [ -d /DATA ]; then
  BASE_DIR="${BASE_DIR:-/DATA/AppData/$NOME}"
else
  BASE_DIR="${BASE_DIR:-/opt/$NOME/data}"
fi
XML_DIR="${XML_DIR:-$BASE_DIR/xml}"
IMPORT_DIR="${IMPORT_DIR:-$BASE_DIR/imports}"
PORT="${PORT:-3600}"

case "$PORT" in
  ''|*[!0-9]*) erro "Porta invalida: $PORT" ;;
esac
if [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then
  erro "Porta invalida: $PORT"
fi

info "Imagem:      $IMAGE"
info "Container:   $NOME"
info "Porta:       $PORT"
info "XMLs:        $XML_DIR"
info "Importacoes: $IMPORT_DIR"

mkdir -p "$XML_DIR" "$IMPORT_DIR" || erro "Nao foi possivel criar as pastas de dados."

# O processo roda como UID 1000 (node) e precisa gravar imports.json.
# A pasta de XMLs e montada como somente leitura.
if [ "$(id -u)" = "0" ]; then
  chown -R 1000:1000 "$IMPORT_DIR" 2>/dev/null || true
  chmod 775 "$IMPORT_DIR" 2>/dev/null || true
  chmod -R a+rX "$XML_DIR" 2>/dev/null || true
fi

info "Baixando a imagem mais recente..."
if ! docker pull "$IMAGE"; then
  erro "Falha ao baixar $IMAGE. O container anterior nao foi removido."
fi

if [ -n "$APP_COMPOSE" ]; then
  info "Aplicativo gerenciado pelo ZimaOS detectado; atualizando pelo compose..."

  if [ "$EXISTE" = "1" ]; then
    docker rm -f "$OLD_NAME" >/dev/null
  fi
  docker compose -f "$APP_COMPOSE" up -d --force-recreate >/dev/null
else
  if [ "$EXISTE" = "1" ]; then
    info "Removendo o container anterior $OLD_NAME (dados preservados)..."
    docker rm -f "$OLD_NAME" >/dev/null
  fi

  info "Subindo o container..."
  docker run -d \
    --name "$NOME" \
    --restart unless-stopped \
    -p "${PORT}:3600" \
    -e NODE_ENV=production \
    -e PORT=3600 \
    -e HOST=0.0.0.0 \
    -e XML_DATA_DIR=/data/xml \
    -e IMPORT_DIR=/data/imports \
    -e TZ="$TZ" \
    --read-only \
    --tmpfs /tmp:size=16m \
    --security-opt no-new-privileges:true \
    -v "${XML_DIR}:/data/xml:ro" \
    -v "${IMPORT_DIR}:/data/imports" \
    "$IMAGE" >/dev/null
fi

# O Nginx Proxy Manager mantem o IP antigo do container em cache em alguns
# workers; um reload simples nao basta. O restart garante que dados.local
# resolva o novo container sem responder 502 intermitente.
if docker inspect nginxproxymanager >/dev/null 2>&1; then
  info "Reiniciando o proxy (dados.local)..."
  docker restart nginxproxymanager >/dev/null 2>&1 || true
  sleep 5
fi

info "Aguardando a aplicacao responder..."
tentativas=0
while [ "$tentativas" -lt 45 ]; do
  if docker inspect --format '{{.State.Running}}' "$NOME" 2>/dev/null | grep -q true; then
    if command -v curl >/dev/null 2>&1 && curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
      break
    fi
    if ! command -v curl >/dev/null 2>&1 && command -v wget >/dev/null 2>&1 \
      && wget -q -O /dev/null "http://127.0.0.1:${PORT}/api/health" 2>/dev/null; then
      break
    fi
  fi
  tentativas=$((tentativas + 1))
  sleep 2
done

if ! docker inspect --format '{{.State.Running}}' "$NOME" 2>/dev/null | grep -q true; then
  echo ""
  erro "O container nao subiu. Veja: docker logs $NOME"
fi

IP_LOCAL="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
if [ -z "$IP_LOCAL" ]; then
  IP_LOCAL="IP-DO-SERVIDOR"
fi

echo ""
ok "Dados360 instalado/atualizado."
echo "  Acesse:  http://${IP_LOCAL}:${PORT}"
echo "  Local:   http://localhost:${PORT}"
echo "  Dados:   $IMPORT_DIR"
echo ""
echo "  Se o navegador ainda mostrar a tela antiga, use Ctrl+Shift+R."
echo "  Health:  curl http://localhost:${PORT}/api/health"
echo "  Logs:    docker logs -f $NOME"
echo ""
