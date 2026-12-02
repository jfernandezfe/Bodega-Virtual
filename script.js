const canvas = document.getElementById('floorCanvas');
const ctx = canvas.getContext('2d');
const lengthInput = document.getElementById('lengthInput');
const widthInput = document.getElementById('widthInput');
const wallHeightInput = document.getElementById('wallHeightInput');
const areaValue = document.getElementById('areaValue');
const areaFormula = document.getElementById('areaFormula');
const settingsPanel = document.getElementById('settingsPanel');

const view = { angle: -0.68, elevation: 0.83, zoom: 1, dragging: false, panning: false, panX: 0, panY: 0, lastX: 0, lastY: 0 };
let length = 12;
let width = 8;
let wallHeight = 3;
let pixelRatio = 1;

const shelves = [];
let selectedShelfId = null;
let hoveredShelfId = null;
let nextShelfId = 1;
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
  const dx = x - length / 2;
  const dz = z - width / 2;
  const right = dx * Math.cos(view.angle) - dz * Math.sin(view.angle);
  const up = dx * (-Math.sin(view.angle) * Math.sin(view.elevation)) + dz * (-Math.cos(view.angle) * Math.sin(view.elevation)) + y * Math.cos(view.elevation);
  const forward = dx * (-Math.sin(view.angle) * Math.cos(view.elevation)) + dz * (-Math.cos(view.angle) * Math.cos(view.elevation)) - y * Math.sin(view.elevation);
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
  shelves.forEach(shelf => {
    const post = Math.min(0.08, shelf.width / 10, shelf.length / 10);
    const dropOffset = shelf.dropOffset || 0;
    const corners = shelfCorners(shelf);
    corners.forEach(corner => addShelfCuboid(faces, shelf, corner.x, shelf.height / 2 + dropOffset, corner.z, post, shelf.height, post));
    for (let level = 0; level < shelf.levels; level++) {
      const y = shelf.levels === 1 ? Math.min(0.12, shelf.height / 2) : 0.08 + (shelf.height - 0.16) * level / (shelf.levels - 1);
      addShelfCuboid(faces, shelf, shelf.x, y + dropOffset, shelf.z, shelf.length, Math.min(0.04, shelf.height / 5), shelf.width);
    }
  });
  faces.sort((a, b) => b.depth - a.depth);
  faces.forEach(face => {
    const highlighted = face.selected || face.hovered;
    const outline = face.locked ? '#d94343' : '#078d75';
    polygon(face.points, face.fill, highlighted ? outline : 'rgba(55,78,72,.48)', highlighted ? 1.8 : 0.7);
  });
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
  const camera = {
    cx: w / 2 + view.panX,
    cy: h * 0.57 + view.panY,
    distance,
    focal: Math.min(w, h) * 1.1 * view.zoom
  };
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
  polygon(corners, null, '#71828d', 1.5);
  drawDimensionLabel(project(length / 2, 0, camera), `${formatNumber(length)} m`, w, h);
  drawDimensionLabel(project(0, width / 2, camera), `${formatNumber(width)} m`, w, h);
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

