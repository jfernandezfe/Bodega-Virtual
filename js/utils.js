export function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2))).replace('.', ',');
}

export function pointInPolygon(x, y, points) {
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

export function rulerTickStep(pixelsPerMeter, dimension) {
  let step;
  if (pixelsPerMeter >= 80) step = 0.01;
  else if (pixelsPerMeter >= 35) step = 0.05;
  else if (pixelsPerMeter >= 15) step = 0.1;
  else if (pixelsPerMeter >= 8) step = 0.25;
  else if (pixelsPerMeter >= 4) step = 0.5;
  else if (pixelsPerMeter >= 2) step = 1;
  else if (pixelsPerMeter >= 0.8) step = 2;
  else step = 5;
  return Math.max(step, dimension / 1200);
}

export function distanceToSegment(pointX, pointY, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const fraction = lengthSquared ? Math.max(0, Math.min(1, ((pointX - a.x) * dx + (pointY - a.y) * dy) / lengthSquared)) : 0;
  return Math.hypot(pointX - (a.x + fraction * dx), pointY - (a.y + fraction * dy));
}
