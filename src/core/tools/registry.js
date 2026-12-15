/**
 * Registre des domaines (onglets) et de leurs outils.
 *
 * Un domaine regroupe des outils : Architecture (mur, porte…), plus tard
 * Ventilation, Contrôle… Les outils communs (gomme) sont visibles quel que
 * soit l'onglet.
 *
 * @typedef {import('../model/document.js').PlanDocument} PlanDocument
 * @typedef {{ x: number, y: number }} Point
 *
 * @typedef {object} PointerInput
 * @property {Point} raw        position exacte du curseur (mm)
 * @property {Point} point      position accrochée (extrémité, grille, ortho)
 * @property {boolean} onEndpoint  accrochée à une extrémité existante
 * @property {{ minor: number, major: number }} spacing  pas de grille (mm)
 *
 * @typedef {object} ToolContext
 * @property {PlanDocument} doc
 * @property {PointerInput} input
 * @property {number} tolerance   tolérance de sélection (mm, selon le zoom)
 * @property {Record<string, unknown>} options  valeurs des options de l'outil
 * @property {Record<string, unknown>} session  état de l'outil en cours
 *           d'utilisation (ex. premier point cliqué) ; vidé par Échap
 * @property {(next: PlanDocument) => void} commit  enregistre une modification
 * @property {(question: string, value: string) => string | null} [ask]
 *           demande un texte à l'utilisateur (null s'il annule)
 * @property {(request: import('../ui/textEditor.js').TextEditRequest,
 *           done: (text: string | null, doc: PlanDocument) => PlanDocument | null) => void} [editText]
 *           ouvre un éditeur de texte sur le plan ; done reçoit le texte
 *           (null si annulé) et retourne le plan modifié (ou null)
 *
 * @typedef {object} LengthOption   liste de longueurs (affichées dans l'unité choisie)
 * @property {'length'} kind
 * @property {string} id
 * @property {string} label
 * @property {number[]} values      en mm
 * @property {number} default
 *
 * @typedef {object} CycleOption    bouton qui passe d'une valeur à la suivante
 * @property {'cycle'} kind
 * @property {string} id
 * @property {string} label         texte du bouton
 * @property {unknown[]} values
 * @property {unknown} default
 * @property {string} [key]         code de touche (ex. 'KeyR')
 * @property {string} [keyLabel]    touche affichée (ex. 'R')
 *
 * @typedef {object} ChoiceOption   liste de choix nommés (ex. sorte de sonde)
 * @property {'choice'} kind
 * @property {string} id
 * @property {string} label
 * @property {{ value: string, label: string }[]} choices
 * @property {string} default
 *
 * @typedef {object} TextOption     texte libre (ex. nom d'une unité)
 * @property {'text'} kind
 * @property {string} id
 * @property {string} label
 * @property {string} default
 * @property {string} [placeholder]
 * @property {number} [maxLength]
 *
 * @typedef {object} Tool
 * @property {string} id
 * @property {string} label
 * @property {string} key           code de touche (ex. 'KeyM')
 * @property {string} keyLabel      touche affichée (ex. 'M')
 * @property {string} hint          aide affichée dans la barre d'état
 * @property {boolean} [snaps]      utilise le point accroché (et l'affiche)
 * @property {Array<LengthOption | CycleOption | ChoiceOption | TextOption>} [options]
 * @property {(session: object) => Point | null} [anchor]  point de départ en
 *           cours : sert à l'accrochage et au mode orthogonal
 * @property {(ctx: ToolContext) => void} click
 * @property {(ctx: ToolContext) => { elements: object[], measure?: { a: Point, b: Point } } | null} [preview]
 * @property {(ctx: ToolContext) => number | null} [highlight]  id à mettre en évidence
 *
 * @typedef {{ id: string, label: string, tools: Tool[] }} Domain
 */

const domains = [];
const commonTools = [];
const toolsById = new Map();
const toolsByKey = new Map();

function addTool(tool, domainId) {
  if (toolsById.has(tool.id)) throw new Error(`Outil déjà enregistré : ${tool.id}`);
  if (toolsByKey.has(tool.key)) {
    throw new Error(`Touche ${tool.keyLabel} déjà prise par l'outil ${toolsByKey.get(tool.key).id}`);
  }
  const entry = { tool, domainId };
  toolsById.set(tool.id, entry);
  toolsByKey.set(tool.key, tool);
}

/** @param {Domain} domain */
export function registerDomain(domain) {
  if (domains.some((d) => d.id === domain.id)) {
    throw new Error(`Domaine déjà enregistré : ${domain.id}`);
  }
  domain.tools.forEach((tool) => addTool(tool, domain.id));
  domains.push(domain);
}

/** Outil visible dans tous les onglets (ex. gomme). @param {Tool} tool */
export function registerCommonTool(tool) {
  addTool(tool, null);
  commonTools.push(tool);
}

export const getDomains = () => domains;
export const getCommonTools = () => commonTools;

/** @returns {Tool | null} */
export const findTool = (id) => toolsById.get(id)?.tool ?? null;

/** Domaine d'un outil ; null pour un outil commun. */
export const domainOfTool = (id) => toolsById.get(id)?.domainId ?? null;

/** @returns {Tool | null} */
export const toolForKey = (code) => toolsByKey.get(code) ?? null;

/** Valeurs par défaut des options d'un outil. */
export function defaultOptions(tool) {
  return Object.fromEntries((tool.options ?? []).map((o) => [o.id, o.default]));
}
