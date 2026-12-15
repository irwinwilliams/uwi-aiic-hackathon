import { pathClosed } from "./game.mjs";

const shore = x => -12 + x * x * .003 + 6 * Math.sin(x * .042);
const routeNodes = [
  [-39, -28], [-23, -23], [-3, -17], [19, -13], [38, -8], [52, 1],
];
const anchors = {
  gate: [-39, -28],
  path: [49, -4],
  nest: [-9, -14],
};

function elevation(x, z) {
  const distance = shore(x) - z;
  if (distance < 0) return -.6 + distance * .19;
  const hills = Math.max(0, distance - 18) * .12 +
    33 * Math.exp(-(((x + 64) / 38) ** 2 + ((z + 63) / 39) ** 2)) +
    28 * Math.exp(-(((x - 59) / 32) ** 2 + ((z + 73) / 36) ** 2)) +
    19 * Math.exp(-(((x + 7) / 29) ** 2 + ((z + 103) / 30) ** 2));
  const noise = .48 * Math.sin(x * .16 + z * .13) + .24 * Math.cos(z * .5 - x * .18);
  return .32 + Math.min(distance, 18) * .11 + Math.min(1, Math.max(0, distance - 8) / 29) * (hills + noise);
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function markPins(positions, width, height) {
  for (const [name, coords] of Object.entries(positions)) {
    const pin = document.getElementById("pin-" + name);
    const half = pin.getBoundingClientRect().width / 2 + 5;
    pin.style.setProperty("--x", Math.min(width - half, Math.max(half, coords[0])) + "px");
    pin.style.setProperty("--y", Math.min(height - 28, Math.max(55, coords[1])) + "px");
  }
}

function drawingFallback(canvas, holder) {
  const context = canvas.getContext("2d");
  let state;
  function draw() {
    if (!context || !state) return;
    const w = holder.clientWidth;
    const h = holder.clientHeight;
    const density = Math.min(devicePixelRatio || 1, 2);
    canvas.width = w * density;
    canvas.height = h * density;
    context.setTransform(density, 0, 0, density, 0, 0);
    const land = context.createLinearGradient(0, 0, w * .7, h * .72);
    land.addColorStop(0, "#102e29");
    land.addColorStop(.57, "#40644c");
    land.addColorStop(1, "#a28b60");
    const sea = context.createLinearGradient(0, h * .23, w, h);
    sea.addColorStop(0, "#4dada0");
    sea.addColorStop(.55, "#247c7e");
    sea.addColorStop(1, "#153c58");
    context.fillStyle = land;
    context.fillRect(0, 0, w, h);
    const coast = x => h * (.53 - .29 * x / w + .17 * Math.sin(x / w * Math.PI));
    const random = seeded(2097);
    for (let index = 0; index < 1120; index++) {
      const x = random() * w;
      const y = random() * h;
      if (y > coast(x) - h * .09) continue;
      const radius = 2 + random() * 9;
      context.fillStyle = ["#142d21b0", "#527852ab", "#294c38a5", "#82a46ba0"][index % 4];
      context.beginPath();
      context.ellipse(x, y, radius, radius * .65, -.4, 0, Math.PI * 2);
      context.fill();
    }
    const line = offset => {
      context.beginPath();
      for (let x = 0; x <= w + 4; x += 4) context.lineTo(x, coast(x) + offset);
    };
    line(0);
    context.lineTo(w, h);
    context.lineTo(0, h);
    context.closePath();
    context.fillStyle = sea;
    context.fill();
    for (let index = 0; index < 11; index++) {
      line(index * index * .71 + 3);
      context.lineWidth = index % 3 === 0 ? 1.6 : .65;
      context.strokeStyle = index < 3 ? "#c1e4c2b0" : "#9cdec744";
      context.stroke();
    }
    line(-5);
    context.lineWidth = 9;
    context.strokeStyle = "#bcb481";
    context.stroke();
    const closed = pathClosed(state);
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(w * .93, 0);
    context.bezierCurveTo(w * .79, h * .16, w * .77, h * .37, w * .64, h * .44);
    context.bezierCurveTo(w * (closed ? .31 : .62), h * .45, w * .54, h * .57, w * .69, coast(w * .69));
    context.strokeStyle = "#87986a";
    context.lineWidth = closed ? 24 : 11;
    context.stroke();
    context.strokeStyle = "#569f93";
    context.lineWidth = closed ? 18 : 7;
    context.stroke();
    const pins = { gate: [w * .23, h * .44], nest: [w * .46, h * .61], path: [w * .72, h * .42] };
    context.setLineDash([5, 5]);
    context.beginPath();
    context.moveTo(pins.gate[0], pins.gate[1]);
    context.quadraticCurveTo(w * .41, h * .32, pins.path[0], pins.path[1]);
    context.strokeStyle = closed ? "#ff9b83" : "#ffe09b";
    context.lineWidth = 2;
    context.stroke();
    context.setLineDash([]);
    if (state.turn > 0) {
      const [x, y] = pins.nest;
      context.fillStyle = "#35493a";
      context.beginPath();
      context.ellipse(x, y + 14, 9, 5, .7, 0, Math.PI * 2);
      context.fill();
    }
    markPins(pins, w, h);
  }
  return { draw, update(next) { state = next; draw(); } };
}

function terrain(T, scene) {
  const geometry = new T.PlaneGeometry(345, 210, 175, 104);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -43);
  const position = geometry.attributes.position;
  const colors = [];
  const sand = new T.Color("#d4bd86");
  const paleSand = new T.Color("#f2d49a");
  const forest = new T.Color("#345641");
  const high = new T.Color("#577757");
  const wetSand = new T.Color("#8d8b69");
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index);
    const z = position.getZ(index);
    const y = elevation(x, z);
    const d = shore(x) - z;
    position.setY(index, y);
    const grains = .5 + .28 * Math.cos(x * 2.19 + z * 1.88) + .18 * Math.sin(z * 1.87 - x * 4.15);
    const hue = d < 5 ? wetSand.clone().lerp(sand, T.MathUtils.clamp(d / 5, 0, 1))
      : sand.clone().lerp(paleSand, grains * .52);
    if (d > 11) hue.lerp(forest.clone().lerp(high, Math.min(1, y / 37) * grains), Math.min(1, (d - 11) / 10));
    hue.multiplyScalar(.85 + .23 * grains);
    colors.push(hue.r, hue.g, hue.b);
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  scene.add(new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true, roughness: .98 })));
}

