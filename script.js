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
let centimetersVisible = true;
let rulerXOffsetZ = 0.2;
let rulerZOffsetX = 0.2;
let removedFloorAreas = [];
let markedIntersection = null;
let markedIntersectionAxis = null;
let hoveredRulerPoint = null;
let pointPlacementMode = false;
let floorAreaPicking = false;
let floorAreaCameraTransition = null;
let floorAreaCameraFrame = null;
const intersectionPointer = { dragging: false, axis: null, lastX: 0, lastY: 0 };
let hoveredFloorArea = null;
let selectedFloorArea = null;
const markIntersectionButton = document.getElementById('markIntersection');
const selectFloorAreaButton = document.getElementById('selectFloorArea');
const deleteFloorAreaButton = document.getElementById('deleteFloorArea');
const floorEditStatus = document.getElementById('floorEditStatus');
const toggleRulersButton = document.getElementById('toggleRulers');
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

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2))).replace('.', ',');
}

function floorCells() {
  const intersectionX = markedIntersection && markedIntersectionAxis === 'intersection'
    ? [Math.max(0, Math.min(length, markedIntersection.x))]
    : [];
  const intersectionZ = markedIntersection && markedIntersectionAxis === 'intersection'
    ? [Math.max(0, Math.min(width, markedIntersection.z))]
    : [];
  const xs = [...new Set([0, length, ...intersectionX, ...removedFloorAreas.flatMap(area => [Math.max(0, Math.min(length, area.x1)), Math.max(0, Math.min(length, area.x2))])])].sort((a, b) => a - b);
  const zs = [...new Set([0, width, ...intersectionZ, ...removedFloorAreas.flatMap(area => [Math.max(0, Math.min(width, area.z1)), Math.max(0, Math.min(width, area.z2))])])].sort((a, b) => a - b);
  const cells = [];
  for (let xi = 0; xi < xs.length - 1; xi++) {
    for (let zi = 0; zi < zs.length - 1; zi++) {
      const cell = { x1: xs[xi], x2: xs[xi + 1], z1: zs[zi], z2: zs[zi + 1] };
      if (cell.x2 - cell.x1 < 1e-8 || cell.z2 - cell.z1 < 1e-8) continue;
      const centerX = (cell.x1 + cell.x2) / 2;
      const centerZ = (cell.z1 + cell.z2) / 2;
      if (!removedFloorAreas.some(area => centerX > area.x1 && centerX < area.x2 && centerZ > area.z1 && centerZ < area.z2)) cells.push(cell);
    }
  }
  return cells;
}

function floorAvailableArea() {
  return floorCells().reduce((total, cell) => total + (cell.x2 - cell.x1) * (cell.z2 - cell.z1), 0);
}

function intersectionRegions() {
  if (!markedIntersection) return [];
  const { x, z } = markedIntersection;
  return [
    { x1: 0, x2: x, z1: 0, z2: z },
    { x1: x, x2: length, z1: 0, z2: z },
    { x1: 0, x2: x, z1: z, z2: width },
    { x1: x, x2: length, z1: z, z2: width }
  ].filter(region => region.x2 - region.x1 > 1e-6 && region.z2 - region.z1 > 1e-6);
}

function cellsInsideRegion(region) {
  return floorCells().filter(cell => {
    const x = (cell.x1 + cell.x2) / 2;
    const z = (cell.z1 + cell.z2) / 2;
    return x >= region.x1 && x <= region.x2 && z >= region.z1 && z <= region.z2;
  });
}

function regionAvailableArea(region) {
  return cellsInsideRegion(region).reduce((total, cell) => total + (cell.x2 - cell.x1) * (cell.z2 - cell.z1), 0);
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
  const angle = camera.angle ?? view.angle;
  const elevation = camera.elevation ?? view.elevation;
  const dx = x - (camera.targetX ?? length / 2);
  const dz = z - (camera.targetZ ?? width / 2);
  const relativeY = y - (camera.targetY ?? 0);
  const right = dx * Math.cos(angle) - dz * Math.sin(angle);
  const up = dx * (-Math.sin(angle) * Math.sin(elevation)) + dz * (-Math.cos(angle) * Math.sin(elevation)) + relativeY * Math.cos(elevation);
  const forward = dx * (-Math.sin(angle) * Math.cos(elevation)) + dz * (-Math.cos(angle) * Math.cos(elevation)) - relativeY * Math.sin(elevation);
  const depth = Math.max(1, camera.distance + forward);
  return { x: camera.cx + right * camera.focal / depth, y: camera.cy - up * camera.focal / depth, depth };
}

