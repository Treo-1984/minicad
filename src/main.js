/**
 * Point d'entrée : relie l'état de l'application, les événements du
 * navigateur et le rendu.
 *
 * Principe : les événements modifient l'état, puis demandent un rendu.
 * Le rendu lit l'état et met l'écran à jour. On ne dessine jamais
 * directement depuis un gestionnaire d'événement.
 */

import { gridSpacing, snapPoint } from './geometry/grid.js';
import { constrainOrtho, distance, nearestPoint, samePoint } from './geometry/segment.js';
import {
  downloadText,
  pickPlanToOpen,
  pickSaveTarget,
  supportsFileHandles,
  writeToHandle,
} from './io/fileAccess.js';
import { displayName, parsePlan, PlanFileError, serializePlan, withPlanExtension } from './io/planFile.js';
import {
  addDoor,
  addLine,
  addWall,
  addWindow,
  createDocument,
  ElementType,
  endpoints,
  removeElement,
} from './model/document.js';
import { canRedo, canUndo, commit, createHistory, redo, undo } from './model/history.js';
import { hitTest, nearestWall } from './model/hitTest.js';
import { placeOpening } from './model/opening.js';
import { loadDocument, loadSession, saveDocument, saveSession } from './model/storage.js';
import { formatLength, MM_PER_INCH, UnitSystem } from './units/units.js';
import { createGridRenderer } from './view/gridRenderer.js';
import { buildPlanNodes, createPlanRenderer, viewportTransform } from './view/planRenderer.js';
import { centerOn, createViewport, pan, screenToWorld, worldToScreen, zoomAt } from './view/viewport.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ZOOM_SENSITIVITY = 0.0015;
const SNAP_PX = 10; // rayon d'accrochage aux extrémités, en pixels
const HIT_PX = 8; //   tolérance de sélection, en pixels

const inches = (n) => n * MM_PER_INCH;

/** Épaisseurs de mur proposées (mm). 4 7/8" = colombage 2x4 + gypse. */
const WALL_THICKNESSES = [inches(4.875), inches(6), inches(8), inches(10), inches(12)];
const DOOR_WIDTHS = [24, 28, 30, 32, 34, 36, 42].map(inches);
const WINDOW_WIDTHS = [24, 30, 36, 48, 60, 72].map(inches);

const Tool = Object.freeze({
  LINE: 'line',
  WALL: 'wall',
  DOOR: 'door',
  WINDOW: 'window',
  ERASE: 'erase',
});

const NAV_HINT = 'Molette : zoom · Bouton du milieu ou Espace + glisser : déplacer';
const TOOL_HINTS = {
  [Tool.LINE]: 'Cliquer les points · Maj : orthogonal · Échap ou clic droit : terminer',
  [Tool.WALL]: 'Cliquer les points · Maj : orthogonal · Échap ou clic droit : terminer',
  [Tool.DOOR]: "Cliquer sur un mur · l'ouverture suit le curseur · R : inverser la charnière",
  [Tool.WINDOW]: 'Cliquer sur un mur',
  [Tool.ERASE]: 'Cliquer sur un élément pour le supprimer',
};

// --- Éléments du DOM -------------------------------------------------------
const svg = document.getElementById('canvas');
const overlayLayer = document.getElementById('layer-overlay');
const previewLayer = document.getElementById('layer-preview');
const statusX = document.getElementById('status-x');
const statusY = document.getElementById('status-y');
const statusGrid = document.getElementById('status-grid');
const statusHint = document.getElementById('status-hint');
const btnUnits = document.getElementById('btn-units');
const btnCenter = document.getElementById('btn-center');
const btnUndo = document.getElementById('btn-undo');
const btnRedo = document.getElementById('btn-redo');
const toolButtons = [...document.querySelectorAll('.tool')];
const selThickness = document.getElementById('sel-thickness');
const selDoorWidth = document.getElementById('sel-door-width');
const selWindowWidth = document.getElementById('sel-window-width');
const docName = document.getElementById('doc-name');
const btnNew = document.getElementById('btn-new');
const btnOpen = document.getElementById('btn-open');
const btnSave = document.getElementById('btn-save');
const btnSaveAs = document.getElementById('btn-save-as');

// --- État de l'application -------------------------------------------------

// Copie de travail restaurée depuis le navigateur (survit au rechargement).
const restoredDoc = loadDocument(localStorage);
const restoredSession = loadSession(localStorage);

