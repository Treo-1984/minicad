/**
 * Point d'entrée : relie l'état de l'application, les événements du
 * navigateur et le rendu.
 *
 * Principe : les événements modifient l'état, puis demandent un rendu.
 * Le rendu lit l'état et met l'écran à jour. On ne dessine jamais
 * directement depuis un gestionnaire d'événement.
 *
 * Ce fichier ne connaît aucun domaine en particulier : les outils, leurs
 * options et les éléments viennent des registres (voir src/domains/).
 */

import './core/auth/loginScreen.js'; // écran de connexion (provisoire)
import './domains/index.js'; // enregistre les domaines (onglets)
import { gridSpacing, snapPoint, snapValue } from './core/geometry/grid.js';
import { constrainOrtho, distance, nearestPoint } from './core/geometry/segment.js';
import {
  downloadText,
  pickPlanToOpen,
  pickSaveTarget,
  supportsFileHandles,
  writeToHandle,
} from './core/io/fileAccess.js';
import { displayName, parsePlan, PlanFileError, serializePlan, withPlanExtension } from './core/io/planFile.js';
import {
  elementFinder,
  getElement,
  snapPoints,
  updateElement,
} from './core/model/document.js';
import { getElementType, hostIdOf } from './core/model/elementTypes.js';
import { hitTest } from './core/model/hitTest.js';
import {
  clipCenter,
  commonSize,
  commonStatus,
  copyElements,
  moveElements,
  parseClip,
  pasteElements,
  removeElements,
  setSize,
  setStatus,
  sizeChoices,
} from './core/model/selection.js';
import { STATUSES } from './core/model/status.js';
import { canRedo, canUndo, commit, createHistory, redo, undo } from './core/model/history.js';
import { loadProject, loadSession, saveProject, saveSession } from './core/model/storage.js';
import {
  addPage,
  createProject,
  duplicatePage,
  getPage,
  movePage,
  neighbourPageId,
  pageDoc,
  removePage,
  renamePage,
  setPageDoc,
  setProjectInfo,
} from './core/model/project.js';
import { createPageTabs } from './core/ui/pageTabs.js';
import { eraseTool } from './core/tools/eraseTool.js';
import {
  defaultOptions,
  domainOfTool,
  findTool,
  getCommonTools,
  getDomains,
  registerCommonTool,
  toolForKey,
} from './core/tools/registry.js';
import { createDropdownMenu } from './core/ui/menu.js';
import { createRibbon, isOptionShown, nextValue } from './core/ui/ribbon.js';
import { createTextEditor } from './core/ui/textEditor.js';
import { createTitleBlock } from './core/ui/titleBlock.js';
import { renderPrintSheet } from './core/print/printSheet.js';
import { chooseScale, fits, formatDate, SCALES } from './core/print/sheet.js';
import { formatLength, UnitSystem } from './core/units/units.js';
import { createGridRenderer } from './core/view/gridRenderer.js';
import { buildPlanNodes, createPlanRenderer, viewportTransform } from './core/view/planRenderer.js';
import { SVG_NS } from './core/view/svg.js';
import { centerOn, createViewport, pan, screenToWorld, worldToScreen, zoomAt } from './core/view/viewport.js';

/**
 * Outil Sélection : choisir des éléments, les déplacer, les copier. Son
 * comportement (glisser, rectangle, double-clic) est géré plus bas, car il
 * lui faut le DOM du plan ; il est actif après Échap.
 */
const selectionTool = {
  id: 'select',
  label: 'Sélection',
  key: 'Escape', // Échap y revient (voir escape())
  keyLabel: 'Échap',
  hint:
    'Clic : choisir (Maj : ajouter) · glisser : déplacer · glisser dans le vide : rectangle · double-clic : modifier · Suppr : effacer · Ctrl+C / X / V',
  options: [
    {
      kind: 'choice',
      id: 'status',
      label: 'Statut',
      choices: [
        { value: '', label: '(différents)' },
        ...Object.entries(STATUSES).map(([value, s]) => ({ value, label: s.label })),
      ],
      default: '',
      // Seulement si la sélection contient un élément qui porte un statut.
      shownWhen: (values) => values.statusable === true,
    },
    {
      // Hauteur des textes, notes et annotations sélectionnés ; la liste est
      // celle du type sélectionné (remplie par setSelection).
      kind: 'length',
      id: 'size',
      label: 'Hauteur',
      values: [],
      default: null,
      shownWhen: (values) => values.sizable === true,
    },
  ],
  click() {},
};

registerCommonTool(selectionTool);
registerCommonTool(eraseTool);

const ZOOM_SENSITIVITY = 0.0015;
const SNAP_PX = 10; // rayon d'accrochage aux extrémités, en pixels
const HIT_PX = 8; //   tolérance de sélection, en pixels
const HANDLE_PX = 8; // rayon de prise d'une poignée de redimensionnement, en pixels
const DRAG_PX = 4; //  déplacement minimal avant qu'un clic devienne un glisser
const CLIPBOARD_KEY = 'minicad.clipboard';
const NAV_HINT = 'Molette : zoom · Bouton du milieu ou Espace + glisser : déplacer';

// --- Éléments du DOM -------------------------------------------------------
const svg = document.getElementById('canvas');
const overlayLayer = document.getElementById('layer-overlay');
const previewLayer = document.getElementById('layer-preview');
const statusX = document.getElementById('status-x');
const statusY = document.getElementById('status-y');
const statusGrid = document.getElementById('status-grid');
const statusHint = document.getElementById('status-hint');
const docName = document.getElementById('doc-name');
const btnUnits = document.getElementById('btn-units');
const btnCenter = document.getElementById('btn-center');
const btnUndo = document.getElementById('btn-undo');
const btnRedo = document.getElementById('btn-redo');

// --- État de l'application -------------------------------------------------

// Copie de travail restaurée depuis le navigateur (survit au rechargement).
const restoredProject = loadProject(localStorage);
const restoredSession = loadSession(localStorage);
const firstDomain = getDomains()[0];