function resetView() {
  view.angle = -0.68;
  view.elevation = 0.83;
  view.zoom = 1;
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
  if (view.panning) {
    view.panX += deltaX;
    view.panY += deltaY;
  } else {
    view.angle -= deltaX * 0.008;
    view.elevation = Math.max(0, Math.min(Math.PI / 2, view.elevation + deltaY * 0.006));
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
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  view.zoom = Math.max(0.5, Math.min(6, view.zoom * (event.deltaY < 0 ? 1.12 : 0.89)));
  draw();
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
document.getElementById('maximizePanel').addEventListener('click', () => {
  const maximized = settingsPanel.classList.toggle('is-maximized');
  document.getElementById('maximizePanel').setAttribute('aria-label', maximized ? 'Restaurar tamaño de configuración' : 'Maximizar configuración');
  document.getElementById('maximizePanel').title = maximized ? 'Restaurar tamaño' : 'Maximizar';
  requestAnimationFrame(resizeCanvas);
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
  document.getElementById('rotateShelfLeft').disabled = !shelf || shelf.locked;
  document.getElementById('rotateShelfRight').disabled = !shelf || shelf.locked;
  document.getElementById('deleteShelf').disabled = !shelf || shelf.locked;
  shelfLockButton.hidden = !shelf;
  shelfLockButton.classList.toggle('is-locked', Boolean(shelf && shelf.locked));
  shelfLockButton.classList.toggle('is-unlocked', Boolean(shelf && !shelf.locked));
  if (shelf) {
    shelfLockButton.textContent = shelf.locked ? '🔓' : '🔒';
    shelfLockButton.setAttribute('aria-label', shelf.locked ? 'Desbloquear repisa' : 'Fijar repisa');
    shelfLockButton.title = shelf.locked ? 'Desbloquear repisa' : 'Fijar repisa';
  }
  updateShelfLockButtonPosition();
  document.getElementById('shelfSelectionHint').textContent = shelf
    ? `Repisas creadas: ${shelves.length} · Giro: ${formatNumber(shelf.rotation)}°`
    : 'Selecciona una repisa en el plano para editarla.';
  if (shelf) {
    shelfInputs.length.value = shelf.length;
    shelfInputs.width.value = shelf.width;
    shelfInputs.height.value = shelf.height;
    shelfInputs.levels.value = shelf.levels;
    shelfInputs.x.value = Number(shelf.x.toFixed(2));
    shelfInputs.z.value = Number(shelf.z.toFixed(2));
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
    return;
  }
  const anchor = project3D(shelf.x, shelf.height + 0.25, shelf.z, currentCamera);
  shelfLockButton.style.left = `${anchor.x}px`;
  shelfLockButton.style.top = `${anchor.y}px`;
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
  if (event.pointerType !== 'mouse' || shelfPointer.draggingId !== null) return;
  if (view.dragging || view.panning) {
    if (hoveredShelfId !== null) {
      hoveredShelfId = null;
      draw();
    }
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const shelf = findShelfAt(event.clientX - rect.left, event.clientY - rect.top);
  const nextHoveredId = shelf ? shelf.id : null;
  if (nextHoveredId !== hoveredShelfId) {
    hoveredShelfId = nextHoveredId;
    draw();
  }
}, true);
canvas.addEventListener('pointerleave', event => {
  if (event.pointerType !== 'mouse' || hoveredShelfId === null) return;
  hoveredShelfId = null;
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
  const shelf = { id: nextShelfId++, length: 2, width: 0.8, height: Math.min(2, wallHeight), levels: 3, x: length / 2, z: width / 2, rotation: 0 };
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

document.getElementById('addShelf').addEventListener('click', createShelf);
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

Object.entries(shelfInputs).forEach(([key, input]) => {
  input.addEventListener('input', () => {
    const shelf = selectedShelf();
    if (!shelf) return;
    const value = Number(input.value);
    if (!Number.isFinite(value)) return;
    const candidate = { ...shelf };
    if (key === 'length' || key === 'width') candidate[key] = Math.max(0.5, Math.min(100, value));
    else if (key === 'height') candidate.height = Math.max(0.5, Math.min(30, value));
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

canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !currentCamera) return;
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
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
function endShelfDrag() { shelfPointer.draggingId = null; }
canvas.addEventListener('pointerup', endShelfDrag, true);
canvas.addEventListener('pointercancel', endShelfDrag, true);

function isShelfInputFocused() {
  const active = document.activeElement;
  return active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
}
document.addEventListener('keydown', event => {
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
  const maxDimension = Math.max(length, width);
  currentCamera = {
    cx: w / 2 + view.panX,
    cy: h * 0.57 + view.panY,
    distance: maxDimension * 1.45 + 7,
    focal: Math.min(w, h) * 1.1 * view.zoom
  };
}
const originalDraw = draw;
draw = function () {
  updateCurrentCamera();
  originalDraw();
  updateShelfLockButtonPosition();
};
syncShelfPanel();
