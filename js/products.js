import { formatNumber } from './utils.js';

export function productFitsFloor(product, shelf) {
  return product.x - product.length / 2 >= -shelf.length / 2 - 1e-6
    && product.x + product.length / 2 <= shelf.length / 2 + 1e-6
    && product.z - product.width / 2 >= -shelf.width / 2 - 1e-6
    && product.z + product.width / 2 <= shelf.width / 2 + 1e-6;
}

export function productOverlaps(a, b) {
  return Math.abs(a.x - b.x) < (a.length + b.length) / 2 - 1e-6
    && Math.abs(a.z - b.z) < (a.width + b.width) / 2 - 1e-6;
}

export function productAvailableHeight(shelf, level) {
  const thickness = Math.min(0.04, shelf.height / 5);
  if (level === -1) return Math.max(0, shelfLevelY(shelf, 0) - thickness / 2);
  const floorTop = shelfLevelY(shelf, level) + thickness / 2;
  const nextLevelY = level < shelf.levels - 1 ? shelfLevelY(shelf, level + 1) : shelf.height;
  return Math.max(0, nextLevelY - floorTop - (level < shelf.levels - 1 ? thickness / 2 : 0));
}

function shelfLevelY(shelf, level) {
  if (level === -1) return 0;
  if (Array.isArray(shelf.levelPositions) && shelf.levelPositions.length === shelf.levels) {
    return shelf.levelPositions[level] * shelf.height;
  }
  if (shelf.levels === 1) return Math.min(0.12, shelf.height / 2);
  return 0.08 + (shelf.height - 0.16) * level / (shelf.levels - 1);
}

export function productCodeExists(shelves, code, ignoredId = null) {
  const normalized = code.trim().toLocaleLowerCase();
  return shelves.some(shelf => shelf.products && Object.values(shelf.products).some(items =>
    Array.isArray(items) && items.some(product => product.id !== ignoredId && product.code.trim().toLocaleLowerCase() === normalized)
  ));
}

export function findProductPlacement(product, items, shelf) {
  const maxX = shelf.length / 2 - product.length / 2;
  const maxZ = shelf.width / 2 - product.width / 2;
  for (let x = -maxX; x <= maxX + 1e-6; x += 0.1) {
    for (let z = -maxZ; z <= maxZ + 1e-6; z += 0.1) {
      const candidate = {
        ...product,
        x: Math.max(-maxX, Math.min(maxX, x)),
        z: Math.max(-maxZ, Math.min(maxZ, z))
      };
      if (!items.some(other => productOverlaps(candidate, other))) {
        return { x: candidate.x, z: candidate.z };
      }
    }
  }
  return null;
}

export function productDimensionError(shelf, level, dimensions) {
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
