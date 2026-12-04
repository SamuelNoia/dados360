const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const GROUP_LABELS = {
  codigo: 'por código',
  descricao: 'por descrição',
  'codigo-descricao': 'por código + descrição',
};
const GROUP_MODES = Object.keys(GROUP_LABELS);
const SORT_FIELDS = ['valor', 'quantidade', 'precoMedio', 'notas', 'descricao', 'codigo', 'ultimaCompra'];

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const currencyCompact = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

const defaultFilters = {
  from: '',
  to: '',
  q: '',
  emitente: '',
  uf: '',
  ncm: '',
  cfop: '',
  groupBy: 'codigo',
  sort: 'valor',
  dir: 'desc',
  page: 1,
  pageSize: 10,
};

function filtersFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const filters = { ...defaultFilters };
  for (const key of ['from', 'to', 'q', 'emitente', 'uf', 'ncm', 'cfop']) {
    filters[key] = params.get(key) ?? '';
  }
  const groupBy = params.get('groupBy');
  if (GROUP_MODES.includes(groupBy)) filters.groupBy = groupBy;
  const sort = params.get('sort');
  if (SORT_FIELDS.includes(sort)) filters.sort = sort;
  filters.dir = params.get('dir') === 'asc' ? 'asc' : 'desc';
  const page = Number.parseInt(params.get('page') ?? '1', 10);
  filters.page = Number.isFinite(page) && page > 0 ? page : 1;
  return filters;
}

const state = {
  filters: filtersFromUrl(),
  dashboard: null,
  options: null,
  controller: null,
  searchTimer: null,
  toastTimer: null,
  alertDismissed: false,
  loading: false,
  importFiles: [],
  importBusy: false,
  importLastFocus: null,
  invoicePage: 1,
  invoiceQuery: '',
  productFilter: null,
  invoiceList: null,
  invoiceController: null,
  invoiceRequestId: 0,
  invoiceDetailController: null,
  invoiceCache: new Map(),
  invoiceLastFocus: null,
  clearBusy: false,
  clearLastFocus: null,
};

const IMPORT_MAX_FILES = 1_000;
const IMPORT_MAX_SIZE = 20 * 1024 * 1024;
const IMPORT_MAX_TOTAL_SIZE = 250 * 1024 * 1024;
const IMPORT_EXTENSIONS = ['.xml', '.xlsx'];

const els = {
  loadingBar: $('#loading-bar'),
  sidebar: $('#sidebar'),
  navBackdrop: $('#nav-backdrop'),
  menuBtn: $('#menu-btn'),
  sidebarClose: $('#sidebar-close'),
  statusDot: $('#status-dot'),
  statusTitle: $('#status-title'),
  sourceInfo: $('#source-info'),
  lastUpdate: $('#last-update'),
  invoiceCount: $('#invoice-count'),
  syncLabel: $('#sync-label'),
  pageSubtitle: $('#page-subtitle'),
  dataAlert: $('#data-alert'),
  dataAlertText: $('#data-alert-text'),
  emptyBase: $('#empty-base'),
  filtersPanel: $('#filters-panel'),
  kpiGrid: $('#kpi-grid'),
  dashboardGrid: $('#rankings'),
  valuePanel: $('.value-panel'),
  itemsPanel: $('#itens'),
  invoicesPanel: $('#notas'),
  resultsBanner: $('#results-banner'),
  resultsBannerText: $('#results-banner-text'),
  dateFrom: $('#date-from'),
  dateTo: $('#date-to'),
  emitente: $('#filter-emitente'),
  uf: $('#filter-uf'),
  ncm: $('#filter-ncm'),
  cfop: $('#filter-cfop'),
  search: $('#search-items'),
  groupBy: $('#group-by'),
  clear: $('#clear-filters'),
  quickDates: $('#quick-dates'),
  activeFilters: $('#active-filters'),
  chart: $('#monthly-chart'),
  chartTooltip: $('#chart-tooltip'),
  chartTotal: $('#chart-total'),
  chartPeriod: $('#chart-period'),
  topQuantity: $('#top-quantity-list'),
  topValue: $('#top-value-list'),
  groupsBody: $('#groups-body'),
  groupsSummary: $('#groups-summary'),
  groupPill: $('#group-pill'),
  pageSummary: $('#page-summary'),
  pageIndicator: $('#page-indicator'),
  prevPage: $('#prev-page'),
  nextPage: $('#next-page'),
  invoicesBody: $('#invoices-body'),
  invoicesCount: $('#invoices-count'),
  invoiceSearch: $('#invoice-search'),
  invoicePageSummary: $('#invoice-page-summary'),
  invoicePageIndicator: $('#invoice-page-indicator'),
  invoicePrev: $('#invoice-prev'),
  invoiceNext: $('#invoice-next'),
  invoiceModal: $('#invoice-modal'),
  invoiceSheet: $('#invoice-sheet'),
  invoicePrint: $('#invoice-print'),
  invoiceCloseButtons: $$('[data-invoice-close]'),
  invoicesThead: $('#invoices-thead'),
  productFilter: $('#product-filter'),
  productFilterName: $('#product-filter-name'),
  productFilterDescription: $('#product-filter-description'),
  productFilterStats: $('#product-filter-stats'),
  clearProductFilter: $('#clear-product-filter'),
  clearDataBtn: $('#clear-data-btn'),
  clearModal: $('#clear-modal'),
  clearCount: $('#clear-count'),
  clearConfirmInput: $('#clear-confirm-input'),
  clearConfirmBtn: $('#clear-confirm-btn'),
  clearError: $('#clear-error'),
  clearCloseButtons: $$('[data-clear-close]'),
  exportBtn: $('#export-btn'),
  exportTable: $('#export-table'),
  toast: $('#toast'),
  reloadBtn: $('#reload-btn'),
  emptyReload: $('#empty-reload-btn'),
  refreshBtn: $('#refresh-btn'),
  dataAlertClose: $('#data-alert-close'),
  importBtn: $('#import-btn'),
  emptyImport: $('#empty-import-btn'),
  importModal: $('#import-modal'),
  importDrop: $('#import-drop'),
  importInput: $('#import-input'),
  importFileList: $('#import-file-list'),
  importFeedback: $('#import-feedback'),
  importFormView: $('#import-form-view'),
  importResultView: $('#import-result-view'),
  importSubmit: $('#import-submit'),
  importCancel: $('#import-cancel'),
  importFooter: $('#import-footer'),
  importCloseButtons: $$('[data-import-close]'),
  resultsClear: $('#results-clear'),
};

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[character]));

function formatCurrency(value) {
  return currency.format(Number(value) || 0);
}

function formatCompactCurrency(value) {
  return currencyCompact.format(Number(value) || 0);
}

function formatNumber(value, maximumFractionDigits = 2) {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits }).format(Number(value) || 0);
}

function formatDate(value) {
  const only = String(value ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(only)) return '—';
  return `${only.slice(8, 10)}/${only.slice(5, 7)}/${only.slice(0, 4)}`;
}

function formatMonthLabel(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(value ?? ''));
  if (!match) return value ?? '—';
  const names = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `${names[Number(match[2]) - 1]}/${match[1].slice(2)}`;
}

function formatDateTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTime.format(date);
}

function formatCnpj(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length !== 14) return digits || '';
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

function formatNcm(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length !== 8) return digits;
  return `${digits.slice(0, 4)}.${digits.slice(4, 6)}.${digits.slice(6)}`;
}

function groupLabel() {
  return GROUP_LABELS[state.filters.groupBy] ?? GROUP_LABELS.codigo;
}

function toast(message, type = '') {
  window.clearTimeout(state.toastTimer);
  els.toast.textContent = message;
  els.toast.classList.toggle('is-error', type === 'error');
  els.toast.hidden = false;
  state.toastTimer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 4200);
}

function setLoading(loading) {
  state.loading = loading;
  document.body.setAttribute('aria-busy', String(loading));
  if (loading) {
    els.loadingBar.classList.remove('is-done');
    els.loadingBar.classList.add('is-active');
  } else {
    els.loadingBar.classList.remove('is-active');
    els.loadingBar.classList.add('is-done');
    window.setTimeout(() => {
      if (!state.loading) els.loadingBar.classList.remove('is-done');
    }, 600);
  }
}

function currentQuery({ includePage = true } = {}) {
  const params = new URLSearchParams();
  for (const key of ['from', 'to', 'q', 'emitente', 'uf', 'ncm', 'cfop', 'groupBy', 'sort', 'dir']) {
    const value = state.filters[key];
    if (value) params.set(key, value);
  }
  params.set('pageSize', String(state.filters.pageSize));
  if (includePage) params.set('page', String(state.filters.page));
  return params;
}

function syncUrl() {
  const params = currentQuery();
  const query = params.toString();
  const next = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
  window.history.replaceState(null, '', next);
}

function syncExportLinks() {
  const query = currentQuery({ includePage: false }).toString();
  const href = `/api/export.csv?${query}`;
  els.exportBtn.href = href;
  els.exportTable.href = href;
}

function createOption(value, label) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  return option;
}

function populateSelect(select, items, placeholder, selected, labeler) {
  const signature = JSON.stringify(items.map((item) => [item.value, item.label, item.count ?? 0]));
  if (select.dataset.signature !== signature) {
    select.replaceChildren(createOption('', placeholder));
    for (const item of items) {
      select.append(createOption(item.value, labeler(item)));
    }
    select.dataset.signature = signature;
  }
  select.value = selected;
  if (select.value !== selected) {
    select.value = '';
  }
}