const state = {
  viewport: createViewport({ scale: 0.1 }), // 0,1 px/mm ≈ 10 m sur 1000 px
  unitSystem: UnitSystem.IMPERIAL,
  /** Dernière position écran du curseur (px), ou null hors du dessin. */
  pointerScreen: null,
  size: { width: 0, height: 0 },
  panning: null, // { pointerId, lastX, lastY } pendant un déplacement de vue
  spaceDown: false,
  shiftDown: false,

  /** Historique d'annulation : des projets entiers (toutes les pages). */
  history: createHistory(restoredProject),
  /** Page affichée. */
  pageId: restoredProject.pages[0].id,
  /** Nom du fichier ouvert (avec extension), ou null pour un plan sans titre. */
  fileName: restoredSession.fileName,
  /** Accès au fichier sur le disque (Chrome/Edge), pour réenregistrer sans redemander. */
  fileHandle: null,
  // Un plan sans titre qui contient des éléments n'a jamais été enregistré.
  savedProject:
    restoredSession.dirty ||
    (!restoredSession.fileName && restoredProject.pages.some((page) => page.doc.elements.length > 0))
      ? null
      : restoredProject,
  /** Une boîte de dialogue de fichier est ouverte. */
  busy: false,

  /** Onglet affiché. */
  domainId: firstDomain.id,
  /** Outil actif. */
  toolId: firstDomain.tools[0].id,
  /** Valeurs des options, par outil : { wall: { thickness: … }, … }. */
  toolOptions: {},
  /** État de l'outil en cours d'utilisation (ex. premier point) ; vidé par Échap. */
  toolSession: {},

  /** Ids des éléments sélectionnés (outil Sélection). */
  selection: [],
  /** Glisser en cours avec l'outil Sélection : déplacement ou rectangle. */
  drag: null,
  /** Plan affiché pendant un déplacement (enregistré au relâchement). */
  dragDoc: null,
};

const currentProject = () => state.history.present;
/** Plan de la page affichée : c'est sur lui que travaillent tous les outils. */
const currentDoc = () => pageDoc(currentProject(), state.pageId);

/** « Outil » en vigueur quand rien n'est choisi (après Échap) : un clic ne fait rien. */
const NO_TOOL = {
  id: 'none',
  label: 'Aucun outil',
  hint: 'Choisir un outil dans le ruban',
  options: [],
  click() {},
};
const currentTool = () => findTool(state.toolId) ?? NO_TOOL;

function optionsOf(tool) {
  state.toolOptions[tool.id] ??= defaultOptions(tool);
  return state.toolOptions[tool.id];
}

/** Abandonne ce que l'outil était en train de faire (Échap). */
function resetToolSession() {
  state.toolSession = {};
  requestRender();
}

/** L'outil a-t-il une action en cours (ex. premier point d'un mur) ? */
const hasToolSession = () => Object.values(state.toolSession).some((v) => v != null);

/**
 * Échap : annule d'abord le glisser ou l'action en cours ; puis vide la
 * sélection ; sinon revient à l'outil Sélection, quel que soit l'onglet.
 */
function escape() {
  if (state.drag) {
    cancelDrag();
  } else if (hasToolSession()) {
    resetToolSession();
  } else if (state.toolId === selectionTool.id && state.selection.length > 0) {
    setSelection([]);
  } else if (state.toolId !== selectionTool.id) {
    selectTool(selectionTool.id);
  }
}

// --- Saisie : où pointe l'utilisateur ? -----------------------------------

/**
 * Calcule le point visé, avec accrochage :
 *  1. aux extrémités existantes (prioritaire),
 *  2. sinon à la grille,
 *  3. puis contrainte orthogonale si Maj est enfoncée.
 */
function pointerInput() {
  if (!state.pointerScreen) return null;
  const { viewport, unitSystem } = state;
  const raw = screenToWorld(viewport, state.pointerScreen);
  const spacing = gridSpacing(viewport.scale, unitSystem);
  const anchor = currentTool().anchor?.(state.toolSession) ?? null;

  const candidates = snapPoints(currentDoc());
  if (anchor) candidates.push(anchor);
  let point = nearestPoint(candidates, raw, SNAP_PX / viewport.scale);
  const onEndpoint = point !== null;
  if (!point) point = snapPoint(raw, spacing.minor);
  if (anchor && state.shiftDown) point = constrainOrtho(anchor, point);

  return { raw, point, onEndpoint, spacing };
}

/** Contexte transmis aux outils ; null si le curseur est hors du dessin. */
function toolContext() {
  const input = pointerInput();
  if (!input) return null;
  return {
    doc: currentDoc(),
    input,
    tolerance: HIT_PX / state.viewport.scale,
    options: optionsOf(currentTool()),
    session: state.toolSession,
    commit: applyChange,
    ask: (question, value) => window.prompt(question, value),
    editText,
  };
}

// --- Saisie de texte sur le plan -------------------------------------------

const textEditor = createTextEditor(document.querySelector('.drawing'), {
  onInput: () => requestRender(),
});

/**
 * Ouvre l'éditeur de texte pour un outil. À la fermeture, l'outil reçoit le
 * texte (null si annulé) et le plan tel qu'il est alors ; il retourne le
 * plan modifié, ou null pour ne rien changer.
 * @param {import('./core/ui/textEditor.js').TextEditRequest} request
 * @param {(text: string | null, doc: object) => object | null} done
 */
function editText(request, done) {
  textEditor.open(request, (text) => {
    const next = done(text, currentDoc());
    if (next) applyChange(next);
    requestRender();
  });
}

// --- Modifications du plan -------------------------------------------------

/** Le plan a-t-il changé depuis le dernier enregistrement ? */
const isDirty = () => currentProject() !== state.savedProject;

/** Garde la copie de travail dans le navigateur. */
function persist() {
  saveProject(localStorage, currentProject());
  saveSession(localStorage, { fileName: state.fileName, dirty: isDirty() });
}

/** Modifie le plan de la page affichée (une étape d'annulation). */
function applyChange(nextDoc) {
  if (nextDoc === currentDoc()) return;
  applyProject(setPageDoc(currentProject(), state.pageId, nextDoc));
}

