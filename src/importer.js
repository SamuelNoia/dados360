import path from 'node:path';
import { parseExcelBuffer } from './excel.js';
import { loadImportedInvoices, saveImportedInvoices } from './import-store.js';
import { parseNfeXml } from './xml-parser.js';

const MAX_ERRORS = 100;
const MAX_WARNINGS = 100;

function fileExtension(name) {
  return path.extname(String(name ?? '')).toLowerCase();
}

function cleanFilename(name) {
  return path.basename(String(name ?? 'arquivo')).replace(/[\u0000-\u001f]/g, '').slice(0, 180) || 'arquivo';
}

/**
 * Processa arquivos enviados pela interface (XML de NF-e e planilhas .xlsx),
 * deduplica contra a pasta e contra importações anteriores e persiste somente
 * as notas novas.
 */
export async function importUploadedFiles(files, { sourceInvoices = [], importDir }) {
  const errors = [];
  const warnings = [];
  const candidates = [];
  let parsedFiles = 0;

  for (const file of files) {
    const filename = cleanFilename(file.originalname);
    const extension = fileExtension(filename);
    try {
      if (extension === '.xml') {
        candidates.push(parseNfeXml(file.buffer, filename));
        parsedFiles += 1;
      } else if (extension === '.xlsx') {
        const result = await parseExcelBuffer(file.buffer, filename);
        candidates.push(...result.invoices);
        errors.push(...result.errors);
        warnings.push(...result.warnings);
        parsedFiles += 1;
      } else {
        errors.push({ file: filename, row: 0, message: 'Formato não suportado. Envie arquivos .xml ou .xlsx.' });
      }
    } catch (error) {
      errors.push({ file: filename, row: 0, message: error.message || 'Falha ao ler o arquivo.' });
    }
  }

  const currentImported = await loadImportedInvoices(importDir);
  const existing = new Set(sourceInvoices.map((invoice) => invoice.chave));
  for (const invoice of currentImported) existing.add(invoice.chave);

  const newInvoices = [];
  let duplicates = 0;
  for (const invoice of candidates) {
    if (!invoice?.chave || existing.has(invoice.chave)) {
      duplicates += 1;
      continue;
    }
    existing.add(invoice.chave);
    newInvoices.push(invoice);
  }

  if (newInvoices.length > 0) {
    await saveImportedInvoices(importDir, [...currentImported, ...newInvoices]);
  }

  return {
    files: files.length,
    parsedFiles,
    importedInvoices: newInvoices.length,
    importedItems: newInvoices.reduce((sum, invoice) => sum + invoice.itens.length, 0),
    duplicates,
    storedInvoices: currentImported.length + newInvoices.length,
    errors: errors.slice(0, MAX_ERRORS),
    errorsTruncated: errors.length > MAX_ERRORS,
    warnings: warnings.slice(0, MAX_WARNINGS),
    warningsTruncated: warnings.length > MAX_WARNINGS,
  };
}
