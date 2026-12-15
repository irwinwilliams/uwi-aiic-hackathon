import { initializePhotoMeasurement } from './photos.mjs';
import { terrainStats } from './terrain-math.mjs';

const storageKey = 'backyard-grow-plan-v1';
const edges = ['back', 'right', 'front', 'left'];
const answers = ['yes', 'unknown', 'no'];
const sample = { width: 4, depth: 3, edge: 'back', example: true, conditions: { back: { sun: 'yes', drainage: 'yes' } } };
const unconfirmed = { sun: 'unknown', drainage: 'unknown' };
const samplePlan = () => ({ ...sample, conditions: { ...sample.conditions } });
const validDimension = value => Number.isFinite(value) && value >= 1 && value <= 20;

function loadPlan() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (!saved || !validDimension(saved.width) || !validDimension(saved.depth) || !edges.includes(saved.edge)) return samplePlan();
    const conditions = {};
    for (const edge of edges) {
      const entry = saved.conditions?.[edge];
      if (answers.includes(entry?.sun) && answers.includes(entry?.drainage)) conditions[edge] = entry;
    }
    const terrain = Array.isArray(saved.terrain) && saved.terrain.length === 4
      && saved.terrain.every(point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite))
      && terrainStats(saved.terrain).area > 0 ? saved.terrain : null;
    return { width: saved.width, depth: saved.depth, edge: saved.edge, example: saved.example === true, conditions, terrain };
  } catch {
    return samplePlan();
  }
}

function savePlan() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(plan));
  } catch {
    document.querySelector('footer').textContent = 'Prototype · Browser storage is unavailable. This sketch will last until you close this page.';
  }
}

const elements = Object.fromEntries([
  'measurements', 'width', 'depth', 'edge', 'sun', 'drainage', 'reset', 'sketch-help', 'dimension-error',
  'model-size', 'yard', 'orbit', 'overhead', 'rotate-left', 'rotate-right', 'marker-key', 'view-help', 'crop-status', 'crop-reason',
  'terrain-result', 'terrain-grade', 'terrain-option', 'use-sketch',
].map(id => [id, document.getElementById(id)]));
let plan = loadPlan();
let topView = false;
const defaultYaw = 0.58;
let yaw = defaultYaw;
const formatNumber = new Intl.NumberFormat('en-TT', { maximumFractionDigits: 2 });
const canvas = elements.yard;
const context = canvas.getContext('2d');

function conditionsAtEdge() {
  return plan.conditions[plan.edge] ?? unconfirmed;
}

function placement() {
  const { sun, drainage } = conditionsAtEdge();
  const { edge } = plan;
  if (sun === 'no' || drainage === 'no') {
    return {
      mode: 'hidden', title: 'Choose a different edge for bodi',
      reason: sun === 'no' && drainage === 'no'
        ? `The ${edge} edge is mostly shaded and water pools there. Look for direct sun and good drainage.`
        : sun === 'no'
          ? `The ${edge} edge is mostly shaded. Look for a spot that gets direct sun.`
          : `Water pools along the ${edge} edge. Look for a spot where water can drain away.`,
    };
  }
  if (sun === 'unknown' || drainage === 'unknown') {
    return {
      mode: 'candidate', title: `Check the ${edge} edge before planting`,
      reason: 'Confirm direct sunlight and free drainage to see whether this spot suits climbing bodi.',
    };
  }
  return {
    mode: 'ready', title: `Place the trellis along the ${edge} edge`,
    reason: 'The selected edge gets direct sun and drains freely. Climbing bodi needs a support to grow up.',
  };
}

function render() {
  const result = placement();
  const terrain = plan.terrain ? terrainStats(plan.terrain) : null;
  const size = [plan.width, plan.depth, terrain?.area ?? plan.width * plan.depth].map(number => formatNumber.format(number));
  elements['model-size'].textContent = `${size[0]} m × ${size[1]} m · ${size[2]} m²`;
  let sketchHelp = 'Measure the two sides of your patch, then check conditions at the trellis edge.';
  if (plan.example) sketchHelp = 'This is a sample patch. Replace the measurements with yours.';
  if (terrain) sketchHelp = 'Width and depth are averages of opposite sides. Edit them to adjust the 3D footprint.';
  elements['sketch-help'].textContent = sketchHelp;
  elements['use-sketch'].hidden = !terrain;
  elements['terrain-result'].hidden = !terrain;
  if (terrain) renderTerrain(terrain);
  elements['crop-status'].textContent = result.title;
  elements['crop-reason'].textContent = result.reason;
  elements['marker-key'].hidden = result.mode === 'hidden';
  elements['marker-key'].lastChild.textContent = result.mode === 'candidate' ? 'Possible trellis spot' : 'Bodi placement';
  elements['marker-key'].dataset.mode = result.mode;
  drawYard(result.mode);
}