/** Modifie le projet (pages, cartouche…) : une étape d'annulation. */
function applyProject(nextProject) {
  if (nextProject === currentProject()) return;
  state.history = commit(state.history, nextProject);
  pruneSelection();
  persist();
  refreshPageTabs();
  requestRender();
}

function setHistory(next) {
  if (next === state.history) return;
  const before = currentProject();
  state.history = next;
  state.toolSession = {};
  cancelDrag();
  followUndo(before, currentProject());
  pruneSelection();
  persist();
  refreshPageTabs();
  requestRender();
}

/**
 * Après Annuler / Rétablir : si la page affichée n'existe plus, ou si le
 * changement porte sur une autre page, on affiche la page concernée.
 */
function followUndo(before, after) {
  const changed = after.pages.find((page) => getPage(before, page.id)?.doc !== page.doc);
  const visible = getPage(after, state.pageId);
  if (!visible) {
    showPage(changed?.id ?? after.pages[0].id);
  } else if (changed && changed.id !== state.pageId && getPage(before, state.pageId)?.doc === visible.doc) {
    showPage(changed.id);
  }
}

// --- Pages du projet (onglets en bas, comme Excel) ----------------------------

const pageTabs = createPageTabs(document.getElementById('page-tabs'), {
  onSelect: selectPage,
  onAdd() {
    const { project, pageId } = addPage(currentProject(), { afterId: state.pageId });
    if (pageId === null) return window.alert('Nombre maximal de pages atteint.');
    applyProject(project);
    selectPage(pageId);
  },
  onRename(id) {
    const page = getPage(currentProject(), id);
    if (!page) return;
    const name = window.prompt('Nom de la page', page.name);
    if (name != null) applyProject(renamePage(currentProject(), id, name));
  },
  onDuplicate(id) {
    const { project, pageId } = duplicatePage(currentProject(), id);
    if (pageId === null) return window.alert('Nombre maximal de pages atteint.');
    applyProject(project);
    selectPage(pageId);
  },
  onMove: (id, step) => applyProject(movePage(currentProject(), id, step)),
  onDelete(id) {
    const project = currentProject();
    const page = getPage(project, id);
    if (!page || project.pages.length <= 1) return;
    const what = page.doc.elements.length > 0 ? ' et tout son dessin' : '';
    if (!window.confirm(`Supprimer la page « ${page.name} »${what} ? (Ctrl+Z pour annuler)`)) return;
    const next = neighbourPageId(project, id);
    if (id === state.pageId) showPage(next);
    applyProject(removePage(project, id));
  },
});

function refreshPageTabs() {
  pageTabs.update(currentProject().pages, state.pageId);
}
refreshPageTabs();

/** Affiche une page sans rien modifier (la saisie en cours est d'abord validée). */
function showPage(pageId) {
  if (pageId === state.pageId || !getPage(currentProject(), pageId)) return;
  if (textEditor.isOpen()) textEditor.commit();
  cancelDrag();
  state.toolSession = {};
  state.pageId = pageId;
  state.selection = [];
}

function selectPage(pageId) {
  if (pageId === state.pageId) return;
  showPage(pageId);
  setSelection([]);
  refreshPageTabs();
  requestRender();
}

/** Page voisine (-1 : à gauche, 1 : à droite), pour Ctrl+PgPréc / PgSuiv. */
function stepPage(step) {
  const pages = currentProject().pages;
  const index = pages.findIndex((p) => p.id === state.pageId);
  const target = pages[index + step];
  if (target) selectPage(target.id);
}

// --- Sélection, déplacement, copier-coller -----------------------------------

/** Change la sélection et met à jour l'option Statut du ruban. */
function setSelection(ids) {
  state.selection = ids;
  const doc = currentDoc();
  const options = optionsOf(selectionTool);
  options.status = commonStatus(doc, ids);
  options.statusable = ids.some((id) => getElementType(getElement(doc, id)?.type)?.statusable);
  const sizes = sizeChoices(doc, ids);
  selectionTool.options.find((o) => o.id === 'size').values = sizes ?? [];
  options.sizable = sizes !== null;
  options.size = commonSize(doc, ids);
  if (state.toolId === selectionTool.id) refreshRibbon();
  requestRender();
}

/** Retire de la sélection les éléments qui n'existent plus (annuler, gomme…). */
function pruneSelection() {
  const doc = currentDoc();
  const kept = state.selection.filter((id) => getElement(doc, id));
  setSelection(kept);
}

function deleteSelection() {
  if (state.selection.length === 0) return;
  applyChange(removeElements(currentDoc(), state.selection));
  setSelection([]);
}

function selectAll() {
  if (state.toolId !== selectionTool.id) selectTool(selectionTool.id);
  setSelection(currentDoc().elements.map((e) => e.id));
}

/** Copie la sélection ; elle est gardée dans le navigateur (survit au changement de plan). */
function copySelection() {
  const clip = copyElements(currentDoc(), state.selection);
  if (!clip) return false;
  try {
    localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(clip));
  } catch {
    // Stockage plein ou refusé : la copie ne survivra pas au rechargement.
  }
  memoryClip = clip;
  return true;
}
let memoryClip = null;

function readClip() {
  try {
    const text = localStorage.getItem(CLIPBOARD_KEY);
    if (text) return parseClip(text);
  } catch {
    // Stockage illisible : on se rabat sur la copie en mémoire.
  }
  return memoryClip;
}

/**
 * Colle la copie sous le curseur (son centre suit le curseur, sur la
 * grille), ou décalée d'un pas de grille si le curseur est hors du dessin.
 * Les éléments collés deviennent la sélection : on peut les glisser.
 */
function paste() {
  const clip = readClip();
  if (!clip) return;
  const spacing = gridSpacing(state.viewport.scale, state.unitSystem);
  const center = clipCenter(clip);
  const input = pointerInput();
  const delta =
    center && input
      ? snapPoint({ x: input.point.x - center.x, y: input.point.y - center.y }, spacing.minor)
      : { x: spacing.major, y: spacing.major };
  const result = pasteElements(currentDoc(), clip, delta);
  if (result.ids.length === 0) return;
  applyChange(result.doc);
  if (state.toolId !== selectionTool.id) selectTool(selectionTool.id);
  setSelection(result.ids);
}

