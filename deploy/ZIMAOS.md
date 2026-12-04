# Dados360 no ZimaOS

O Dados360 pode ser instalado como **aplicativo personalizado** do ZimaOS usando
o YAML pronto [`dados360-zimaos.yaml`](dados360-zimaos.yaml). A imagem é pública
no GHCR ([pacote](https://github.com/SamuelNoia/dados360/pkgs/container/dados360)),
então o NAS não precisa compilar nada.

A versão atual é **1.2.0**, com importação de até **1.000 arquivos** por envio
e reconstrução completa da NF-e ao clicar em uma nota.

Arquivo para download/importação:

```text
https://raw.githubusercontent.com/SamuelNoia/dados360/main/deploy/dados360-zimaos.yaml
```

## 1. Crie as pastas de XMLs e importações

No ZimaOS, crie:

```text
/DATA/AppData/dados360/xml
/DATA/AppData/dados360/imports
```

Você pode usar o **Files** do ZimaOS, um compartilhamento SMB ou o terminal:

```bash
sudo mkdir -p /DATA/AppData/dados360/xml /DATA/AppData/dados360/imports
sudo chown -R 1000:1000 /DATA/AppData/dados360/imports
chmod 775 /DATA/AppData/dados360/imports
```

Envie para a pasta `xml` os arquivos `.xml` das NF-e. O container lê esses
arquivos de forma recursiva e **somente leitura**.

A pasta `imports` é gravável e guarda as notas enviadas pelo botão **Importar**
do painel (XML ou Excel). Ela precisa pertencer ao UID `1000`, o usuário do
container.

> Se seus XMLs já estão em outro compartilhamento, altere a linha correspondente
> no YAML:
>
> ```yaml
> volumes:
>   - /DATA/shares/notas:/data/xml:ro
>   - /DATA/AppData/dados360/imports:/data/imports
> ```

## 2. Instale pelo YAML

1. Abra o **App Store** do ZimaOS.
2. Clique em **+** e escolha **Instalar aplicativo personalizado**.
3. Selecione a aba **YAML**.
4. Cole o conteúdo de [`dados360-zimaos.yaml`](dados360-zimaos.yaml) ou use
   **Importar**.
5. Clique em **Instalar**.

O ZimaOS cria o container, configura o healthcheck e publica a porta `3600`.
Depois da instalação, use **Importar** no painel para enviar XMLs ou o modelo
Excel; não é necessário copiar arquivos para dentro do container.

## 3. Acesse

```text
http://IP-DO-ZIMAOS:3600
```

O ícone do Dados360 também aparece na tela inicial do ZimaOS.

Se a porta `3600` já estiver em uso, troque as duas ocorrências no YAML:

```yaml
ports:
  - target: 3600
    published: "8080"
    protocol: tcp

x-casaos:
  port_map: "8080"
```

Depois acesse `http://IP-DO-ZIMAOS:8080`.

## 4. Confira a saúde

```bash
curl http://IP-DO-ZIMAOS:3600/api/health
```

Resposta esperada:

```json
{
  "status": "ok",
  "dataset": { "invoices": 159, "items": 217 }
}
```

Se `invoices` estiver em `0`, confira se existem XMLs na pasta e se o caminho do
volume está correto. O container usa o UID `1000`; os arquivos precisam ser
legíveis por esse usuário:

```bash
sudo chmod -R a+rX /DATA/AppData/dados360/xml
sudo chown -R 1000:1000 /DATA/AppData/dados360/imports
chmod 775 /DATA/AppData/dados360/imports
```

## Atualizar

A imagem usa a tag `latest`, como no Puxador: ao remover o aplicativo e
instalar novamente, o ZimaOS baixa a versão publicada mais recente.

Se a tela ainda mostrar a versão antiga:

1. No ZimaOS, abra o Dados360 e **remova o aplicativo/container**.
2. Confirme que os volumes externos `/DATA/AppData/dados360/xml` e
   `/DATA/AppData/dados360/imports` permanecem no disco.
3. Importe novamente o YAML atualizado e instale.
4. Abra o painel e pressione **Ctrl + Shift + R** para limpar o cache do navegador.
5. Confirme no rodapé **v1.2.0**, o limite de **1.000 arquivos** e a seção
   **Notas fiscais** com notas clicáveis.

**Atualização por um comando (recomendado):**

```bash
curl -fsSL https://raw.githubusercontent.com/SamuelNoia/dados360/main/install/docker/atualizar.sh -o /tmp/dados360-update.sh
sudo sh /tmp/dados360-update.sh
```

O script baixa `latest`, detecta o compose interno do app ZimaOS e recria o
container pelo próprio compose. Assim o tile do aplicativo continua funcionando,
os labels são preservados e os dados em `/DATA/AppData/dados360` não são movidos
para o trash. Ele não depende do botão “Atualizar” do painel, que apenas recarrega
os XMLs.

## Segurança

- O painel **não possui autenticação**. Use apenas em LAN/VPN ou coloque atrás
  de um proxy com autenticação.
- A pasta de XMLs é montada como `:ro`; o container não altera os arquivos.
- Não publique a porta `3600` diretamente na internet sem autenticação.
- XMLs de NF-e contêm CNPJ, CPF e valores de terceiros; mantenha backup e
  permissões restritas.

## Referências do formato

O bloco `x-casaos` segue a
[referência oficial do ZimaOS](https://www.zimaspace.com/docs/pt-PT/developer/app-store-compose-x-casaos).
