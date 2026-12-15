/**
 * Domaine Annotations : texte libre, annotations fléchées et blocs de notes.
 * Importer ce module suffit à rendre le domaine disponible.
 */

import { registerElementType } from '../../core/model/elementTypes.js';
import { registerDomain } from '../../core/tools/registry.js';
import { annotationElementTypes } from './elements.js';
import { annotationTools } from './tools.js';

annotationElementTypes.forEach(registerElementType);

registerDomain({
  id: 'annotation',
  label: 'Annotations',
  tools: annotationTools,
});
