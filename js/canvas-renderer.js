import { drawDimensionLabel, drawWarehouseFloor, drawWarehousePerson, drawWarehouseWalls } from './renderer.js';
import { formatNumber } from './utils.js';

// Scene orchestration is independent of DOM events and state mutation.
// Specialized geometry painters are injected while the migration is gradual.
export function createCanvasRenderer({ canvas, ctx, painters }) {
  return {
    render(scene, camera, webglActive = false) {
      if (!canvas.width || !canvas.height) return;
      const { pixelRatio, length, width, wallHeight, focusedShelfId, focusedLevelIndex,
        focusedShelf, cells, boundaryEdges, highlightedCells, floorAreaPicking, person } = scene;
      const w = canvas.width / pixelRatio;
      const h = canvas.height / pixelRatio;
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const background = ctx.createLinearGradient(0, 0, w, h);
      background.addColorStop(0, '#ffffff');
      background.addColorStop(0.62, '#f7f9fa');
      background.addColorStop(1, '#edf1f3');
      ctx.fillStyle = background;
      if (!webglActive) ctx.fillRect(0, 0, w, h);

      if (focusedShelfId !== null) {
        if (focusedShelf && focusedLevelIndex !== null) {
          if (webglActive) painters.drawShelfProductLabels(focusedShelf, focusedLevelIndex, camera);
          else painters.drawShelfLevelSurface(focusedShelf, focusedLevelIndex, camera);
        } else painters.drawShelves(camera, webglActive);
        if (!webglActive) painters.drawProductSearchHighlight(camera);
        return;
      }
      if (!cells.length) return;
      const { project, project3D, drawLine, polygon } = painters;
      if (!webglActive) drawWarehouseFloor({ ctx, cells, length, width, camera, canvasWidth: w, canvasHeight: h, project, drawLine });
      if (floorAreaPicking) {
        highlightedCells.forEach(cell => polygon([
          project(cell.x1, cell.z1, camera), project(cell.x2, cell.z1, camera),
          project(cell.x2, cell.z2, camera), project(cell.x1, cell.z2, camera)
        ], 'rgba(67, 177, 238, .43)', '#168bd0', 1.5));
      }
      if (!webglActive) drawWarehouseWalls({ ctx, edges: boundaryEdges, wallHeight, camera, project3D, polygon, drawLine });
      painters.drawShelves(camera, webglActive);
      painters.drawRulers(camera);
      if (person) drawWarehousePerson({ ctx, person, camera, project3D });
      painters.drawIntersectionPoint(camera);
      drawDimensionLabel(ctx, project(length / 2, 0, camera), `${formatNumber(length)} m`, w, h);
      drawDimensionLabel(ctx, project(0, width / 2, camera), `${formatNumber(width)} m`, w, h);
      if (!webglActive) painters.drawProductSearchHighlight(camera);
    }
  };
}