function ocean(T, scene) {
  const uniforms = { elapsed: { value: 0 }, storm: { value: 0 } };
  const geometry = new T.PlaneGeometry(600, 600);
  geometry.rotateX(-Math.PI / 2);
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vPoint;
      void main() {
        vPoint = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPoint, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vPoint;
      uniform float elapsed;
      uniform float storm;
      void main() {
        float x = vPoint.x;
        float z = vPoint.z;
        float edge = -12.0 + x * x * .003 + 6.0 * sin(x * .042);
        float d = z - edge;
        vec3 deep = vec3(.018,.085,.13);
        vec3 shallow = vec3(.025,.30,.265);
        vec3 color = mix(shallow, deep, smoothstep(2.0,100.0,d));
        color = mix(color,color * vec3(.64,.81,.91),storm * .48);
        float pattern = sin(x*.63+z*.94+elapsed*.83) * sin(x*.21-z*.62-elapsed*.70);
        pattern += .37 * sin(x*1.98+z*1.21-elapsed*.9);
        float shimmer = smoothstep(.64,1.25,pattern);
        color += shimmer * vec3(.041,.080,.071);
        float ripple = d + 1.15*sin(x*.095+elapsed*.68) + .5*sin(x*.23-elapsed*.2);
        float bands = pow(.5+.5*cos(ripple*.92+elapsed*.89),19.0);
        float foam = bands * smoothstep(-3.3,-.1,d) * (1.0-smoothstep(3.0,35.0,d));
        color = mix(color, vec3(.54,.77,.65), foam * (.58+storm*.24));
        gl_FragColor = vec4(color,1.0);
        #include <colorspace_fragment>
      }`,
  });
  scene.add(new T.Mesh(geometry, material));
  return uniforms;
}

function plantForest(T, scene) {
  const random = seeded(79);
  const leafColors = ["#416e46", "#345837", "#4c774e", "#6a8d50", "#335c48"].map(color => new T.Color(color));
  const treeTop = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshStandardMaterial({ roughness: .94, flatShading: true }), 1100);
  const treeTrunk = new T.InstancedMesh(new T.CylinderGeometry(.15, .29, 1, 5), new T.MeshStandardMaterial({ color: "#503e2e" }), 1100);
  const marker = new T.Object3D();
  for (let index = 0; index < 1100; index++) {
    const x = -145 + random() * 290;
    const inland = 16 + random() ** 1.37 * 114;
    const z = Math.max(-130, shore(x) - inland);
    const closeToHouses = x > -62 && x < -25 && z > -49;
    const y = elevation(x, z);
    const scale = closeToHouses ? .49 : 1;
    const height = (.9 + random() * 4.2) * scale;
    const radius = (.7 + random() * 3.1) * scale;
    marker.position.set(x, y + height * .45, z);
    marker.scale.set(scale, height, scale);
    marker.rotation.set(.04, 0, .04);
    marker.updateMatrix();
    treeTrunk.setMatrixAt(index, marker.matrix);
    marker.position.y = y + height * .88;
    marker.rotation.y = random() * Math.PI;
    marker.scale.set(radius, radius * (.7 + random() * .75), radius * .84);
    marker.updateMatrix();
    treeTop.setMatrixAt(index, marker.matrix);
    treeTop.setColorAt(index, leafColors[index % leafColors.length]);
  }
  scene.add(treeTrunk, treeTop);
}

function buildVillage(T, scene) {
  const hut = (x, z, scale, color, yaw) => {
    const model = new T.Group();
    const base = new T.Mesh(new T.BoxGeometry(6, 2.8, 4.6), new T.MeshStandardMaterial({ color, roughness: .8 }));
    base.position.y = 1.45;
    model.add(base);
    const roof = new T.Mesh(new T.CylinderGeometry(0, 4.05, 1.95, 4), new T.MeshStandardMaterial({ color: "#643d35", flatShading: true }));
    roof.position.y = 3.69;
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = .78;
    model.add(roof);
    for (const offset of [-1.63, 1.63]) {
      const window = new T.Mesh(new T.BoxGeometry(1.08, .85, .08), new T.MeshBasicMaterial({ color: "#ffe5a8" }));
      window.position.set(offset, 1.52, 2.32);
      model.add(window);
    }
    model.scale.setScalar(scale);
    model.position.set(x, elevation(x, z), z);
    model.rotation.y = yaw;
    scene.add(model);
  };
  hut(-46, -34, 1.15, "#c6ac73", -.24);
  hut(-56, -37, .78, "#b27858", -.15);
  hut(-34, -38, .85, "#a6b594", -.17);
  hut(-49, -46, .68, "#caad73", -.31);
  hut(34, -23, .77, "#c0ad7e", .15);
}

function ribbon(T, nodes, width, material, offset = .27) {
  const curve = new T.CatmullRomCurve3(nodes.map(([x, z]) => new T.Vector3(x, 0, z)));
  const vertices = [], indices = [];
  const samples = 88;
  for (let index = 0; index <= samples; index++) {
    const fraction = index / samples;
    const point = curve.getPoint(fraction);
    const tangent = curve.getTangent(fraction);
    const spread = width(fraction);
    for (const side of [-1, 1]) {
      const x = point.x + tangent.z * spread * side;
      const z = point.z - tangent.x * spread * side;
      vertices.push(x, Math.max(.09, elevation(x,z) + offset), z);
    }
    if (index < samples) {
      const a = index * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new T.Mesh(geometry, material);
}

function makeRiver(T, scene) {
  const riverNodes = [
    [76, -53], [63, -33], [49, -21], [36, -16], [24, -15], [18, -11], [24, -5], [40, 1], [62, 9], [72, 16],
  ];
  const floodedNodes = [
    [76, -53], [62, -32], [43, -20], [19, -16], [-8, -18], [-26, -25], [-33, -22], [-30, -13], [-24, -2], [-22, 7],
  ];
  const mat = new T.MeshBasicMaterial({ color: "#438d7f", side: T.DoubleSide });
  const edge = new T.MeshBasicMaterial({ color: "#88a17b", side: T.DoubleSide });
  const open = new T.Group();
  const shut = new T.Group();
  for (const [group, nodes, spread] of [[open, riverNodes, 1.24], [shut, floodedNodes, 3.35]]) {
    group.add(ribbon(T, nodes, f => spread + f * 1.15 + .77, edge, .36));
    group.add(ribbon(T, nodes, f => spread + f * 1.15, mat, .41));
    scene.add(group);
  }
  const trail = new T.MeshBasicMaterial({ color: "#e7c492", side: T.DoubleSide, transparent: true, opacity: .82 });
  const bad = trail.clone();
  bad.color.set("#e68d73");
  scene.add(ribbon(T, routeNodes, () => .31, trail, .48));
  const red = ribbon(T, routeNodes.slice(2), () => .41, bad, .50);
  scene.add(red);
  return { open, shut, red };
}

function turtleModel(T, scene) {
  const model = new T.Group();
  const shell = new T.MeshStandardMaterial({ color: "#263632", roughness: .6 });
  const limb = new T.MeshStandardMaterial({ color: "#455347", roughness: .9 });
  const ridge = new T.MeshStandardMaterial({ color: "#77816a", roughness: .85 });
  const ball = new T.SphereGeometry(1, 18, 12);
  function oval(material, x, y, z, sx, sy, sz, angle = 0) {
    const mesh = new T.Mesh(ball, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.y = angle;
    model.add(mesh);
    return mesh;
  }
  oval(shell, 0, .46, 0, 1.55, .67, 2.08);
  oval(limb, 0, .35, -2.1, .59, .38, .7);
  for (const side of [-1, 1]) {
    oval(limb, side * 1.38, .16, -.70, .39, .18, 1.26, side * .88);
    oval(limb, side * 1.16, .13, 1.20, .29, .15, .76, -side * .62);
  }
  for (let index = -2; index <= 2; index++) {
    oval(ridge, index * .43, 1.11 - Math.abs(index) * .069, 0, .061, .044, 1.55 - Math.abs(index) * .13);
  }
  const [x, z] = anchors.nest;
  model.position.set(x + 2.2, elevation(x + 2.2, z + 4), z + 4);
  model.rotation.y = -.53;
  scene.add(model);
  return model;
}

function peopleModel(T, scene, count, color) {
  const group = new T.Group();
  const coat = new T.MeshStandardMaterial({ color, roughness: .8 });
  const head = new T.MeshStandardMaterial({ color: "#d2ad83", roughness: .9 });
  const body = new T.CapsuleGeometry(.36, .72, 4, 7);
  const round = new T.SphereGeometry(.27, 8, 6);
  for (let index = 0; index < count; index++) {
    const x = (index - (count - 1) / 2) * 1.03;
    const z = index % 2 * .61;
    const figure = new T.Mesh(body, coat);
    figure.position.set(x, .66, z);
    const face = new T.Mesh(round, head);
    face.position.set(x, 1.55, z);
    group.add(figure, face);
  }
  scene.add(group);
  return group;
}

function scene3D(T, canvas, holder) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
  const scene = new T.Scene();
  scene.background = new T.Color("#133739");
  scene.fog = new T.FogExp2("#345754", .0039);
  const camera = new T.OrthographicCamera(-100, 100, 65, -65, .1, 540);
  camera.position.set(23, 117, 157);
  camera.lookAt(2, 0, -10);
  scene.add(new T.HemisphereLight("#c8e5d6", "#686448", 2.22));
  const sun = new T.DirectionalLight("#ffdfaa", 2.31);
  sun.position.set(-80, 47, 18);
  scene.add(sun);
  const water = ocean(T, scene);
  terrain(T, scene);
  plantForest(T, scene);
  buildVillage(T, scene);
  const river = makeRiver(T, scene);
  const turtle = turtleModel(T, scene);
  const visitors = peopleModel(T, scene, 4, "#ffce8c");
  const guide = peopleModel(T, scene, 1, "#9be8c8");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const look = new T.Vector3();
  let raf = 0;
  let renderWidth = 0;
  let renderHeight = 0;
  let state;

  function frame(time) {
    water.elapsed.value = motion.matches ? 0 : time / 1000;
    renderer.render(scene, camera);
    if (!motion.matches && !document.hidden) raf = requestAnimationFrame(frame);
    else raf = 0;
  }

  function render() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function resize() {
    const w = holder.clientWidth;
    const h = holder.clientHeight;
    if (!w || !h) return;
    if (w !== renderWidth || h !== renderHeight) {
      renderWidth = w;
      renderHeight = h;
      const view = Math.max(57, 83 * h / w);
      camera.left = -view * w / h;
      camera.right = view * w / h;
      camera.top = view;
      camera.bottom = -view;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
    const pinPositions = Object.fromEntries(Object.entries(anchors).map(([key, [x,z]]) => {
      look.set(x, elevation(x,z) + 3.6, z).project(camera);
      return [key, [(look.x + 1) * w / 2, (1 - look.y) * h / 2]];
    }));
    markPins(pinPositions, w, h);
    render();
  }

  function update(next) {
    state = next;
    const flooded = pathClosed(state);
    river.open.visible = !flooded;
    river.shut.visible = flooded;
    river.red.visible = flooded;
    turtle.visible = state.turn >= 1;
    visitors.visible = state.visitor !== "due";
    const [visitorX, visitorZ] = anchors[state.visitor === "path" ? "path" : "gate"];
    visitors.position.set(visitorX + 1, elevation(visitorX + 1, visitorZ + 1.8), visitorZ + 1.8);
    guide.visible = state.guided;
    const [nestX, nestZ] = anchors.nest;
    guide.position.set(nestX - 5, elevation(nestX - 5, nestZ - 1), nestZ - 1);
    sun.intensity = state.id === "2022" ? 1.34 : 2.14 - state.turn * .17;
    water.storm.value = state.id === "2022" ? 1 : .16 + state.turn * .24;
    resize();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(holder);
  document.addEventListener("visibilitychange", render);
  motion.addEventListener("change", render);
  return { update };
}

export function createBeach(canvas) {
  const holder = canvas.parentElement;
  const spare = document.createElement("canvas");
  spare.setAttribute("aria-hidden", "true");
  canvas.before(spare);
  canvas.style.visibility = "hidden";
  const fallback = drawingFallback(spare, holder);
  let engine = fallback;
  let state;
  const resize = new ResizeObserver(() => {
    if (engine === fallback) fallback.draw();
  });
  resize.observe(holder);
  import("./vendor/three.module.min.js").then(T => {
    if (!state) return;
    const active = scene3D(T, canvas, holder);
    active.update(state);
    engine = active;
    spare.remove();
    resize.disconnect();
    canvas.style.visibility = "visible";
    holder.dataset.renderer = "three";
  }).catch(error => {
    holder.dataset.renderer = "canvas";
    console.info("Beach map is using the 2D renderer.", error.message);
  });
  return {
    update(next) {
      state = next;
      engine.update(next);
    },
  };
}
