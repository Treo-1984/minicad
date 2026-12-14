/**
 * Domaine Architecture : enregistre ses types d'éléments et son onglet.
 * Importer ce module suffit à rendre le domaine disponible.
 */

import { registerElementType } from '../../core/model/elementTypes.js';
import { registerDomain } from '../../core/tools/registry.js';
import { architectureElementTypes } from './elements.js';
import { architectureTools } from './tools.js';

architectureElementTypes.forEach(registerElementType);

registerDomain({
  id: 'architecture',
  label: 'Architecture',
  tools: architectureTools,
});
