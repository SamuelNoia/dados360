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

function enderecoFrom(ender = {}) {
  return {
    logradouro: text(ender.xLgr),
    numero: text(ender.nro),
    complemento: text(ender.xCpl),
    bairro: text(ender.xBairro),
    cep: digits(ender.CEP),
    municipio: text(ender.xMun),
    uf: text(ender.UF).toUpperCase(),
    fone: digits(ender.fone),
  };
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
    endereco: enderecoFrom(ender),
  };
}

function destinatarioFrom(infNFe) {
  const dest = infNFe.dest ?? {};
  const ender = dest.enderDest ?? {};
  return {
    nome: text(dest.xNome),
    cnpj: digits(dest.CNPJ),
    cpf: digits(dest.CPF),
    ie: text(dest.IE),
    uf: text(ender.UF).toUpperCase(),
    municipio: text(ender.xMun),
    endereco: enderecoFrom(ender),
  };
}

function pagamentoFrom(infNFe) {
  return asArray(infNFe.pag?.detPag).map((pag) => ({
    indicador: text(pag.indPag),
    tipo: text(pag.tPag),
    descricao: text(pag.xPag),
    valor: toNumber(pag.vPag),
  }));
}

function cobrancaFrom(infNFe) {
  const cobr = infNFe.cobr ?? {};
  const fatura = cobr.fat ?? {};
  return {
    fatura: {
      numero: text(fatura.nFat),
      valorOriginal: toNumber(fatura.vOrig),
      desconto: toNumber(fatura.vDesc),
      valorLiquido: toNumber(fatura.vLiq),
    },
    duplicatas: asArray(cobr.dup).map((dup) => ({
      numero: text(dup.nDup),
      vencimento: text(dup.dVenc),
      valor: toNumber(dup.vDup),
    })),
  };
}

function transporteFrom(infNFe) {
  const transp = infNFe.transp ?? {};
  const transportadora = transp.transporta ?? {};
  return {
    modalidadeFrete: text(transp.modFrete),
    transportadora: {
      nome: text(transportadora.xNome),
      cnpj: digits(transportadora.CNPJ),
      cpf: digits(transportadora.CPF),
      ie: text(transportadora.IE),
      endereco: text(transportadora.xEnder),
      municipio: text(transportadora.xMun),
      uf: text(transportadora.UF).toUpperCase(),
    },
    volumes: asArray(transp.vol).map((volume) => ({
      quantidade: toNumber(volume.qVol),
      especie: text(volume.esp),
      marca: text(volume.marca),
      numeracao: text(volume.nVol),
      pesoLiquido: toNumber(volume.pesoL),
      pesoBruto: toNumber(volume.pesoB),
    })),
  };
}

function informacoesAdicionaisFrom(infNFe) {
  const adic = infNFe.infAdic ?? {};
  return {
    contribuinte: text(adic.infCpl),
    fisco: text(adic.infAdFisco),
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
  const totais = {
    baseIcms: toNumber(total.vBC),
    icms: toNumber(total.vICMS),
    icmsDesonerado: toNumber(total.vICMSDeson),
    fcp: toNumber(total.vFCP),
    baseIcmsSt: toNumber(total.vBCST),
    icmsSt: toNumber(total.vST),
    fcpSt: toNumber(total.vFCPST),
    fcpStRetido: toNumber(total.vFCPSTRet),
    produtos: valorProdutos,
    frete: toNumber(total.vFrete),
    seguro: toNumber(total.vSeg),
    desconto: toNumber(total.vDesc),
    ii: toNumber(total.vII),
    ipi: toNumber(total.vIPI),
    ipiDevolvido: toNumber(total.vIPIDevol),
    pis: toNumber(total.vPIS),
    cofins: toNumber(total.vCOFINS),
    outrasDespesas: toNumber(total.vOutro),
    nota: valorNota,
  };

  return {
    arquivo: path.basename(filename),
    chave,
    numero: text(ide.nNF),
    serie: text(ide.serie),
    modelo: text(ide.mod),
    naturezaOperacao: text(ide.natOp),
    tipoOperacao: text(ide.tpNF),
    finalidade: text(ide.finNFe),
    presenca: text(ide.indPres),
    versao: text(infNFe['@_versao']),
    dataEmissao: text(ide.dhEmi) || text(ide.dEmi),
    dataSaida: text(ide.dhSaiEnt) || text(ide.dSaiEnt),
    dataAutorizacao: text(protocolo.dhRecbto),
    status: text(protocolo.cStat),
    motivoStatus: text(protocolo.xMotivo),
    protocolo: text(protocolo.nProt),
    emitente: emitenteFrom(infNFe),
    destinatario: destinatarioFrom(infNFe),
    valorNota,
    valorProdutos,
    valorFrete: totais.frete,
    valorDesconto: totais.desconto,
    valorIcms: totais.icms,
    totais,
    pagamento: pagamentoFrom(infNFe),
    cobranca: cobrancaFrom(infNFe),
    transporte: transporteFrom(infNFe),
    informacoesAdicionais: informacoesAdicionaisFrom(infNFe),
    itens,
    quantidadeItens: itens.length,
  };
}
