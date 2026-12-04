#!/bin/sh
# =====================================================================
#  Dados360 - ATUALIZAR via Docker
#
#  Baixa a imagem :latest e recria o container mantendo XMLs e importacoes.
#  Pode ser executado mesmo sem o repositorio na maquina:
#
#    curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/atualizar.sh -o /DATA/AppData/dados360/atualizar.sh
#    sudo sh /DATA/AppData/dados360/atualizar.sh
# =====================================================================
set -eu

SCRIPT_DIR="$(dirname "$0")"
SCRIPT_DIR="$(cd "$SCRIPT_DIR" && pwd)"
URL_INSTALADOR="https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/instalar.sh"

# No ZimaOS, /tmp pode recusar escrita; usa a pasta persistente do app.
if [ -d /DATA/AppData/dados360 ] && [ -w /DATA/AppData/dados360 ]; then
  TEMP_DIR="/DATA/AppData/dados360/.update-$$"
  mkdir -p "$TEMP_DIR" 2>/dev/null || TEMP_DIR="$(mktemp -d)"
else
  TEMP_DIR="$(mktemp -d)"
fi
trap 'rm -rf "$TEMP_DIR"' EXIT INT TERM

# Sempre baixa o instalador atual. A pasta de dados pode conter uma copia
# antiga de instalar.sh de uma atualizacao anterior; reutiliza-la faria o
# update rodar o codigo velho.
INSTALADOR="$TEMP_DIR/instalar.sh"
if command -v curl >/dev/null 2>&1; then
  if ! curl -fsSL "$URL_INSTALADOR" -o "$INSTALADOR"; then
    if [ -f "$SCRIPT_DIR/instalar.sh" ]; then
      INSTALADOR="$SCRIPT_DIR/instalar.sh"
    else
      echo "ERRO: falha ao baixar o instalador." >&2
      exit 1
    fi
  fi
elif command -v wget >/dev/null 2>&1; then
  if ! wget -q -O "$INSTALADOR" "$URL_INSTALADOR"; then
    if [ -f "$SCRIPT_DIR/instalar.sh" ]; then
      INSTALADOR="$SCRIPT_DIR/instalar.sh"
    else
      echo "ERRO: falha ao baixar o instalador." >&2
      exit 1
    fi
  fi
elif [ -f "$SCRIPT_DIR/instalar.sh" ]; then
  INSTALADOR="$SCRIPT_DIR/instalar.sh"
else
  echo "ERRO: curl ou wget e necessario." >&2
  exit 1
fi

sh "$INSTALADOR" "$@"
