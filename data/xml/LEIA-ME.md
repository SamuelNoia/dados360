# Pasta de XMLs

Coloque aqui os arquivos `.xml` de NF-e que alimentam o painel.

- A leitura é recursiva: subpastas também são consideradas.
- Os arquivos são lidos apenas uma vez na inicialização. Para recarregar, reinicie o
  container ou chame `POST /api/reload`.
- Os arquivos XML desta pasta são ignorados pelo Git. **Nunca** faça commit de XMLs
  fiscais: eles contêm CNPJ, CPF, endereços e valores de terceiros.
- O container monta esta pasta como somente leitura (`:ro`).
