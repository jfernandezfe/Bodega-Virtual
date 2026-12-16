export function drawWarehouseFloor({ ctx, cells, length, width, camera, canvasWidth, canvasHeight, project, drawLine }) {
  const metal = ctx.createLinearGradient(0, canvasHeight * 0.2, canvasWidth, canvasHeight * 0.85);
  metal.addColorStop(0, '#dfe5e8');
  metal.addColorStop(.35, '#bfc9cf');
  metal.addColorStop(.68, '#d7dee2');
  metal.addColorStop(1, '#aeb9c0');

  ctx.save();
  ctx.shadowColor = 'rgba(44, 61, 74, .19)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 17;
  ctx.beginPath();
  cells.forEach(cell => {
    const points = [project(cell.x1, cell.z1, camera), project(cell.x2, cell.z1, camera), project(cell.x2, cell.z2, camera), project(cell.x1, cell.z2, camera)];
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.closePath();
  });
  ctx.fillStyle = '#aab4bb';
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  cells.forEach(cell => {
    const points = [project(cell.x1, cell.z1, camera), project(cell.x2, cell.z1, camera), project(cell.x2, cell.z2, camera), project(cell.x1, cell.z2, camera)];
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.closePath();
  });
  ctx.fillStyle = metal;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  cells.forEach(cell => {
    const points = [project(cell.x1, cell.z1, camera), project(cell.x2, cell.z1, camera), project(cell.x2, cell.z2, camera), project(cell.x1, cell.z2, camera)];
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.closePath();
  });
  ctx.clip();

  drawTreadPattern(ctx, length, width, camera, project, drawLine);
  ctx.restore();
  drawFloorGrid(cells, length, width, camera, project, drawLine);
}

function drawFloorGrid(cells, length, width, camera, project, drawLine) {
  const mergedIntervals = intervals => {
    intervals.sort((a, b) => a[0] - b[0]);
    return intervals.reduce((merged, interval) => {
      const last = merged[merged.length - 1];
      if (last && interval[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], interval[1]);
      else merged.push([...interval]);
      return merged;
    }, []);
  };

  for (let x = 0; x <= length + 0.001; x += 1) {
    // The outer perimeter is drawn from the surviving floor boundary, not as grid.
    if (x <= 1e-6 || x >= length - 1e-6) continue;
    const intervals = mergedIntervals(cells
      .filter(cell => x >= cell.x1 - 1e-6 && x <= cell.x2 + 1e-6)
      .map(cell => [cell.z1, cell.z2]));
    const major = x % 5 === 0;
    intervals.forEach(([start, end]) => drawLine(
      project(x, start, camera), project(x, end, camera),
      major ? 'rgba(43,66,79,.26)' : 'rgba(43,66,79,.13)', major ? 1 : .65
    ));
  }
  for (let z = 0; z <= width + 0.001; z += 1) {
    // Keep room-edge strokes under floorOutlineEdges' control.
    if (z <= 1e-6 || z >= width - 1e-6) continue;
    const intervals = mergedIntervals(cells
      .filter(cell => z >= cell.z1 - 1e-6 && z <= cell.z2 + 1e-6)
      .map(cell => [cell.x1, cell.x2]));
    const major = z % 5 === 0;
    intervals.forEach(([start, end]) => drawLine(
      project(start, z, camera), project(end, z, camera),
      major ? 'rgba(43,66,79,.26)' : 'rgba(43,66,79,.13)', major ? 1 : .65
    ));
  }
}

function drawTreadPattern(ctx, length, width, camera, project, drawLine) {
  const floorCenter = project(length / 2, width / 2, camera);
  const pixelsPerMeter = camera.focal / floorCenter.depth;
  const spacing = Math.max(1, Math.ceil((10 / Math.max(1, pixelsPerMeter)) * 2) / 2);
  const offset = spacing / 2;

  ctx.save();
  ctx.lineCap = 'round';
  for (let x = offset; x < length; x += spacing) {
    for (let z = offset; z < width; z += spacing) {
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

export function drawWarehouseWalls({ ctx, edges, wallHeight, camera, project3D, polygon, drawLine }) {
  const farX = -Math.sin(camera.angle);
  const farZ = -Math.cos(camera.angle);
  edges.filter(edge => edge.nx * farX + edge.nz * farZ > 0.05).forEach((edge, index) => {
    const wall = [
      project3D(edge.a.x, 0, edge.a.z, camera),
      project3D(edge.b.x, 0, edge.b.z, camera),
      project3D(edge.b.x, wallHeight, edge.b.z, camera),
      project3D(edge.a.x, wallHeight, edge.a.z, camera)
    ];
    polygon(wall, index % 2 ? 'rgba(208,218,223,.94)' : 'rgba(225,232,235,.94)', null);
    drawLine(wall[1], wall[2], '#84949d', 1.2);
    drawLine(wall[2], wall[3], '#84949d', 1.2);
    drawLine(wall[3], wall[0], '#84949d', 1.2);
    drawLine(wall[2], wall[3], 'rgba(255,255,255,.8)', 1);
  });
}

export function drawWarehousePerson({ ctx, person, camera, project3D }) {
  const lateral = (offset, y) => project3D(
    person.x + offset * Math.cos(camera.angle),
    y,
    person.z - offset * Math.sin(camera.angle),
    camera
  );
  const segment = (start, end, color, width) => {
    const a = lateral(start[0], start[1]);
    const b = lateral(end[0], end[1]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width * camera.focal / ((a.depth + b.depth) / 2);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  segment([-0.07, 0.98], [-0.11, 0.53], '#34495e', 0.13);
  segment([-0.11, 0.53], [-0.15, 0.06], '#34495e', 0.105);
  segment([0.07, 0.98], [0.11, 0.53], '#34495e', 0.13);
  segment([0.11, 0.53], [0.15, 0.06], '#34495e', 0.105);
  segment([0, 1.43], [0, 0.96], '#159b81', 0.28);
  segment([0, 1.43], [-0.22, 1.32], '#159b81', 0.085);
  segment([-0.22, 1.32], [-0.25, 1.14], '#159b81', 0.07);
  segment([0, 1.43], [0.22, 1.32], '#159b81', 0.085);
  segment([0.22, 1.32], [0.25, 1.14], '#159b81', 0.07);

  const head = lateral(0, 1.67);
  const headRadius = 0.12 * camera.focal / head.depth;
  ctx.beginPath();
  ctx.arc(head.x, head.y, Math.max(3, headRadius), 0, Math.PI * 2);
  ctx.fillStyle = '#e5b995';
  ctx.fill();
  ctx.lineWidth = Math.max(1, 0.025 * camera.focal / head.depth);
  ctx.strokeStyle = '#34495e';
  ctx.stroke();

  const labelY = head.y - headRadius - 8;
  ctx.font = '600 10px DM Sans, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const labelWidth = ctx.measureText('1,80 m').width + 12;
  ctx.fillStyle = 'rgba(255,255,255,.94)';
  ctx.strokeStyle = 'rgba(52,73,94,.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(head.x - labelWidth / 2, labelY - 9, labelWidth, 18, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#40505c';
  ctx.fillText('1,80 m', head.x, labelY);
}

export function drawDimensionLabel(ctx, point, label, canvasWidth, canvasHeight) {
  const x = Math.max(40, Math.min(canvasWidth - 40, point.x));
  const y = Math.max(27, Math.min(canvasHeight - 35, point.y));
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
