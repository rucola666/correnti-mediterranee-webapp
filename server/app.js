// Applicazione Express: API su archivio/ + file statici della webapp (cap. 1, C1).
import express from 'express';
import path from 'node:path';
import { appendFile } from 'node:fs/promises';
import sharp from 'sharp';
import { RADICE_REPO, APP_ID, preparaArchivio, leggiImpostazioni, aggiornaImpostazioni, percorsiArchivio } from './archivio.js';
import { leggiJson, dentro, errore } from './fs-sicuro.js';
import { siglaArchivista } from '../shared/schema/codice.js';
import { unisciCandidato, zipOggetto, zipArchivio, riceviZip } from './unione.js';
import { controlloSito, costruisciSito, zipSito } from './sito.js';
import { indiceArchivio, elencaViste, salvaVista, eliminaVista } from './indice.js';
import { creaCandidato, scriviFileCandidato, elencaCandidati, analizzaCandidato, cartellaCandidato } from './candidati.js';
import {
  registraCandidato, ordinaVarianti, usoCampo, cancellaCampo, leggiOggetto, elencaOggetti, aggiornaNativi, leggiGps, trovaCartella,
  riceviFileTassonomia, salvaRicetta, aggiornaAggiunti, concludi, percorsoFile, anteprimaOriginale, creaRitaglio,
  aggiungiImmagine, togliImmagine, impostaPrincipale, impostaInquadratura, miniaturaImmagine, eliminaOggetto,
} from './oggetti.js';

export { APP_ID };

