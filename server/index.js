// Avvio del server locale: ascolta SOLO su 127.0.0.1, porta 5173 o la prima libera dopo (A4).
import { creaApp } from './app.js';
import { apriBrowser } from './apri-browser.js';

const HOST = '127.0.0.1';
const PORTA_BASE = Number(process.env.PORT) || 5173;

const app = await creaApp({ archivio: process.env.CM_ARCHIVIO || undefined });

function ascolta(porta, tentativi = 20) {
  const server = app.listen(porta, HOST);
  server.once('listening', () => {
    const url = `http://localhost:${porta}`;
    if (porta !== PORTA_BASE) console.log(`La porta ${PORTA_BASE} era occupata: uso la ${porta}.`);
    console.log(`\nArchivio Correnti Mediterranee pronto su ${url}`);
    console.log('Per spegnerlo chiudi questa finestra (o premi Ctrl+C).\n');
    if (process.env.CM_APRI === '1') apriBrowser(url);
  });
  server.once('error', (e) => {
    if (e.code === 'EADDRINUSE' && tentativi > 0) ascolta(porta + 1, tentativi - 1);
    else { console.error('Impossibile avviare il server:', e.message); process.exit(1); }
  });
}
ascolta(PORTA_BASE);
