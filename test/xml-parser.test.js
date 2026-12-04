import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { normalizeText, parseNfeXml, toNumber } from '../src/xml-parser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(__dirname, 'fixtures', 'nfe-exemplo.xml');

test('toNumber aceita formato brasileiro e decimal com ponto', () => {
  assert.equal(toNumber('1.234,56'), 1234.56);
  assert.equal(toNumber('10.5000'), 10.5);
  assert.equal(toNumber(''), 0);
  assert.equal(toNumber('inválido'), 0);
});

test('normalizeText remove acentos, espaços extras e caixa', () => {
  assert.equal(normalizeText('  Cabo  Flexível  '), 'CABO FLEXIVEL');
});

test('parseNfeXml extrai cabeçalho, totais e itens da NF-e', async () => {
  const xml = await fs.readFile(fixture, 'utf8');
  const invoice = parseNfeXml(xml, 'nfe-exemplo.xml');

  assert.equal(invoice.chave, '35260111222333000181550010000001231000001234');
  assert.equal(invoice.numero, '123');
  assert.equal(invoice.serie, '1');
  assert.equal(invoice.dataEmissao, '2026-01-15T10:30:00-03:00');
  assert.equal(invoice.emitente.nome, 'FORNECEDOR HORIZONTE LTDA');
  assert.equal(invoice.emitente.cnpj, '11222333000181');
  assert.equal(invoice.emitente.uf, 'SP');
  assert.equal(invoice.valorNota, 680);
  assert.equal(invoice.valorProdutos, 680);
  assert.equal(invoice.quantidadeItens, 2);
  assert.equal(invoice.emitente.endereco.logradouro, 'RUA DAS FLORES');
  assert.equal(invoice.emitente.endereco.cep, '01001000');
  assert.equal(invoice.destinatario.cnpj, '98765432000198');
  assert.equal(invoice.totais.produtos, 680);
  assert.equal(invoice.totais.nota, 680);
  assert.deepEqual(invoice.pagamento, []);
  assert.deepEqual(invoice.informacoesAdicionais, { contribuinte: '', fisco: '' });

  assert.deepEqual(invoice.itens[0], {
    numeroItem: 1,
    codigo: 'CAB-001',
    descricao: 'CABO FLEXIVEL 2,5MM AZUL',
    descricaoNormalizada: 'CABO FLEXIVEL 2,5MM AZUL',
    ean: '7891234567890',
    ncm: '85444900',
    cest: '',
    cfop: '5102',
    unidade: 'M',
    quantidade: 100,
    valorUnitario: 5.5,
    valor: 550,
  });
});

test('parseNfeXml rejeita XML sem infNFe', () => {
  assert.throws(() => parseNfeXml('<root><foo/></root>', 'invalido.xml'), /sem o nó infNFe/);
});
