// Carica i motori ORIGINALI dal playground (docs/threshold-playground.html), senza DOM,
// per confrontarli pixel per pixel con shared/tassonomie/motori.js.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../docs/threshold-playground.html', import.meta.url)), 'utf8');
const inizio = html.indexOf('/* ---------- image maths');
const fine = html.indexOf('/* ---------- images ----------');
if (inizio < 0 || fine < 0) throw new Error('Struttura del playground cambiata');
let codice = html.slice(inizio, fine)
  .replace("$('#chan').value", '__opz.canale')
  .replace("+$('#pblur').value", '__opz.preSfocatura')
  .replace("hex($('#ink').value)", 'hex(__opz.inchiostro)')
  .replace("hex($('#paper').value)", 'hex(__opz.carta)');
class ImageData { constructor(w, h) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); } }

export function caricaPlayground() {
  const f = new Function('__opz', 'ImageData', 'document', `const P=(k,l,min,max,step,v)=>({k,l,min,max,step,v});\n${codice}; return { E, makeCtx, paint };`);
  const opz = { canale: 'l', preSfocatura: 0, inchiostro: '#111111', carta: '#ffffff' };
  return { opz, ...f(opz, ImageData, {}) };
}
