export function project3D(x, y, z, camera, defaults = {}) {
  const angle = camera.angle ?? defaults.angle ?? 0;
  const elevation = camera.elevation ?? defaults.elevation ?? 0;
  const dx = x - (camera.targetX ?? defaults.targetX ?? 0);
  const dz = z - (camera.targetZ ?? defaults.targetZ ?? 0);
  const relativeY = y - (camera.targetY ?? 0);
  const right = dx * Math.cos(angle) - dz * Math.sin(angle);
  const up = dx * (-Math.sin(angle) * Math.sin(elevation)) + dz * (-Math.cos(angle) * Math.sin(elevation)) + relativeY * Math.cos(elevation);
  const forward = dx * (-Math.sin(angle) * Math.cos(elevation)) + dz * (-Math.cos(angle) * Math.cos(elevation)) - relativeY * Math.sin(elevation);
  const depth = Math.max(camera.near ?? 0.05, camera.distance + forward);
  return { x: camera.cx + right * camera.focal / depth, y: camera.cy - up * camera.focal / depth, depth };
}

export function polygon(ctx, points, fill, stroke, lineWidth = 1) {
  ctx.beginPath();
  points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

export function drawLine(ctx, a, b, color, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}
