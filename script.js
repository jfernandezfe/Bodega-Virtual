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
let length = 7;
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
const shelfInputs = {
  length: document.getElementById('shelfLength'),
  width: document.getElementById('shelfWidth'),
  height: document.getElementById('shelfHeight'),
  levels: document.getElementById('shelfLevels'),
  x: document.getElementById('shelfX'),
  z: document.getElementById('shelfZ')
};
const shelfPanel = document.getElementById('shelfPanel');
const shelfLockButton = document.getElementById('shelfLockButton');
const duplicateShelfButton = document.getElementById('duplicateShelfButton');
const shelfNameInput = document.getElementById('shelfName');
const shelfIdentifierInput = document.getElementById('shelfIdentifier');

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2))).replace('.', ',');
}

function updateDimensions() {
  const newLength = Number(lengthInput.value);
  const newWidth = Number(widthInput.value);
  const newWallHeight = Number(wallHeightInput.value);
  if (Number.isFinite(newLength) && newLength >= 1 && newLength <= 100) length = newLength;
  if (Number.isFinite(newWidth) && newWidth >= 1 && newWidth <= 100) width = newWidth;
  if (Number.isFinite(newWallHeight) && newWallHeight >= 1 && newWallHeight <= 30) wallHeight = newWallHeight;
  areaValue.textContent = formatNumber(length * width);
  areaFormula.textContent = `${formatNumber(length)} m × ${formatNumber(width)} m`;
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
  const minY = level > 0 ? shelf.levelPositions[level - 1] * shelf.height + gap : 0.08;
  const maxY = level < shelf.levels - 1 ? shelf.levelPositions[level + 1] * shelf.height - gap : shelf.height - 0.08;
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
    }
  });
  faces.sort((a, b) => b.depth - a.depth);
  faces.forEach(face => {
    const highlighted = focusedShelfId === null && !face.locked && (face.selected || face.hovered);
    const outline = '#078d75';
    polygon(face.points, face.fill, highlighted ? outline : 'rgba(55,78,72,.48)', highlighted ? 1.8 : 0.7);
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

function drawWalls(camera) {
  const corners = [
    { x: 0, z: 0 },
    { x: length, z: 0 },
    { x: length, z: width },
    { x: 0, z: width }
  ];
  const backCorner = corners.reduce((farthest, corner) => {
    const point = project(corner.x, corner.z, camera);
    return point.depth > farthest.depth ? { ...corner, depth: point.depth } : farthest;
  }, { ...corners[0], depth: -Infinity });
  const neighbors = [
    { x: backCorner.x === 0 ? length : 0, z: backCorner.z },
    { x: backCorner.x, z: backCorner.z === 0 ? width : 0 }
  ];

  neighbors.forEach((neighbor, index) => {
    const wall = [
      project3D(backCorner.x, 0, backCorner.z, camera),
      project3D(neighbor.x, 0, neighbor.z, camera),
      project3D(neighbor.x, wallHeight, neighbor.z, camera),
      project3D(backCorner.x, wallHeight, backCorner.z, camera)
    ];
    polygon(wall, index === 0 ? 'rgba(225,232,235,.94)' : 'rgba(208,218,223,.94)', '#84949d', 1.2);
    drawLine(wall[2], wall[3], 'rgba(255,255,255,.8)', 1);
  });
}

function drawTreadPattern(camera) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let x = 0.25; x < length; x += 0.5) {
    for (let z = 0.25; z < width; z += 0.5) {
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
  const corners = [project(0, 0, camera), project(length, 0, camera), project(length, width, camera), project(0, width, camera)];

  ctx.save();
  ctx.shadowColor = 'rgba(44, 61, 74, .19)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 17;
  polygon(corners, '#aab4bb');
  ctx.restore();

  // Soft, low-opacity reflection beneath the metallic floor.
  ctx.save();
  ctx.globalAlpha = .09;
  ctx.translate(0, camera.cy * 2 + 20);
  ctx.scale(1, -0.34);
  polygon(corners, '#88969f');
  ctx.restore();
  const reflectionFade = ctx.createLinearGradient(0, camera.cy + 20, 0, h);
  reflectionFade.addColorStop(0, 'rgba(245,248,249,.10)');
  reflectionFade.addColorStop(1, 'rgba(245,248,249,1)');
  ctx.fillStyle = reflectionFade;
  ctx.fillRect(0, camera.cy, w, h - camera.cy);

  const metal = ctx.createLinearGradient(0, h * .2, w, h * .85);
  metal.addColorStop(0, '#dfe5e8');
  metal.addColorStop(.35, '#bfc9cf');
  metal.addColorStop(.68, '#d7dee2');
  metal.addColorStop(1, '#aeb9c0');
  polygon(corners, metal, '#71828d', 1.5);

  ctx.save();
  ctx.beginPath();
  corners.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
  ctx.closePath();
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

  drawWalls(camera);
  drawShelves(camera);
  if (person) drawPerson(camera);
  polygon(corners, null, '#71828d', 1.5);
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

function createCamera(w, h) {
  const focusedShelf = shelves.find(shelf => shelf.id === focusedShelfId);
  const focal = Math.min(w, h) * 1.1 * view.zoom;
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
  exitShelfViewButton.textContent = '← Volver a la repisa';
  exitShelfViewButton.hidden = false;
  draw();
}

function exitShelfView() {
  selectedShelfLevelIndex = null;
  shelfLevelPointer.draggingIndex = null;
  if (focusedLevelIndex !== null) {
    focusedLevelIndex = null;
    levelViewInfo.hidden = true;
    exitShelfViewButton.textContent = '← Volver al plano de bodega';
  } else {
    focusedShelfId = null;
    exitShelfViewButton.hidden = true;
  }
  view.zoom = 1;
  targetZoom = 1;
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
  targetZoom = Math.max(0.5, Math.min(12, targetZoom * (event.deltaY < 0 ? 1.12 : 0.89)));
  if (zoomFrame === null) zoomFrame = requestAnimationFrame(animateZoom);
}, { passive: false });

lengthInput.addEventListener('input', updateDimensions);
widthInput.addEventListener('input', updateDimensions);
wallHeightInput.addEventListener('input', updateDimensions);
lengthInput.addEventListener('change', () => { lengthInput.value = String(length); updateDimensions(); });
widthInput.addEventListener('change', () => { widthInput.value = String(width); updateDimensions(); });
wallHeightInput.addEventListener('change', () => { wallHeightInput.value = String(wallHeight); updateDimensions(); });
document.getElementById('resetView').addEventListener('click', resetView);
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
  if (!shelf || !currentCamera) {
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
  if (event.pointerType !== 'mouse' || shelfPointer.draggingId !== null || shelfLevelPointer.draggingIndex !== null) return;
  if (view.dragging || view.panning) {
    if (hoveredShelfId !== null || hoveredLevelIndex !== null) {
      hoveredShelfId = null;
      hoveredLevelIndex = null;
      draw();
    }
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  if (focusedShelfId !== null) {
    const shelf = shelves.find(item => item.id === focusedShelfId);
    let nextLevel = null;
    if (shelf && focusedLevelIndex !== null) {
      if (pointInPolygon(x, y, shelfLevelSurfaceCorners(shelf, focusedLevelIndex, currentCamera))) nextLevel = focusedLevelIndex;
    } else if (shelf) {
      nextLevel = findLevelAt(shelf, x, y);
    }
    if (nextLevel !== hoveredLevelIndex || hoveredShelfId !== null) {
      hoveredLevelIndex = nextLevel;
      hoveredShelfId = null;
      draw();
    }
    return;
  }
  const shelf = findShelfAt(x, y);
  const nextHoveredId = shelf ? shelf.id : null;
  if (nextHoveredId !== hoveredShelfId || hoveredLevelIndex !== null) {
    hoveredShelfId = nextHoveredId;
    hoveredLevelIndex = null;
    draw();
  }
}, true);
canvas.addEventListener('pointerleave', event => {
  if (event.pointerType !== 'mouse' || (hoveredShelfId === null && hoveredLevelIndex === null)) return;
  hoveredShelfId = null;
  hoveredLevelIndex = null;
  draw();
});

let currentCamera = null;
function screenDeltaToWorld(shelf, deltaX, deltaY) {
  const step = 0.01;
  const center = project3D(shelf.x, 0, shelf.z, currentCamera);
  const alongX = project3D(shelf.x + step, 0, shelf.z, currentCamera);
  const alongZ = project3D(shelf.x, 0, shelf.z + step, currentCamera);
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
  if (event.button !== 0 || !currentCamera || focusedLevelIndex !== null) return;
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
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
function endShelfDrag() { shelfPointer.draggingId = null; personPointer.dragging = false; shelfLevelPointer.draggingIndex = null; }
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
};
syncShelfPanel();
