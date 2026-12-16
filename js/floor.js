export function floorCells(length, width, markedIntersection, markedIntersectionAxis, removedFloorAreas) {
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

export function floorAvailableArea(cells) {
  return cells.reduce((total, cell) => total + (cell.x2 - cell.x1) * (cell.z2 - cell.z1), 0);
}

export function intersectionRegions(length, width, markedIntersection) {
  if (!markedIntersection) return [];
  const { x, z } = markedIntersection;
  return [
    { x1: 0, x2: x, z1: 0, z2: z },
    { x1: x, x2: length, z1: 0, z2: z },
    { x1: 0, x2: x, z1: z, z2: width },
    { x1: x, x2: length, z1: z, z2: width }
  ].filter(region => region.x2 - region.x1 > 1e-6 && region.z2 - region.z1 > 1e-6);
}

export function cellsInsideRegion(region, cells) {
  return cells.filter(cell => {
    const x = (cell.x1 + cell.x2) / 2;
    const z = (cell.z1 + cell.z2) / 2;
    return x >= region.x1 && x <= region.x2 && z >= region.z1 && z <= region.z2;
  });
}

export function regionAvailableArea(region, cells) {
  return floorAvailableArea(cellsInsideRegion(region, cells));
}

export function floorBoundaryEdges(cells) {
  if (!cells.length) return [];

  const epsilon = 1e-6;
  const uniqueCoordinates = values => [...new Set(values.map(value => Number(value.toFixed(6))))].sort((a, b) => a - b);
  const xs = uniqueCoordinates(cells.flatMap(cell => [cell.x1, cell.x2]));
  const zs = uniqueCoordinates(cells.flatMap(cell => [cell.z1, cell.z2]));
  const groups = new Map();

  const addSegment = (axis, fixed, start, end, nx, nz) => {
    const key = `${axis}:${fixed.toFixed(6)}:${nx}:${nz}`;
    if (!groups.has(key)) groups.set(key, { axis, fixed, nx, nz, intervals: [] });
    groups.get(key).intervals.push([start, end]);
  };

  xs.forEach(x => {
    for (let index = 0; index < zs.length - 1; index++) {
      const start = zs[index];
      const end = zs[index + 1];
      const middle = (start + end) / 2;
      const left = cells.some(cell => Math.abs(cell.x2 - x) < epsilon && middle > cell.z1 - epsilon && middle < cell.z2 + epsilon);
      const right = cells.some(cell => Math.abs(cell.x1 - x) < epsilon && middle > cell.z1 - epsilon && middle < cell.z2 + epsilon);
      if (left !== right) addSegment('vertical', x, start, end, left ? 1 : -1, 0);
    }
  });

  zs.forEach(z => {
    for (let index = 0; index < xs.length - 1; index++) {
      const start = xs[index];
      const end = xs[index + 1];
      const middle = (start + end) / 2;
      const below = cells.some(cell => Math.abs(cell.z2 - z) < epsilon && middle > cell.x1 - epsilon && middle < cell.x2 + epsilon);
      const above = cells.some(cell => Math.abs(cell.z1 - z) < epsilon && middle > cell.x1 - epsilon && middle < cell.x2 + epsilon);
      if (below !== above) addSegment('horizontal', z, start, end, 0, below ? 1 : -1);
    }
  });

  const edges = [];
  groups.forEach(group => {
    group.intervals.sort((a, b) => a[0] - b[0]);
    const merged = [];
    group.intervals.forEach(([start, end]) => {
      const last = merged[merged.length - 1];
      if (last && start <= last[1] + epsilon) last[1] = Math.max(last[1], end);
      else merged.push([start, end]);
    });
    merged.forEach(([start, end]) => {
      const a = group.axis === 'vertical' ? { x: group.fixed, z: start } : { x: start, z: group.fixed };
      const b = group.axis === 'vertical' ? { x: group.fixed, z: end } : { x: end, z: group.fixed };
      edges.push({ a, b, nx: group.nx, nz: group.nz, internal: false });
    });
  });
  return edges;
}
