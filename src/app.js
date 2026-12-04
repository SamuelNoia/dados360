import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { buildCsv, buildDashboard, buildInvoiceList, normalizeFilters } from './analytics.js';
import { buildTemplateBuffer } from './excel.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '..', 'public');

const APP_VERSION = '1.4.0';
const MAX_IMPORT_FILES = 1_000;
const MAX_IMPORT_BYTES = 250 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: MAX_IMPORT_FILES,
    fields: 10,
  },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (extension !== '.xml' && extension !== '.xlsx') {
      const error = new Error('Envie somente arquivos .xml (NF-e) ou .xlsx (modelo Excel).');
      error.statusCode = 400;
      callback(error);
      return;
    }
    callback(null, true);
  },
});

let templatePromise = null;
function getTemplate() {
  templatePromise ??= buildTemplateBuffer();
  return templatePromise;
}

function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  );
  next();
}

export function createApp({ getDataset, reload, importData, clearImports }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '32kb' }));

  app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    const dataset = getDataset();
    res.json({
      status: 'ok',
      version: APP_VERSION,
      dataset: {
        invoices: dataset.meta.invoices,
        items: dataset.meta.items,
        imported: dataset.meta.imported ?? 0,
        loadedAt: dataset.meta.loadedAt,
        errorCount: dataset.meta.errors.length,
      },
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  app.get('/api/dashboard', (req, res, next) => {
    try {
      res.json(buildDashboard(getDataset(), req.query));
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/invoices', (req, res, next) => {
    try {
      res.json(buildInvoiceList(getDataset(), req.query));
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/invoices/:chave', (req, res) => {
    const invoice = getDataset().invoices.find((entry) => entry.chave === req.params.chave);
    if (!invoice) {
      return res.status(404).json({ error: 'Nota fiscal não encontrada.' });
    }
    return res.json({ invoice });
  });

  app.get('/api/groups', (req, res, next) => {
    try {
      const dashboard = buildDashboard(getDataset(), req.query);
      res.json({
        filters: dashboard.filters,
        groups: dashboard.groups,
        meta: dashboard.meta,
        total: dashboard.kpis.valor,
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/template.xlsx', async (_req, res, next) => {
    try {
      const buffer = await getTemplate();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="dados360-modelo-importacao.xlsx"');
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/import', (req, res, next) => {
    if (!importData) return res.status(501).json({ error: 'Importação não disponível.' });
    const declaredLength = Number(req.headers['content-length']);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_IMPORT_BYTES) {
      return res.status(413).json({ error: 'O envio excede o limite total de 250 MB.' });
    }
    upload.array('files', MAX_IMPORT_FILES)(req, res, (error) => {
      if (error) return next(error);
      const files = req.files ?? [];
      if (files.length === 0) {
        return res.status(400).json({ error: 'Selecione ao menos um arquivo .xml ou .xlsx.' });
      }
      const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
      if (totalBytes > MAX_IMPORT_BYTES) {
        return res.status(413).json({ error: 'O envio excede o limite total de 250 MB.' });
      }
      importData(files)
        .then((result) => {
          res.json({
            status: 'ok',
            ...result,
            dataset: getDataset().meta,
          });
        })
        .catch(next);
      return undefined;
    });
  });

  app.delete('/api/import', async (req, res, next) => {
    if (!clearImports) return res.status(501).json({ error: 'Exclusão não disponível.' });
    if (req.body?.confirm !== 'EXCLUIR') {
      return res.status(400).json({ error: 'Confirmação inválida. Digite EXCLUIR para remover os dados importados.' });
    }
    try {
      const result = await clearImports();
      return res.json({ status: 'ok', ...result });
    } catch (error) {
      return next(error);
    }
  });

  app.get('/api/export.csv', (req, res, next) => {
    try {
      const { csv, filename, count } = buildCsv(getDataset(), req.query);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Dados360-Rows', String(count));
      res.send(csv);
    } catch (error) {
      next(error);
    }
  });

  let reloading = null;
  app.post('/api/reload', async (_req, res, next) => {
    try {
      if (!reload) return res.status(501).json({ error: 'Recarga não disponível.' });
      reloading ??= reload().finally(() => {
        reloading = null;
      });
      const dataset = await reloading;
      res.json({ status: 'ok', dataset: dataset.meta });
    } catch (error) {
      next(error);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint não encontrado.' });
  });

  app.use(express.static(publicDir, {
    extensions: ['html'],
    etag: true,
    maxAge: 0,
    setHeaders: (res, filePath) => {
      if (/\.(?:html|js|css)$/i.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }));

  app.get('/', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof multer.MulterError) {
      const messages = {
        LIMIT_FILE_SIZE: 'Cada arquivo deve ter no máximo 20 MB.',
        LIMIT_FILE_COUNT: 'Envie no máximo 1.000 arquivos por vez.',
        LIMIT_UNEXPECTED_FILE: 'Campo de upload inválido.',
      };
      const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(status).json({ error: messages[error.code] ?? 'Falha no upload dos arquivos.' });
    }
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error('[dados360]', error);
    return res.status(500).json({ error: 'Erro interno ao processar a solicitação.' });
  });

  return app;
}

export { normalizeFilters };
