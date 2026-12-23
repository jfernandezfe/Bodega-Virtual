import { createCamera as createViewCamera, screenDeltaToWorld as convertScreenDeltaToWorld } from './js/camera.js';
import { drawLine as drawCanvasLine, polygon as drawCanvasPolygon, project3D as projectCanvasPoint } from './js/canvas.js';
import { distanceToSegment, formatNumber, pointInPolygon, rulerTickStep } from './js/utils.js';
import {
  cellsInsideRegion as selectCellsInsideRegion,
  floorAvailableArea as calculateFloorAvailableArea,
  floorBoundaryEdges as calculateFloorBoundaryEdges,
  floorCells as calculateFloorCells,
  intersectionRegions as calculateIntersectionRegions,
  regionAvailableArea as calculateRegionAvailableArea
} from './js/floor.js';
import { findProductPlacement, productCodeExists, productDimensionError, productFitsFloor, productOverlaps } from './js/products.js';
import { setupWarehouseFileHandlers } from './js/warehouse-file.js';
import { keepShelfOnFloor, shelfBounds, shelfCorners, shelfFitsRoom, shelfOverlapsArea, shelvesOverlap } from './js/shelves.js';
import { findShelfPlacement, renumberShelvesForInsertion } from './js/shelf-manager.js';
import { drawDimensionLabel, drawWarehouseFloor, drawWarehousePerson, drawWarehouseWalls } from './js/renderer.js';

const canvas = document.getElementById('floorCanvas');
const ctx = canvas.getContext('2d');
const lengthInput = document.getElementById('lengthInput');
const widthInput = document.getElementById('widthInput');
const wallHeightInput = document.getElementById('wallHeightInput');
const areaValue = document.getElementById('areaValue');
const areaFormula = document.getElementById('areaFormula');
const settingsPanel = document.getElementById('settingsPanel');

const view = { angle: -0.68, elevation: 0.83, zoom: 1, dragging: false, panning: false, panX: 0, panY: 0, lastX: 0, lastY: 0 };
let targetZoom = view.zoom;
let zoomFrame = null;
let targetAngle = view.angle;
let targetElevation = view.elevation;
let cameraFrame = null;
let length = 9.6;
let width = 6;
let wallHeight = 3;
let pixelRatio = 1;

const shelves = [];
let person = null;
const personPointer = { dragging: false, lastX: 0, lastY: 0 };
const shelfLevelPointer = { draggingIndex: null, lastY: 0 };
let selectedShelfLevelIndex = null;
let selectedShelfId = null;
let hoveredShelfId = null;
let hoveredLevelIndex = null;
let nextShelfId = 1;
let focusedShelfId = null;
let focusedLevelIndex = null;
let focusedCameraAngle = 0;
let focusedCameraElevation = 0.04;
let targetFocusedCameraAngle = focusedCameraAngle;
let targetFocusedCameraElevation = focusedCameraElevation;
let focusedCameraFrame = null;
const exitShelfViewButton = document.getElementById('exitShelfView');
const levelViewInfo = document.getElementById('levelViewInfo');
const WALL_CLEARANCE = 0.02;
const shelfPointer = { draggingId: null, lastX: 0, lastY: 0 };
const rulerPointer = { dragging: null, lastX: 0, lastY: 0 };
let rulersVisible = false;
let rulersReversed = false;
let centimetersVisible = true;
let rulerXOffsetZ = 0.2;
let rulerZOffsetX = 0.2;
let removedFloorAreas = [];
let markedIntersection = null;
let markedIntersectionAxis = null;
let hoveredRulerPoint = null;
let pointPlacementMode = false;
let floorAreaPicking = false;
const intersectionPointer = { dragging: false, axis: null, lastX: 0, lastY: 0 };
let hoveredFloorArea = null;
let selectedFloorArea = null;
const markIntersectionButton = document.getElementById('markIntersection');
const selectFloorAreaButton = document.getElementById('selectFloorArea');
const deleteFloorAreaButton = document.getElementById('deleteFloorArea');
const floorEditStatus = document.getElementById('floorEditStatus');
const toggleRulersButton = document.getElementById('toggleRulers');
const reverseRulersButton = document.getElementById('reverseRulers');
const toggleCentimetersButton = document.getElementById('toggleCentimeters');
const shelfInputs = {
  length: document.getElementById('shelfLength'),
  width: document.getElementById('shelfWidth'),
  height: document.getElementById('shelfHeight'),
  levels: document.getElementById('shelfLevels'),
  x: document.getElementById('shelfX'),
  z: document.getElementById('shelfZ')
};
const shelfPanel = document.getElementById('shelfPanel');
const productPanelWindow = document.getElementById('productPanelWindow');
let productPanelCloseTimer = null;
const shelfLockButton = document.getElementById('shelfLockButton');
const duplicateShelfButton = document.getElementById('duplicateShelfButton');
const shelfNameInput = document.getElementById('shelfName');
const shelfIdentifierInput = document.getElementById('shelfIdentifier');
let nextProductId = 1;
let selectedProductId = null;
let hoveredProductId = null;
const productPointer = { draggingId: null, lastX: 0, lastY: 0 };
const productLabelButton = document.getElementById('productLabelButton');
const productInputs = {
  code: document.getElementById('productCode'),
  name: document.getElementById('productName'),
  color: document.getElementById('productColor'),
  length: document.getElementById('productLength'),
  width: document.getElementById('productWidth'),
  height: document.getElementById('productHeight')
};
const addProductButton = document.getElementById('addProduct');
const deleteProductButton = document.getElementById('deleteProduct');
const productValidationMessage = document.getElementById('productValidationMessage');
const productSearchForm = document.getElementById('productSearchForm');
const productSearchInput = document.getElementById('productSearchInput');
const productSearchStatus = document.getElementById('productSearchStatus');
const clearProductSearchButton = document.getElementById('clearProductSearch');
let productSearchTarget = null;
let productSearchFlight = null;
let productSearchCameraPose = null;
let productSearchFrame = null;

function floorCells() {
  return calculateFloorCells(length, width, markedIntersection, markedIntersectionAxis, removedFloorAreas);
}

function floorAvailableArea() {
  return calculateFloorAvailableArea(floorCells());
}

function intersectionRegions() {
  return calculateIntersectionRegions(length, width, markedIntersection);
}

function cellsInsideRegion(region) {
  return selectCellsInsideRegion(region, floorCells());
}

function regionAvailableArea(region) {
  return calculateRegionAvailableArea(region, floorCells());
}

function updateFloorEditControls(message = '') {
  const canMark = rulersVisible && focusedShelfId === null;
  const preciseIntersection = Boolean(markedIntersection && markedIntersectionAxis === 'intersection'
    && Math.abs(markedIntersection.x - rulerZOffsetX) < 1e-6
    && Math.abs(markedIntersection.z - rulerXOffsetZ) < 1e-6);
  markIntersectionButton.disabled = !canMark;
  markIntersectionButton.classList.toggle('is-active', pointPlacementMode);
  markIntersectionButton.textContent = pointPlacementMode
    ? 'Cancelar punto'
    : markedIntersection ? 'Reubicar punto' : 'Añadir punto';
  selectFloorAreaButton.hidden = !canMark || !preciseIntersection;
  selectFloorAreaButton.disabled = !canMark || !preciseIntersection;
  selectFloorAreaButton.textContent = floorAreaPicking ? 'Cancelar selección' : 'Seleccionar área';
  selectFloorAreaButton.classList.toggle('is-active', floorAreaPicking);
  deleteFloorAreaButton.hidden = !floorAreaPicking;
  deleteFloorAreaButton.disabled = !selectedFloorArea;
  floorEditStatus.hidden = !floorAreaPicking && !pointPlacementMode && !message;
  floorEditStatus.textContent = message || (pointPlacementMode
    ? 'Haz clic sobre un reglón para colocar el punto; para activar el recorte, ajústalo al cruce amarillo.'
    : floorAreaPicking
      ? selectedFloorArea
        ? `Sector seleccionado: ${formatNumber(regionAvailableArea(selectedFloorArea) * 1000000)} mm² disponibles. Pulsa “Eliminar sector” para recortarlo.`
        : hoveredFloorArea
          ? `Sector bajo el cursor: ${formatNumber(regionAvailableArea(hoveredFloorArea) * 1000000)} mm² disponibles. Haz clic para seleccionarlo.`
          : 'Vista superior: coloca el cursor sobre un sector delimitado por los reglones y el punto.'
      : markedIntersection
        ? 'Punto colocado. Al quedar en el cruce amarillo podrás seleccionar sectores para recortar.'
        : 'Coloca el cursor sobre uno de los cuatro sectores del suelo.');
  canvas.classList.toggle('floor-area-picking', floorAreaPicking);
  canvas.classList.toggle('intersection-point-placing', pointPlacementMode);
}

function updateDimensions() {
  const newLength = Number(lengthInput.value);
  const newWidth = Number(widthInput.value);
  const newWallHeight = Number(wallHeightInput.value);
  if (Number.isFinite(newLength) && newLength >= 1 && newLength <= 100) length = newLength;
  if (Number.isFinite(newWidth) && newWidth >= 1 && newWidth <= 100) width = newWidth;
  if (Number.isFinite(newWallHeight) && newWallHeight >= 1 && newWallHeight <= 30) wallHeight = newWallHeight;
  areaValue.textContent = formatNumber(floorAvailableArea());
  areaFormula.textContent = `${formatNumber(length)} × ${formatNumber(width)} m · superficie disponible`;
  draw();
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(rect.width * pixelRatio);
  const pixelHeight = Math.round(rect.height * pixelRatio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  draw();
}

function project(x, z, camera) {
  return project3D(x, 0, z, camera);
}

function project3D(x, y, z, camera) {
  return projectCanvasPoint(x, y, z, camera, { angle: view.angle, elevation: view.elevation, targetX: length / 2, targetZ: width / 2 });
}

function polygon(points, fill, stroke, lineWidth = 1) {
  drawCanvasPolygon(ctx, points, fill, stroke, lineWidth);
}

function drawLine(a, b, color, lineWidth = 1) {
  drawCanvasLine(ctx, a, b, color, lineWidth);
}

function shelfLevelY(shelf, level) {
  if (level === -1) return 0;
  if (Array.isArray(shelf.levelPositions) && shelf.levelPositions.length === shelf.levels) {
    return shelf.levelPositions[level] * shelf.height;
  }
  if (shelf.levels === 1) return Math.min(0.12, shelf.height / 2);
  return 0.08 + (shelf.height - 0.16) * level / (shelf.levels - 1);
}

function ensureShelfLevelPositions(shelf) {
  if (Array.isArray(shelf.levelPositions) && shelf.levelPositions.length === shelf.levels) return;
  shelf.levelPositions = Array.from({ length: shelf.levels }, (_, index) => {
    const y = shelf.levels === 1
      ? Math.min(0.12, shelf.height / 2)
      : 0.08 + (shelf.height - 0.16) * index / (shelf.levels - 1);
    return y / shelf.height;
  });
}

function moveShelfLevel(shelf, level, deltaY) {
  ensureShelfLevelPositions(shelf);
  const originalY = shelf.levelPositions[level] * shelf.height;
  const camera = currentCamera;
  if (!camera) return;
  const center = project3D(shelf.x, originalY, shelf.z, camera);
  const pixelsPerMeter = camera.focal / center.depth * Math.max(0.1, Math.cos(camera.elevation));
  const gap = Math.min(0.08, Math.max(0.005, (shelf.height - 0.16) / Math.max(1, shelf.levels - 1) * 0.5));
  const thickness = Math.min(0.04, shelf.height / 5);
  const productsOnLevel = productLevelItems(shelf, level);
  const tallestProduct = productsOnLevel.reduce((height, product) => Math.max(height, product.height || 0), 0);
  const productsBelow = level > 0 ? productLevelItems(shelf, level - 1) : [];
  const tallestProductBelow = productsBelow.reduce((height, product) => Math.max(height, product.height || 0), 0);
  const minY = level > 0
    ? Math.max(
      shelf.levelPositions[level - 1] * shelf.height + gap,
      shelf.levelPositions[level - 1] * shelf.height + 0.025 + tallestProductBelow + thickness / 2
    )
    : 0.08;
  const maxY = level < shelf.levels - 1
    ? Math.min(
      shelf.levelPositions[level + 1] * shelf.height - gap,
      shelf.levelPositions[level + 1] * shelf.height - thickness / 2 - 0.025 - tallestProduct
    )
    : shelf.height - 0.08;
  const nextY = Math.max(minY, Math.min(maxY, originalY - deltaY / pixelsPerMeter));
  shelf.levelPositions[level] = nextY / shelf.height;
}

function deleteShelfLevel(shelf, level) {
  if (!shelf || shelf.locked || level === null || level < 0 || level >= shelf.levels) return;
  if (shelf.levels <= 1) {
    document.getElementById('shelfSelectionHint').textContent = 'La repisa debe conservar al menos un piso.';
    return;
  }
  ensureShelfLevelPositions(shelf);
  shelf.levelPositions.splice(level, 1);
  shelf.levels--;
  if (shelf.products) {
    const shiftedProducts = {};
    Object.entries(shelf.products).forEach(([key, products]) => {
      const oldLevel = Number(key);
      if (oldLevel === level) return;
      shiftedProducts[oldLevel > level ? oldLevel - 1 : oldLevel] = products;
    });
    shelf.products = shiftedProducts;
  }
  selectedProductId = null;
  selectedShelfLevelIndex = null;
  shelfLevelPointer.draggingIndex = null;
  document.getElementById('shelfSelectionHint').textContent = 'Piso eliminado. Los pisos restantes conservan su posición.';
  syncShelfPanel();
  draw();
}

function hasShelfCollision(shelf) {
  return shelves.some(other => other.id !== shelf.id && shelvesOverlap(shelf, other))
    || removedFloorAreas.some(area => shelfOverlapsArea(shelf, area));
}

function moveShelfBy(shelf, deltaX, deltaZ) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(deltaX), Math.abs(deltaZ)) / 0.1));
  const stepX = deltaX / steps;
  const stepZ = deltaZ / steps;
  for (let i = 0; i < steps; i++) {
    const candidate = { ...shelf, x: shelf.x + stepX, z: shelf.z + stepZ };
    keepShelfOnFloor(candidate, length, width, WALL_CLEARANCE);
    if (hasShelfCollision(candidate)) break;
    shelf.x = candidate.x;
    shelf.z = candidate.z;
  }
}

