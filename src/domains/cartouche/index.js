/**
 * Cartouche : enregistre son type d'élément et son outil, commun à tous
 * les onglets. Importer ce module suffit à le rendre disponible.
 */

import { registerElementType } from '../../core/model/elementTypes.js';
import { registerCommonTool } from '../../core/tools/registry.js';
import { titleBlockTool, titleBlockType } from './cartouche.js';

registerElementType(titleBlockType);
registerCommonTool(titleBlockTool);