function hydrateOptions(options) {
  state.options = options;
  populateSelect(
    els.emitente,
    options.emitentes,
    'Todos os fornecedores',
    state.filters.emitente,
    (item) => `${item.label}${item.uf ? ` · ${item.uf}` : ''} · ${item.count} NF`,
  );
  populateSelect(
    els.uf,
    options.ufs.map((uf) => ({ value: uf, label: uf })),
    'Todas',
    state.filters.uf,
    (item) => item.label,
  );
  populateSelect(
    els.ncm,
    options.ncms,
    'Todos os NCMs',
    state.filters.ncm,
    (item) => `${formatNcm(item.value)} (${item.count})`,
  );
  populateSelect(
    els.cfop,
    options.cfops,
    'Todos',
    state.filters.cfop,
    (item) => `${item.value} (${item.count})`,
  );

  if (options.dateMin) {
    els.dateFrom.min = options.dateMin;
    els.dateTo.min = options.dateMin;
  }
  if (options.dateMax) {
    els.dateFrom.max = options.dateMax;
    els.dateTo.max = options.dateMax;
  }
}

function syncControls() {
  const setValue = (input, value) => {
    if (document.activeElement !== input && input.value !== value) input.value = value;
  };
  setValue(els.dateFrom, state.filters.from);
  setValue(els.dateTo, state.filters.to);
  setValue(els.search, state.filters.q);
  setValue(els.emitente, state.filters.emitente);
  setValue(els.uf, state.filters.uf);
  setValue(els.ncm, state.filters.ncm);
  setValue(els.cfop, state.filters.cfop);

  for (const button of $$('#group-by button')) {
    button.classList.toggle('is-active', button.dataset.group === state.filters.groupBy);
    button.setAttribute('aria-pressed', String(button.dataset.group === state.filters.groupBy));
  }

  const activeCount = [
    Boolean(state.filters.from || state.filters.to),
    Boolean(state.filters.q),
    Boolean(state.filters.emitente),
    Boolean(state.filters.uf),
    Boolean(state.filters.ncm),
    Boolean(state.filters.cfop),
  ].filter(Boolean).length;
  els.activeFilters.hidden = activeCount === 0;
  els.activeFilters.textContent = `${activeCount} ${activeCount === 1 ? 'filtro ativo' : 'filtros ativos'}`;

  updateQuickDates();
  syncExportLinks();
}

function dateMinusDays(dateString, days) {
  const date = new Date(`${dateString}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function updateQuickDates() {
  const max = state.options?.dateMax ?? '';
  const matches = (range) => {
    if (range === 'all') return !state.filters.from && !state.filters.to;
    if (!max) return false;
    if (range === 'year') {
      return state.filters.from === `${max.slice(0, 4)}-01-01` && state.filters.to === max;
    }
    const days = Number(range);
    return state.filters.from === dateMinusDays(max, days - 1) && state.filters.to === max;
  };
  for (const button of $$('#quick-dates button')) {
    button.classList.toggle('is-active', matches(button.dataset.range));
  }
}

function applyQuickRange(range) {
  if (range === 'all') {
    state.filters.from = '';
    state.filters.to = '';
  } else {
    const max = state.options?.dateMax;
    if (!max) {
      toast('Ainda não há datas de emissão para usar os períodos rápidos.', 'error');
      return;
    }
    state.filters.to = max;
    state.filters.from = range === 'year' ? `${max.slice(0, 4)}-01-01` : dateMinusDays(max, Number(range) - 1);
  }
  state.filters.page = 1;
  syncControls();
  loadDashboard();
}

function renderMeta(data) {
  const { meta, kpis } = data;
  const imported = Number(meta.imported) || 0;
  els.invoiceCount.textContent = `${formatNumber(meta.invoices, 0)} ${meta.invoices === 1 ? 'nota' : 'notas'}`;
  els.syncLabel.textContent = `${formatNumber(meta.items, 0)} itens lidos · ${formatDateTime(meta.loadedAt)}`;
  els.lastUpdate.textContent = `Atualizado ${formatDateTime(meta.loadedAt)}`;
  els.sourceInfo.textContent = `${formatNumber(meta.files, 0)} XMLs · ${formatNumber(meta.invoices, 0)} notas · ${formatNumber(meta.items, 0)} itens${imported > 0 ? ` · ${formatNumber(imported, 0)} importada(s)` : ''}`;
  els.clearDataBtn.disabled = imported === 0;
  els.clearDataBtn.title = imported > 0
    ? `Excluir ${formatNumber(imported, 0)} nota(s) importada(s)`
    : 'Não há dados importados para excluir';
  els.pageSubtitle.textContent = kpis.notas > 0
    ? `${formatNumber(kpis.notas, 0)} notas no filtro atual, de ${formatNumber(meta.invoices, 0)} lidas na base.`
    : 'Leia seus XMLs e transforme notas fiscais em decisões de compra.';

  const hasErrors = meta.errorCount > 0;
  els.statusDot.classList.toggle('is-warning', hasErrors);
  els.statusTitle.textContent = hasErrors ? 'Base com alertas' : 'Base conectada';

  if (hasErrors && !state.alertDismissed) {
    els.dataAlertText.textContent = `${meta.errorCount} ${meta.errorCount === 1 ? 'arquivo XML foi ignorado' : 'arquivos XML foram ignorados'} por falha de leitura. O painel segue com os arquivos válidos.`;
    els.dataAlert.hidden = false;
  } else {
    els.dataAlert.hidden = true;
  }
}

function setBaseVisibility(hasBase) {
  for (const element of [els.filtersPanel, els.kpiGrid, els.dashboardGrid, els.valuePanel, els.itemsPanel, els.invoicesPanel]) {
    element.hidden = !hasBase;
  }
  els.emptyBase.hidden = hasBase;
  if (!hasBase) {
    els.resultsBanner.hidden = true;
    els.exportBtn.classList.add('is-disabled');
    els.exportBtn.setAttribute('aria-disabled', 'true');
    els.exportTable.classList.add('is-disabled');
    els.exportTable.setAttribute('aria-disabled', 'true');
  } else {
    els.exportBtn.classList.remove('is-disabled');
    els.exportBtn.removeAttribute('aria-disabled');
    els.exportTable.classList.remove('is-disabled');
    els.exportTable.removeAttribute('aria-disabled');
  }
}

function renderKpis(data) {
  const { kpis } = data;
  $('#kpi-valor').textContent = formatCurrency(kpis.valor);
  $('#kpi-valor').title = formatCurrency(kpis.valor);
  $('#kpi-linhas').textContent = formatNumber(kpis.linhasItens, 0);
  $('#kpi-quantidade').textContent = formatNumber(kpis.quantidade);
  $('#kpi-itens').textContent = formatNumber(kpis.itens, 0);
  $('#kpi-itens-hint').textContent = `agrupados ${groupLabel()}`;
  $('#kpi-notas').textContent = formatNumber(kpis.notas, 0);
  $('#kpi-fornecedores').textContent = formatNumber(kpis.fornecedores, 0);
  $('#kpi-ticket').textContent = formatCurrency(kpis.ticketMedio);
}

function niceMax(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
  return nice * magnitude;
}

function renderChart(monthly) {
  const wrap = els.chart.parentElement;
  const width = Math.max(320, Math.floor(wrap.clientWidth || 900));
  const height = Math.max(250, Math.floor(wrap.clientHeight || 300));
  const padding = { top: 24, right: 14, bottom: 38, left: 62 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const data = Array.isArray(monthly) ? monthly : [];
  const total = data.reduce((sum, entry) => sum + Number(entry.valor || 0), 0);
  els.chartTotal.textContent = formatCurrency(total);
  els.chartTooltip.hidden = true;

  if (data.length === 0) {
    els.chart.setAttribute('viewBox', `0 0 ${width} ${height}`);
    els.chart.innerHTML = `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#8d9ab0" font-size="12">Sem compras no período selecionado</text>`;
    els.chartPeriod.textContent = 'Sem dados';
    els.chartTooltip.hidden = true;
    return;
  }

  const max = niceMax(Math.max(...data.map((entry) => Number(entry.valor || 0))));
  const ticks = height > 360 ? 5 : 4;
  const slot = plotWidth / data.length;
  const barWidth = Math.max(12, Math.min(58, slot * 0.48));
  const latestMonth = data.at(-1)?.mes;

  const grid = [];
  for (let tick = 0; tick <= ticks; tick += 1) {
    const value = (max / ticks) * tick;
    const y = padding.top + plotHeight - (value / max) * plotHeight;
    grid.push(`<line class="grid-line" x1="${padding.left}" y1="${y.toFixed(1)}" x2="${width - padding.right}" y2="${y.toFixed(1)}"/>`);
    grid.push(`<text class="axis-label" x="${padding.left - 10}" y="${(y + 3).toFixed(1)}" text-anchor="end">${escapeHtml(formatCompactCurrency(value))}</text>`);
  }

  const bars = data.map((entry, index) => {
    const value = Number(entry.valor || 0);
    const x = padding.left + slot * index + slot / 2;
    const barHeight = value > 0 ? Math.max(2, (value / max) * plotHeight) : 0;
    const y = padding.top + plotHeight - barHeight;
    const current = entry.mes === latestMonth;
    const showLabel = data.length <= 12 || index % Math.ceil(data.length / 10) === 0 || index === data.length - 1;
    return `
      <g class="bar-group" data-index="${index}" tabindex="0" role="listitem" aria-label="${escapeHtml(`${entry.label}: ${formatCurrency(value)}`)}">
        <title>${escapeHtml(`${entry.label}: ${formatCurrency(value)} em ${entry.notas} nota(s)`)}</title>
        <rect class="hit-area" x="${(padding.left + slot * index).toFixed(1)}" y="${padding.top}" width="${slot.toFixed(1)}" height="${plotHeight}"/>
        <rect class="bar${current ? ' is-current' : ''}" x="${(x - barWidth / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="4"/>
        <text class="bar-value" x="${x.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle">${escapeHtml(formatCompactCurrency(value))}</text>
        ${showLabel ? `<text x="${x.toFixed(1)}" y="${height - 12}" text-anchor="middle">${escapeHtml(formatMonthLabel(entry.mes))}</text>` : ''}
      </g>`;
  });

  els.chart.setAttribute('viewBox', `0 0 ${width} ${height}`);
  els.chart.innerHTML = `
    <defs>
      <linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#4d90ff"/>
        <stop offset="1" stop-color="#1e62ee"/>
      </linearGradient>
      <linearGradient id="barGradientCurrent" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#20d1a7"/>
        <stop offset="1" stop-color="#09a985"/>
      </linearGradient>
    </defs>
    ${grid.join('')}
    <line class="baseline" x1="${padding.left}" y1="${padding.top + plotHeight}" x2="${width - padding.right}" y2="${padding.top + plotHeight}"/>
    ${bars.join('')}
  `;
  els.chartPeriod.textContent = `${formatMonthLabel(data[0].mes)} — ${formatMonthLabel(data.at(-1).mes)}`;
  bindChartTooltip(data);
  els.chart.dataset.width = String(width);
  els.chart.dataset.height = String(height);
}