const state = {
  viewport: createViewport({ scale: 0.1 }), // 0,1 px/mm ≈ 10 m sur 1000 px
  unitSystem: UnitSystem.IMPERIAL,
  /** Dernière position écran du curseur (px), ou null hors du dessin. */
  pointerScreen: null,
  size: { width: 0, height: 0 },
  panning: null, // { pointerId, lastX, lastY } pendant un déplacement de vue
  spaceDown: false,
  shiftDown: false,

  history: createHistory(restoredDoc),
  /** Nom du fichier ouvert (avec extension), ou null pour un plan sans titre. */
  fileName: restoredSession.fileName,
  /** Accès au fichier sur le disque (Chrome/Edge), pour réenregistrer sans redemander. */
  fileHandle: null,
  /** Version du plan qui correspond au fichier ; null si elle est inconnue. */
  // Un plan sans titre qui contient des éléments n'a jamais été enregistré.
  savedDoc:
    restoredSession.dirty || (!restoredSession.fileName && restoredDoc.elements.length > 0)
      ? null
      : restoredDoc,
  /** Une boîte de dialogue de fichier est ouverte. */
  busy: false,

  tool: Tool.WALL,
  /** Dernier point cliqué d'une suite de lignes ou de murs (mm). */
  chainStart: null,
  wallThickness: inches(6),
  doorWidth: inches(36),
  doorHinge: 'start',
  windowWidth: inches(36),
};

const currentDoc = () => state.history.present;

// --- Saisie : où pointe l'utilisateur ? -----------------------------------

const isChainTool = (tool) => tool === Tool.LINE || tool === Tool.WALL;

/**
 * Calcule le point visé, avec accrochage :
 *  1. aux extrémités existantes (prioritaire),
 *  2. sinon à la grille,
 *  3. puis contrainte orthogonale si Maj est enfoncée.
 */
function pointerInput() {
  if (!state.pointerScreen) return null;
  const { viewport, unitSystem, chainStart } = state;
  const raw = screenToWorld(viewport, state.pointerScreen);
  const spacing = gridSpacing(viewport.scale, unitSystem);

  const candidates = endpoints(currentDoc());
  if (chainStart) candidates.push(chainStart);
  let point = nearestPoint(candidates, raw, SNAP_PX / viewport.scale);
  const onEndpoint = point !== null;
  if (!point) point = snapPoint(raw, spacing.minor);
  if (chainStart && state.shiftDown) point = constrainOrtho(chainStart, point);

  return { raw, point, onEndpoint, spacing };
}

/** Porte ou fenêtre que l'on placerait sous le curseur (ou null). */
function openingCandidate(input) {
  const doc = currentDoc();
  const scale = state.viewport.scale;
  const wall = nearestWall(doc, input.raw, HIT_PX / scale);
  if (!wall) return null;

  const isDoor = state.tool === Tool.DOOR;
  const width = isDoor ? state.doorWidth : state.windowWidth;
  const placement = placeOpening(wall, input.raw, width, input.spacing.minor);
  if (!placement) return null;

  const base = { wallId: wall.id, offset: placement.offset, width };
  return isDoor
    ? { wall, opening: { ...base, type: ElementType.DOOR, swing: placement.swing, hinge: state.doorHinge } }
    : { wall, opening: { ...base, type: ElementType.WINDOW } };
}

// --- Modifications du plan -------------------------------------------------

/** Le plan a-t-il changé depuis le dernier enregistrement ? */
const isDirty = () => currentDoc() !== state.savedDoc;

/** Garde la copie de travail dans le navigateur. */
function persist() {
  saveDocument(localStorage, currentDoc());
  saveSession(localStorage, { fileName: state.fileName, dirty: isDirty() });
}

function applyChange(nextDoc) {
  if (nextDoc === currentDoc()) return;
  state.history = commit(state.history, nextDoc);
  persist();
  requestRender();
}

function setHistory(next) {
  if (next === state.history) return;
  state.history = next;
  state.chainStart = null;
  persist();
  requestRender();
}

// --- Fichiers : nouveau, ouvrir, enregistrer -------------------------------

/** Remplace le plan courant ; l'historique d'annulation repart à zéro. */
function loadPlan(doc, fileName, fileHandle) {
  state.history = createHistory(doc);
  state.savedDoc = doc;
  state.fileName = fileName;
  state.fileHandle = fileHandle;
  state.chainStart = null;
  state.viewport = centerOn(state.viewport, planCenter(doc), state.size.width, state.size.height);
  persist();
  requestRender();
}

/** Centre des extrémités du plan (l'origine si le plan est vide). */
function planCenter(doc) {
  const points = endpoints(doc);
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
  loadPlan(createDocument(), null, null);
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
      const { doc, skipped } = parsePlan(picked.text);
      loadPlan(doc, picked.name, picked.handle);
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
    state.chainStart = null;
    const doc = currentDoc(); // la version effectivement écrite
    const text = serializePlan(doc);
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

    state.savedDoc = doc;
    persist();
  });
}