/** Déplace la sélection d'un pas (flèches du clavier). */
function nudge(dx, dy, big) {
  if (state.selection.length === 0) return;
  const spacing = gridSpacing(state.viewport.scale, state.unitSystem);
  const step = big ? spacing.major : spacing.minor;
  applyChange(moveElements(currentDoc(), state.selection, { x: dx * step, y: dy * step }));
}

/** Point d'accrochage d'un élément sélectionné près du curseur (prise du glisser). */
function grabPoint(doc, ids, raw) {
  const set = new Set(ids);
  const points = doc.elements
    .filter((e) => set.has(e.id))
    .flatMap((e) => getElementType(e.type)?.snapPoints?.(e) ?? []);
  return nearestPoint(points, raw, SNAP_PX / state.viewport.scale);
}

/** Points d'accrochage des éléments qui ne bougent pas pendant le glisser. */
function fixedSnapPoints(doc, ids) {
  const set = new Set(ids);
  return doc.elements
    .filter((e) => !set.has(e.id) && !set.has(hostIdOf(e)))
    .flatMap((e) => getElementType(e.type)?.snapPoints?.(e) ?? []);
}

/**
 * Déplacement voulu pendant un glisser. Saisi par une extrémité, l'élément
 * s'accroche aux extrémités des autres puis à la grille ; saisi ailleurs, il
 * se déplace d'un nombre entier de pas de grille. Maj : à l'horizontale ou à
 * la verticale.
 */
function dragDelta(drag, input) {
  const from = drag.grab ?? drag.grabRaw;
  let target;
  if (drag.grab) {
    target =
      nearestPoint(drag.targets, input.raw, SNAP_PX / state.viewport.scale) ??
      snapPoint(input.raw, input.spacing.minor);
  } else {
    target = {
      x: from.x + snapValue(input.raw.x - from.x, input.spacing.minor),
      y: from.y + snapValue(input.raw.y - from.y, input.spacing.minor),
    };
  }
  if (state.shiftDown) target = constrainOrtho(from, target);
  return { x: target.x - from.x, y: target.y - from.y };
}

/**
 * Poignée de redimensionnement de la sélection (ex. bord droit d'un bloc de
 * notes) : seulement si un seul élément est sélectionné et que son type en
 * déclare une. @returns {{ id: number, point: Point } | null}
 */
function resizeHandleOf(doc) {
  if (state.selection.length !== 1) return null;
  const element = getElement(doc, state.selection[0]);
  const point = element ? getElementType(element.type)?.resizeHandle?.(element) : null;
  return point ? { id: element.id, point } : null;
}

/** Le pointeur est-il sur la poignée de redimensionnement ? */
function isOverHandle(doc) {
  const handle = resizeHandleOf(doc);
  if (!handle || !state.pointerScreen) return false;
  const p = worldToScreen(state.viewport, handle.point);
  return Math.hypot(p.x - state.pointerScreen.x, p.y - state.pointerScreen.y) <= HANDLE_PX;
}

/** Début d'un clic ou d'un glisser avec l'outil Sélection. */
function beginSelectGesture(event) {
  const input = pointerInput();
  if (!input) return;
  const doc = currentDoc();
  if (isOverHandle(doc)) {
    state.drag = {
      pointerId: event.pointerId,
      startScreen: state.pointerScreen,
      moved: false,
      kind: 'resize',
      id: state.selection[0],
    };
    svg.setPointerCapture(event.pointerId);
    return;
  }
  const id = hitTest(doc, input.raw, HIT_PX / state.viewport.scale);
  const base = { pointerId: event.pointerId, startScreen: state.pointerScreen, moved: false };

  if (id === null) {
    state.drag = { ...base, kind: 'band', additive: event.shiftKey };
  } else {
    let ids = state.selection;
    if (event.shiftKey && ids.includes(id)) {
      setSelection(ids.filter((x) => x !== id)); // Maj+clic : retire de la sélection
      return;
    }
    if (event.shiftKey) ids = [...ids, id];
    else if (!ids.includes(id)) ids = [id];
    setSelection(ids);
    state.drag = {
      ...base,
      kind: 'move',
      grabRaw: input.raw,
      grab: grabPoint(doc, ids, input.raw),
      targets: fixedSnapPoints(doc, ids),
    };
  }
  svg.setPointerCapture(event.pointerId);
}

function updateDrag() {
  const { drag } = state;
  const input = pointerInput();
  if (!drag || !input) return;
  if (!drag.moved) {
    const d = Math.hypot(
      state.pointerScreen.x - drag.startScreen.x,
      state.pointerScreen.y - drag.startScreen.y,
    );
    if (d < DRAG_PX) return;
    drag.moved = true;
  }
  if (drag.kind === 'move') {
    state.dragDoc = moveElements(currentDoc(), state.selection, dragDelta(drag, input));
  } else if (drag.kind === 'resize') {
    const doc = currentDoc();
    const element = getElement(doc, drag.id);
    const resize = element ? getElementType(element.type)?.resize : null;
    if (resize) state.dragDoc = updateElement(doc, drag.id, resize(element, input.raw));
  }
}

function endDrag(event) {
  const { drag } = state;
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (drag.kind === 'move' || drag.kind === 'resize') {
    const moved = state.dragDoc;
    state.drag = null;
    state.dragDoc = null;
    if (moved) applyChange(moved);
  } else {
    state.drag = null;
    if (drag.moved) {
      const ids = idsInBand(drag.startScreen, state.pointerScreen ?? drag.startScreen);
      setSelection(drag.additive ? [...new Set([...state.selection, ...ids])] : ids);
    } else if (!drag.additive) {
      setSelection([]); // clic dans le vide
    }
  }
  requestRender();
}

function cancelDrag() {
  if (!state.drag) return;
  state.drag = null;
  state.dragDoc = null;
  requestRender();
}

