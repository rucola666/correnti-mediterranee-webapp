// I tre campi su dove sta e da dove viene un oggetto: usati da Registra e dalla scheda in Archivio.
import { t } from '/comune.js';

export const CAMPI_LUOGO = ['luogo_rinvenimento', 'luogo_conservazione', 'cultura'];

/** Da dove viene il valore; una "provenienza" del catalogo non è per forza un rinvenimento, e si dice. */
export const origineLuogo = (v) => (!v?.valore || !v.origine ? ''
  : v.origine === 'catalogo' && v.ruolo === 'provenienza' ? t('registra.origine_provenienza') : t(`registra.origine.${v.origine}`));
