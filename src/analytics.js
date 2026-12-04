import { normalizeText } from './xml-parser.js';

export const GROUP_MODES = ['codigo', 'descricao', 'codigo-descricao'];
export const SORT_FIELDS = ['valor', 'quantidade', 'precoMedio', 'notas', 'descricao', 'codigo', 'ultimaCompra'];

const GROUP_ALIASES = {
  codigo: 'codigo',
  code: 'codigo',
  descricao: 'descricao',
  description: 'descricao',
  'codigo-descricao': 'codigo-descricao',
  both: 'codigo-descricao',
  codigo_descricao: 'codigo-descricao',
};

const SORT_ALIASES = {
  valor: 'valor',
  value: 'valor',
  quantidade: 'quantidade',
  quantity: 'quantidade',
  precoMedio: 'precoMedio',
  preco: 'precoMedio',
  notas: 'notas',
  descricao: 'descricao',
  codigo: 'codigo',
  ultimaCompra: 'ultimaCompra',
};

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function dateOnly(value) {
  return String(value ?? '').slice(0, 10);
}

function monthKey(value) {
  return dateOnly(value).slice(0, 7);
}

function parseDate(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

export function normalizeFilters(input = {}) {
  const page = Number.parseInt(input.page, 10);
  const pageSize = Number.parseInt(input.pageSize, 10);
  const groupBy = GROUP_ALIASES[String(input.groupBy ?? '').toLowerCase()] ?? 'codigo';
  const sort = SORT_ALIASES[String(input.sort ?? '')] ?? 'valor';
  const dir = String(input.dir ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
  return {
    from: DATE_RE.test(input.from ?? '') ? input.from : '',
    to: DATE_RE.test(input.to ?? '') ? input.to : '',
    q: String(input.q ?? '').trim().slice(0, 120),
    emitente: String(input.emitente ?? '').trim().slice(0, 180),
    uf: String(input.uf ?? '').trim().toUpperCase().slice(0, 2),
    ncm: String(input.ncm ?? '').replace(/\D/g, '').slice(0, 8),
    cfop: String(input.cfop ?? '').replace(/\D/g, '').slice(0, 4),
    groupBy,
    sort,
    dir,
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: Number.isFinite(pageSize) ? clamp(pageSize, 1, 10_000) : 10,
  };
}

function invoiceMatches(invoice, filters) {
  const date = dateOnly(invoice.dataEmissao);
  if (filters.from && date < filters.from) return false;
  if (filters.to && date > filters.to) return false;
  if (filters.uf && invoice.emitente.uf !== filters.uf) return false;
  if (filters.emitente) {
    const wanted = filters.emitente.toLowerCase();
    const digits = wanted.replace(/\D/g, '');
    const byDocument = digits.length >= 11 && (
      invoice.emitente.cnpj === digits || invoice.emitente.cpf === digits
    );
    const byName = invoice.emitente.nome.toLowerCase() === wanted
      || invoice.emitente.fantasia.toLowerCase() === wanted;
    if (!byDocument && !byName) return false;
  }
  return true;
}

function itemMatches(item, filters) {
  if (filters.ncm && item.ncm !== filters.ncm) return false;
  if (filters.cfop && item.cfop !== filters.cfop) return false;
  if (!filters.q) return true;
  const query = normalizeText(filters.q);
  const haystack = normalizeText([
    item.codigo,
    item.descricao,
    item.ean,
    item.ncm,
    item.cfop,
    item.unidade,
  ].join(' '));
  return haystack.includes(query);
}

function groupKeyFor(item, mode) {
  const code = item.codigo || item.ean || '';
  const description = item.descricaoNormalizada || normalizeText(item.descricao) || code || 'SEM DESCRICAO';
  if (mode === 'descricao') return `D:${description}`;
  if (mode === 'codigo-descricao') return `B:${code || description}|${description}`;
  return `C:${code || description}`;
}

function bump(map, key, amount = 1) {
  map.set(key, (map.get(key) ?? 0) + amount);
}

function topEntry(map) {
  let best = null;
  for (const [key, value] of map) {
    if (!best || value > best[1]) best = [key, value];
  }
  return best?.[0] ?? '';
}

function createGroup(key) {
  return {
    key,
    quantidade: 0,
    valor: 0,
    itens: 0,
    notas: new Set(),
    fornecedores: new Set(),
    codigos: new Map(),
    descricoes: new Map(),
    unidades: new Map(),
    ncms: new Map(),
    primeiraCompra: '',
    ultimaCompra: '',
  };
}

function addToGroup(group, item, invoice) {
  group.quantidade += item.quantidade;
  group.valor += item.valor;
  group.itens += 1;
  group.notas.add(invoice.chave || invoice.arquivo);
  group.fornecedores.add(invoice.emitente.cnpj || invoice.emitente.nome);

  if (item.codigo) bump(group.codigos, item.codigo);
  bump(group.unidades, item.unidade || 'UN');
  if (item.ncm) bump(group.ncms, item.ncm);

  const description = item.descricao || item.descricaoNormalizada || 'SEM DESCRICAO';
  const previousDescription = group.descricoes.get(description);
  group.descricoes.set(description, {
    count: (previousDescription?.count ?? 0) + 1,
    last: parseDate(invoice.dataEmissao) >= parseDate(previousDescription?.last ?? '')
      ? invoice.dataEmissao
      : previousDescription.last,
  });

  if (!group.primeiraCompra || parseDate(invoice.dataEmissao) < parseDate(group.primeiraCompra)) {
    group.primeiraCompra = invoice.dataEmissao;
  }
  if (!group.ultimaCompra || parseDate(invoice.dataEmissao) > parseDate(group.ultimaCompra)) {
    group.ultimaCompra = invoice.dataEmissao;
  }
}

function pickDescription(descriptions) {
  let best = null;
  for (const [label, value] of descriptions) {
    if (!best) {
      best = { label, ...value };
      continue;
    }
    if (value.count > best.count) {
      best = { label, ...value };
    } else if (value.count === best.count && parseDate(value.last) > parseDate(best.last)) {
      best = { label, ...value };
    } else if (value.count === best.count && parseDate(value.last) === parseDate(best.last) && label.localeCompare(best.label, 'pt-BR') < 0) {
      best = { label, ...value };
    }
  }
  return best?.label ?? '';
}

function serializeGroup(group, totalValue) {
  const units = [...group.unidades.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const quantity = round(group.quantidade, 4);
  const value = round(group.valor, 2);
  const description = pickDescription(group.descricoes);
  const code = topEntry(group.codigos);
  return {
    key: group.key,
    codigo: code || '—',
    codigos: [...group.codigos.keys()].slice(0, 5),
    descricao: description,
    unidade: units[0]?.[0] ?? 'UN',
    unidades: units.map(([unit]) => unit),
    unidadeMista: units.length > 1,
    ncm: topEntry(group.ncms),
    quantidade: quantity,
    valor: value,
    precoMedio: quantity > 0 ? round(group.valor / group.quantidade, 4) : 0,
    itens: group.itens,
    notas: group.notas.size,
    fornecedores: group.fornecedores.size,
    participacaoValor: totalValue > 0 ? round((group.valor / totalValue) * 100, 2) : 0,
    primeiraCompra: group.primeiraCompra,
    ultimaCompra: group.ultimaCompra,
  };
}

function sortRows(rows, sort, dir) {
  const factor = dir === 'asc' ? 1 : -1;
  const compareText = (a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' });
  return [...rows].sort((a, b) => {
    let result = 0;
    switch (sort) {
      case 'quantidade':
        result = a.quantidade - b.quantidade;
        break;
      case 'precoMedio':
        result = a.precoMedio - b.precoMedio;
        break;
      case 'notas':
        result = a.notas - b.notas;
        break;
      case 'descricao':
        result = compareText(a.descricao, b.descricao);
        break;
      case 'codigo':
        result = compareText(a.codigo, b.codigo);
        break;
      case 'ultimaCompra':
        result = parseDate(a.ultimaCompra) - parseDate(b.ultimaCompra);
        break;
      case 'valor':
      default:
        result = a.valor - b.valor;
        break;
    }
    if (result === 0) {
      result = compareText(a.descricao, b.descricao);
      if (result === 0) result = compareText(a.key, b.key);
      return result;
    }
    return result * factor;
  });
}

function collect(dataset, filters) {
  const invoiceMap = new Map();
  const groupMap = new Map();
  const suppliers = new Set();
  let quantidade = 0;
  let valor = 0;
  let itens = 0;

  for (const invoice of dataset.invoices) {
    if (!invoiceMatches(invoice, filters)) continue;
    let invoiceTouched = false;

    for (const item of invoice.itens) {
      if (!itemMatches(item, filters)) continue;
      invoiceTouched = true;
      quantidade += item.quantidade;
      valor += item.valor;
      itens += 1;

      const key = groupKeyFor(item, filters.groupBy);
      if (!groupMap.has(key)) groupMap.set(key, createGroup(key));
      addToGroup(groupMap.get(key), item, invoice);

      if (!invoiceMap.has(invoice.chave)) {
        invoiceMap.set(invoice.chave, {
          invoice,
          valorFiltrado: 0,
          quantidade: 0,
          itens: 0,
        });
      }
      const entry = invoiceMap.get(invoice.chave);
      entry.valorFiltrado += item.valor;
      entry.quantidade += item.quantidade;
      entry.itens += 1;
    }

    if (invoiceTouched) {
      suppliers.add(invoice.emitente.cnpj || invoice.emitente.nome);
    }
  }

  const groups = [...groupMap.values()].map((group) => serializeGroup(group, valor));
  return { invoiceMap, groups, suppliers, quantidade, valor, itens };
}

function monthLabel(key) {
  const [year, month] = key.split('-').map(Number);
  return `${MONTHS[month - 1] ?? '?'}/${String(year).slice(2)}`;
}

function buildMonthly(dataset, invoiceMap) {
  const buckets = new Map();
  for (const { invoice, valorFiltrado, itens } of invoiceMap.values()) {
    const key = monthKey(invoice.dataEmissao);
    if (!key) continue;
    if (!buckets.has(key)) {
      buckets.set(key, { mes: key, label: monthLabel(key), valor: 0, itens: 0, notas: 0 });
    }
    const bucket = buckets.get(key);
    bucket.valor += valorFiltrado;
    bucket.itens += itens;
    bucket.notas += 1;
  }

  if (buckets.size === 0) return [];
  const keys = [...buckets.keys()].sort();
  const first = keys[0];
  const last = keys.at(-1);
  const [startYear, startMonth] = first.split('-').map(Number);
  const [endYear, endMonth] = last.split('-').map(Number);
  const totalMonths = (endYear - startYear) * 12 + (endMonth - startMonth) + 1;

  if (totalMonths > 120) {
    return [...buckets.values()]
      .sort((a, b) => a.mes.localeCompare(b.mes))
      .map((bucket) => ({ ...bucket, valor: round(bucket.valor, 2) }));
  }

  const result = [];
  let year = startYear;
  let month = startMonth;
  for (let index = 0; index < totalMonths; index += 1) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const bucket = buckets.get(key) ?? { mes: key, label: monthLabel(key), valor: 0, itens: 0, notas: 0 };
    result.push({ ...bucket, valor: round(bucket.valor, 2) });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return result;
}

function buildRecentInvoices(invoiceMap) {
  return [...invoiceMap.values()]
    .sort((a, b) => parseDate(b.invoice.dataEmissao) - parseDate(a.invoice.dataEmissao))
    .slice(0, 8)
    .map(({ invoice, valorFiltrado, quantidade, itens }) => ({
      chave: invoice.chave,
      numero: invoice.numero,
      serie: invoice.serie,
      dataEmissao: invoice.dataEmissao,
      emitente: invoice.emitente.nome,
      uf: invoice.emitente.uf,
      valorNota: invoice.valorNota,
      valorFiltrado: round(valorFiltrado, 2),
      quantidade: round(quantidade, 4),
      itens,
    }));
}

export function buildOptions(invoices) {
  const emitentes = new Map();
  const ufs = new Map();
  const ncms = new Map();
  const cfops = new Map();
  let dateMin = '';
  let dateMax = '';

  for (const invoice of invoices) {
    const emitKey = invoice.emitente.cnpj || invoice.emitente.cpf || invoice.emitente.nome;
    if (!emitentes.has(emitKey)) {
      emitentes.set(emitKey, {
        value: emitKey,
        label: invoice.emitente.nome || invoice.emitente.fantasia || 'Emitente sem nome',
        uf: invoice.emitente.uf,
        count: 0,
      });
    }
    emitentes.get(emitKey).count += 1;
    if (invoice.emitente.uf) bump(ufs, invoice.emitente.uf);

    const date = dateOnly(invoice.dataEmissao);
    if (date) {
      if (!dateMin || date < dateMin) dateMin = date;
      if (!dateMax || date > dateMax) dateMax = date;
    }

    for (const item of invoice.itens) {
      if (item.ncm) bump(ncms, item.ncm);
      if (item.cfop) bump(cfops, item.cfop);
    }
  }

  return {
    emitentes: [...emitentes.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
    ufs: [...ufs.keys()].sort(),
    ncms: [...ncms.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([value, count]) => ({ value, label: value, count })),
    cfops: [...cfops.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([value, count]) => ({ value, label: value, count })),
    dateMin,
    dateMax,
  };
}

function emptyDashboard(dataset, filters) {
  return {
    generatedAt: new Date().toISOString(),
    filters,
    options: buildOptions(dataset.invoices),
    meta: publicMeta(dataset.meta),
    kpis: {
      valor: 0,
      quantidade: 0,
      itens: 0,
      linhasItens: 0,
      notas: 0,
      fornecedores: 0,
      ticketMedio: 0,
      periodoInicio: '',
      periodoFim: '',
    },
    monthly: [],
    topQuantidade: [],
    topValor: [],
    groups: { rows: [], total: 0, page: 1, pageSize: filters.pageSize, pages: 0, sort: filters.sort, dir: filters.dir },
    recentInvoices: [],
  };
}

function publicMeta(meta) {
  return {
    source: meta.source,
    loadedAt: meta.loadedAt,
    files: meta.files,
    invoices: meta.invoices,
    items: meta.items,
    imported: meta.imported ?? 0,
    duplicates: meta.duplicates,
    errorCount: meta.errors.length,
    durationMs: meta.durationMs,
  };
}

export function buildDashboard(dataset, rawFilters = {}) {
  const filters = normalizeFilters(rawFilters);
  const collected = collect(dataset, filters);
  if (collected.itens === 0) return emptyDashboard(dataset, filters);

  const totalValue = collected.valor;
  const sortedByValue = sortRows(collected.groups, 'valor', 'desc');
  const sortedByQuantity = sortRows(collected.groups, 'quantidade', 'desc');
  const rows = sortRows(collected.groups, filters.sort, filters.dir);
  const pages = Math.ceil(rows.length / filters.pageSize) || 1;
  const page = clamp(filters.page, 1, pages);
  const pageRows = rows.slice((page - 1) * filters.pageSize, page * filters.pageSize);

  const notes = collected.invoiceMap.size;
  const dates = [...collected.invoiceMap.values()]
    .map(({ invoice }) => dateOnly(invoice.dataEmissao))
    .filter(Boolean)
    .sort();

  const rank = (items) => items.slice(0, 10).map((item, index) => ({ ...item, rank: index + 1 }));

  return {
    generatedAt: new Date().toISOString(),
    filters: { ...filters, page },
    options: buildOptions(dataset.invoices),
    meta: publicMeta(dataset.meta),
    kpis: {
      valor: round(totalValue, 2),
      quantidade: round(collected.quantidade, 4),
      itens: collected.groups.length,
      linhasItens: collected.itens,
      notas: notes,
      fornecedores: collected.suppliers.size,
      ticketMedio: notes > 0 ? round(totalValue / notes, 2) : 0,
      periodoInicio: dates[0] ?? '',
      periodoFim: dates.at(-1) ?? '',
    },
    monthly: buildMonthly(dataset, collected.invoiceMap),
    topQuantidade: rank(sortedByQuantity),
    topValor: rank(sortedByValue),
    groups: {
      rows: pageRows,
      total: rows.length,
      page,
      pageSize: filters.pageSize,
      pages,
      sort: filters.sort,
      dir: filters.dir,
    },
    recentInvoices: buildRecentInvoices(collected.invoiceMap),
  };
}

export function buildInvoiceList(dataset, rawFilters = {}) {
  const filters = normalizeFilters(rawFilters);
  const query = normalizeText(String(rawFilters.q ?? '').slice(0, 120));
  const requestedPage = Number.parseInt(rawFilters.page, 10);
  const requestedPageSize = Number.parseInt(rawFilters.pageSize, 10);
  const pageSize = Number.isFinite(requestedPageSize) ? clamp(requestedPageSize, 1, 100) : 10;

  const rawItemCode = String(rawFilters.itemCode ?? '').trim().slice(0, 120);
  const rawItemDescription = String(rawFilters.itemDescription ?? '').trim().slice(0, 240);
  const requestedItemMode = String(rawFilters.itemMode ?? '').toLowerCase();
  const hasItemCode = rawItemCode.length > 0 && rawItemCode !== '—';
  const hasItemDescription = rawItemDescription.length > 0 && rawItemDescription !== '—';
  const itemMode = hasItemCode && hasItemDescription
    ? 'codigo-descricao'
    : hasItemDescription
      ? 'descricao'
      : hasItemCode
        ? 'codigo'
        : ['codigo', 'descricao', 'codigo-descricao'].includes(requestedItemMode)
          ? requestedItemMode
          : '';
  const itemCode = normalizeText(rawItemCode);
  const itemDescription = normalizeText(rawItemDescription);
  const hasItemFilter = Boolean(itemMode && (itemCode || itemDescription));

  function itemMatchesFilter(item) {
    const code = normalizeText(item.codigo || item.ean || '');
    const description = item.descricaoNormalizada || normalizeText(item.descricao);
    if (itemMode === 'codigo') return Boolean(code && code === itemCode);
    if (itemMode === 'descricao') return Boolean(description && description === itemDescription);
    return Boolean(
      (code && code === itemCode)
      && (description && description === itemDescription)
    );
  }

  function itemStatsFor(invoice) {
    if (!hasItemFilter) return null;
    const items = (invoice.itens ?? []).filter(itemMatchesFilter);
    if (items.length === 0) return null;
    let quantity = 0;
    let value = 0;
    let minUnitPrice = Infinity;
    let maxUnitPrice = 0;
    let unit = '';
    for (const item of items) {
      quantity += item.quantidade;
      value += item.valor;
      const itemUnit = item.quantidade > 0
        ? (item.valorUnitario || item.valor / item.quantidade)
        : 0;
      if (itemUnit > 0) {
        minUnitPrice = Math.min(minUnitPrice, itemUnit);
        maxUnitPrice = Math.max(maxUnitPrice, itemUnit);
      }
      unit ||= item.unidade || 'UN';
    }
    return {
      quantity: round(quantity, 4),
      value: round(value, 2),
      unitPrice: quantity > 0 ? round(value / quantity, 4) : 0,
      minUnitPrice: Number.isFinite(minUnitPrice) ? round(minUnitPrice, 4) : 0,
      maxUnitPrice: round(maxUnitPrice, 4),
      unit,
    };
  }

  const filtered = [];
  for (const invoice of dataset.invoices) {
    if (!invoiceMatches(invoice, filters)) continue;
    if (query) {
      const haystack = normalizeText([
        invoice.numero,
        invoice.serie,
        invoice.chave,
        invoice.emitente?.nome,
        invoice.emitente?.fantasia,
        invoice.emitente?.cnpj,
        invoice.emitente?.cpf,
        invoice.emitente?.uf,
        invoice.emitente?.municipio,
        invoice.status,
        invoice.motivoStatus,
        invoice.informacoesAdicionais?.contribuinte,
        invoice.informacoesAdicionais?.fisco,
      ].join(' '));
      if (!haystack.includes(query)) continue;
    }
    const stats = itemStatsFor(invoice);
    if (hasItemFilter && !stats) continue;
    filtered.push({ invoice, stats });
  }
  filtered.sort((a, b) => parseDate(b.invoice.dataEmissao) - parseDate(a.invoice.dataEmissao));

  const total = filtered.length;
  const pages = Math.ceil(total / pageSize) || 1;
  const page = clamp(Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1, 1, pages);
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize).map(({ invoice, stats }) => ({
    chave: invoice.chave,
    numero: invoice.numero,
    serie: invoice.serie,
    dataEmissao: invoice.dataEmissao,
    emitente: invoice.emitente?.nome ?? '',
    fantasia: invoice.emitente?.fantasia ?? '',
    cnpj: invoice.emitente?.cnpj ?? '',
    uf: invoice.emitente?.uf ?? '',
    status: invoice.status ?? '',
    motivoStatus: invoice.motivoStatus ?? '',
    valorNota: round(invoice.valorNota ?? 0, 2),
    quantidadeItens: invoice.quantidadeItens ?? invoice.itens?.length ?? 0,
    origem: invoice.origem ?? 'xml',
    itemQuantity: stats?.quantity ?? null,
    itemValue: stats?.value ?? null,
    itemUnitPrice: stats?.unitPrice ?? null,
    itemMinUnitPrice: stats?.minUnitPrice ?? null,
    itemMaxUnitPrice: stats?.maxUnitPrice ?? null,
    itemUnit: stats?.unit ?? '',
  }));

  let summary = null;
  if (hasItemFilter) {
    let quantity = 0;
    let value = 0;
    let minUnitPrice = Infinity;
    let maxUnitPrice = 0;
    const suppliers = new Set();
    for (const { invoice, stats } of filtered) {
      if (!stats) continue;
      quantity += stats.quantity;
      value += stats.value;
      if (stats.minUnitPrice > 0) minUnitPrice = Math.min(minUnitPrice, stats.minUnitPrice);
      maxUnitPrice = Math.max(maxUnitPrice, stats.maxUnitPrice);
      suppliers.add(invoice.emitente?.cnpj || invoice.emitente?.cpf || invoice.emitente?.nome || invoice.chave);
    }
    summary = {
      notes: total,
      suppliers: suppliers.size,
      quantity: round(quantity, 4),
      value: round(value, 2),
      unitPrice: quantity > 0 ? round(value / quantity, 4) : 0,
      minUnitPrice: Number.isFinite(minUnitPrice) ? round(minUnitPrice, 4) : 0,
      maxUnitPrice: round(maxUnitPrice, 4),
    };
  }

  return {
    rows,
    total,
    page,
    pages,
    pageSize,
    q: String(rawFilters.q ?? '').trim(),
    item: hasItemFilter
      ? {
        code: rawItemCode,
        description: rawItemDescription,
        mode: itemMode,
        summary,
      }
      : null,
  };
}

export function getFilteredGroups(dataset, rawFilters = {}) {
  const filters = normalizeFilters({ ...rawFilters, pageSize: 10_000 });
  const collected = collect(dataset, filters);
  const rows = sortRows(collected.groups, filters.sort, filters.dir);
  return { rows, filters, totalValue: collected.valor, notes: collected.invoiceMap.size };
}

function csvCell(value) {
  const text = String(value ?? '');
  // Evita execução de fórmulas ao abrir o CSV no Excel/LibreOffice.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function csvNumber(value, digits = 2) {
  return Number(value ?? 0).toFixed(digits).replace('.', ',');
}

export function buildCsv(dataset, rawFilters = {}) {
  const { rows, filters } = getFilteredGroups(dataset, rawFilters);
  const header = [
    'Codigo',
    'Descricao',
    'Unidade',
    'Quantidade',
    'Valor_total',
    'Preco_medio',
    'Notas',
    'Participacao_valor_percentual',
    'Primeira_compra',
    'Ultima_compra',
    'NCM',
  ];
  const lines = [header.map(csvCell).join(';')];

  for (const row of rows) {
    lines.push([
      csvCell(row.codigo),
      csvCell(row.descricao),
      csvCell(row.unidade),
      csvCell(csvNumber(row.quantidade, 4)),
      csvCell(csvNumber(row.valor, 2)),
      csvCell(csvNumber(row.precoMedio, 4)),
      csvCell(row.notas),
      csvCell(csvNumber(row.participacaoValor, 2)),
      csvCell(dateOnly(row.primeiraCompra)),
      csvCell(dateOnly(row.ultimaCompra)),
      csvCell(row.ncm),
    ].join(';'));
  }

  const suffix = [filters.groupBy, filters.from, filters.to].filter(Boolean).join('-');
  return {
    csv: `\uFEFF${lines.join('\r\n')}\r\n`,
    filename: `dados360-itens-${suffix || 'completo'}.csv`,
    count: rows.length,
  };
}
