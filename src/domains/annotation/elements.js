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
  noteRefDistance,
  notesDistance,
  notesResize,
  notesResizeHandle,
  textDistance,
} from './model.js';
import { renderLeader, renderNoteRef, renderNotes, renderText } from './render.js';
import { editAnnotation, editNoteRef, TEXT_SIZES } from './tools.js';

const ANNOTATION_LAYER = 70;

/** @type {import('../../core/model/elementTypes.js').ElementType[]} */
export const annotationElementTypes = [
  {
    type: AnnotType.TEXT,
    layer: ANNOTATION_LAYER,
    sizes: TEXT_SIZES, // hauteur réglable avec l'outil Sélection
    hitPriority: 2,
    isValid: isValidAnnotation[AnnotType.TEXT],
    distance: textDistance,
    render: renderText,
    edit: editAnnotation,
  },
  {
    type: AnnotType.LEADER,
    layer: ANNOTATION_LAYER,
    sizes: TEXT_SIZES, // hauteur réglable avec l'outil Sélection
    hitPriority: 2,
    isValid: isValidAnnotation[AnnotType.LEADER],
    distance: leaderDistance,
    render: renderLeader,
    edit: editAnnotation,
  },
  {
    type: AnnotType.NOTES,
    layer: ANNOTATION_LAYER,
    sizes: TEXT_SIZES, // hauteur réglable avec l'outil Sélection
    hitPriority: 2,
    isValid: isValidAnnotation[AnnotType.NOTES],
    distance: notesDistance,
    render: renderNotes,
    // Poignée sur le bord droit (outil Sélection) : rétrécir le cadre fait
    // passer les notes à la ligne.
    resizeHandle: notesResizeHandle,
    resize: notesResize,
    edit: editAnnotation,
  },
  {
    // Repère de note : dépend de son bloc de notes (supprimé avec lui).
    // Copié seul, il renvoie toujours au même bloc.
    type: AnnotType.NOTE_REF,
    layer: ANNOTATION_LAYER,
    sizes: TEXT_SIZES, // hauteur réglable avec l'outil Sélection
    hitPriority: 3, // passe devant le bloc de notes ou le texte qu'il recouvre
    hostField: 'notesId',
    hostType: AnnotType.NOTES,
    pasteKeepsHost: true,
    isValid: isValidAnnotation[AnnotType.NOTE_REF],
    distance: noteRefDistance,
    snapPoints: (e) => [e.at],
    render: renderNoteRef,
    edit: editNoteRef,
  },
];
