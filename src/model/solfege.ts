// Noms des notes selon la langue (solfège en français et en espagnol, lettres en anglais) ; sans dépendance lourde,
// pour servir aussi à la page de la télécommande.
import { lang } from '../i18n';

export const SOLF = { fr: ['Do', 'Do#', 'Ré', 'Ré#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'], es: ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'], en: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] };
export const isBlack = (p: number) => [1, 3, 6, 8, 10].includes(p % 12);
export const noteName = (p: number) => SOLF[lang()][p % 12] + (Math.floor(p / 12) - 1);