function renderTerrain(terrain) {
  const grade = Math.round(terrain.grade);
  const rise = Math.round(100 * terrain.rise);
  elements['terrain-grade'].textContent = `${rise} cm of elevation change · ${grade}% grade on the steepest marked edge`;
  if (terrain.grade < 5 && terrain.rise < 0.15) {
    elements['terrain-option'].textContent = 'The marked corners look fairly level. Compare a bed and containers, and check for dips between the corners.';
    return;
  }
  const flattest = edges[terrain.grades.indexOf(Math.min(...terrain.grades))];
  const lowest = edges[terrain.lowEdge];
  elements['terrain-option'].textContent = `Start by checking the ${flattest} edge for a stable, level spot for containers. Check the lower ${lowest} edge for pooling after rain.`;
}

function reflectPlan() {
  elements.width.value = plan.width;
  elements.depth.value = plan.depth;
  elements.edge.value = plan.edge;
  reflectConditions();
}

function reflectConditions() {
  const { sun, drainage } = conditionsAtEdge();
  elements.sun.value = sun;
  elements.drainage.value = drainage;
}

function checkMeasurementInputs() {
  let valid = true;
  for (const key of ['width', 'depth']) {
    const field = elements[key];
    const fieldValid = validDimension(field.valueAsNumber);
    field.setAttribute('aria-invalid', !fieldValid);
    valid = valid && fieldValid;
  }
  elements['dimension-error'].hidden = valid;
  return valid;
}

elements.measurements.addEventListener('submit', event => event.preventDefault());
for (const key of ['width', 'depth']) {
  elements[key].addEventListener('input', () => {
    if (!checkMeasurementInputs()) return;
    const width = elements.width.valueAsNumber;
    const depth = elements.depth.valueAsNumber;
    if (width === plan.width && depth === plan.depth) return;
    const terrain = plan.terrain?.map(([x, y, z]) => [x * width / plan.width, y, z * depth / plan.depth]);
    plan = { ...plan, width, depth, terrain, example: false, conditions: plan.example ? {} : plan.conditions };
    reflectConditions();
    savePlan();
    render();
  });
}
elements.edge.addEventListener('change', () => {
  plan.edge = elements.edge.value;
  reflectConditions();
  savePlan();
  render();
});
for (const field of ['sun', 'drainage']) {
  elements[field].addEventListener('change', () => {
    plan.conditions[plan.edge] = { ...conditionsAtEdge(), [field]: elements[field].value };
    savePlan();
    render();
  });
}
elements.reset.addEventListener('click', () => {
  plan = samplePlan();
  yaw = defaultYaw;
  setView(false);
  reflectPlan();
  checkMeasurementInputs();
  savePlan();
  render();
});

elements['use-sketch'].addEventListener('click', () => {
  plan.terrain = null;
  savePlan();
  render();
  elements.width.focus();
});

initializePhotoMeasurement(({ points, stats }) => {
  plan = { width: +stats.width.toFixed(2), depth: +stats.depth.toFixed(2), terrain: points, edge: 'back', example: false, conditions: {} };
  yaw = defaultYaw;
  reflectPlan();
  checkMeasurementInputs();
  savePlan();
  setView(false);
  render();
});

function setView(overhead) {
  topView = overhead;
  canvas.toggleAttribute('data-orbit', !overhead);
  elements.orbit.setAttribute('aria-pressed', !overhead);
  elements.overhead.setAttribute('aria-pressed', overhead);
  elements['rotate-left'].parentElement.hidden = overhead;
  elements['view-help'].textContent = overhead ? 'Looking straight down.' : 'Drag to rotate.';
  drawYard(placement().mode);
}

