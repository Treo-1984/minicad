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
import { gridSpacing, snapPoint } from './core/geometry/grid.js';
import { constrainOrtho, distance, nearestPoint } from './core/geometry/segment.js';
import {
  downloadText,
  pickPlanToOpen,
  pickSaveTarget,
  supportsFileHandles,
  writeToHandle,
} from './core/io/fileAccess.js';
import { displayName, parsePlan, PlanFileError, serializePlan, withPlanExtension } from './core/io/planFile.js';
import { createDocument, elementFinder, setInfo, snapPoints } from './core/model/document.js';
import { canRedo, canUndo, commit, createHistory, redo, undo } from './core/model/history.js';
import { loadDocument, loadSession, saveDocument, saveSession } from './core/model/storage.js';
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

registerCommonTool(eraseTool);

const ZOOM_SENSITIVITY = 0.0015;
const SNAP_PX = 10; // rayon d'accrochage aux extrémités, en pixels
const HIT_PX = 8; //   tolérance de sélection, en pixels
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
const restoredDoc = loadDocument(localStorage);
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

  history: createHistory(restoredDoc),
  /** Nom du fichier ouvert (avec extension), ou null pour un plan sans titre. */
  fileName: restoredSession.fileName,
  /** Accès au fichier sur le disque (Chrome/Edge), pour réenregistrer sans redemander. */
  fileHandle: null,
  // Un plan sans titre qui contient des éléments n'a jamais été enregistré.
  savedDoc:
    restoredSession.dirty || (!restoredSession.fileName && restoredDoc.elements.length > 0)
      ? null
      : restoredDoc,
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
};

const currentDoc = () => state.history.present;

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
 * Échap : termine d'abord l'action en cours ; si rien n'est en cours,
 * désélectionne l'outil, quel que soit l'onglet.
 */
function escape() {
  if (hasToolSession()) {
    resetToolSession();
  } else if (state.toolId !== null) {
    state.toolId = null;
    state.toolSession = {};
    refreshRibbon();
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

const textEditor = createTextEditor(document.querySelector('.drawing'));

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
  state.toolSession = {};
  persist();
  requestRender();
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
  optionsOf(currentTool())[optionId] = value;
  refreshRibbon();
}

// --- Cartouche (nom du projet, adresse) --------------------------------------

const titleBlock = createTitleBlock(document.getElementById('title-block'), (fields) =>
  applyChange(setInfo(currentDoc(), fields)),
);

// --- Fichiers : nouveau, ouvrir, enregistrer -------------------------------

/** Remplace le plan courant ; l'historique d'annulation repart à zéro. */
function loadPlan(doc, fileName, fileHandle) {
  state.history = createHistory(doc);
  state.savedDoc = doc;
  state.fileName = fileName;
  state.fileHandle = fileHandle;
  state.toolSession = {};
  state.viewport = centerOn(state.viewport, planCenter(doc), state.size.width, state.size.height);
  persist();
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
    state.toolSession = {};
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
  if (doc !== renderedDoc) {
    plan.render(doc);
    titleBlock.update(doc.info);
    renderedDoc = doc;
  }

  const ctx = toolContext();
  drawSnapMarker(tool, ctx?.input);
  drawPreview(tool, ctx);
  plan.highlight(ctx ? (tool.highlight?.(ctx) ?? null) : null);

  const shown = ctx ? (tool.snaps ? ctx.input.point : ctx.input.raw) : null;
  statusX.value = shown ? formatLength(shown.x, unitSystem) : '—';
  statusY.value = shown ? formatLength(shown.y, unitSystem) : '—';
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
    resetToolSession();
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
    } else if (key === 'p') {
      event.preventDefault(); // sinon le navigateur imprime l'écran tel quel
      openPrintDialog();
    }
    return;
  }
  if (event.altKey) return;

  if (event.code === 'Space') {
    event.preventDefault(); // évite le défilement de la page
    state.spaceDown = true;
  } else if (event.key === 'Escape') {
    escape();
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