function polygon(points, fill, stroke, lineWidth = 1) {
  ctx.beginPath();
  points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

function drawLine(a, b, color, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function shelfCorners(shelf, y = 0) {
  const angle = shelf.rotation * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [
    [-shelf.length / 2, -shelf.width / 2], [shelf.length / 2, -shelf.width / 2],
    [shelf.length / 2, shelf.width / 2], [-shelf.length / 2, shelf.width / 2]
  ].map(([lx, lz]) => ({
    x: shelf.x + lx * cos - lz * sin,
    y,
    z: shelf.z + lx * sin + lz * cos
  }));
}

function shelfLevelY(shelf, level) {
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

function shelfBounds(shelf) {
  const corners = shelfCorners(shelf);
  const post = Math.min(0.08, shelf.width / 10, shelf.length / 10);
  return {
    halfX: Math.max(...corners.map(point => Math.abs(point.x - shelf.x))) + post / 2,
    halfZ: Math.max(...corners.map(point => Math.abs(point.z - shelf.z))) + post / 2
  };
}

function shelfFitsRoom(shelf) {
  const bounds = shelfBounds(shelf);
  return bounds.halfX * 2 + WALL_CLEARANCE * 2 <= length
    && bounds.halfZ * 2 + WALL_CLEARANCE * 2 <= width;
}

function keepShelfOnFloor(shelf) {
  const bounds = shelfBounds(shelf);
  const minX = bounds.halfX + WALL_CLEARANCE;
  const minZ = bounds.halfZ + WALL_CLEARANCE;
  shelf.x = minX * 2 >= length ? length / 2 : Math.max(minX, Math.min(length - minX, shelf.x));
  shelf.z = minZ * 2 >= width ? width / 2 : Math.max(minZ, Math.min(width - minZ, shelf.z));
}

function shelvesOverlap(a, b) {
  const angleA = a.rotation * Math.PI / 180;
  const angleB = b.rotation * Math.PI / 180;
  const postA = Math.min(0.08, a.width / 10, a.length / 10);
  const postB = Math.min(0.08, b.width / 10, b.length / 10);
  const clearance = 0.02;
  const axes = [
    [Math.cos(angleA), Math.sin(angleA)], [-Math.sin(angleA), Math.cos(angleA)],
    [Math.cos(angleB), Math.sin(angleB)], [-Math.sin(angleB), Math.cos(angleB)]
  ];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  return axes.every(([axisX, axisZ]) => {
    const distance = Math.abs(dx * axisX + dz * axisZ);
    const radiusA = (a.length + postA) / 2 * Math.abs(Math.cos(angleA) * axisX + Math.sin(angleA) * axisZ)
      + (a.width + postA) / 2 * Math.abs(-Math.sin(angleA) * axisX + Math.cos(angleA) * axisZ);
    const radiusB = (b.length + postB) / 2 * Math.abs(Math.cos(angleB) * axisX + Math.sin(angleB) * axisZ)
      + (b.width + postB) / 2 * Math.abs(-Math.sin(angleB) * axisX + Math.cos(angleB) * axisZ);
    return distance < radiusA + radiusB + clearance;
  });
}

function hasShelfCollision(shelf) {
  return shelves.some(other => other.id !== shelf.id && shelvesOverlap(shelf, other));
}

function moveShelfBy(shelf, deltaX, deltaZ) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(deltaX), Math.abs(deltaZ)) / 0.1));
  const stepX = deltaX / steps;
  const stepZ = deltaZ / steps;
  for (let i = 0; i < steps; i++) {
    const candidate = { ...shelf, x: shelf.x + stepX, z: shelf.z + stepZ };
    keepShelfOnFloor(candidate);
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
    corners.forEach(corner => addShelfCuboid(faces, shelf, corner.x, shelf.height / 2 + dropOffset, corner.z, post, shelf.height, post));
    for (let level = 0; level < shelf.levels; level++) {
      const y = shelfLevelY(shelf, level);
      addShelfCuboid(faces, shelf, shelf.x, y + dropOffset, shelf.z, shelf.length, Math.min(0.04, shelf.height / 5), shelf.width);
      drawShelfProducts(shelf, level, camera, faces);
    }
  });
  faces.sort((a, b) => b.depth - a.depth);
  faces.forEach(face => {
    if (face.product) {
      polygon(face.points, face.fill, face.product.id === selectedProductId ? '#073f36' : 'rgba(35,49,61,.65)', face.product.id === selectedProductId ? 2 : 0.8);
      return;
    }
    const highlighted = focusedShelfId === null && !face.locked && (face.selected || face.hovered);
    const outline = '#078d75';
    polygon(face.points, face.fill, highlighted ? outline : 'rgba(55,78,72,.48)', highlighted ? 1.8 : 0.7);
  });
  shelves.filter(shelf => focusedShelfId === null || shelf.id === focusedShelfId).forEach(shelf => {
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
  const y = shelfLevelY(shelf, level) + thickness / 2 + 0.003;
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

function productCodeExists(code, ignoredId = null) {
  const normalized = code.trim().toLocaleLowerCase();
  return shelves.some(shelf => shelf.products && Object.values(shelf.products).some(items =>
    Array.isArray(items) && items.some(product => product.id !== ignoredId && product.code.trim().toLocaleLowerCase() === normalized)
  ));
}

function productFitsFloor(product, shelf) {
  return product.x - product.length / 2 >= -shelf.length / 2 - 1e-6
    && product.x + product.length / 2 <= shelf.length / 2 + 1e-6
    && product.z - product.width / 2 >= -shelf.width / 2 - 1e-6
    && product.z + product.width / 2 <= shelf.width / 2 + 1e-6;
}

function productOverlaps(a, b) {
  return Math.abs(a.x - b.x) < (a.length + b.length) / 2 - 1e-6
    && Math.abs(a.z - b.z) < (a.width + b.width) / 2 - 1e-6;
}

function drawShelfProducts(shelf, level, camera, combinedFaces = null) {
  const items = productLevelItems(shelf, level);
  const faces = [];
  items.forEach(product => {
          const bottomY = shelfLevelY(shelf, level) + 0.025 + (product.dropOffset || 0);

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

function productAvailableHeight(shelf, level) {
  const thickness = Math.min(0.04, shelf.height / 5);
  const floorTop = shelfLevelY(shelf, level) + thickness / 2;
  const nextLevelY = level < shelf.levels - 1 ? shelfLevelY(shelf, level + 1) : shelf.height;
  return Math.max(0, nextLevelY - floorTop - (level < shelf.levels - 1 ? thickness / 2 : 0));
}

function readProductDimensions() {
  return {
    length: Number(productInputs.length.value) / 100,
    width: Number(productInputs.width.value) / 100,
    height: Number(productInputs.height.value) / 100
  };
}

function productDimensionError(shelf, level, dimensions) {
  const errors = [];
  const availableHeight = productAvailableHeight(shelf, level);
  const missingDimensions = Object.values(dimensions).some(value => !Number.isFinite(value) || value <= 0);

  if (dimensions.length > shelf.length || dimensions.width > shelf.width) {
    errors.push(`El largo o ancho del producto sobrepasa la superficie permitida del piso (${formatNumber(shelf.length)} × ${formatNumber(shelf.width)} m).`);
  }
  if (dimensions.height > availableHeight + 1e-6) {
    errors.push(`El alto del producto sobrepasa el área permitida entre pisos (${formatNumber(availableHeight)} m disponibles).`);
  }
  if (missingDimensions) errors.push('Ingresa largo, ancho y alto mayores que cero.');
  return errors.join(' ');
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
  productPanelWindow.hidden = !levelViewOpen;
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
  const maxX = shelf.length / 2 - product.length / 2;
  const maxZ = shelf.width / 2 - product.width / 2;
  let placed = false;
  for (let x = -maxX; x <= maxX + 1e-6 && !placed; x += 0.1) {
    for (let z = -maxZ; z <= maxZ + 1e-6; z += 0.1) {
      product.x = Math.max(-maxX, Math.min(maxX, x));
      product.z = Math.max(-maxZ, Math.min(maxZ, z));
      if (!items.some(other => productOverlaps(product, other))) { placed = true; break; }
    }
  }
  if (!placed) {
    document.getElementById('shelfSelectionHint').textContent = 'No hay espacio libre en este piso para agregar el producto.';
    return;
  }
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
  const thickness = Math.min(0.04, shelf.height / 5);
  const y = shelfLevelY(shelf, level) + thickness / 2 + 0.003;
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

function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    const crosses = (a.y > y) !== (b.y > y)
      && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function rulerTickStep(pixelsPerMeter, dimension) {
  let step;
  if (pixelsPerMeter >= 80) step = 0.01;
  else if (pixelsPerMeter >= 35) step = 0.05;
  else if (pixelsPerMeter >= 15) step = 0.1;
  else if (pixelsPerMeter >= 8) step = 0.25;
  else if (pixelsPerMeter >= 4) step = 0.5;
  else if (pixelsPerMeter >= 2) step = 1;
  else if (pixelsPerMeter >= 0.8) step = 2;
  else step = 5;
  return Math.max(step, dimension / 1200);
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
    const labelPoint = alongX
      ? project3D(meter, 0, Math.max(0, Math.min(roomCrossDimension, offset + crossSign * 0.28)), camera)
      : project3D(Math.max(0, Math.min(roomCrossDimension, offset + crossSign * 0.28)), 0, meter, camera);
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

function distanceToSegment(pointX, pointY, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const fraction = lengthSquared ? Math.max(0, Math.min(1, ((pointX - a.x) * dx + (pointY - a.y) * dy) / lengthSquared)) : 0;
  return Math.hypot(pointX - (a.x + fraction * dx), pointY - (a.y + fraction * dy));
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
  const edges = new Map();
  floorCells().forEach(cell => {
    const definitions = [
      [{ x: cell.x1, z: cell.z1 }, { x: cell.x1, z: cell.z2 }, -1, 0],
      [{ x: cell.x2, z: cell.z1 }, { x: cell.x2, z: cell.z2 }, 1, 0],
      [{ x: cell.x1, z: cell.z1 }, { x: cell.x2, z: cell.z1 }, 0, -1],
      [{ x: cell.x1, z: cell.z2 }, { x: cell.x2, z: cell.z2 }, 0, 1]
    ];
    definitions.forEach(([a, b, nx, nz]) => {
      const key = [a.x, a.z, b.x, b.z].map(value => value.toFixed(6)).join(':');
      const reverseKey = [b.x, b.z, a.x, a.z].map(value => value.toFixed(6)).join(':');
      const existing = edges.get(key) || edges.get(reverseKey);
      if (existing) existing.internal = true;
      else edges.set(key, { a, b, nx, nz, internal: false });
    });
  });
  return [...edges.values()].filter(edge => !edge.internal);
}

function drawWalls(camera) {
  const farX = -Math.sin(camera.angle);
  const farZ = -Math.cos(camera.angle);
  floorBoundaryEdges().filter(edge => edge.nx * farX + edge.nz * farZ > 0.05).forEach((edge, index) => {
    const wall = [
      project3D(edge.a.x, 0, edge.a.z, camera),
      project3D(edge.b.x, 0, edge.b.z, camera),
      project3D(edge.b.x, wallHeight, edge.b.z, camera),
      project3D(edge.a.x, wallHeight, edge.a.z, camera)
    ];
    polygon(wall, index % 2 ? 'rgba(208,218,223,.94)' : 'rgba(225,232,235,.94)', '#84949d', 1.2);
    drawLine(wall[2], wall[3], 'rgba(255,255,255,.8)', 1);
  });
}

function drawTreadPattern(camera) {
  const floorCenter = project(length / 2, width / 2, camera);
  const pixelsPerMeter = camera.focal / floorCenter.depth;
  const spacing = Math.max(1, Math.ceil((10 / Math.max(1, pixelsPerMeter)) * 2) / 2);
  const offset = spacing / 2;

  ctx.save();
  ctx.lineCap = 'round';
  for (let x = offset; x < length; x += spacing) {
    for (let z = offset; z < width; z += spacing) {
      const center = project(x, z, camera);
      const size = Math.max(1.1, Math.min(3.2, 23 / center.depth));
      const direction = ((Math.floor(x * 2) + Math.floor(z * 2)) % 2) ? 1 : -1;
      const shine = direction > 0 ? 'rgba(255,255,255,.38)' : 'rgba(75,91,103,.30)';
      const shade = direction > 0 ? 'rgba(73,88,99,.28)' : 'rgba(255,255,255,.36)';
      drawLine({ x: center.x - size, y: center.y + size * 0.45 }, { x: center.x, y: center.y - size * 0.45 }, shine, Math.max(.7, size * .65));
      drawLine({ x: center.x, y: center.y - size * 0.45 }, { x: center.x + size, y: center.y + size * 0.45 }, shade, Math.max(.7, size * .65));
    }
  }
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
  const metal = ctx.createLinearGradient(0, h * .2, w, h * .85);
  metal.addColorStop(0, '#dfe5e8');
  metal.addColorStop(.35, '#bfc9cf');
  metal.addColorStop(.68, '#d7dee2');
  metal.addColorStop(1, '#aeb9c0');
  ctx.save();
  ctx.shadowColor = 'rgba(44, 61, 74, .19)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 17;
  ctx.beginPath();
  cells.forEach(cell => {
    const points = [project(cell.x1, cell.z1, camera), project(cell.x2, cell.z1, camera), project(cell.x2, cell.z2, camera), project(cell.x1, cell.z2, camera)];
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.closePath();
  });
  ctx.fillStyle = '#aab4bb';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  cells.forEach(cell => {
    const points = [project(cell.x1, cell.z1, camera), project(cell.x2, cell.z1, camera), project(cell.x2, cell.z2, camera), project(cell.x1, cell.z2, camera)];
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.closePath();
  });
  ctx.fillStyle = metal;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  cells.forEach(cell => {
    const points = [project(cell.x1, cell.z1, camera), project(cell.x2, cell.z1, camera), project(cell.x2, cell.z2, camera), project(cell.x1, cell.z2, camera)];
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.closePath();
  });
  ctx.clip();

  drawTreadPattern(camera);
  for (let x = 0; x <= length + 0.001; x += 1) {
    const a = project(x, 0, camera);
    const b = project(x, width, camera);
    drawLine(a, b, x % 5 === 0 ? 'rgba(43,66,79,.26)' : 'rgba(43,66,79,.13)', x % 5 === 0 ? 1 : .65);
  }
  for (let z = 0; z <= width + 0.001; z += 1) {
    const a = project(0, z, camera);
    const b = project(length, z, camera);
    drawLine(a, b, z % 5 === 0 ? 'rgba(43,66,79,.26)' : 'rgba(43,66,79,.13)', z % 5 === 0 ? 1 : .65);
  }
  ctx.restore();

  const highlightedFloorArea = selectedFloorArea || hoveredFloorArea;
  if (floorAreaPicking && highlightedFloorArea) {
    cellsInsideRegion(highlightedFloorArea).forEach(cell => {
      const points = [project(cell.x1, cell.z1, camera), project(cell.x2, cell.z1, camera), project(cell.x2, cell.z2, camera), project(cell.x1, cell.z2, camera)];
      polygon(points, 'rgba(67, 177, 238, .43)', '#168bd0', 1.5);
    });
  }
  drawWalls(camera);
  drawShelves(camera);
  drawRulers(camera);
  if (person) drawPerson(camera);
  floorBoundaryEdges().forEach(edge => drawLine(project(edge.a.x, 0, edge.a.z, camera), project(edge.b.x, 0, edge.b.z, camera), '#71828d', 1.5));
  drawIntersectionPoint(camera);
  drawDimensionLabel(project(length / 2, 0, camera), `${formatNumber(length)} m`, w, h);
  drawDimensionLabel(project(0, width / 2, camera), `${formatNumber(width)} m`, w, h);
}

function drawPerson(camera) {
  const lateral = (offset, y) => project3D(
    person.x + offset * Math.cos(camera.angle),
    y,
    person.z - offset * Math.sin(camera.angle),
    camera
  );
  const segment = (start, end, color, width) => {
    const a = lateral(start[0], start[1]);
    const b = lateral(end[0], end[1]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width * camera.focal / ((a.depth + b.depth) / 2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  // A compact, front-facing stick figure scaled to 1.80 m.
  segment([-0.07, 0.98], [-0.11, 0.53], '#34495e', 0.13);
  segment([-0.11, 0.53], [-0.15, 0.06], '#34495e', 0.105);
  segment([0.07, 0.98], [0.11, 0.53], '#34495e', 0.13);
  segment([0.11, 0.53], [0.15, 0.06], '#34495e', 0.105);
  segment([0, 1.43], [0, 0.96], '#159b81', 0.28);
  segment([0, 1.43], [-0.22, 1.32], '#159b81', 0.085);
  segment([-0.22, 1.32], [-0.25, 1.14], '#159b81', 0.07);
  segment([0, 1.43], [0.22, 1.32], '#159b81', 0.085);
  segment([0.22, 1.32], [0.25, 1.14], '#159b81', 0.07);

  const head = lateral(0, 1.67);
  const headRadius = 0.12 * camera.focal / head.depth;
  ctx.beginPath();
  ctx.arc(head.x, head.y, Math.max(3, headRadius), 0, Math.PI * 2);
  ctx.fillStyle = '#e5b995';
  ctx.fill();
  ctx.lineWidth = Math.max(1, 0.025 * camera.focal / head.depth);
  ctx.strokeStyle = '#34495e';
  ctx.stroke();

  const labelY = head.y - headRadius - 8;
  ctx.font = '600 10px DM Sans, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const labelWidth = ctx.measureText('1,80 m').width + 12;
  ctx.fillStyle = 'rgba(255,255,255,.94)';
  ctx.strokeStyle = 'rgba(52,73,94,.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(head.x - labelWidth / 2, labelY - 9, labelWidth, 18, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#40505c';
  ctx.fillText('1,80 m', head.x, labelY);
}

function drawDimensionLabel(point, label, w, h) {
  const x = Math.max(40, Math.min(w - 40, point.x));
  const y = Math.max(27, Math.min(h - 35, point.y));
  ctx.font = '600 10px DM Sans, sans-serif';
  const widthOfText = ctx.measureText(label).width + 16;
  ctx.fillStyle = 'rgba(255,255,255,.94)';
  ctx.strokeStyle = 'rgba(87,105,118,.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x - widthOfText / 2, y - 10, widthOfText, 20, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#40505c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y);
}

function progressEase(progress) {
  const t = Math.max(0, Math.min(1, progress));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function interpolateFloorAreaCamera(from, to, progress) {
  const camera = {};
  ['cx', 'cy', 'distance', 'focal', 'targetX', 'targetY', 'targetZ', 'elevation'].forEach(key => {
    camera[key] = from[key] + (to[key] - from[key]) * progress;
  });
  const angleDelta = Math.atan2(Math.sin(to.angle - from.angle), Math.cos(to.angle - from.angle));
  camera.angle = from.angle + angleDelta * progress;
  return camera;
}

function animateFloorAreaCamera() {
  if (!floorAreaPicking || !floorAreaCameraTransition) {
    floorAreaCameraFrame = null;
    return;
  }
  const progress = Math.min(1, (performance.now() - floorAreaCameraTransition.startedAt) / 850);
  if (progress >= 1) {
    floorAreaCameraTransition = null;
    floorAreaCameraFrame = null;
  }
  draw();
  if (progress < 1) floorAreaCameraFrame = requestAnimationFrame(animateFloorAreaCamera);
}

function createCamera(w, h) {
  const focusedShelf = shelves.find(shelf => shelf.id === focusedShelfId);
  const focal = Math.min(w, h) * 1.1 * view.zoom;
  if (floorAreaPicking && markedIntersection && markedIntersectionAxis === 'intersection') {
    const distance = Math.max(length, width) * 1.45 + 7;
    const fitScale = Math.min(w * 0.84 / length, h * 0.78 / width);
    const topCamera = {
      cx: w / 2,
      cy: h / 2,
      distance,
      focal: distance * fitScale,
      targetX: length / 2,
      targetY: 0,
      targetZ: width / 2,
      angle: 0,
      elevation: Math.PI / 2
    };
    return floorAreaCameraTransition
      ? interpolateFloorAreaCamera(floorAreaCameraTransition.from, topCamera, progressEase((performance.now() - floorAreaCameraTransition.startedAt) / 850))
      : topCamera;
  }
  if (focusedShelf) {
    const levelFocused = focusedLevelIndex !== null;
    const fitScale = levelFocused
      ? Math.min(w * 0.72 / Math.max(focusedShelf.length, 0.5), h * 0.62 / Math.max(focusedShelf.width, 0.5))
      : Math.min(w * 0.68 / Math.max(focusedShelf.length, 0.5), h * 0.68 / Math.max(focusedShelf.height, 0.5));
    return {
      cx: w / 2,
      cy: h / 2,
      distance: Math.max(2, focal / fitScale + focusedShelf.width / 2 + 1),
      focal,
      targetX: focusedShelf.x,
      targetY: levelFocused ? shelfLevelY(focusedShelf, focusedLevelIndex) + Math.min(0.04, focusedShelf.height / 5) / 2 : focusedShelf.height / 2,
      targetZ: focusedShelf.z,
      angle: focusedCameraAngle,
      elevation: focusedCameraElevation
    };
  }
  return {
    cx: w / 2 + view.panX,
    cy: h * 0.57 + view.panY,
    distance: Math.max(length, width) * 1.45 + 7,
    focal,
    targetX: length / 2,
    targetY: 0,
    targetZ: width / 2,
    angle: view.angle,
    elevation: view.elevation
  };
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
  levelViewInfo.hidden = true;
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
  levelViewInfo.textContent = `Piso ${level + 1} de ${shelf.levels} · ${formatNumber(shelf.length)} × ${formatNumber(shelf.width)} m · Separación vertical: ${spacing}`;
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
    levelViewInfo.hidden = true;
    exitShelfViewButton.textContent = '← Volver al plano de bodega';
  } else {
    focusedShelfId = null;
    exitShelfViewButton.hidden = true;
  }
  view.zoom = 1;
  targetZoom = 1;
  syncProductPanel();
  draw();
}

exitShelfViewButton.addEventListener('click', exitShelfView);

function resetView() {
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
  if (!rulersVisible) { floorAreaPicking = false; pointPlacementMode = false; hoveredFloorArea = null; selectedFloorArea = null; }
  updateFloorEditControls();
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
  if (!floorAreaPicking) {
    const w = canvas.width / pixelRatio;
    const h = canvas.height / pixelRatio;
    floorAreaCameraTransition = {
      from: createCamera(w, h),
      startedAt: performance.now()
    };
    floorAreaPicking = true;
    if (floorAreaCameraFrame !== null) cancelAnimationFrame(floorAreaCameraFrame);
    floorAreaCameraFrame = requestAnimationFrame(animateFloorAreaCamera);
  } else {
    floorAreaPicking = false;
    floorAreaCameraTransition = null;
    if (floorAreaCameraFrame !== null) cancelAnimationFrame(floorAreaCameraFrame);
    floorAreaCameraFrame = null;
  }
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
  if (!shelfFitsRoom(candidate)) return;
  keepShelfOnFloor(candidate);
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
function screenDeltaToWorld(shelf, deltaX, deltaY, planeY = 0, localX = 0, localZ = 0) {
  const step = 0.01;
  const angle = shelf.rotation * Math.PI / 180;
  const worldX = shelf.x + localX * Math.cos(angle) - localZ * Math.sin(angle);
  const worldZ = shelf.z + localX * Math.sin(angle) + localZ * Math.cos(angle);
  const center = project3D(worldX, planeY, worldZ, currentCamera);
  const alongX = project3D(worldX + step, planeY, worldZ, currentCamera);
  const alongZ = project3D(worldX, planeY, worldZ + step, currentCamera);
  const ax = (alongX.x - center.x) / step;
  const ay = (alongX.y - center.y) / step;
  const bx = (alongZ.x - center.x) / step;
  const by = (alongZ.y - center.y) / step;
  const determinant = ax * by - bx * ay;
  if (Math.abs(determinant) < 0.0001) return { x: 0, z: 0 };
  return { x: (deltaX * by - bx * deltaY) / determinant, z: (ax * deltaY - deltaX * ay) / determinant };
}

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
  if (!shelfFitsRoom(shelf)) {
    window.alert('La repisa (largo o ancho) es más grande que el espacio disponible de la bodega. Aumenta las dimensiones de la bodega para poder agregarla.');
    return;
  }
  const step = 0.5;
  let placed = false;
  for (let ring = 0; ring < 14 && !placed; ring++) {
    for (let dx = -ring; dx <= ring && !placed; dx++) {
      for (const dz of [-ring, ring]) {
        shelf.x = length / 2 + dx * step;
        shelf.z = width / 2 + dz * step;
        keepShelfOnFloor(shelf);
        const bounds = shelfBounds(shelf);
        if (!shelves.some(other => shelvesOverlap(shelf, other))) { placed = true; break; }
      }
    }
  }
  if (!placed) {
    document.getElementById('shelfSelectionHint').textContent = 'No hay espacio libre para agregar otra repisa.';
    return;
  }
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
      if (productCodeExists(code, product.id)) {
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
document.getElementById('exportWarehouse').addEventListener('click', () => {
  const requestedName = window.prompt('¿Qué nombre quieres ponerle al archivo?', 'mi-bodega');
  if (requestedName === null) return;
  const baseName = requestedName.trim().replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-').replace(/\.json$/i, '').trim();
  const fileName = `${baseName || 'mi-bodega'}.json`;
  const warehouse = {
    version: 3,
    dimensions: { length, width, wallHeight },
    removedFloorAreas: removedFloorAreas.map(area => ({ ...area })),
    shelves: shelves.map(shelf => ({
      id: shelf.id,
      name: shelf.name,
      identifier: shelf.identifier,
      length: shelf.length,
      width: shelf.width,
      height: shelf.height,
      levels: shelf.levels,
      levelPositions: Array.isArray(shelf.levelPositions) ? [...shelf.levelPositions] : null,
      x: shelf.x,
      z: shelf.z,
      rotation: shelf.rotation,
      locked: Boolean(shelf.locked),
      products: shelf.products ? Object.fromEntries(Object.entries(shelf.products).map(([level, items]) => [level, items.map(product => ({ ...product }))])) : {}
    })),
    person: person ? { x: person.x, z: person.z } : null
  };
  const file = new Blob([JSON.stringify(warehouse, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

const warehouseFileInput = document.getElementById('warehouseFileInput');
document.getElementById('importWarehouse').addEventListener('click', () => warehouseFileInput.click());
warehouseFileInput.addEventListener('change', async () => {
  const file = warehouseFileInput.files[0];
  if (!file) return;

  try {
    const data = JSON.parse(await file.text());
    const dimensions = data?.dimensions;
    const validNumber = value => Number.isFinite(value);
    if (!dimensions || !validNumber(dimensions.length) || dimensions.length < 1 || dimensions.length > 100
      || !validNumber(dimensions.width) || dimensions.width < 1 || dimensions.width > 100
      || !validNumber(dimensions.wallHeight) || dimensions.wallHeight < 1 || dimensions.wallHeight > 30
      || !Array.isArray(data.shelves)) {
      throw new Error('El archivo no contiene dimensiones o repisas válidas.');
    }

    const importedAreas = data.removedFloorAreas === undefined ? [] : data.removedFloorAreas;
    if (!Array.isArray(importedAreas) || importedAreas.some(area => !area
      || !validNumber(area.x1) || !validNumber(area.x2) || !validNumber(area.z1) || !validNumber(area.z2)
      || area.x1 < 0 || area.x2 > dimensions.length || area.x1 >= area.x2
      || area.z1 < 0 || area.z2 > dimensions.width || area.z1 >= area.z2)) {
      throw new Error('Las áreas de suelo eliminadas no tienen un formato válido.');
    }
    const importedShelves = data.shelves.map(item => {
      if (!item || !Number.isInteger(item.id) || item.id < 1
        || typeof item.name !== 'string' || typeof item.identifier !== 'string'
        || !validNumber(item.length) || item.length < 0.5 || item.length > 100
        || !validNumber(item.width) || item.width < 0.5 || item.width > 100
        || !validNumber(item.height) || item.height < 0.5 || item.height > 30
        || !Number.isInteger(item.levels) || item.levels < 1 || item.levels > 20
        || !validNumber(item.x) || !validNumber(item.z) || !validNumber(item.rotation)) {
        throw new Error('Una o más repisas contienen datos no válidos.');
      }
      const shelf = {
        id: item.id,
        name: item.name,
        identifier: item.identifier,
        length: item.length,
        width: item.width,
        height: item.height,
        levels: item.levels,
        x: item.x,
        z: item.z,
        rotation: ((item.rotation % 360) + 360) % 360,
        locked: Boolean(item.locked)
      };
      if (item.levelPositions !== null && item.levelPositions !== undefined) {
        if (!Array.isArray(item.levelPositions) || item.levelPositions.length !== shelf.levels
          || item.levelPositions.some((position, index, positions) => !validNumber(position) || position < 0 || position > 1
            || (index > 0 && position <= positions[index - 1]))) {
          throw new Error('Las posiciones de los pisos de una repisa no son válidas.');
        }
        shelf.levelPositions = [...item.levelPositions];
      }
      shelf.products = {};
      if (item.products !== undefined && (!item.products || typeof item.products !== 'object' || Array.isArray(item.products))) {
        throw new Error('Los productos de una repisa no tienen un formato válido.');
      }
      Object.entries(item.products || {}).forEach(([levelKey, products]) => {
        const level = Number(levelKey);
        if (!Number.isInteger(level) || level < 0 || level >= shelf.levels || !Array.isArray(products)) {
          throw new Error('Un piso contiene una lista de productos no válida.');
        }
        shelf.products[level] = products.map(product => {
          if (!product || !Number.isInteger(product.id) || product.id < 1
            || typeof product.code !== 'string' || !product.code.trim()
            || typeof product.name !== 'string' || typeof product.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(product.color)
            || !validNumber(product.length) || product.length < 0.05
            || !validNumber(product.width) || product.width < 0.05
            || !validNumber(product.height) || product.height < 0.05
            || !validNumber(product.x) || !validNumber(product.z)) {
            throw new Error('Un producto contiene datos no válidos.');
          }
          const parsedProduct = {
            ...product,
            code: product.code.trim(),
            name: product.name.trim() || product.code.trim(),
            showLabel: Boolean(product.showLabel)
          };
          if (!productFitsFloor(parsedProduct, shelf)) throw new Error('Un producto no cabe en el piso de su repisa.');
          return parsedProduct;
        });
      });
      return shelf;
    });

    if (new Set(importedShelves.map(shelf => shelf.id)).size !== importedShelves.length) {
      throw new Error('El archivo contiene identificadores de repisa duplicados.');
    }
    const importedProducts = importedShelves.flatMap(shelf => Object.values(shelf.products).flat());
    if (new Set(importedProducts.map(product => product.id)).size !== importedProducts.length) {
      throw new Error('El archivo contiene identificadores de producto duplicados.');
    }
    const productCodes = importedProducts.map(product => product.code.trim().toLocaleLowerCase());
    if (new Set(productCodes).size !== productCodes.length) {
      throw new Error('El archivo contiene códigos de producto duplicados.');
    }
    const fitImportedShelf = shelf => {
      const bounds = shelfBounds(shelf);
      const minX = bounds.halfX + WALL_CLEARANCE;
      const minZ = bounds.halfZ + WALL_CLEARANCE;
      const epsilon = 1e-6;
      if (minX * 2 > dimensions.length + epsilon || minZ * 2 > dimensions.width + epsilon) return false;

      // Clamp tiny boundary drift (or stale positions) while preserving the shelf dimensions.
      shelf.x = Math.max(minX, Math.min(dimensions.length - minX, shelf.x));
      shelf.z = Math.max(minZ, Math.min(dimensions.width - minZ, shelf.z));
      return true;
    };
    if (importedShelves.some(shelf => !fitImportedShelf(shelf))) {
      throw new Error('Una repisa no cabe dentro de las dimensiones de la bodega del archivo.');
    }
    const previousRemovedAreas = removedFloorAreas;
    removedFloorAreas = importedAreas.map(area => ({ ...area }));
    const importedShelfAreaConflict = importedShelves.some(shelf => floorCells().some(cell =>
      importedAreas.some(area => {
        const centerX = (cell.x1 + cell.x2) / 2;
        const centerZ = (cell.z1 + cell.z2) / 2;
        return false;
      }) && false));
    removedFloorAreas = previousRemovedAreas;
    if (importedShelfAreaConflict) throw new Error('Una repisa está fuera de la superficie de suelo disponible.');
    for (let index = 0; index < importedShelves.length; index++) {
      if (importedShelves.slice(0, index).some(other => shelvesOverlap(importedShelves[index], other))) {
        throw new Error('El archivo contiene repisas superpuestas.');
      }
    }

    let importedPerson = null;
    if (data.person !== null && data.person !== undefined) {
      if (!validNumber(data.person.x) || !validNumber(data.person.z)) {
        throw new Error('La posición de la persona de referencia no es válida.');
      }
      importedPerson = {
        x: Math.max(0.28, Math.min(dimensions.length - 0.28, data.person.x)),
        z: Math.max(0.28, Math.min(dimensions.width - 0.28, data.person.z))
      };
    }

    length = dimensions.length;
    width = dimensions.width;
    wallHeight = dimensions.wallHeight;
    removedFloorAreas = importedAreas.map(area => ({ ...area }));
    markedIntersection = null;
    floorAreaPicking = false;
    hoveredFloorArea = null;
    lengthInput.value = String(length);
    widthInput.value = String(width);
    wallHeightInput.value = String(wallHeight);
    shelves.splice(0, shelves.length, ...importedShelves);
    person = importedPerson;
    nextShelfId = importedShelves.reduce((highest, shelf) => Math.max(highest, shelf.id), 0) + 1;
    nextProductId = importedProducts.reduce((highest, product) => Math.max(highest, product.id), 0) + 1;
    selectedProductId = null;
    selectedShelfId = null;
    hoveredShelfId = null;
    focusedShelfId = null;
    focusedLevelIndex = null;
    selectedShelfLevelIndex = null;
    hoveredLevelIndex = null;
    exitShelfViewButton.hidden = true;
    levelViewInfo.hidden = true;
    document.getElementById('addPerson').disabled = Boolean(person);
    document.getElementById('removePerson').disabled = !person;
    updateDimensions();
    updateFloorEditControls();
    syncShelfPanel();
    draw();
    document.getElementById('shelfSelectionHint').textContent = 'Bodega cargada correctamente.';
  } catch (error) {
    window.alert(`No se pudo cargar la bodega: ${error.message}`);
  } finally {
    warehouseFileInput.value = '';
  }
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
  if (!shelfFitsRoom(duplicate)) {
    document.getElementById('shelfSelectionHint').textContent = 'La repisa no cabe en el espacio disponible de la bodega.';
    return;
  }

  const step = 0.5;
  let placed = false;
  const maxRing = Math.ceil(Math.max(length, width) / step);
  for (let ring = 1; ring <= maxRing && !placed; ring++) {
    for (let dx = -ring; dx <= ring && !placed; dx++) {
      for (const dz of [-ring, ring]) {
        duplicate.x = source.x + dx * step;
        duplicate.z = source.z + dz * step;
        keepShelfOnFloor(duplicate);
        if (!hasShelfCollision(duplicate)) { placed = true; break; }
      }
    }
    for (let dz = -ring + 1; dz < ring && !placed; dz++) {
      for (const dx of [-ring, ring]) {
        duplicate.x = source.x + dx * step;
        duplicate.z = source.z + dz * step;
        keepShelfOnFloor(duplicate);
        if (!hasShelfCollision(duplicate)) { placed = true; break; }
      }
    }
  }
  if (!placed) {
    document.getElementById('shelfSelectionHint').textContent = 'No hay espacio libre para duplicar esta repisa.';
    return;
  }

  const insertedId = source.id + 1;
  shelves.forEach(shelf => {
    if (shelf.id < insertedId) return;
    const oldId = shelf.id;
    const oldDefaultName = `Repisa ${String(oldId).padStart(2, '0')}`;
    shelf.id++;
    shelf.identifier = `A${shelf.id}`;
    if (shelf.name === oldDefaultName) shelf.name = `Repisa ${String(shelf.id).padStart(2, '0')}`;
  });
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
    if (!shelfFitsRoom(candidate)) {
      syncShelfPanel();
      return;
    }
    keepShelfOnFloor(candidate);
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
      document.getElementById('shelfSelectionHint').textContent = `Piso ${level + 1} seleccionado · Arrástralo para moverlo o pulsa Suprimir para eliminarlo.`;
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
      const delta = screenDeltaToWorld(
        shelf,
        x - productPointer.lastX,
        y - productPointer.lastY,
        levelY,
        product.x,
        product.z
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
    const delta = screenDeltaToWorld(
      rulerAnchor,
      x - rulerPointer.lastX,
      y - rulerPointer.lastY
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
    const delta = screenDeltaToWorld(person, x - personPointer.lastX, y - personPointer.lastY);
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
  const delta = screenDeltaToWorld(shelf, x - shelfPointer.lastX, y - shelfPointer.lastY);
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
    keepShelfOnFloor(shelf);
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
