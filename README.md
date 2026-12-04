# Dados360

Painel de inteligência de compras que lê XMLs de NF-e, consolida os itens e transforma notas fiscais em indicadores, rankings e uma base filtrável — tudo rodando localmente em Docker.

[![CI](https://github.com/SamuelNoia/dados360/actions/workflows/ci.yml/badge.svg)](https://github.com/SamuelNoia/dados360/actions/workflows/ci.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-1f6bff.svg)](LICENSE)
[![Node.js 22](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](compose.yaml)

![Painel Dados360 com dados fictícios](docs/dashboard.png)

> A imagem acima usa a base fictícia gerada por `npm run demo`. XMLs reais nunca são versionados nem enviados para fora do servidor.

## Índice

- [O que o painel entrega](#o-que-o-painel-entrega)
- [Importar dados pelo painel](#importar-dados-pelo-painel)
- [Instalação em um comando](#instalação-em-um-comando)
- [Instalação manual com Docker](#instalação-manual-com-docker)
- [YAML para Swarm/Portainer](#yaml-para-swarmportainer)
- [ZimaOS (YAML)](#zimaos-yaml)
- [Usar sua pasta de XMLs](#usar-sua-pasta-de-xmls)
- [Como os números são calculados](#como-os-números-são-calculados)
- [Desenvolvimento](#desenvolvimento)
- [API](#api)
- [Arquitetura](#arquitetura)
- [Configuração](#configuração)
- [Deploy em servidor](#deploy-em-servidor)
- [Privacidade e segurança](#privacidade-e-segurança)
- [Limitações e próximos passos](#limitações-e-próximos-passos)
- [Licença](#licença)

## O que o painel entrega

- **Visão geral** — valor dos itens, quantidade movimentada, itens distintos, notas fiscais, fornecedores e ticket médio.
- **Filtros combináveis** — período, emitente, UF, NCM, CFOP e busca livre por código, descrição, EAN ou NCM.
- **Agrupamento flexível** — por **código**, por **descrição** ou por **código + descrição**.
- **Top 10 em quantidade** — os itens mais comprados, com unidade, recorrência e participação.
- **Top 10 por valor** — os itens de maior representatividade financeira, com percentual do total.
- **Evolução mensal** — valor comprado mês a mês, com tooltip e destaque do mês mais recente.
- **Base detalhada** — tabela paginada e ordenável por quantidade, valor, preço médio, notas e última compra.
- **Importação pelo painel** — botão para enviar vários XMLs de NF-e e planilhas `.xlsx`, com persistência, deduplicação e relatório de linhas ignoradas.
- **Modelo Excel com instruções** — planilha pronta com abas Instruções, Dados e Exemplo, disponível dentro do painel.
- **Notas fiscais navegáveis** — lista paginada e pesquisável; ao clicar na nota, abre a reconstrução com emitente, destinatário, itens, totais, pagamento, transporte e observações do XML, com impressão/PDF.
- **Comparação de preços por produto** — clique em qualquer item unificado para filtrar as notas que contêm aquele produto e comparar fornecedor, data, quantidade, preço unitário e valor da compra.
- **Exclusão protegida** — botão na base conectada para apagar todas as importações, com confirmação por digitação; os XMLs originais são somente leitura e não são removidos.
- **Exportação CSV** — respeita todos os filtros ativos, com BOM e separador `;` para abrir direto no Excel em português.
- **Docker de produção** — imagem Node.js enxuta, container sem root, sistema de arquivos somente leitura e XMLs montados como volume `:ro`.
- **Interface responsiva** — desktop, tablet e celular, sem dependências de CDN ou serviços externos.
- **Instalação em um comando** — scripts para Windows e Linux que instalam Docker quando necessário, configuram os XMLs, sobem o container e validam a API.
- **ZimaOS** — YAML de aplicativo personalizado com metadados `x-casaos` e imagem pública no GHCR.

## Importar dados pelo painel

![Modal de importação do Dados360](docs/import-modal.png)

Na tela principal, clique em **Importar** (ou em **Importar dados** quando a base estiver vazia). O modal aceita:

- **XMLs de NF-e** — vários arquivos por vez, layout 4.00, com `nfeProc` ou apenas `NFe`.
- **Excel `.xlsx`** — uma linha por item, usando o modelo do Dados360.

O painel oferece o botão **Baixar modelo Excel** e o link direto
[`templates/modelo-importacao.xlsx`](templates/modelo-importacao.xlsx). O arquivo tem três abas:

| Aba | Conteúdo |
| --- | --- |
| **Instruções** | Passo a passo, significado de cada coluna, regras, limites e privacidade |
| **Dados** | Planilha para preencher, com cabeçalhos, validações e comentários |
| **Exemplo** | Duas linhas fictícias mostrando uma nota com dois itens; não é importada |

Regras principais do Excel:

- cada linha representa **um item**; repita os campos da nota nas linhas do mesmo documento;
- informe a **Chave da NF-e** (44 dígitos) ou, no mínimo, **Número + Emitente**;
- **Data de Emissão**, **Emitente**, **Código**, **Descrição** e **Quantidade** são obrigatórios;
- informe **Valor Total** ou **Valor Unitário**; o outro é calculado;
- são aceitos até **1.000 arquivos** por envio, **250 MB no total**, **20 MB por arquivo** e 50.000 linhas por planilha.

As notas importadas são normalizadas e persistidas em `data/imports/imports.json`
(ou no volume definido por `IMPORT_DATA_DIR`). Elas sobrevivem a reinícios do
container, aparecem nos filtros e rankings e são deduplicadas pela chave. XMLs
enviados pela web não são gravados como arquivos: apenas os dados normalizados
ficam no volume de importação.

> Para zerar as importações, use **Excluir todos os dados** na base conectada e
> confirme digitando `EXCLUIR`. A ação remove `data/imports/imports.json`; os
> XMLs da pasta original, montados como somente leitura, não são afetados.

## Consultar notas fiscais

A seção **Notas fiscais** lista todas as notas da base com busca por número,
fornecedor, CNPJ ou chave e paginação. Ao clicar em uma linha, o painel abre uma
reconstrução gerencial da NF-e com:

- número, série, chave, status e datas;
- CNPJ/CPF, inscrição estadual e endereço do emitente e do destinatário;
- itens com código, descrição, NCM, CFOP, unidade, quantidade, valor unitário e total;
- totais de produtos, frete, desconto, impostos e valor da nota;
- pagamento, cobrança/duplicatas, transporte e observações do XML;
- botão **Imprimir / PDF** (usa a impressão do navegador).

Clique também em um item da tabela **Itens agrupados** ou em um ranking. O painel
de notas passa a mostrar somente as notas que contêm aquele produto, com uma
coluna de quantidade, preço unitário e valor do item. O resumo exibe total de
notas, fornecedores, quantidade, valor, preço médio e faixa de preço — útil para
comparar o mesmo produto entre fornecedores e datas.

A visualização é uma representação gerencial e não substitui o DANFE ou a
validação fiscal na SEFAZ.

![Reconstrução detalhada de uma NF-e](docs/invoice-detail.png)

## Instalação em um comando

Os instaladores são idempotentes: podem ser executados novamente para atualizar a aplicação sem perder XMLs, `.env` ou dados. As formas manuais continuam disponíveis logo abaixo.

### Windows

**Requisitos:** Windows 10/11, PowerShell 5.1+, internet. Se o Docker Desktop ainda não estiver instalado, execute o PowerShell **como Administrador** para permitir a instalação via `winget`.

No Explorer, use os atalhos da raiz:

| Ação | Arquivo |
| --- | --- |
| Instalar | `INSTALAR.cmd` |
| Atualizar mantendo dados | `ATUALIZAR.cmd` |
| Desinstalar mantendo dados | `DESINSTALAR.cmd` |

O `ATUALIZAR.cmd` baixa o código mais recente do GitHub, preserva `.env`, XMLs e importações e recria o container.

Se você já clonou o repositório:

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1 `
  -XmlPath "C:\NotasFiscais"
```

Se quiser baixar apenas o instalador:

```powershell
$installer = Join-Path $env:TEMP "dados360-install.ps1"
Invoke-WebRequest `
  -Uri "https://raw.githubusercontent.com/SamuelNoia/dados360/main/install.ps1" `
  -OutFile $installer
powershell -ExecutionPolicy Bypass -File $installer `
  -XmlPath "C:\NotasFiscais"
```

O instalador:

1. detecta o Docker Desktop e, se necessário, instala via `winget`;
2. inicia o Docker Desktop e aguarda o daemon;
3. baixa a aplicação para `%USERPROFILE%\Dados360` quando o script é executado sozinho;
4. grava o `.env` apontando para a sua pasta de XMLs;
5. constrói a imagem, sobe o container e aguarda o healthcheck;
6. abre o painel no navegador (use `-NoBrowser` para não abrir).

| Parâmetro | Descrição |
| --- | --- |
| `-XmlPath` | Pasta dos XMLs. Padrão: valor do `.env` ou `<install-dir>\data\xml` |
| `-Port` | Porta publicada. Padrão: `3600` |
| `-InstallDir` | Onde instalar quando o script é executado fora do repositório |
| `-NoBrowser` | Não abre o navegador ao final |
| `-SkipDockerInstall` | Falha se o Docker não estiver instalado, em vez de instalar |
| `-Recreate` | Força a recriação do container |
| `-DryRun` | Mostra o plano sem alterar nada |
| `-Uninstall` | Remove o container, preservando XMLs e `.env` |

Se o Docker Desktop solicitar WSL 2, virtualização ou reinicialização, conclua essa etapa e execute o script novamente. O instalador retoma de onde parou.

### Linux / servidor Docker

**Requisitos:** Linux com `systemd` ou `service`, acesso root/sudo e internet.

O script rápido usa a imagem pública e é o mesmo formato do Puxador. Ele pode ser executado novamente para atualizar:

```bash
# instalar
curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/instalar.sh \
  -o /tmp/dados360-install.sh
sudo sh /tmp/dados360-install.sh

# atualizar (baixa a imagem mais nova e preserva os dados)
curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/atualizar.sh \
  -o /tmp/dados360-update.sh
sudo sh /tmp/dados360-update.sh
```

Em ZimaOS/CasaOS ele detecta `/DATA/AppData/dados360` automaticamente.

Se quiser que o próprio servidor instale o Docker Engine e o Compose quando necessário, use o instalador completo:

```bash
curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install.sh \
  -o /tmp/dados360-install.sh
sudo bash /tmp/dados360-install.sh --xml-dir /srv/dados360/xml --port 3600
```

Também é possível executar de dentro do repositório clonado:

```bash
git clone https://github.com/SamuelNoia/dados360.git
cd dados360
sudo bash ./install.sh --xml-dir /srv/dados360/xml
```

O comportamento é:

- instala Docker Engine + Compose plugin quando ausentes (Debian/Ubuntu, Fedora/RHEL e Alpine);
- instala a aplicação em `/opt/dados360` quando o script é baixado sozinho, ou mantém a pasta do clone;
- grava `/opt/dados360/.env` com a pasta de XMLs e a porta;
- cria a pasta de XMLs se ela não existir;
- adiciona o usuário atual ao grupo `docker` quando aplicável;
- sobe o container, aguarda o healthcheck e mostra a URL local e de rede.

| Parâmetro | Descrição |
| --- | --- |
| `--xml-dir` | Pasta dos XMLs. Padrão: `<install-dir>/data/xml` |
| `--port` | Porta publicada. Padrão: `3600` |
| `--install-dir` | Destino da aplicação. Padrão: pasta do clone ou `/opt/dados360` |
| `--skip-docker-install` | Falha se Docker/Compose não estiverem prontos |
| `--dry-run` | Mostra o plano completo sem alterar nada |
| `--uninstall` | Para e remove o container, preservando XMLs e `.env` |

Após a instalação, libere a porta no firewall somente se precisar de acesso externo:

```bash
sudo ufw allow 3600/tcp
```

> Os instaladores usam o instalador oficial `get.docker.com` e o pacote `Docker.DockerDesktop` do `winget`. Se sua política de segurança não permitir execução de scripts de terceiros, use a instalação manual abaixo ou inspecione os scripts antes.

## Instalação manual com Docker

### Pré-requisitos

- Docker Desktop (Windows/macOS) ou Docker Engine (Linux) com Docker Compose v2+
- XMLs de NF-e (layout 4.00, com `nfeProc` ou apenas `NFe`)

### 1. Clone o projeto

```bash
git clone https://github.com/SamuelNoia/dados360.git
cd dados360
```

### 2. Coloque os XMLs na pasta de dados

```powershell
# Windows / PowerShell
Copy-Item "C:\caminho\das\notas\*.xml" .\data\xml\
New-Item -ItemType Directory -Force .\data\imports | Out-Null
```

```bash
# Linux / macOS
cp /caminho/das/notas/*.xml ./data/xml/
mkdir -p ./data/imports
sudo chown -R 1000:1000 ./data/imports
chmod 775 ./data/imports
```

A pasta `data/imports` é o volume gravável usado pelo botão **Importar** do
painel. O UID `1000` é o usuário `node` do container.

Também é possível apontar para uma pasta externa, sem copiar nada — veja
[Usar sua pasta de XMLs](#usar-sua-pasta-de-xmls).

### 3. Suba o container

```bash
docker compose up -d --build
```

Acesse **http://localhost:3600**.

```bash
docker compose ps          # status e healthcheck
docker compose logs -f     # logs da leitura dos XMLs
docker compose down        # parar
```

Para mudar a porta publicada:

```bash
APP_PORT=8080 docker compose up -d --build
# PowerShell: $env:APP_PORT='8080'; docker compose up -d --build
```

## YAML para Swarm/Portainer

O [`compose.yaml`](compose.yaml) já é o YAML de referência para Docker Compose em um host. Para **Docker Swarm** ou **Portainer Stacks**, use o arquivo pronto [`deploy/dados360-stack.yaml`](deploy/dados360-stack.yaml):

```bash
# no servidor, dentro do projeto
docker build -t dados360:latest .

export XML_DATA_DIR=/srv/dados360/xml
export APP_PORT=3600
docker stack deploy -c deploy/dados360-stack.yaml dados360
```

O YAML já inclui healthcheck, limite de CPU/memória, logs rotacionados, container somente leitura e montagem `:ro` dos XMLs. Para usar uma imagem de registry, defina `DADOS360_IMAGE`. Instruções completas para Swarm e Portainer estão em [`deploy/README.md`](deploy/README.md).

Para validar o arquivo sem implantar:

```bash
docker stack config -c deploy/dados360-stack.yaml >/dev/null
```

## ZimaOS (YAML)

O ZimaOS aceita aplicativos personalizados via YAML. O arquivo pronto é
[`deploy/dados360-zimaos.yaml`](deploy/dados360-zimaos.yaml), com bloco
`x-casaos` para ícone, título, categoria e porta.

A imagem é pública no GHCR — **não é necessário compilar nada no NAS**:

```text
ghcr.io/samuelnoia/dados360:latest
```

YAML direto para importar no ZimaOS:

```text
https://raw.githubusercontent.com/SamuelNoia/dados360/main/deploy/dados360-zimaos.yaml
```

O YAML usa a tag `latest`. **Não remova o aplicativo pelo ZimaOS**: ao
desinstalar, o ZimaOS move `/DATA/AppData/dados360` para o trash. Atualize pelo
terminal, que preserva o app e os dados:

```bash
curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/atualizar.sh -o /DATA/AppData/dados360/atualizar.sh
sudo sh /DATA/AppData/dados360/atualizar.sh
```

Depois use `Ctrl + Shift + R` no navegador. O script baixa `latest`, detecta o
compose interno do app e recria somente o container; o tile continua funcionando
e os dados em `/DATA/AppData/dados360` são preservados.

Passo a passo:

1. No ZimaOS, crie `/DATA/AppData/dados360/xml` e `/DATA/AppData/dados360/imports`.
2. Abra **App Store → + → Instalar aplicativo personalizado**.
3. Selecione **YAML**, cole o conteúdo do arquivo e clique em **Instalar**.
4. Abra `http://IP-DO-ZIMAOS:3600` e use **Importar** para enviar XMLs ou Excel.

Para usar outra pasta de XMLs, altere apenas:

```yaml
volumes:
  - /DATA/shares/notas:/data/xml:ro
  - /DATA/AppData/dados360/imports:/data/imports
```

A pasta `imports` é gravável e precisa pertencer ao UID `1000` (usuário do
container). O guia completo, incluindo permissões, troca de porta, atualização e
solução de problemas, está em [`deploy/ZIMAOS.md`](deploy/ZIMAOS.md).

## Usar sua pasta de XMLs

O `compose.yaml` usa a variável `XML_DATA_DIR`. O padrão é `./data/xml`, montado como somente leitura em `/data/xml`.

No Windows, para usar a pasta original:

```powershell
$env:XML_DATA_DIR = 'C:\NotasFiscais'
$env:APP_PORT = '3600'
docker compose up -d --build
```

No Linux/macOS:

```bash
XML_DATA_DIR=/mnt/notas-fiscais docker compose up -d --build
```

As importações feitas pela web ficam em `data/imports` por padrão, ou no caminho
definido por `IMPORT_DATA_DIR`.

Ou crie um `.env` na raiz a partir do exemplo:

```bash
cp .env.example .env
```

```dotenv
APP_PORT=3600
XML_DATA_DIR=C:\NotasFiscais
IMPORT_DATA_DIR=.\data\imports
```

Para recarregar os XMLs sem reiniciar o container:

```bash
curl -X POST http://localhost:3600/api/reload
```

> A leitura é recursiva e feita em memória na inicialização. Arquivos inválidos são ignorados e contabilizados no aviso da base; um XML com problema não derruba o painel.

## Como os números são calculados

| Indicador | Regra |
| --- | --- |
| Valor dos itens | Soma de `vProd` das linhas de item que passam pelos filtros |
| Quantidade | Soma de `qCom`; cada ranking exibe a unidade (`uCom`) do item |
| Itens distintos | Quantidade de grupos formados pelo agrupamento escolhido |
| Notas fiscais | Notas que possuem ao menos um item no filtro atual |
| Fornecedores | CNPJ/CPF ou nome do emitente, sem duplicidade |
| Ticket médio | Valor dos itens ÷ notas no filtro |
| Top quantidade | Grupos ordenados por `quantidade` decrescente |
| Top valor | Grupos ordenados por `valor` decrescente |
| Participação | Valor do grupo ÷ valor total dos itens no filtro |

**Por que `vProd` e não `vNF`?** Os rankings são de **itens**, então usam o valor dos produtos. O valor total da nota (`vNF`) aparece na lista de notas recentes; ele pode incluir frete, seguro, descontos e outros valores que não pertencem a uma linha específica.

**Unidades diferentes.** O painel soma as quantidades de cada linha, mas nunca esconde a unidade: cada grupo e cada ranking mostra `M`, `UN`, `KG` etc. Comparar metros com unidades é uma limitação inerente ao indicador de quantidade; para análises estritamente homogêneas, filtre por NCM ou descrição.

### Modos de agrupamento

| Modo | Chave | Quando usar |
| --- | --- | --- |
| Código | `cProd` | Visão do cadastro do fornecedor; consolida o mesmo SKU |
| Descrição | descrição normalizada | Une o mesmo produto com códigos diferentes entre fornecedores |
| Código + descrição | `cProd` + descrição normalizada | Evita juntar itens quando o código muda junto com a descrição |

A descrição é normalizada (maiúsculas, sem acentos e com espaços colapsados) apenas para agrupar. O texto exibido preserva a última descrição válida do XML.

## Desenvolvimento

Requisitos: **Node.js 20+** (o container usa Node.js 22).

```bash
npm install
npm test
```

Rodar localmente com a base fictícia:

```powershell
npm run demo
$env:XML_DATA_DIR = 'data/demo'
$env:PORT = '3601'
npm start
```

```bash
# Linux/macOS
npm run demo
XML_DATA_DIR=./data/demo PORT=3601 npm start
```

Rodar com seus XMLs:

```powershell
$env:XML_DATA_DIR = 'C:\NotasFiscais'
$env:IMPORT_DIR = '.\data\imports'
npm start
```

O servidor fica em `http://localhost:3600` e recarrega automaticamente com `npm run dev`
(Node.js `--watch`).

### Scripts

| Comando | Descrição |
| --- | --- |
| `npm start` | Sobe o servidor |
| `npm run dev` | Sobe com reload automático do código |
| `npm test` | Executa os 37 testes (parser, Excel, importação, exclusão, notas, dataset, agregações, API e CSV) |
| `npm run test:coverage` | Testes com cobertura nativa do Node.js |
| `npm run demo` | Gera 120 NF-e fictícias em `data/demo` |
| `npm run template` | Regenera `templates/modelo-importacao.xlsx` |

### Testes

A suíte cobre:

- parsing de NF-e 4.00, acentos, números nos formatos brasileiro e decimal;
- leitura recursiva, XML inválido e pasta inexistente;
- agregação por código, descrição e código + descrição;
- filtros combinados, paginação, ordenação e top 10;
- endpoints HTTP, headers de segurança, exportação CSV com BOM, upload multipart e detalhe de NF-e;
- leitura do modelo Excel, agrupamento de itens, linhas inválidas e persistência/deduplicação das importações;
- no CI: sintaxe e `--dry-run` do instalador Linux, ShellCheck, parsing e `-DryRun`
  do instalador Windows e validação dos YAMLs de stack e ZimaOS.

## API

Todas as rotas retornam JSON, exceto o CSV e o modelo `.xlsx`. A API é somente leitura, com exceção de `/api/import` e `/api/reload`.

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/api/health` | Status do processo e da base |
| `GET` | `/api/dashboard` | KPIs, séries, rankings, grupos paginados, notas e opções de filtro |
| `GET` | `/api/groups` | Apenas o bloco paginado de grupos |
| `GET` | `/api/invoices` | Lista paginada de notas (`page`, `pageSize`, `q`, `from`, `to`, `emitente`, `uf`, `itemCode`, `itemDescription`, `itemMode`) |
| `GET` | `/api/invoices/:chave` | Reconstrução completa de uma NF-e |
| `GET` | `/api/template.xlsx` | Modelo Excel com instruções, dados e exemplo |
| `POST` | `/api/import` | Upload `multipart/form-data` de XMLs e/ou `.xlsx` |
| `DELETE` | `/api/import` | Exclui as importações; exige JSON `{"confirm":"EXCLUIR"}` |
| `GET` | `/api/export.csv` | CSV dos grupos filtrados |
| `POST` | `/api/reload` | Relê a pasta de XMLs e as importações persistidas |

O upload usa o campo `files`, aceita até **1.000 arquivos**, **250 MB no total** e
**20 MB por arquivo**, e retorna quantas notas/itens foram importados, duplicados
e linhas com erro:

```bash
curl -X POST \
  -F "files=@nota1.xml" \
  -F "files=@nota2.xml" \
  -F "files=@modelo-preenchido.xlsx" \
  http://localhost:3600/api/import
```

### Parâmetros de `/api/dashboard`

| Parâmetro | Exemplo | Descrição |
| --- | --- | --- |
| `from` / `to` | `2026-05-01` | Período por data de emissão (`YYYY-MM-DD`) |
| `q` | `cabo flexível` | Busca em código, descrição, EAN, NCM, CFOP e unidade |
| `emitente` | `11222333000181` | CNPJ/CPF ou nome exato do emitente |
| `uf` | `SP` | UF do emitente |
| `ncm` | `85444900` | NCM exato |
| `cfop` | `5102` | CFOP exato |
| `groupBy` | `codigo` | `codigo`, `descricao` ou `codigo-descricao` |
| `sort` | `valor` | `valor`, `quantidade`, `precoMedio`, `notas`, `descricao`, `codigo`, `ultimaCompra` |
| `dir` | `desc` | `asc` ou `desc` |
| `page` | `1` | Página dos grupos |
| `pageSize` | `10` | Tamanho da página (1–10.000) |

Exemplo:

```bash
curl "http://localhost:3600/api/dashboard?from=2026-05-01&groupBy=descricao&sort=valor&page=1&pageSize=10"
```

Trecho da resposta:

```json
{
  "kpis": {
    "valor": 561169.15,
    "quantidade": 64998,
    "itens": 19,
    "notas": 120,
    "fornecedores": 5,
    "ticketMedio": 4676.41
  },
  "topQuantidade": [
    { "rank": 1, "codigo": "CAB-001", "quantidade": 12196, "unidade": "M", "valor": 47411.27 }
  ],
  "topValor": [
    { "rank": 1, "codigo": "LUM-032", "valor": 78332.29, "participacaoValor": 13.96 }
  ],
  "groups": { "total": 19, "page": 1, "pages": 2, "rows": [] }
}
```

O CSV usa `;` como separador, decimal com vírgula e BOM UTF-8, para abrir corretamente no Excel em português:

```bash
curl -OJ "http://localhost:3600/api/export.csv?groupBy=descricao&from=2026-05-01"
```

## Arquitetura

```text
┌────────────────────┐   volume :ro    ┌──────────────────────────────────┐
│ Pasta de XMLs      │ ──────────────▶ │ Container dados360               │
└────────────────────┘                 │  dataset.js ◀ xml-parser.js      │
                                       │        ▲                         │
┌────────────────────┐   upload       │        │ merge                   │
│ Navegador          │ ──────────────▶ │  importer.js ◀ excel.js          │
│ HTML/CSS/JS        │ ◀────────────── │        │                         │
└────────────────────┘   HTTP :3600    │  imports.json (volume gravável)  │
                                       │        └─ analytics.js           │
                                       └──────────────────────────────────┘
```

- **Sem banco de dados.** Os XMLs são lidos na inicialização e mantidos em memória. Para o volume típico de uma operação (centenas a alguns milhares de notas), a leitura leva poucas centenas de milissegundos e o painel responde sem latência de banco.
- **Sem build de frontend.** O painel usa HTML, CSS e JavaScript nativos, com gráficos SVG próprios. Isso elimina toolchain, CDN e chamadas externas no runtime.
- **Dados derivados.** O parser extrai apenas o necessário para análise: identificação da nota, emitente, datas, totais e linhas de produto. O XML original não é alterado.
- **Deduplicação.** Notas repetidas são identificadas pela chave de acesso (`chNFe`/`Id`); a primeira ocorrência é mantida e a duplicidade é contabilizada nos metadados.

### Estrutura de arquivos

```text
.
├── INSTALAR.cmd                # atalho Windows: instalar
├── ATUALIZAR.cmd               # atalho Windows: atualizar mantendo dados
├── DESINSTALAR.cmd             # atalho Windows: remover container
├── install.ps1                 # instalador Windows + Docker Desktop
├── install.sh                  # instalador Linux + Docker Engine (avançado)
├── install/
│   ├── docker/                 # instalar, atualizar e desinstalar no Linux/ZimaOS
│   ├── windows/                # atualizador Windows
│   └── README.md
├── server.js                   # bootstrap, leitura inicial e shutdown gracioso
├── src/
│   ├── app.js                  # rotas Express, static e cabeçalhos de segurança
│   ├── dataset.js              # varredura recursiva, concorrência e deduplicação
│   ├── xml-parser.js           # parser de NF-e 4.00
│   ├── analytics.js            # filtros, agrupamentos, rankings e CSV
│   ├── excel.js                # modelo e leitura de planilhas .xlsx
│   ├── importer.js             # upload, deduplicação e persistência
│   └── import-store.js         # JSON atômico no volume de importação
├── public/
│   ├── index.html              # estrutura do dashboard e modal de importação
│   ├── styles.css              # design system e responsividade
│   └── app.js                  # estado, fetch, gráficos SVG e upload
├── test/                       # testes com node:test + fixture fictícia
├── templates/
│   └── modelo-importacao.xlsx  # modelo Excel com instruções
├── scripts/generate-demo.mjs   # gerador de base fictícia
├── deploy/
│   ├── dados360-stack.yaml     # YAML para Docker Swarm / Portainer
│   ├── dados360-zimaos.yaml    # Custom App do ZimaOS (x-casaos)
│   ├── ZIMAOS.md               # guia passo a passo do ZimaOS
│   └── README.md
├── data/xml/                   # seus XMLs (ignorado pelo Git)
├── data/imports/               # importações web persistentes (ignorado pelo Git)
├── docs/                       # capturas de tela
├── compose.yaml                # Docker Compose em um host
└── Dockerfile
```

## Configuração

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `XML_DATA_DIR` | `./data/xml` no host; `/data/xml` no container | Pasta de XMLs somente leitura |
| `IMPORT_DATA_DIR` | `./data/imports` | Pasta gravável das importações no host (Compose/stack) |
| `IMPORT_DIR` | `./data/imports`; `/data/imports` no container | Caminho interno usado pelo servidor |
| `PORT` | `3600` | Porta interna do processo |
| `HOST` | `0.0.0.0` | Interface de escuta |
| `APP_PORT` | `3600` | Porta publicada no host (Compose/stack) |
| `NODE_ENV` | `production` no container | Ativa cache dos estáticos |
| `DADOS360_IMAGE` | `dados360:latest` | Imagem usada pelo YAML de stack |

O container roda como usuário `node`, com `read_only: true`, `no-new-privileges` e a pasta de XMLs montada como `:ro`. As áreas graváveis são o volume de importações (`/data/imports`) e um `tmpfs` efêmero em `/tmp`. Em Linux, o diretório de importações deve pertencer ao UID `1000`:

```bash
mkdir -p data/imports
sudo chown -R 1000:1000 data/imports
chmod 775 data/imports
```

No Windows com Docker Desktop, não é necessário ajustar permissões.

## Deploy em servidor

O projeto foi pensado para uma VPS ou servidor interno com Docker.

Forma mais rápida, já instalando o Docker quando necessário:

```bash
curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install.sh \
  -o /tmp/dados360-install.sh
sudo bash /tmp/dados360-install.sh --xml-dir /srv/dados360/xml --port 3600
```

Ou, manualmente:

```bash
git clone https://github.com/SamuelNoia/dados360.git
cd dados360
cp .env.example .env
# edite .env com APP_PORT, XML_DATA_DIR e IMPORT_DATA_DIR
docker compose up -d --build
docker compose ps
```

Para Swarm/Portainer, use [`deploy/dados360-stack.yaml`](deploy/dados360-stack.yaml).

Recomendações:

1. **Não exponha a porta diretamente à internet.** Coloque atrás de um reverse proxy com HTTPS (Caddy, Nginx ou Traefik) ou de uma VPN.
2. Mantenha os XMLs em um volume com backup e permissão restrita; o container só precisa de leitura. Faça backup também de `data/imports`.
3. Monitore `GET /api/health`; o Compose já possui healthcheck configurado.
4. Para atualizar:

```bash
# Windows: ATUALIZAR.cmd
# Linux/ZimaOS: baixa a imagem publicada e recria o container
# No ZimaOS, baixe dentro de /DATA/AppData/dados360 (o /tmp pode recusar escrita)
curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/atualizar.sh -o /DATA/AppData/dados360/atualizar.sh
sudo sh /DATA/AppData/dados360/atualizar.sh
```

Para atualizar a partir do código local:

```bash
git pull
docker compose up -d --build
```

5. A aplicação não possui autenticação própria. Se for multiusuário, adicione autenticação no proxy reverso ou evolua a API para sessão/OIDC antes de expor publicamente.

Exemplo de bloco Nginx (o TLS deve ser configurado separadamente):

```nginx
server {
    listen 443 ssl;
    server_name dados360.exemplo.com;

    location / {
        proxy_pass http://127.0.0.1:3600;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Privacidade e segurança

XMLs de NF-e contêm CNPJ, CPF, endereços, valores e dados comerciais de terceiros. Este projeto foi desenhado para que esses arquivos **não saiam do ambiente**:

- `data/xml/*.xml` e `data/imports/` estão no `.gitignore`; nenhum XML ou planilha é enviado ao GitHub.
- As capturas em `docs/` usam somente a base fictícia de `npm run demo`.
- Não há telemetria, CDN, fontes externas ou chamadas de rede no runtime do painel.
- O container não grava os XMLs da pasta original; esse volume é somente leitura.
- Importações web são normalizadas e gravadas apenas em `imports.json` no volume gravável; os arquivos enviados não são preservados como XML/Excel.
- A exportação CSV é gerada sob demanda e não fica armazenada no servidor.
- Campos de texto do CSV são neutralizados contra injeção de fórmulas no Excel/LibreOffice.
- O parser ignora a assinatura digital e o certificado; ele não valida a autenticidade fiscal da nota. Para validação fiscal, use a SEFAZ ou uma biblioteca específica.

## Limitações e próximos passos

- **NF-e apenas.** CT-e, NFS-e e outros documentos não são interpretados.
- **Sem autenticação.** Adequado para uso local/rede interna; veja [Deploy](#deploy-em-servidor).
- **Memória.** A base é mantida em RAM. Para dezenas de milhares de notas, considere SQLite/Postgres e indexação.
- **Quantidade entre unidades.** Rankings somam `qCom` e exibem `uCom`; não convertem metros, quilos e unidades entre si.
- **Sem edição de dados.** O painel é analítico; não há edição nem exclusão de notas importadas pela interface.
- **Itens cancelados/denegados.** O painel considera os XMLs presentes na pasta, independentemente do `cStat`; faça a curadoria dos arquivos antes de montar o volume.
- **Excel não substitui o XML fiscal.** A planilha serve para lançamentos gerenciais; ela não valida assinatura, chave ou autenticidade na SEFAZ.

Evoluções naturais: exclusão/gestão das importações, upload de ZIP, agendamento de ingestão, comparação entre períodos, curva ABC, preço por fornecedor, alertas de variação e autenticação com perfis.

## Licença

[MIT](LICENSE) © 2026 Samuel Noia