function bindChartTooltip(data) {
  const wrap = els.chart.parentElement;
  const groups = $$('.bar-group', els.chart);

  const show = (event, index) => {
    const entry = data[index];
    if (!entry) return;
    const wrapRect = wrap.getBoundingClientRect();
    const targetRect = event.currentTarget.getBoundingClientRect();
    const left = Math.min(Math.max(targetRect.left - wrapRect.left + targetRect.width / 2, 90), wrapRect.width - 90);
    const top = targetRect.top - wrapRect.top + 12;
    els.chartTooltip.innerHTML = `<strong>${escapeHtml(formatCurrency(entry.valor))}</strong><span>${escapeHtml(entry.label)} · ${entry.notas} ${entry.notas === 1 ? 'nota' : 'notas'}</span>`;
    els.chartTooltip.style.left = `${left}px`;
    els.chartTooltip.style.top = `${top}px`;
    els.chartTooltip.hidden = false;
  };

  for (const group of groups) {
    const index = Number(group.dataset.index);
    group.addEventListener('mouseenter', (event) => show(event, index));
    group.addEventListener('focus', (event) => show(event, index));
    group.addEventListener('mouseleave', () => {
      els.chartTooltip.hidden = true;
    });
    group.addEventListener('blur', () => {
      els.chartTooltip.hidden = true;
    });
  }
}

function groupMeta(row) {
  const parts = [];
  if (row.codigo && row.codigo !== '—') parts.push(`<code>${escapeHtml(row.codigo)}</code>`);
  if (row.codigos?.length > 1) parts.push(`+${row.codigos.length - 1} cód.`);
  parts.push(`${row.notas} ${row.notas === 1 ? 'nota' : 'notas'}`);
  return parts.join('<span>·</span>');
}

function renderTopQuantity(rows) {
  if (!rows.length) {
    els.topQuantity.innerHTML = '<div class="table-empty"><strong>Sem itens</strong><span>Nenhum item corresponde aos filtros.</span></div>';
    return;
  }
  const max = Math.max(...rows.map((row) => Number(row.quantidade) || 0), 1);
  els.topQuantity.innerHTML = rows.map((row) => {
    const percentage = Math.max(3, (Number(row.quantidade) / max) * 100);
    const unit = row.unidadeMista ? 'un.*' : row.unidade;
    return `
      <button class="ranking-item js-filter-item" type="button" data-product-code="${escapeHtml(row.codigo)}" data-product-description="${escapeHtml(row.descricao)}" data-product-mode="${escapeHtml(state.filters.groupBy)}" title="${escapeHtml(`${row.descricao} — ${formatNumber(row.quantidade)} ${row.unidade} em ${row.notas} nota(s). Clique para ver as notas.`)}">
        <span class="rank${row.rank <= 3 ? ' is-top' : ''}">${String(row.rank).padStart(2, '0')}</span>
        <span class="ranking-main">
          <span class="ranking-desc">${escapeHtml(row.descricao)}</span>
          <span class="ranking-meta">${groupMeta(row)}</span>
          <span class="ranking-meter"><i style="width:${percentage.toFixed(1)}%"></i></span>
        </span>
        <span class="ranking-value">${formatNumber(row.quantidade)}<small>${escapeHtml(unit)}</small></span>
      </button>`;
  }).join('');
}

function renderTopValue(rows) {
  if (!rows.length) {
    els.topValue.innerHTML = '<div class="table-empty grid-empty"><strong>Sem itens</strong><span>Nenhum item corresponde aos filtros.</span></div>';
    return;
  }
  const max = Math.max(...rows.map((row) => Number(row.valor) || 0), 1);
  els.topValue.innerHTML = rows.map((row) => {
    const percentage = Math.max(3, (Number(row.valor) / max) * 100);
    return `
      <button class="value-item js-filter-item" type="button" data-product-code="${escapeHtml(row.codigo)}" data-product-description="${escapeHtml(row.descricao)}" data-product-mode="${escapeHtml(state.filters.groupBy)}" title="${escapeHtml(`${row.descricao} — ${formatCurrency(row.valor)} (${formatNumber(row.participacaoValor)}% do total). Clique para ver as notas.`)}">
        <span class="rank${row.rank <= 3 ? ' is-top' : ''}">${String(row.rank).padStart(2, '0')}</span>
        <span class="value-copy">
          <strong>${escapeHtml(row.descricao)}</strong>
          <small><code>${escapeHtml(row.codigo)}</code><span>·</span>${row.notas} ${row.notas === 1 ? 'nota' : 'notas'}</small>
          <span class="value-meter"><i style="width:${percentage.toFixed(1)}%"></i></span>
        </span>
        <span class="value-numbers">
          <strong>${formatCurrency(row.valor)}</strong>
          <small>${formatNumber(row.participacaoValor)}%</small>
        </span>
      </button>`;
  }).join('');
}

function renderGroups(data) {
  const { groups, kpis } = data;
  const rows = groups.rows;
  els.groupPill.textContent = groupLabel();
  els.groupsSummary.textContent = `${formatNumber(groups.total, 0)} ${groups.total === 1 ? 'grupo' : 'grupos'} · ${formatNumber(kpis.notas, 0)} notas · ${formatNumber(kpis.linhasItens, 0)} linhas`;
  $('.items-actions .group-pill').textContent = groupLabel();

  if (rows.length === 0) {
    els.groupsBody.innerHTML = '<tr><td colspan="8"><div class="table-empty"><strong>Nada encontrado</strong><span>Ajuste os filtros para visualizar os itens.</span></div></td></tr>';
  } else {
    els.groupsBody.innerHTML = rows.map((row, index) => {
      const extra = [];
      if (row.codigos?.length > 1) extra.push(`${row.codigos.length} códigos`);
      if (row.unidadeMista) extra.push(`unidades: ${row.unidades.join(', ')}`);
      const unit = row.unidadeMista ? 'un.*' : row.unidade;
      return `
        <tr class="group-row" data-group-index="${index}" tabindex="0" role="button" aria-label="Ver notas do produto ${escapeHtml(row.codigo === '—' ? row.descricao : `${row.codigo} — ${row.descricao}`)}" title="Ver notas e valores de compra deste produto">
          <td class="col-code"><span class="code-text">${escapeHtml(row.codigo)}</span></td>
          <td class="col-desc">
            <span class="desc-text" title="${escapeHtml(row.descricao)}">${escapeHtml(row.descricao)}</span>
            ${extra.length ? `<span class="desc-extra">${escapeHtml(extra.join(' · '))}</span>` : ''}
          </td>
          <td class="col-unit">${escapeHtml(row.unidadeMista ? 'MISTO' : row.unidade)}</td>
          <td class="num qty-cell">${formatNumber(row.quantidade)}<small>${escapeHtml(unit)}</small></td>
          <td class="num value-cell">${formatCurrency(row.valor)}</td>
          <td class="num">${formatCurrency(row.precoMedio)}</td>
          <td class="num"><span class="note-pill">${row.notas}</span></td>
          <td class="num date-cell">${formatDate(row.ultimaCompra)}<span class="row-action">ver notas</span></td>
        </tr>`;
    }).join('');
  }

  const start = groups.total === 0 ? 0 : (groups.page - 1) * groups.pageSize + 1;
  const end = Math.min(groups.page * groups.pageSize, groups.total);
  els.pageSummary.textContent = groups.total === 0 ? 'Nenhum item' : `Mostrando ${start}–${end} de ${formatNumber(groups.total, 0)} grupos`;
  els.pageIndicator.textContent = `${groups.page} / ${Math.max(groups.pages, 1)}`;
  els.prevPage.disabled = groups.page <= 1;
  els.nextPage.disabled = groups.page >= groups.pages || groups.total === 0;

  for (const th of $$('#groups-table th')) {
    const button = $('button[data-sort]', th);
    if (!button) continue;
    const active = button.dataset.sort === groups.sort;
    th.setAttribute('aria-sort', active ? (groups.dir === 'asc' ? 'ascending' : 'descending') : 'none');
  }
}

