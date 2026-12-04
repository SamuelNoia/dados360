import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  isArray: (tagName) => tagName === 'det',
});

function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function text(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (Array.isArray(value)) return text(value[0]);
  if (typeof value === 'object') {
    if ('#text' in value) return text(value['#text']);
    return '';
  }
  return '';
}

export function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const raw = text(value).replace(/\s/g, '');
  if (!raw) return 0;
  const normalized = raw.includes(',')
    ? raw.replace(/\./g, '').replace(',', '.')
    : raw;
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function normalizeText(value) {
  return text(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function digits(value) {
  return text(value).replace(/\D/g, '');
}

function cleanCode(value) {
  return text(value).replace(/\s+/g, ' ').trim();
}

function emitenteFrom(infNFe) {
  const emit = infNFe.emit ?? {};
  const ender = emit.enderEmit ?? {};
  return {
    nome: text(emit.xNome),
    fantasia: text(emit.xFant),
    cnpj: digits(emit.CNPJ),
    cpf: digits(emit.CPF),
    ie: text(emit.IE),
    uf: text(ender.UF).toUpperCase(),
    municipio: text(ender.xMun),
    ufNome: text(ender.UF),
  };
}

function destinatarioFrom(infNFe) {
  const dest = infNFe.dest ?? {};
  const ender = dest.enderDest ?? {};
  return {
    nome: text(dest.xNome),
    cnpj: digits(dest.CNPJ),
    cpf: digits(dest.CPF),
    uf: text(ender.UF).toUpperCase(),
    municipio: text(ender.xMun),
  };
}

function parseItem(det, index) {
  const prod = det.prod ?? {};
  const codigo = cleanCode(prod.cProd);
  const descricao = text(prod.xProd);
  return {
    numeroItem: Number.parseInt(text(det['@_nItem']), 10) || index + 1,
    codigo,
    descricao,
    descricaoNormalizada: normalizeText(descricao),
    ean: digits(prod.cEAN),
    ncm: digits(prod.NCM),
    cest: digits(prod.CEST),
    cfop: digits(prod.CFOP),
    unidade: text(prod.uCom).toUpperCase() || 'UN',
    quantidade: toNumber(prod.qCom),
    valorUnitario: toNumber(prod.vUnCom),
    valor: toNumber(prod.vProd || det.vItem),
  };
}

/**
 * Extrai os dados relevantes de uma NF-e (layout 4.00, com ou sem nfeProc).
 * @param {string|Buffer} xml
 * @param {string} filename
 */
export function parseNfeXml(xml, filename = 'documento.xml') {
  const content = Buffer.isBuffer(xml) ? xml.toString('utf8') : String(xml);
  const document = parser.parse(content);
  const root = document.nfeProc ?? document.NFe ?? document;
  const nfe = root.NFe ?? root;
  const infNFe = nfe.infNFe ?? root.infNFe;

  if (!infNFe) {
    throw new Error(`XML sem o nó infNFe: ${path.basename(filename)}`);
  }

  const ide = infNFe.ide ?? {};
  const total = infNFe.total?.ICMSTot ?? {};
  const protocolo = root.protNFe?.infProt ?? document.protNFe?.infProt ?? {};
  const idAttribute = text(infNFe['@_Id']);
  const chave = digits(protocolo.chNFe) || digits(idAttribute.replace(/^NFe/i, '')) || digits(path.basename(filename, path.extname(filename)));
  const itens = asArray(infNFe.det).map(parseItem);
  const valorProdutos = toNumber(total.vProd);
  const valorNota = toNumber(total.vNF) || valorProdutos;

  return {
    arquivo: path.basename(filename),
    chave,
    numero: text(ide.nNF),
    serie: text(ide.serie),
    modelo: text(ide.mod),
    naturezaOperacao: text(ide.natOp),
    dataEmissao: text(ide.dhEmi) || text(ide.dEmi),
    dataSaida: text(ide.dhSaiEnt) || text(ide.dSaiEnt),
    dataAutorizacao: text(protocolo.dhRecbto),
    status: text(protocolo.cStat),
    emitente: emitenteFrom(infNFe),
    destinatario: destinatarioFrom(infNFe),
    valorNota,
    valorProdutos,
    valorFrete: toNumber(total.vFrete),
    valorDesconto: toNumber(total.vDesc),
    valorIcms: toNumber(total.vICMS),
    itens,
    quantidadeItens: itens.length,
  };
}
