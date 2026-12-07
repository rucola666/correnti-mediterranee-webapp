// Esporta il sito (tappa 7, cap. 7 §3): elenca chi è pronto e chi no (con il motivo e il link per
// completarlo), chiede conferma per le fonti con termini propri, poi genera la cartella del sito.

import { intestazione, t, $, el, api } from '/comune.js';

await intestazione();
const pagina = $('#pagina');

async function mostra(esito = null) {
  const c = await api('GET', '/esporta-sito');
  const confermati = new Set();
  const voce = (o, ...dopo) => el('li', {}, el('span', { class: 't-dato' }, o.codice), el('span', { class: 't-testo' }, o.titolo), ...dopo);
  const completa = (o) => el('a', { href: `/registra/?uid=${o.uid}` }, t('esporta.completa'));
  const errore = el('p', { class: 't-didascalia messaggio-campo', role: 'alert' });
  const vai = el('button', { type: 'button', class: 'primario' }, t('esporta.esporta'));
  vai.addEventListener('click', async () => {
    vai.disabled = true; errore.textContent = '';
    try { mostra(await api('POST', '/esporta-sito', { conferma_termini: [...confermati] })); }
    catch (e) { errore.textContent = `⚠ ${e.message}`; vai.disabled = false; }
  });

  pagina.replaceChildren(...[
    el('div', { class: 'intro' }, el('h1', { class: 't-titolo' }, t('esporta.titolo')), el('p', { class: 't-didascalia' }, t('esporta.intro'))),
    esito ? el('section', { class: 'esito-sito pannello', role: 'status' },
      el('h2', { class: 't-sottotitolo' }, `${t('esporta.fatto')}: ${esito.pubblicati.length} ${t(esito.pubblicati.length === 1 ? 'esporta.pubblicati_1' : 'esporta.pubblicati')}`),
      el('p', { class: 't-didascalia' }, `${t('esporta.dove')}: `, el('span', { class: 't-dato' }, esito.dest)),
      el('p', { class: 't-didascalia' }, t('esporta.github')),
      el('div', { class: 'azioni-sito' }, el('a', { class: 'pulsante primario', href: '/sito-anteprima/', target: '_blank' }, t('esporta.apri')))) : null,
    el('section', { class: 'sezione-sito' },
      el('h2', { class: 't-sottotitolo' }, `${t('esporta.esclusi')} (${c.esclusi.length})`),
      c.esclusi.length ? el('p', { class: 't-didascalia' }, t('esporta.esclusi_aiuto')) : null,
      c.esclusi.length ? el('ul', { class: 'elenco-sito' }, c.esclusi.map((o) => voce(o,
        el('span', { class: 't-didascalia' }, `⚠ ${o.motivi.map((m) => t(`esporta.motivi.${m}`)).join(', ')}`), completa(o))))
        : el('p', { class: 't-didascalia' }, t('esporta.nessuno'))),
    c.termini.length ? el('section', { class: 'sezione-sito' },
      el('h2', { class: 't-sottotitolo' }, `${t('esporta.termini')} (${c.termini.length})`),
      el('p', { class: 't-didascalia' }, t('esporta.termini_aiuto')),
      el('ul', { class: 'elenco-sito' }, c.termini.map((o) => {
        const s = el('input', { type: 'checkbox' });
        s.addEventListener('change', () => (s.checked ? confermati.add(o.uid) : confermati.delete(o.uid)));
        return voce(o, el('span', { class: 't-didascalia' }, o.fonte ?? ''), el('label', { class: 't-didascalia' }, s, ' ', t('esporta.termini_conferma')));
      }))) : null,
    el('section', { class: 'sezione-sito' },
      el('h2', { class: 't-sottotitolo' }, `${t('esporta.pronti')} (${c.pronti.length})`),
      c.pronti.length ? el('ul', { class: 'elenco-sito' }, c.pronti.map((o) => voce(o))) : el('p', { class: 't-didascalia' }, t('esporta.nessuno'))),
    errore,
    el('div', { class: 'azioni-sito' }, vai)].filter(Boolean));
}

try { await mostra(); } catch (e) { pagina.replaceChildren(el('p', { class: 'avviso t-testo', role: 'alert' }, `⚠ ${e.message}`)); }