elements.orbit.addEventListener('click', () => setView(false));
elements.overhead.addEventListener('click', () => setView(true));
const turn = amount => {
  yaw = (yaw + amount) % (2 * Math.PI);
  drawYard(placement().mode);
};
elements['rotate-left'].addEventListener('click', () => turn(-Math.PI / 5));
elements['rotate-right'].addEventListener('click', () => turn(Math.PI / 5));

let drag = null;
canvas.addEventListener('pointerdown', event => {
  if (topView || !event.isPrimary || event.button !== 0) return;
  drag = { id: event.pointerId, x: event.clientX };
  canvas.setPointerCapture(event.pointerId);
  canvas.toggleAttribute('data-dragging', true);
});
canvas.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  turn((event.clientX - drag.x) * 0.012);
  drag.x = event.clientX;
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(name, event => {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    canvas.removeAttribute('data-dragging');
  });
}

function drawYard(mode) {
  if (!context) return;
  const { width: screenWidth, height: screenHeight } = canvas.getBoundingClientRect();
  if (!screenWidth || !screenHeight) return;
  const pixelRatio = Math.min(devicePixelRatio || 1, 2);
  const bufferWidth = Math.round(screenWidth * pixelRatio);
  const bufferHeight = Math.round(screenHeight * pixelRatio);
  if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
    canvas.width = bufferWidth;
    canvas.height = bufferHeight;
  }
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, screenWidth, screenHeight);

  const halfWidth = plan.width / 2;
  const halfDepth = plan.depth / 2;
  const angle = topView ? 0 : yaw;
  const elevation = topView ? Math.PI / 2 : 0.59;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rise = Math.sin(elevation);
  const lift = Math.cos(elevation);
  const ground = plan.terrain ?? [[-halfWidth, 0, -halfDepth], [halfWidth, 0, -halfDepth], [halfWidth, 0, halfDepth], [-halfWidth, 0, halfDepth]];
  // Interpolate over the two triangles visible in the terrain mesh.
  const surface = (u, v, height = 0) => {
    const weights = u >= v ? [1 - u, u - v, v, 0] : [1 - v, 0, u, v - u];
    return [0, height, 0].map((base, i) => base + ground.reduce((sum, point, j) => sum + weights[j] * point[i], 0));
  };
  const edgePoint = (along, inset, height) => {
    const u = 0.5 + along / plan.width;
    const v = 0.5 + along / plan.depth;
    switch (plan.edge) {
      case 'back': return surface(u, inset / plan.depth, height);
      case 'right': return surface(1 - inset / plan.width, v, height);
      case 'front': return surface(u, 1 - inset / plan.depth, height);
      case 'left': return surface(inset / plan.width, v, height);
    }
  };
  const flat = ([x, y, z]) => [x * cos - z * sin, (x * sin + z * cos) * rise - y * lift];
  const guidePoints = [...ground, ...ground.map(([x, y, z]) => [x, y - 0.2, z])];
  if (mode !== 'hidden') guidePoints.push(edgePoint(-0.57, 0.22, 1.62), edgePoint(0.57, 0.22, 1.62));
  const flattened = guidePoints.map(flat);
  const xs = flattened.map(point => point[0]);
  const ys = flattened.map(point => point[1]);
  const bounds = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  const scale = Math.min((screenWidth - 65) / (bounds.right - bounds.left), (screenHeight - 89) / (bounds.bottom - bounds.top));

  function project(point) {
    const [x, y] = flat(point);
    return [screenWidth / 2 + (x - (bounds.left + bounds.right) / 2) * scale,
      screenHeight / 2 - 5 + (y - (bounds.top + bounds.bottom) / 2) * scale];
  }

  function trace(points) {
    points.forEach((point, index) => {
      const [x, y] = project(point);
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
  }

  function polygon(points, fill, border) {
    context.beginPath();
    trace(points);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
    if (border) {
      context.strokeStyle = border;
      context.lineWidth = 1;
      context.stroke();
    }
  }

  function line(points, color, width = 1) {
    context.beginPath();
    trace(points);
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineCap = 'round';
    context.stroke();
  }

  if (!topView) {
    const lower = ground.map(([x, y, z]) => [x, y - 0.19, z]);
    const shadow = lower.map(([x, y, z]) => [x + 0.09, y, z + 0.13]);
    polygon(shadow, '#d9e3d6');
    const sides = [-cos, sin, cos, -sin];
    for (let side = 0; side < 4; side += 1) {
      if (sides[side] <= 0) continue;
      const next = (side + 1) % 4;
      polygon([ground[side], ground[next], lower[next], lower[side]], side % 2 ? '#9bb39b' : '#b0c3aa', '#8da88f');
    }
  }
  polygon([ground[0], ground[1], ground[2]], '#d2e3ca');
  polygon([ground[0], ground[2], ground[3]], plan.terrain && !topView ? '#c7ddbd' : '#d2e3ca');
  line([...ground, ground[0]], '#7c9b80');
  const spacing = Math.max(plan.width, plan.depth) > 10 ? 2 : 0.5;
  for (let x = -halfWidth + spacing; x < halfWidth - 0.01; x += spacing) {
    const u = (x + halfWidth) / plan.width;
    line([surface(u, 0), surface(u, u), surface(u, 1)], '#a9c6a6');
  }
  for (let z = -halfDepth + spacing; z < halfDepth - 0.01; z += spacing) {
    const v = (z + halfDepth) / plan.depth;
    line([surface(0, v), surface(v, v), surface(1, v)], '#a9c6a6');
  }
  line([ground[0], ground[1]], '#527962', 2);

  if (mode !== 'hidden') {
    const [back, right, front, left] = ground;
    const [start, end] = [[back, right], [right, front], [front, left], [left, back]][edges.indexOf(plan.edge)];
    const length = Math.hypot(end[0] - start[0], end[2] - start[2]);
    const halfSpan = Math.min(0.57, length * 0.32);
    const rail = 0.23;
    const top = 1.52;
    const solid = mode === 'ready';
    const postColor = solid ? '#4c664b' : '#687964';
    const vine = solid ? '#24744a' : '#697b65';
    polygon([edgePoint(-halfSpan, 0.12, 0.06), edgePoint(halfSpan, 0.12, 0.06),
      edgePoint(halfSpan, 0.66, 0.06), edgePoint(-halfSpan, 0.66, 0.06)], solid ? '#a1c690' : '#c1d0b7', '#65926a');
    if (!topView) {
      for (const height of [0.32, 0.60, 0.88, 1.16]) {
        line([edgePoint(-halfSpan, rail, height), edgePoint(halfSpan, rail, height)], '#88a185');
      }
      line([edgePoint(-halfSpan, rail, 0.03), edgePoint(-halfSpan, rail, top), edgePoint(halfSpan, rail, top), edgePoint(halfSpan, rail, 0.03)], postColor, 3);
      const stem = (fraction, height) => edgePoint(halfSpan * fraction, rail + 0.02, height);
      line([stem(0, 0.07), stem(-0.26, 0.35), stem(0.22, 0.61), stem(-0.15, 0.82), stem(0.29, 1.22)], vine, 3);
      for (const [fraction, height, direction] of [[-0.26, 0.35, -1], [0.22, 0.61, 1], [-0.15, 0.82, -1], [0.29, 1.22, 1]]) {
        polygon([stem(fraction, height), stem(fraction + direction * 0.24, height + 0.12),
          stem(fraction + direction * 0.48, height + 0.14), stem(fraction + direction * 0.28, height - 0.03)], vine);
      }
    }
    const [pinX, pinY] = project(edgePoint(0, 0.53, 0.08));
    context.beginPath();
    context.arc(pinX, pinY, 6, 0, 2 * Math.PI);
    context.fillStyle = vine;
    context.fill();
    context.strokeStyle = '#f7fbf4';
    context.lineWidth = 2;
    context.stroke();
  }

  const [labelX, labelY] = project(surface(0.16, 0));
  context.font = '600 12px system-ui, sans-serif';
  context.textAlign = 'center';
  context.fillStyle = '#355143';
  context.fillText('Back edge', labelX, Math.max(15, Math.min(screenHeight - 10, labelY - (cos < 0 ? -19 : 11))));
}

reflectPlan();
setView(false);
render();
if ('ResizeObserver' in window) new ResizeObserver(() => drawYard(placement().mode)).observe(canvas);
else window.addEventListener('resize', () => drawYard(placement().mode));