/** Rectangle écran (relatif au SVG) d'un nœud du plan. */
function nodeRect(node) {
  const bounds = svg.getBoundingClientRect();
  const r = node.getBoundingClientRect();
  return { x0: r.left - bounds.left, y0: r.top - bounds.top, x1: r.right - bounds.left, y1: r.bottom - bounds.top };
}

/**
 * Éléments pris par un rectangle tiré de a à b (écran). De gauche à droite
 * (fenêtre) : ceux qui y sont entièrement ; de droite à gauche (capture) :
 * ceux qu'il touche.
 */
function idsInBand(a, b) {
  const crossing = b.x < a.x;
  const band = { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
  const ids = [];
  for (const node of contentLayer.querySelectorAll(':scope > [data-id]')) {
    const r = nodeRect(node);
    const inside = r.x0 >= band.x0 && r.x1 <= band.x1 && r.y0 >= band.y0 && r.y1 <= band.y1;
    const touches = r.x0 <= band.x1 && r.x1 >= band.x0 && r.y0 <= band.y1 && r.y1 >= band.y0;
    if (crossing ? touches : inside) ids.push(Number(node.dataset.id));
  }
  return ids;
}

/** Double-clic : modifie l'élément visé, si son type le permet (texte, notes…). */
function editAt() {
  const ctx = toolContext();
  if (!ctx) return;
  const id = hitTest(ctx.doc, ctx.input.raw, ctx.tolerance);
  const element = id === null ? null : getElement(ctx.doc, id);
  getElementType(element?.type)?.edit?.(ctx, element);
}

// --- Onglets, outils et options ----------------------------------------------

const ribbon = createRibbon(
  {
    tabs: document.getElementById('domain-tabs'),
    panel: document.getElementById('ribbon'),
    tools: document.getElementById('domain-tools'),
    common: document.getElementById('common-tools'),
    options: document.getElementById('tool-options'),
  },
  {
    onSelectDomain: selectDomain,
    onSelectTool: selectTool,
    onOptionChange: setOption,
  },
);

function refreshRibbon() {
  const tool = currentTool();
  ribbon.render({
    domains: getDomains(),
    activeDomainId: state.domainId,
    commonTools: getCommonTools(),
    tool,
    optionValues: optionsOf(tool),
    unitSystem: state.unitSystem,
  });
  requestRender();
}

/** Active un outil ; affiche son onglet s'il appartient à un domaine. */
function selectTool(toolId) {
  state.toolId = toolId;
  state.toolSession = {};
  cancelDrag();
  // Une sélection invisible ne doit pas pouvoir être effacée par Suppr.
  if (toolId !== selectionTool.id) state.selection = [];
  state.domainId = domainOfTool(toolId) ?? state.domainId;
  refreshRibbon();
}

/** Affiche un onglet et active son premier outil. */
function selectDomain(domainId) {
  if (domainId === state.domainId) return;
  const domain = getDomains().find((d) => d.id === domainId);
  if (domain) selectTool(domain.tools[0].id);
}

function setOption(optionId, value) {
  const tool = currentTool();
  if (tool === selectionTool && optionId === 'status') {
    // Le statut choisi s'applique aux éléments sélectionnés.
    applyChange(setStatus(currentDoc(), state.selection, value));
    setSelection(state.selection);
    return;
  }
  if (tool === selectionTool && optionId === 'size') {
    // La hauteur choisie s'applique aux textes et notes sélectionnés.
    applyChange(setSize(currentDoc(), state.selection, value));
    setSelection(state.selection);
    return;
  }
  optionsOf(tool)[optionId] = value;
  refreshRibbon();
}

// --- Cartouche (nom du projet, adresse) --------------------------------------

// Commun à toutes les pages du projet.
const titleBlock = createTitleBlock(document.getElementById('title-block'), (fields) =>
  applyProject(setProjectInfo(currentProject(), fields)),
);

// --- Fichiers : nouveau, ouvrir, enregistrer -------------------------------

/** Remplace le projet courant ; l'historique d'annulation repart à zéro. */
function loadPlan(project, fileName, fileHandle) {
  if (textEditor.isOpen()) textEditor.commit();
  state.history = createHistory(project);
  state.savedProject = project;
  state.pageId = project.pages[0].id;
  state.fileName = fileName;
  state.fileHandle = fileHandle;
  state.toolSession = {};
  cancelDrag();
  setSelection([]);
  state.viewport = centerOn(state.viewport, planCenter(currentDoc()), state.size.width, state.size.height);
  persist();
  refreshPageTabs();
  requestRender();
}

/** Centre des points d'accrochage du plan (l'origine si le plan est vide). */
function planCenter(doc) {
  const points = snapPoints(doc);
  if (points.length === 0) return { x: 0, y: 0 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    x: (Math.min(...xs) + Math.max(...xs)) / 2,
    y: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}

function confirmDiscard() {
  return (
    !isDirty() ||
    window.confirm('Le plan contient des modifications non enregistrées. Les abandonner ?')
  );
}

/** Empêche d'ouvrir deux boîtes de dialogue de fichier à la fois. */
async function exclusive(task) {
  if (state.busy) return;
  state.busy = true;
  try {
    await task();
  } finally {
    state.busy = false;
    requestRender();
  }
}

function newPlan() {
  if (state.busy || !confirmDiscard()) return;
  loadPlan(createProject(), null, null);
}

function openPlan() {
  return exclusive(async () => {
    if (!confirmDiscard()) return;
    let picked;
    try {
      picked = await pickPlanToOpen();
    } catch (error) {
      window.alert(`Impossible de lire le fichier : ${error.message}`);
      return;
    }
    if (!picked) return; // annulé

    try {
      const { project, skipped } = parsePlan(picked.text);
      loadPlan(project, picked.name, picked.handle);
      if (skipped > 0) {
        window.alert(`${skipped} élément(s) invalide(s) du fichier ont été ignorés.`);
      }
    } catch (error) {
      if (!(error instanceof PlanFileError)) throw error;
      window.alert(error.message);
    }
  });
}

/** @param {boolean} saveAs true pour toujours demander où enregistrer */
function savePlan(saveAs) {
  return exclusive(async () => {
    state.toolSession = {};
    const project = currentProject(); // la version effectivement écrite
    const text = serializePlan(project);
    const suggestedName = withPlanExtension(displayName(state.fileName));

    try {
      if (supportsFileHandles) {
        const handle = (!saveAs && state.fileHandle) || (await pickSaveTarget(suggestedName));
        if (!handle) return; // annulé
        await writeToHandle(handle, text);
        state.fileHandle = handle;
        state.fileName = handle.name;
      } else {
        downloadText(text, suggestedName);
        state.fileName = suggestedName;
      }
    } catch (error) {
      window.alert(`Impossible d'enregistrer le plan : ${error.message}`);
      return;
    }

    state.savedProject = project;
    persist();
  });
}

// --- Impression : feuille 11×17 à l'échelle ----------------------------------

const printDialog = document.getElementById('print-dialog');
const printScale = document.getElementById('print-scale');
const printNote = document.getElementById('print-note');
const printSheet = document.getElementById('print-sheet');
const AUTO_SCALE = 'auto';

/** Étendue du plan dessiné (mm réels), textes compris ; null si le plan est vide. */
function planBounds() {
  if (currentDoc().elements.length === 0) return null;
  const box = document.getElementById('layer-content').getBBox();
  return box.width > 0 || box.height > 0 ? { x: box.x, y: box.y, width: box.width, height: box.height } : null;
}

/** Échelle choisie dans la fenêtre d'impression. */
function selectedScale(bounds) {
  const auto = chooseScale(bounds, state.unitSystem);
  if (printScale.value === AUTO_SCALE) return auto;
  const ratio = Number(printScale.value);
  const scale = SCALES[state.unitSystem].find((s) => s.ratio === ratio) ?? auto;
  return { ...scale, fits: fits(bounds, scale.ratio) };
}

function updatePrintNote(bounds) {
  const scale = selectedScale(bounds);
  printNote.textContent = scale.fits
    ? `Le plan entre sur la feuille au ${scale.label}.`
    : `Attention : au ${scale.label}, le plan dépasse la feuille ; ce qui dépasse sera coupé.`;
  printNote.classList.toggle('is-warning', !scale.fits);
}

function openPrintDialog() {
  if (state.busy || printDialog.open) return;
  const bounds = planBounds();
  if (!bounds) {
    window.alert('Le plan est vide : rien à imprimer.');
    return;
  }
  const auto = chooseScale(bounds, state.unitSystem);
  const options = [
    new Option(`Automatique (${auto.label})`, AUTO_SCALE),
    ...SCALES[state.unitSystem].map((s) => new Option(s.label, String(s.ratio))),
  ];
  printScale.replaceChildren(...options);
  printScale.value = AUTO_SCALE;
  printScale.onchange = () => updatePrintNote(bounds);
  updatePrintNote(bounds);

  // Réagit au bouton lui-même (et non à la fermeture de la fenêtre, dont
  // l'événement peut attendre la prochaine image à l'écran).
  printDialog.querySelector('form').onsubmit = (event) => {
    if (event.submitter?.value !== 'print') return;
    renderPrintSheet(printSheet, {
      doc: currentDoc(),
      bounds,
      scale: selectedScale(bounds),
      date: formatDate(new Date()),
      // Le nom de la page n'est ajouté que si le projet en a plusieurs.
      page: currentProject().pages.length > 1 ? getPage(currentProject(), state.pageId)?.name : '',
    });
    // Laisse le navigateur fermer la fenêtre avant d'ouvrir l'impression.
    setTimeout(() => window.print(), 50);
  };
  printDialog.showModal();
}

window.addEventListener('afterprint', () => printSheet.replaceChildren());

const FILE_ACTIONS = {
  new: newPlan,
  open: openPlan,
  save: () => savePlan(false),
  'save-as': () => savePlan(true),
  print: openPrintDialog,
};

createDropdownMenu(
  document.getElementById('btn-file'),
  document.getElementById('menu-file'),
  (action) => FILE_ACTIONS[action]?.(),
);

// --- Rendu -----------------------------------------------------------------
const renderGrid = createGridRenderer(document.getElementById('layer-grid'));
const contentLayer = document.getElementById('layer-content');
const plan = createPlanRenderer(contentLayer);
let renderedDoc = null;

const snapMarker = document.createElementNS(SVG_NS, 'path');
snapMarker.setAttribute('class', 'snap-marker');
const measureLabel = document.createElementNS(SVG_NS, 'text');
measureLabel.setAttribute('class', 'measure');
measureLabel.setAttribute('text-anchor', 'middle');
const selectionLayer = document.createElementNS(SVG_NS, 'g');
overlayLayer.append(selectionLayer, snapMarker, measureLabel);

function screenRect(className, r, pad = 0) {
  const rect = document.createElementNS(SVG_NS, 'rect');
  rect.setAttribute('class', className);
  rect.setAttribute('x', r.x0 - pad);
  rect.setAttribute('y', r.y0 - pad);
  rect.setAttribute('width', Math.max(0, r.x1 - r.x0) + 2 * pad);
  rect.setAttribute('height', Math.max(0, r.y1 - r.y0) + 2 * pad);
  return rect;
}

let selectedNodes = [];

/**
 * Sélection à l'écran : les éléments choisis passent en bleu, entourés d'un
 * cadre ; plus le rectangle de sélection en cours.
 */
function drawSelection() {
  selectedNodes.forEach((node) => node.classList.remove('is-selected'));
  selectedNodes = [];
  const nodes = [];
  for (const id of state.selection) {
    const node = contentLayer.querySelector(`:scope > [data-id="${id}"]`);
    if (!node) continue;
    node.classList.add('is-selected');
    selectedNodes.push(node);
    // Un mur est un trait épais : son cadre doit englober l'épaisseur.
    const thick = node.getAttribute('vector-effect') === 'none';
    const half = thick ? (Number(node.getAttribute('stroke-width')) * state.viewport.scale) / 2 : 0;
    nodes.push(screenRect('selection-box', nodeRect(node), 4 + half));
  }
  // Poignée de redimensionnement (bloc de notes seul sélectionné).
  const handle = resizeHandleOf(state.dragDoc ?? currentDoc());
  if (handle) {
    const p = worldToScreen(state.viewport, handle.point);
    nodes.push(screenRect('resize-handle', { x0: p.x, y0: p.y, x1: p.x, y1: p.y }, 5));
  }
  const { drag } = state;
  if (drag?.kind === 'band' && drag.moved && state.pointerScreen) {
    const a = drag.startScreen;
    const b = state.pointerScreen;
    const band = screenRect('selection-band', {
      x0: Math.min(a.x, b.x),
      y0: Math.min(a.y, b.y),
      x1: Math.max(a.x, b.x),
      y1: Math.max(a.y, b.y),
    });
    band.classList.toggle('is-crossing', b.x < a.x);
    nodes.push(band);
  }
  selectionLayer.replaceChildren(...nodes);
}

let renderScheduled = false;

/** Regroupe les demandes de rendu en un seul dessin par image (60 i/s). */
function requestRender() {
  if (renderScheduled) return;
  renderScheduled = true;
  requestAnimationFrame(() => {
    renderScheduled = false;
    render();
  });
}

function drawSnapMarker(tool, input) {
  if (!input || !tool.snaps) {
    snapMarker.setAttribute('d', '');
    return;
  }
  const p = worldToScreen(state.viewport, input.point);
  const r = 6;
  snapMarker.classList.toggle('is-endpoint', input.onEndpoint);
  snapMarker.setAttribute(
    'd',
    input.onEndpoint
      ? `M${p.x - r} ${p.y - r}h${2 * r}v${2 * r}h${-2 * r}Z` // carré : extrémité
      : `M${p.x - r} ${p.y}H${p.x + r}M${p.x} ${p.y - r}V${p.y + r}`, // croix : grille
  );
}

/** Aperçu de ce qu'un clic ajouterait, et cote du segment en cours. */
function drawPreview(tool, ctx) {
  // Pendant la saisie d'un texte, l'aperçu est celui de l'élément en cours.
  const editing = textEditor.isOpen();
  const preview = ctx && !editing ? tool.preview?.(ctx) : null;
  const elements = editing ? textEditor.preview() : (preview?.elements ?? []);
  const docFind = elementFinder(currentDoc().elements);

  previewLayer.setAttribute('transform', viewportTransform(state.viewport));
  previewLayer.replaceChildren(buildPlanNodes(elements, docFind));

  const measure = preview?.measure;
  if (measure) {
    const mid = worldToScreen(state.viewport, {
      x: (measure.a.x + measure.b.x) / 2,
      y: (measure.a.y + measure.b.y) / 2,
    });
    measureLabel.setAttribute('x', mid.x);
    measureLabel.setAttribute('y', mid.y - 10);
    measureLabel.textContent = formatLength(distance(measure.a, measure.b), state.unitSystem);
  } else {
    measureLabel.textContent = '';
  }
}

function render() {
  const { viewport, unitSystem, size } = state;
  const doc = currentDoc();
  const tool = currentTool();
  const spacing = gridSpacing(viewport.scale, unitSystem);

  renderGrid(viewport, spacing, size.width, size.height);
  plan.setViewport(viewport);
  textEditor.setViewport(viewport);
  const shown = state.dragDoc ?? doc; // pendant un déplacement : le plan déplacé
  if (shown !== renderedDoc) {
    plan.render(shown);
    titleBlock.update(doc.info);
    renderedDoc = shown;
  }

  const ctx = toolContext();
  drawSnapMarker(tool, state.drag ? null : ctx?.input);
  drawPreview(tool, ctx);
  plan.highlight(ctx ? (tool.highlight?.(ctx) ?? null) : null);
  plan.hide(textEditor.replaces());
  drawSelection();
  const overItem =
    tool === selectionTool && ctx !== null && !state.drag && hitTest(doc, ctx.input.raw, ctx.tolerance) !== null;
  svg.classList.toggle('is-over-item', overItem);
  svg.classList.toggle(
    'is-over-handle',
    tool === selectionTool && (state.drag?.kind === 'resize' || (!state.drag && isOverHandle(doc))),
  );

  const cursor = ctx ? (tool.snaps ? ctx.input.point : ctx.input.raw) : null;
  statusX.value = cursor ? formatLength(cursor.x, unitSystem) : '—';
  statusY.value = cursor ? formatLength(cursor.y, unitSystem) : '—';
  statusGrid.value = formatLength(spacing.minor, unitSystem);
  statusHint.textContent = `${tool.hint} · ${NAV_HINT}`;

  const name = displayName(state.fileName);
  const dirty = isDirty();
  docName.textContent = `— ${name}`;
  docName.classList.toggle('is-dirty', dirty);
  docName.title = dirty ? 'Modifications non enregistrées' : '';
  document.title = `${dirty ? '• ' : ''}${name} — Plan ventilation`;

  btnUnits.textContent = unitSystem === UnitSystem.IMPERIAL ? 'Impérial (pi-po)' : 'Métrique (mm)';
  btnUndo.disabled = !canUndo(state.history);
  btnRedo.disabled = !canRedo(state.history);
}

// --- Événements ------------------------------------------------------------

/** Position du pointeur relative au coin supérieur gauche du SVG. */
function localPoint(event) {
  const bounds = svg.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

svg.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault(); // empêche le défilement de la page
    const factor = Math.exp(-event.deltaY * ZOOM_SENSITIVITY);
    state.viewport = zoomAt(state.viewport, localPoint(event), factor);
    requestRender();
  },
  { passive: false },
);

svg.addEventListener('pointerdown', (event) => {
  state.pointerScreen = localPoint(event);
  state.shiftDown = event.shiftKey;

  const isMiddle = event.button === 1;
  const isSpaceDrag = event.button === 0 && state.spaceDown;
  if (isMiddle || isSpaceDrag) {
    event.preventDefault(); // évite le défilement automatique du bouton du milieu
    svg.setPointerCapture(event.pointerId);
    state.panning = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY };
    svg.classList.add('is-panning');
    return;
  }

  // Un clic sur le plan pendant la saisie d'un texte la valide, sans plus.
  if (textEditor.isOpen()) {
    event.preventDefault();
    textEditor.commit();
    return;
  }

  if (event.button === 2) {
    if (state.drag) cancelDrag();
    else resetToolSession();
  } else if (event.button === 0 && currentTool() === selectionTool) {
    beginSelectGesture(event);
    requestRender();
  } else if (event.button === 0) {
    const ctx = toolContext();
    if (ctx) currentTool().click(ctx);
    requestRender();
  }
});

