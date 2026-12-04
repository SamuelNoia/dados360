import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { normalizeText, toNumber } from './xml-parser.js';

export const MAX_EXCEL_ROWS = 50_000;
const MAX_TEMPLATE_VALIDATION_ROWS = 2_000;
const UF_LIST = 'AC,AL,AP,AM,BA,CE,DF,ES,GO,MA,MT,MS,MG,PA,PB,PR,PE,PI,RJ,RN,RS,RO,RR,SC,SP,SE,TO';

const COLUMNS = [
  {
    key: 'chave',
    header: 'Chave da NF-e',
    width: 46,
    aliases: ['chavedanfe', 'chavenfe', 'chaveacesso', 'chave'],
    note: 'Opcional. Se informada, deve ter os 44 dígitos da chave de acesso. Ajuda a evitar duplicidades.',
  },
  {
    key: 'numero',
    header: 'Número',
    width: 11,
    aliases: ['numero', 'numeronf', 'numeronota', 'n', 'no', 'num'],
    note: 'Obrigatório quando a chave não for informada.',
  },
  {
    key: 'serie',
    header: 'Série',
    width: 8,
    aliases: ['serie', 'series'],
    note: 'Série da nota fiscal. Ex.: 1.',
  },
  {
    key: 'data',
    header: 'Data de Emissão',
    width: 16,
    aliases: ['datadeemissao', 'dataemissao', 'data', 'emissao'],
    note: 'Obrigatória. Use DD/MM/AAAA ou uma célula de data do Excel.',
  },
  {
    key: 'emitente',
    header: 'Emitente',
    width: 34,
    aliases: ['emitente', 'fornecedor', 'nomeemitente', 'nomedofornecedor'],
    note: 'Obrigatório. Nome do fornecedor que emitiu a nota.',
  },
  {
    key: 'cnpj',
    header: 'CNPJ Emitente',
    width: 20,
    aliases: ['cnpjemitente', 'cnpj', 'cpfcnpj', 'documentoemitente'],
    note: 'Opcional. Se a chave tiver 44 dígitos, o CNPJ é extraído dela.',
  },
  {
    key: 'uf',
    header: 'UF',
    width: 7,
    aliases: ['uf', 'ufemitente', 'estado'],
    note: 'Opcional. Sigla com duas letras, como SP, MG ou PA.',
  },
  {
    key: 'codigo',
    header: 'Código do Produto',
    width: 20,
    aliases: ['codigodoproduto', 'codigo', 'codprod', 'cod', 'sku'],
    note: 'Obrigatório. Código usado no agrupamento por código.',
  },
  {
    key: 'descricao',
    header: 'Descrição',
    width: 46,
    aliases: ['descricao', 'descricaodoproduto', 'produto', 'desc'],
    note: 'Obrigatória. Descrição do item.',
  },
  {
    key: 'ncm',
    header: 'NCM',
    width: 12,
    aliases: ['ncm', 'codigoncm'],
    note: 'Opcional. Informe os 8 dígitos, sem pontos.',
  },
  {
    key: 'cfop',
    header: 'CFOP',
    width: 9,
    aliases: ['cfop'],
    note: 'Opcional. Ex.: 5102.',
  },
  {
    key: 'unidade',
    header: 'Unidade',
    width: 10,
    aliases: ['unidade', 'un', 'ucom', 'umedida'],
    note: 'Opcional. Ex.: UN, M, KG. O padrão é UN.',
  },
  {
    key: 'quantidade',
    header: 'Quantidade',
    width: 13,
    aliases: ['quantidade', 'qtd', 'qcom', 'qtde'],
    note: 'Obrigatória. Quantidade comprada, maior que zero.',
  },
  {
    key: 'valorUnitario',
    header: 'Valor Unitário',
    width: 16,
    aliases: ['valorunitario', 'valorunit', 'precounitario', 'vlunitario', 'unitario'],
    note: 'Opcional se o Valor Total for informado. Não use R$ na célula.',
  },
  {
    key: 'valorTotal',
    header: 'Valor Total',
    width: 16,
    aliases: ['valortotal', 'valordototal', 'total', 'valor', 'vlprod'],
    note: 'Opcional se Quantidade e Valor Unitário forem informados.',
  },
];

