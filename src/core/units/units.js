/**
 * Unités de mesure.
 *
 * Règle d'or du projet : toutes les longueurs du modèle sont stockées en
 * millimètres. Les conversions n'ont lieu qu'à l'affichage (et, plus tard, à
 * la saisie). On évite ainsi l'accumulation d'erreurs d'arrondi lors des
 * changements d'unité.
 */

export const MM_PER_INCH = 25.4; // valeur exacte par définition
export const MM_PER_FOOT = MM_PER_INCH * 12;

/** Systèmes d'unités d'affichage disponibles. */
export const UnitSystem = Object.freeze({
  METRIC: 'metric',
  IMPERIAL: 'imperial',
});

/** Plus petite fraction de pouce affichée (1/8 po, usuel en ventilation). */
const INCH_DENOMINATOR = 8;

function gcd(a, b) {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * Formate un nombre de pouces (positif) avec fraction réduite : 6 1/2".
 * @param {number} eighths nombre entier de huitièmes de pouce
 */
function formatInchesFromEighths(eighths) {
  const whole = Math.floor(eighths / INCH_DENOMINATOR);
  const rest = eighths % INCH_DENOMINATOR;
  if (rest === 0) return `${whole}"`;
  const divisor = gcd(rest, INCH_DENOMINATOR);
  const fraction = `${rest / divisor}/${INCH_DENOMINATOR / divisor}`;
  return whole === 0 ? `${fraction}"` : `${whole} ${fraction}"`;
}

/**
 * Formate une longueur architecturale (positions, longueurs de murs).
 * - métrique : « 1250 mm »
 * - impérial : « 12'-6 1/2" » (arrondi au 1/8 po le plus proche)
 *
 * @param {number} mm longueur en millimètres (peut être négative)
 * @param {string} system UnitSystem.METRIC ou UnitSystem.IMPERIAL
 * @returns {string}
 */
export function formatLength(mm, system) {
  if (system === UnitSystem.METRIC) {
    const rounded = Math.round(mm);
    return `${rounded === 0 ? 0 : rounded} mm`; // évite « -0 mm »
  }

  const totalEighths = Math.round((Math.abs(mm) / MM_PER_INCH) * INCH_DENOMINATOR);
  const sign = mm < 0 && totalEighths > 0 ? '-' : '';
  const eighthsPerFoot = 12 * INCH_DENOMINATOR;
  const feet = Math.floor(totalEighths / eighthsPerFoot);
  const inches = formatInchesFromEighths(totalEighths % eighthsPerFoot);
  return feet === 0 ? `${sign}${inches}` : `${sign}${feet}'-${inches}`;
}
