/* Original movement loops. Coordinates are in metres, with Y up. Motion
   indices refer to the fixed list in render-demos.cjs. t spans one full rep. */
const T = THREE;
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const off = (p, x, y, z = 0) => p.clone().add(v(x, y, z));
const rad = Math.PI / 180,
  sh = Math.sin,
  ch = Math.cos;
const ray = (p, l, deg, z = 0) => off(p, l * sh(deg * rad), l * ch(deg * rad), z);
const mix = (a, b, t) => a + (b - a) * t;
const lerp = (a, b, t) => a.clone().lerp(b, t);
// Two-link joint. Project the bend hint perpendicular to the limb axis.
const ik = (a, b, hint, l = 0.44, r = l) => {
  let dir = b.clone().sub(a),
    d = dir.length();
  dir.normalize();
  let x = (l * l - r * r + d * d) / (2 * d || 1);
  x = Math.min(l, Math.max(-l, x));
  let n = hint.clone().addScaledVector(dir, -hint.dot(dir)).normalize();
  return a
    .clone()
    .addScaledVector(dir, x)
    .addScaledVector(n, Math.sqrt(Math.max(0, l * l - x * x)));
};
const scene = new T.Scene(),
  cam = new T.OrthographicCamera(-2, 2, 1.2, -1.2, 0.1, 100);
scene.background = new T.Color(0x182125);
scene.fog = new T.Fog(0x182125, 6.7, 12);
const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(576, 384);
renderer.outputColorSpace = T.SRGBColorSpace;
document.body.append(renderer.domElement);
const light = (color, str, pos) => {
  const l = new T.DirectionalLight(color, str);
  l.position.copy(pos);
  scene.add(l);
};
scene.add(new T.HemisphereLight(0xe7f7ff, 0x8599ac, 1.25));
light(0xfff8ef, 2.15, v(4, 6, 4));
light(0xb8dfff, 2.6, v(-3, 3, -4));
const skin = 0xb1c0c8,
  shirt = 0x99d434,
  ink = 0x1c2832,
  leg = 0x374756,
  lime = 0xc0f459,
  metal = 0x657882,
  plate = 0x263540,
  pad = 0x394b59;
const boxG = new T.BoxGeometry(),
  sphereG = new T.SphereGeometry(1, 24, 16),
  geos = new Map(),
  materials = new Map();
const up = v(0, 1, 0),
  geo = new T.Group();
scene.add(geo);
const mesh = (g, c, p, dim) => {
  if (!materials.has(c))
    materials.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.66, metalness: 0.08 }));
  let m = new T.Mesh(g, materials.get(c));
  m.position.copy(p);
  m.scale.copy(dim);
  geo.add(m);
  return m;
};
const ball = (p, r, c, y = r, z = r) => mesh(sphereG, c, p, v(r, y, z));
const box = (p, x, y, z, c, angle = 0) => {
  const m = mesh(boxG, c, p, v(x, y, z));
  m.rotation.z = angle * rad;
  return m;
};
const segment = (a, b, r, c, r2 = r, z = 1) => {
  const key = r2 / r;
  if (!geos.has(key)) geos.set(key, new T.CylinderGeometry(key, 1, 1, 24));
  const dir = b.clone().sub(a);
  const m = mesh(geos.get(key), c, lerp(a, b, 0.5), v(r, Math.max(0.001, dir.length()), r * z));
  m.quaternion.setFromUnitVectors(up, dir.normalize());
  return m;
};
function muscle(a, b, width, end, c, where = 0.4) {
  const mid = lerp(a, b, where);
  segment(a, mid, width * 0.82, c, width);
  segment(mid, b, width, c, end);
  ball(a, width * 0.81, c);
  ball(b, end, c);
}
function plateBar(p, len, r, dir = v(0, 0, 1)) {
  const at = (x) => p.clone().addScaledVector(dir, x);
  segment(at(-len), at(len), 0.021, skin);
  for (let s of [-1, 1]) {
    segment(at(s * (len - 0.16)), at(s * (len - 0.07)), r, plate);
    segment(at(s * (len - 0.09)), at(s * (len - 0.069)), r * 0.91, metal);
    segment(at(s * (len - 0.068)), at(s * (len - 0.066)), r * 0.8, ink);
    segment(at(s * (len - 0.065)), at(s * (len - 0.055)), r * 0.38, lime);
  }
}
const bench = (x, y, len = 0.95, w = 0.36, a = 0) => {
  box(v(x, y, 0), len, 0.085, w, pad, a);
  for (let dir of [-1, 1]) {
    let X = x + dir * len * 0.34 * ch(a * rad),
      Y = y + dir * len * 0.34 * sh(a * rad);
    box(v(X, Y / 2), 0.055, Y, 0.065, metal);
    box(v(X, 0.022), 0.08, 0.044, 0.46, metal);
  }
};
const post = (x, y, z = 0) => {
  box(v(x, y / 2, z), 0.054, y, 0.065, metal);
  box(v(x, 0.025, z), 0.22, 0.05, 0.48, metal);
};
const grid = new T.GridHelper(12, 24, 0x46565d, 0x2c393e);
grid.position.y = -0.012;
scene.add(grid);
const shadow = document.createElement('canvas');
shadow.width = 128;
shadow.height = 128;
const ctx = shadow.getContext('2d'),
  gr = ctx.createRadialGradient(64, 64, 1, 64, 64, 63);
