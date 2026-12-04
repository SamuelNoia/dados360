#!/usr/bin/env node
/**
 * Gera uma base fictícia de NF-e para demonstração e capturas de tela.
 * Uso: npm run demo
 * Saída: data/demo (ignorada pelo Git)
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const output = path.resolve(process.argv[2] ?? 'data/demo');

const suppliers = [
  { cnpj: '11222333000181', name: 'DISTRIBUIDORA HORIZONTE LTDA', city: 'SAO PAULO', uf: 'SP' },
  { cnpj: '22333444000172', name: 'MULTIFORNE MATERIAIS ELETRICOS', city: 'BELO HORIZONTE', uf: 'MG' },
  { cnpj: '33444555000163', name: 'CASA DO ELETRICISTA ATACADO', city: 'CURITIBA', uf: 'PR' },
  { cnpj: '44555666000154', name: 'NORTE CABOS E CONEXOES', city: 'SALVADOR', uf: 'BA' },
  { cnpj: '55666777000145', name: 'LUMINAR TECNOLOGIA EM ILUMINACAO', city: 'JOINVILLE', uf: 'SC' },
];

const products = [
  { code: 'CAB-001', name: 'CABO FLEXIVEL 2,5MM AZUL 100M', ncm: '85444900', unit: 'M', price: 3.85, min: 100, max: 900 },
  { code: 'CAB-002', name: 'CABO FLEXIVEL 4MM VERMELHO 100M', ncm: '85444900', unit: 'M', price: 5.9, min: 100, max: 800 },
  { code: 'CAB-003', name: 'CABO FLEXIVEL 6MM PRETO 100M', ncm: '85444900', unit: 'M', price: 8.45, min: 100, max: 700 },
  { code: 'CAB-010', name: 'CABO DE ALUMINIO CAA 35MM', ncm: '76149000', unit: 'M', price: 12.7, min: 100, max: 500 },
  { code: 'DIS-010', name: 'DISJUNTOR BIPOLAR 40A', ncm: '85362000', unit: 'UN', price: 42.5, min: 4, max: 40 },
  { code: 'DIS-011', name: 'DISJUNTOR TRIPOLAR 63A', ncm: '85362000', unit: 'UN', price: 86.9, min: 2, max: 24 },
  { code: 'QUA-020', name: 'QUADRO DE DISTRIBUICAO 24 DISJUNTORES', ncm: '85371090', unit: 'UN', price: 389.9, min: 1, max: 8 },
  { code: 'LUM-030', name: 'LUMINARIA LED 100W IP66', ncm: '94054100', unit: 'UN', price: 189.9, min: 2, max: 25 },
  { code: 'LUM-031', name: 'LUMINARIA LED 150W IP66', ncm: '94054100', unit: 'UN', price: 279.5, min: 2, max: 20 },
  { code: 'LUM-032', name: 'REFLETOR LED 200W', ncm: '94054200', unit: 'UN', price: 349.9, min: 2, max: 18 },
  { code: 'FIT-040', name: 'FITA ISOLANTE 19MM X 20M', ncm: '39191000', unit: 'UN', price: 6.4, min: 20, max: 200 },
  { code: 'ELE-050', name: 'ELETRODUTO CORRUGADO 3/4', ncm: '39173200', unit: 'M', price: 2.15, min: 100, max: 600 },
  { code: 'ELE-051', name: 'ELETRODUTO CORRUGADO 1', ncm: '39173200', unit: 'M', price: 3.1, min: 100, max: 500 },
  { code: 'CON-060', name: 'CONECTOR DE COMPRESSAO 35MM', ncm: '85369090', unit: 'UN', price: 18.75, min: 10, max: 100 },
  { code: 'CON-061', name: 'TERMINAL A COMPRESSAO 25MM', ncm: '85369090', unit: 'UN', price: 12.4, min: 10, max: 120 },
  { code: 'FIX-070', name: 'ABRACADEIRA NYLON 200MM', ncm: '39269090', unit: 'UN', price: 0.65, min: 100, max: 1000 },
  { code: 'FIX-071', name: 'PARAFUSO SEXTAVADO 1/4 X 2', ncm: '73181500', unit: 'UN', price: 1.15, min: 50, max: 500 },
  { code: 'FER-080', name: 'ALICATE UNIVERSAL 8 POL', ncm: '82032010', unit: 'UN', price: 54.8, min: 2, max: 20 },
  { code: 'FER-081', name: 'CHAVE DE FENDA ISOLADA 1/4', ncm: '82054000', unit: 'UN', price: 27.9, min: 3, max: 30 },
];

function createRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

const random = createRandom(360);
const pick = (array) => array[Math.floor(random() * array.length)];
const between = (min, max) => Math.floor(min + random() * (max - min + 1));

function money(value) {
  return value.toFixed(2);
}

function xmlEscape(value) {
  return String(value).replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]));
}

function makeInvoice(index, month, day, sequence) {
  const supplier = suppliers[index % suppliers.length];
  const supplierMunicipality = supplier.city;
  const supplierUf = supplier.uf;
  const productCount = between(2, 4);
  const chosen = [];
  while (chosen.length < productCount) {
    const product = pick(products);
    if (!chosen.some((entry) => entry.product.code === product.code)) chosen.push({ product });
  }

  const items = chosen.map(({ product }) => {
    const quantity = between(product.min, product.max);
    const unitPrice = product.price * (1 + (random() - 0.5) * 0.12);
    return {
      product,
      quantity,
      unitPrice,
      total: Number((quantity * unitPrice).toFixed(2)),
    };
  });
  const invoiceValue = items.reduce((sum, entry) => sum + entry.total, 0);
  const number = 1000 + sequence;
  const key = `35${month.slice(2).replace('-', '')}${supplier.cnpj}55${'001'}${String(number).padStart(9, '0')}1${'0'}${String(10000000 + sequence).padStart(8, '0')}`;
  const emission = `${month}-${String(day).padStart(2, '0')}T${String(between(8, 17)).padStart(2, '0')}:${String(between(0, 59)).padStart(2, '0')}:00-03:00`;

  const itemXml = items.map((entry, itemIndex) => {
    const { product } = entry;
    return `
      <det nItem="${itemIndex + 1}">
        <prod>
          <cProd>${product.code}</cProd>
          <cEAN>789${String(1000000000 + itemIndex + sequence * 10).slice(-10)}</cEAN>
          <xProd>${xmlEscape(product.name)}</xProd>
          <NCM>${product.ncm}</NCM>
          <CFOP>5102</CFOP>
          <uCom>${product.unit}</uCom>
          <qCom>${entry.quantity.toFixed(4)}</qCom>
          <vUnCom>${entry.unitPrice.toFixed(8)}</vUnCom>
          <vProd>${money(entry.total)}</vProd>
          <indTot>1</indTot>
        </prod>
      </det>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
  <NFe>
    <infNFe Id="NFe${key}" versao="4.00">
      <ide>
        <cUF>35</cUF>
        <cNF>${String(10000000 + sequence).padStart(8, '0')}</cNF>
        <natOp>VENDA DE MERCADORIA</natOp>
        <mod>55</mod>
        <serie>1</serie>
        <nNF>${number}</nNF>
        <dhEmi>${emission}</dhEmi>
        <tpNF>1</tpNF>
        <idDest>1</idDest>
        <cMunFG>3550308</cMunFG>
        <tpImp>1</tpImp>
        <tpEmis>1</tpEmis>
        <tpAmb>1</tpAmb>
        <finNFe>1</finNFe>
        <indFinal>0</indFinal>
      </ide>
      <emit>
        <CNPJ>${supplier.cnpj}</CNPJ>
        <xNome>${xmlEscape(supplier.name)}</xNome>
        <xFant>${xmlEscape(supplier.name.split(' ')[0])}</xFant>
        <enderEmit>
          <xLgr>RUA DO COMERCIO</xLgr>
          <nro>${100 + index}</nro>
          <xBairro>CENTRO</xBairro>
          <cMun>3550308</cMun>
          <xMun>${supplierMunicipality}</xMun>
          <UF>${supplierUf}</UF>
          <CEP>01001000</CEP>
        </enderEmit>
        <IE>123456789</IE>
      </emit>
      <dest>
        <CNPJ>98765432000198</CNPJ>
        <xNome>CONSTRUTORA EXEMPLO S.A.</xNome>
        <enderDest>
          <xLgr>AVENIDA CENTRAL</xLgr>
          <nro>500</nro>
          <xBairro>INDUSTRIAL</xBairro>
          <cMun>3550308</cMun>
          <xMun>SAO PAULO</xMun>
          <UF>SP</UF>
          <CEP>02002000</CEP>
        </enderDest>
        <indIEDest>1</indIEDest>
      </dest>${itemXml}
      <total>
        <ICMSTot>
          <vBC>${money(invoiceValue)}</vBC>
          <vICMS>${money(invoiceValue * 0.18)}</vICMS>
          <vProd>${money(invoiceValue)}</vProd>
          <vFrete>0.00</vFrete>
          <vDesc>0.00</vDesc>
          <vNF>${money(invoiceValue)}</vNF>
        </ICMSTot>
      </total>
    </infNFe>
  </NFe>
  <protNFe versao="4.00">
    <infProt>
      <chNFe>${key}</chNFe>
      <dhRecbto>${emission}</dhRecbto>
      <nProt>13526000000${String(sequence).padStart(4, '0')}</nProt>
      <cStat>100</cStat>
      <xMotivo>Autorizado o uso da NF-e</xMotivo>
    </infProt>
  </protNFe>
</nfeProc>
`;
}

await fs.mkdir(output, { recursive: true });
const months = ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
let sequence = 0;
for (const month of months) {
  const lastDay = month === '2026-12' ? 3 : 27;
  for (let index = 0; index < 15; index += 1) {
    const xml = makeInvoice(sequence, month, between(1, lastDay), sequence);
    const filename = `nfe-demo-${String(sequence + 1).padStart(4, '0')}.xml`;
    await fs.writeFile(path.join(output, filename), xml, 'utf8');
    sequence += 1;
  }
}

console.log(`[demo] ${sequence} NF-e fictícias geradas em ${output}`);
