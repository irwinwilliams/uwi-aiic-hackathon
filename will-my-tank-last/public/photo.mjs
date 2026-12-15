function solve(system) {
  for (let col = 0; col < 8; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < 8; row += 1) {
      if (Math.abs(system[row][col]) > Math.abs(system[pivot][col])) pivot = row;
    }
    if (Math.abs(system[pivot][col]) < 1e-8) return null;
    [system[col], system[pivot]] = [system[pivot], system[col]];
    const divisor = system[col][col];
    system[col] = system[col].map((value) => value / divisor);
    for (let row = 0; row < 8; row += 1) {
      if (row === col) continue;
      const factor = system[row][col];
      system[row] = system[row].map((value, i) => value - factor * system[col][i]);
    }
  }
  return system.map((row) => row[8]);
}

function next(points, i) {
  return points[(i + 1) % points.length];
}

function cross(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function convex(points) {
  return points.length === 4 && points.every((point, i) =>
    cross(point, next(points, i), points[(i + 2) % 4]) > 0.000015
  );
}

function includesPoint(points, point) {
  return points.every((vertex, i) => cross(vertex, next(points, i), point) >= -0.001);
}

export function measureBed(marker, bed, width, length) {
  if (!(width >= 0.05 && width <= 5 && length >= 0.05 && length <= 5) ||
      !convex(marker) || !convex(bed)) return null;
  const corners = [[0, 0], [width, 0], [width, length], [0, length]];
  const equations = marker.flatMap(({x, y}, i) => {
    const [u, v] = corners[i];
    return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u],
      [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
  });
  const transform = solve(equations);
  if (!transform) return null;
  const [a, b, c, d, e, f, g, h] = transform;
  const z = ({x, y}) => g * x + h * y + 1;
  const markerSign = Math.sign(z(marker[0]));
  if ([...marker, ...bed].some((point) => Math.abs(z(point)) < 0.015 || Math.sign(z(point)) !== markerSign)) return null;
  const mapped = bed.map(({x, y}) => ({
    x: (a * x + b * y + c) / z({x, y}),
    y: (d * x + e * y + f) / z({x, y})
  }));
  const area = Math.abs(mapped.reduce((sum, point, i) => {
    const after = next(mapped, i);
    return sum + point.x * after.y - point.y * after.x;
  }, 0)) / 2;
  return area >= 0.05 && area <= 1000 ? area : null;
}

function cornersOf(points) {
  const scores = [({x, y}) => x + y, ({x, y}) => y - x, ({x, y}) => -x - y, ({x, y}) => x - y];
  const corners = scores.map((score) => points.reduce((best, point) => score(point) < score(best) ? point : best));
  return convex(corners) ? corners : [];
}

function rectangularOutline(points, marker) {
  const heights = points.map(({y}) => y).sort((a, b) => a - b);
  const top = heights[Math.floor(heights.length * 0.08)];
  const bottom = heights[Math.floor(heights.length * 0.95)];
  const middleY = (top + bottom) / 2;
  const horizontalRange = (set) => {
    const values = set.map(({x}) => x).sort((a, b) => a - b);
    return [values[Math.floor(values.length * 0.055)], values[Math.floor(values.length * 0.945)]];
  };
  const [topLeft, topRight] = horizontalRange(points.filter(({y}) => y < middleY));
  const [bottomLeft, bottomRight] = horizontalRange(points.filter(({y}) => y >= middleY));
  const outline = [
    {x: topLeft, y: top}, {x: topRight, y: top},
    {x: bottomRight, y: bottom}, {x: bottomLeft, y: bottom}
  ];
  // A high-angle photo and a same-plane marker are still needed for this provisional footprint.
  return convex(outline) && marker.every((point) => includesPoint(outline, point)) ? outline : [];
}

export function detectPhotoFeatures(image) {
  const width = 320;
  const height = Math.max(1, Math.round(image.naturalHeight / image.naturalWidth * width));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.drawImage(image, 0, 0, width, height);
  const {data} = context.getImageData(0, 0, width, height);
  const magenta = new Uint8Array(width * height);
  const vegetation = [];
  for (let index = 0; index < magenta.length; index += 1) {
    const [r, g, b] = data.subarray(index * 4, index * 4 + 3);
    const x = (index % width + 0.5) / width;
    const y = (Math.floor(index / width) + 0.5) / height;
    if (r > 140 && b > 90 && r - g > 70 && b - g > 60) magenta[index] = 1;
    if (x > .055 && x < .945 && y > .08 && y < .92 && g > r * 1.14 && g > b * 1.25 && g > 53) {
      vegetation.push({x, y});
    }
  }
  let largest = [];
  for (let index = 0; index < magenta.length; index += 1) {
    if (!magenta[index]) continue;
    const pixels = [index];
    magenta[index] = 0;
    for (let i = 0; i < pixels.length; i += 1) {
      const current = pixels[i];
      const x = current % width;
      const neighbors = [current - width, current + width];
      if (x > 0) neighbors.push(current - 1);
      if (x < width - 1) neighbors.push(current + 1);
      for (const neighbor of neighbors) {
        if (!magenta[neighbor]) continue;
        magenta[neighbor] = 0;
        pixels.push(neighbor);
      }
    }
    if (pixels.length > largest.length) largest = pixels;
  }
  const marker = largest.length >= 40 ? cornersOf(largest.map((index) => ({
    x: (index % width + 0.5) / width,
    y: (Math.floor(index / width) + 0.5) / height
  }))) : [];
  const bed = vegetation.length >= 150 ? rectangularOutline(vegetation, marker) : [];
  return {marker, bed};
}

export const sampleMarks = {
  marker: [[1140, 714], [1240, 711], [1260, 796], [1162, 798]],
  bed: [[175, 470], [1231, 480], [1344, 815], [64, 813]]
};

export function normalizeSample(points) {
  return points.map(([x, y]) => ({x: x / 1448, y: y / 1086}));
}
