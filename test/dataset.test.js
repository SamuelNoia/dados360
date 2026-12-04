import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadDataset } from '../src/dataset.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(__dirname, 'fixtures', 'nfe-exemplo.xml');

test('loadDataset lê a pasta e expõe metadados', async () => {
  const dataset = await loadDataset(path.join(__dirname, 'fixtures'));
  assert.equal(dataset.meta.files, 1);
  assert.equal(dataset.meta.invoices, 1);
  assert.equal(dataset.meta.items, 2);
  assert.equal(dataset.meta.errors.length, 0);
  assert.equal(dataset.invoices[0].numero, '123');
});

test('loadDataset ignora XML inválido sem interromper os válidos', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'dados360-'));
  try {
    await fs.copyFile(fixture, path.join(directory, 'valido.xml'));
    await fs.writeFile(path.join(directory, 'invalido.xml'), '<xml>sem nfe</xml>');
    await fs.writeFile(path.join(directory, 'ignorar.txt'), 'não é xml');
    const dataset = await loadDataset(directory);
    assert.equal(dataset.meta.files, 2);
    assert.equal(dataset.meta.invoices, 1);
    assert.equal(dataset.meta.errors.length, 1);
    assert.match(dataset.meta.errors[0].file, /invalido\.xml$/);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('loadDataset lida com pasta inexistente', async () => {
  const dataset = await loadDataset(path.join(os.tmpdir(), 'dados360-pasta-que-nao-existe'));
  assert.equal(dataset.invoices.length, 0);
  assert.equal(dataset.meta.errors.length, 1);
});
