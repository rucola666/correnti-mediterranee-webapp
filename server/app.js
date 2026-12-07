// Applicazione Express: API su archivio/ + file statici della webapp (cap. 1, C1).
import express from 'express';
import path from 'node:path';
import { RADICE_REPO, preparaArchivio, leggiImpostazioni, aggiornaImpostazioni, percorsiArchivio } from './archivio.js';
import { leggiJson } from './fs-sicuro.js';
import { siglaArchivista } from '../shared/schema/codice.js';

const pkg = await leggiJson(path.join(RADICE_REPO, 'package.json'));
export const APP_ID = `correnti-archivio@${pkg.version}`;

export async function creaApp({ archivio = path.join(RADICE_REPO, 'archivio') } = {}) {
  await preparaArchivio(archivio);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '5mb' }));

  // ---------- API ----------
  const api = express.Router();
  api.get('/info', (_req, res) => res.json({ app: APP_ID }));
  api.get('/impostazioni', async (_req, res) => res.json(await leggiImpostazioni(archivio)));
  api.put('/impostazioni', async (req, res) => res.json(await aggiornaImpostazioni(archivio, req.body ?? {})));
  api.get('/sigla', (req, res) => res.json({ sigla: siglaArchivista(String(req.query.nome ?? '')) }));
  api.get('/campi', async (_req, res) => res.json(await leggiJson(percorsiArchivio(archivio).campi)));
  api.use((_req, res) => res.status(404).json({ errore: 'Richiesta sconosciuta' }));
  app.use('/api', api);

  // ---------- file statici (tutto locale, niente CDN) ----------
  const statico = (dir) => express.static(path.join(RADICE_REPO, dir), { fallthrough: true, index: 'index.html' });
  app.use('/shared', statico('shared'));
  app.use('/vendor/zod', statico('node_modules/zod'));
  app.use('/docs', statico('docs'));
  app.use('/', statico('app'));

  // ---------- errori in italiano semplice ----------
  app.use((err, _req, res, _next) => {
    const status = err.status ?? (err.name === 'ZodError' ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ errore: status >= 500 ? 'Qualcosa non ha funzionato sul server. Riprova.' : err.message });
  });
  return app;
}
