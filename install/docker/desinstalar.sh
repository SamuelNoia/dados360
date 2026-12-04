#!/bin/sh
# =====================================================================
#  Dados360 - DESINSTALAR via Docker
#
#  Remove o container. XMLs e importacoes sao preservados.
#  Para apagar tambem a pasta de importacoes:
#
#    APAGAR_DADOS=1 sh install/docker/desinstalar.sh
# =====================================================================
set -eu

NOME="${NOME:-dados360}"
IMPORT_DIR="${IMPORT_DIR:-}"

info() { printf '\033[1;34m==>\033[0m %s\n' "$1"; }
ok() { printf '\033[1;32m OK \033[0m %s\n' "$1"; }
erro() { printf '\033[1;31mERRO:\033[0m %s\n' "$1" >&2; exit 1; }

command -v docker >/dev/null 2>&1 || erro "Docker nao encontrado."
docker info >/dev/null 2>&1 || erro "Sem permissao no Docker. Rode com sudo."

if ! docker inspect "$NOME" >/dev/null 2>&1; then
  ok "O container $NOME nao existe."
  exit 0
fi

if [ -z "$IMPORT_DIR" ]; then
  IMPORT_DIR="$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/data/imports"}}{{.Source}}{{end}}{{end}}' "$NOME" 2>/dev/null || true)"
fi

info "Removendo o container $NOME..."
docker rm -f "$NOME" >/dev/null
ok "Container removido. XMLs e importacoes foram preservados."

if [ "${APAGAR_DADOS:-0}" = "1" ] && [ -n "$IMPORT_DIR" ] && [ -d "$IMPORT_DIR" ]; then
  info "APAGAR_DADOS=1: removendo somente a pasta de importacoes..."
  rm -rf "$IMPORT_DIR"
  ok "Importacoes removidas: $IMPORT_DIR"
fi
