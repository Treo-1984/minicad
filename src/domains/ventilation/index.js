/**
 * Domaine Ventilation : enregistre ses types d'éléments et son onglet.
 * Importer ce module suffit à rendre le domaine disponible.
 */

import { registerElementType } from '../../core/model/elementTypes.js';
import { registerDomain } from '../../core/tools/registry.js';
import { ventilationElementTypes } from './elements.js';
import { ventilationTools } from './tools.js';

ventilationElementTypes.forEach(registerElementType);

registerDomain({
  id: 'ventilation',
  label: 'Ventilation',
  tools: ventilationTools,
});
