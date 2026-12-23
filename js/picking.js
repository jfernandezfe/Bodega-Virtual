import { screenRay } from './camera.js';

// Intersect a ray with a rotated box without allocating projected polygons.
export function intersectBox(ray, box) {
  const angle = (box.rotation || 0) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const dx = ray.origin.x - box.x, dz = ray.origin.z - box.z;
  const origin = [dx * cos + dz * sin, ray.origin.y - box.y, -dx * sin + dz * cos];
  const direction = [ray.direction.x * cos + ray.direction.z * sin,
    ray.direction.y, -ray.direction.x * sin + ray.direction.z * cos];
  const half = [box.length / 2, box.height / 2, box.width / 2];
  let enter = ray.near, exit = ray.far;
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(direction[axis]) < 1e-10) {
      if (Math.abs(origin[axis]) > half[axis]) return null;
      continue;
    }
    const a = (-half[axis] - origin[axis]) / direction[axis];
    const b = (half[axis] - origin[axis]) / direction[axis];
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return null;
  }
  return enter;
}

function productBox(shelf, level, product, shelfLevelY) {
  const angle = shelf.rotation * Math.PI / 180;
  return {
    ...product, rotation: shelf.rotation,
    x: shelf.x + product.x * Math.cos(angle) - product.z * Math.sin(angle),
    z: shelf.z + product.x * Math.sin(angle) + product.z * Math.cos(angle),
    y: (level === -1 ? 0.003 : shelfLevelY(shelf, level) + 0.025)
      + product.height / 2 + (product.dropOffset || 0)
  };
}

export function pickProduct(shelf, level, x, y, camera, shelfLevelY) {
  if (!camera) return null;
  const ray = screenRay(x, y, camera);
  let best = null, nearest = Infinity;
  for (const product of shelf.products?.[level] || []) {
    const distance = intersectBox(ray, productBox(shelf, level, product, shelfLevelY));
    if (distance !== null && distance < nearest) { best = product; nearest = distance; }
  }
  return best;
}

export function pickShelf(shelves, x, y, camera, shelfLevelY) {
  if (!camera) return null;
  const ray = screenRay(x, y, camera);
  let best = null, nearest = Infinity;
  const test = (shelf, box) => {
    const distance = intersectBox(ray, box);
    if (distance !== null && distance < nearest) { best = shelf; nearest = distance; }
  };
  for (const shelf of shelves) {
    // Cheap broad phase before testing the actual posts, boards and products.
    const post = Math.min(0.08, shelf.width / 10, shelf.length / 10);
    const drop = shelf.dropOffset || 0;
    const broad = { ...shelf, y: shelf.height / 2 + drop,
      length: shelf.length + post, width: shelf.width + post };
    const products = Object.entries(shelf.products || {});
    // Falling products can be outside the shelf envelope, so test them separately.
    for (const [level, items] of products) {
      if (!Array.isArray(items)) continue;
      for (const product of items) test(shelf, productBox(shelf, Number(level), product, shelfLevelY));
    }
    if (intersectBox(ray, broad) === null) continue;
    const angle = shelf.rotation * Math.PI / 180;
    for (const lx of [-shelf.length / 2, shelf.length / 2]) {
      for (const lz of [-shelf.width / 2, shelf.width / 2]) {
        test(shelf, { rotation: shelf.rotation,
          x: shelf.x + lx * Math.cos(angle) - lz * Math.sin(angle),
          z: shelf.z + lx * Math.sin(angle) + lz * Math.cos(angle),
          y: shelf.height / 2 + drop, length: post, width: post, height: shelf.height });
      }
    }
    for (let level = 0; level < shelf.levels; level++) {
      test(shelf, { ...shelf, y: shelfLevelY(shelf, level) + drop,
        height: Math.min(0.04, shelf.height / 5) });
    }
  }
  return best;
}

export function pickLevel(shelf, x, y, camera, shelfLevelY) {
  if (!camera) return null;
  const ray = screenRay(x, y, camera);
  let best = null, nearest = Infinity;
  for (let level = -1; level < shelf.levels; level++) {
    const distance = intersectBox(ray, { ...shelf,
      y: level === -1 ? 0.003 : shelfLevelY(shelf, level),
      height: level === -1 ? 0.006 : Math.min(0.04, shelf.height / 5) });
    if (distance !== null && distance < nearest) { best = level; nearest = distance; }
  }
  return best;
}
