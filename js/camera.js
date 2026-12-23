export function cameraBasis(camera) {
  const ca = Math.cos(camera.angle), sa = Math.sin(camera.angle);
  const ce = Math.cos(camera.elevation), se = Math.sin(camera.elevation);
  return {
    right: { x: ca, y: 0, z: -sa },
    up: { x: -sa * se, y: ce, z: -ca * se },
    forward: { x: -sa * ce, y: -se, z: -ca * ce }
  };
}

// Direction is deliberately unnormalized: the ray parameter is camera depth.
export function screenRay(x, y, camera) {
  const { right, up, forward } = cameraBasis(camera);
  const sx = (x - camera.cx) / camera.focal;
  const sy = (camera.cy - y) / camera.focal;
  return {
    origin: {
      x: camera.targetX - forward.x * camera.distance,
      y: camera.targetY - forward.y * camera.distance,
      z: camera.targetZ - forward.z * camera.distance
    },
    direction: {
      x: forward.x + right.x * sx + up.x * sy,
      y: forward.y + right.y * sx + up.y * sy,
      z: forward.z + right.z * sx + up.z * sy
    },
    near: camera.near ?? 0.05,
    far: camera.far ?? 1000
  };
}

export function screenToPlane(x, y, planeY, camera) {
  const ray = screenRay(x, y, camera);
  if (Math.abs(ray.direction.y) < 1e-8) return null;
  const depth = (planeY - ray.origin.y) / ray.direction.y;
  if (depth < ray.near || depth > ray.far) return null;
  return { x: ray.origin.x + ray.direction.x * depth,
    z: ray.origin.z + ray.direction.z * depth };
}

export function screenDeltaToWorld(shelf, deltaX, deltaY, planeY, localX, localZ, camera, project3D) {
  const angle = shelf.rotation * Math.PI / 180;
  const worldX = shelf.x + localX * Math.cos(angle) - localZ * Math.sin(angle);
  const worldZ = shelf.z + localX * Math.sin(angle) + localZ * Math.cos(angle);
  const center = project3D(worldX, planeY, worldZ, camera);
  const start = screenToPlane(center.x, center.y, planeY, camera);
  const end = screenToPlane(center.x + deltaX, center.y + deltaY, planeY, camera);
  if (!start || !end) return { x: 0, z: 0 };
  return { x: end.x - start.x, z: end.z - start.z };
}

export function createCamera(width, height, options) {
  const {
    shelves,
    focusedShelfId,
    focusedLevelIndex,
    shelfLevelY,
    zoom,
    floorAreaPicking,
    markedIntersection,
    markedIntersectionAxis,
    length,
    roomWidth,
    focusedCameraAngle,
    focusedCameraElevation,
    angle,
    elevation,
    panX,
    panY
  } = options;
  const focusedShelf = shelves.find(shelf => shelf.id === focusedShelfId);
  const focal = Math.min(width, height) * 1.1 * zoom;

  if (floorAreaPicking && markedIntersection && markedIntersectionAxis === 'intersection') {
    const distance = Math.max(length, roomWidth) * 1.45 + 7;
    const fitScale = Math.min(width * 0.84 / length, height * 0.78 / roomWidth);
    return {
      cx: width / 2,
      cy: height / 2,
      distance,
      focal: distance * fitScale,
      targetX: length / 2,
      targetY: 0,
      targetZ: roomWidth / 2,
      angle: 0,
      elevation: Math.PI / 2
    };
  }

  if (focusedShelf) {
    const levelFocused = focusedLevelIndex !== null;
    const fitScale = levelFocused
      ? Math.min(width * 0.72 / Math.max(focusedShelf.length, 0.5), height * 0.62 / Math.max(focusedShelf.width, 0.5))
      : Math.min(width * 0.68 / Math.max(focusedShelf.length, 0.5), height * 0.68 / Math.max(focusedShelf.height, 0.5));
    return {
      cx: width / 2,
      cy: height / 2,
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
    cx: width / 2 + panX,
    cy: height * 0.57 + panY,
    distance: Math.max(length, roomWidth) * 1.45 + 7,
    focal,
    targetX: length / 2,
    targetY: 0,
    targetZ: roomWidth / 2,
    angle,
    elevation
  };
}
