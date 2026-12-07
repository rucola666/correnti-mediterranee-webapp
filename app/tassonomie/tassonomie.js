// Laboratorio tassonomie: prova dei motori su un'immagine qualsiasi, con salvataggio in una cartella.
import { intestazione, t, $ } from '/comune.js';
import { creaEditor } from '/tassonomie/editor.js';
import { ricette as schemaRicette } from '/shared/schema/schema.js';

const FORMATI = ['image/jpeg', 'image/png', 'image/webp'];
await intestazione();

let nomeFile = 'immagine', salvaIn = null;
const editor = await creaEditor($('#editor'), { onCambio: mostraRicetta });

function mostraRicetta(r) {
  const esito = schemaRicette.safeParse(r);
  $('#ricetta').textContent = JSON.stringify(r, null, 2) + (esito.success ? '' : `\n\n⚠ ${esito.error.issues.map((i) => i.message).join('; ')}`);
}

function erroreFile(msg) {
  const p = $('#errore-file');
  p.hidden = !msg;
  p.textContent = msg ? `⚠ ${msg}` : '';
}

async function carica(file) {
  erroreFile(null);
  if (!FORMATI.includes(file.type)) return erroreFile(t('tassonomie.formato_non_valido'));
  let bitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { return erroreFile(t('tassonomie.non_si_apre')); }
  nomeFile = file.name.replace(/\.\w+$/, '');
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  editor.ricetta().sorgente_sha256 = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  editor.ricetta().master = undefined;
  await editor.carica(bitmap);
  $('#lavoro').hidden = false;
  $('#rilascio').classList.add('compatta');
}

$('#file').addEventListener('change', (e) => e.target.files[0] && carica(e.target.files[0]));
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('trascina'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('trascina'); });
addEventListener('drop', (e) => {
  e.preventDefault(); document.body.classList.remove('trascina');
  const f = [...e.dataTransfer.files][0];
  if (f) carica(f);
});

$('#salva').addEventListener('click', async () => {
  // la cartella va scelta subito, dentro il clic (requisito del browser)
  salvaIn = null;
  if ('showDirectoryPicker' in window) {
    try { salvaIn = await showDirectoryPicker({ id: 'tassonomie', mode: 'readwrite', startIn: 'pictures' }); }
    catch { $('#stato-salva').textContent = t('tassonomie.annullato'); return; }
  }
  $('#salva').disabled = true;
  $('#avanzamento').hidden = false; $('#avanzamento').value = 0;
  $('#stato-salva').textContent = `${t('tassonomie.calcolo')}…`;
  const ricetta = editor.ricetta();
  ricetta.creato_il = new Date().toISOString();
  try {
    const { file } = await editor.pieno((v) => ($('#avanzamento').value = v));
    const tutti = { ...file, 'ricette.json': new Blob([JSON.stringify(ricetta, null, 2) + '\n'], { type: 'application/json' }) };
    if (salvaIn) {
      const sotto = await salvaIn.getDirectoryHandle(nomeFile, { create: true });
      for (const [nome, blob] of Object.entries(tutti)) {
        const w = await (await sotto.getFileHandle(nome, { create: true })).createWritable();
        await w.write(blob); await w.close();
      }
      $('#stato-salva').textContent = `${t('tassonomie.salvato')}: ${salvaIn.name}/${nomeFile}/ (${Object.keys(tutti).length} file)`;
    } else {
      for (const [nome, blob] of Object.entries(tutti)) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = `${nomeFile}_${nome}`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      $('#stato-salva').textContent = t('tassonomie.salvato');
    }
  } catch (e) {
    $('#stato-salva').textContent = `⚠ ${e.message}`;
  } finally {
    $('#salva').disabled = false;
    $('#avanzamento').hidden = true;
  }
});
