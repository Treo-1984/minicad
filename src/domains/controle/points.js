/**
 * Liste des points de contrôle : ce que chaque bloc demande au système de
 * gestion du bâtiment (entrées et sorties du contrôleur).
 *
 *   EA : entrée analogique    SA : sortie analogique
 *   EN : entrée numérique     SN : sortie numérique
 *
 * Sert à estimer le nombre de points (et donc la taille des contrôleurs)
 * dès le plan. Fonctions pures.
 */

import { CtrlType, DAMPER_KINDS, SENSOR_KINDS } from './devices.js';

export const PointKind = Object.freeze({ AI: 'EA', AO: 'SA', DI: 'EN', DO: 'SN' });

/**
 * Points d'un bloc.
 * @returns {{ kind: string, description: string }[]}
 */
export function devicePoints(e) {
  const p = (kind, description) => ({ kind, description });
  switch (e.type) {
    case CtrlType.SENSOR:
      return e.kind === 'occupancy'
        ? [p(PointKind.DI, 'Occupation')]
        : [p(PointKind.AI, SENSOR_KINDS[e.kind]?.label ?? 'Mesure')];
    case CtrlType.THERMOSTAT:
      return [p(PointKind.AI, 'Température ambiante'), p(PointKind.AI, 'Ajustement de consigne')];
    case CtrlType.VAV: {
      const points = [p(PointKind.AI, 'Débit d’air'), p(PointKind.AO, 'Commande du volet')];
      if (e.reheat === 'electric') points.push(p(PointKind.DO, 'Réchauffage électrique'));
      if (e.reheat === 'hydronic') points.push(p(PointKind.AO, 'Vanne de réchauffage'));
      if (e.reheat !== 'none') points.push(p(PointKind.AI, 'Température de soufflage'));
      return points;
    }
    case CtrlType.DAMPER:
      if (e.kind === 'motorized') {
        return [p(PointKind.DO, 'Commande ouvert/fermé'), p(PointKind.DI, 'Fin de course')];
      }
      if (e.kind === 'fire') return [p(PointKind.DI, 'État du volet coupe-feu')];
      return [];
    default:
      return [];
  }
}

const KIND_ORDER = [PointKind.AI, PointKind.AO, PointKind.DI, PointKind.DO];

/** Description courte d'un bloc, pour la liste. */
export function deviceLabel(e) {
  switch (e.type) {
    case CtrlType.SENSOR:
      return `Sonde – ${SENSOR_KINDS[e.kind]?.label ?? e.kind}`;
    case CtrlType.THERMOSTAT:
      return 'Thermostat';
    case CtrlType.VAV:
      return 'Boîte à volume variable';
    case CtrlType.DAMPER:
      return `Volet – ${DAMPER_KINDS[e.kind]?.label ?? e.kind}`;
    case CtrlType.CONTROLLER:
      return 'Contrôleur';
    default:
      return e.type;
  }
}

/** Ordre naturel des étiquettes : VAV-2 avant VAV-10. */
const compareTags = (a, b) => a.localeCompare(b, 'fr', { numeric: true });

/**
 * Liste des points du plan, triée par étiquette, et totaux par sorte.
 * @returns {{
 *   rows: { tag: string, device: string, kind: string, description: string }[],
 *   totals: Record<string, number>,
 * }}
 */
export function pointsList(doc) {
  const rows = [];
  const devices = doc.elements.filter((e) => typeof e.tag === 'string');
  devices.sort((a, b) => compareTags(a.tag, b.tag));
  for (const e of devices) {
    for (const point of devicePoints(e)) {
      rows.push({ tag: e.tag, device: deviceLabel(e), ...point });
    }
  }
  const totals = Object.fromEntries(KIND_ORDER.map((k) => [k, 0]));
  for (const row of rows) totals[row.kind] += 1;
  return { rows, totals };
}

/** Échappe un champ CSV (séparateur « ; », usuel dans Excel en français). */
function csvField(value) {
  const s = String(value);
  return /[";\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Liste des points au format CSV (séparateur « ; »). */
export function pointsListCsv(doc) {
  const { rows, totals } = pointsList(doc);
  const lines = [['Étiquette', 'Équipement', 'Type', 'Description']];
  for (const r of rows) lines.push([r.tag, r.device, r.kind, r.description]);
  lines.push([]);
  for (const kind of KIND_ORDER) lines.push(['Total', '', kind, totals[kind]]);
  return lines.map((line) => line.map(csvField).join(';')).join('\n');
}
