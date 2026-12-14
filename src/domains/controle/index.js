/**
 * Domaine Contrôle : enregistre ses types d'éléments et son onglet.
 * Importer ce module suffit à rendre le domaine disponible.
 */

import { registerElementType } from '../../core/model/elementTypes.js';
import { registerDomain } from '../../core/tools/registry.js';
import { controlElementTypes } from './elements.js';
import { controlTools } from './tools.js';

controlElementTypes.forEach(registerElementType);

registerDomain({
  id: 'controle',
  label: 'Contrôle',
  tools: controlTools,
});