const INVOICE_STATUS = {
  100: { label: 'Autorizada', className: '' },
  101: { label: 'Cancelada', className: 'is-cancelled' },
  110: { label: 'Denegada', className: 'is-cancelled' },
  301: { label: 'Denegada', className: 'is-cancelled' },
  302: { label: 'Denegada', className: 'is-cancelled' },
  IMPORTADO: { label: 'Importada', className: 'is-imported' },
};

const PAYMENT_TYPES = {
  '01': 'Dinheiro',
  '02': 'Cheque',
  '03': 'Cartão de crédito',
  '04': 'Cartão de débito',
  '05': 'Crédito loja',
  '10': 'Vale alimentação',
  '11': 'Vale refeição',
  '12': 'Vale presente',
  '13': 'Vale combustível',
  '15': 'Boleto bancário',
  '16': 'Depósito bancário',
  '17': 'PIX',
  '18': 'Transferência bancária',
  '19': 'Programa de fidelidade',
  '90': 'Sem pagamento',
  '99': 'Outro',
};

const FREIGHT_MODES = {
  0: 'Contratação por conta do emitente',
  1: 'Contratação por conta do destinatário',
  2: 'Contratação por conta de terceiros',
  9: 'Sem ocorrência de transporte',
};

function invoiceStatus(invoice) {
  if (invoice.status === 'IMPORTADO' || invoice.origem === 'excel') {
    return INVOICE_STATUS.IMPORTADO;
  }
  return INVOICE_STATUS[String(invoice.status)] ?? { label: invoice.status ? `Status ${invoice.status}` : 'Sem status', className: '' };
}

function productFilterFrom(source = {}) {
  let code = String(source.codigo ?? '').trim();
  let description = String(source.descricao ?? '').trim();
  let mode = String(source.mode ?? state.filters.groupBy ?? 'codigo');
  if (code === '—') code = '';
  if (!['codigo', 'descricao', 'codigo-descricao'].includes(mode)) mode = 'codigo';
  if (!code && description) mode = 'descricao';
  if (mode === 'descricao') code = '';
  if (mode === 'codigo') description = '';
  if (mode === 'codigo-descricao' && !code) mode = 'descricao';
  if (!code && !description) return null;
  return { code, description, mode };
}

function productFilterLabel(filter) {
  if (!filter) return '';
  if (filter.code && filter.description) return `${filter.code} — ${filter.description}`;
  return filter.code || filter.description;
}

function renderProductFilterUI(item = null, rows = []) {
  const filter = state.productFilter;
  const active = Boolean(filter);
  els.productFilter.hidden = !active;
  if (!active) {
    renderInvoicesThead(false);
    syncInvoiceTableMinWidth(false);
    return;
  }

  const label = productFilterLabel(filter);
  els.productFilterName.textContent = label;
  els.productFilterDescription.textContent = filter.mode === 'descricao'
    ? 'Agrupado por descrição'
    : filter.mode === 'codigo-descricao'
      ? 'Código + descrição'
      : 'Agrupado por código';

  const summary = item?.summary;
  if (!summary) {
    els.productFilterStats.innerHTML = '<div class="product-filter-stat"><span>Situação</span><strong>Carregando…</strong></div>';
  } else {
    const unit = rows[0]?.itemUnit || '';
    const range = summary.maxUnitPrice > summary.minUnitPrice && summary.minUnitPrice > 0
      ? `${formatCurrency(summary.minUnitPrice)} – ${formatCurrency(summary.maxUnitPrice)}`
      : formatCurrency(summary.unitPrice);
    const stats = [
      ['Notas', formatNumber(summary.notes, 0)],
      ['Fornecedores', formatNumber(summary.suppliers, 0)],
      ['Quantidade', `${formatNumber(summary.quantity)}${unit ? ` ${escapeHtml(unit)}` : ''}`],
      ['Valor total', formatCurrency(summary.value)],
      ['Preço médio', formatCurrency(summary.unitPrice)],
      ['Faixa de preço', range],
    ];
    els.productFilterStats.innerHTML = stats.map(([name, value]) => `
      <div class="product-filter-stat"><span>${name}</span><strong>${value}</strong></div>`).join('');
  }
  renderInvoicesThead(true);
  syncInvoiceTableMinWidth(true);
}

function syncInvoiceTableMinWidth(active) {
  const table = els.invoicesBody.closest('table');
  if (table) table.classList.toggle('has-product-filter', active);
}

function renderInvoicesThead(active) {
  els.invoicesThead.innerHTML = active
    ? `<tr>
        <th>Nota</th>
        <th>Fornecedor</th>
        <th>Emissão</th>
        <th class="num">Qtd. do item</th>
        <th class="num">Preço unit.</th>
        <th class="num">Valor do item</th>
        <th>Status</th>
      </tr>`
    : `<tr>
        <th>Nota</th>
        <th>Emitente</th>
        <th>Emissão</th>
        <th class="num">Itens</th>
        <th class="num">Valor da nota</th>
        <th>Status</th>
      </tr>`;
}

