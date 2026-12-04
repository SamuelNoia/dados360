import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { buildTemplateBuffer, parseExcelBuffer } from '../src/excel.js';

const HEADERS = [
  'Chave da NF-e',
  'Número',
  'Série',
  'Data de Emissão',
  'Emitente',
  'CNPJ Emitente',
  'UF',
  'Código do Produto',
  'Descrição',
  'NCM',
  'CFOP',
  'Unidade',
  'Quantidade',
  'Valor Unitário',
  'Valor Total',
];

async function workbookBuffer(rows) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Dados');
  sheet.addRow(HEADERS);
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

test('modelo Excel contém instruções, dados e exemplo', async () => {
  const buffer = await buildTemplateBuffer();
  assert.ok(buffer.length > 10_000);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), ['Instruções', 'Dados', 'Exemplo']);
  assert.match(String(workbook.getWorksheet('Dados').getCell('A1').value), /Chave da NF-e/);
  assert.match(String(workbook.getWorksheet('Instruções').getCell('A1').value), /modelo de importação/);
  assert.equal(workbook.getWorksheet('Exemplo').getCell('A2').value.startsWith('3526'), true);
});

test('parseExcelBuffer agrupa itens da mesma nota e preserva valores', async () => {
  const buffer = await workbookBuffer([
    ['35260111222333000181550010000001231000001234', '123', '1', '15/01/2026', 'FORNECEDOR TESTE', '11222333000181', 'SP', 'P1', 'PRODUTO A', '85444900', '5102', 'UN', '10', '5,50', '55,00'],
    ['35260111222333000181550010000001231000001234', '123', '1', '15/01/2026', 'FORNECEDOR TESTE', '11222333000181', 'SP', 'P2', 'PRODUTO B', '85362000', '5102', 'UN', '2', '10', '20,00'],
  ]);
  const result = await parseExcelBuffer(buffer, 'teste.xlsx');
  assert.equal(result.errors.length, 0);
  assert.equal(result.invoices.length, 1);
  assert.equal(result.invoices[0].itens.length, 2);
  assert.equal(result.invoices[0].valorNota, 75);
  assert.equal(result.invoices[0].emitente.uf, 'SP');
  assert.equal(result.invoices[0].itens[1].valorUnitario, 10);
});

test('parseExcelBuffer calcula total pela quantidade e valor unitário', async () => {
  const buffer = await workbookBuffer([
    ['', '9001', '1', '20/11/2026', 'FORNECEDOR PLANILHA', '', 'PR', 'PLAN-01', 'CABO', '', '', 'M', '25', '4,20', ''],
  ]);
  const result = await parseExcelBuffer(buffer, 'teste.xlsx');
  assert.equal(result.invoices.length, 1);
  assert.equal(result.invoices[0].valorNota, 105);
  assert.equal(result.invoices[0].itens[0].valor, 105);
  assert.equal(result.invoices[0].chave.startsWith('EXCEL-'), true);
});

test('parseExcelBuffer reporta cabeçalhos obrigatórios ausentes', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Dados');
  sheet.addRow(['Número', 'Emitente', 'Descrição']);
  sheet.addRow(['1', 'Fornecedor', 'Produto']);
  const result = await parseExcelBuffer(Buffer.from(await workbook.xlsx.writeBuffer()), 'incompleto.xlsx');
  assert.equal(result.invoices.length, 0);
  assert.match(result.errors[0].message, /Colunas obrigatórias ausentes/);
});

test('parseExcelBuffer ignora linhas vazias e reporta linhas inválidas', async () => {
  const buffer = await workbookBuffer([
    ['', '9002', '1', '20/11/2026', 'FORNECEDOR', '', 'PR', 'P1', 'PRODUTO', '', '', 'UN', '2', '10', '20'],
    ['', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ['', '9002', '1', '20/11/2026', 'FORNECEDOR', '', 'PR', 'P2', 'PRODUTO 2', '', '', 'UN', '0', '10', '20'],
  ]);
  const result = await parseExcelBuffer(buffer, 'linhas.xlsx');
  assert.equal(result.invoices.length, 1);
  assert.equal(result.invoices[0].itens.length, 1);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0].message, /Quantidade/);
});

test('parseExcelBuffer rejeita arquivo que não é xlsx', async () => {
  const result = await parseExcelBuffer(Buffer.from('não é excel'), 'arquivo.xlsx');
  assert.equal(result.invoices.length, 0);
  assert.match(result.errors[0].message, /inválido ou corrompido/);
});
