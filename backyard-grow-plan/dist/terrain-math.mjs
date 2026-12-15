// Vectors here use the level reference board's coordinate frame, with +Z up.
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const scale = (a, factor) => a.map(value => value * factor);
const add = (a, b) => a.map((value, i) => value + b[i]);
const subtract = (a, b) => add(a, scale(b, -1));
const length = a => Math.hypot(...a);
const unit = a => scale(a, 1 / length(a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const horizontal = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

function requireGeometry(condition, message) {
  if (!condition) throw new Error(message);
}

function solve(matrix) {
  for (let col = 0; col < matrix.length; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < matrix.length; row += 1) {
      if (Math.abs(matrix[row][col]) > Math.abs(matrix[pivot][col])) pivot = row;
    }
    requireGeometry(Math.abs(matrix[pivot][col]) > 1e-10, 'The board corners are too close together. Retake the photos with the whole board clearly visible.');
    [matrix[pivot], matrix[col]] = [matrix[col], matrix[pivot]];
    matrix[col] = scale(matrix[col], 1 / matrix[col][col]);
    for (let row = 0; row < matrix.length; row += 1) {
      if (row !== col) matrix[row] = subtract(matrix[row], scale(matrix[col], matrix[row][col]));
    }
  }
  return matrix.map(row => row.at(-1));
}

function convex(points) {
  const turns = points.map((p, i) => {
    const q = points[(i + 1) % 4];
    const r = points[(i + 2) % 4];
    return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
  });
  return turns.every(value => value > 1e-7) || turns.every(value => value < -1e-7);
}

function homography(board, marks) {
  const system = board.flatMap(([x, y], i) => {
    const [u, v] = marks[i];
    return [[x, y, 1, 0, 0, 0, -x * u, -y * u, u], [0, 0, 0, x, y, 1, -x * v, -y * v, v]];
  });
  const [a, b, c, d, e, f, g, h] = solve(system);
  return [[a, d, g], [b, e, h], [c, f, 1]];
}

function estimateFocal(poses) {
  // H's first two columns represent orthogonal, equal-length rotation axes after applying K^-1.
  const equations = poses.flatMap(([a, b]) => [
    [a[0] * b[0] + a[1] * b[1], a[2] * b[2]],
    [a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2, a[2] ** 2 - b[2] ** 2],
  ]);
  const inverseSquare = -equations.reduce((sum, [c, d]) => sum + c * d, 0)
    / equations.reduce((sum, [c]) => sum + c ** 2, 0);
  const focal = Math.sqrt(1 / inverseSquare);
  return focal >= 0.33 && focal <= 3.5 ? focal : 0.8;
}

function poseFromBoard([a, b, translation], focal) {
  const removeFocal = ([x, y, z]) => [x / focal, y / focal, z];
  const axisA = removeFocal(a);
  const axisB = removeFocal(b);
  const x = unit(axisA);
  const y = unit(subtract(axisB, scale(x, dot(x, axisB))));
  const z = cross(x, y);
  const t = scale(removeFocal(translation), 2 / (length(axisA) + length(axisB)));
  return { axes: [x, y, z], t };
}

function cameraFromPose({ axes: [x, y, z], t }, focal) {
  return {
    origin: scale([dot(x, t), dot(y, t), dot(z, t)], -1),
    ray: ([u, v]) => {
      const image = [u / focal, v / focal, 1];
      return unit([dot(x, image), dot(y, image), dot(z, image)]);
    },
    project: point => {
      const [u, v, depth] = add(add(scale(x, point[0]), scale(y, point[1])), add(scale(z, point[2]), t));
      return [focal * u / depth, focal * v / depth];
    },
  };
}

function movePose({ axes, t }, change) {
  const rotation = change.slice(0, 3);
  const angle = length(rotation);
  if (!angle) return { axes, t: add(t, change.slice(3, 6)) };
  const direction = unit(rotation);
  return {
    axes: axes.map(axis => add(add(scale(axis, Math.cos(angle)), scale(cross(direction, axis), Math.sin(angle))),
      scale(direction, dot(direction, axis) * (1 - Math.cos(angle))))),
    t: add(t, change.slice(3, 6)),
  };
}

function calibrate(views, board) {
  // Refine both poses and their shared focal length against the board taps.
  const focal = estimateFocal(views.map(view => view.pose));
  let fit = { poses: views.map(view => poseFromBoard(view.pose, focal)), focal };
  const move = ({ poses, focal: focalLength }, delta) => ({
    poses: poses.map((pose, i) => movePose(pose, delta.slice(i * 6, i * 6 + 6))),
    focal: focalLength * Math.exp(delta[12]),
  });
  const camerasFor = ({ poses, focal: focalLength }) => poses.map(pose => cameraFromPose(pose, focalLength));
  const residuals = fit => camerasFor(fit).flatMap((camera, i) => board.flatMap((point, j) =>
    subtract(camera.project([...point, 0]), views[i].boardMarks[j])));
  let error = residuals(fit);
  let damping = 0.001;
  const increment = 1e-5;
  for (let iteration = 0; iteration < 24; iteration += 1) {
    const derivatives = Array.from({ length: 13 }, (_, axis) => {
      const delta = new Array(13).fill(0);
      delta[axis] = increment;
      return scale(subtract(residuals(move(fit, delta)), error), 1 / increment);
    });
    const system = derivatives.map((column, i) => [
      ...derivatives.map((other, j) => dot(column, other) + (i === j ? damping : 0)), -dot(column, error),
    ]);
    const change = solve(system);
    if (length(change) < 1e-8) break;
    const proposal = move(fit, change);
    const nextError = residuals(proposal);
    if (proposal.focal >= 0.33 && proposal.focal <= 3.5 && dot(nextError, nextError) < dot(error, error)) {
      fit = proposal;
      error = nextError;
      damping = Math.max(1e-9, damping * 0.35);
    } else {
      damping *= 5;
    }
  }
  return camerasFor(fit);
}

function triangulate(a, b, pixelA, pixelB) {
  const u = a.ray(pixelA);
  const v = b.ray(pixelB);
  const between = subtract(b.origin, a.origin);
  const alignment = dot(u, v);
  const independence = 1 - alignment ** 2;
  requireGeometry(independence > Math.sin(5 * Math.PI / 180) ** 2, 'The photos are too close to the same viewpoint. Step farther sideways so there is a clear change of angle.');
  const alongA = (dot(between, u) - alignment * dot(between, v)) / independence;
  const alongB = (alignment * dot(between, u) - dot(between, v)) / independence;
  requireGeometry(alongA > 0 && alongB > 0, 'A plot point fell behind the camera. Check that its labels match in both photos.');
  const point = scale(add(add(a.origin, scale(u, alongA)), add(b.origin, scale(v, alongB))), 0.5);
  const error = Math.max(length(subtract(a.project(point), pixelA)), length(subtract(b.project(point), pixelB)));
  requireGeometry(error < 0.009, 'A plot point does not line up between the photos. Check the tap order and re-mark the same physical corners.');
  return point;
}

export function terrainStats(points) {
  const edges = points.map((point, i) => {
    const next = points[(i + 1) % 4];
    return { distance: horizontal(point, next), rise: Math.abs(point[1] - next[1]), height: (point[1] + next[1]) / 2 };
  });
  const height = points.map(point => point[1]);
  const area = Math.abs(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % 4];
    return sum + p[0] * q[2] - q[0] * p[2];
  }, 0)) / 2;
  return {
    width: (edges[0].distance + edges[2].distance) / 2,
    depth: (edges[1].distance + edges[3].distance) / 2,
    area, rise: Math.max(...height) - Math.min(...height),
    grade: Math.max(...edges.map(edge => 100 * edge.rise / edge.distance)),
    lowEdge: edges.indexOf(edges.reduce((lowest, edge) => edge.height < lowest.height ? edge : lowest)),
    grades: edges.map(edge => 100 * edge.rise / edge.distance),
  };
}

