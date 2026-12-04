import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { loadDataset } from '../src/dataset.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let server;
let baseUrl;
let dataset;

before(async () => {
  dataset = await loadDataset(path.join(__dirname, 'fixtures'));
  const app = createApp({
    getDataset: () => dataset,
    reload: async () => dataset,
    importData: async (files) => ({
      files: files.length,
      parsedFiles: files.length,
      importedInvoices: 1,
      importedItems: 1,
      duplicates: 0,
      storedInvoices: 1,
      errors: [],
      warnings: [],
    }),
    clearImports: async () => ({ removed: 1, dataset: dataset.meta }),
  });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test('GET /api/health responde com o estado da base', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.version, '1.4.0');
  assert.equal(body.dataset.invoices, 1);
  assert.equal(body.dataset.items, 2);
});

test('GET /api/dashboard retorna KPIs, rankings e grupos', async () => {
  const response = await fetch(`${baseUrl}/api/dashboard?groupBy=codigo&pageSize=10`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-security-policy'), /default-src 'self'/);
  const body = await response.json();
  assert.equal(body.kpis.valor, 680);
  assert.equal(body.kpis.notas, 1);
  assert.equal(body.topQuantidade[0].codigo, 'CAB-001');
  assert.equal(body.groups.total, 2);
  assert.equal(body.options.emitentes[0].value, '11222333000181');
});

test('GET /api/export.csv retorna anexo CSV', async () => {
  const response = await fetch(`${baseUrl}/api/export.csv?groupBy=descricao`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/csv/);
  assert.match(response.headers.get('content-disposition'), /attachment/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.match(bytes.toString('utf8'), /CABO FLEXIVEL 2,5MM AZUL/);
});

test('GET /api/invoices lista e detalha uma nota', async () => {
  const listResponse = await fetch(`${baseUrl}/api/invoices?page=1&pageSize=10`);
  assert.equal(listResponse.status, 200);
  const list = await listResponse.json();
  assert.equal(list.total, 1);
  assert.equal(list.rows[0].numero, '123');
  assert.equal(list.rows[0].quantidadeItens, 2);
  assert.equal(list.rows[0].cnpj, '11222333000181');

  const itemResponse = await fetch(`${baseUrl}/api/invoices?itemCode=CAB-001&itemMode=codigo&pageSize=10`);
  assert.equal(itemResponse.status, 200);
  const itemList = await itemResponse.json();
  assert.equal(itemList.total, 1);
  assert.equal(itemList.rows[0].itemQuantity, 100);
  assert.equal(itemList.rows[0].itemValue, 550);
  assert.equal(itemList.rows[0].itemUnitPrice, 5.5);
  assert.equal(itemList.item.summary.suppliers, 1);
  assert.equal(itemList.item.summary.quantity, 100);
  assert.equal(itemList.item.summary.value, 550);

  const descriptionResponse = await fetch(`${baseUrl}/api/invoices?itemDescription=${encodeURIComponent('CABO FLEXIVEL 2,5MM AZUL')}&itemMode=descricao`);
  assert.equal(descriptionResponse.status, 200);
  const descriptionList = await descriptionResponse.json();
  assert.equal(descriptionList.total, 1);
  assert.equal(descriptionList.item.mode, 'descricao');

  const detailResponse = await fetch(`${baseUrl}/api/invoices/35260111222333000181550010000001231000001234`);
  assert.equal(detailResponse.status, 200);
  const detail = await detailResponse.json();
  assert.equal(detail.invoice.emitente.endereco.municipio, 'SAO PAULO');
  assert.equal(detail.invoice.itens.length, 2);
  assert.equal(detail.invoice.totais.nota, 680);

  const missing = await fetch(`${baseUrl}/api/invoices/00000000000000000000000000000000000000000000`);
  assert.equal(missing.status, 404);
});

test('GET /api/template.xlsx entrega o modelo com instruções', async () => {
  const response = await fetch(`${baseUrl}/api/template.xlsx`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /spreadsheetml/);
  assert.match(response.headers.get('content-disposition'), /modelo-importacao/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0, 2).toString(), 'PK');
  assert.ok(bytes.length > 10_000);
});

test('POST /api/import recebe arquivos multipart', async () => {
  const form = new FormData();
  form.append('files', new Blob(['<nfeProc/>'], { type: 'text/xml' }), 'nota.xml');
  const response = await fetch(`${baseUrl}/api/import`, { method: 'POST', body: form });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.files, 1);
  assert.equal(body.importedInvoices, 1);
});

test('DELETE /api/import exige confirmação', async () => {
  const denied = await fetch(`${baseUrl}/api/import`, { method: 'DELETE' });
  assert.equal(denied.status, 400);
  const confirmed = await fetch(`${baseUrl}/api/import`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirm: 'EXCLUIR' }),
  });
  assert.equal(confirmed.status, 200);
  const body = await confirmed.json();
  assert.equal(body.removed, 1);
  assert.equal(body.status, 'ok');
});

test('POST /api/import rejeita extensão não suportada', async () => {
  const form = new FormData();
  form.append('files', new Blob(['x'], { type: 'text/plain' }), 'arquivo.txt');
  const response = await fetch(`${baseUrl}/api/import`, { method: 'POST', body: form });
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.match(body.error, /\.xml.*\.xlsx/);
});

test('POST /api/reload devolve metadados da base', async () => {
  const response = await fetch(`${baseUrl}/api/reload`, { method: 'POST' });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.dataset.invoices, 1);
});

test('endpoint de API inexistente responde 404 em JSON', async () => {
  const response = await fetch(`${baseUrl}/api/nao-existe`);
  assert.equal(response.status, 404);
  const body = await response.json();
  assert.match(body.error, /não encontrado/i);
});

test('página inicial é servida com o painel', async () => {
  const response = await fetch(`${baseUrl}/`);
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.match(body, /id="monthly-chart"/);
  assert.match(body, /Dados360/);
});
