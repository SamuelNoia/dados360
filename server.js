import path from 'node:path';
import { createApp } from './src/app.js';
import { loadDataset } from './src/dataset.js';
import { importUploadedFiles } from './src/importer.js';
import { clearImportedInvoices, loadImportedInvoices, mergeImportedInvoices } from './src/import-store.js';

const PORT = Number.parseInt(process.env.PORT ?? '3600', 10);
const HOST = process.env.HOST ?? '0.0.0.0';
const XML_DATA_DIR = path.resolve(process.env.XML_DATA_DIR ?? 'data/xml');
const IMPORT_DIR = path.resolve(process.env.IMPORT_DIR ?? 'data/imports');

async function readImports() {
  try {
    return await loadImportedInvoices(IMPORT_DIR);
  } catch (error) {
    console.warn(`[dados360] Importações não puderam ser lidas (${IMPORT_DIR}): ${error.message}`);
    return [];
  }
}

let sourceDataset = await loadDataset(XML_DATA_DIR);
let importedInvoices = await readImports();
let dataset = mergeImportedInvoices(sourceDataset, importedInvoices);

function logSummary() {
  const { meta } = dataset;
  console.log(`[dados360] Fonte: ${XML_DATA_DIR}`);
  console.log(`[dados360] Importações: ${IMPORT_DIR}`);
  console.log(`[dados360] ${meta.invoices} notas | ${meta.items} itens | ${meta.files} arquivos | ${meta.imported ?? 0} importada(s) | ${meta.errors.length} erro(s) | ${meta.durationMs}ms`);
  if (meta.errors.length > 0) {
    for (const error of meta.errors.slice(0, 5)) {
      console.warn(`[dados360] XML ignorado (${error.file}): ${error.message}`);
    }
  }
}

let reloadPromise = null;
async function reload() {
  if (!reloadPromise) {
    reloadPromise = (async () => {
      sourceDataset = await loadDataset(XML_DATA_DIR);
      importedInvoices = await readImports();
      dataset = mergeImportedInvoices(sourceDataset, importedInvoices);
      logSummary();
      return dataset;
    })().finally(() => {
      reloadPromise = null;
    });
  }
  return reloadPromise;
}

let importQueue = Promise.resolve();
function clearImports() {
  const job = importQueue.then(async () => {
    const removed = await clearImportedInvoices(IMPORT_DIR);
    importedInvoices = [];
    dataset = mergeImportedInvoices(sourceDataset, importedInvoices);
    logSummary();
    return { removed, dataset: dataset.meta };
  });
  importQueue = job.catch(() => {});
  return job;
}

function importData(files) {
  const job = importQueue.then(async () => {
    const result = await importUploadedFiles(files, {
      sourceInvoices: sourceDataset.invoices,
      importDir: IMPORT_DIR,
    });
    if (result.importedInvoices > 0) {
      importedInvoices = await loadImportedInvoices(IMPORT_DIR);
      dataset = mergeImportedInvoices(sourceDataset, importedInvoices);
      logSummary();
    }
    return result;
  });
  importQueue = job.catch(() => {});
  return job;
}

const app = createApp({ getDataset: () => dataset, reload, importData, clearImports });
const server = app.listen(PORT, HOST, () => {
  logSummary();
  console.log(`[dados360] Painel disponível em http://localhost:${PORT}`);
  if (dataset.meta.invoices === 0) {
    console.warn('[dados360] Nenhuma NF-e encontrada. Importe XMLs/Excel no painel ou verifique XML_DATA_DIR.');
  }
});

server.on('error', (error) => {
  console.error('[dados360] Falha ao iniciar o servidor:', error.message);
  process.exitCode = 1;
});

function shutdown(signal) {
  console.log(`\n[dados360] Encerrando (${signal})...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