function addShelfCuboid(faces, shelf, centerX, centerY, centerZ, sizeX, sizeY, sizeZ) {
  const angle = shelf.rotation * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const local = [
    [-sizeX / 2, -sizeY / 2, -sizeZ / 2], [sizeX / 2, -sizeY / 2, -sizeZ / 2],
    [sizeX / 2, -sizeY / 2, sizeZ / 2], [-sizeX / 2, -sizeY / 2, sizeZ / 2],
    [-sizeX / 2, sizeY / 2, -sizeZ / 2], [sizeX / 2, sizeY / 2, -sizeZ / 2],
    [sizeX / 2, sizeY / 2, sizeZ / 2], [-sizeX / 2, sizeY / 2, sizeZ / 2]
  ];
  const points = local.map(([x, y, z]) => project3D(centerX + x * cos - z * sin, centerY + y, centerZ + x * sin + z * cos, activeCamera));
  const sides = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  const colors = ['#a9b7b2', '#d7e2dd', '#93a69f', '#9eafa9', '#82968f', '#b8c7c1'];
  sides.forEach((side, index) => {
    const face = side.map(pointIndex => points[pointIndex]);
    faces.push({ points: face, depth: face.reduce((sum, point) => sum + point.depth, 0) / face.length, fill: colors[index], selected: shelf.id === selectedShelfId, hovered: shelf.id === hoveredShelfId, locked: shelf.locked });
  });
}

let activeCamera = null;
function drawShelves(camera) {
  if (!shelves.length) return;
  activeCamera = camera;
  const faces = [];
  shelves.filter(shelf => focusedShelfId === null || shelf.id === focusedShelfId).forEach(shelf => {
    const post = Math.min(0.08, shelf.width / 10, shelf.length / 10);
    const dropOffset = shelf.dropOffset || 0;
    const corners = shelfCorners(shelf);
    if (focusedShelfId !== null) {
      const groundCorners = shelfLevelSurfaceCorners(shelf, -1, camera);
      faces.push({ points: groundCorners, depth: groundCorners.reduce((sum, point) => sum + point.depth, 0) / groundCorners.length, fill: 'rgba(216,229,223,.72)', selected: false, hovered: false, locked: true });
    }
    corners.forEach(corner => addShelfCuboid(faces, shelf, corner.x, shelf.height / 2 + dropOffset, corner.z, post, shelf.height, post));
    drawShelfProducts(shelf, -1, camera, faces);
    for (let level = 0; level < shelf.levels; level++) {
      const y = shelfLevelY(shelf, level);
      addShelfCuboid(faces, shelf, shelf.x, y + dropOffset, shelf.z, shelf.length, Math.min(0.04, shelf.height / 5), shelf.width);
      drawShelfProducts(shelf, level, camera, faces);
    }
  });
  faces.sort((a, b) => b.depth - a.depth);
  faces.forEach(face => {
    if (face.product) {
      const searchHighlighted = productSearchTarget?.product.id === face.product.id;
      polygon(face.points, face.fill, searchHighlighted ? '#b42318' : face.product.id === selectedProductId ? '#073f36' : 'rgba(35,49,61,.65)', searchHighlighted || face.product.id === selectedProductId ? 2 : 0.8);
      if (searchHighlighted) {
        const blink = 0.5 + 0.5 * Math.sin(performance.now() / 260);
        polygon(face.points, `rgba(239, 68, 68, ${0.18 + blink * 0.32})`, null);
      }
      return;
    }
    const highlighted = focusedShelfId === null && !face.locked && (face.selected || face.hovered);
    const outline = '#078d75';
    polygon(face.points, face.fill, highlighted ? outline : 'rgba(55,78,72,.48)', highlighted ? 1.8 : 0.7);
  });
  shelves.filter(shelf => focusedShelfId === null || shelf.id === focusedShelfId).forEach(shelf => {
    drawShelfProductLabels(shelf, -1, camera);
    for (let level = 0; level < shelf.levels; level++) drawShelfProductLabels(shelf, level, camera);
  });
  if (focusedShelfId !== null) {
    const shelf = shelves.find(item => item.id === focusedShelfId);
    if (shelf && selectedShelfLevelIndex !== null) drawShelfLevelOutline(shelf, selectedShelfLevelIndex, camera);
    else if (shelf && hoveredLevelIndex !== null) drawShelfLevelOutline(shelf, hoveredLevelIndex, camera);
  }
}

function shelfLevelSurfaceCorners(shelf, level, camera) {
  const thickness = Math.min(0.04, shelf.height / 5);
  const y = level === -1 ? 0.003 : shelfLevelY(shelf, level) + thickness / 2 + 0.003;
  const angle = shelf.rotation * Math.PI / 180;
  const point = (localX, localZ) => project3D(
    shelf.x + localX * Math.cos(angle) - localZ * Math.sin(angle),
    y,
    shelf.z + localX * Math.sin(angle) + localZ * Math.cos(angle),
    camera
  );
  return [
    point(-shelf.length / 2, -shelf.width / 2),
    point(shelf.length / 2, -shelf.width / 2),
    point(shelf.length / 2, shelf.width / 2),
    point(-shelf.length / 2, shelf.width / 2)
  ];
}

function drawShelfLevelOutline(shelf, level, camera) {
  polygon(shelfLevelSurfaceCorners(shelf, level, camera), null, '#078d75', 2);
}

function productLevelItems(shelf, level) {
  if (!shelf.products || typeof shelf.products !== 'object') shelf.products = {};
  if (!Array.isArray(shelf.products[level])) shelf.products[level] = [];
  return shelf.products[level];
}

function currentProductShelf() {
  return focusedShelfId === null ? null : shelves.find(item => item.id === focusedShelfId) || null;
}

function currentProductItems() {
  const shelf = currentProductShelf();
  return shelf && focusedLevelIndex !== null ? productLevelItems(shelf, focusedLevelIndex) : [];
}

function selectedProduct() {
  return currentProductItems().find(product => product.id === selectedProductId) || null;
}