// Le clic qui vient d'ouvrir l'éditeur de texte ne doit pas lui retirer le focus.
svg.addEventListener('mousedown', (event) => {
  if (textEditor.isOpen()) event.preventDefault();
});

svg.addEventListener('contextmenu', (event) => event.preventDefault());

svg.addEventListener('dblclick', (event) => {
  if (currentTool() !== selectionTool || textEditor.isOpen()) return;
  event.preventDefault();
  editAt();
});

svg.addEventListener('pointermove', (event) => {
  state.pointerScreen = localPoint(event);
  state.shiftDown = event.shiftKey;

  const { panning } = state;
  if (panning && panning.pointerId === event.pointerId) {
    state.viewport = pan(state.viewport, event.clientX - panning.lastX, event.clientY - panning.lastY);
    panning.lastX = event.clientX;
    panning.lastY = event.clientY;
  }
  updateDrag();
  requestRender();
});

function endPan(event) {
  if (state.panning?.pointerId !== event.pointerId) return;
  state.panning = null;
  svg.classList.remove('is-panning');
}
svg.addEventListener('pointerup', (event) => {
  endPan(event);
  endDrag(event);
});
svg.addEventListener('pointercancel', (event) => {
  endPan(event);
  cancelDrag();
});

svg.addEventListener('pointerleave', () => {
  if (state.panning || state.drag) return; // la capture garde le curseur
  state.pointerScreen = null;
  requestRender();
});

