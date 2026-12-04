# Instalação e atualização

O Dados360 segue o mesmo padrão do Puxador: **remover e reinstalar** no ZimaOS
ou executar novamente o instalador para atualizar, sempre preservando os dados
que ficam fora do container.

| Ambiente | Instalar | Atualizar | Desinstalar |
| --- | --- | --- | --- |
| Windows | `INSTALAR.cmd` | `ATUALIZAR.cmd` | `DESINSTALAR.cmd` |
| Linux + Docker | `install/docker/instalar.sh` | `install/docker/atualizar.sh` | `install/docker/desinstalar.sh` |
| ZimaOS / CasaOS | YAML personalizado | remover e reinstalar | remover o app |

## Windows

Na raiz do projeto:

- `INSTALAR.cmd` — instala o Docker Desktop quando necessário, baixa o projeto,
  cria o `.env` e sobe o container.
- `ATUALIZAR.cmd` — baixa o código mais recente do GitHub e recria o container.
- `DESINSTALAR.cmd` — remove o container; XMLs e importações são preservados.

## Linux / Docker

```sh
# instalar ou atualizar
curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/instalar.sh -o /tmp/dados360.sh
sudo sh /tmp/dados360.sh

# atualizar usando a imagem publicada
curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/atualizar.sh -o /tmp/dados360-update.sh
sudo sh /tmp/dados360-update.sh
```

O script detecta `/DATA/AppData/dados360` no ZimaOS/CasaOS. Fora dele, usa
`/opt/dados360/data`. Também aceita:

```sh
sudo sh instalar.sh \
  --port 3600 \
  --xml-dir /srv/dados360/xml \
  --import-dir /srv/dados360/imports
```

## ZimaOS / CasaOS

O YAML [`../deploy/dados360-zimaos.yaml`](../deploy/dados360-zimaos.yaml) usa a
tag `latest` e o container `dados360`.

**Não remova o aplicativo pelo ZimaOS**: a desinstalação move
`/DATA/AppData/dados360` para o trash. Para atualizar sem perder dados:

```sh
curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/atualizar.sh -o /DATA/AppData/dados360/atualizar.sh
sudo sh /DATA/AppData/dados360/atualizar.sh
```

O script baixa a imagem, detecta o compose interno do app e recria apenas o
container. Depois use `Ctrl + Shift + R` no navegador.

## Dados preservados

- XMLs: pasta externa montada como somente leitura.
- Importações: `imports.json` no volume gravável.
- Configuração do Windows/Linux: `.env` na pasta de instalação.

Nunca remova essas pastas ao reinstalar o aplicativo.