function applyProductFilter(source) {
  const filter = productFilterFrom(source);
  if (!filter) return;
  state.productFilter = filter;
  state.invoicePage = 1;
  state.invoiceQuery = '';
  els.invoiceSearch.value = '';
  renderProductFilterUI(null);
  els.invoicesBody.innerHTML = '<tr><td colspan="7"><div class="table-loading">Filtrando notas do produto…</div></td></tr>';
  loadInvoices();
  document.getElementById('notas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function clearProductFilter() {
  if (!state.productFilter) return;
  state.productFilter = null;
  state.invoicePage = 1;
  renderProductFilterUI(null);
  loadInvoices();
}

function renderInvoiceList(data) {
  const rows = data.rows ?? [];
  const active = Boolean(state.productFilter);
  els.invoicesCount.textContent = active
    ? `${formatNumber(data.total, 0)} ${data.total === 1 ? 'nota com este produto' : 'notas com este produto'} · clique para abrir`
    : `${formatNumber(data.total, 0)} ${data.total === 1 ? 'nota' : 'notas'} · clique para abrir`;

  if (rows.length === 0) {
    els.invoicesBody.innerHTML = `<tr><td colspan="${active ? 7 : 6}"><div class="table-empty"><strong>Sem notas</strong><span>Nenhuma nota corresponde à busca e aos filtros atuais.</span></div></td></tr>`;
  } else if (active) {
    els.invoicesBody.innerHTML = rows.map((invoice) => {
      const status = invoiceStatus(invoice);
      const hasRange = Number(invoice.itemMaxUnitPrice) > Number(invoice.itemMinUnitPrice) && Number(invoice.itemMinUnitPrice) > 0;
      return `
        <tr class="invoice-row" data-chave="${escapeHtml(invoice.chave)}">
          <td>
            <button class="invoice-open" type="button" aria-label="Abrir nota ${escapeHtml(invoice.numero || invoice.chave)}">${escapeHtml(invoice.numero || '—')}</button>
            <span class="desc-extra">série ${escapeHtml(invoice.serie || '—')}</span>
          </td>
          <td>
            <span class="invoice-supplier" title="${escapeHtml(invoice.emitente)}">${escapeHtml(invoice.emitente || 'Emitente sem nome')}</span>
            <span class="desc-extra">${escapeHtml(invoice.cnpj ? formatCnpj(invoice.cnpj) : invoice.uf || '—')}${invoice.uf ? ` · ${escapeHtml(invoice.uf)}` : ''}</span>
          </td>
          <td class="date-cell">${formatDate(invoice.dataEmissao)}</td>
          <td class="num">${formatNumber(invoice.itemQuantity)}<small> ${escapeHtml(invoice.itemUnit || '')}</small></td>
          <td class="num value-cell">${formatCurrency(invoice.itemUnitPrice)}${hasRange ? `<span class="desc-extra">${formatCurrency(invoice.itemMinUnitPrice)} – ${formatCurrency(invoice.itemMaxUnitPrice)}</span>` : ''}</td>
          <td class="num value-cell">${formatCurrency(invoice.itemValue)}</td>
          <td><span class="invoice-status ${status.className}" title="${escapeHtml(invoice.motivoStatus || '')}">${escapeHtml(status.label)}</span></td>
        </tr>`;
    }).join('');
  } else {
    els.invoicesBody.innerHTML = rows.map((invoice) => {
      const status = invoiceStatus(invoice);
      return `
        <tr class="invoice-row" data-chave="${escapeHtml(invoice.chave)}">
          <td>
            <button class="invoice-open" type="button" aria-label="Abrir nota ${escapeHtml(invoice.numero || invoice.chave)}">${escapeHtml(invoice.numero || '—')}</button>
            <span class="desc-extra">série ${escapeHtml(invoice.serie || '—')}</span>
          </td>
          <td>
            <span class="invoice-supplier" title="${escapeHtml(invoice.emitente)}">${escapeHtml(invoice.emitente || 'Emitente sem nome')}</span>
            <span class="desc-extra">${escapeHtml(invoice.cnpj ? formatCnpj(invoice.cnpj) : invoice.uf || '—')}${invoice.uf ? ` · ${escapeHtml(invoice.uf)}` : ''}</span>
          </td>
          <td class="date-cell">${formatDate(invoice.dataEmissao)}</td>
          <td class="num">${formatNumber(invoice.quantidadeItens, 0)}</td>
          <td class="num value-cell">${formatCurrency(invoice.valorNota)}</td>
          <td><span class="invoice-status ${status.className}" title="${escapeHtml(invoice.motivoStatus || '')}">${escapeHtml(status.label)}</span></td>
        </tr>`;
    }).join('');
  }

  renderProductFilterUI(data.item, rows);
  const start = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const end = Math.min(data.page * data.pageSize, data.total);
  els.invoicePageSummary.textContent = data.total === 0 ? 'Nenhuma nota' : `Mostrando ${start}–${end} de ${formatNumber(data.total, 0)} notas`;
  els.invoicePageIndicator.textContent = `${data.page} / ${Math.max(data.pages, 1)}`;
  els.invoicePrev.disabled = data.page <= 1;
  els.invoiceNext.disabled = data.page >= data.pages || data.total === 0;
}

async function loadInvoices() {
  if (state.invoiceController) state.invoiceController.abort();
  const controller = new AbortController();
  state.invoiceController = controller;
  const requestId = ++state.invoiceRequestId;
  const params = new URLSearchParams();
  for (const key of ['from', 'to', 'emitente', 'uf']) {
    if (state.filters[key]) params.set(key, state.filters[key]);
  }
  if (state.invoiceQuery) params.set('q', state.invoiceQuery);
  if (state.productFilter) {
    if (state.productFilter.code) params.set('itemCode', state.productFilter.code);
    if (state.productFilter.description) params.set('itemDescription', state.productFilter.description);
    params.set('itemMode', state.productFilter.mode);
  }
  params.set('page', String(state.invoicePage));
  params.set('pageSize', '10');

  try {
    const response = await fetch(`/api/invoices?${params}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Falha ao consultar notas (${response.status}).`);
    const data = await response.json();
    if (requestId !== state.invoiceRequestId) return;
    state.invoicePage = data.page;
    state.invoiceList = data;
    renderInvoiceList(data);
  } catch (error) {
    if (error.name === 'AbortError') return;
    if (requestId !== state.invoiceRequestId) return;
    console.error(error);
    els.invoicesBody.innerHTML = `<tr><td colspan="${state.productFilter ? 7 : 6}"><div class="table-empty"><strong>Falha ao carregar</strong><span>Tente atualizar o painel.</span></div></td></tr>`;
  } finally {
    if (state.invoiceController === controller) state.invoiceController = null;
  }
}

function formatCpf(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length !== 11) return digits || '';
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

function formatDocument(cnpj, cpf) {
  if (cnpj) return `CNPJ ${formatCnpj(cnpj)}`;
  if (cpf) return `CPF ${formatCpf(cpf)}`;
  return 'Documento não informado';
}

function formatAddress(address) {
  if (!address) return 'Endereço não informado';
  const line = [
    [address.logradouro, address.numero].filter(Boolean).join(', '),
    address.complemento,
    address.bairro,
    [address.municipio, address.uf].filter(Boolean).join(' - '),
  ].filter(Boolean).join(' · ');
  const cep = address.cep ? `CEP ${String(address.cep).replace(/^(\d{5})(\d{3})$/, '$1-$2')}` : '';
  return [line, cep].filter(Boolean).join(' · ') || 'Endereço não informado';
}

function invoiceValue(value, digits = 2) {
  return formatCurrency(Number(value) || 0);
}

function renderInvoiceDetail(invoice) {
  const status = invoiceStatus(invoice);
  const emitente = invoice.emitente ?? {};
  const destinatario = invoice.destinatario ?? {};
  const totals = invoice.totais ?? {};
  const items = invoice.itens ?? [];
  const payments = invoice.pagamento ?? [];
  const duplicatas = invoice.cobranca?.duplicatas ?? [];
  const volumes = invoice.transporte?.volumes ?? [];
  const observations = [
    invoice.informacoesAdicionais?.contribuinte,
    invoice.informacoesAdicionais?.fisco ? `Fisco: ${invoice.informacoesAdicionais.fisco}` : '',
  ].filter(Boolean);

  const itemRows = items.map((item) => `
    <tr>
      <td><span class="invoice-item-code">${escapeHtml(item.codigo || '—')}</span></td>
      <td class="invoice-item-desc">
        ${escapeHtml(item.descricao || '—')}
        <span class="invoice-item-sub">${escapeHtml(item.ean ? `EAN ${item.ean}` : '')}${item.ncm ? ` · NCM ${formatNcm(item.ncm)}` : ''}${item.cfop ? ` · CFOP ${escapeHtml(item.cfop)}` : ''}</span>
      </td>
      <td class="num">${escapeHtml(item.unidade || 'UN')}</td>
      <td class="num">${formatNumber(item.quantidade, 4)}</td>
      <td class="num">${invoiceValue(item.valorUnitario, 4)}</td>
      <td class="num">${invoiceValue(item.valor)}</td>
    </tr>`).join('');

  const totalRows = [
    ['Produtos', totals.produtos ?? invoice.valorProdutos],
    ['Frete', totals.frete ?? invoice.valorFrete],
    ['Seguro', totals.seguro],
    ['Desconto', totals.desconto ?? invoice.valorDesconto],
    ['ICMS', totals.icms ?? invoice.valorIcms],
    ['IPI', totals.ipi],
    ['PIS', totals.pis],
    ['COFINS', totals.cofins],
    ['Outras despesas', totals.outrasDespesas],
    ['Valor da nota', totals.nota ?? invoice.valorNota],
  ].filter(([label, value]) => label === 'Produtos' || label === 'Valor da nota' || Number(value ?? 0) !== 0);

  const paymentRows = payments.length
    ? payments.map((payment) => `<p><strong>${escapeHtml(payment.descricao || PAYMENT_TYPES[payment.tipo] || payment.tipo || 'Forma não informada')}</strong> · ${invoiceValue(payment.valor)}</p>`).join('')
    : '<p>Forma de pagamento não informada no XML.</p>';

  const cobrancaRows = duplicatas.length
    ? duplicatas.slice(0, 8).map((dup) => `<p><strong>${escapeHtml(dup.numero || 'Duplicata')}</strong> · venc. ${formatDate(dup.vencimento)} · ${invoiceValue(dup.valor)}</p>`).join('')
    : '<p>Sem duplicatas informadas no XML.</p>';

  const volumeText = volumes.length
    ? volumes.map((volume) => `${formatNumber(volume.quantidade, 0)} ${escapeHtml(volume.especie || 'volume(s)')}${volume.pesoBruto ? ` · ${formatNumber(volume.pesoBruto, 3)} kg bruto` : ''}`).join(' · ')
    : 'Sem volumes informados.';

  const transport = invoice.transporte ?? {};
  const transporter = transport.transportadora ?? {};
  const observationsHtml = observations.length
    ? observations.map((entry) => `<p>${escapeHtml(entry)}</p>`).join('')
    : '<p>Nenhuma observação informada no XML.</p>';

  els.invoiceSheet.innerHTML = `
    <article class="invoice-doc">
      <header class="invoice-doc-head">
        <div>
          <span class="invoice-doc-kicker">Representação gerencial · NF-e</span>
          <h1>NF-e nº ${escapeHtml(invoice.numero || '—')}</h1>
          <p>Série ${escapeHtml(invoice.serie || '—')} · Modelo ${escapeHtml(invoice.modelo || '55')} · ${escapeHtml(invoice.naturezaOperacao || 'Natureza não informada')}</p>
        </div>
        <div class="invoice-doc-status ${status.className}">
          <strong>${escapeHtml(status.label)}</strong>
          <small>${escapeHtml(invoice.status || 'SEM STATUS')}</small>
        </div>
      </header>

      <div class="invoice-key-line">
        <span>Chave de acesso</span>
        <code>${escapeHtml(invoice.chave || '—')}</code>
        <button type="button" data-copy-invoice-key>Copiar</button>
      </div>

      <div class="invoice-meta-grid">
        <div><span>Emissão</span><strong>${formatDate(invoice.dataEmissao)}</strong></div>
        <div><span>Saída / autorização</span><strong>${formatDate(invoice.dataSaida || invoice.dataAutorizacao)}</strong></div>
        <div><span>Itens</span><strong>${formatNumber(items.length, 0)}</strong></div>
        <div><span>Valor da nota</span><strong>${invoiceValue(invoice.valorNota)}</strong></div>
      </div>

      <div class="invoice-parties">
        <section class="invoice-party">
          <h3>Emitente / fornecedor</h3>
          <strong>${escapeHtml(emitente.nome || 'Não informado')}</strong>
          <p>${escapeHtml(formatDocument(emitente.cnpj, emitente.cpf))}${emitente.ie ? ` · IE ${escapeHtml(emitente.ie)}` : ''}</p>
          <p class="invoice-party-address">${escapeHtml(formatAddress(emitente.endereco))}</p>
        </section>
        <section class="invoice-party">
          <h3>Destinatário / comprador</h3>
          <strong>${escapeHtml(destinatario.nome || 'Não informado')}</strong>
          <p>${escapeHtml(formatDocument(destinatario.cnpj, destinatario.cpf))}${destinatario.ie ? ` · IE ${escapeHtml(destinatario.ie)}` : ''}</p>
          <p class="invoice-party-address">${escapeHtml(formatAddress(destinatario.endereco))}</p>
        </section>
      </div>

      <section class="invoice-block invoice-items-block">
        <div class="invoice-section-title">
          <h3>Itens da nota</h3>
          <span>${formatNumber(items.length, 0)} ${items.length === 1 ? 'item' : 'itens'}</span>
        </div>
        <div class="invoice-table-wrap">
          <table class="invoice-items-table">
            <thead>
              <tr><th>Código</th><th>Descrição</th><th class="num">Un.</th><th class="num">Qtd.</th><th class="num">Vlr. unit.</th><th class="num">Total</th></tr>
            </thead>
            <tbody>${itemRows || '<tr><td colspan="6"><div class="invoice-empty">Nenhum item nesta nota.</div></td></tr>'}</tbody>
          </table>
        </div>
      </section>

      <div class="invoice-lower-grid">
        <section class="invoice-block invoice-observations">
          <h3>Observações do XML</h3>
          ${observationsHtml}
        </section>
        <section class="invoice-block invoice-totals">
          <h3>Totais</h3>
          ${totalRows.map(([label, value]) => `<div class="invoice-total-row"><span>${escapeHtml(label)}</span><span>${invoiceValue(value)}</span></div>`).join('')}
        </section>
      </div>

      <div class="invoice-extra-grid">
        <section class="invoice-block">
          <h3>Pagamento</h3>
          ${paymentRows}
        </section>
        <section class="invoice-block">
          <h3>Cobrança</h3>
          ${cobrancaRows}
        </section>
        <section class="invoice-block">
          <h3>Transporte</h3>
          <p><strong>${escapeHtml(FREIGHT_MODES[transport.modalidadeFrete] ?? 'Modalidade não informada')}</strong></p>
          <p>${escapeHtml(transporter.nome || 'Transportadora não informada')}${transporter.cnpj ? ` · ${formatCnpj(transporter.cnpj)}` : ''}</p>
          <p>${volumeText}</p>
        </section>
      </div>

      <footer class="invoice-doc-footer">
        <span><strong>${escapeHtml(invoice.arquivo || 'XML')}</strong>${invoice.origem === 'excel' ? ' · importada por planilha' : ' · NF-e'}</span>
        <span>Representação gerencial. Não substitui o DANFE nem a validação fiscal.</span>
      </footer>
    </article>`;

  els.invoicePrint.disabled = false;
  els.invoiceSheet.querySelector('[data-copy-invoice-key]')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(invoice.chave ?? '');
      toast('Chave da NF-e copiada.');
    } catch {
      toast('Não foi possível copiar a chave.', 'error');
    }
  });
}

