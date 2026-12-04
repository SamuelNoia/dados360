import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCsv, buildDashboard, normalizeFilters } from '../src/analytics.js';

function item(codigo, descricao, quantidade, valor, extra = {}) {
  return {
    numeroItem: 1,
    codigo,
    descricao,
    descricaoNormalizada: descricao.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(),
    ean: '',
    ncm: '85444900',
    cest: '',
    cfop: '5102',
    unidade: 'UN',
    quantidade,
    valorUnitario: quantidade ? valor / quantidade : 0,
    valor,
    ...extra,
  };
}

function invoice({ chave, numero, date, supplier, cnpj, uf = 'SP', itens }) {
  return {
    arquivo: `${chave}.xml`,
    chave,
    numero,
    serie: '1',
    modelo: '55',
    naturezaOperacao: 'VENDA',
    dataEmissao: date,
    dataSaida: date,
    dataAutorizacao: date,
    status: '100',
    emitente: { nome: supplier, fantasia: supplier, cnpj, cpf: '', ie: '', uf, municipio: 'SAO PAULO' },
    destinatario: { nome: 'COMPRADOR', cnpj: '98765432000198', cpf: '', uf: 'SP', municipio: 'SAO PAULO' },
    valorNota: itens.reduce((sum, product) => sum + product.valor, 0),
    valorProdutos: itens.reduce((sum, product) => sum + product.valor, 0),
    valorFrete: 0,
    valorDesconto: 0,
    valorIcms: 0,
    itens,
    quantidadeItens: itens.length,
  };
}

function makeDataset() {
  return {
    meta: {
      source: 'teste',
      loadedAt: '2026-01-01T00:00:00.000Z',
      files: 3,
      invoices: 3,
      items: 5,
      duplicates: 0,
      errors: [],
      durationMs: 1,
    },
    invoices: [
      invoice({
        chave: '1'.repeat(44),
        numero: '1',
        date: '2026-01-10T10:00:00-03:00',
        supplier: 'ALFA MATERIAIS',
        cnpj: '11222333000181',
        itens: [
          item('P1', 'CABO AZUL', 10, 100),
          item('P2', 'FIO PRETO', 5, 50),
        ],
      }),
      invoice({
        chave: '2'.repeat(44),
        numero: '2',
        date: '2026-02-10T10:00:00-03:00',
        supplier: 'BETA ELETRICA',
        cnpj: '22333444000172',
        uf: 'MG',
        itens: [
          item('P1', 'CABO AZUL', 20, 220),
          item('P3', 'FIO PRETO', 5, 60),
        ],
      }),
      invoice({
        chave: '3'.repeat(44),
        numero: '3',
        date: '2026-03-10T10:00:00-03:00',
        supplier: 'ALFA MATERIAIS',
        cnpj: '11222333000181',
        itens: [
          item('P4', 'DISJUNTOR', 2, 300, { ncm: '85362000', unidade: 'UN' }),
        ],
      }),
    ],
  };
}

test('normalizeFilters aplica padrões e aliases', () => {
  const filters = normalizeFilters({ groupBy: 'both', sort: 'quantity', page: '2', pageSize: '20' });
  assert.equal(filters.groupBy, 'codigo-descricao');
  assert.equal(filters.sort, 'quantidade');
  assert.equal(filters.page, 2);
  assert.equal(filters.pageSize, 20);
  assert.equal(normalizeFilters({ groupBy: 'invalido' }).groupBy, 'codigo');
});

test('dashboard agrega por código e calcula KPIs', () => {
  const dashboard = buildDashboard(makeDataset(), { groupBy: 'codigo' });

  assert.equal(dashboard.kpis.valor, 730);
  assert.equal(dashboard.kpis.quantidade, 42);
  assert.equal(dashboard.kpis.linhasItens, 5);
  assert.equal(dashboard.kpis.itens, 4);
  assert.equal(dashboard.kpis.notas, 3);
  assert.equal(dashboard.kpis.fornecedores, 2);
  assert.equal(dashboard.kpis.ticketMedio, 243.33);

  assert.equal(dashboard.topQuantidade[0].codigo, 'P1');
  assert.equal(dashboard.topQuantidade[0].quantidade, 30);
  assert.equal(dashboard.topQuantidade[0].valor, 320);
  assert.equal(dashboard.topValor[0].codigo, 'P1');
  assert.equal(dashboard.groups.total, 4);
  assert.equal(dashboard.monthly.length, 3);
  assert.equal(dashboard.monthly[1].valor, 280);
});

