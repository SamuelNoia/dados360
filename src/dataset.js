import fs from 'node:fs/promises';
import path from 'node:path';
import { parseNfeXml } from './xml-parser.js';

const MAX_FILES = 20_000;
const READ_CONCURRENCY = 12;

async function findXmlFiles(directory) {
  const found = [];

  async function walk(current) {
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.xml')) {
        found.push(fullPath);
        if (found.length >= MAX_FILES) return;
      }
    }
  }

  await walk(directory);
  return found;
}

function sortInvoices(invoices) {
  return invoices.sort((a, b) => {
    const timeA = Date.parse(a.dataEmissao) || 0;
    const timeB = Date.parse(b.dataEmissao) || 0;
    if (timeB !== timeA) return timeB - timeA;
    return b.numero.localeCompare(a.numero, 'pt-BR', { numeric: true });
  });
}

/**
 * Lê recursivamente uma pasta de XMLs de NF-e e devolve o dataset em memória.
 * Arquivos inválidos não derrubam o painel: são contabilizados em meta.errors.
 */
export async function loadDataset(directory) {
  const startedAt = Date.now();
  const meta = {
    source: path.basename(path.resolve(directory)) || 'xml',
    loadedAt: new Date().toISOString(),
    files: 0,
    invoices: 0,
    items: 0,
    duplicates: 0,
    errors: [],
    durationMs: 0,
  };

  let files = [];
  try {
    const stat = await fs.stat(directory);
    if (!stat.isDirectory()) throw new Error('O caminho configurado não é uma pasta.');
    files = await findXmlFiles(directory);
  } catch (error) {
    meta.errors.push({ file: meta.source, message: error.message });
    meta.durationMs = Date.now() - startedAt;
    return { invoices: [], meta, directory };
  }

  meta.files = files.length;
  const byKey = new Map();
  let cursor = 0;

  async function worker() {
    while (cursor < files.length) {
      const index = cursor;
      cursor += 1;
      const file = files[index];
      try {
        const content = await fs.readFile(file, 'utf8');
        const invoice = parseNfeXml(content, file);
        const key = invoice.chave || invoice.arquivo;
        if (byKey.has(key)) {
          meta.duplicates += 1;
          continue;
        }
        byKey.set(key, invoice);
      } catch (error) {
        meta.errors.push({ file: path.basename(file), message: error.message });
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(READ_CONCURRENCY, files.length) }, () => worker()),
  );

  const invoices = sortInvoices([...byKey.values()]);
  meta.invoices = invoices.length;
  meta.items = invoices.reduce((sum, invoice) => sum + invoice.quantidadeItens, 0);
  meta.durationMs = Date.now() - startedAt;
  return { invoices, meta, directory };
}
