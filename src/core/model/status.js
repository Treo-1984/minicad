/**
 * Statut d'un élément (nouveau, existant, démantelé), commun aux domaines
 * Architecture, Ventilation et Contrôle.
 *
 * Le statut est montré par le type de trait : nouveau en trait plein,
 * existant en gris mince, démantelé en tirets. Le dessin pose une classe
 * CSS (status--existing…) ; la feuille de style choisit le trait.
 *
 * Un élément enregistré avant l'ajout du statut (architecture, contrôle)
 * n'en a pas : il est traité comme nouveau.
 *
 * @typedef {'new' | 'existing' | 'demolished'} Status
 */

export const STATUSES = {
  new: { label: 'Nouveau' },
  existing: { label: 'Existant' },
  demolished: { label: 'Démantelé' },
};

export const DEFAULT_STATUS = 'new';

export const isStatus = (v) => Object.hasOwn(STATUSES, v);

/** Statut facultatif : absent (anciens plans) ou valide. */
export const isOptionalStatus = (v) => v === undefined || isStatus(v);

/** Statut effectif d'un élément (nouveau s'il n'en a pas). */
export const statusOf = (e) => (isStatus(e?.status) ? e.status : DEFAULT_STATUS);

/** Classe CSS du statut d'un élément : status--new, status--existing… */
export const statusClass = (e) => `status--${statusOf(e)}`;

/** Option « Statut » du ruban, partagée par les outils des domaines. */
export const STATUS_OPTION = Object.freeze({
  kind: 'choice',
  id: 'status',
  label: 'Statut',
  choices: Object.entries(STATUSES).map(([value, s]) => ({ value, label: s.label })),
  default: DEFAULT_STATUS,
});
