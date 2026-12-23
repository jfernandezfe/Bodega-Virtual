export function createEditorState() {
  const view = {
    angle: -0.68, elevation: 0.83, zoom: 1,
    dragging: false, panning: false,
    panX: 0, panY: 0, lastX: 0, lastY: 0
  };
  return {
    view,
    shelves: [],
    navigation: {
      targetZoom: view.zoom,
      targetAngle: view.angle,
      targetElevation: view.elevation,
      targetFocusedCameraAngle: 0,
      targetFocusedCameraElevation: 0.04,
      zoomFrame: null,
      cameraFrame: null,
      focusedCameraFrame: null
    }
  };
}