async function openInvoiceModal(chave) {
  if (!chave) return;
  state.invoiceLastFocus = document.activeElement;
  if (state.invoiceDetailController) state.invoiceDetailController.abort();
  els.invoiceModal.hidden = false;
  document.body.classList.add('modal-open');
  els.invoicePrint.disabled = true;
  const invoiceDialog = els.invoiceModal.querySelector('.invoice-dialog');
  if (invoiceDialog) invoiceDialog.scrollTop = 0;
  els.invoiceSheet.innerHTML = '<div class="invoice-loading">Carregando nota fiscal…</div>';
  window.requestAnimationFrame(() => els.invoiceCloseButtons[0]?.focus());

  if (state.invoiceCache.has(chave)) {
    renderInvoiceDetail(state.invoiceCache.get(chave));
    return;
  }

  const controller = new AbortController();
  state.invoiceDetailController = controller;
  try {
    const response = await fetch(`/api/invoices/${encodeURIComponent(chave)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `Falha ao abrir a nota (${response.status}).`);
    state.invoiceCache.set(chave, payload.invoice);
    renderInvoiceDetail(payload.invoice);
  } catch (error) {
    if (error.name === 'AbortError') return;
    console.error(error);
    els.invoiceSheet.innerHTML = `<div class="invoice-error">${escapeHtml(error.message || 'Não foi possível carregar a nota fiscal.')}</div>`;
  } finally {
    if (state.invoiceDetailController === controller) state.invoiceDetailController = null;
  }
}

function closeInvoiceModal() {
  if (state.invoiceDetailController) {
    state.invoiceDetailController.abort();
    state.invoiceDetailController = null;
  }
  els.invoiceModal.hidden = true;
  document.body.classList.remove('modal-open');
  const focusTarget = state.invoiceLastFocus;
  state.invoiceLastFocus = null;
  if (focusTarget instanceof HTMLElement) focusTarget.focus();
}

function renderResults(data) {
  const noResults = data.kpis.linhasItens === 0;
  els.resultsBanner.hidden = !noResults;
  if (noResults) {
    els.resultsBannerText.textContent = 'Nenhum item corresponde aos filtros selecionados. Zere os filtros para ver toda a base.';
  }
}

function render(data) {
  state.dashboard = data;
  if (data.filters?.page) state.filters.page = data.filters.page;
  hydrateOptions(data.options);
  renderMeta(data);

  const hasBase = data.meta.invoices > 0;
  setBaseVisibility(hasBase);
  if (!hasBase) {
    syncControls();
    syncUrl();
    return;
  }

  renderKpis(data);
  renderTopQuantity(data.topQuantidade);
  renderChart(data.monthly);
  renderTopValue(data.topValor);
  renderGroups(data);
  renderResults(data);
  syncControls();
  syncUrl();
}

async function loadDashboard() {
  if (state.controller) state.controller.abort();
  const controller = new AbortController();
  state.controller = controller;
  setLoading(true);

  try {
    const response = await fetch(`/api/dashboard?${currentQuery()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(`Falha ao consultar a API (${response.status}).`);
    const data = await response.json();
    render(data);
    loadInvoices();
  } catch (error) {
    if (error.name === 'AbortError') return;
    console.error(error);
    toast(error.message || 'Não foi possível carregar o painel.', 'error');
    els.lastUpdate.textContent = 'Falha ao atualizar';
    els.statusDot.classList.add('is-warning');
    els.statusTitle.textContent = 'Falha na conexão';
  } finally {
    if (state.controller === controller) {
      state.controller = null;
      setLoading(false);
    }
  }
}

function applyFilterChange() {
  state.filters.page = 1;
  state.invoicePage = 1;
  syncControls();
  loadDashboard();
}

function clearFilters() {
  state.filters = { ...defaultFilters, pageSize: 10 };
  state.invoicePage = 1;
  state.invoiceQuery = '';
  state.productFilter = null;
  els.invoiceSearch.value = '';
  renderProductFilterUI(null);
  syncControls();
  loadDashboard();
}

async function reloadDataset() {
  const buttons = [els.reloadBtn, els.emptyReload];
  for (const button of buttons) button.disabled = true;
  try {
    const response = await fetch('/api/reload', { method: 'POST', headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Falha ao recarregar (${response.status}).`);
    const result = await response.json();
    await loadDashboard();
    toast(`${formatNumber(result.dataset.invoices, 0)} notas e ${formatNumber(result.dataset.items, 0)} itens carregados.`);
  } catch (error) {
    console.error(error);
    toast(error.message || 'Não foi possível recarregar os XMLs.', 'error');
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

function setSearchTerm(term) {
  state.filters.q = term;
  state.filters.page = 1;
  els.search.value = term;
  syncControls();
  loadDashboard();
  document.getElementById('visao-geral')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function importExtension(name) {
  const value = String(name ?? '').toLowerCase();
  return value.includes('.') ? value.slice(value.lastIndexOf('.')) : '';
}

function formatFileSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024 * 1024) return `${formatNumber(value / 1024, 0)} KB`;
  return `${formatNumber(value / (1024 * 1024), 1)} MB`;
}

function setImportFeedback(message = '', success = false) {
  els.importFeedback.textContent = message;
  els.importFeedback.classList.toggle('is-success', Boolean(success));
  els.importFeedback.hidden = !message;
}

function renderImportFiles() {
  const files = state.importFiles;
  els.importFileList.hidden = files.length === 0;
  els.importFileList.innerHTML = files.map((file, index) => {
    const extension = importExtension(file.name);
    const type = extension === '.xlsx' ? 'XLSX' : 'XML';
    return `
      <div class="file-row">
        <span class="file-type${extension === '.xlsx' ? ' is-xlsx' : ''}">${type}</span>
        <span class="file-copy">
          <strong title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</strong>
          <small>${formatFileSize(file.size)}</small>
        </span>
        <button class="file-remove" type="button" data-file-index="${index}" aria-label="Remover ${escapeHtml(file.name)}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
        </button>
      </div>`;
  }).join('');
  els.importSubmit.disabled = state.importBusy || files.length === 0;
}

function addImportFiles(fileList) {
  const incoming = Array.from(fileList ?? []);
  if (incoming.length === 0) return;
  const rejected = [];
  let totalSize = state.importFiles.reduce((sum, file) => sum + file.size, 0);

  for (const file of incoming) {
    if (state.importFiles.length >= IMPORT_MAX_FILES) {
      rejected.push(`Máximo de 1.000 arquivos por envio.`);
      break;
    }
    const extension = importExtension(file.name);
    if (!IMPORT_EXTENSIONS.includes(extension)) {
      rejected.push(`${file.name}: formato não suportado.`);
      continue;
    }
    if (file.size > IMPORT_MAX_SIZE) {
      rejected.push(`${file.name}: maior que 20 MB.`);
      continue;
    }
    if (totalSize + file.size > IMPORT_MAX_TOTAL_SIZE) {
      rejected.push('O envio excede o limite total de 250 MB.');
      break;
    }
    const duplicate = state.importFiles.some((current) => current.name === file.name && current.size === file.size && current.lastModified === file.lastModified);
    if (!duplicate) {
      state.importFiles.push(file);
      totalSize += file.size;
    }
  }
  renderImportFiles();
  if (rejected.length > 0) {
    setImportFeedback(rejected.slice(0, 3).join(' '));
  } else {
    setImportFeedback('');
  }
}

function resetImportModal() {
  state.importFiles = [];
  state.importBusy = false;
  els.importInput.value = '';
  els.importFormView.hidden = false;
  els.importResultView.hidden = true;
  els.importResultView.innerHTML = '';
  els.importFooter.hidden = false;
  els.importSubmit.disabled = true;
  els.importSubmit.classList.remove('is-loading');
  els.importSubmit.querySelector('.btn-label').textContent = 'Importar arquivos';
  els.importCancel.disabled = false;
  els.importFileList.hidden = true;
  els.importFileList.innerHTML = '';
  setImportFeedback('');
}

function openImportModal() {
  if (!els.importModal.hidden) return;
  state.importLastFocus = document.activeElement;
  resetImportModal();
  els.importModal.hidden = false;
  document.body.classList.add('modal-open');
  window.requestAnimationFrame(() => els.importCloseButtons[0]?.focus());
}

function closeImportModal() {
  if (state.importBusy) return;
  els.importModal.hidden = true;
  document.body.classList.remove('modal-open');
  const focusTarget = state.importLastFocus;
  state.importLastFocus = null;
  if (focusTarget instanceof HTMLElement) focusTarget.focus();
}

function openClearModal() {
  if (!els.clearModal.hidden) return;
  const imported = Number(state.dashboard?.meta?.imported) || 0;
  if (imported === 0) {
    toast('Não há dados importados para excluir.');
    return;
  }
  state.clearLastFocus = document.activeElement;
  state.clearBusy = false;
  els.clearCount.textContent = `${formatNumber(imported, 0)} ${imported === 1 ? 'nota importada' : 'notas importadas'}`;
  els.clearConfirmInput.value = '';
  els.clearConfirmInput.disabled = false;
  els.clearError.hidden = true;
  els.clearConfirmBtn.disabled = true;
  els.clearConfirmBtn.textContent = 'Excluir dados';
  for (const button of els.clearCloseButtons) button.disabled = false;
  els.clearModal.hidden = false;
  document.body.classList.add('modal-open');
  window.requestAnimationFrame(() => els.clearConfirmInput.focus());
}

function closeClearModal() {
  if (state.clearBusy) return;
  els.clearModal.hidden = true;
  document.body.classList.remove('modal-open');
  const focusTarget = state.clearLastFocus;
  state.clearLastFocus = null;
  if (focusTarget instanceof HTMLElement) focusTarget.focus();
}

async function confirmClearData() {
  if (state.clearBusy) return;
  if (els.clearConfirmInput.value.trim() !== 'EXCLUIR') {
    els.clearError.textContent = 'Digite EXCLUIR exatamente para confirmar.';
    els.clearError.hidden = false;
    els.clearConfirmInput.focus();
    return;
  }

  state.clearBusy = true;
  els.clearConfirmInput.disabled = true;
  els.clearConfirmBtn.disabled = true;
  els.clearConfirmBtn.textContent = 'Excluindo…';
  for (const button of els.clearCloseButtons) button.disabled = true;
  els.clearError.hidden = true;

  try {
    const response = await fetch('/api/import', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: 'EXCLUIR' }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `Falha ao excluir (${response.status}).`);

    state.clearBusy = false;
    els.clearModal.hidden = true;
    document.body.classList.remove('modal-open');
    state.productFilter = null;
    state.invoicePage = 1;
    state.invoiceQuery = '';
    state.invoiceCache.clear();
    els.invoiceSearch.value = '';
    renderProductFilterUI(null);
    toast(`${formatNumber(payload.removed ?? 0, 0)} ${payload.removed === 1 ? 'nota importada excluída' : 'notas importadas excluídas'}.`);
    await loadDashboard();
    const focusTarget = state.clearLastFocus;
    state.clearLastFocus = null;
    if (focusTarget instanceof HTMLElement) focusTarget.focus();
  } catch (error) {
    state.clearBusy = false;
    els.clearConfirmInput.disabled = false;
    els.clearConfirmBtn.disabled = false;
    els.clearConfirmBtn.textContent = 'Excluir dados';
    for (const button of els.clearCloseButtons) button.disabled = false;
    els.clearError.textContent = error.message || 'Não foi possível excluir os dados.';
    els.clearError.hidden = false;
  }
}

function setImportBusy(busy) {
  state.importBusy = busy;
  els.importSubmit.disabled = busy || state.importFiles.length === 0;
  els.importSubmit.classList.toggle('is-loading', busy);
  els.importSubmit.querySelector('.btn-label').textContent = busy ? 'Importando…' : 'Importar arquivos';
  els.importCancel.disabled = busy;
  for (const button of els.importCloseButtons) button.disabled = busy;
}

function issueLabel(issue) {
  if (issue.row) return `Linha ${issue.row}: ${issue.message}`;
  if (issue.file) return `${issue.file}: ${issue.message}`;
  return issue.message;
}

function renderImportResult(data) {
  const imported = Number(data.importedInvoices) || 0;
  const items = Number(data.importedItems) || 0;
  const duplicates = Number(data.duplicates) || 0;
  const errors = Array.isArray(data.errors) ? data.errors : [];
  const warnings = Array.isArray(data.warnings) ? data.warnings : [];
  const issues = [
    ...errors.map(issueLabel),
    ...warnings.map((issue) => `Aviso — ${issueLabel(issue)}`),
  ];
  const hasIssues = issues.length > 0;
  const totalNotes = data.dataset?.invoices ?? state.dashboard?.meta?.invoices ?? 0;
  const totalImported = data.dataset?.imported ?? 0;
  const title = imported > 0
    ? `${formatNumber(imported, 0)} ${imported === 1 ? 'nota importada' : 'notas importadas'}`
    : 'Nenhum dado novo importado';
  const description = imported > 0
    ? `${formatNumber(items, 0)} ${items === 1 ? 'item foi adicionado' : 'itens foram adicionados'} à base. Agora o painel tem ${formatNumber(totalNotes, 0)} notas e ${formatNumber(totalImported, 0)} importada(s).`
    : duplicates > 0
      ? 'Os arquivos já estavam na base ou não continham notas novas.'
      : 'Confira os detalhes abaixo e tente novamente.';

  const issueList = issues.length > 0
    ? `<ul class="result-errors">${issues.slice(0, 10).map((issue) => `<li>${escapeHtml(issue)}</li>`).join('')}${issues.length > 10 ? `<li>Mais ${issues.length - 10} aviso(s) não exibido(s).</li>` : ''}</ul>`
    : '';

  els.importFormView.hidden = true;
  els.importFooter.hidden = true;
  els.importResultView.hidden = false;
  els.importResultView.innerHTML = `
    <div class="result-hero${hasIssues ? ' has-errors' : ''}">
      <span class="result-icon" aria-hidden="true">
        ${hasIssues
          ? '<svg viewBox="0 0 24 24"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.7 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0Z"/></svg>'
          : '<svg viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg>'}
      </span>
      <div class="result-copy">
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(description)}</p>
      </div>
    </div>
    <div class="result-stats">
      <div class="result-stat"><span>Notas</span><strong>${formatNumber(imported, 0)}</strong></div>
      <div class="result-stat"><span>Itens</span><strong>${formatNumber(items, 0)}</strong></div>
      <div class="result-stat"><span>Ignoradas</span><strong>${formatNumber(duplicates, 0)}</strong></div>
    </div>
    ${issueList}
    <div class="result-actions">
      <button class="btn btn-quiet" id="import-again" type="button">Importar outro</button>
      <button class="btn btn-primary" id="import-done" type="button">Ver painel</button>
    </div>`;
  els.importResultView.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  els.importResultView.querySelector('#import-done').addEventListener('click', closeImportModal);
  els.importResultView.querySelector('#import-again').addEventListener('click', () => {
    resetImportModal();
    window.requestAnimationFrame(() => els.importDrop.focus());
  });
}

async function submitImport() {
  if (state.importBusy || state.importFiles.length === 0) return;
  setImportBusy(true);
  setImportFeedback('');
  const formData = new FormData();
  for (const file of state.importFiles) formData.append('files', file, file.name);

  try {
    const response = await fetch('/api/import', {
      method: 'POST',
      body: formData,
      headers: { Accept: 'application/json' },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `Falha na importação (${response.status}).`);
    state.importFiles = [];
    setImportBusy(false);
    await loadDashboard();
    renderImportResult(payload);
  } catch (error) {
    console.error(error);
    setImportBusy(false);
    setImportFeedback(error.message || 'Não foi possível importar os arquivos.');
  }
}

function closeSidebar() {
  els.sidebar.classList.remove('is-open');
  els.navBackdrop.classList.remove('is-open');
  els.menuBtn.setAttribute('aria-expanded', 'false');
}

function openSidebar() {
  els.sidebar.classList.add('is-open');
  els.navBackdrop.classList.add('is-open');
  els.menuBtn.setAttribute('aria-expanded', 'true');
}

function bindEvents() {
  els.menuBtn.addEventListener('click', openSidebar);
  els.sidebarClose.addEventListener('click', closeSidebar);
  els.navBackdrop.addEventListener('click', closeSidebar);

  let invoiceSearchTimer = null;
  els.invoiceSearch.addEventListener('input', () => {
    window.clearTimeout(invoiceSearchTimer);
    invoiceSearchTimer = window.setTimeout(() => {
      state.invoiceQuery = els.invoiceSearch.value.trim();
      state.invoicePage = 1;
      loadInvoices();
    }, 320);
  });
  els.invoicePrev.addEventListener('click', () => {
    if (state.invoicePage <= 1) return;
    state.invoicePage -= 1;
    loadInvoices();
  });
  els.invoiceNext.addEventListener('click', () => {
    if (state.invoicePage >= (state.invoiceList?.pages ?? 1)) return;
    state.invoicePage += 1;
    loadInvoices();
  });
  els.invoicesBody.addEventListener('click', (event) => {
    const row = event.target.closest('tr[data-chave]');
    if (row) openInvoiceModal(row.dataset.chave);
  });
  for (const element of els.invoiceCloseButtons) element.addEventListener('click', closeInvoiceModal);
  els.invoicePrint.addEventListener('click', () => window.print());

  els.clearDataBtn.addEventListener('click', openClearModal);
  els.clearConfirmInput.addEventListener('input', () => {
    els.clearError.hidden = true;
    els.clearConfirmBtn.disabled = els.clearConfirmInput.value.trim() !== 'EXCLUIR';
  });
  els.clearConfirmInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !els.clearConfirmBtn.disabled) {
      event.preventDefault();
      confirmClearData();
    }
  });
  els.clearConfirmBtn.addEventListener('click', confirmClearData);
  for (const element of els.clearCloseButtons) element.addEventListener('click', closeClearModal);

  els.importBtn.addEventListener('click', openImportModal);
  els.emptyImport.addEventListener('click', openImportModal);
  for (const element of els.importCloseButtons) element.addEventListener('click', closeImportModal);
  els.importCancel.addEventListener('click', closeImportModal);
  els.importSubmit.addEventListener('click', submitImport);
  els.importDrop.addEventListener('click', () => els.importInput.click());
  els.importDrop.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      els.importInput.click();
    }
  });
  els.importInput.addEventListener('change', () => {
    addImportFiles(els.importInput.files);
    els.importInput.value = '';
  });
  els.importDrop.addEventListener('dragover', (event) => {
    event.preventDefault();
    els.importDrop.classList.add('is-dragging');
  });
  els.importDrop.addEventListener('dragleave', () => els.importDrop.classList.remove('is-dragging'));
  els.importDrop.addEventListener('drop', (event) => {
    event.preventDefault();
    els.importDrop.classList.remove('is-dragging');
    addImportFiles(event.dataTransfer?.files);
  });
  els.importFileList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-file-index]');
    if (!button) return;
    const index = Number(button.dataset.fileIndex);
    if (Number.isInteger(index)) {
      state.importFiles.splice(index, 1);
      renderImportFiles();
      setImportFeedback('');
    }
  });
  for (const link of $$('.nav-link')) {
    link.addEventListener('click', () => {
      for (const other of $$('.nav-link')) other.classList.remove('is-active');
      link.classList.add('is-active');
      closeSidebar();
    });
  }

  els.dateFrom.addEventListener('change', () => {
    if (els.dateTo.value && els.dateFrom.value > els.dateTo.value) {
      toast('A data inicial não pode ser posterior à data final.', 'error');
      els.dateFrom.value = state.filters.from;
      return;
    }
    state.filters.from = els.dateFrom.value;
    applyFilterChange();
  });

  els.dateTo.addEventListener('change', () => {
    if (els.dateFrom.value && els.dateTo.value < els.dateFrom.value) {
      toast('A data final não pode ser anterior à data inicial.', 'error');
      els.dateTo.value = state.filters.to;
      return;
    }
    state.filters.to = els.dateTo.value;
    applyFilterChange();
  });

  els.emitente.addEventListener('change', () => {
    state.filters.emitente = els.emitente.value;
    applyFilterChange();
  });
  els.uf.addEventListener('change', () => {
    state.filters.uf = els.uf.value;
    applyFilterChange();
  });
  els.ncm.addEventListener('change', () => {
    state.filters.ncm = els.ncm.value;
    applyFilterChange();
  });
  els.cfop.addEventListener('change', () => {
    state.filters.cfop = els.cfop.value;
    applyFilterChange();
  });

  els.search.addEventListener('input', () => {
    window.clearTimeout(state.searchTimer);
    state.searchTimer = window.setTimeout(() => {
      state.filters.q = els.search.value.trim();
      applyFilterChange();
    }, 360);
  });
  els.search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      window.clearTimeout(state.searchTimer);
      state.filters.q = els.search.value.trim();
      applyFilterChange();
    }
  });

  els.groupBy.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-group]');
    if (!button || button.dataset.group === state.filters.groupBy) return;
    state.productFilter = null;
    renderProductFilterUI(null);
    state.filters.groupBy = button.dataset.group;
    state.filters.page = 1;
    state.filters.sort = 'valor';
    state.filters.dir = 'desc';
    syncControls();
    loadDashboard();
  });

  els.clear.addEventListener('click', clearFilters);
  els.resultsClear.addEventListener('click', clearFilters);
  els.clearProductFilter.addEventListener('click', clearProductFilter);

  els.quickDates.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-range]');
    if (button) applyQuickRange(button.dataset.range);
  });

  els.groupsBody.addEventListener('click', (event) => {
    if (event.target.closest('button[data-sort]')) return;
    const row = event.target.closest('tr[data-group-index]');
    if (!row || !state.dashboard?.groups?.rows) return;
    const product = state.dashboard.groups.rows[Number(row.dataset.groupIndex)];
    if (product) applyProductFilter({ ...product, mode: state.filters.groupBy });
  });
  els.groupsBody.addEventListener('keydown', (event) => {
    if (!['Enter', ' '].includes(event.key)) return;
    const row = event.target.closest('tr[data-group-index]');
    if (!row || !state.dashboard?.groups?.rows) return;
    event.preventDefault();
    const product = state.dashboard.groups.rows[Number(row.dataset.groupIndex)];
    if (product) applyProductFilter({ ...product, mode: state.filters.groupBy });
  });

  $('#groups-table').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-sort]');
    if (!button) return;
    const field = button.dataset.sort;
    if (state.filters.sort === field) {
      state.filters.dir = state.filters.dir === 'asc' ? 'desc' : 'asc';
    } else {
      state.filters.sort = field;
      state.filters.dir = ['descricao', 'codigo'].includes(field) ? 'asc' : 'desc';
    }
    state.filters.page = 1;
    loadDashboard();
  });

  els.prevPage.addEventListener('click', () => {
    if (state.filters.page <= 1) return;
    state.filters.page -= 1;
    loadDashboard();
    els.itemsPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  els.nextPage.addEventListener('click', () => {
    if (state.filters.page >= (state.dashboard?.groups.pages ?? 1)) return;
    state.filters.page += 1;
    loadDashboard();
    els.itemsPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  for (const container of [els.topQuantity, els.topValue]) {
    container.addEventListener('click', (event) => {
      const button = event.target.closest('.js-filter-item');
      if (!button) return;
      applyProductFilter({
        codigo: button.dataset.productCode,
        descricao: button.dataset.productDescription,
        mode: button.dataset.productMode,
      });
    });
  }

  els.refreshBtn.addEventListener('click', loadDashboard);
  els.reloadBtn.addEventListener('click', reloadDataset);
  els.emptyReload.addEventListener('click', reloadDataset);

  els.exportBtn.addEventListener('click', (event) => {
    if (els.exportBtn.classList.contains('is-disabled')) event.preventDefault();
  });
  els.exportTable.addEventListener('click', (event) => {
    if (els.exportTable.classList.contains('is-disabled')) event.preventDefault();
  });

  els.dataAlertClose.addEventListener('click', () => {
    state.alertDismissed = true;
    els.dataAlert.hidden = true;
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!els.clearModal.hidden) {
        closeClearModal();
        return;
      }
      if (!els.importModal.hidden) {
        closeImportModal();
        return;
      }
      if (!els.invoiceModal.hidden) {
        closeInvoiceModal();
        return;
      }
      closeSidebar();
    }
    if (event.key === '/' && els.importModal.hidden && els.invoiceModal.hidden && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      event.preventDefault();
      els.search.focus();
    }
  });

  window.addEventListener('popstate', () => {
    state.filters = filtersFromUrl();
    loadDashboard();
  });

  let resizeTimer;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (state.dashboard?.monthly?.length) renderChart(state.dashboard.monthly);
    }, 160);
  });
}

async function init() {
  bindEvents();
  syncControls();
  await loadDashboard();
}

init();
