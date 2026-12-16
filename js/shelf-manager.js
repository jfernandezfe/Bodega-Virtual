import { keepShelfOnFloor, shelfFitsRoom, shelvesOverlap } from './shelves.js';

export function findShelfPlacement(shelf, existingShelves, length, width, {
  wallClearance = 0.02,
  step = 0.5,
  origin = { x: length / 2, z: width / 2 },
  startRing = 0,
  isPositionValid = () => true
} = {}) {
  if (!shelfFitsRoom(shelf, length, width, wallClearance)) return null;

  const maxRing = Math.ceil(Math.max(length, width) / step) + 1;
  const tryPosition = (dx, dz) => {
    const candidate = { ...shelf, x: origin.x + dx * step, z: origin.z + dz * step };
    keepShelfOnFloor(candidate, length, width, wallClearance);
    if (existingShelves.some(other => shelvesOverlap(candidate, other)) || !isPositionValid(candidate)) return null;
    return { x: candidate.x, z: candidate.z };
  };

  for (let ring = startRing; ring <= maxRing; ring++) {
    if (ring === 0) {
      const position = tryPosition(0, 0);
      if (position) return position;
      continue;
    }

    for (let dx = -ring; dx <= ring; dx++) {
      for (const dz of [-ring, ring]) {
        const position = tryPosition(dx, dz);
        if (position) return position;
      }
    }
    for (let dz = -ring + 1; dz < ring; dz++) {
      for (const dx of [-ring, ring]) {
        const position = tryPosition(dx, dz);
        if (position) return position;
      }
    }
  }

  return null;
}

export function renumberShelvesForInsertion(shelves, insertedId) {
  shelves.forEach(shelf => {
    if (shelf.id < insertedId) return;
    const oldId = shelf.id;
    const oldDefaultName = `Repisa ${String(oldId).padStart(2, '0')}`;
    shelf.id++;
    shelf.identifier = `A${shelf.id}`;
    if (shelf.name === oldDefaultName) shelf.name = `Repisa ${String(shelf.id).padStart(2, '0')}`;
  });
}