gr.addColorStop(0, '#010506d0');
gr.addColorStop(1, '#01050600');
ctx.fillStyle = gr;
ctx.fillRect(0, 0, 128, 128);
const plane = new T.Mesh(
  new T.PlaneGeometry(2.2, 1.3),
  new T.MeshBasicMaterial({ map: new T.CanvasTexture(shadow), transparent: true }),
);
plane.rotation.x = -Math.PI / 2;
scene.add(plane);
const smooth = (t) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
};
const phase = (t, a, b) => smooth((t - a) / (b - a));
// Keep the camera, floor, lighting, geometry and materials between frames.
function pose(i, t) {
  geo.clear();
  const is = (...j) => j.includes(i);
  const pct = phase(t, 0.04, 0.44) - phase(t, 0.54, 0.97);
  let q = pct,
    ang = 0,
    hip = v(0, 0.96),
    target = v(0, 1),
    height = 2.23,
    az = 27,
    el = 8;
  const sit = () => {
    hip = v(0, 0.54);
    bench(-0.012, 0.416, 0.47);
  };
  const sitting = is(4, 6, 8, 9, 12, 19, 20, 21, 27, 28, 30, 34, 38, 39, 42, 54, 59, 64, 65, 68, 72);
  if (sitting) sit();
  if (is(0, 1, 2, 3, 15, 17, 18)) {
    const angle = is(1, 2, 18) ? 32 : 0;
    ang = -90 + angle;
    hip = v(0, 0.55);
    bench(0.095, 0.41, 0.46);
    bench(-0.44, 0.413 + 0.43 * sh(angle * rad), 0.92, 0.37, -angle);
    target = v(-0.16, angle ? 0.9 : 0.76);
    height = angle ? 2.09 : 1.92;
    az = 25;
    el = 14;
  }
  if (sitting) {
    target = v(0.05, 0.85);
    height = 1.94;
    az = 35;
    el = 10;
  }
  if (is(4, 6, 8, 9, 19, 20, 21, 34, 72)) {
    ang = is(34) ? -28 : -6;
    box(v(-0.175, 0.779), 0.08, 0.76, 0.34, pad, -ang);
  }
  if (is(7, 8, 9, 19, 20, 23, 14)) {
    height = sitting ? 2.28 : 2.59;
    target.y = sitting ? 1.06 : 1.21;
    az = 44;
  }
  if (is(10, 11, 21, 12, 22, 5, 6, 64, 65, 77)) az = 66;
  if (is(13, 14, 16, 23, 33, 35, 36, 41, 42)) az = 19;
  if (is(14)) ang = 18;
  if (i === 16) {
    hip = v(0, 1.08 - 0.207 * q);
    ang = 8 + 13 * q;
    for (let s of [-1, 1]) {
      post(-0.32, 1.02, 0.28 * s);
      segment(v(-0.32, 1.02, 0.28 * s), v(0.35, 1.02, 0.28 * s), 0.034, metal);
    }
  }
  if (is(24, 25, 26)) {
    hip = v(-0.035 * q, 1.045 + 0.425 * q);
    ang = -7 * q;
    target = v(0, 1.25);
    height = 2.7;
    az = 38;
    segment(v(0, 2.207, -0.75), v(0, 2.207, 0.75), 0.029, metal);
    if (i === 25) {
      box(v(-0.075, hip.y - 0.56), 0.4, 0.08, 0.49, pad);
      post(-0.1, hip.y - 0.59);
    }
  }
  if (is(27, 38)) {
    ang = -5 - 8 * q;
    target = v(0, 1.05);
    height = 2.25;
    post(0.71, 2.04);
    box(v(0.4, 2.04), 0.68, 0.04, 0.06, metal);
    box(v(0.24, 0.65), 0.17, 0.11, 0.47, pad);
  }
  if (i === 29 || i === 40 || i === 31) {
    hip = v(-0.17, 0.868);
    ang = i === 31 ? 71 : 53;
    az = 22;
    if (i === 31) bench(0.155, 0.46, 1, 0.33);
    if (i === 40) target.x = 0.15;
  }
  if (is(28, 39)) {
    ang = i === 28 ? 15 : 4;
    box(v(i === 28 ? 0.239 : 0.17, 0.924), 0.084, 0.35, 0.261, pad, -ang);
    az = 17;
  }
  if (i === 5) az = 56;
  if (i === 30) {
    box(v(0.906, 0.22), 0.049, 0.388, 0.542, metal, -20);
    hip.y = 0.39;
    ang = 2 - 5 * q;
    bench(0.1, 0.263, 0.86);
    target = v(0.26, 0.72);
    height = 1.77;
    az = 16;
  }
  if (i === 32) ang = -7;
  if (i === 37) hip.y += q * 0.03;
  if (i === 12) box(v(0.162, 0.934), 0.091, 0.409, 0.27, pad);
  if (i === 42) box(v(0.315, 0.84), 0.5, 0.105, 0.62, pad, -42);
  if (is(43, 44, 45, 46, 50)) {
    let depth = i === 46 ? 0.33 : 0.4;
    hip = v(-q * (i === 44 ? 0.17 : 0.235), 0.96 - depth * q);
    ang = 3 + q * (i === 43 ? 28 : 23);
    az = 24;
    if (i === 45) hip.x = 0.017 - 0.539 * sh(ang * rad) + 0.071 * ch(ang * rad);
    if (i === 46) {
      ang = -25;
      hip.x = -0.295 + 0.21 * q;
      box(off(hip, -0.23, 0.255), 0.07, 0.84, 0.56, pad, 25);
      for (let s of [-1, 1]) segment(v(-0.11, 0.25, 0.35 * s), v(-0.89, 1.92, 0.35 * s), 0.038, metal);
    }
  }
  if (is(47, 53, 69)) {
    ang = -47;
    hip = v(-0.28, 0.405);
    bench(-0.59, 0.527, 0.82, 0.42, -42);
    bench(-0.16, 0.29, 0.42);
    target = v(-0.015, 0.72);
    height = 1.75;
    az = 12;
    for (let s of [-1, 1]) segment(v(0.02, 0.25, s * 0.39), v(1.01, 1.24, s * 0.39), 0.022, metal);
  }
  if (is(48, 49, 51)) {
    const stride =
      i === 49
        ? -0.357 + 0.35 * phase(t, 0.05, 0.315) + 0.36 * phase(t, 0.66, 0.94)
        : i === 51
          ? -0.11 * q
          : 0;
    hip = v(stride, 0.956 - 0.366 * q);
    ang = 7 + q * 11;
    az = 18;
    if (i === 48) bench(-0.6, 0.351, 0.31);
  }
  if (i === 52) {
    hip = v(-0.24 + 0.488 * q, 0.955 + 0.27 * q);
    ang = 8 + sh(q * Math.PI) * 11;
    target = v(0.09, 1.08);
    height = 2.44;
    az = 16;
  }
  if (is(52, 78)) {
    const x = i === 52 ? 0.33 : 0.38,
      h = i === 52 ? 0.27 : 0.25;
    box(v(x, h * 0.5), 0.57, h, 0.78, pad);
    box(v(x, h - 0.012), 0.574, 0.024, 0.786, lime);
    box(v(x, h * 0.53, 0.393), 0.16, 0.026, 0.01, metal);
  }
  if (is(55, 56, 57, 58, 63)) {
    let dead = is(57, 58);
    hip = v(-(dead ? 0.215 : 0.267) * q, 0.96 - (dead ? 0.429 : 0.118) * q);
    ang = 3 + q * (dead ? 49 : 60);
    az = 12;
  }
  if (i === 60) {
    hip = v(0, 0.68);
    ang = 91;
    bench(0.06, 0.528, 1.6);
    target = v(0, 0.675);
    height = 1.7;
    az = 18;
  }
  if (is(61, 62)) {
    let a = 0.54 * q;
    hip = v(-0.05 + 0.033 * q, 0.319 + 0.255 * q);
    ang = -63 - 27 * q;
    bench(-0.68, 0.41, 0.38, 0.82);
    target = v(-0.02, 0.555);
    height = 1.54;
    az = 16;
    el = 15;
  }
  if (i === 66) {
    hip = v(0.017, 0.764);
    ang = 46 + 57 * q;
    box(v(-0.132, 0.55), 0.235, 0.28, 0.59, pad, -46);
    box(v(-0.52, 0.05), 0.4, 0.09, 0.72, metal);
    target = v(0, 0.82);
    height = 1.92;
    az = 17;
  }
  if (i === 62) box(off(hip, 0.03, 0.155), 0.18, 0.093, 0.569, pad);
  if (i === 67 || i === 68) {
    hip.y += i === 67 ? 0.082 * q : 0;
    if (i === 68) box(v(0.4, 0.678 + 0.083 * q), 0.27, 0.09, 0.54, metal);
  }
  if (is(70, 75)) {
    hip.y = 1.027;
    target = v(0, 1.171);
    height = 2.58;
    az = 14;
    if (i === 70) segment(v(0, 2.213, -0.64), v(0, 2.213, 0.64), 0.025, metal);
    else {
      for (let s of [-1, 1]) {
        box(v(0.12, 1.211, s * 0.275), 0.44, 0.08, 0.145, pad);
        post(-0.074, 1.23, s * 0.275);
        segment(v(0.31, 1.24, s * 0.275), v(0.31, 1.43, s * 0.275), 0.031, metal);
      }
      box(v(-0.13, 1.3), 0.07, 0.65, 0.36, pad);
    }
  }
  if (i === 71) {
    hip = v(0.01, 0.547);
    ang = 17 + q * 49;
    target = v(0, 0.77);
    height = 1.78;
    az = 23;
    post(1.08, 1.8);
  }
  if (i === 72) {
    ang = 1 + q * 37;
    az = 20;
  }
  if (i === 73) {
    hip = v(0.117 + 0.368 * q, 0.5 - 0.279 * q);
    ang = 55 + q * 21;
    target = v(0.57, 0.497);
    height = 1.64;
    az = 14;
  }
  if (i === 74) {
    hip = v(0, 0.322 + 0.009 * q);
    ang = 82;
    target = v(-0.035, 0.343);
    height = 1.38;
    az = 20;
    el = 15;
  }
  if (i === 76) {
    hip = v(0, 0.632);
    ang = -106 + 37 * q;
    bench(-0.22, 0.436, 1.63, 0.44, 16);
    target = v(-0.09, 0.604);
    height = 1.55;
    az = 12;
  }
  let lift = 0,
    dx = 0,
    bend = 0,
    swing = 0;
  if (is(78, 79)) {
    let dur = 0.24,
      fly = Math.min(1, Math.max(0, (t - 0.31) / dur));
    const dy = i === 78 ? 0.25 : 0;
    const step = i === 78 ? phase(t, 0.79, 0.97) : 0;
    dx = -0.32 + (i === 78 ? 0.69 : 1.05) * fly - 0.69 * step;
    lift = 1.39 * fly * (1 - fly) + dy * fly - dy * step;
    bend =
      phase(t, 0.025, 0.203) - phase(t, 0.2, 0.32) + 0.8 * (phase(t, 0.38, 0.56) - phase(t, 0.59, 0.745));
    swing = -48 * phase(t, 0.02, 0.21) + 148 * phase(t, 0.21, 0.35) - 100 * phase(t, 0.57, 0.79);
    ang = 2 + 32 * bend;
    hip = v(dx - 0.145 * bend, 0.96 + lift - 0.24 * bend);
    az = 12;
    target = v(0.05, 1.14);
    height = 2.59;
    el = 6;
  }
  if (i === 80) {
    q = phase(t, 0.17, 0.47);
    hip = v(-0.18 * q, 0.96 - 0.265 * q);
    ang = 6 + 48 * q;
    target.y = 1.15;
    height = 2.63;
    az = 20;
  }
  const shoulder = ray(hip, 0.539, ang),
    neck = ray(hip, 0.628, ang),
    head = ray(neck, 0.134, ang * 0.87);
  const along = (n, front = 0, z = 0) => off(ray(ray(hip, n, ang), front, ang + 90), 0, 0, z);
  const chest = along(0.395);
  // Tapered torso, pelvis, shoulder girdle and neck
  segment(hip, along(0.185), 0.135, leg, 0.112, 1.2);
  ball(hip, 0.131, leg, 0.126, 0.175);
  segment(along(0.105), along(0.5), 0.107, shirt, 0.158, 1.37);
  ball(shoulder, 0.117, shirt, 0.083, 0.221);
  segment(along(0.132), along(0.159), 0.118, ink, 0.119, 1.33);
  segment(along(0.51), neck, 0.073, skin, 0.065);
  const h = ball(head, 0.108, skin, 0.14, 0.096);
  h.rotation.z = -ang * rad;
  const eye = ray(head, 0.063, ang * 0.87 + 86);
  ball(eye, 0.059, ink, 0.04, 0.091).rotation.z = -ang * rad;
  let hands = [];
  for (let s of [-1, 1]) {
    let H = off(hip, 0, 0, 0.106 * s),
      foot = v(0, 0.089, 0.138 * s),
      knee = null,
      tilt = 0;
    if (sitting || is(0, 1, 2, 3, 15, 17, 18)) {
      foot.x = 0.48;
      knee = off(H, 0.43, 0.01, 0.032 * s);
    }
    if (i === 30) {
      foot = v(0.804, 0.26, 0.135 * s);
      knee = ik(H, foot, v(0, 1, 0));
      tilt = 70;
    }
    if (is(16, 24, 25, 26)) {
      knee = ray(H, 0.436, 185);
      foot = ray(knee, 0.426, i === 25 ? 267 : i === 16 ? 254 : 207);
      tilt = -26;
    }
    if (i === 31) {
      if (s === -1) {
        knee = v(-0.15, 0.559, -0.107);
        foot = v(-0.55, 0.558, -0.117);
        tilt = -66;
      } else foot = v(-0.31, 0.09, 0.33);
    }
    if (is(46, 43, 44, 45, 50)) foot.x = i === 46 ? 0.266 : 0;
    if (is(47, 53, 69)) {
      let len = i === 69 ? 0.79 + 0.07 * q : 0.854 - 0.257 * q;
      foot = ray(H, len, 49);
      knee = ik(H, foot, v(-1, 1, 0));
      tilt = i === 69 ? 51 - 29 * q : 46;
      if (i === 53 && s === -1) {
        knee = ray(H, 0.43, 67);
        foot = ray(knee, 0.38, 160);
        tilt = 0;
      }
      if (s === 1) {
        box(v(foot.x + 0.105, foot.y + 0.065), 0.088, 0.58, 0.654, pad, 45);
        box(v(foot.x + 0.067, foot.y + 0.034), 0.012, 0.515, 0.591, metal, 45);
      }
    }
    if (is(48, 49, 51)) {
      let stride = i === 48 ? 1 : phase(q, 0, 0.56);
      foot.x =
        s === 1 ? 0.334 * (i === 51 ? 0 : stride) : -(i === 48 ? 0.592 : i === 51 ? 0.708 : 0.376) * stride;
      if (i === 51) {
        if (s === 1) foot.x = 0.048;
        else foot.y += 0.069 * sh(stride * Math.PI);
      }
      if (i === 49) {
        let a = s === 1 ? phase(t, 0.032, 0.286) : phase(t, 0.672, 0.944);
        foot.x = -0.357 + 0.71 * a;
        foot.y = 0.089 + 0.126 * sh(a * Math.PI);
      }
      if (s === -1) {
        if (i === 48) foot.y = 0.478;
        else foot.y += 0.109 * stride;
        tilt = -38 * stride;
      }
      knee = ik(H, foot, v(1, 0.24, 0));
    }
    if (i === 52) {
      foot.x = s === 1 ? 0.252 : -0.29 + 0.645 * q;
      foot.y += s === 1 ? 0.27 : 0.27 * q + 0.117 * sh(Math.PI * q);
      knee = ik(H, foot, v(1, 0.4, 0));
    }
    if (is(54, 59)) {
      knee = off(H, 0.42, 0.006);
      let a = i === 54 ? 176 - 81 * q : 99 + 89 * q;
      foot = ray(knee, 0.435, a);
      tilt = 180 - a;
      segment(
        off(foot, i === 54 ? 0.048 : -0.055, 0.055, -0.118),
        off(foot, i === 54 ? 0.048 : -0.055, 0.055, 0.118),
        0.062,
        metal,
      );
    }
    if (i === 5) foot.x = 0.172 * s;
    if (i === 60) {
      knee = off(H, -0.43, -0.026);
      foot = ray(knee, 0.433, 267 + 99 * q);
      tilt = -95 - 90 * q;
      segment(off(foot, 0.075, 0.019, -0.116), off(foot, 0.075, 0.019, 0.116), 0.055, metal);
    }
    if (is(61, 62)) {
      foot.x = 0.424;
      knee = ik(H, foot, v(0.4, 1, 0));
    }
    if (is(64, 65)) {
      const b = (i === 64 ? q : 1 - q) * 0.92 + 0.09;
      knee = off(H, 0.425 * ch(b), 0, 0.425 * sh(b) * s);
      foot = off(knee, 0, -0.443);
      ball(off(knee, 0, 0, (i === 64 ? 0.113 : -0.085) * s), 0.054, pad, 0.137, 0.054);
    }
    if (i === 66) foot = v(-0.522, 0.154, 0.12 * s);
    if (i === 67 || i === 68) {
      foot.y += 0.072 * q;
      tilt = -27 * q;
      if (i === 68) knee.y += 0.076 * q;
    }
    if (is(70, 75)) {
      knee = ray(H, 0.435, 180 - 95 * q);
      foot = ray(knee, 0.432, i === 75 ? 180 : 182 - 87 * q);
      tilt = i === 75 ? 0 : 84 * q;
    }
    if (is(71, 73)) {
      knee = v(0.113, 0.09, 0.118 * s);
      foot = v(-0.317, 0.072, 0.118 * s);
      tilt = -90;
    }
    if (i === 74) {
      knee = ray(H, 0.433, 261);
      foot = v(-0.847, 0.15, 0.125 * s);
      tilt = -68;
    }
    if (i === 76) {
      knee = off(H, 0.346, 0.252);
      foot = v(0.61, 0.677, 0.13 * s);
      tilt = 44;
    }
    if (is(78, 79)) {
      foot.x = dx;
      foot.y += lift;
      let cross = phase(t, 0.31, 0.59) - phase(t, 0.59, 0.62);
      if (i === 78 && t > 0.785) {
        const a = s === 1 ? phase(t, 0.785, 0.91) : phase(t, 0.901, 1);
        foot.x = 0.37 - 0.69 * a;
        foot.y = 0.339 - 0.25 * phase(a, 0.67, 1) + 0.08 * sh(Math.PI * a);
      }
      if (i === 78 && t > 0.33 && t < 0.59) {
        foot.y += 0.085 * sh(((t - 0.33) / 0.26) * Math.PI);
      }
      knee = ik(H, foot, v(1, 0.1, 0));
      tilt = -12 * sh(Math.PI * Math.min(1, Math.max(0, (t - 0.31) / 0.28)));
    }
    if (!knee) knee = ik(H, foot, v(1, 0.16, 0));
    muscle(H, knee, 0.101, 0.063, leg, 0.37);
    segment(H, lerp(H, knee, 0.34), 0.098, ink, 0.104);
    muscle(knee, foot, 0.071, 0.04, skin, 0.34);
    const shoe = ray(foot, 0.055, 90 - tilt);
    shoe.y -= 0.031;
    ball(shoe, 0.141, ink, 0.056, 0.067).rotation.z = tilt * rad;
    box(ray(shoe, 0.042, 180 - tilt), 0.248, 0.024, 0.126, lime, tilt);
    let S = off(shoulder, 0, i === 37 ? 0.067 * q : 0, 0.202 * s),
      E = null,
      W = null;
    let hint = v(-1, -1, 0.45 * s),
      kind = '',
      cord = null;
    if (is(0, 1, 2, 3, 4, 17, 18)) {
      let dist = 0.224 + 0.397 * q;
      W = off(ray(S, dist, i === 4 ? 90 : 0), 0, 0, (is(2, 3, 4) ? 0.103 - 0.094 * q : 0.105) * s);
      if (i !== 4) W.x += 0.084 * (is(17, 18) ? 1 : 1 - q);
      hint = i === 4 ? v(-0.8, -1, 0.86 * s) : v(0.8, -1, 0.94 * s);
      kind = i === 4 ? 'machine' : is(2, 3) ? 'db' : 'bar';
    }
    if (is(5, 6, 12, 22)) {
      const rear = is(12, 22);
      let a = (rear ? q : 1 - q) * 1.43 - 0.219;
      E = off(S, 0.322 * ch(a + 0.15), -0.036, 0.322 * sh(a + 0.15) * s);
      W = off(E, 0.3 * ch(a - 0.175), -0.038, 0.3 * sh(a - 0.175) * s);
      kind = is(5, 22) ? 'cable' : 'machine';
      cord = v(rear ? 1.2 : -0.68, S.y - 0.07, (rear ? -0.42 : 1.07) * s);
    }
    if (is(7, 8, 9, 19, 20)) {
      W = off(
        S,
        i === 19 ? 0.163 : 0.199 - 0.193 * phase(q, 0.43, 1),
        0.056 + 0.55 * q,
        (0.08 - 0.047 * q) * s,
      );
      hint = v(0.5, -1, 0.8 * s);
      if (i === 20) W.z = (0.125 + 0.11 * q) * s;
      kind = is(7, 19) ? 'bar' : i === 9 ? 'machine' : 'db';
    }
    if (is(10, 11, 21)) {
      const a = 0.15 + q * 1.375;
      E = off(S, 0.07, -0.318 * ch(a), s * 0.318 * sh(a));
      W = off(E, 0.128, -0.266 * ch(a), s * 0.266 * sh(a));
      kind = i === 10 ? 'db' : i === 11 ? 'cable' : 'machine';
      cord = v(0.24, 0.113, -s * 0.55);
      if (i === 11 && s < 0) {
        E = off(S, 0, -0.33, -0.052);
        W = off(E, 0.027, -0.291, -0.04);
        kind = '';
      }
    }
    if (i === 13) {
      E = off(S, 0.01, -0.32);
      W = ray(E, 0.301, 70 + 103 * q);
      W.z = 0.13 * s;
      kind = 'cable';
      cord = v(0.478, 2.02);
    }
    if (is(14, 23, 15)) {
      const a = i === 15 ? -7 : i === 14 ? 29 : 2;
      E = ray(S, 0.32, a);
      E.z = 0.152 * s;
      W = ray(E, 0.299, a - (i === 15 ? 93 : 119) + (i === 15 ? 91 : 117) * q);
      W.z = s * (i === 23 ? 0.062 : 0.15);
      kind = i === 15 ? 'bar' : i === 14 ? 'cable' : 'shared';
      cord = v(-0.92, 0.685);
    }
    if (i === 16) {
      W = v(0.022, 1.07, 0.28 * s);
      hint = v(-1, 0, 0.27 * s);
    }
    if (is(24, 25, 26, 70)) {
      W = v(0, i === 70 ? 2.213 : 2.207, (i === 26 ? 0.205 : 0.325) * s);
      hint = v(-0.22, -1, s * 0.76);
    }
    if (is(27, 38)) {
      W = off(S, 0.15, 0.599 - 0.572 * q, (i === 27 ? 0.19 : -0.063) * s);
      hint = v(-0.55, -1, 0.9 * s);
      kind = 'pulldown';
    }
    if (is(28, 29, 30, 31, 39, 40)) {
      const angle = is(29, 31, 40) ? 170 : 114;
      W = ray(S, 0.62 - 0.41 * q, angle);
      W.x += is(29, 31, 40) ? -0.12 * q : 0;
      if (!is(29, 31, 40)) {
        W.y -= 0.13 * q;
        W.z += s * 0.054;
      }
      hint = v(-1, -0.46, 0.23 * s);
      kind = i === 29 ? 'bar' : i === 31 ? 'db' : i === 30 ? 'cable' : i === 40 ? 'tbar' : 'machine';
      if (i === 31 && s < 0) {
        W = v(0.571, 0.548, -0.098);
        kind = '';
      }
      cord = v(1.235, 0.486);
    }
    if (i === 32) {
      W = off(S, 0.6 - 0.491 * q, 0.12 * q, 0.09 * s * q);
      hint = v(0, 0.19, s);
      cord = v(1.28, 1.701);
      kind = 'cable';
    }
    if (is(33, 34, 35, 36, 41, 42)) {
      E = ray(S, 0.328, i === 42 ? 141 : 177);
      W = ray(E, 0.302, (i === 42 ? 137 : 171) - 122 * q);
      if (i === 42) W.x += 0.04;
      kind = i === 33 ? 'bar' : i === 36 ? 'cable' : i === 42 ? 'machine' : 'db';
      cord = v(0.535, 0.075);
    }
    if (i === 37) {
      E = ray(S, 0.33, 183);
      W = ray(E, 0.3, 176);
      W.z += 0.064 * s;
      kind = 'db';
    }
    if (is(43, 44, 45, 46, 50)) {
      W = along(0.541, i === 44 ? 0.127 : i === 50 ? 0.18 : -0.071, (i === 50 ? 0.084 : 0.289) * s);
      hint = i === 44 ? v(1, 0.38, 0.28 * s) : v(-0.25, -0.47, 0.25 * s);
      if (i === 44) E = off(S, 0.309, 0.026, 0.085 * s);
      kind = i === 50 ? 'shared' : i === 46 ? '' : 'bar';
    }
    if (is(55, 56, 57, 58)) {
      W = off(S, 0.068, -0.617, 0.064 * s);
      W.x = 0.111 + 0.062 * q;
      if (is(57, 58)) W.y -= 0.064 * q;
      kind = i === 56 ? 'db' : i === 58 ? 'trap' : 'bar';
    }
    if (i === 63) {
      W = off(hip, 0.16, -0.132, 0.051 * s);
      cord = v(-1.28, 0.12);
      kind = 'cable';
    }
    if (is(61, 62)) {
      W = off(hip, 0, 0.137, 0.288 * s);
      hint = v(-0.17, 1, 0.77 * s);
      kind = i === 61 ? 'bar' : 'machine';
    }
    if (i === 67) {
      box(off(S, 0, 0.117), 0.34, 0.079, 0.18, pad);
      W = off(S, 0.133, 0.041, 0.068 * s);
      hint = v(-0.1, -1, 0.17 * s);
    }
    if (i === 71) {
      W = off(neck, 0.073, -0.011, -0.098 * s);
      cord = v(0.69, 1.81);
      kind = 'cable';
    }
    if (i === 60) {
      W = off(S, 0.25, -0.361, 0.066 * s);
      hint = v(-1, -0.3, 0.42 * s);
    }
    if (i === 72 || i === 66 || i === 76) {
      W = along(0.439, 0.14, -0.107 * s);
      hint = v(0.66, -1, 0.4 * s);
    }
    if (i === 73) {
      const dy = S.y - 0.135;
      W = v(S.x + Math.sqrt(Math.max(0, 0.635 * 0.635 - dy * dy)), 0.135, 0.146 * s);
      hint = v(-0.01, 1, 0.1 * s);
      if (s > 0) plateBar(v(W.x, W.y), 0.211, 0.124);
    }
    if (i === 74) {
      E = off(S, 0.01, -0.317);
      W = off(E, 0.295, 0);
      ball(E, 0.063, ink);
    }
    if (i === 75) {
      E = off(S, 0.053, -0.297, 0.072 * s);
      W = off(E, 0.265, 0.087);
    }
    if (i === 77) {
      W = off(S, 0.209 + 0.374 * q, -0.106, -0.17 * s);
      hint = v(-0.32, -1, 0.38 * s);
      kind = 'cable';
      cord = v(0.33, 1.371, -1.26);
    }
    if (is(78, 79)) {
      E = ray(S, 0.326, 180 - swing);
      W = ray(E, 0.294, 158 - swing);
    }
    if (i === 80) {
      W = off(S, 0.174 + 0.237 * q + 0.22 * sh(Math.PI * q), 0.567 - 0.966 * q, -0.049 * s);
      if (s > 0) {
        const drop = phase(t, 0.389, 0.51);
        ball(v(W.x + 0.06 * drop, mix(W.y, 0.156, drop)), 0.155, lime);
      }
    }
    if (!W) {
      W = off(S, 0.119, -0.57, 0.07 * s);
      hint = v(-1, -0.4, 0.2 * s);
    }
    if (!E) E = ik(S, W, hint, 0.326, 0.312);
    muscle(S, E, 0.076, 0.05, skin);
    muscle(E, W, 0.059, 0.032, skin, 0.32);
    ball(S, 0.092, shirt);
    segment(S, lerp(S, E, 0.355), 0.089, shirt, 0.079);
    segment(lerp(E, W, 0.78), lerp(E, W, 0.887), 0.044, ink, 0.041);
    ball(W, 0.061, ink, 0.063, 0.054);
    if (kind === 'db')
      plateBar(
        W,
        0.163,
        0.073,
        i === 35 || is(37, 56, 67, 31)
          ? v(1, 0, 0)
          : i === 20
            ? v(sh(q * Math.PI), 0, ch(q * Math.PI))
            : v(0, 0, 1),
      );
    if (kind === 'machine') {
      segment(off(W, 0, -0.09), off(W, 0, 0.09), 0.023, metal);
      const base = is(4, 9)
        ? v(-0.258, 1.71, 0.365 * s)
        : is(6, 12, 21)
          ? v(0.11, 1.72, 0.26 * s)
          : is(39, 28)
            ? v(0.689, 0.367, 0.335 * s)
            : null;
      if (base) {
        segment(off(W, 0, 0.09), base, 0.021, metal);
        ball(base, 0.046, pad);
        segment(base, v(base.x, 0.02, base.z), 0.022, pad);
      }
    }
    if (kind === 'cable') {
      segment(W, cord, 0.008, skin);
      ball(cord, 0.046, metal);
    }
    if (s > 0) {
      if (kind === 'bar') plateBar(v(W.x, W.y), 0.799, is(57, 61) ? 0.176 : 0.127);
      if (kind === 'pulldown') {
        if (i === 38) {
          segment(v(W.x, W.y, -0.14), v(W.x, W.y, 0.14), 0.024, metal);
          for (let j of [-1, 1])
            segment(v(W.x - 0.115, W.y, 0.14 * j), v(W.x + 0.115, W.y, 0.14 * j), 0.02, ink);
        } else segment(v(W.x, W.y, -0.51), v(W.x, W.y, 0.51), 0.024, metal);
        segment(v(W.x, W.y), v(0.142, 2.04), 0.008, skin);
      }
      if (kind === 'shared') plateBar(v(W.x, W.y), 0.201, 0.075);
      if (kind === 'trap') {
        for (let j of [-1, 1]) {
          segment(v(W.x - 0.214, W.y, 0.262 * j), v(W.x + 0.214, W.y, 0.262 * j), 0.022, metal);
          segment(v(W.x - 0.214 * j, W.y, 0.262), v(W.x - 0.214 * j, W.y, -0.262), 0.022, metal);
          segment(v(W.x, W.y, 0.279 * j), v(W.x, W.y, 0.522 * j), 0.158, plate);
        }
      }
      if (kind === 'tbar') {
        segment(v(-1.17, 0.08), off(W, 0.237, 0.018, -W.z), 0.031, metal);
        ball(off(W, 0.17, 0, -W.z), 0.142, plate);
      }
      if (is(17, 18, 19, 45)) for (const z of [-0.55, 0.55]) post(W.x, 2.16, z);
    }
  }
  cam.position.set(target.x + 7 * sh(az * rad), target.y + 7 * sh(el * rad), 7 * ch(az * rad));
  cam.lookAt(target);
  cam.left = -height * 0.75;
  cam.right = height * 0.75;
  cam.top = height * 0.5;
  cam.bottom = -height * 0.5;
  cam.updateProjectionMatrix();
  renderer.render(scene, cam);
}
