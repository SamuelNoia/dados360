import fs from 'node:fs/promises';
import path from 'node:path';

const STORE_FILE = 'imports.json';
const STORE_VERSION = 1;

function isInvoice(value) {
  return Boolean(
    value
    && typeof value === 'object'
    && typeof value.chave === 'string'
    && value.chave
    && value.emitente
    && Array.isArray(value.itens),
  );
}

function sortInvoices(invoices) {
  return invoices.sort((a, b) => {
    const timeA = Date.parse(a.dataEmissao) || 0;
    const timeB = Date.parse(b.dataEmissao) || 0;
    if (timeB !== timeA) return timeB - timeA;
    return String(b.numero ?? '').localeCompare(String(a.numero ?? ''), 'pt-BR', { numeric: true });
  });
}

/**
 * Lê as notas importadas pela interface web. O armazenamento é um JSON atômico
 * no volume de importação, separado da pasta de XMLs somente leitura.
 */
export async function loadImportedInvoices(directory) {
  const file = path.join(directory, STORE_FILE);
  let raw;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const data = JSON.parse(raw);
  const invoices = Array.isArray(data) ? data : data?.invoices;
  if (!Array.isArray(invoices)) {
    throw new Error('Arquivo de importações inválido: a lista de notas não foi encontrada.');
  }
  return invoices.filter(isInvoice);
}

export async function saveImportedInvoices(directory, invoices) {
  await fs.mkdir(directory, { recursive: true });
  const target = path.join(directory, STORE_FILE);
  const temporary = path.join(directory, `.imports-${process.pid}-${Date.now()}.tmp`);
  const payload = JSON.stringify({
    version: STORE_VERSION,
    updatedAt: new Date().toISOString(),
    invoices,
  }, null, 2);
  await fs.writeFile(temporary, payload, 'utf8');
  await fs.rename(temporary, target);
}

/**
 * Remove o arquivo de importações. A pasta de XMLs originais não é tocada.
 * Retorna quantas notas importadas existiam antes da remoção.
 */
export async function clearImportedInvoices(directory) {
  const file = path.join(directory, STORE_FILE);
  let removed = 0;
  try {
    removed = (await loadImportedInvoices(directory)).length;
  } catch (error) {
    if (error.code !== 'ENOENT') {
      // Um JSON inválido também deve poder ser descartado pelo painel.
      removed = 0;
    }
  }
  await fs.rm(file, { force: true });
  return removed;
}

/**
 * Combina as notas da pasta XML com as notas importadas pela web.
 * A pasta tem precedência em caso de mesma chave.
 */
export function mergeImportedInvoices(baseDataset, importedInvoices) {
  const byKey = new Map();
  for (const invoice of baseDataset.invoices) {
    byKey.set(invoice.chave, invoice);
  }

  let imported = 0;
  for (const invoice of importedInvoices) {
    if (!isInvoice(invoice) || byKey.has(invoice.chave)) continue;
    byKey.set(invoice.chave, invoice);
    imported += 1;
  }

  const invoices = sortInvoices([...byKey.values()]);
  return {
    ...baseDataset,
    invoices,
    meta: {
      ...baseDataset.meta,
      invoices: invoices.length,
      items: invoices.reduce((sum, invoice) => sum + (invoice.itens?.length ?? 0), 0),
      imported,
    },
  };
}

export { STORE_FILE };