test('filtro textual atua no nível do item', () => {
  const dashboard = buildDashboard(makeDataset(), { q: 'fio' });
  assert.equal(dashboard.kpis.valor, 110);
  assert.equal(dashboard.kpis.quantidade, 10);
  assert.equal(dashboard.kpis.linhasItens, 2);
  assert.equal(dashboard.kpis.notas, 2);
  assert.equal(dashboard.groups.total, 2);
});

test('agrupamento por descrição une códigos diferentes com a mesma descrição', () => {
  const dataset = makeDataset();
  const byCode = buildDashboard(dataset, { q: 'fio', groupBy: 'codigo' });
  const byDescription = buildDashboard(dataset, { q: 'fio', groupBy: 'descricao' });
  const byBoth = buildDashboard(dataset, { q: 'fio', groupBy: 'codigo-descricao' });

  assert.equal(byCode.groups.total, 2);
  assert.equal(byDescription.groups.total, 1);
  assert.equal(byBoth.groups.total, 2);
  assert.equal(byDescription.groups.rows[0].notas, 2);
  assert.equal(byDescription.groups.rows[0].valor, 110);
});

test('filtros de período, fornecedor, UF e NCM combinam', () => {
  const dataset = makeDataset();
  assert.equal(buildDashboard(dataset, { from: '2026-02-01', to: '2026-02-28' }).kpis.valor, 280);
  assert.equal(buildDashboard(dataset, { emitente: '22333444000172' }).kpis.notas, 1);
  assert.equal(buildDashboard(dataset, { uf: 'MG' }).kpis.notas, 1);
  assert.equal(buildDashboard(dataset, { ncm: '85362000' }).kpis.valor, 300);
});

test('paginação é limitada e ordenação por valor funciona', () => {
  const dashboard = buildDashboard(makeDataset(), { pageSize: 2, page: 99, sort: 'valor', dir: 'desc' });
  assert.equal(dashboard.groups.page, 2);
  assert.equal(dashboard.groups.rows.length, 2);
  assert.equal(dashboard.groups.rows[0].codigo, 'P3');
  assert.equal(dashboard.groups.rows[1].codigo, 'P2');
});

test('resposta vazia mantém estrutura e opções', () => {
  const dashboard = buildDashboard(makeDataset(), { q: 'produto que não existe' });
  assert.equal(dashboard.kpis.valor, 0);
  assert.equal(dashboard.groups.total, 0);
  assert.equal(dashboard.topValor.length, 0);
  assert.equal(dashboard.options.emitentes.length, 2);
});

test('CSV neutraliza fórmulas maliciosas em campos de texto', () => {
  const dataset = makeDataset();
  for (const invoice of dataset.invoices) {
    for (const product of invoice.itens) {
      product.descricao = '=HYPERLINK("http://exemplo")';
      product.descricaoNormalizada = '=HYPERLINK("HTTP://EXEMPLO")';
    }
  }
  const { csv } = buildCsv(dataset, { groupBy: 'codigo' });
  assert.match(csv, /"'=HYPERLINK/);
  assert.doesNotMatch(csv, /";"=HYPERLINK/);
});

test('CSV usa BOM, ponto e vírgula e decimal brasileiro', () => {
  const { csv, filename, count } = buildCsv(makeDataset(), { groupBy: 'codigo' });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /"Codigo";"Descricao"/);
  assert.match(csv, /"30,0000"/);
  assert.equal(count, 4);
  assert.match(filename, /^dados360-itens-codigo(?:-[^/]+)?\.csv$/);
});