export function reconstructTerrain(photos, width, lengthMetres) {
  requireGeometry(photos.length === 2 && photos.every(photo => photo.marks.length === 8), 'Mark all eight points in both photos.');
  const aspect = photos.map(photo => photo.width / photo.height);
  requireGeometry(Math.abs(aspect[0] / aspect[1] - 1) < 0.025, 'Use two original photos with the same orientation and aspect ratio.');
  const board = [[0, 0], [width, 0], [width, lengthMetres], [0, lengthMetres]];
  const views = photos.map(photo => {
    const size = Math.max(photo.width, photo.height);
    const marks = photo.marks.map(([x, y]) => [(x * photo.width - photo.width / 2) / size, (y * photo.height - photo.height / 2) / size]);
    const boardMarks = marks.slice(0, 4);
    requireGeometry(convex(boardMarks) && Math.min(...boardMarks.map((p, i) => length(subtract(p, boardMarks[(i + 1) % 4])))) >= 0.025,
      'Mark the four board corners in order. The board needs to appear larger or less edge-on in the photo.');
    return { pose: homography(board, boardMarks), boardMarks, plot: marks.slice(4) };
  });
  const cameras = calibrate(views, board);
  requireGeometry(cameras.every(camera => camera.origin[2] > 0), 'Check the tap order. Mark board corners 1–4 in the same order in both photos.');
  requireGeometry(length(subtract(cameras[0].origin, cameras[1].origin)) > 0.25, 'Step sideways between the two photos to give the measurement more depth.');
  for (const [i, view] of views.entries()) {
    const deviation = Math.max(...board.map((point, j) => length(subtract(cameras[i].project([...point, 0]), view.boardMarks[j]))));
    requireGeometry(deviation < 0.007, 'The scale board did not align well. Check its dimensions and taps, and use the same lens and zoom.');
  }
  const measured = views[0].plot.map((point, i) => triangulate(cameras[0], cameras[1], point, views[1].plot[i]));
  requireGeometry(convex(measured.map(([x, y]) => [x, y])), 'The plot corners cross or nearly overlap. Start at the back left and mark all four corners in order.');
  const origin = scale(measured.reduce(add), 0.25);
  const across = unit(subtract(measured[1].slice(0, 2), measured[0].slice(0, 2)));
  let towardFront = [-across[1], across[0]];
  if (dot(subtract(measured[3], measured[0]).slice(0, 2), towardFront) < 0) towardFront = scale(towardFront, -1);
  const low = Math.min(...measured.map(point => point[2]));
  const points = measured.map(point => {
    const local = subtract(point, origin);
    return [dot(local.slice(0, 2), across), point[2] - low, dot(local.slice(0, 2), towardFront)];
  });
  const stats = terrainStats(points);
  requireGeometry(stats.width >= 1 && stats.width <= 20 && stats.depth >= 1 && stats.depth <= 20
    && stats.area >= 0.5 && stats.rise <= 20 && stats.grades.every(Number.isFinite),
  'This prototype works with patches roughly 1 to 20 metres across. Check the board size and the same four plot taps in each photo.');
  return { points, stats };
}
