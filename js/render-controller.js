// Both backends consume the same scene and camera; Canvas also supplies overlays.
export function createRenderController({ webglRenderer, canvasRenderer, scheduler, requestRender }) {
  const select = document.getElementById('rendererMode');
  const status = document.getElementById('rendererStatus');
  const metrics = document.getElementById('rendererMetrics');
  const compareButton = document.getElementById('compareRenderers');
  const result = document.getElementById('rendererComparison');
  let mode = 'webgl';
  let comparison = null;
  let latest = null;
  let lastStatus = '';
  let lastReport = 0;
  const totals = { webgl: { count: 0, time: 0 }, canvas: { count: 0, time: 0 } };
  const animationKey = 'renderer-comparison';
  select.value = mode;

  function finish(message) {
    comparison = null;
    scheduler.removeAnimation(animationKey);
    select.disabled = false;
    compareButton.disabled = false;
    result.textContent = message;
    requestRender();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && comparison) finish('Comparación cancelada: la pestaña dejó de estar visible.');
  });

  select.addEventListener('change', () => {
    mode = select.value;
    requestRender();
  });
  compareButton.addEventListener('click', () => {
    if (!latest || latest.scene.floorAreaPicking) {
      result.textContent = 'Sal de la selección de sectores para comparar ambos motores.';
      return;
    }
    // Freeze a snapshot, not the editable warehouse, for a repeatable A/B test.
    const { shelfLevelY, ...data } = latest.scene;
    const scene = JSON.parse(JSON.stringify(data));
    scene.shelfLevelY = shelfLevelY;
    scene.focusedShelf = scene.shelves.find(shelf => shelf.id === scene.focusedShelfId);
    comparison = { scene, camera: { ...latest.camera }, phase: 0, frames: 0,
      samples: [], results: [], previous: null };
    select.disabled = true;
    compareButton.disabled = true;
    result.textContent = 'Comparando la misma escena y cámara: WebGL → Canvas…';
    scheduler.addAnimation(animationKey, () => comparison !== null);
    requestRender();
  });

  return {
    render(scene, camera, now = performance.now()) {
      latest = { scene, camera };
      const test = comparison;
      const requested = test ? (test.phase === 0 ? 'webgl' : 'canvas') : mode;
      if (test) ({ scene, camera } = test);
      const started = performance.now();
      const active = webglRenderer?.render(scene, camera, requested === 'webgl') || false;
      canvasRenderer.render(scene, camera, active);
      // This measures JS render work / command submission, not GPU completion.
      const elapsed = performance.now() - started;
      const actual = active ? 'webgl' : 'canvas';
      totals[actual].count++;
      totals[actual].time += elapsed;
      const reason = scene.floorAreaPicking ? 'edición de sectores'
        : webglRenderer?.status || 'WebGL 2 no disponible';
      const label = active ? 'Activo: WebGL 2 + etiquetas Canvas'
        : requested === 'canvas' ? 'Activo: Canvas (comparación manual)'
          : `Activo: Canvas de respaldo · ${reason}`;
      if (label !== lastStatus) { status.textContent = label; lastStatus = label; }
      if (now - lastReport >= 500 || !lastReport) {
        metrics.textContent = ['webgl', 'canvas'].map(name => {
          const total = totals[name];
          return `${name === 'webgl' ? 'WebGL' : 'Canvas'}: ${total.count ? (total.time / total.count).toFixed(2) + ' ms' : '—'}`;
        }).join(' · ');
        lastReport = now;
      }
      if (!test) return;
      if (requested === 'webgl' && !active) {
        finish(`No se pudo comparar WebGL: ${reason}. Canvas sigue disponible.`);
        return;
      }
      test.frames++;
      // Warm up shaders and geometry before collecting 90 frames per backend.
      if (test.frames > 15) {
        test.samples.push({ cpu: elapsed, interval: test.previous === null ? null : now - test.previous });
        test.previous = now;
      }
      if (test.samples.length < 90) return;
      const cpu = test.samples.reduce((sum, item) => sum + item.cpu, 0) / test.samples.length;
      const intervals = test.samples.map(item => item.interval).filter(value => value !== null);
      const cadence = 1000 / (intervals.reduce((sum, value) => sum + value, 0) / intervals.length);
      test.results.push(`${requested === 'webgl' ? 'WebGL' : 'Canvas'}: ${cpu.toFixed(2)} ms CPU, ${cadence.toFixed(1)} fps rAF`);
      if (test.phase === 0) {
        test.phase = 1;
        test.frames = 0;
        test.samples = [];
        test.previous = null;
      } else finish(test.results.join(' · ') + '. Comparación terminada; motor elegido restaurado.');
    }
  };
}
