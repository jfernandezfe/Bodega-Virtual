// One frame advances every active animation, then paints at most once.
export function createRenderScheduler(render) {
  let frame = null;
  let disposed = false;
  let dirty = false;
  const animations = new Map();

  function schedule() {
    if (!disposed && frame === null) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = null;
    if (disposed) return;
    const hadAnimations = animations.size > 0;
    for (const [key, update] of [...animations]) {
      if (animations.get(key) !== update) continue;
      const keepAnimating = update(now);
      if (!keepAnimating && animations.get(key) === update) animations.delete(key);
    }
    if (disposed) return;
    if (dirty || hadAnimations) {
      dirty = false;
      render(now);
    }
    if (dirty || animations.size > 0) schedule();
  }

  return {
    request() {
      if (disposed) return;
      dirty = true;
      schedule();
    },
    addAnimation(key, update) {
      if (disposed) return null;
      animations.set(key, update);
      schedule();
      return key;
    },
    removeAnimation(key) {
      animations.delete(key);
    },
    dispose() {
      disposed = true;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      animations.clear();
    }
  };
}
