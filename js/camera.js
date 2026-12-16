export function screenDeltaToWorld(shelf, deltaX, deltaY, planeY, localX, localZ, camera, project3D) {
  const step = 0.01;
  const angle = shelf.rotation * Math.PI / 180;
  const worldX = shelf.x + localX * Math.cos(angle) - localZ * Math.sin(angle);
  const worldZ = shelf.z + localX * Math.sin(angle) + localZ * Math.cos(angle);
  const center = project3D(worldX, planeY, worldZ, camera);
  const alongX = project3D(worldX + step, planeY, worldZ, camera);
  const alongZ = project3D(worldX, planeY, worldZ + step, camera);
  const ax = (alongX.x - center.x) / step;
  const ay = (alongX.y - center.y) / step;
  const bx = (alongZ.x - center.x) / step;
  const by = (alongZ.y - center.y) / step;
  const determinant = ax * by - bx * ay;
  if (Math.abs(determinant) < 0.0001) return { x: 0, z: 0 };
  return { x: (deltaX * by - bx * deltaY) / determinant, z: (ax * deltaY - deltaX * ay) / determinant };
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