function drawShelfProducts(shelf, level, camera, combinedFaces = null) {
  const items = productLevelItems(shelf, level);
  const faces = [];
      items.forEach(product => {
    const bottomY = (level === -1 ? 0.003 : shelfLevelY(shelf, level) + 0.025) + (product.dropOffset || 0);

    const angle = shelf.rotation * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const corners = [
      [-product.length / 2, 0, -product.width / 2], [product.length / 2, 0, -product.width / 2],
      [product.length / 2, 0, product.width / 2], [-product.length / 2, 0, product.width / 2],
      [-product.length / 2, product.height, -product.width / 2], [product.length / 2, product.height, -product.width / 2],
      [product.length / 2, product.height, product.width / 2], [-product.length / 2, product.height, product.width / 2]
    ].map(([x, y, z]) => project3D(
      shelf.x + (product.x + x) * cos - (product.z + z) * sin,
      bottomY + y,
      shelf.z + (product.x + x) * sin + (product.z + z) * cos,
      camera
    ));
    const shade = (hex, factor) => {
      const value = Number.parseInt(hex.slice(1), 16);
      const channel = shift => Math.max(0, Math.min(255, Math.round(((value >> shift) & 255) * factor)));
      return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`;
    };
    [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]].forEach((indices, faceIndex) => {
      const points = indices.map(index => corners[index]);
      faces.push({ points, depth: points.reduce((sum, point) => sum + point.depth, 0) / points.length, fill: shade(product.color, [0.72, 1.12, 0.82, 0.9, 0.65, 0.78][faceIndex]), product });
    });
  });
  if (combinedFaces) {
    combinedFaces.push(...faces);
    return;
  }
  faces.sort((a, b) => b.depth - a.depth);
  faces.forEach(face => polygon(face.points, face.fill, face.product.id === selectedProductId ? '#073f36' : 'rgba(35,49,61,.65)', face.product.id === selectedProductId ? 2 : 0.8));
  drawShelfProductLabels(shelf, level, camera);
}

function drawShelfProductLabels(shelf, level, camera) {
  productLevelItems(shelf, level).forEach(product => {
    if (!product.showLabel) return;
    const center = project3D(shelf.x + product.x, shelfLevelY(shelf, level) + product.height + 0.04 + (product.dropOffset || 0), shelf.z + product.z, camera);
    const label = product.code;
    ctx.font = '600 9px DM Sans, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const labelWidth = Math.min(130, ctx.measureText(label).width + 10);
    ctx.fillStyle = 'rgba(255,255,255,.94)';
    ctx.strokeStyle = product.id === selectedProductId ? '#078d75' : 'rgba(52,73,94,.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(center.x - labelWidth / 2, center.y - 8, labelWidth, 16, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#26323e';
    ctx.fillText(label, center.x, center.y, labelWidth - 6);
  });
}

function findProductAt(shelf, level, x, y) {
  const items = productLevelItems(shelf, level);
  for (let index = items.length - 1; index >= 0; index--) {
    const product = items[index];
    const angle = shelf.rotation * Math.PI / 180;
    const corners = [
      [-product.length / 2, -product.width / 2], [product.length / 2, -product.width / 2],
      [product.length / 2, product.width / 2], [-product.length / 2, product.width / 2]
    ].map(([dx, dz]) => project3D(
      shelf.x + (product.x + dx) * Math.cos(angle) - (product.z + dz) * Math.sin(angle),
      shelfLevelY(shelf, level) + product.height + 0.03 + (product.dropOffset || 0),
      shelf.z + (product.x + dx) * Math.sin(angle) + (product.z + dz) * Math.cos(angle),
      currentCamera
    ));
    if (pointInPolygon(x, y, corners)) return product;
  }
  return null;
}

function readProductDimensions() {
  return {
    length: Number(productInputs.length.value) / 100,
    width: Number(productInputs.width.value) / 100,
    height: Number(productInputs.height.value) / 100
  };
}

function updateProductDimensionFeedback() {
  const shelf = currentProductShelf();
  const isLevelView = Boolean(shelf && focusedLevelIndex !== null);
  const error = isLevelView
    ? productDimensionError(shelf, focusedLevelIndex, readProductDimensions())
    : '';
  productValidationMessage.textContent = error;
  addProductButton.disabled = !isLevelView || Boolean(error);
}

function syncProductPanel() {
  const shelf = currentProductShelf();
  const levelViewOpen = Boolean(shelf && focusedLevelIndex !== null);
  if (levelViewOpen) {
    clearTimeout(productPanelCloseTimer);
    productPanelCloseTimer = null;
    if (productPanelWindow.hidden) {
      productPanelWindow.hidden = false;
      requestAnimationFrame(() => productPanelWindow.classList.add('is-open'));
    }
  } else if (!productPanelWindow.hidden && productPanelCloseTimer === null) {
    productPanelWindow.classList.remove('is-open');
    productPanelCloseTimer = setTimeout(() => {
      productPanelWindow.hidden = true;
      productPanelCloseTimer = null;
    }, 240);
  }
  shelfPanel.classList.toggle('is-level-view', levelViewOpen);
  const enabled = levelViewOpen;
  const product = enabled ? selectedProduct() : null;
  deleteProductButton.disabled = !product;
  productInputs.code.disabled = !product;
  productInputs.name.disabled = !product;
  productInputs.color.disabled = !product;
  productInputs.length.disabled = !enabled;
  productInputs.width.disabled = !enabled;
  productInputs.height.disabled = !enabled;
  if (product) {
    if (document.activeElement !== productInputs.code) productInputs.code.value = product.code;
    if (document.activeElement !== productInputs.name) productInputs.name.value = product.name;
    if (document.activeElement !== productInputs.color) productInputs.color.value = product.color;
    if (document.activeElement !== productInputs.length) productInputs.length.value = Math.round(product.length * 100);
    if (document.activeElement !== productInputs.width) productInputs.width.value = Math.round(product.width * 100);
    if (document.activeElement !== productInputs.height) productInputs.height.value = Math.round(product.height * 100);
  } else {
    productInputs.code.value = '';
    productInputs.name.value = '';
  }
  updateProductDimensionFeedback();
}

function createProduct() {
  const shelf = currentProductShelf();
  if (!shelf || focusedLevelIndex === null) return;
  const dimensions = readProductDimensions();
  const dimensionError = productDimensionError(shelf, focusedLevelIndex, dimensions);
  if (dimensionError) {
    productValidationMessage.textContent = dimensionError;
    return;
  }
  const items = productLevelItems(shelf, focusedLevelIndex);
  const product = {
    id: nextProductId,
    code: `SKU-${String(nextProductId).padStart(4, '0')}`,
    name: `Producto ${String(nextProductId).padStart(2, '0')}`,
    color: '#2f80ed',
    showLabel: false,
    ...dimensions,
    x: 0,
    z: 0
  };
  const placement = findProductPlacement(product, items, shelf);
  if (!placement) {
    document.getElementById('shelfSelectionHint').textContent = 'No hay espacio libre en este piso para agregar el producto.';
    return;
  }
  Object.assign(product, placement);
  nextProductId++;
  items.push(product);
  selectedProductId = product.id;
  syncProductPanel();
  animateProductDrop(product);
  draw();
}

function animateProductDrop(product) {
  const startedAt = performance.now();
  const duration = 700;
  const fallHeight = 1.6;
  product.dropOffset = fallHeight;

  function frame(now) {
    const progress = Math.min(1, (now - startedAt) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    product.dropOffset = fallHeight * (1 - eased);
    draw();
    if (progress < 1) requestAnimationFrame(frame);
    else {
      delete product.dropOffset;
      draw();
    }
  }

  requestAnimationFrame(frame);
}

function drawShelfLevelSurface(shelf, level, camera) {
  activeCamera = camera;
  const thickness = level === -1 ? 0 : Math.min(0.04, shelf.height / 5);
  const y = level === -1 ? 0.003 : shelfLevelY(shelf, level) + thickness / 2 + 0.003;
  const angle = shelf.rotation * Math.PI / 180;
  const point = (localX, localZ) => project3D(
    shelf.x + localX * Math.cos(angle) - localZ * Math.sin(angle),
    y,
    shelf.z + localX * Math.sin(angle) + localZ * Math.cos(angle),
    camera
  );
  const corners = shelfLevelSurfaceCorners(shelf, level, camera);
  polygon(corners, '#e2e9e6', '#718a80', 1.5);

  ctx.save();
  ctx.beginPath();
  corners.forEach((corner, index) => index ? ctx.lineTo(corner.x, corner.y) : ctx.moveTo(corner.x, corner.y));
  ctx.closePath();
  ctx.clip();
  for (let x = -shelf.length / 2; x <= shelf.length / 2 + 0.001; x += 0.25) {
    const major = Math.abs(x - Math.round(x)) < 0.001;
    drawLine(point(x, -shelf.width / 2), point(x, shelf.width / 2), major ? 'rgba(43,91,77,.30)' : 'rgba(43,91,77,.13)', major ? 1 : 0.6);
  }
  for (let z = -shelf.width / 2; z <= shelf.width / 2 + 0.001; z += 0.25) {
    const major = Math.abs(z - Math.round(z)) < 0.001;
    drawLine(point(-shelf.length / 2, z), point(shelf.length / 2, z), major ? 'rgba(43,91,77,.30)' : 'rgba(43,91,77,.13)', major ? 1 : 0.6);
  }
  ctx.restore();
  drawShelfProducts(shelf, level, camera);
  const highlighted = selectedShelfLevelIndex === level || hoveredLevelIndex === level;
  polygon(corners, null, highlighted ? '#078d75' : '#718a80', selectedShelfLevelIndex === level ? 2.5 : highlighted ? 2 : 1.5);
}

function drawRuler(camera, axis, offset, dimension, roomCrossDimension) {
  const alongX = axis === 'x';
  const start = alongX ? project3D(0, 0, offset, camera) : project3D(offset, 0, 0, camera);
  const end = alongX ? project3D(dimension, 0, offset, camera) : project3D(offset, 0, dimension, camera);
  const middle = alongX ? project3D(dimension / 2, 0, offset, camera) : project3D(offset, 0, dimension / 2, camera);
  const adjacent = alongX ? project3D(dimension / 2 + 0.1, 0, offset, camera) : project3D(offset, 0, dimension / 2 + 0.1, camera);
  const pixelsPerMeter = Math.hypot(adjacent.x - middle.x, adjacent.y - middle.y) * 10;
  const farView = pixelsPerMeter < 6;
  const lodMultiplier = farView ? 4 : pixelsPerMeter < 12 ? 2 : 1;
  const baseTickStep = centimetersVisible ? rulerTickStep(pixelsPerMeter, dimension) : 1;
  const tickStep = baseTickStep * lodMultiplier;
  const labelEvery = farView ? 20 : pixelsPerMeter >= 90 ? 1 : pixelsPerMeter >= 45 ? 2 : pixelsPerMeter >= 18 ? 5 : pixelsPerMeter >= 9 ? 10 : 20;
  const color = alongX ? '#f04438' : '#00a884';
  const crossSign = offset < roomCrossDimension / 2 ? 1 : -1;
  const tickLength = Math.max(0.06, Math.min(0.16, 8 / Math.max(pixelsPerMeter, 1)));
  const pointAt = value => alongX
    ? project3D(value, 0, offset, camera)
    : project3D(offset, 0, value, camera);
  const tickEndAt = (value, markType) => {
    const length = markType === 'meter' ? tickLength : markType === 'decimeter' ? tickLength * 0.78 : tickLength * 0.45;
    return alongX
      ? project3D(value, 0, Math.max(0, Math.min(roomCrossDimension, offset + crossSign * length)), camera)
      : project3D(Math.max(0, Math.min(roomCrossDimension, offset + crossSign * length)), 0, value, camera);
  };

  ctx.save();
  ctx.lineCap = 'round';
  drawLine(start, end, 'rgba(255,255,255,.98)', 8);
  drawLine(start, end, color, 3.2);

  const meterPath = new Path2D();
  const decimeterPath = new Path2D();
  const centimeterPath = new Path2D();
  const count = Math.ceil(dimension / tickStep);
  for (let index = 0; index <= count; index++) {
    const value = Math.min(dimension, index * tickStep);
    const point = pointAt(value);
    const isMeter = Math.abs(value - Math.round(value)) < 0.001;
    const isDecimeter = centimetersVisible && Math.abs(value * 10 - Math.round(value * 10)) < 0.001;
    const markType = isMeter ? 'meter' : isDecimeter ? 'decimeter' : 'centimeter';
    const tickEnd = tickEndAt(value, markType);
    const path = isMeter ? meterPath : isDecimeter ? decimeterPath : centimeterPath;
    path.moveTo(point.x, point.y);
    path.lineTo(tickEnd.x, tickEnd.y);
  }

  if (centimetersVisible && !farView) {
    ctx.strokeStyle = 'rgba(47,63,73,.48)';
    ctx.lineWidth = 0.8;
    ctx.stroke(centimeterPath);
    ctx.strokeStyle = 'rgba(35,52,62,.86)';
    ctx.lineWidth = 1.5;
    ctx.stroke(decimeterPath);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.stroke(meterPath);

  ctx.font = '600 9px DM Sans, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let meter = 0; meter <= dimension; meter += labelEvery) {
    const labelPosition = rulersReversed ? dimension - meter : meter;
    const labelPoint = alongX
      ? project3D(labelPosition, 0, Math.max(0, Math.min(roomCrossDimension, offset + crossSign * 0.28)), camera)
      : project3D(Math.max(0, Math.min(roomCrossDimension, offset + crossSign * 0.28)), 0, labelPosition, camera);
    const label = centimetersVisible && !farView ? `${meter} m · ${meter * 100} cm` : `${meter} m`;
    const labelWidth = ctx.measureText(label).width + 8;
    ctx.fillStyle = 'rgba(255,255,255,.94)';
    ctx.strokeStyle = `${color}66`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(labelPoint.x - labelWidth / 2, labelPoint.y - 8, labelWidth, 16, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#40505c';
    ctx.fillText(label, labelPoint.x, labelPoint.y);
  }
  ctx.restore();
}

function drawRulers(camera) {
  if (!rulersVisible || focusedShelfId !== null) return;
  rulerXOffsetZ = Math.max(0.05, Math.min(width - 0.05, rulerXOffsetZ));
  rulerZOffsetX = Math.max(0.05, Math.min(length - 0.05, rulerZOffsetX));
  drawRuler(camera, 'x', rulerXOffsetZ, length, width);
  drawRuler(camera, 'z', rulerZOffsetX, width, length);
}

function closestRulerPoint(x, y, maxDistance = 11) {
  if (!currentCamera) return null;
  const candidates = [
    { axis: 'x', start: project3D(0, 0, rulerXOffsetZ, currentCamera), end: project3D(length, 0, rulerXOffsetZ, currentCamera) },
    { axis: 'z', start: project3D(rulerZOffsetX, 0, 0, currentCamera), end: project3D(rulerZOffsetX, 0, width, currentCamera) }
  ].map(candidate => {
    const dx = candidate.end.x - candidate.start.x;
    const dy = candidate.end.y - candidate.start.y;
    const fraction = Math.max(0, Math.min(1, ((x - candidate.start.x) * dx + (y - candidate.start.y) * dy) / (dx * dx + dy * dy || 1)));
    const nearestX = candidate.start.x + fraction * dx;
    const nearestY = candidate.start.y + fraction * dy;
    return { ...candidate, fraction, distance: Math.hypot(x - nearestX, y - nearestY) };
  }).sort((a, b) => a.distance - b.distance);
  const nearest = candidates[0];
  if (!nearest || nearest.distance > maxDistance) return null;

  const cross = project3D(rulerZOffsetX, 0, rulerXOffsetZ, currentCamera);
  if (Math.hypot(x - cross.x, y - cross.y) <= 11) {
    return { point: { x: rulerZOffsetX, z: rulerXOffsetZ }, axis: 'intersection' };
  }
  return nearest.axis === 'x'
    ? { point: { x: nearest.fraction * length, z: rulerXOffsetZ }, axis: 'x' }
    : { point: { x: rulerZOffsetX, z: nearest.fraction * width }, axis: 'z' };
}

function drawIntersectionPoint(camera) {
  if (!rulersVisible || focusedShelfId !== null) return;
  const marker = markedIntersection || (pointPlacementMode && hoveredRulerPoint ? hoveredRulerPoint.point : null);
  const markerAxis = markedIntersection ? markedIntersectionAxis : hoveredRulerPoint?.axis;
  if (!marker) return;

  const point = project3D(marker.x, 0, marker.z, camera);
  const isAtCrossing = markerAxis === 'intersection';
  const top = { x: point.x, y: point.y - 6 };
  const right = { x: point.x + 5, y: point.y - 1 };
  const front = { x: point.x, y: point.y + 5 };
  const left = { x: point.x - 5, y: point.y - 1 };
  const center = { x: point.x, y: point.y - 1 };
  const dark = isAtCrossing ? '#a86a00' : '#075e83';
  const light = isAtCrossing ? '#ffe36a' : '#8de5ef';
  const mid = isAtCrossing ? '#ffc928' : '#23a8cf';

  polygon([top, right, center, left], light, dark, 0.8);
  polygon([left, center, front], mid, dark, 0.8);
  polygon([center, right, front], isAtCrossing ? '#e9a900' : '#087fba', dark, 0.8);
  ctx.beginPath();
  ctx.arc(point.x, point.y + 1, 1.2, 0, Math.PI * 2);
  ctx.fillStyle = dark;
  ctx.fill();
}

function findIntersectionPointAt(x, y) {
  if (!markedIntersection || !currentCamera || !rulersVisible || focusedShelfId !== null) return false;
  const point = project3D(markedIntersection.x, 0, markedIntersection.z, currentCamera);
  return Math.hypot(x - point.x, y - point.y) <= 13;
}

function findFloorAreaAt(x, y) {
  for (const region of intersectionRegions()) {
    if (!regionAvailableArea(region)) continue;
    const corners = [
      project3D(region.x1, 0, region.z1, currentCamera),
      project3D(region.x2, 0, region.z1, currentCamera),
      project3D(region.x2, 0, region.z2, currentCamera),
      project3D(region.x1, 0, region.z2, currentCamera)
    ];
    if (pointInPolygon(x, y, corners)) return region;
  }
  return null;
}

function removeHoveredFloorArea() {
  if (!floorAreaPicking || !selectedFloorArea) return;
  const region = { ...selectedFloorArea };
  const affectedCells = cellsInsideRegion(region);
  const blockingShelf = shelves.some(shelf => affectedCells.some(cell => shelvesOverlap(shelf, {
    id: -1, x: (cell.x1 + cell.x2) / 2, z: (cell.z1 + cell.z2) / 2,
    length: cell.x2 - cell.x1, width: cell.z2 - cell.z1, rotation: 0
  })));
  const blockingPerson = person && affectedCells.some(cell => person.x >= cell.x1 && person.x <= cell.x2 && person.z >= cell.z1 && person.z <= cell.z2);
  if (blockingShelf || blockingPerson) {
    updateFloorEditControls(blockingShelf ? 'No se puede eliminar: primero mueve o elimina las repisas que ocupan este sector.' : 'No se puede eliminar: primero mueve o quita la persona de referencia.');
    return;
  }
  if (regionAvailableArea(region) >= floorAvailableArea() - 1e-8) {
    updateFloorEditControls('No se puede eliminar el último sector disponible de la bodega.');
    return;
  }
  removedFloorAreas.push(region);
  hoveredFloorArea = null;
  selectedFloorArea = null;
  updateFloorEditControls('Sector eliminado; el contorno del suelo y los muros se actualizaron.');
  updateDimensions();
  draw();
}

function findRulerAt(x, y) {
  if (!rulersVisible || focusedShelfId !== null) return null;
  const xStart = project3D(0, 0, rulerXOffsetZ, currentCamera);
  const xEnd = project3D(length, 0, rulerXOffsetZ, currentCamera);
  const zStart = project3D(rulerZOffsetX, 0, 0, currentCamera);
  const zEnd = project3D(rulerZOffsetX, 0, width, currentCamera);
  const xDistance = distanceToSegment(x, y, xStart, xEnd);
  const zDistance = distanceToSegment(x, y, zStart, zEnd);
  if (Math.min(xDistance, zDistance) > 11) return null;
  return xDistance <= zDistance ? 'x' : 'z';
}

function floorBoundaryEdges() {
  return calculateFloorBoundaryEdges(floorCells());
}

function floorOutlineEdges() {
  const epsilon = 1e-6;
  return floorBoundaryEdges().flatMap(edge => {
    const vertical = Math.abs(edge.a.x - edge.b.x) < epsilon;
    const fixed = vertical ? edge.a.x : edge.a.z;
    const start = vertical ? Math.min(edge.a.z, edge.b.z) : Math.min(edge.a.x, edge.b.x);
    const end = vertical ? Math.max(edge.a.z, edge.b.z) : Math.max(edge.a.x, edge.b.x);
    const breaks = [start, end];

    removedFloorAreas.forEach(area => {
      const matchesBoundary = vertical
        ? Math.abs(fixed - area.x1) < epsilon || Math.abs(fixed - area.x2) < epsilon
        : Math.abs(fixed - area.z1) < epsilon || Math.abs(fixed - area.z2) < epsilon;
      if (!matchesBoundary) return;
      const areaStart = vertical ? area.z1 : area.x1;
      const areaEnd = vertical ? area.z2 : area.x2;
      if (areaStart > start + epsilon && areaStart < end - epsilon) breaks.push(areaStart);
      if (areaEnd > start + epsilon && areaEnd < end - epsilon) breaks.push(areaEnd);
    });

    breaks.sort((a, b) => a - b);
    const uniqueBreaks = breaks.filter((value, index) => index === 0 || value - breaks[index - 1] > epsilon);
    return uniqueBreaks.slice(0, -1).flatMap((segmentStart, index) => {
      const segmentEnd = uniqueBreaks[index + 1];
      const middle = (segmentStart + segmentEnd) / 2;
      const bordersRemovedArea = removedFloorAreas.some(area => {
        const matchesBoundary = vertical
          ? Math.abs(fixed - area.x1) < epsilon || Math.abs(fixed - area.x2) < epsilon
          : Math.abs(fixed - area.z1) < epsilon || Math.abs(fixed - area.z2) < epsilon;
        const areaStart = vertical ? area.z1 : area.x1;
        const areaEnd = vertical ? area.z2 : area.x2;
        return matchesBoundary && middle >= areaStart - epsilon && middle <= areaEnd + epsilon;
      });
      if (bordersRemovedArea) return [];
      return [{
        ...edge,
        a: vertical ? { x: fixed, z: segmentStart } : { x: segmentStart, z: fixed },
        b: vertical ? { x: fixed, z: segmentEnd } : { x: segmentEnd, z: fixed }
      }];
    });
  });
}

function drawProductSearchGuide() {
  if (productSearchTarget && productSearchFrame === null) {
    productSearchFrame = requestAnimationFrame(animateProductSearch);
  }
}

function drawProductSearchHighlight(camera) {
  const target = productSearchTarget;
  if (!target) return;

  const { shelf, product, level } = target;
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 260);
  const shelfBottom = shelfCorners(shelf, 0).map(point => project3D(point.x, point.y, point.z, camera));
  const shelfTop = shelfCorners(shelf, shelf.height).map(point => project3D(point.x, point.y, point.z, camera));

  ctx.save();
  ctx.beginPath();
  shelfBottom.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
  ctx.closePath();
  shelfTop.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
  ctx.closePath();
  for (let index = 0; index < 4; index++) {
    ctx.moveTo(shelfBottom[index].x, shelfBottom[index].y);
    ctx.lineTo(shelfTop[index].x, shelfTop[index].y);
  }
  ctx.strokeStyle = `rgba(239, 48, 58, ${0.55 + pulse * 0.35})`;
  ctx.lineWidth = 3;
  ctx.shadowColor = '#ff2638';
  ctx.shadowBlur = 12 + pulse * 12;
  ctx.stroke();
  ctx.restore();

  const angle = shelf.rotation * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const bottomY = (level === -1 ? 0.003 : shelfLevelY(shelf, level) + 0.025) + (product.dropOffset || 0);
  const localCorners = [
    [-product.length / 2, 0, -product.width / 2], [product.length / 2, 0, -product.width / 2],
    [product.length / 2, 0, product.width / 2], [-product.length / 2, 0, product.width / 2],
    [-product.length / 2, product.height, -product.width / 2], [product.length / 2, product.height, -product.width / 2],
    [product.length / 2, product.height, product.width / 2], [-product.length / 2, product.height, product.width / 2]
  ];
  const points = localCorners.map(([x, y, z]) => project3D(
    shelf.x + (product.x + x) * cos - (product.z + z) * sin,
    bottomY + y,
    shelf.z + (product.x + x) * sin + (product.z + z) * cos,
    camera
  ));
  const faces = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
  ctx.save();
  ctx.shadowColor = '#ff1f35';
  ctx.shadowBlur = 18 + pulse * 16;
  faces.forEach(face => {
    polygon(face.map(index => points[index]), `rgba(255, 36, 52, ${0.24 + pulse * 0.2})`, `rgba(190, 12, 30, ${0.85 + pulse * 0.15})`, 2.5);
  });
  ctx.restore();
}

function draw() {
  if (!canvas.width || !canvas.height) return;
  const w = canvas.width / pixelRatio;
  const h = canvas.height / pixelRatio;
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const background = ctx.createLinearGradient(0, 0, w, h);
  background.addColorStop(0, '#ffffff');
  background.addColorStop(.62, '#f7f9fa');
  background.addColorStop(1, '#edf1f3');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);

  const maxDimension = Math.max(length, width);
  const distance = maxDimension * 1.45 + 7;
  const camera = createCamera(w, h);
  if (focusedShelfId !== null) {
    const focusedShelf = shelves.find(shelf => shelf.id === focusedShelfId);
    if (focusedShelf && focusedLevelIndex !== null) drawShelfLevelSurface(focusedShelf, focusedLevelIndex, camera);
    else drawShelves(camera);
    return;
  }
  const cells = floorCells();
  if (!cells.length) return;
  drawWarehouseFloor({ ctx, cells, length, width, camera, canvasWidth: w, canvasHeight: h, project, drawLine });

  const highlightedFloorArea = selectedFloorArea || hoveredFloorArea;
  if (floorAreaPicking && highlightedFloorArea) {
    cellsInsideRegion(highlightedFloorArea).forEach(cell => {
      const points = [project(cell.x1, cell.z1, camera), project(cell.x2, cell.z1, camera), project(cell.x2, cell.z2, camera), project(cell.x1, cell.z2, camera)];
      polygon(points, 'rgba(67, 177, 238, .43)', '#168bd0', 1.5);
    });
  }
  drawWarehouseWalls({ ctx, edges: floorBoundaryEdges(), wallHeight, camera, project3D, polygon, drawLine });
  drawShelves(camera);
  drawRulers(camera);
  if (person) drawWarehousePerson({ ctx, person, camera, project3D });
  drawIntersectionPoint(camera);
  drawDimensionLabel(ctx, project(length / 2, 0, camera), `${formatNumber(length)} m`, w, h);
  drawDimensionLabel(ctx, project(0, width / 2, camera), `${formatNumber(width)} m`, w, h);
  drawProductSearchHighlight(camera);
  drawProductSearchGuide();
}

function createCamera(w, h, zoom = view.zoom, cameraView = {}) {
  const camera = createViewCamera(w, h, {
    shelves,
    focusedShelfId,
    focusedLevelIndex,
    shelfLevelY,
    zoom,
    floorAreaPicking,
    markedIntersection,
    markedIntersectionAxis,
    length,
    roomWidth: width,
    focusedCameraAngle,
    focusedCameraElevation,
    angle: cameraView.angle ?? view.angle,
    elevation: cameraView.elevation ?? view.elevation,
    panX: cameraView.panX ?? view.panX,
    panY: view.panY
  });
  if (productSearchCameraPose) Object.assign(camera, productSearchCameraPose);
  return camera;
}

function enterShelfView(shelf) {
  focusedShelfId = shelf.id;
  focusedLevelIndex = null;
  selectedShelfLevelIndex = null;
  hoveredLevelIndex = null;
  focusedCameraAngle = -shelf.rotation * Math.PI / 180;
  focusedCameraElevation = 0.04;
  targetFocusedCameraAngle = focusedCameraAngle;
  targetFocusedCameraElevation = focusedCameraElevation;
  view.zoom = 1;
  targetZoom = 1;
  exitShelfViewButton.textContent = '← Volver al plano de bodega';
  exitShelfViewButton.hidden = false;
  levelViewInfo.textContent = 'Haz doble clic en la superficie a nivel del suelo para colocar productos bajo la repisa.';
  levelViewInfo.hidden = false;
  syncProductPanel();
  draw();
}

function enterShelfLevelView(shelf, level) {
  focusedShelfId = shelf.id;
  focusedLevelIndex = level;
  selectedShelfLevelIndex = null;
  hoveredLevelIndex = null;
  focusedCameraAngle = -shelf.rotation * Math.PI / 180;
  focusedCameraElevation = 1.35;
  targetFocusedCameraAngle = focusedCameraAngle;
  targetFocusedCameraElevation = focusedCameraElevation;
  view.zoom = 1;
  targetZoom = 1;
  const spacing = shelf.levels > 1 ? `${formatNumber((shelf.height - 0.16) / (shelf.levels - 1))} m` : 'no aplica';
  levelViewInfo.textContent = level === -1
    ? `Suelo hipotético de bodega · ${formatNumber(shelf.length)} × ${formatNumber(shelf.width)} m · Superficie plana sin relieve`
    : `Piso ${level + 1} de ${shelf.levels} · ${formatNumber(shelf.length)} × ${formatNumber(shelf.width)} m · Separación vertical: ${spacing}`;
  levelViewInfo.hidden = false;
  selectedProductId = null;
  syncProductPanel();
  exitShelfViewButton.textContent = '← Volver a la repisa';
  exitShelfViewButton.hidden = false;
  draw();
}

function exitShelfView() {
  selectedShelfLevelIndex = null;
  shelfLevelPointer.draggingIndex = null;
  if (focusedLevelIndex !== null) {
    focusedLevelIndex = null;
    selectedProductId = null;
    syncProductPanel();
    levelViewInfo.textContent = 'Haz doble clic en la superficie a nivel del suelo para colocar productos bajo la repisa.';
    levelViewInfo.hidden = false;
    exitShelfViewButton.textContent = '← Volver al plano de bodega';
  } else {
    focusedShelfId = null;
    exitShelfViewButton.hidden = true;
    levelViewInfo.hidden = true;
  }
  view.zoom = 1;
  targetZoom = 1;
  syncProductPanel();
  draw();
}

exitShelfViewButton.addEventListener('click', exitShelfView);

function animateProductSearch(now) {
  if (!productSearchTarget) {
    productSearchFrame = null;
    return;
  }
  if (productSearchFlight) {
    const flight = productSearchFlight;
    const progress = Math.min(1, (now - flight.startedAt) / flight.duration);
    const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - ((-2 * progress + 2) ** 3) / 2;
    const interpolate = (from, to) => from + (to - from) * eased;
    view.zoom = interpolate(flight.fromZoom, flight.toZoom);
    view.panX = interpolate(flight.fromPanX, flight.toPanX);
    view.panY = interpolate(flight.fromPanY, flight.toPanY);
    view.angle = interpolate(flight.fromAngle, flight.toAngle);
    view.elevation = interpolate(flight.fromElevation, flight.toElevation);
    productSearchCameraPose = {
      targetX: interpolate(flight.fromPose.targetX, flight.toPose.targetX),
      targetY: interpolate(flight.fromPose.targetY, flight.toPose.targetY),
      targetZ: interpolate(flight.fromPose.targetZ, flight.toPose.targetZ),
      distance: interpolate(flight.fromPose.distance, flight.toPose.distance)
    };
    if (progress >= 1) {
      view.zoom = flight.toZoom;
      view.panX = flight.toPanX;
      view.panY = flight.toPanY;
      view.angle = flight.toAngle;
      view.elevation = flight.toElevation;
      productSearchCameraPose = { ...flight.toPose };
      targetAngle = flight.toAngle;
      targetElevation = flight.toElevation;
      productSearchFlight = null;
    }
  }
  draw();
  productSearchFrame = requestAnimationFrame(animateProductSearch);
}

function startProductSearch(code) {
  const query = code.trim().toLocaleLowerCase();
  productSearchStatus.classList.remove('is-error');
  if (!query) {
    productSearchStatus.textContent = 'Escribe el código del producto que quieres encontrar.';
    return;
  }
  const matches = shelves.flatMap(shelf => Object.entries(shelf.products || {}).flatMap(([level, items]) =>
    (Array.isArray(items) ? items : []).filter(product => product.code.trim().toLocaleLowerCase().includes(query))
      .map(product => ({ shelf, product, level: Number(level) }))
  ));
  if (!matches.length) {
    productSearchStatus.classList.add('is-error');
    productSearchStatus.textContent = `No se encontró ningún producto con el código «${code.trim()}».`;
    return;
  }
  if (matches.length > 1) {
    productSearchStatus.classList.add('is-error');
    productSearchStatus.textContent = `Hay ${matches.length} coincidencias. Escribe más caracteres para precisar el código.`;
    return;
  }

  const match = matches[0];
  const shelf = match.shelf;
  const angleRadians = shelf.rotation * Math.PI / 180;
  const frontNormal = { x: -Math.sin(angleRadians), z: Math.cos(angleRadians) };
  const roomRayDistance = direction => {
    const xDistance = direction.x > 1e-6 ? (length - shelf.x) / direction.x
      : direction.x < -1e-6 ? -shelf.x / direction.x : Infinity;
    const zDistance = direction.z > 1e-6 ? (width - shelf.z) / direction.z
      : direction.z < -1e-6 ? -shelf.z / direction.z : Infinity;
    return Math.min(xDistance, zDistance);
  };
  const oppositeNormal = { x: -frontNormal.x, z: -frontNormal.z };
  const towardRoom = roomRayDistance(frontNormal) >= roomRayDistance(oppositeNormal) ? frontNormal : oppositeNormal;
  const shelfAngle = Math.atan2(towardRoom.x, towardRoom.z);
  const wallDistance = roomRayDistance(towardRoom);
  const searchDistance = Math.max(0.15, Math.min(wallDistance - 0.08, shelf.width / 2 + Math.max(0.3, Math.min(2.5, (wallDistance - shelf.width / 2) * 0.7))));
  const canvasWidth = canvas.width / pixelRatio;
  const canvasHeight = canvas.height / pixelRatio;
  const fitFocal = Math.min(canvasWidth * 0.72 / shelf.length, canvasHeight * 0.72 / shelf.height) * searchDistance;
  const fitZoom = Math.max(0.5, Math.min(40, fitFocal / (Math.min(canvasWidth, canvasHeight) * 1.1)));
  const fromPose = currentCamera
    ? { targetX: currentCamera.targetX, targetY: currentCamera.targetY, targetZ: currentCamera.targetZ, distance: currentCamera.distance }
    : { targetX: length / 2, targetY: 0, targetZ: width / 2, distance: Math.max(length, width) * 1.45 + 7 };
  const toPose = { targetX: shelf.x, targetY: shelf.height / 2, targetZ: shelf.z, distance: searchDistance };
  productSearchCameraPose = { ...fromPose };
  focusedShelfId = null;
  focusedLevelIndex = null;
  selectedShelfLevelIndex = null;
  hoveredLevelIndex = null;
  selectedProductId = match.product.id;
  exitShelfViewButton.hidden = true;
  levelViewInfo.hidden = true;
  syncProductPanel();
  productSearchTarget = match;
  productSearchStatus.textContent = `Encontrado: ${match.product.code} · ${match.shelf.name || match.shelf.identifier}. Vista frontal ampliada; producto y repisa resaltados.`;

  if (zoomFrame !== null) cancelAnimationFrame(zoomFrame);
  zoomFrame = null;
  const targetZoom = fitZoom;
  const targetAngle = shelfAngle;
  const targetElevation = 0.16;
  productSearchFlight = {
    startedAt: performance.now(),
    duration: 2100,
    fromZoom: view.zoom,
    toZoom: targetZoom,
    fromPanX: view.panX,
    toPanX: 0,
    fromPanY: view.panY,
    toPanY: 0,
    fromAngle: view.angle,
    toAngle: targetAngle,
    fromElevation: view.elevation,
    toElevation: targetElevation,
    fromPose,
    toPose
  };
  if (productSearchFrame !== null) cancelAnimationFrame(productSearchFrame);
  productSearchFrame = requestAnimationFrame(animateProductSearch);
}

productSearchForm.addEventListener('submit', event => {
  event.preventDefault();
  startProductSearch(productSearchInput.value);
});
clearProductSearchButton.addEventListener('click', () => {
  productSearchTarget = null;
  productSearchFlight = null;
  if (productSearchFrame !== null) cancelAnimationFrame(productSearchFrame);
  productSearchFrame = null;
  productSearchInput.value = '';
  productSearchStatus.textContent = '';
  productSearchStatus.classList.remove('is-error');
  draw();
});

function resetView() {
  productSearchCameraPose = null;
  view.angle = -0.68;
  view.elevation = 0.83;
  targetAngle = view.angle;
  targetElevation = view.elevation;
  view.zoom = 1;
  targetZoom = 1;
  view.panX = 0;
  view.panY = 0;
  draw();
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 && event.button !== 2) return;
  if (floorAreaPicking && event.button === 0) { view.dragging = false; view.panning = false; return; }
  event.preventDefault();
  view.dragging = event.button === 0;
  view.panning = event.button === 2;
  view.lastX = event.clientX;
  view.lastY = event.clientY;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (!view.dragging && !view.panning) return;
  const deltaX = event.clientX - view.lastX;
  const deltaY = event.clientY - view.lastY;
  view.lastX = event.clientX;
  view.lastY = event.clientY;
  if (focusedShelfId !== null) {
    targetFocusedCameraAngle -= deltaX * 0.004;
    targetFocusedCameraElevation = Math.max(-0.45, Math.min(Math.PI / 2, targetFocusedCameraElevation + deltaY * 0.003));
    if (focusedCameraFrame === null) focusedCameraFrame = requestAnimationFrame(animateFocusedCamera);
  } else if (view.panning) {
    view.panX += deltaX;
    view.panY += deltaY;
  } else {
    targetAngle -= deltaX * 0.004;
    targetElevation = Math.max(0, Math.min(Math.PI / 2, targetElevation + deltaY * 0.003));
    if (cameraFrame === null) cameraFrame = requestAnimationFrame(animateCamera);
  }
  draw();
});
function stopDragging() {
  view.dragging = false;
  view.panning = false;
}
canvas.addEventListener('pointerup', stopDragging);
canvas.addEventListener('pointercancel', stopDragging);
canvas.addEventListener('lostpointercapture', stopDragging);
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
function animateZoom() {
  const difference = targetZoom - view.zoom;
  if (Math.abs(difference) < 0.001) {
    view.zoom = targetZoom;
    zoomFrame = null;
    draw();
    return;
  }
  view.zoom += difference * 0.18;
  draw();
  zoomFrame = requestAnimationFrame(animateZoom);
}

function animateCamera() {
  const angleDifference = targetAngle - view.angle;
  const elevationDifference = targetElevation - view.elevation;
  if (Math.abs(angleDifference) < 0.001 && Math.abs(elevationDifference) < 0.001) {
    view.angle = targetAngle;
    view.elevation = targetElevation;
    cameraFrame = null;
    draw();
    return;
  }
  view.angle += angleDifference * 0.055;
  view.elevation += elevationDifference * 0.055;
  draw();
  cameraFrame = requestAnimationFrame(animateCamera);
}

function animateFocusedCamera() {
  const angleDifference = targetFocusedCameraAngle - focusedCameraAngle;
  const elevationDifference = targetFocusedCameraElevation - focusedCameraElevation;
  if (Math.abs(angleDifference) < 0.001 && Math.abs(elevationDifference) < 0.001) {
    focusedCameraAngle = targetFocusedCameraAngle;
    focusedCameraElevation = targetFocusedCameraElevation;
    focusedCameraFrame = null;
    draw();
    return;
  }
  focusedCameraAngle += angleDifference * 0.055;
  focusedCameraElevation += elevationDifference * 0.055;
  draw();
  focusedCameraFrame = requestAnimationFrame(animateFocusedCamera);
}

canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  const inLevelView = focusedShelfId !== null && focusedLevelIndex !== null;
  const zoomFactor = event.deltaY < 0 ? (inLevelView ? 1.16 : 1.12) : (inLevelView ? 0.86 : 0.89);
  const maxZoom = 40;
  targetZoom = Math.max(0.5, Math.min(maxZoom, targetZoom * zoomFactor));
  if (zoomFrame === null) zoomFrame = requestAnimationFrame(animateZoom);
}, { passive: false });

lengthInput.addEventListener('input', updateDimensions);
widthInput.addEventListener('input', updateDimensions);
wallHeightInput.addEventListener('input', updateDimensions);
lengthInput.addEventListener('change', () => { lengthInput.value = String(length); updateDimensions(); });
widthInput.addEventListener('change', () => { widthInput.value = String(width); updateDimensions(); });
wallHeightInput.addEventListener('change', () => { wallHeightInput.value = String(wallHeight); updateDimensions(); });
document.getElementById('resetView').addEventListener('click', resetView);
toggleRulersButton.addEventListener('click', () => {
  rulersVisible = !rulersVisible;
  toggleRulersButton.textContent = rulersVisible ? 'Ocultar reglones' : 'Mostrar reglones';
  toggleRulersButton.setAttribute('aria-pressed', String(rulersVisible));
  toggleRulersButton.classList.toggle('is-active', rulersVisible);
  reverseRulersButton.disabled = !rulersVisible;
  if (!rulersVisible) { floorAreaPicking = false; pointPlacementMode = false; hoveredFloorArea = null; selectedFloorArea = null; }
  updateFloorEditControls();
  draw();
});
reverseRulersButton.addEventListener('click', () => {
  rulersReversed = !rulersReversed;
  reverseRulersButton.textContent = rulersReversed ? 'Restaurar medidas' : 'Invertir medidas';
  reverseRulersButton.setAttribute('aria-pressed', String(rulersReversed));
  draw();
});
markIntersectionButton.addEventListener('click', () => {
  if (!rulersVisible || focusedShelfId !== null) return;
  if (pointPlacementMode) {
    pointPlacementMode = false;
  } else {
    pointPlacementMode = true;
    floorAreaPicking = false;
    hoveredFloorArea = null;
  }
  updateFloorEditControls();
  draw();
});
selectFloorAreaButton.addEventListener('click', () => {
  const preciseIntersection = markedIntersection && markedIntersectionAxis === 'intersection'
    && Math.abs(markedIntersection.x - rulerZOffsetX) < 1e-6
    && Math.abs(markedIntersection.z - rulerXOffsetZ) < 1e-6;
  if (!rulersVisible || focusedShelfId !== null || !preciseIntersection) return;
  floorAreaPicking = !floorAreaPicking;
  hoveredFloorArea = null;
  selectedFloorArea = null;
  updateFloorEditControls();
  draw();
});
deleteFloorAreaButton.addEventListener('click', removeHoveredFloorArea);
updateFloorEditControls();
toggleRulersButton.textContent = 'Mostrar reglones';
toggleRulersButton.setAttribute('aria-pressed', 'false');
toggleRulersButton.classList.remove('is-active');
reverseRulersButton.disabled = true;
reverseRulersButton.textContent = 'Invertir medidas';
reverseRulersButton.setAttribute('aria-pressed', 'false');
toggleCentimetersButton.addEventListener('click', () => {
  centimetersVisible = !centimetersVisible;
  toggleCentimetersButton.textContent = centimetersVisible ? 'Ocultar cm' : 'Mostrar cm';
  toggleCentimetersButton.setAttribute('aria-pressed', String(centimetersVisible));
  draw();
});
document.getElementById('minimizePanel').addEventListener('click', () => {
  settingsPanel.classList.toggle('is-minimized');
  document.getElementById('minimizePanel').setAttribute('aria-label', settingsPanel.classList.contains('is-minimized') ? 'Restaurar configuración' : 'Minimizar configuración');
});
if ('ResizeObserver' in window) new ResizeObserver(resizeCanvas).observe(document.querySelector('.app-shell'));
window.addEventListener('resize', resizeCanvas);
resizeCanvas();
updateDimensions();

function selectedShelf() {
  return shelves.find(shelf => shelf.id === selectedShelfId) || null;
}

function syncShelfPanel() {
  const shelf = selectedShelf();
  Object.values(shelfInputs).forEach(input => { input.disabled = !shelf || shelf.locked; });
  shelfNameInput.disabled = !shelf || shelf.locked;
  shelfIdentifierInput.value = shelf ? shelf.identifier : '';
  document.getElementById('rotateShelfLeft').disabled = !shelf || shelf.locked;
  document.getElementById('rotateShelfRight').disabled = !shelf || shelf.locked;
  document.getElementById('deleteShelf').disabled = !shelf || shelf.locked;
  shelfLockButton.hidden = !shelf;
  duplicateShelfButton.hidden = !shelf;
  shelfLockButton.classList.toggle('is-locked', Boolean(shelf && shelf.locked));
  shelfLockButton.classList.toggle('is-unlocked', Boolean(shelf && !shelf.locked));
  shelfNameInput.value = shelf ? shelf.name : '';
  if (shelf) {
    shelfLockButton.textContent = shelf.locked ? '🔓' : '🔒';
    shelfLockButton.setAttribute('aria-label', shelf.locked ? 'Desbloquear repisa' : 'Fijar repisa');
    shelfLockButton.title = shelf.locked ? 'Desbloquear repisa' : 'Fijar repisa';
  }
  updateShelfLockButtonPosition();
  document.getElementById('shelfSelectionHint').textContent = shelf
    ? `${shelf.name} · Repisas creadas: ${shelves.length} · Giro: ${formatNumber(shelf.rotation)}°`
    : 'Selecciona una repisa en el plano para editarla.';
  if (shelf) {
    if (document.activeElement !== shelfInputs.length) shelfInputs.length.value = Math.round(shelf.length * 100);
    if (document.activeElement !== shelfInputs.width) shelfInputs.width.value = Math.round(shelf.width * 100);
    if (document.activeElement !== shelfInputs.height) shelfInputs.height.value = Math.round(shelf.height * 100);
    if (document.activeElement !== shelfInputs.levels) shelfInputs.levels.value = shelf.levels;
    if (document.activeElement !== shelfInputs.x) shelfInputs.x.value = Number(shelf.x.toFixed(2));
    if (document.activeElement !== shelfInputs.z) shelfInputs.z.value = Number(shelf.z.toFixed(2));
  }
  syncProductPanel();
}

function rotateSelectedShelf(amount) {
  const shelf = selectedShelf();
  if (!shelf || shelf.locked) return;
  const candidate = { ...shelf, rotation: (shelf.rotation + amount + 360) % 360 };
  if (!shelfFitsRoom(candidate, length, width, WALL_CLEARANCE)) return;
  keepShelfOnFloor(candidate, length, width, WALL_CLEARANCE);
  if (hasShelfCollision(candidate)) return;
  shelf.rotation = candidate.rotation;
  shelf.x = candidate.x;
  shelf.z = candidate.z;
  syncShelfPanel();
  draw();
}

function updateShelfLockButtonPosition() {
  const shelf = selectedShelf();
  if (!shelf || !currentCamera || focusedShelfId !== null) {
    shelfLockButton.hidden = true;
    duplicateShelfButton.hidden = true;
    return;
  }
  const anchor = project3D(shelf.x, shelf.height + 0.25, shelf.z, currentCamera);
  shelfLockButton.style.left = `${anchor.x}px`;
  shelfLockButton.style.top = `${anchor.y}px`;
  duplicateShelfButton.hidden = focusedShelfId !== null;
  duplicateShelfButton.style.left = `${anchor.x + 42}px`;
  duplicateShelfButton.style.top = `${anchor.y}px`;
}

function updateProductLabelButtonPosition() {
  const shelf = currentProductShelf();
  const product = shelf && focusedLevelIndex !== null
    ? currentProductItems().find(item => item.id === hoveredProductId)
    : null;
  if (!shelf || !product || !currentCamera) {
    productLabelButton.hidden = true;
    return;
  }
  const angle = shelf.rotation * Math.PI / 180;
  const anchor = project3D(
    shelf.x + product.x * Math.cos(angle) - product.z * Math.sin(angle),
    shelfLevelY(shelf, focusedLevelIndex) + product.height + 0.04 + (product.dropOffset || 0),
    shelf.z + product.x * Math.sin(angle) + product.z * Math.cos(angle),
    currentCamera
  );
  productLabelButton.style.left = `${anchor.x}px`;
  productLabelButton.style.top = `${anchor.y - 24}px`;
  productLabelButton.classList.toggle('is-visible', Boolean(product.showLabel));
  productLabelButton.setAttribute('aria-pressed', String(Boolean(product.showLabel)));
  productLabelButton.setAttribute('aria-label', product.showLabel ? 'Ocultar etiqueta' : 'Mostrar etiqueta');
  productLabelButton.title = product.showLabel ? 'Ocultar etiqueta' : 'Mostrar etiqueta';
  productLabelButton.hidden = false;
}

function findPersonAt(x, y) {
  if (!person || !currentCamera || focusedShelfId !== null) return false;
  const head = project3D(person.x, 1.67, person.z, currentCamera);
  const feet = project3D(person.x, 0, person.z, currentCamera);
  const scale = currentCamera.focal / head.depth;
  const radius = Math.max(15, 0.36 * scale);
  return Math.abs(x - head.x) <= radius && y >= head.y - radius && y <= feet.y + 8;
}

function findShelfAt(x, y) {
  let candidate = null;
  let nearest = Infinity;
  shelves.forEach(shelf => {
    const corners = shelfCorners(shelf, shelf.height).concat(shelfCorners(shelf, 0));
    const projected = corners.map(point => project3D(point.x, point.y, point.z, currentCamera));
    const minX = Math.min(...projected.map(point => point.x)) - 10;
    const maxX = Math.max(...projected.map(point => point.x)) + 10;
    const minY = Math.min(...projected.map(point => point.y)) - 10;
    const maxY = Math.max(...projected.map(point => point.y)) + 10;
    if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
      const center = project3D(shelf.x, shelf.height / 2, shelf.z, currentCamera);
      const distance = Math.hypot(x - center.x, y - center.y);
      if (distance < nearest) { nearest = distance; candidate = shelf; }
    }
  });
  return candidate;
}

canvas.addEventListener('pointermove', event => {
  const rect = canvas.getBoundingClientRect();
  const pointerX = event.clientX - rect.left;
  const pointerY = event.clientY - rect.top;
  if (intersectionPointer.dragging) {
    const nearest = closestRulerPoint(pointerX, pointerY, Infinity);
    if (nearest) {
      markedIntersection = nearest.point;
      markedIntersectionAxis = nearest.axis;
      draw();
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (pointPlacementMode && event.pointerType === 'mouse') {
    const nearest = closestRulerPoint(pointerX, pointerY);
    const changed = Boolean(nearest) !== Boolean(hoveredRulerPoint)
      || (nearest && hoveredRulerPoint && (nearest.point.x !== hoveredRulerPoint.point.x || nearest.point.z !== hoveredRulerPoint.point.z || nearest.axis !== hoveredRulerPoint.axis));
    if (changed) {
      hoveredRulerPoint = nearest;
      draw();
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (event.pointerType !== 'mouse' || shelfPointer.draggingId !== null || shelfLevelPointer.draggingIndex !== null) return;
  if (view.dragging || view.panning) {
    if (hoveredShelfId !== null || hoveredLevelIndex !== null || hoveredProductId !== null) {
      hoveredShelfId = null;
      hoveredLevelIndex = null;
      hoveredProductId = null;
      draw();
    }
    return;
  }
  const x = pointerX;
  const y = pointerY;
  if (floorAreaPicking && focusedShelfId === null) {
    const nextArea = findFloorAreaAt(x, y);
    const changed = !nextArea !== !hoveredFloorArea || (nextArea && hoveredFloorArea && (nextArea.x1 !== hoveredFloorArea.x1 || nextArea.x2 !== hoveredFloorArea.x2 || nextArea.z1 !== hoveredFloorArea.z1 || nextArea.z2 !== hoveredFloorArea.z2));
    if (changed) {
      hoveredFloorArea = nextArea;
      updateFloorEditControls();
      draw();
    }
    return;
  }
  if (focusedShelfId !== null) {
    const shelf = shelves.find(item => item.id === focusedShelfId);
    const nextProduct = shelf && focusedLevelIndex !== null ? findProductAt(shelf, focusedLevelIndex, x, y) : null;
    const nextProductId = nextProduct ? nextProduct.id : null;
    let nextLevel = null;
    if (shelf && focusedLevelIndex !== null) {
      if (pointInPolygon(x, y, shelfLevelSurfaceCorners(shelf, focusedLevelIndex, currentCamera))) nextLevel = focusedLevelIndex;
    } else if (shelf) {
      nextLevel = findLevelAt(shelf, x, y);
    }
    if (nextLevel !== hoveredLevelIndex || hoveredShelfId !== null || nextProductId !== hoveredProductId) {
      hoveredLevelIndex = nextLevel;
      hoveredShelfId = null;
      hoveredProductId = nextProductId;
      draw();
    }
    return;
  }
  if (hoveredProductId !== null) hoveredProductId = null;
  const shelf = findShelfAt(x, y);
  const nextHoveredId = shelf ? shelf.id : null;
  if (nextHoveredId !== hoveredShelfId || hoveredLevelIndex !== null) {
    hoveredShelfId = nextHoveredId;
    hoveredLevelIndex = null;
    draw();
  }
}, true);
canvas.addEventListener('pointerleave', event => {
  if (event.pointerType !== 'mouse') return;
  if (pointPlacementMode && hoveredRulerPoint) {
    hoveredRulerPoint = null;
    draw();
  }
  if (event.relatedTarget === productLabelButton || productLabelButton.contains(event.relatedTarget)) return;
  if (hoveredShelfId === null && hoveredLevelIndex === null && hoveredProductId === null) return;
  hoveredShelfId = null;
  hoveredLevelIndex = null;
  hoveredProductId = null;
  draw();
});
productLabelButton.addEventListener('pointerleave', event => {
  if (event.relatedTarget === canvas || canvas.contains(event.relatedTarget)) return;
  hoveredProductId = null;
  draw();
});

let currentCamera = null;
function animateShelfDrop(shelf) {
  const startedAt = performance.now();
  const duration = 700;
  const fallHeight = 2.2;

  function frame(now) {
    const progress = Math.min(1, (now - startedAt) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    shelf.dropOffset = fallHeight * (1 - eased);
    draw();
    if (progress < 1) requestAnimationFrame(frame);
    else {
      delete shelf.dropOffset;
      draw();
    }
  }

  requestAnimationFrame(frame);
}

function createShelf() {
  const id = nextShelfId++;
  const shelf = { id, name: `Repisa ${String(id).padStart(2, '0')}`, identifier: `A${id}`, length: 2, width: 0.8, height: Math.min(2, wallHeight), levels: 3, x: length / 2, z: width / 2, rotation: 0 };
  if (!shelfFitsRoom(shelf, length, width, WALL_CLEARANCE)) {
    window.alert('La repisa (largo o ancho) es más grande que el espacio disponible de la bodega. Aumenta las dimensiones de la bodega para poder agregarla.');
    return;
  }
  const placement = findShelfPlacement(shelf, shelves, length, width, {
    wallClearance: WALL_CLEARANCE,
    isPositionValid: candidate => !removedFloorAreas.some(area => shelfOverlapsArea(candidate, area))
  });
  if (!placement) {
    document.getElementById('shelfSelectionHint').textContent = 'No hay espacio libre para agregar otra repisa.';
    return;
  }
  Object.assign(shelf, placement);
  shelves.push(shelf);
  selectedShelfId = shelf.id;
  syncShelfPanel();
  draw();
  animateShelfDrop(shelf);
}

shelfNameInput.addEventListener('input', () => {
  const shelf = selectedShelf();
  if (!shelf || shelf.locked) return;
  shelf.name = shelfNameInput.value;
  document.getElementById('shelfSelectionHint').textContent = `${shelf.name} · Repisas creadas: ${shelves.length} · Giro: ${formatNumber(shelf.rotation)}°`;
});
document.getElementById('addShelf').addEventListener('click', createShelf);
addProductButton.addEventListener('click', createProduct);
productLabelButton.addEventListener('click', () => {
  const product = currentProductItems().find(item => item.id === hoveredProductId);
  if (!product) return;
  product.showLabel = !product.showLabel;
  if (product.id === selectedProductId) syncProductPanel();
  draw();
});
deleteProductButton.addEventListener('click', () => {
  const shelf = currentProductShelf();
  const items = currentProductItems();
  const index = items.findIndex(product => product.id === selectedProductId);
  if (!shelf || index < 0) return;
  items.splice(index, 1);
  selectedProductId = null;
  syncProductPanel();
  draw();
});

Object.entries(productInputs).forEach(([key, input]) => {
  input.addEventListener('input', () => {
    const shelf = currentProductShelf();
    const product = selectedProduct();
    if (!shelf || focusedLevelIndex === null) return;
    if (!product) {
      if (key === 'length' || key === 'width' || key === 'height') updateProductDimensionFeedback();
      return;
    }
    const value = input.value;
    if (key === 'code') {
      const code = value.trim();
      if (!code) return;
      if (productCodeExists(shelves, code, product.id)) {
        input.setCustomValidity('El código debe ser único en toda la bodega.');
        input.reportValidity();
        return;
      }
      input.setCustomValidity('');
      product.code = code;
      if (!product.name || product.name.startsWith('Producto ')) product.name = code;
    } else if (key === 'name') {
      product.name = value.trim();
    } else if (key === 'color') {
      product.color = /^#[0-9a-f]{6}$/i.test(value) ? value : product.color;
    } else {
      const numericValue = Number(value);
      if (!Number.isFinite(numericValue) || numericValue <= 0) return;
      const candidate = { ...product };
      candidate[key] = Math.max(0.05, Math.min(100, numericValue / 100));
      const dimensionError = productDimensionError(shelf, focusedLevelIndex, candidate);
      if (dimensionError) {
        productValidationMessage.textContent = dimensionError;
        syncProductPanel();
        return;
      }
      if (!productFitsFloor(candidate, shelf)) {
        productValidationMessage.textContent = 'El producto supera la superficie disponible del piso.';
        syncProductPanel();
        return;
      }
      if (currentProductItems().some(other => other.id !== product.id && productOverlaps(candidate, other))) {
        productValidationMessage.textContent = 'Estas dimensiones se superponen con otro producto del piso.';
        syncProductPanel();
        return;
      }
      product[key] = candidate[key];
    }
    syncProductPanel();
    draw();
  });
  input.addEventListener('change', () => {
    input.setCustomValidity('');
    if (key === 'length' || key === 'width' || key === 'height') updateProductDimensionFeedback();
    syncProductPanel();
  });
});
setupWarehouseFileHandlers({
  getWarehouse: () => ({ length, width, wallHeight, removedFloorAreas, shelves, person }),
  applyWarehouse: ({ dimensions, removedFloorAreas: importedAreas, shelves: importedShelves, person: importedPerson, nextShelfId: importedNextShelfId, nextProductId: importedNextProductId }) => {
    length = dimensions.length;
    width = dimensions.width;
    wallHeight = dimensions.wallHeight;
    removedFloorAreas = importedAreas;
    markedIntersection = null;
    floorAreaPicking = false;
    hoveredFloorArea = null;
    lengthInput.value = String(length);
    widthInput.value = String(width);
    wallHeightInput.value = String(wallHeight);
    shelves.splice(0, shelves.length, ...importedShelves);
    person = importedPerson;
    nextShelfId = importedNextShelfId;
    nextProductId = importedNextProductId;
    selectedProductId = null;
    selectedShelfId = null;
    hoveredShelfId = null;
         focusedShelfId = null;
     focusedLevelIndex = null;
     selectedShelfLevelIndex = null;
     hoveredLevelIndex = null;
     productSearchTarget = null;
     productSearchFlight = null;
     if (productSearchFrame !== null) cancelAnimationFrame(productSearchFrame);
     productSearchFrame = null;
     productSearchStatus.textContent = '';
     exitShelfViewButton.hidden = true;

    levelViewInfo.hidden = true;
    document.getElementById('addPerson').disabled = Boolean(person);
    document.getElementById('removePerson').disabled = !person;
    updateDimensions();
    updateFloorEditControls();
    syncShelfPanel();
    draw();
    document.getElementById('shelfSelectionHint').textContent = 'Bodega cargada correctamente.';
  },
  shelfBounds,
  productFitsFloor,
  shelvesOverlap,
  shelfOverlapsArea,
  wallClearance: WALL_CLEARANCE
});

const addPersonButton = document.getElementById('addPerson');
const removePersonButton = document.getElementById('removePerson');
addPersonButton.addEventListener('click', () => {
  if (person) return;
  person = { x: length / 2, z: width / 2 };
  addPersonButton.disabled = true;
  removePersonButton.disabled = false;
  draw();
});
removePersonButton.addEventListener('click', () => {
  person = null;
  personPointer.dragging = false;
  addPersonButton.disabled = false;
  removePersonButton.disabled = true;
  draw();
});
document.getElementById('toggleShelfPanel').addEventListener('click', event => {
  const minimized = shelfPanel.classList.toggle('is-minimized');
  event.currentTarget.setAttribute('aria-label', minimized ? 'Restaurar repisas' : 'Minimizar repisas');
  event.currentTarget.title = minimized ? 'Restaurar' : 'Minimizar';
});
document.getElementById('rotateShelfLeft').addEventListener('click', () => rotateSelectedShelf(-90));
document.getElementById('rotateShelfRight').addEventListener('click', () => rotateSelectedShelf(90));
function deleteSelectedShelf() {
  const index = shelves.findIndex(shelf => shelf.id === selectedShelfId);
  if (index < 0) return;
  shelves.splice(index, 1);
  selectedShelfId = shelves.length ? shelves[shelves.length - 1].id : null;
  syncShelfPanel();
  draw();
}
document.getElementById('deleteShelf').addEventListener('click', deleteSelectedShelf);
shelfLockButton.addEventListener('click', () => {
  const shelf = selectedShelf();
  if (!shelf) return;
  shelf.locked = !shelf.locked;
  syncShelfPanel();
  draw();
});

duplicateShelfButton.addEventListener('click', () => {
  const source = selectedShelf();
  if (!source) return;

  const duplicate = {
    id: nextShelfId,
    name: `${source.name} copia`,
    identifier: `A${nextShelfId}`,
    length: source.length,
    width: source.width,
    height: source.height,
    levels: source.levels,
    levelPositions: Array.isArray(source.levelPositions) ? [...source.levelPositions] : undefined,
    x: source.x,
    z: source.z,
    rotation: source.rotation
  };
  const placement = findShelfPlacement(duplicate, shelves, length, width, {
    wallClearance: WALL_CLEARANCE,
    origin: { x: source.x, z: source.z },
    startRing: 1,
    isPositionValid: candidate => !removedFloorAreas.some(area => shelfOverlapsArea(candidate, area))
  });
  if (!placement) {
    document.getElementById('shelfSelectionHint').textContent = 'No hay espacio libre para duplicar esta repisa.';
    return;
  }
  Object.assign(duplicate, placement);

  const insertedId = source.id + 1;
  renumberShelvesForInsertion(shelves, insertedId);
  [selectedShelfId, hoveredShelfId, focusedShelfId, shelfPointer.draggingId].forEach((id, index, ids) => {
    if (id !== null && id >= insertedId) ids[index] = id + 1;
  });
  duplicate.id = insertedId;
  duplicate.name = `Repisa ${String(insertedId).padStart(2, '0')}`;
  duplicate.identifier = `A${insertedId}`;
  nextShelfId++;
  shelves.push(duplicate);
  selectedShelfId = duplicate.id;
  syncShelfPanel();
  draw();
  animateShelfDrop(duplicate);
});

Object.entries(shelfInputs).forEach(([key, input]) => {
  input.addEventListener('input', () => {
    const shelf = selectedShelf();
    if (!shelf) return;
    const value = Number(input.value);
    if (!Number.isFinite(value)) return;
    const candidate = { ...shelf };
    if (key === 'length' || key === 'width') candidate[key] = Math.max(0.5, Math.min(100, value / 100));
    else if (key === 'height') candidate.height = Math.max(0.5, Math.min(30, value / 100));
    else if (key === 'levels') candidate.levels = Math.max(1, Math.min(20, Math.round(value)));
    else candidate[key] = value;
    if (!shelfFitsRoom(candidate, length, width, WALL_CLEARANCE)) {
      syncShelfPanel();
      return;
    }
    keepShelfOnFloor(candidate, length, width, WALL_CLEARANCE);
    if (hasShelfCollision(candidate)) {
      syncShelfPanel();
      return;
    }
    Object.assign(shelf, candidate);
    syncShelfPanel();
    draw();
  });
  input.addEventListener('change', () => {
    const shelf = selectedShelf();
    if (shelf) syncShelfPanel();
  });
});

function findLevelAt(shelf, x, y) {
  const thickness = Math.min(0.04, shelf.height / 5);
  let bestLevel = null;
  let bestDistance = Infinity;
  const groundCorners = shelfLevelSurfaceCorners(shelf, -1, currentCamera);
  if (pointInPolygon(x, y, groundCorners)) {
    const groundCenter = project3D(shelf.x, 0, shelf.z, currentCamera);
    bestLevel = -1;
    bestDistance = Math.abs(y - groundCenter.y);
  }
  for (let level = 0; level < shelf.levels; level++) {
    const levelY = shelfLevelY(shelf, level);
    const corners = shelfCorners(shelf, levelY + thickness / 2).concat(shelfCorners(shelf, levelY - thickness / 2));
    const projected = corners.map(point => project3D(point.x, point.y, point.z, currentCamera));
    const minX = Math.min(...projected.map(point => point.x)) - 8;
    const maxX = Math.max(...projected.map(point => point.x)) + 8;
    const center = project3D(shelf.x, levelY, shelf.z, currentCamera);
    const distance = Math.abs(y - center.y);
    const levelSpacing = shelf.levels > 1 ? Math.abs(project3D(shelf.x, shelfLevelY(shelf, Math.min(level + 1, shelf.levels - 1)), shelf.z, currentCamera).y - center.y) : 0;
    if (x >= minX && x <= maxX && distance <= Math.max(12, levelSpacing * 0.45) && distance < bestDistance) {
      bestLevel = level;
      bestDistance = distance;
    }
  }
  return bestLevel;
}

canvas.addEventListener('dblclick', event => {
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  if (focusedShelfId !== null) {
    // Double-click should open a floor from the shelf view, but never switch
    // floors while the user is working inside a floor view.
    if (focusedLevelIndex !== null) {
      event.preventDefault();
      return;
    }
    const shelf = shelves.find(item => item.id === focusedShelfId);
    const level = shelf ? findLevelAt(shelf, x, y) : null;
    if (shelf && level !== null) enterShelfLevelView(shelf, level);
    event.preventDefault();
    return;
  }
  const shelf = findShelfAt(x, y);
  if (!shelf) return;
  selectedShelfId = shelf.id;
  syncShelfPanel();
  enterShelfView(shelf);
  event.preventDefault();
});

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !currentCamera) return;
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;

  if (pointPlacementMode && focusedShelfId === null) {
    const nearest = closestRulerPoint(x, y);
    if (nearest) {
      markedIntersection = nearest.point;
      markedIntersectionAxis = nearest.axis;
      hoveredRulerPoint = null;
      pointPlacementMode = false;
      floorAreaPicking = false;
      hoveredFloorArea = null;
      intersectionPointer.dragging = true;
      intersectionPointer.axis = nearest.axis;
      intersectionPointer.lastX = x;
      intersectionPointer.lastY = y;
      canvas.setPointerCapture(event.pointerId);
      updateFloorEditControls();
      draw();
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (!floorAreaPicking && findIntersectionPointAt(x, y)) {
    intersectionPointer.dragging = true;
    intersectionPointer.axis = markedIntersectionAxis;
    intersectionPointer.lastX = x;
    intersectionPointer.lastY = y;
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (floorAreaPicking && focusedShelfId === null) {
    selectedFloorArea = findFloorAreaAt(x, y);
    updateFloorEditControls();
    draw();
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (focusedShelfId !== null && focusedLevelIndex !== null) {
    const shelf = currentProductShelf();
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const product = shelf ? findProductAt(shelf, focusedLevelIndex, x, y) : null;
    if (product) {
      selectedProductId = product.id;
      productPointer.draggingId = product.id;
      productPointer.lastX = x;
      productPointer.lastY = y;
      canvas.setPointerCapture(event.pointerId);
      syncProductPanel();
      draw();
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    selectedProductId = null;
    syncProductPanel();
    draw();
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (focusedLevelIndex !== null) return;
  const ruler = findRulerAt(x, y);
  if (ruler) {
    rulerPointer.dragging = ruler;
    rulerPointer.lastX = x;
    rulerPointer.lastY = y;
    canvas.classList.add('ruler-dragging');
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (focusedShelfId !== null) {
    const focusedShelf = shelves.find(item => item.id === focusedShelfId);
    const level = focusedShelf ? findLevelAt(focusedShelf, x, y) : null;
    if (focusedShelf && level !== null) {
      selectedShelfLevelIndex = level;
      shelfLevelPointer.draggingIndex = focusedShelf.locked ? null : level;
      shelfLevelPointer.lastY = y;
      canvas.setPointerCapture(event.pointerId);
      document.getElementById('shelfSelectionHint').textContent = level === -1
        ? 'Suelo hipotético seleccionado · Esta superficie plana no se puede mover ni eliminar.'
        : `Piso ${level + 1} seleccionado · Arrástralo para moverlo o pulsa Suprimir para eliminarlo.`;
      draw();
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
  }
  if (findPersonAt(x, y)) {
    personPointer.dragging = true;
    personPointer.lastX = x;
    personPointer.lastY = y;
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  const shelf = findShelfAt(x, y);
  if (!shelf) {
    selectedShelfId = null;
    syncShelfPanel();
    draw();
    return;
  }
  selectedShelfId = shelf.id;
  if (!shelf.locked) {
    shelfPointer.draggingId = shelf.id;
    shelfPointer.lastX = x;
    shelfPointer.lastY = y;
  }
  canvas.setPointerCapture(event.pointerId);
  event.preventDefault();
  event.stopImmediatePropagation();
  syncShelfPanel();
  draw();
}, true);
canvas.addEventListener('pointermove', event => {
  if (productPointer.draggingId !== null) {
    const shelf = currentProductShelf();
    const product = selectedProduct();
    if (shelf && product && currentCamera) {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const levelY = shelfLevelY(shelf, focusedLevelIndex) + 0.025;
      const delta = convertScreenDeltaToWorld(
        shelf,
        x - productPointer.lastX,
        y - productPointer.lastY,
        levelY,
        product.x,
        product.z,
        currentCamera,
        project3D
      );
      const angle = shelf.rotation * Math.PI / 180;
      const localX = delta.x * Math.cos(angle) + delta.z * Math.sin(angle);
      const localZ = -delta.x * Math.sin(angle) + delta.z * Math.cos(angle);
      const candidate = { ...product };
      const halfX = shelf.length / 2 - product.length / 2;
      const halfZ = shelf.width / 2 - product.width / 2;
      candidate.x = Math.max(-halfX, Math.min(halfX, product.x + localX));
      candidate.z = Math.max(-halfZ, Math.min(halfZ, product.z + localZ));
      if (!currentProductItems().some(other => other.id !== product.id && productOverlaps(candidate, other))) {
        product.x = candidate.x;
        product.z = candidate.z;
      }
      productPointer.lastX = x;
      productPointer.lastY = y;
      draw();
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (rulerPointer.dragging !== null) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const isXRuler = rulerPointer.dragging === 'x';
    const rulerAnchor = isXRuler
      ? { x: length / 2, z: rulerXOffsetZ, rotation: 0 }
      : { x: rulerZOffsetX, z: width / 2, rotation: 0 };
    const delta = convertScreenDeltaToWorld(
      rulerAnchor,
      x - rulerPointer.lastX,
      y - rulerPointer.lastY,
      0,
      0,
      0,
      currentCamera,
      project3D
    );
    if (isXRuler) rulerXOffsetZ = Math.max(0.05, Math.min(width - 0.05, rulerXOffsetZ + delta.z));
    else rulerZOffsetX = Math.max(0.05, Math.min(length - 0.05, rulerZOffsetX + delta.x));
    if (markedIntersection) {
      if (markedIntersectionAxis === 'intersection') {
        markedIntersection.x = rulerZOffsetX;
        markedIntersection.z = rulerXOffsetZ;
      } else if (markedIntersectionAxis === 'x' && isXRuler) {
        markedIntersection.z = rulerXOffsetZ;
      } else if (markedIntersectionAxis === 'z' && !isXRuler) {
        markedIntersection.x = rulerZOffsetX;
      }
    }
    rulerPointer.lastX = x;
    rulerPointer.lastY = y;
    draw();
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (shelfLevelPointer.draggingIndex !== null && focusedShelfId !== null) {
    const shelf = shelves.find(item => item.id === focusedShelfId);
    if (shelf) {
      const rect = canvas.getBoundingClientRect();
      const y = event.clientY - rect.top;
      moveShelfLevel(shelf, shelfLevelPointer.draggingIndex, y - shelfLevelPointer.lastY);
      shelfLevelPointer.lastY = y;
      draw();
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (personPointer.dragging && person) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const delta = convertScreenDeltaToWorld(person, x - personPointer.lastX, y - personPointer.lastY, 0, 0, 0, currentCamera, project3D);
    const margin = 0.28;
    person.x = Math.max(margin, Math.min(length - margin, person.x + delta.x));
    person.z = Math.max(margin, Math.min(width - margin, person.z + delta.z));
    personPointer.lastX = x;
    personPointer.lastY = y;
    draw();
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  if (shelfPointer.draggingId === null) return;
  const shelf = shelves.find(item => item.id === shelfPointer.draggingId);
  if (!shelf) return;
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const delta = convertScreenDeltaToWorld(shelf, x - shelfPointer.lastX, y - shelfPointer.lastY, 0, 0, 0, currentCamera, project3D);
  moveShelfBy(shelf, delta.x, delta.z);
  shelfPointer.lastX = x;
  shelfPointer.lastY = y;
  syncShelfPanel();
  draw();
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
function endShelfDrag() {
  shelfPointer.draggingId = null;
  productPointer.draggingId = null;
  personPointer.dragging = false;
  shelfLevelPointer.draggingIndex = null;
  rulerPointer.dragging = null;
  intersectionPointer.dragging = false;
  intersectionPointer.axis = null;
  canvas.classList.remove('ruler-dragging');
}
canvas.addEventListener('pointerup', endShelfDrag, true);
canvas.addEventListener('pointercancel', endShelfDrag, true);

function isShelfInputFocused() {
  const active = document.activeElement;
  return active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && focusedShelfId !== null) {
    exitShelfView();
    return;
  }
  if (event.key === 'Delete' && selectedShelfLevelIndex !== null && focusedShelfId !== null) {
    event.preventDefault();
    deleteShelfLevel(shelves.find(item => item.id === focusedShelfId), selectedShelfLevelIndex);
    return;
  }
  const shelf = selectedShelf();
  if (!shelf || shelf.locked || isShelfInputFocused()) return;
  const moves = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, -0.25], ArrowDown: [0, 0.25] };
  if (moves[event.key]) {
    event.preventDefault();
    moveShelfBy(shelf, moves[event.key][0], moves[event.key][1]);
    syncShelfPanel();
    draw();
  } else if (event.key.toLowerCase() === 'q') rotateSelectedShelf(-90);
  else if (event.key.toLowerCase() === 'e') rotateSelectedShelf(90);
  else if (event.key === 'Delete') {
    event.preventDefault();
    deleteSelectedShelf();
  }
});

function refreshShelvesAfterResize() {
  shelves.forEach(shelf => {
    keepShelfOnFloor(shelf, length, width, WALL_CLEARANCE);
    if (!hasShelfCollision(shelf)) return;
    const bounds = shelfBounds(shelf);
    if (bounds.halfX * 2 > length || bounds.halfZ * 2 > width) return;
    let best = null;
    let bestDistance = Infinity;
    for (let x = bounds.halfX; x <= length - bounds.halfX; x += 0.25) {
      for (let z = bounds.halfZ; z <= width - bounds.halfZ; z += 0.25) {
        const candidate = { ...shelf, x, z };
        if (hasShelfCollision(candidate)) continue;
        const distance = (x - shelf.x) ** 2 + (z - shelf.z) ** 2;
        if (distance < bestDistance) { best = candidate; bestDistance = distance; }
      }
    }
    if (best) { shelf.x = best.x; shelf.z = best.z; }
  });
  if (shelves.length) { syncShelfPanel(); draw(); }
}
lengthInput.addEventListener('input', refreshShelvesAfterResize);
widthInput.addEventListener('input', refreshShelvesAfterResize);

function updateCurrentCamera() {
  const w = canvas.width / pixelRatio;
  const h = canvas.height / pixelRatio;
  currentCamera = createCamera(w, h);
}
const originalDraw = draw;
draw = function () {
  updateCurrentCamera();
  originalDraw();
  updateShelfLockButtonPosition();
  updateProductLabelButtonPosition();
};
syncShelfPanel();