export async function creaApp({ archivio = path.join(RADICE_REPO, 'archivio') } = {}) {
  await preparaArchivio(archivio);
  const app = express();
  app.disable('x-powered-by');
  // i caricamenti di file arrivano grezzi: un candidato.json non va interpretato come corpo JSON
  const json = express.json({ limit: '5mb' });
  const eCaricamento = (req) => (req.method === 'PUT' && /\/file(\/|$)/.test(req.path)) || req.path === '/api/candidati/zip';
  app.use((req, res, next) => (eCaricamento(req) ? next() : json(req, res, next)));
  const binario = express.raw({ type: () => true, limit: '600mb' });

  // ---------- API ----------
  const api = express.Router();
  api.get('/info', (_req, res) => res.json({ app: APP_ID }));
  api.get('/impostazioni', async (_req, res) => res.json(await leggiImpostazioni(archivio)));
  api.put('/impostazioni', async (req, res) => res.json(await aggiornaImpostazioni(archivio, req.body ?? {})));
  api.get('/sigla', (req, res) => res.json({ sigla: siglaArchivista(String(req.query.nome ?? '')) }));
  api.get('/campi/:campo/uso', async (req, res) => res.json(await usoCampo(archivio, req.params.campo)));
  api.delete('/campi/:campo', async (req, res) => res.json(await cancellaCampo(archivio, req.params.campo)));
  api.get('/campi', async (_req, res) => res.json(await leggiJson(percorsiArchivio(archivio).campi)));
  api.get('/provenienze', async (_req, res) => res.json(await leggiJson(path.join(RADICE_REPO, 'shared/schema/provenienze.json'))));

  // candidati (cap. 2 §1, §4)
  api.get('/candidati', async (_req, res) => res.json(await elencaCandidati(archivio)));
  api.post('/candidati', async (req, res) => res.json({ id: await creaCandidato(archivio, req.body?.nome) }));
  api.get('/candidati/analisi', async (req, res) => {
    const a = await analizzaCandidato(archivio, String(req.query.id ?? ''));
    if (!a) throw errore(404, 'Nella cartella non ci sono immagini');
    res.json(a);
  });
  api.put('/candidati/file', binario, async (req, res) => {
    await scriviFileCandidato(archivio, String(req.query.id ?? ''), String(req.query.percorso ?? ''), req.body);
    res.json({ ok: true });
  });
  // miniatura di un'immagine candidata (passo a: le immagini si scelgono prima della registrazione)
  api.get('/candidati/miniatura', async (req, res) => {
    const f = dentro(cartellaCandidato(archivio, String(req.query.id ?? '')), String(req.query.file ?? ''));
    try {
      const buf = await sharp(f).rotate().resize({ width: 360, height: 360, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
      res.type('image/jpeg').send(buf);
    } catch { throw errore(422, 'Questo file non si apre: sostituiscilo o rimuovilo'); }
  });

  // oggetti
  api.get('/oggetti/:uid/originale', async (req, res) => {
    res.type('jpeg').set('Cache-Control', 'no-store').send(await anteprimaOriginale(archivio, req.params.uid, String(req.query.img ?? '')));
  });
  // raccolta dati: le immagini si aggiungono e si tolgono durante tutta la registrazione
  api.put('/oggetti/:uid/immagini/file', binario, async (req, res) => res.json(await aggiungiImmagine(archivio, req.params.uid, String(req.query.nome ?? ''), req.body)));
  api.delete('/oggetti/:uid/immagini/:img', async (req, res) => res.json(await togliImmagine(archivio, req.params.uid, req.params.img)));
  api.put('/oggetti/:uid/immagini/:img/principale', async (req, res) => res.json(await impostaPrincipale(archivio, req.params.uid, req.params.img)));
  api.put('/oggetti/:uid/immagini/:img/inquadratura', async (req, res) => res.json(await impostaInquadratura(archivio, req.params.uid, req.params.img, req.body?.rettangolo ?? null)));
  api.get('/oggetti/:uid/immagini/:img/miniatura', async (req, res) => {
    res.type('jpeg').set('Cache-Control', 'no-store').send(await miniaturaImmagine(archivio, req.params.uid, req.params.img));
  });
  api.post('/oggetti/:uid/ritagli', async (req, res) => res.json(await creaRitaglio(archivio, req.params.uid, req.body ?? {})));
  api.post('/unisci', async (req, res) => res.json(await unisciCandidato(archivio, req.body ?? {})));
  api.get('/oggetti/:uid/zip', async (req, res) => {
    const z = await zipOggetto(archivio, req.params.uid);
    res.type('application/zip').attachment(z.nome).send(Buffer.from(z.dati));
  });
  // tutto l'archivio in uno zip: una cartella per oggetto registrato
  api.get('/archivio/zip', async (_req, res) => {
    res.type('application/zip').attachment(`archivio-correnti-${new Date().toISOString().slice(0, 10)}.zip`);
    await zipArchivio(archivio, (pezzo) => res.write(Buffer.from(pezzo)));
    res.end();
  });
  api.post('/candidati/zip', binario, async (req, res) => res.json(await riceviZip(archivio, String(req.query.nome ?? 'cartella.zip'), req.body, creaCandidato)));
  api.get('/indice', async (_req, res) => res.json(await indiceArchivio(archivio)));
  api.get('/viste', async (_req, res) => res.json(await elencaViste(archivio)));
  api.post('/viste', async (req, res) => res.json(await salvaVista(archivio, req.body ?? {})));
  api.delete('/viste/:nome', async (req, res) => res.json(await eliminaVista(archivio, req.params.nome)));
  api.get('/oggetti', async (_req, res) => res.json(await elencaOggetti(archivio)));
  api.post('/oggetti', async (req, res) => res.json(await registraCandidato(archivio, req.body ?? {})));
  api.get('/oggetti/:uid', async (req, res) => res.json(await leggiOggetto(archivio, req.params.uid)));
  // un record si può eliminare anche dopo la registrazione: la cartella va in archivio/eliminati/
  api.delete('/oggetti/:uid', async (req, res) => res.json(await eliminaOggetto(archivio, req.params.uid)));
  api.get('/oggetti/:uid/gps', async (req, res) => {
    const dir = await trovaCartella(archivio, req.params.uid);
    res.json(await leggiGps(dir, await leggiJson(path.join(dir, 'oggetto.json'))));
  });
  api.patch('/oggetti/:uid/nativi', async (req, res) => res.json(await aggiornaNativi(archivio, req.params.uid, req.body ?? {})));
  api.put('/oggetti/:uid/aggiunti', async (req, res) => res.json(await aggiornaAggiunti(archivio, req.params.uid, req.body ?? {})));
  api.put('/oggetti/:uid/tassonomie/:img/file/:nome', binario, async (req, res) =>
    res.json(await riceviFileTassonomia(archivio, req.params.uid, req.params.img, req.params.nome, req.body)));
  api.put('/oggetti/:uid/tassonomie/:img/varianti/:q', async (req, res) => res.json(await ordinaVarianti(archivio, req.params.uid, req.params.img, req.params.q, req.body?.ordine)));
  api.put('/oggetti/:uid/tassonomie/:img', async (req, res) => res.json(await salvaRicetta(archivio, req.params.uid, req.params.img, req.body)));
  api.post('/oggetti/:uid/concludi', async (req, res) => res.json(await concludi(archivio, req.params.uid)));

  // sito statico (tappa 7)
  api.get('/esporta-sito', async (_req, res) => res.json(await controlloSito(archivio)));
  // il sito esportato in uno zip da caricare su GitHub Pages
  api.get('/esporta-sito/zip', async (_req, res) => {
    res.type('application/zip').attachment(`sito-correnti-mediterranee-${new Date().toISOString().slice(0, 10)}.zip`);
    await zipSito(archivio, (pezzo) => res.write(Buffer.from(pezzo)));
    res.end();
  });
  api.post('/esporta-sito', async (req, res) => {
    const r = await costruisciSito(archivio, { confermaTermini: req.body?.conferma_termini ?? [] });
    res.json({ ...r, dest: path.resolve(r.dest) });
  });

  api.use((_req, res) => res.status(404).json({ errore: 'Richiesta sconosciuta' }));
  app.use('/api', api);

  // file di un oggetto: tassonomie, web/ e master (gli originali restano fuori, D9)
  app.get('/file/:uid/*rel', async (req, res) => {
    const rel = [].concat(req.params.rel).join('/');
    res.sendFile(await percorsoFile(archivio, req.params.uid, rel), { dotfiles: 'deny', headers: { 'Cache-Control': 'no-cache' } });
  });

  // ---------- file statici (tutto locale, niente CDN) ----------
  const statico = (dir) => express.static(path.join(RADICE_REPO, dir), { fallthrough: true, index: 'index.html' });
  app.use('/shared', statico('shared'));
  app.use('/vendor/zod', statico('node_modules/zod'));
  app.use('/vendor/pdf-lib', statico('node_modules/pdf-lib/dist'));
  app.use('/vendor/fontkit', statico('node_modules/@pdf-lib/fontkit/dist'));
  app.use('/vendor/pdfjs', statico('node_modules/pdfjs-dist/build'));
  app.use('/vendor/fflate', statico('node_modules/fflate'));
  app.use('/docs', statico('docs'));
  // anteprima del sito esportato, così com'è (percorsi relativi: funziona anche da una sottocartella)
  app.use('/sito-anteprima', express.static(path.join(archivio, 'sito'), { index: 'index.html', dotfiles: 'ignore', setHeaders: (r) => r.set('Cache-Control', 'no-cache') }));
  app.use('/', statico('app'));

  // ---------- errori in italiano semplice ----------
  app.use((err, req, res, _next) => {
    let status = err.status ?? err.statusCode ?? (err.name === 'ZodError' ? 400 : 500);
    if (err.type === 'entity.too.large') status = 413;
    if (status >= 500) {
      console.error(err);
      // registro degli errori nell'archivio, per poterli ritrovare dopo
      appendFile(path.join(archivio, 'errori.log'), `${new Date().toISOString()} ${req.method} ${req.originalUrl}\n${err.stack ?? err}\n\n`).catch(() => {});
    }
    const msg = status >= 500 ? `Qualcosa non ha funzionato sul server (${err.message ?? err}). Riprova.`
      : err.name === 'ZodError' ? `Dati non validi: ${err.issues?.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`
      : status === 413 ? 'File troppo grande' : err.message;
    res.status(status).json({ errore: msg });
  });
  return app;
}
