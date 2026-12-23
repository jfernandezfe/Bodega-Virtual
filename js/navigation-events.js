export function setupNavigationEvents({ canvas, view, navigation, getContext, setFocusedCamera, requestRender, scheduler, onNavigate = () => {} }) {
  // Preserve the previous smoothing at 60 Hz, independently of refresh rate.
  function startAnimation(key, advance) {
    if (navigation[key] !== null) return;
    let previousTime = performance.now();
    navigation[key] = scheduler.addAnimation(key, now => {
      const elapsed = Math.max(0, Math.min(100, now - previousTime));
      previousTime = now;
      const active = advance(elapsed / (1000 / 60));
      if (!active) navigation[key] = null;
      return active;
    });
  }

  function animateZoom(deltaFrames) {
    const difference = navigation.targetZoom - view.zoom;
    if (Math.abs(difference) < 0.001) {
      view.zoom = navigation.targetZoom;
      return false;
    }
    view.zoom += difference * (1 - Math.pow(1 - 0.18, deltaFrames));
    return true;
  }

  function animateCamera(deltaFrames) {
    const angleDifference = navigation.targetAngle - view.angle;
    const elevationDifference = navigation.targetElevation - view.elevation;
    if (Math.abs(angleDifference) < 0.001 && Math.abs(elevationDifference) < 0.001) {
      view.angle = navigation.targetAngle;
      view.elevation = navigation.targetElevation;
      return false;
    }
    const blend = 1 - Math.pow(1 - 0.055, deltaFrames);
    view.angle += angleDifference * blend;
    view.elevation += elevationDifference * blend;
    return true;
  }

  function animateFocusedCamera(deltaFrames) {
    const context = getContext();
    const angleDifference = navigation.targetFocusedCameraAngle - context.focusedCameraAngle;
    const elevationDifference = navigation.targetFocusedCameraElevation - context.focusedCameraElevation;
    if (Math.abs(angleDifference) < 0.001 && Math.abs(elevationDifference) < 0.001) {
      setFocusedCamera(navigation.targetFocusedCameraAngle, navigation.targetFocusedCameraElevation);
      return false;
    }
    const blend = 1 - Math.pow(1 - 0.055, deltaFrames);
    setFocusedCamera(context.focusedCameraAngle + angleDifference * blend,
      context.focusedCameraElevation + elevationDifference * blend);
    return true;
  }

  function pointerDown(event) {
    if (event.button !== 0 && event.button !== 2) return;
    if (getContext().floorAreaPicking && event.button === 0) {
      stopDragging();
      return;
    }
    event.preventDefault();
    onNavigate();
    view.dragging = event.button === 0;
    view.panning = event.button === 2;
    view.lastX = event.clientX;
    view.lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  }

  function pointerMove(event) {
    if (!view.dragging && !view.panning) return;
    const deltaX = event.clientX - view.lastX;
    const deltaY = event.clientY - view.lastY;
    view.lastX = event.clientX;
    view.lastY = event.clientY;
    if (getContext().focusedShelfId !== null) {
      navigation.targetFocusedCameraAngle -= deltaX * 0.004;
      navigation.targetFocusedCameraElevation = Math.max(-0.45,
        Math.min(Math.PI / 2, navigation.targetFocusedCameraElevation + deltaY * 0.003));
      startAnimation('focusedCameraFrame', animateFocusedCamera);
    } else if (view.panning) {
      view.panX += deltaX;
      view.panY += deltaY;
    } else {
      navigation.targetAngle -= deltaX * 0.004;
      navigation.targetElevation = Math.max(0,
        Math.min(Math.PI / 2, navigation.targetElevation + deltaY * 0.003));
      startAnimation('cameraFrame', animateCamera);
    }
    requestRender();
  }

  function stopDragging() {
    view.dragging = false;
    view.panning = false;
  }

  function preventContextMenu(event) { event.preventDefault(); }

  function wheel(event) {
    event.preventDefault();
    onNavigate();
    const context = getContext();
    const inLevelView = context.focusedShelfId !== null && context.focusedLevelIndex !== null;
    const factor = event.deltaY < 0 ? (inLevelView ? 1.16 : 1.12) : (inLevelView ? 0.86 : 0.89);
    navigation.targetZoom = Math.max(0.5, Math.min(40, navigation.targetZoom * factor));
    startAnimation('zoomFrame', animateZoom);
  }

  const listeners = [
    ['pointerdown', pointerDown], ['pointermove', pointerMove],
    ['pointerup', stopDragging], ['pointercancel', stopDragging],
    ['lostpointercapture', stopDragging], ['contextmenu', preventContextMenu],
    ['wheel', wheel]
  ];
  listeners.forEach(([type, handler]) => canvas.addEventListener(type, handler, { passive: false }));

  function cancelAnimations() {
    for (const key of ['zoomFrame', 'cameraFrame', 'focusedCameraFrame']) {
      scheduler.removeAnimation(key);
      navigation[key] = null;
    }
  }

  return {
    cancelAnimations,
    dispose() {
      cancelAnimations();
      stopDragging();
      listeners.forEach(([type, handler]) => canvas.removeEventListener(type, handler));
    }
  };
}
