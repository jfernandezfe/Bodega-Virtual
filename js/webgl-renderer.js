import { shelfCorners } from './shelves.js';

// The GPU owns solid geometry; Canvas remains the interaction/label overlay.
export function createWebGLRenderer({ canvas, requestRender }) {
  const layer = document.createElement('canvas');
  layer.id = 'warehouseWebGL';
  layer.setAttribute('aria-hidden', 'true');
  canvas.before(layer);
  let gl;
  try { gl = layer.getContext('webgl2', { alpha: true, antialias: true }); } catch { /* Canvas fallback. */ }
  if (!gl) { layer.remove(); return null; }
  let program, buffer, uniforms, count = 0, lineStart = 0, searchCount = 0;
  let signature = null;
  let available = false;
  let failureReason = 'WebGL no disponible';
  const vertexSource = `#version 300 es
    in vec3 position;
    in vec3 color;
    in float highlight;
    out vec3 faceColor;
    out float faceHighlight;
    uniform vec3 target;
    uniform vec2 orientation;
    uniform vec2 viewportSize;
    uniform vec2 center;
    uniform float focal;
    uniform float distance;
    uniform vec2 clipPlanes;
    void main() {
      vec3 p = position - target;
      float ca = cos(orientation.x), sa = sin(orientation.x);
      float ce = cos(orientation.y), se = sin(orientation.y);
      float right = p.x * ca - p.z * sa;
      float up = -p.x * sa * se - p.z * ca * se + p.y * ce;
      float depth = distance - p.x * sa * ce - p.z * ca * ce - p.y * se;
      float nearPlane = clipPlanes.x, farPlane = clipPlanes.y;
      gl_Position = vec4(
        2.0 * right * focal / viewportSize.x + (2.0 * center.x / viewportSize.x - 1.0) * depth,
        2.0 * up * focal / viewportSize.y + (1.0 - 2.0 * center.y / viewportSize.y) * depth,
        (farPlane + nearPlane) / (farPlane - nearPlane) * depth - 2.0 * farPlane * nearPlane / (farPlane - nearPlane),
        depth);
      faceColor = color;
      faceHighlight = highlight;
    }`;
  const fragmentSource = `#version 300 es
    precision mediump float;
    in vec3 faceColor;
    in float faceHighlight;
    uniform float pulse;
    out vec4 outputColor;
    void main() {
      vec3 shade = faceColor;
      if (faceHighlight > 2.5) shade = vec3(0.85 + pulse * 0.15, 0.025 + pulse * 0.055, 0.06 + pulse * 0.06);
      else if (faceHighlight > 1.5) shade = mix(shade, vec3(1.0, 0.12, 0.18), 0.75 + pulse * 0.2);
      else if (faceHighlight > 0.5) shade = mix(shade, vec3(0.03, 0.56, 0.44), 0.45);
      outputColor = vec4(shade, 1.0);
    }`;

  function initialize() {
    const shaders = [];
    try {
      for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
        const shader = gl.createShader(type);
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      }
      program = gl.createProgram();
      shaders.forEach(shader => gl.attachShader(program, shader));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      buffer = gl.createBuffer();
      uniforms = Object.fromEntries(['target', 'orientation', 'viewportSize', 'center', 'focal', 'distance', 'clipPlanes', 'pulse']
        .map(name => [name, gl.getUniformLocation(program, name)]));
      signature = null;
      available = true;
      failureReason = '';
    } catch (error) {
      failureReason = 'no se pudo inicializar WebGL';
      console.warn('WebGL no disponible; se utilizará Canvas.', error);
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
      available = false;
    } finally { shaders.forEach(shader => gl.deleteShader(shader)); }
  }
  initialize();

  function lost(event) {
    event.preventDefault();
    available = false;
    failureReason = 'contexto WebGL perdido; esperando restauración';
    layer.hidden = true;
    requestRender();
  }
  function restored() { initialize(); requestRender(); }
  layer.addEventListener('webglcontextlost', lost);
  layer.addEventListener('webglcontextrestored', restored);

  function upload(scene) {
    // Camera changes do not rebuild or upload world geometry.
    const nextSignature = JSON.stringify([scene.cells, scene.boundaryEdges, scene.wallHeight,
      scene.focusedShelfId, scene.focusedLevelIndex, scene.shelves, scene.searchHighlight,
      scene.hoveredShelfId, scene.hoveredLevelIndex]);
    if (signature === nextSignature) return;
    const triangles = [], lines = [], searchTriangles = [];
    const rgb = hex => [16, 8, 0].map(shift => ((parseInt(hex.slice(1), 16) >> shift) & 255) / 255);
    const vertex = (list, point, color, highlight = 0) => list.push(...point, ...color, highlight);
    const quad = (points, color, highlight = 0, list = triangles) => [0, 1, 2, 0, 2, 3].forEach(index => vertex(list, points[index], color, highlight));
    const line = (a, b, color, highlight = 0) => { vertex(lines, a, color, highlight); vertex(lines, b, color, highlight); };
    const perimeter = (points, color, highlight = 0) => points.forEach((point, i) => line(point, points[(i + 1) % points.length], color, highlight));
    const cuboid = (shelf, x, y, z, sx, sy, sz, color, highlight = 0, wireOnly = false, overlay = false) => {
      const angle = shelf.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
      const points = [[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1],[-1,1,-1],[1,1,-1],[1,1,1],[-1,1,1]]
        .map(([dx,dy,dz]) => [x + dx*sx/2*cos - dz*sz/2*sin, y + dy*sy/2, z + dx*sx/2*sin + dz*sz/2*cos]);
      if (!wireOnly) [[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]].forEach((face, index) =>
        quad(face.map(i => points[i]), color.map(c => Math.min(1, c * [0.72,1.12,0.82,0.9,0.65,0.78][index])), highlight, overlay ? searchTriangles : triangles));
      // Only hover and search outlines use edges; solid geometry has no borders.
      if (wireOnly) {
        [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]]
          .forEach(([a,b]) => line(points[a], points[b], color, highlight));
      }
    };
    const levelSurface = (shelf, level, grid) => {
      const thickness = Math.min(0.04, shelf.height / 5);
      const y = level === -1 ? 0.003 : scene.shelfLevelY(shelf, level) + thickness / 2 + 0.003 + (grid ? 0 : shelf.dropOffset || 0);
      const angle = shelf.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
      const point = (x, z, lift = 0) => [shelf.x + x*cos - z*sin, y + lift, shelf.z + x*sin + z*cos];
      const lx = shelf.length / 2, lz = shelf.width / 2;
      const corners = [point(-lx,-lz),point(lx,-lz),point(lx,lz),point(-lx,lz)];
      if (grid) {
        quad(corners, rgb('#e2e9e6'));
        for (let x = -lx; x <= lx + 1e-6; x += 0.25) {
          const major = Math.abs(x - Math.round(x)) < 0.001;
          line(point(x,-lz,0.001),point(x,lz,0.001),rgb(major ? '#9ab6a9' : '#c4d4cc'));
        }
        for (let z = -lz; z <= lz + 1e-6; z += 0.25) {
          const major = Math.abs(z - Math.round(z)) < 0.001;
          line(point(-lx,z,0.001),point(lx,z,0.001),rgb(major ? '#9ab6a9' : '#c4d4cc'));
        }
      }
      const hovered = scene.focusedShelfId === shelf.id && scene.hoveredLevelIndex === level;
      if (grid || hovered) perimeter(corners.map(p => [p[0],p[1]+0.002,p[2]]), rgb(hovered ? '#078d75' : '#718a80'));
    };
    if (scene.focusedShelfId === null) {
      scene.cells.forEach(cell => {
        quad([[cell.x1,0,cell.z1],[cell.x2,0,cell.z1],[cell.x2,0,cell.z2],[cell.x1,0,cell.z2]], rgb('#c8d2d8'));
        for (let x = Math.ceil(cell.x1); x <= cell.x2; x++) line([x,0.002,cell.z1],[x,0.002,cell.z2],rgb('#a8b7bf'));
        for (let z = Math.ceil(cell.z1); z <= cell.z2; z++) line([cell.x1,0.002,z],[cell.x2,0.002,z],rgb('#a8b7bf'));
      });
    }
    if (scene.focusedShelfId === null) scene.boundaryEdges.forEach(edge => {
      quad([[edge.a.x,0,edge.a.z],[edge.b.x,0,edge.b.z],
        [edge.b.x,scene.wallHeight,edge.b.z],[edge.a.x,scene.wallHeight,edge.a.z]], rgb('#dce5e9'));
    });
    scene.shelves.filter(shelf => scene.focusedShelfId === null || shelf.id === scene.focusedShelfId).forEach(shelf => {
      const post = Math.min(0.08, shelf.width / 10, shelf.length / 10);
      const drop = shelf.dropOffset || 0;
      const hovered = scene.focusedShelfId === null && scene.hoveredShelfId === shelf.id && !shelf.locked;
      const color = rgb(hovered ? '#078d75' : '#a5b9af');
      const levelView = scene.focusedShelfId !== null && scene.focusedLevelIndex !== null;
      if (levelView) levelSurface(shelf, scene.focusedLevelIndex, true);
      else {
        shelfCorners(shelf).forEach(p => cuboid(shelf,p.x,shelf.height/2+drop,p.z,post,shelf.height,post,color));
        for (let level = 0; level < shelf.levels; level++) {
          cuboid(shelf,shelf.x,scene.shelfLevelY(shelf,level)+drop,shelf.z,shelf.length,Math.min(0.04,shelf.height/5),shelf.width,color);
          if (scene.focusedShelfId !== null) levelSurface(shelf, level, false);
        }
        if (scene.focusedShelfId !== null) {
          quad(shelfCorners(shelf).map(p => [p.x,0,p.z]), rgb('#d8e5df'));
          levelSurface(shelf, -1, false);
        }
      }
      if (!levelView && scene.searchHighlight?.shelfId === shelf.id) {
        cuboid(shelf,shelf.x,shelf.height/2+drop,shelf.z,shelf.length+post,shelf.height,shelf.width+post,rgb('#ef303a'),2,true);
      }
      // Products share the depth buffer so shelves cannot incorrectly show through them.
      Object.entries(shelf.products || {}).forEach(([key, products]) => {
        const level = Number(key);
        if (!Array.isArray(products) || (levelView && level !== scene.focusedLevelIndex)) return;
        const angle = shelf.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
        products.forEach(product => {
          const x = shelf.x + product.x*cos - product.z*sin;
          const y = (level === -1 ? 0.003 : scene.shelfLevelY(shelf,level)+0.025) + product.height/2 + (product.dropOffset || 0);
          const z = shelf.z + product.x*sin + product.z*cos;
          const searched = scene.searchHighlight?.shelfId === shelf.id && scene.searchHighlight?.productId === product.id;
          cuboid(shelf,x,y,z,product.length,product.height,product.width,rgb(product.color),searched ? 2 : 0);
          if (searched) cuboid(shelf,x,y,z,product.length,product.height,product.width,rgb('#ff1028'),3,false,true);
        });
      });
    });
    lineStart = triangles.length / 7;
    count = lineStart + lines.length / 7;
    searchCount = searchTriangles.length / 7;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([...triangles, ...lines, ...searchTriangles]), gl.DYNAMIC_DRAW);
    signature = nextSignature;
  }

  return {
    get status() { return failureReason; },
    render(scene, camera, enabled = true) {
      // Canvas can be explicitly selected for A/B comparison or sector editing.
      const active = enabled && available && !gl.isContextLost() && !scene.floorAreaPicking;
      layer.hidden = !active;
      if (!active) return false;
      try {
        if (layer.width !== canvas.width) layer.width = canvas.width;
        if (layer.height !== canvas.height) layer.height = canvas.height;
        gl.viewport(0, 0, layer.width, layer.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.useProgram(program);
        // Hide the near walls like the existing Canvas renderer, without camera-dependent mesh uploads.
        const farX = -Math.sin(camera.angle), farZ = -Math.cos(camera.angle);
        const visibleScene = { ...scene, boundaryEdges: scene.boundaryEdges.filter(edge => edge.nx*farX + edge.nz*farZ > 0.05) };
        upload(visibleScene);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        for (const [name, size, offset] of [['position',3,0],['color',3,12],['highlight',1,24]]) {
          const location = gl.getAttribLocation(program,name);
          gl.enableVertexAttribArray(location);
          gl.vertexAttribPointer(location,size,gl.FLOAT,false,28,offset);
        }
        // Search pulses are shader-only: no geometry upload per animation frame.
        gl.uniform1f(uniforms.pulse,0.5 + 0.5 * Math.sin(performance.now() / 260));
        gl.uniform3f(uniforms.target,camera.targetX,camera.targetY,camera.targetZ);
        gl.uniform2f(uniforms.orientation,camera.angle,camera.elevation);
        gl.uniform2f(uniforms.viewportSize,canvas.width/scene.pixelRatio,canvas.height/scene.pixelRatio);
        gl.uniform2f(uniforms.center,camera.cx,camera.cy);
        gl.uniform1f(uniforms.focal,camera.focal);
        gl.uniform1f(uniforms.distance,camera.distance);
        gl.uniform2f(uniforms.clipPlanes,camera.near ?? 0.05,camera.far ?? 1000);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1, 1);
        gl.drawArrays(gl.TRIANGLES,0,lineStart);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.drawArrays(gl.LINES,lineStart,count-lineStart);
        if (searchCount) {
          // X-ray search pass: only the matching product ignores scene occlusion.
          gl.disable(gl.DEPTH_TEST);
          gl.depthMask(false);
          gl.drawArrays(gl.TRIANGLES,count,searchCount);
          gl.depthMask(true);
          gl.enable(gl.DEPTH_TEST);
        }
        return true;
      } catch (error) {
        console.warn('Error de renderizado WebGL; se utilizará Canvas.', error);
        available = false;
        failureReason = 'fallo de renderizado WebGL';
        layer.hidden = true;
        return false;
      }
    },
    dispose() {
      layer.removeEventListener('webglcontextlost',lost);
      layer.removeEventListener('webglcontextrestored',restored);
      if (buffer) gl.deleteBuffer(buffer);
      if (program) gl.deleteProgram(program);
      layer.remove();
    }
  };
}