function endChain() {
  state.chainStart = null;
  requestRender();
}

function setTool(tool) {
  state.tool = tool;
  state.chainStart = null;
  requestRender();
}

function handlePrimaryClick() {
  const input = pointerInput();
  if (!input) return;
  const doc = currentDoc();

  switch (state.tool) {
    case Tool.LINE:
    case Tool.WALL: {
      const { chainStart } = state;
      if (!chainStart) {
        state.chainStart = input.point;
      } else if (samePoint(chainStart, input.point)) {
        state.chainStart = null; // second clic au même endroit : on termine
      } else {
        applyChange(
          state.tool === Tool.LINE
            ? addLine(doc, chainStart, input.point)
            : addWall(doc, chainStart, input.point, state.wallThickness),
        );
        state.chainStart = input.point;
      }
      break;
    }
    case Tool.DOOR:
    case Tool.WINDOW: {
      const candidate = openingCandidate(input);
      if (!candidate) break;
      const { type, ...fields } = candidate.opening;
      applyChange(type === ElementType.DOOR ? addDoor(doc, fields) : addWindow(doc, fields));
      break;
    }
    case Tool.ERASE: {
      const id = hitTest(doc, input.raw, HIT_PX / state.viewport.scale);
      if (id !== null) applyChange(removeElement(doc, id));
      break;
    }
  }
  requestRender();
}

// --- Rendu -----------------------------------------------------------------
const renderGrid = createGridRenderer(document.getElementById('layer-grid'));
const plan = createPlanRenderer(document.getElementById('layer-content'));
let renderedDoc = null;

const snapMarker = document.createElementNS(SVG_NS, 'path');
snapMarker.setAttribute('class', 'snap-marker');
const measureLabel = document.createElementNS(SVG_NS, 'text');
measureLabel.setAttribute('class', 'measure');
measureLabel.setAttribute('text-anchor', 'middle');
overlayLayer.append(snapMarker, measureLabel);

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

function drawSnapMarker(input) {
  if (!input || !isChainTool(state.tool)) {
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
function drawPreview(input) {
  const { tool, chainStart, viewport, unitSystem } = state;
  let elements = [];
  let findWall = () => null;
  let measure = null;

  if (input && chainStart && isChainTool(tool) && !samePoint(chainStart, input.point)) {
    elements =
      tool === Tool.WALL
        ? [{ type: ElementType.WALL, a: chainStart, b: input.point, thickness: state.wallThickness }]
        : [{ type: ElementType.LINE, a: chainStart, b: input.point }];
    measure = { a: chainStart, b: input.point };
  } else if (input && (tool === Tool.DOOR || tool === Tool.WINDOW)) {
    const candidate = openingCandidate(input);
    if (candidate) {
      elements = [candidate.opening];
      findWall = () => candidate.wall;
    }
  }

  previewLayer.setAttribute('transform', viewportTransform(viewport));
  previewLayer.replaceChildren(buildPlanNodes(elements, findWall));

  if (measure) {
    const mid = worldToScreen(viewport, {
      x: (measure.a.x + measure.b.x) / 2,
      y: (measure.a.y + measure.b.y) / 2,
    });
    measureLabel.setAttribute('x', mid.x);
    measureLabel.setAttribute('y', mid.y - 10);
    measureLabel.textContent = formatLength(distance(measure.a, measure.b), unitSystem);
  } else {
    measureLabel.textContent = '';
  }
}

function render() {
  const { viewport, unitSystem, size } = state;
  const doc = currentDoc();
  const spacing = gridSpacing(viewport.scale, unitSystem);

  renderGrid(viewport, spacing, size.width, size.height);
  plan.setViewport(viewport);
  if (doc !== renderedDoc) {
    plan.render(doc);
    renderedDoc = doc;
  }

  const input = pointerInput();
  drawSnapMarker(input);
  drawPreview(input);
  plan.highlight(
    input && state.tool === Tool.ERASE ? hitTest(doc, input.raw, HIT_PX / viewport.scale) : null,
  );

  const shown = input && isChainTool(state.tool) ? input.point : input?.raw;
  statusX.value = shown ? formatLength(shown.x, unitSystem) : '—';
  statusY.value = shown ? formatLength(shown.y, unitSystem) : '—';
  statusGrid.value = formatLength(spacing.minor, unitSystem);
  statusHint.textContent = `${TOOL_HINTS[state.tool]} · ${NAV_HINT}`;

  const name = displayName(state.fileName);
  const dirty = isDirty();
  docName.textContent = `— ${name}`;
  docName.classList.toggle('is-dirty', dirty);
  docName.title = dirty ? 'Modifications non enregistrées' : '';
  document.title = `${dirty ? '• ' : ''}${name} — Plan ventilation`;

  btnUnits.textContent = unitSystem === UnitSystem.IMPERIAL ? 'Impérial (pi-po)' : 'Métrique (mm)';
  btnUndo.disabled = !canUndo(state.history);
  btnRedo.disabled = !canRedo(state.history);
  for (const button of toolButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.tool === state.tool));
  }
}