/** Les raccourcis ne s'appliquent pas pendant la saisie ou dans un menu. */
const isTypingTarget = (target) =>
  target instanceof HTMLElement && target.matches('input, select, textarea, [role="menuitem"]');

/** Option « cycle » affichée de l'outil actif liée à cette touche (ex. R), ou null. */
function optionForKey(code) {
  const tool = currentTool();
  const values = optionsOf(tool);
  return (
    tool.options?.find(
      (o) => o.kind === 'cycle' && o.key === code && isOptionShown(o, values),
    ) ?? null
  );
}

/** Flèches du clavier : déplacement de la sélection (x, y). */
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

window.addEventListener('keydown', (event) => {
  if (isTypingTarget(event.target)) return;

  if (event.key === 'Shift') {
    state.shiftDown = true;
    requestRender();
    return;
  }

  if (event.ctrlKey || event.metaKey) {
    const key = event.key.toLowerCase();
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault(); // Ctrl+PgPréc / PgSuiv : page précédente / suivante
      stepPage(event.key === 'PageUp' ? -1 : 1);
    } else if (key === 'z' && !event.shiftKey) {
      event.preventDefault();
      setHistory(undo(state.history));
    } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
      event.preventDefault();
      setHistory(redo(state.history));
    } else if (key === 's') {
      event.preventDefault(); // sinon le navigateur enregistre la page web
      savePlan(event.shiftKey);
    } else if (key === 'o') {
      event.preventDefault();
      openPlan();
    } else if (key === 'p') {
      event.preventDefault(); // sinon le navigateur imprime l'écran tel quel
      openPrintDialog();
    } else if (key === 'c') {
      if (copySelection()) event.preventDefault();
    } else if (key === 'x') {
      if (copySelection()) {
        event.preventDefault();
        deleteSelection();
      }
    } else if (key === 'v') {
      event.preventDefault();
      paste();
    } else if (key === 'a') {
      event.preventDefault();
      selectAll();
    }
    return;
  }
  if (event.altKey) return;

  if (event.code === 'Space') {
    event.preventDefault(); // évite le défilement de la page
    state.spaceDown = true;
  } else if (event.key === 'Escape') {
    escape();
  } else if ((event.key === 'Delete' || event.key === 'Backspace') && state.selection.length > 0) {
    event.preventDefault();
    deleteSelection();
  } else if (ARROWS[event.key] && state.selection.length > 0) {
    event.preventDefault(); // évite le défilement de la page
    nudge(...ARROWS[event.key], event.shiftKey);
  } else if (optionForKey(event.code)) {
    const option = optionForKey(event.code);
    setOption(option.id, nextValue(option, optionsOf(currentTool())[option.id]));
  } else if (toolForKey(event.code)) {
    selectTool(toolForKey(event.code).id);
  }
});

