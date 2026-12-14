/**
 * Point d'entrée : relie l'état de l'application, les événements du
 * navigateur et le rendu.
 *
 * Principe : les événements modifient l'état, puis demandent un rendu.
 * Le rendu lit l'état et met l'écran à jour. On ne dessine jamais
 * directement depuis un gestionnaire d'événement.
 */

import { gridSpacing, snapPoint } from './geometry/grid.js';
import { formatLength, UnitSystem } from './units/units.js';
import { createGridRenderer } from './view/gridRenderer.js';
import { centerOn, createViewport, pan, screenToWorld, worldToScreen, zoomAt } from './view/viewport.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ZOOM_SENSITIVITY = 0.0015;

// --- Éléments du DOM -------------------------------------------------------
const svg = document.getElementById('canvas');
const overlayLayer = document.getElementById('layer-overlay');
const statusX = document.getElementById('status-x');
const statusY = document.getElementById('status-y');
const statusGrid = document.getElementById('status-grid');
const btnUnits = document.getElementById('btn-units');
const btnCenter = document.getElementById('btn-center');

// --- État de l'application -------------------------------------------------
const state = {
  viewport: createViewport({ scale: 0.1 }), // 0,1 px/mm ≈ 10 m sur 1000 px
  unitSystem: UnitSystem.IMPERIAL,
  /** Position du curseur accrochée à la grille (mm), ou null hors du dessin. */
  cursor: null,
  /** Dernière position écran du curseur, pour recalculer l'accrochage. */
  cursorScreen: null,
  size: { width: 0, height: 0 },
  panning: null, // { pointerId, lastX, lastY } pendant un déplacement de vue
  spaceDown: false,
};

// --- Rendu -----------------------------------------------------------------
const renderGrid = createGridRenderer(document.getElementById('layer-grid'));

const snapMarker = document.createElementNS(SVG_NS, 'path');
snapMarker.setAttribute('class', 'snap-marker');
overlayLayer.append(snapMarker);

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

function render() {
  const { viewport, unitSystem, size } = state;
  const spacing = gridSpacing(viewport.scale, unitSystem);

  renderGrid(viewport, spacing, size.width, size.height);

  // Le point accroché dépend du pas de grille, qui dépend du zoom : on le
  // recalcule à chaque rendu.
  state.cursor = state.cursorScreen
    ? snapPoint(screenToWorld(viewport, state.cursorScreen), spacing.minor)
    : null;

  if (state.cursor) {
    const p = worldToScreen(viewport, state.cursor);
    const r = 6;
    snapMarker.setAttribute('d', `M${p.x - r} ${p.y}H${p.x + r}M${p.x} ${p.y - r}V${p.y + r}`);
    statusX.value = formatLength(state.cursor.x, unitSystem);
    statusY.value = formatLength(state.cursor.y, unitSystem);
  } else {
    snapMarker.setAttribute('d', '');
    statusX.value = '—';
    statusY.value = '—';
  }

  statusGrid.value = formatLength(spacing.minor, unitSystem);
  btnUnits.textContent = unitSystem === UnitSystem.IMPERIAL ? 'Impérial (pi-po)' : 'Métrique (mm)';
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
  const isMiddle = event.button === 1;
  const isSpaceDrag = event.button === 0 && state.spaceDown;
  if (!isMiddle && !isSpaceDrag) return;

  event.preventDefault(); // évite le défilement automatique du bouton du milieu
  svg.setPointerCapture(event.pointerId);
  state.panning = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY };
  svg.classList.add('is-panning');
});

svg.addEventListener('pointermove', (event) => {
  state.cursorScreen = localPoint(event);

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
  state.cursorScreen = null;
  requestRender();
});

window.addEventListener('keydown', (event) => {
  if (event.code === 'Space' && event.target === document.body) {
    event.preventDefault(); // évite le défilement de la page
    state.spaceDown = true;
  }
});
window.addEventListener('keyup', (event) => {
  if (event.code === 'Space') state.spaceDown = false;
});

btnUnits.addEventListener('click', () => {
  state.unitSystem =
    state.unitSystem === UnitSystem.IMPERIAL ? UnitSystem.METRIC : UnitSystem.IMPERIAL;
  requestRender();
});

btnCenter.addEventListener('click', () => {
  state.viewport = centerOn(state.viewport, { x: 0, y: 0 }, state.size.width, state.size.height);
  requestRender();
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