const ALIAS_TO_KEY = new Map();
for (const column of COLUMNS) {
  ALIAS_TO_KEY.set(normalizeHeader(column.header), column.key);
  for (const alias of column.aliases) ALIAS_TO_KEY.set(normalizeHeader(alias), column.key);
}

function normalizeHeader(value) {
  return normalizeText(value).replace(/[^A-Z0-9]/g, '');
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function onlyDigits(value) {
  return String(value ?? '').replace(/\D/g, '');
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function cellRaw(cell) {
  let value = cell?.value;
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    if (value.result !== undefined) value = value.result;
    else if (value.text !== undefined) value = value.text;
    else if (Array.isArray(value.richText)) value = value.richText.map((part) => part.text ?? '').join('');
    else if (value.hyperlink) value = value.text ?? value.hyperlink;
    else if (value instanceof Error) return '';
    else return '';
  }
  return value;
}

function cellText(cell) {
  const value = cellRaw(cell);
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

function cellNumber(cell) {
  const value = cellRaw(cell);
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const cleaned = String(value ?? '').replace(/[^\d,.\-]/g, '');
  return toNumber(cleaned);
}

export function normalizeExcelDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getUTCFullYear()}-${pad2(value.getUTCMonth() + 1)}-${pad2(value.getUTCDate())}`;
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 20_000 && value < 80_000) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86_400_000);
    return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
  }

  const text = String(value ?? '').trim();
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    const candidate = text.slice(0, 10);
    return isValidDate(candidate) ? candidate : '';
  }

  const match = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/.exec(text);
  if (!match) return '';
  let year = Number(match[3]);
  if (year < 100) year += 2000;
  const candidate = `${year}-${pad2(Number(match[2]))}-${pad2(Number(match[1]))}`;
  return isValidDate(candidate) ? candidate : '';
}

function isValidDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function invoiceKeyFor(chave, cnpj, emitente, numero, serie, data) {
  if (chave.length === 44) return chave;
  const identity = [cnpj, normalizeText(emitente), numero, serie, data].join('|');
  const hash = crypto.createHash('sha1').update(identity).digest('hex').slice(0, 20).toUpperCase();
  return `EXCEL-${hash}`;
}

function headerMapForRow(row) {
  const map = {};
  const found = [];
  const cellCount = Math.max(row.cellCount, COLUMNS.length);
  for (let column = 1; column <= cellCount; column += 1) {
    const header = normalizeHeader(cellText(row.getCell(column)));
    if (!header) continue;
    const key = ALIAS_TO_KEY.get(header);
    if (key && !map[key]) {
      map[key] = column;
      found.push(key);
    }
  }
  return { map, found };
}

function findDataSheet(workbook) {
  const sheets = workbook.worksheets;
  const preferred = sheets.find((sheet) => normalizeText(sheet.name) === 'DADOS');
  const candidates = preferred ? [preferred] : sheets.filter((sheet) => !['INSTRUCOES', 'EXEMPLO', 'LEIAME'].includes(normalizeText(sheet.name)));
  const all = preferred ? [preferred, ...candidates.filter((sheet) => sheet !== preferred)] : [...candidates, ...sheets];

  let best = null;
  for (const sheet of all) {
    const lastRow = Math.min(Math.max(sheet.actualRowCount, 1), 15);
    for (let rowNumber = 1; rowNumber <= lastRow; rowNumber += 1) {
      const { map, found } = headerMapForRow(sheet.getRow(rowNumber));
      if (found.length > (best?.score ?? 0)) {
        best = { sheet, rowNumber, map, score: found.length };
      }
    }
  }
  return best;
}

function missingRequired(map) {
  const missing = [];
  if (!map.chave && !map.numero) missing.push('Chave da NF-e ou Número');
  if (!map.data) missing.push('Data de Emissão');
  if (!map.emitente) missing.push('Emitente');
  if (!map.codigo) missing.push('Código do Produto');
  if (!map.descricao) missing.push('Descrição');
  if (!map.quantidade) missing.push('Quantidade');
  if (!map.valorTotal && !map.valorUnitario) missing.push('Valor Total ou Valor Unitário');
  return missing;
}

/**
 * Lê uma planilha .xlsx e transforma as linhas da aba "Dados" em notas/item.
 * Cada linha representa um item; campos da nota podem se repetir.
 */
export async function parseExcelBuffer(buffer, filename = 'planilha.xlsx') {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    return {
      invoices: [],
      errors: [{ file: filename, row: 0, message: 'Arquivo Excel inválido ou corrompido. Use o modelo .xlsx do Dados360.' }],
      warnings: [],
      rowCount: 0,
    };
  }

  const target = findDataSheet(workbook);
  if (!target) {
    return {
      invoices: [],
      errors: [{ file: filename, row: 0, message: 'Nenhuma aba com cabeçalhos foi encontrada. Use a aba Dados do modelo.' }],
      warnings: [],
      rowCount: 0,
    };
  }

  const missing = missingRequired(target.map);
  if (missing.length > 0) {
    return {
      invoices: [],
      errors: [{
        file: filename,
        row: target.rowNumber,
        message: `Colunas obrigatórias ausentes: ${missing.join(', ')}. Baixe o modelo atualizado.`,
      }],
      warnings: [],
      rowCount: 0,
    };
  }

  const errors = [];
  const warnings = [];
  const invoicesByKey = new Map();
  let rowCount = 0;
  const sheet = target.sheet;
  const lastRow = Math.min(sheet.actualRowCount, target.rowNumber + MAX_EXCEL_ROWS);

  for (let rowNumber = target.rowNumber + 1; rowNumber <= lastRow; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const get = (key) => (target.map[key] ? row.getCell(target.map[key]) : null);
    const text = (key) => cellText(get(key));
    const isEmpty = COLUMNS.every((column) => text(column.key) === '');
    if (isEmpty) continue;
    rowCount += 1;

    try {
      const rawChave = text('chave');
      const digitsChave = onlyDigits(rawChave);
      const chave = digitsChave.length === 44 ? digitsChave : '';
      if (rawChave && !chave) {
        warnings.push({ file: filename, row: rowNumber, message: 'Chave da NF-e inválida (não tem 44 dígitos); será usado um identificador gerado.' });
      }

      const numero = text('numero');
      const serie = text('serie') || (chave ? chave.slice(22, 25) : '');
      const emitente = text('emitente');
      const cnpj = onlyDigits(text('cnpj')) || (chave ? chave.slice(6, 20) : '');
      const uf = text('uf').toUpperCase().slice(0, 2);
      const data = normalizeExcelDate(cellRaw(get('data')));
      if (!data) throw new Error('Data de Emissão inválida. Use DD/MM/AAAA ou uma célula de data.');
      if (!emitente) throw new Error('Emitente é obrigatório.');
      if (!chave && !numero) throw new Error('Informe a Chave da NF-e ou o Número.');

      const codigo = text('codigo');
      const descricao = text('descricao');
      if (!codigo) throw new Error('Código do Produto é obrigatório.');
      if (!descricao) throw new Error('Descrição é obrigatória.');

      const quantidade = cellNumber(get('quantidade'));
      if (!Number.isFinite(quantidade) || quantidade <= 0) throw new Error('Quantidade deve ser maior que zero.');

      const totalText = text('valorTotal');
      const unitText = text('valorUnitario');
      let valorTotal;
      let valorUnitario;
      if (totalText !== '') {
        valorTotal = cellNumber(get('valorTotal'));
      } else if (unitText !== '') {
        valorTotal = round(quantidade * cellNumber(get('valorUnitario')), 2);
      } else {
        throw new Error('Informe o Valor Total ou o Valor Unitário.');
      }
      if (!Number.isFinite(valorTotal) || valorTotal < 0) throw new Error('Valor Total inválido.');

      if (unitText !== '') {
        valorUnitario = cellNumber(get('valorUnitario'));
      } else {
        valorUnitario = round(valorTotal / quantidade, 4);
      }
      if (!Number.isFinite(valorUnitario) || valorUnitario < 0) throw new Error('Valor Unitário inválido.');

      const key = invoiceKeyFor(chave, cnpj, emitente, numero, serie, data);
      if (!invoicesByKey.has(key)) {
        invoicesByKey.set(key, {
          arquivo: filename,
          chave: key,
          numero: numero || (chave ? chave.slice(25, 34) : ''),
          serie,
          modelo: '55',
          naturezaOperacao: 'IMPORTACAO EXCEL',
          dataEmissao: data,
          dataSaida: '',
          dataAutorizacao: '',
          status: 'IMPORTADO',
          motivoStatus: 'Importado por planilha',
          origem: 'excel',
          emitente: {
            nome: emitente,
            fantasia: emitente,
            cnpj,
            cpf: '',
            ie: '',
            uf,
            municipio: '',
            ufNome: uf,
            endereco: {
              logradouro: '',
              numero: '',
              complemento: '',
              bairro: '',
              cep: '',
              municipio: '',
              uf,
              fone: '',
            },
          },
          destinatario: {
            nome: '',
            cnpj: '',
            cpf: '',
            ie: '',
            uf: '',
            municipio: '',
            endereco: {
              logradouro: '',
              numero: '',
              complemento: '',
              bairro: '',
              cep: '',
              municipio: '',
              uf: '',
              fone: '',
            },
          },
          valorNota: 0,
          valorProdutos: 0,
          valorFrete: 0,
          valorDesconto: 0,
          valorIcms: 0,
          totais: {
            baseIcms: 0,
            icms: 0,
            icmsDesonerado: 0,
            fcp: 0,
            baseIcmsSt: 0,
            icmsSt: 0,
            fcpSt: 0,
            fcpStRetido: 0,
            produtos: 0,
            frete: 0,
            seguro: 0,
            desconto: 0,
            ii: 0,
            ipi: 0,
            ipiDevolvido: 0,
            pis: 0,
            cofins: 0,
            outrasDespesas: 0,
            nota: 0,
          },
          pagamento: [],
          cobranca: { fatura: { numero: '', valorOriginal: 0, desconto: 0, valorLiquido: 0 }, duplicatas: [] },
          transporte: {
            modalidadeFrete: '',
            transportadora: { nome: '', cnpj: '', cpf: '', ie: '', endereco: '', municipio: '', uf: '' },
            volumes: [],
          },
          informacoesAdicionais: { contribuinte: '', fisco: '' },
          itens: [],
          quantidadeItens: 0,
        });
      }

      const invoice = invoicesByKey.get(key);
      if (invoice.dataEmissao !== data) {
        warnings.push({ file: filename, row: rowNumber, message: `A nota ${invoice.numero || key} já possui outra data; foi mantida a primeira data.` });
      }

      invoice.itens.push({
        numeroItem: invoice.itens.length + 1,
        codigo,
        descricao,
        descricaoNormalizada: normalizeText(descricao),
        ean: '',
        ncm: onlyDigits(text('ncm')),
        cest: '',
        cfop: onlyDigits(text('cfop')),
        unidade: (text('unidade') || 'UN').toUpperCase(),
        quantidade,
        valorUnitario,
        valor: round(valorTotal, 2),
      });
      invoice.quantidadeItens = invoice.itens.length;
      invoice.valorProdutos = round(invoice.valorProdutos + valorTotal, 2);
      invoice.valorNota = invoice.valorProdutos;
      invoice.totais.produtos = invoice.valorProdutos;
      invoice.totais.nota = invoice.valorNota;
    } catch (error) {
      errors.push({ file: filename, row: rowNumber, message: error.message });
    }
  }

  if (rowCount > MAX_EXCEL_ROWS) {
    errors.push({ file: filename, row: 0, message: `A planilha excede o limite de ${MAX_EXCEL_ROWS.toLocaleString('pt-BR')} linhas.` });
  }
  if (invoicesByKey.size === 0 && errors.length === 0) {
    errors.push({ file: filename, row: 0, message: 'Nenhuma linha de item foi encontrada na aba Dados.' });
  }

  return {
    invoices: [...invoicesByKey.values()],
    errors,
    warnings,
    rowCount,
    sheetName: sheet.name,
  };
}

function addTitle(sheet, title, subtitle) {
  sheet.mergeCells('A1:C1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = title;
  titleCell.font = { name: 'Segoe UI', size: 20, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1730' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(1).height = 38;

  sheet.mergeCells('A2:C2');
  const subtitleCell = sheet.getCell('A2');
  subtitleCell.value = subtitle;
  subtitleCell.font = { name: 'Segoe UI', size: 10, color: { argb: 'FF5E6C84' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  sheet.getRow(2).height = 32;
}

function addSection(sheet, rowNumber, title) {
  sheet.mergeCells(`A${rowNumber}:C${rowNumber}`);
  const cell = sheet.getCell(`A${rowNumber}`);
  cell.value = title;
  cell.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF1F6BFF' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF1FF' } };
  cell.alignment = { vertical: 'middle' };
  sheet.getRow(rowNumber).height = 24;
}

function addInstructionRow(sheet, rowNumber, label, text) {
  sheet.getCell(`A${rowNumber}`).value = label;
  sheet.getCell(`A${rowNumber}`).font = { name: 'Segoe UI', size: 10, bold: true };
  sheet.getCell(`A${rowNumber}`).alignment = { vertical: 'middle', wrapText: true };
  sheet.mergeCells(`B${rowNumber}:C${rowNumber}`);
  sheet.getCell(`B${rowNumber}`).value = text;
  sheet.getCell(`B${rowNumber}`).font = { name: 'Segoe UI', size: 10 };
  sheet.getCell(`B${rowNumber}`).alignment = { vertical: 'middle', wrapText: true };
  sheet.getRow(rowNumber).height = Math.max(19, 15 * Math.ceil(String(text).length / 90));
}

function styleHeaderCell(cell) {
  cell.font = { name: 'Segoe UI', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F6BFF' } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  cell.border = {
    top: { style: 'thin', color: { argb: 'FF1A5AD9' } },
    bottom: { style: 'thin', color: { argb: 'FF1A5AD9' } },
  };
}

function setupDataSheet(sheet) {
  sheet.views = [{ state: 'frozen', ySplit: 1, showGridLines: false }];
  sheet.columns = COLUMNS.map((column) => ({ key: column.key, width: column.width }));
  for (const [index, column] of COLUMNS.entries()) {
    const excelColumn = sheet.getColumn(index + 1);
    if (['chave', 'numero', 'serie', 'cnpj', 'ncm', 'cfop', 'codigo'].includes(column.key)) {
      excelColumn.numFmt = '@';
    } else if (column.key === 'data') {
      excelColumn.numFmt = 'dd/mm/yyyy';
    } else if (['quantidade', 'valorUnitario', 'valorTotal'].includes(column.key)) {
      excelColumn.numFmt = '#,##0.00';
    }
  }
  const header = sheet.getRow(1);
  header.height = 28;
  COLUMNS.forEach((column, index) => {
    const cell = header.getCell(index + 1);
    cell.value = column.header;
    styleHeaderCell(cell);
    cell.note = column.note;
  });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };

  const ufColumn = COLUMNS.findIndex((column) => column.key === 'uf') + 1;
  const numberColumns = ['quantidade', 'valorUnitario', 'valorTotal'].map((key) => COLUMNS.findIndex((column) => column.key === key) + 1);
  for (let rowNumber = 2; rowNumber <= MAX_TEMPLATE_VALIDATION_ROWS; rowNumber += 1) {
    const ufCell = sheet.getRow(rowNumber).getCell(ufColumn);
    ufCell.dataValidation = { type: 'list', allowBlank: true, formulae: [`"${UF_LIST}"`] };
    for (const columnNumber of numberColumns) {
      const cell = sheet.getRow(rowNumber).getCell(columnNumber);
      cell.dataValidation = { type: 'decimal', operator: 'greaterThanOrEqual', allowBlank: true, formulae: ['0'] };
      cell.numFmt = '#,##0.00';
    }
  }
}

function addExampleRow(sheet, rowNumber, values) {
  COLUMNS.forEach((column, index) => {
    const cell = sheet.getRow(rowNumber).getCell(index + 1);
    cell.value = values[column.key] ?? '';
    cell.font = { name: 'Segoe UI', size: 9 };
    cell.alignment = { vertical: 'top', wrapText: false };
    if (['quantidade', 'valorUnitario', 'valorTotal'].includes(column.key)) {
      cell.numFmt = '#,##0.00';
    }
  });
}

export async function buildTemplateBuffer() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Dados360';
  workbook.created = new Date('2026-01-01T00:00:00Z');
  workbook.modified = new Date();
  workbook.subject = 'Modelo de importação de compras por Excel';
  workbook.description = 'Planilha modelo do Dados360, com instruções e exemplo de preenchimento.';

  const instructions = workbook.addWorksheet('Instruções', { views: [{ showGridLines: false }] });
  instructions.columns = [
    { key: 'a', width: 22 },
    { key: 'b', width: 14 },
    { key: 'c', width: 72 },
  ];
  addTitle(instructions, 'Dados360 — modelo de importação Excel', 'Use a aba Dados para importar compras sem XML. A aba Exemplo mostra um preenchimento válido e não é importada.');

  let row = 4;
  addSection(instructions, row, 'Como usar'); row += 1;
  addInstructionRow(instructions, row, '1. Preencha', 'Use a aba Dados. Não renomeie a aba nem os cabeçalhos da linha 1.'); row += 1;
  addInstructionRow(instructions, row, '2. Uma linha por item', 'Se uma nota tiver vários itens, repita Chave, Número, Data e Emitente em cada linha.'); row += 1;
  addInstructionRow(instructions, row, '3. Importe', 'No painel, clique em Importar dados e selecione o arquivo .xlsx.'); row += 1;
  addInstructionRow(instructions, row, '4. Confira', 'O painel mostra notas importadas, itens e eventuais linhas ignoradas. Corrija e importe novamente.'); row += 2;

  addSection(instructions, row, 'Campos da aba Dados'); row += 1;
  const tableHeader = instructions.getRow(row);
  tableHeader.values = ['Coluna', 'Obrigatória?', 'Como preencher'];
  tableHeader.eachCell((cell) => styleHeaderCell(cell));
  tableHeader.height = 24;
  row += 1;
  for (const column of COLUMNS) {
    const requiredLabel = ['data', 'emitente', 'codigo', 'descricao', 'quantidade'].includes(column.key)
      ? 'Sim'
      : ['chave', 'numero', 'valorUnitario', 'valorTotal'].includes(column.key)
        ? 'Condicional'
        : 'Não';
    const cell = instructions.getRow(row);
    cell.getCell(1).value = column.header;
    cell.getCell(1).font = { name: 'Segoe UI', size: 9, bold: true };
    cell.getCell(1).alignment = { wrapText: true, vertical: 'top' };
    cell.getCell(2).value = requiredLabel;
    cell.getCell(2).font = { name: 'Segoe UI', size: 9, bold: requiredLabel === 'Sim' };
    cell.getCell(2).alignment = { vertical: 'top' };
    cell.getCell(3).value = column.note;
    cell.getCell(3).font = { name: 'Segoe UI', size: 9 };
    cell.getCell(3).alignment = { wrapText: true, vertical: 'top' };
    cell.height = 30;
    row += 1;
  }

  row += 1;
  addSection(instructions, row, 'Regras importantes'); row += 1;
  addInstructionRow(instructions, row, 'Nota e item', 'Cada linha é um item. Campos da mesma nota devem ser iguais em todas as linhas dela.'); row += 1;
  addInstructionRow(instructions, row, 'Identificação', 'Informe a Chave de 44 dígitos ou, no mínimo, Número + Emitente. A combinação evita duplicidades.'); row += 1;
  addInstructionRow(instructions, row, 'Datas', 'Use DD/MM/AAAA ou uma célula formatada como data. Evite texto com horário.'); row += 1;
  addInstructionRow(instructions, row, 'Valores', 'Use números, sem R$ e sem separador de milhar. O modelo aceita vírgula decimal.'); row += 1;
  addInstructionRow(instructions, row, 'Duplicidades', 'Uma nota já existente na base não é importada novamente; o painel informa quantas foram ignoradas.'); row += 1;
  addInstructionRow(instructions, row, 'Limites', 'Até 1.000 arquivos por envio, 250 MB no total, 20 MB por arquivo e 50.000 linhas por planilha.'); row += 1;
  addInstructionRow(instructions, row, 'Privacidade', 'Os dados são gravados no volume de importação do servidor. Não envie XMLs ou planilhas por canais inseguros.'); row += 2;

  addSection(instructions, row, 'Formato aceito'); row += 1;
  addInstructionRow(instructions, row, 'XML', 'NF-e layout 4.00, com nfeProc ou apenas NFe. Vários arquivos podem ser enviados de uma vez.'); row += 1;
  addInstructionRow(instructions, row, 'Excel', 'Somente .xlsx. A aba Dados é lida; as abas Instruções e Exemplo são ignoradas.'); row += 1;
  addInstructionRow(instructions, row, 'Modelo', 'Este arquivo pode ser baixado novamente em Importar dados > Baixar modelo Excel.'); row += 1;

  instructions.mergeCells(`A${row + 1}:C${row + 1}`);
  const footer = instructions.getCell(`A${row + 1}`);
  footer.value = 'Dados360 · modelo v1.4.1 · https://github.com/SamuelNoia/dados360';
  footer.font = { name: 'Segoe UI', size: 9, italic: true, color: { argb: 'FF7A879B' } };
  footer.alignment = { horizontal: 'right' };

  const data = workbook.addWorksheet('Dados');
  setupDataSheet(data);

  const example = workbook.addWorksheet('Exemplo');
  setupDataSheet(example);
  example.getCell('A1').note = 'Aba apenas ilustrativa. A importação lê somente a aba Dados.';
  const base = {
    chave: '35260111222333000181550010000001231000001234',
    numero: '123',
    serie: '1',
    data: '15/01/2026',
    emitente: 'FORNECEDOR EXEMPLO LTDA',
    cnpj: '11222333000181',
    uf: 'SP',
    ncm: '85444900',
    cfop: '5102',
  };
  addExampleRow(example, 2, { ...base, codigo: 'CAB-001', descricao: 'CABO FLEXIVEL 2,5MM AZUL', unidade: 'M', quantidade: 100, valorUnitario: 5.5, valorTotal: 550 });
  addExampleRow(example, 3, { ...base, codigo: 'DIS-002', descricao: 'DISJUNTOR BIPOLAR 40A', ncm: '85362000', unidade: 'UN', quantidade: 4, valorUnitario: 32.5, valorTotal: 130 });

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function writeTemplateFile(filePath) {
  const buffer = await buildTemplateBuffer();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, buffer);
  return buffer.length;
}
