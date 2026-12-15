/**
 * Types d'éléments du domaine Annotations, déclarés au noyau.
 *
 * Les annotations sont dessinées par-dessus tout le reste du plan (couche
 * 70) et passent devant à la sélection.
 */

import {
  AnnotType,
  isValidAnnotation,
  leaderDistance,
  notesDistance,
  textDistance,
} from './model.js';
import { renderLeader, renderNotes, renderText } from './render.js';

const ANNOTATION_LAYER = 70;

/** @type {import('../../core/model/elementTypes.js').ElementType[]} */
export const annotationElementTypes = [
  {
    type: AnnotType.TEXT,
    layer: ANNOTATION_LAYER,
    hitPriority: 2,
    isValid: isValidAnnotation[AnnotType.TEXT],
    distance: textDistance,
    render: renderText,
  },
  {
    type: AnnotType.LEADER,
    layer: ANNOTATION_LAYER,
    hitPriority: 2,
    isValid: isValidAnnotation[AnnotType.LEADER],
    distance: leaderDistance,
    render: renderLeader,
  },
  {
    type: AnnotType.NOTES,
    layer: ANNOTATION_LAYER,
    hitPriority: 2,
    isValid: isValidAnnotation[AnnotType.NOTES],
    distance: notesDistance,
    render: renderNotes,
  },
];
