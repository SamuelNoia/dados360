import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { loadDataset } from '../src/dataset.js';
import { importUploadedFiles } from '../src/importer.js';
import { clearImportedInvoices, loadImportedInvoices, mergeImportedInvoices, saveImportedInvoices } from '../src/import-store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(__dirname, 'fixtures', 'nfe-exemplo.xml');

async function tempImportDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'dados360-import-'));
}

async function excelBuffer() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Dados');
  sheet.addRow(['Chave da NF-e', 'Número', 'Série', 'Data de Emissão', 'Emitente', 'CNPJ Emitente', 'UF', 'Código do Produto', 'Descrição', 'NCM', 'CFOP', 'Unidade', 'Quantidade', 'Valor Unitário', 'Valor Total']);
  sheet.addRow(['', '9001', '1', '20/11/2026', 'FORNECEDOR PLANILHA', '33444555000163', 'PR', 'PLAN-01', 'CABO PLANILHA', '85444900', '5102', 'M', '25', '4,20', '105']);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

test('importa XML e Excel, persiste e deduplica', async () => {
  const directory = await tempImportDir();
  try {
    const source = {
      invoices: [],
      meta: { source: 'vazio', files: 0, invoices: 0, items: 0, errors: [], duplicates: 0, durationMs: 0 },
    };
    const xml = await fs.readFile(fixture);

    const first = await importUploadedFiles([
      { originalname: 'nfe.xml', buffer: xml },
      { originalname: 'planilha.xlsx', buffer: await excelBuffer() },
    ], { sourceInvoices: source.invoices, importDir: directory });

    assert.equal(first.importedInvoices, 2);
    assert.equal(first.importedItems, 3);
    assert.equal(first.duplicates, 0);
    assert.equal(first.errors.length, 0);

    const stored = await loadImportedInvoices(directory);
    assert.equal(stored.length, 2);

    const second = await importUploadedFiles([
      { originalname: 'nfe.xml', buffer: xml },
    ], { sourceInvoices: source.invoices, importDir: directory });
    assert.equal(second.importedInvoices, 0);
    assert.equal(second.duplicates, 1);

    const merged = mergeImportedInvoices(source, await loadImportedInvoices(directory));
    assert.equal(merged.invoices.length, 2);
    assert.equal(merged.meta.imported, 2);
    assert.equal(merged.meta.invoices, 2);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('pasta de XMLs tem precedência sobre importação com a mesma chave', async () => {
  const directory = await tempImportDir();
  try {
    const source = await loadDataset(path.join(__dirname, 'fixtures'));
    const duplicate = { ...source.invoices[0], arquivo: 'importado.xml', valorNota: 999 };
    await saveImportedInvoices(directory, [duplicate]);
    const merged = mergeImportedInvoices(source, await loadImportedInvoices(directory));
    assert.equal(merged.invoices.length, 1);
    assert.equal(merged.invoices[0].valorNota, 680);
    assert.equal(merged.meta.imported, 0);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('limpa todas as importações e preserva a pasta de XMLs', async () => {
  const directory = await tempImportDir();
  try {
    const source = await loadDataset(path.join(__dirname, 'fixtures'));
    await saveImportedInvoices(directory, [source.invoices[0]]);
    assert.equal((await loadImportedInvoices(directory)).length, 1);
    const removed = await clearImportedInvoices(directory);
    assert.equal(removed, 1);
    assert.deepEqual(await loadImportedInvoices(directory), []);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('arquivo de importação inválido é rejeitado com erro claro', async () => {
  const directory = await tempImportDir();
  try {
    const source = await loadDataset(path.join(__dirname, 'fixtures'));
    const result = await importUploadedFiles([
      { originalname: 'arquivo.txt', buffer: Buffer.from('x') },
    ], { sourceInvoices: source.invoices, importDir: directory });
    assert.equal(result.importedInvoices, 0);
    assert.match(result.errors[0].message, /Formato não suportado/);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