// --- Listes déroulantes (dimensions) ---------------------------------------

/** Remplit une liste de longueurs ; les libellés suivent l'unité choisie. */
function fillLengthSelect(select, values, selected) {
  select.replaceChildren(
    ...values.map((mm) => {
      const option = document.createElement('option');
      option.value = String(mm);
      option.textContent = formatLength(mm, state.unitSystem);
      option.selected = mm === selected;
      return option;
    }),
  );
}

function refreshSelects() {
  fillLengthSelect(selThickness, WALL_THICKNESSES, state.wallThickness);
  fillLengthSelect(selDoorWidth, DOOR_WIDTHS, state.doorWidth);
  fillLengthSelect(selWindowWidth, WINDOW_WIDTHS, state.windowWidth);
}

function bindSelect(select, key) {
  select.addEventListener('change', () => {
    state[key] = Number(select.value);
    select.blur(); // rend les raccourcis clavier au dessin
    requestRender();
  });
}
bindSelect(selThickness, 'wallThickness');
bindSelect(selDoorWidth, 'doorWidth');
bindSelect(selWindowWidth, 'windowWidth');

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

  if (event.button === 2) endChain();
  else if (event.button === 0) handlePrimaryClick();
});

svg.addEventListener('contextmenu', (event) => event.preventDefault());

svg.addEventListener('pointermove', (event) => {
  state.pointerScreen = localPoint(event);
  state.shiftDown = event.shiftKey;

  const { panning } = state;
  if (panning && panning.pointerId === event.pointerId) {
    state.viewport = pan(state.viewport, event.clientX - panning.lastX, event.clientY - panning.lastY);
    panning.lastX = event.clientX;
    panning.lastY = event.clientY;
  }
  requestRender();
});

function endPan(event) {
  if (state.panning?.pointerId !== event.pointerId) return;
  state.panning = null;
  svg.classList.remove('is-panning');
}
svg.addEventListener('pointerup', endPan);
svg.addEventListener('pointercancel', endPan);

svg.addEventListener('pointerleave', () => {
  if (state.panning) return; // la capture garde le curseur pendant un pan
  state.pointerScreen = null;
  requestRender();
});

const TOOL_KEYS = { KeyL: Tool.LINE, KeyM: Tool.WALL, KeyP: Tool.DOOR, KeyF: Tool.WINDOW, KeyG: Tool.ERASE };

/** Les raccourcis ne s'appliquent pas pendant la saisie dans un champ. */
const isTypingTarget = (target) => target instanceof HTMLElement && target.matches('input, select, textarea');

window.addEventListener('keydown', (event) => {
  if (isTypingTarget(event.target)) return;

  if (event.key === 'Shift') {
    state.shiftDown = true;
    requestRender();
    return;
  }

  if (event.ctrlKey || event.metaKey) {
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) {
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
    }
    return;
  }
  if (event.altKey) return;

  if (event.code === 'Space') {
    event.preventDefault(); // évite le défilement de la page
    state.spaceDown = true;
  } else if (event.key === 'Escape') {
    endChain();
  } else if (event.code === 'KeyR' && state.tool === Tool.DOOR) {
    state.doorHinge = state.doorHinge === 'start' ? 'end' : 'start';
    requestRender();
  } else if (TOOL_KEYS[event.code]) {
    setTool(TOOL_KEYS[event.code]);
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

for (const button of toolButtons) onButton(button, () => setTool(button.dataset.tool));
onButton(btnNew, newPlan);
onButton(btnOpen, openPlan);
onButton(btnSave, () => savePlan(false));
onButton(btnSaveAs, () => savePlan(true));
onButton(btnUndo, () => setHistory(undo(state.history)));
onButton(btnRedo, () => setHistory(redo(state.history)));

onButton(btnUnits, () => {
  state.unitSystem =
    state.unitSystem === UnitSystem.IMPERIAL ? UnitSystem.METRIC : UnitSystem.IMPERIAL;
  refreshSelects();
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

refreshSelects();
