# Implantação via YAML

## ZimaOS

Para o ZimaOS, use o YAML de aplicativo personalizado
[`dados360-zimaos.yaml`](dados360-zimaos.yaml). Ele já contém o bloco `x-casaos`,
a imagem pública do GHCR e os volumes `/DATA/AppData/dados360/xml` (somente
leitura) e `/DATA/AppData/dados360/imports` (gravável). O passo a passo está em
[`ZIMAOS.md`](ZIMAOS.md).

## Docker Swarm e Portainer

O arquivo [`dados360-stack.yaml`](dados360-stack.yaml) descreve a aplicação como
um serviço de stack. Ele serve para **Docker Swarm** e para **Portainer Stacks**.

O `compose.yaml` da raiz continua sendo a forma recomendada para Docker Compose
em um único host e é o formato usado pelos instaladores `install.ps1` e
`install.sh`.

## Pré-requisito: imagem disponível

O YAML usa a imagem local `dados360:latest` por padrão. Construa-a no servidor:

```bash
docker build -t dados360:latest .
```

Para usar uma imagem de registry, defina `DADOS360_IMAGE`:

```bash
export DADOS360_IMAGE=registry.exemplo.com/dados360:1.0.0
```

## Docker Swarm

```bash
export XML_DATA_DIR=/srv/dados360/xml
export IMPORT_DATA_DIR=/srv/dados360/imports
export APP_PORT=3600

sudo mkdir -p "$XML_DATA_DIR" "$IMPORT_DATA_DIR"
sudo chown -R 1000:1000 "$IMPORT_DATA_DIR"
chmod 775 "$IMPORT_DATA_DIR"

docker stack deploy -c deploy/dados360-stack.yaml dados360
docker stack services dados360
docker service logs -f dados360_dados360
```

A pasta `XML_DATA_DIR` precisa existir **em cada nó** que possa executar o serviço
e ser legível pelo UID 1000 do container. Em single-node, `/srv/dados360/xml`
resolve o caso.

Atualizar a imagem:

```bash
docker build -t dados360:latest .
docker service update --force dados360_dados360
```

Remover:

```bash
docker stack rm dados360
```

## Portainer

1. **Stacks → Add stack**.
2. Cole o conteúdo de `dados360-stack.yaml` ou use **Upload**.
3. Em **Environment variables**, defina:
   - `XML_DATA_DIR=/srv/dados360/xml`
   - `APP_PORT=3600`
4. Construa a imagem no host do Portainer (`docker build -t dados360:latest .`) ou
   informe `DADOS360_IMAGE` apontando para uma imagem publicada.
5. Clique em **Deploy the stack**.

## Validar o YAML sem implantar

```bash
docker stack config -c deploy/dados360-stack.yaml >/dev/null
```

## Healthcheck

```bash
curl http://localhost:3600/api/health
```

A resposta esperada inclui `"status": "ok"` e a contagem de notas/itens lidos.

> O container é somente leitura (`read_only: true`) e a pasta de XMLs é montada
> como `read_only`. A única área gravável é `/tmp`, em memória.