window.addEventListener('keyup', (event) => {
  if (event.code === 'Space') state.spaceDown = false;
  if (event.key === 'Shift') {
    state.shiftDown = false;
    requestRender();
  }
});

/** Clic sur un bouton : on lui retire le focus pour que Espace reste au dessin. */
function onButton(button, action) {
  button.addEventListener('click', () => {
    action();
    button.blur();
    requestRender();
  });
}

onButton(btnUndo, () => setHistory(undo(state.history)));
onButton(btnRedo, () => setHistory(redo(state.history)));

onButton(btnUnits, () => {
  state.unitSystem =
    state.unitSystem === UnitSystem.IMPERIAL ? UnitSystem.METRIC : UnitSystem.IMPERIAL;
  refreshRibbon(); // les longueurs des options suivent l'unité
});

onButton(btnCenter, () => {
  state.viewport = centerOn(state.viewport, { x: 0, y: 0 }, state.size.width, state.size.height);
});

// Suit la taille réelle de la zone de dessin (redimensionnement de fenêtre).
let firstLayout = true;
new ResizeObserver(([entry]) => {
  const { width, height } = entry.contentRect;
  state.size = { width, height };
  if (firstLayout) {
    firstLayout = false;
    state.viewport = centerOn(state.viewport, { x: 0, y: 0 }, width, height);
  }
  requestRender();
}).observe(svg);

refreshRibbon();
