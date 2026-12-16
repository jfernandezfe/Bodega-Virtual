export function shelfCorners(shelf, y = 0) {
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

export function shelfBounds(shelf) {
  const corners = shelfCorners(shelf);
  const post = Math.min(0.08, shelf.width / 10, shelf.length / 10);
  return {
    halfX: Math.max(...corners.map(point => Math.abs(point.x - shelf.x))) + post / 2,
    halfZ: Math.max(...corners.map(point => Math.abs(point.z - shelf.z))) + post / 2
  };
}

export function shelfFitsRoom(shelf, length, width, wallClearance = 0.02) {
  const bounds = shelfBounds(shelf);
  return bounds.halfX * 2 + wallClearance * 2 <= length
    && bounds.halfZ * 2 + wallClearance * 2 <= width;
}

export function keepShelfOnFloor(shelf, length, width, wallClearance = 0.02) {
  const bounds = shelfBounds(shelf);
  const minX = bounds.halfX + wallClearance;
  const minZ = bounds.halfZ + wallClearance;
  shelf.x = minX * 2 >= length ? length / 2 : Math.max(minX, Math.min(length - minX, shelf.x));
  shelf.z = minZ * 2 >= width ? width / 2 : Math.max(minZ, Math.min(width - minZ, shelf.z));
}

export function shelfOverlapsArea(shelf, area) {
  const obstacle = {
    x: (area.x1 + area.x2) / 2,
    z: (area.z1 + area.z2) / 2,
    length: area.x2 - area.x1,
    width: area.z2 - area.z1,
    rotation: 0
  };
  return shelvesOverlap(shelf, obstacle);
}

export function shelvesOverlap(a, b) {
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
