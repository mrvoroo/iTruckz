// مشهد العربة بالليل (three.js، من غير ملفات 3D خارجية). يتحمّل متأخر من truck-stage.tsx بس.
// الحركة كلها دالة في الوقت: frame(t) ترسم أي لحظة، ومنها طلعت الصورة الثابتة public/marketing/truck-night.webp
import {
  AdditiveBlending, BoxGeometry, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry,
  DirectionalLight, DoubleSide, ExtrudeGeometry, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PointLight, Scene, Shape, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TubeGeometry, Vector3, WebGLRenderer,
  type BufferGeometry, type Material, type Object3D, type Texture,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export const LOOP = 11; // ثانية
/** 0 = انطلب، 1 = يتجهز، 2 = تسلّم */
export const phaseAt = (t: number) => { const x = t % LOOP; return x < 3.6 ? 0 : x < 6.4 ? 1 : 2; };

const SKY = 0x0b84c6, CREAM = 0xfff6e4, SAFFRON = 0xfbb224, DARK = 0x0a1a26;
const CARS = [0xf4f7fa, 0xb4232c, 0xc3cbd2, 0x23303b];

const span = (t: number, a: number, b: number) => MathUtils.clamp((t - a) / (b - a), 0, 1);
const easeOut = (x: number) => 1 - (1 - x) ** 3;
const easeIn = (x: number) => x ** 3;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const bump = (x: number) => Math.sin(Math.PI * x);

export type TruckScene = { frame: (t: number) => void; resize: (w: number, h: number, dpr: number) => void; look: (x: number, y: number) => void; dispose: () => void };

export function createTruckScene(canvas: HTMLCanvasElement, font: string): TruckScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(27, 1.15, 1, 60);
  const target = new Vector3(0.05, 1.3, 0.5);

  const mat = (color: number, roughness = 0.6, extra: object = {}) => new MeshStandardMaterial({ color, roughness, ...extra });
  const M = {
    body: mat(SKY, 0.38), cream: mat(CREAM, 0.55), saffron: mat(SAFFRON, 0.5), dark: mat(DARK, 0.7), hub: mat(0xd7e2ea, 0.35, { metalness: 0.4 }),
    glass: mat(0x12384f, 0.12, { metalness: 0.3 }), inside: mat(0xffd48a, 0.9, { emissive: 0xffa734, emissiveIntensity: 0.5 }), wood: mat(0x9a6236, 0.8),
    lamp: mat(0xffe3a8, 0.4, { emissive: 0xffc860, emissiveIntensity: 2.4 }), tail: mat(0xff5548, 0.4, { emissive: 0xff2a1a, emissiveIntensity: 1.6 }),
    ground: mat(0x123a52, 0.95), rim: mat(0x0b2739, 0.9), line: mat(0xcfe3ef, 0.9), skin: mat(0xc98d5e, 0.7), leaf: mat(0x2c8f62, 0.8, { side: DoubleSide }), trunk: mat(0x7a5638, 0.95),
  };
  const add = (parent: Object3D, g: BufferGeometry, m: Material, x = 0, y = 0, z = 0, shadow = true) => {
    const o = new Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = shadow; parent.add(o); return o;
  };
  const rbox = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, r);
  const extrude = (s: Shape, depth: number, bevel = 0.05) => {
    const g = new ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 });
    g.translate(0, 0, -(depth - bevel * 2) / 2); return g;
  };

  // ---------- الأرض (قاعدة مجسّم) ----------
  const base = new Group(); scene.add(base);
  add(base, new CylinderGeometry(4.75, 4.75, 0.22, 72), M.ground, 0, -0.11, 0.6);
  add(base, new CylinderGeometry(4.75, 4.5, 0.32, 72), M.rim, 0, -0.38, 0.6);
  for (let i = -3; i <= 3; i++) add(base, new BoxGeometry(0.55, 0.012, 0.07), M.line, i * 1.02, 0.006, 3.72, false);

  // ---------- العربة ----------
  const truck = new Group(); scene.add(truck); truck.position.set(0.55, 0, -0.35);
  const W = 4.3, H = 2.2, D = 2, Y = 0.62; // الصندوق
  const wall = new Shape();
  wall.moveTo(-W / 2 + 0.1, 0); wall.lineTo(W / 2 - 0.1, 0); wall.quadraticCurveTo(W / 2, 0, W / 2, 0.1); wall.lineTo(W / 2, H - 0.16); wall.quadraticCurveTo(W / 2, H, W / 2 - 0.16, H);
  wall.lineTo(-W / 2 + 0.16, H); wall.quadraticCurveTo(-W / 2, H, -W / 2, H - 0.16); wall.lineTo(-W / 2, 0.1); wall.quadraticCurveTo(-W / 2, 0, -W / 2 + 0.1, 0);
  const hole = new Shape(); hole.moveTo(-1.45, 0.78); hole.lineTo(1.25, 0.78); hole.lineTo(1.25, 1.78); hole.lineTo(-1.45, 1.78); hole.closePath(); wall.holes.push(hole);
  add(truck, extrude(wall, 0.12, 0.03), M.body, 0, Y, D / 2);
  add(truck, rbox(W, H, 0.12), M.body, 0, Y + H / 2, -D / 2);
  add(truck, rbox(0.12, H, D), M.body, W / 2 - 0.06, Y + H / 2, 0);
  add(truck, rbox(0.12, H, D), M.body, -W / 2 + 0.06, Y + H / 2, 0);
  add(truck, rbox(W + 0.16, 0.16, D + 0.3, 0.07), M.cream, 0, Y + H + 0.02, 0);
  add(truck, rbox(W, 0.2, D, 0.05), M.dark, 0, Y - 0.04, 0);
  add(truck, rbox(W + 0.02, 0.3, 0.05, 0.02), M.cream, 0, Y + 0.3, D / 2 + 0.07); // خط أبيض تحت
  // جوه الشباك
  add(truck, new PlaneGeometry(W - 0.3, H - 0.3), M.inside, 0, Y + H / 2, -0.45, false);
  add(truck, new BoxGeometry(2.7, 0.05, 0.3), M.wood, -0.1, Y + 1.24, -0.28, false);
  for (let i = 0; i < 7; i++) add(truck, new CylinderGeometry(0.07, 0.05, 0.17, 12), i % 3 ? M.cream : M.saffron, -1.2 + i * 0.33, Y + 1.36, -0.24, false);
  add(truck, rbox(3, 0.09, 0.46, 0.03), M.wood, -0.1, Y + 0.76, D / 2 + 0.2); // الرف
  const cook = new Group(); cook.scale.setScalar(0.92); cook.position.set(0.55, Y + 0.5, 0.45); truck.add(cook);
  add(cook, new CapsuleGeometry(0.24, 0.35, 6, 16), M.cream, 0, 0.15, 0, false);
  add(cook, rbox(0.34, 0.42, 0.06, 0.03), M.body, 0, 0.12, 0.22, false);
  add(cook, new SphereGeometry(0.19, 20, 16), M.skin, 0, 0.62, 0, false);
  add(cook, new CylinderGeometry(0.2, 0.19, 0.13, 20), M.saffron, 0, 0.77, 0, false);
  add(cook, rbox(0.3, 0.035, 0.2, 0.015), M.saffron, 0, 0.72, 0.17, false);
  // المظلة
  const awning = new Group(); awning.position.set(-0.1, Y + 2.04, D / 2 + 0.06); awning.rotation.x = 0.3; truck.add(awning);
  const N = 9, sw = 3.24 / N;
  for (let i = 0; i < N; i++) {
    const m = i % 2 ? M.cream : M.saffron, x = -1.62 + sw * (i + 0.5);
    add(awning, new BoxGeometry(sw, 0.045, 0.95), m, x, 0, 0.475);
    const s = add(awning, new CylinderGeometry(sw / 2, sw / 2, 0.045, 20, 1, false, 0, Math.PI), m, x, -0.02, 0.945);
    s.rotation.set(Math.PI / 2, Math.PI / 2, 0, "YXZ"); s.rotation.set(0, 0, 0); s.rotation.y = -Math.PI / 2;
  }
  // الكابينة (على الشمال، قدّام)
  const cab = new Shape();
  cab.moveTo(0, 0); cab.lineTo(-1.25, 0); cab.quadraticCurveTo(-1.42, 0, -1.42, 0.2); cab.lineTo(-1.4, 0.72); cab.quadraticCurveTo(-1.38, 0.86, -1.22, 0.9); cab.lineTo(-0.78, 1.66); cab.quadraticCurveTo(-0.72, 1.76, -0.58, 1.76); cab.lineTo(0, 1.76); cab.closePath();
  add(truck, extrude(cab, 1.86, 0.06), M.body, -W / 2 + 0.02, Y - 0.06, 0);
  const pane = new Shape(); pane.moveTo(-0.12, 0.92); pane.lineTo(-1.02, 0.92); pane.lineTo(-0.68, 1.56); pane.lineTo(-0.12, 1.56); pane.closePath();
  add(truck, extrude(pane, 1.9, 0.02), M.glass, -W / 2 + 0.02, Y - 0.06, 0);
  const shield = add(truck, rbox(0.05, 0.74, 1.5, 0.02), M.glass, -W / 2 - 1.01, Y + 1.24, 0); shield.rotation.z = -0.525;
  add(truck, rbox(0.14, 0.2, 1.94, 0.05), M.cream, -W / 2 - 1.42, Y + 0.02, 0);
  for (const z of [-0.62, 0.62]) add(truck, new SphereGeometry(0.13, 16, 12), M.lamp, -W / 2 - 1.36, Y + 0.42, z, false);
  const wheel = (parent: Object3D, r: number, x: number, z: number) => {
    const w = new Group(); w.position.set(x, r, z); parent.add(w);
    const tyre = add(w, new CylinderGeometry(r, r, 0.26, 28), M.dark); tyre.rotation.x = Math.PI / 2;
    const hub = add(w, new CylinderGeometry(r * 0.55, r * 0.55, 0.28, 6), M.hub); hub.rotation.x = Math.PI / 2; return w;
  };
  for (const z of [-0.86, 0.92]) { wheel(truck, 0.44, 1.25, z); wheel(truck, 0.44, -2.72, z); }
  // مدخنة المطبخ
  add(truck, new CylinderGeometry(0.17, 0.17, 0.42, 20), M.hub, 1.35, Y + H + 0.28, -0.3);
  add(truck, new CylinderGeometry(0.27, 0.27, 0.07, 20), M.hub, 1.35, Y + H + 0.52, -0.3);

  // ---------- حبال النور ----------
  const glowTex = radial();
  const halos: Sprite[] = [];
  const string = (a: Vector3, b: Vector3, sag: number, n: number) => {
    const mid = a.clone().lerp(b, 0.5); mid.y -= sag;
    const curve = new CatmullRomCurve3([a, mid, b]);
    add(scene, new TubeGeometry(curve, 24, 0.012, 5), M.dark, 0, 0, 0, false);
    for (let i = 1; i < n; i++) {
      const p = curve.getPoint(i / n); p.y -= 0.09;
      add(scene, new SphereGeometry(0.065, 12, 10), M.lamp, p.x, p.y, p.z, false);
      const h = new Sprite(new SpriteMaterial({ map: glowTex, color: 0xffb846, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.55 }));
      h.position.copy(p); h.scale.setScalar(0.62); scene.add(h); halos.push(h);
    }
  };
  const poleL = new Vector3(-3.7, 3.3, 1.7), poleR = new Vector3(4.1, 3.3, 1.7), roofL = new Vector3(-1.55, 3.0, 0.7), roofR = new Vector3(2.65, 3.0, 0.7);
  for (const p of [poleL, poleR]) { add(scene, new CylinderGeometry(0.035, 0.045, p.y, 10), M.dark, p.x, p.y / 2, p.z); add(scene, new CylinderGeometry(0.2, 0.24, 0.1, 20), M.rim, p.x, 0.05, p.z); }
  string(poleL, roofL, 0.35, 6); string(roofR, poleR, 0.25, 4);

  // ---------- نخلتين ----------
  const palm = (x: number, z: number, h: number, turn: number) => {
    const g = new Group(); g.position.set(x, 0, z); g.rotation.y = turn; scene.add(g);
    const c = new CatmullRomCurve3([new Vector3(0, 0, 0), new Vector3(0.05, h * 0.5, 0), new Vector3(0.28, h, 0)]);
    add(g, new TubeGeometry(c, 12, 0.1, 8), M.trunk);
    for (let i = 0; i < 9; i++) {
      const leaf = new PlaneGeometry(1.35, 0.3, 8, 2); const p = leaf.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const u = (p.getX(k) + 0.675) / 1.35, v = p.getY(k) / 0.15;
        p.setXYZ(k, u * 1.25, 0.32 * Math.sin(u * 2.1) - u * u * 0.85 - Math.abs(v) * 0.06, v * 0.17 * Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.08)));
      }
      leaf.computeVertexNormals();
      const l = add(g, leaf, M.leaf, 0.28, h, 0); l.rotation.y = (i / 9) * Math.PI * 2;
    }
  };
  palm(3.55, -1.6, 3.3, 0.6); palm(-3.3, -1.7, 2.8, 2.6);

  // لوحة المنيو على الأرض
  const board = new Group(); board.position.set(3.55, 0, 1.0); board.rotation.y = -0.35; scene.add(board);
  const bf = add(board, rbox(0.72, 1.05, 0.05, 0.02), M.wood, 0, 0.55, 0); bf.rotation.x = -0.16;
  const bt = canvasTexture(256, 360, (c) => {
    c.fillStyle = "#0c2738"; c.fillRect(0, 0, 256, 360); c.fillStyle = "#fbb224"; c.textAlign = "center"; c.direction = "rtl";
    c.font = `700 54px ${font}`; c.fillText("المنيو", 128, 76); c.fillStyle = "#eaf6fd"; c.font = `600 40px ${font}`;
    ["كرك", "شاي عدني", "شباتي"].forEach((s, i) => c.fillText(s, 128, 160 + i * 68));
  });
  const face = add(board, new PlaneGeometry(0.62, 0.93), new MeshStandardMaterial({ map: bt, roughness: 0.9, emissive: 0xffffff, emissiveMap: bt, emissiveIntensity: 0.35 }), 0, 0.555, 0.03, false); face.rotation.x = -0.16;

  // ---------- سيارة العميل ----------
  const car = new Group(); car.position.z = 2.45; scene.add(car);
  const paint = mat(CARS[0], 0.3, { metalness: 0.15 });
  const prof = new Shape();
  prof.moveTo(1.5, 0.22); prof.lineTo(-1.5, 0.22); prof.quadraticCurveTo(-1.62, 0.24, -1.6, 0.42); prof.quadraticCurveTo(-1.56, 0.62, -1.25, 0.66); prof.lineTo(-0.82, 0.72); prof.lineTo(-0.38, 1.1); prof.quadraticCurveTo(-0.3, 1.16, -0.18, 1.16);
  prof.lineTo(0.62, 1.16); prof.quadraticCurveTo(0.74, 1.16, 0.82, 1.08); prof.lineTo(1.16, 0.76); prof.lineTo(1.5, 0.7); prof.quadraticCurveTo(1.62, 0.66, 1.6, 0.4); prof.closePath();
  add(car, extrude(prof, 1.28, 0.07), paint);
  const cw = new Shape(); cw.moveTo(-0.62, 0.74); cw.lineTo(-0.3, 1.05); cw.lineTo(0.62, 1.05); cw.lineTo(0.95, 0.74); cw.closePath();
  add(car, extrude(cw, 1.33, 0.02), M.glass); add(car, new BoxGeometry(0.06, 0.34, 1.35), paint, 0.17, 0.89, 0);
  for (const z of [-0.45, 0.45]) { add(car, rbox(0.08, 0.13, 0.26, 0.03), M.lamp, -1.6, 0.5, z, false); add(car, rbox(0.08, 0.12, 0.26, 0.03), M.tail, 1.6, 0.52, z, false); }
  const wheels = [-0.98, 0.98].flatMap((x) => [-0.58, 0.58].map((z) => wheel(car, 0.29, x, z)));

  // ---------- التذكرة والكوب ----------
  const ticketTex = canvasTexture(420, 300, (c) => {
    c.fillStyle = "#fff"; c.beginPath(); c.roundRect(4, 4, 412, 292, 34); c.fill();
    c.fillStyle = "#fbb224"; c.beginPath(); c.roundRect(4, 4, 412, 92, [34, 34, 0, 0]); c.fill();
    c.direction = "rtl"; c.textAlign = "right"; c.fillStyle = "#3b2600"; c.font = `700 58px ${font}`; c.fillText("طلب 41", 388, 70);
    c.fillStyle = "#0b1b29"; c.font = `700 54px ${font}`; c.fillText("2 كرك زعفران", 388, 172); c.fillText("1 شباتي", 388, 248);
  });
  const ticket = new Mesh(new PlaneGeometry(1.75, 1.25), new MeshBasicMaterial({ map: ticketTex, transparent: true, toneMapped: false })); scene.add(ticket);
  const cup = new Group(); scene.add(cup);
  add(cup, new CylinderGeometry(0.25, 0.18, 0.55, 28), M.cream); add(cup, new CylinderGeometry(0.237, 0.2, 0.26, 28), M.saffron, 0, -0.01, 0).scale.set(1.03, 1, 1.03); add(cup, new CylinderGeometry(0.27, 0.27, 0.07, 28), M.dark, 0, 0.3, 0);
  const cupGlow = new Sprite(new SpriteMaterial({ map: glowTex, color: 0xffc860, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5 })); cupGlow.scale.setScalar(1.7); cup.add(cupGlow);
  const steam = Array.from({ length: 6 }, () => { const s = new Sprite(new SpriteMaterial({ map: glowTex, color: 0xdcefff, transparent: true, depthWrite: false, opacity: 0 })); scene.add(s); return s; });

  // ---------- الإضاءة ----------
  scene.add(new HemisphereLight(0xd6ecfa, 0x1b3547, 1.75));
  const moon = new DirectionalLight(0xffffff, 2.6); moon.position.set(-4.5, 8.5, 6.5); moon.castShadow = true; moon.shadow.mapSize.set(1024, 1024); moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.03; moon.shadow.radius = 4;
  Object.assign(moon.shadow.camera, { left: -6, right: 6, top: 6, bottom: -5, near: 1, far: 22 }); scene.add(moon);
  const warm = new PointLight(0xffc06a, 12, 8, 1.7); warm.position.set(0.45, 1.75, 2.3); scene.add(warm);
  const pool = add(scene, new CircleGeometry(2.7, 48), new MeshBasicMaterial({ map: glowTex, color: 0xffa93a, transparent: true, opacity: 0.4, blending: AdditiveBlending, depthWrite: false }), 0.45, 0.014, 1.9, false); pool.rotation.x = -Math.PI / 2; pool.scale.set(1.35, 0.75, 1);

  // ---------- الحركة ----------
  const fromCar = new Vector3(0.3, 1.35, 2.5), atWindow = new Vector3(-0.35, 2.0, 1.75), toCar = new Vector3(0.3, 1.5, 2.7);
  const eye = { x: 0, y: 0, tx: 0, ty: 0 };
  const paints = CARS.map((c) => new Color(c));
  const arc = (o: Object3D, a: Vector3, b: Vector3, k: number, lift: number) => { o.position.lerpVectors(a, b, k); o.position.y += bump(k) * lift; };

  function frame(time: number) {
    const t = time % LOOP, round = Math.floor(time / LOOP);
    // السيارة: توصل، توقف عند الشباك، تمشي
    paint.color.copy(paints[round % paints.length]);
    const arrive = easeOut(span(t, 0, 1.7)), leave = easeIn(span(t, 8.6, 10.4));
    car.position.x = 0.35 + (1 - arrive) * 6.2 - leave * 7.4;
    const fade = Math.min(span(t, 0, 0.45), 1 - span(t, 9.9, 10.4));
    car.scale.setScalar(Math.max(0.001, easeOut(fade)));
    car.rotation.z = -0.03 * bump(span(t, 1.1, 1.9)); wheels.forEach((w) => { w.rotation.z = -car.position.x / 0.29; });
    // التذكرة: من السيارة للشباك
    const tk = easeInOut(span(t, 2.0, 3.6)), show = easeOut(span(t, 1.7, 2.1)) * (1 - easeIn(span(t, 3.7, 4.1)));
    ticket.visible = show > 0.01; arc(ticket, fromCar, atWindow, tk, 1.15); ticket.scale.setScalar(Math.max(0.001, show) * (1 - tk * 0.3)); ticket.quaternion.copy(camera.quaternion); ticket.rotateZ(0.07 * Math.sin(t * 3));
    // المطبخ: نور أقوى وبخار، والطبّاخ يشتغل
    const cooking = Math.min(span(t, 3.6, 4.1), 1 - span(t, 6.2, 6.8));
    M.inside.emissiveIntensity = 0.5 + cooking * (0.35 + 0.12 * Math.sin(time * 9)); warm.intensity = 12 + cooking * 8;
    cook.position.y = Y + 0.5 + Math.abs(Math.sin(time * (2 + cooking * 5))) * (0.025 + cooking * 0.045); cook.position.x = 0.55 - cooking * 0.5 * Math.sin((t - 3.6) * 1.8); cook.rotation.y = Math.sin(time * 1.7) * (0.15 + cooking * 0.35);
    steam.forEach((s, i) => { const k = (time * 0.42 + i / 6) % 1; s.position.set(1.9 + Math.sin(k * 5 + i) * 0.14 + k * 0.35, 3.35 + k * 1.35, -0.65); s.scale.setScalar(0.35 + k * 0.85); s.material.opacity = bump(k) * (0.1 + cooking * 0.3); });
    // الكوب: من الشباك للسيارة
    const ck = easeInOut(span(t, 6.9, 8.3)), cs = easeOut(span(t, 6.4, 6.9)) * (1 - easeIn(span(t, 8.3, 8.6)));
    cup.visible = cs > 0.01; arc(cup, atWindow, toCar, ck, 0.95); cup.scale.setScalar(Math.max(0.001, cs) * 1.15); cup.rotation.y = time * 1.6; cup.rotation.z = 0.12 * Math.sin(time * 4);
    halos.forEach((h, i) => { h.material.opacity = 0.5 + 0.1 * Math.sin(time * 1.8 + i * 1.3); });
    // الكاميرا تتبع المؤشر بهدوء
    eye.x += (eye.tx - eye.x) * 0.06; eye.y += (eye.ty - eye.y) * 0.06;
    camera.position.set(-2.9 + eye.x * 1.7, 5.4 - eye.y * 0.8, 17.4); camera.lookAt(target);
    renderer.render(scene, camera);
  }

  return {
    frame,
    look: (x, y) => { eye.tx = x; eye.ty = y; },
    resize: (w, h, dpr) => { renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); },
    dispose: () => {
      scene.traverse((o) => {
        const m = o as Mesh; m.geometry?.dispose();
        for (const x of [m.material].flat()) { (x as MeshBasicMaterial | undefined)?.map?.dispose(); x?.dispose(); }
      });
      renderer.dispose();
    },
  };
}

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Texture {
  const el = document.createElement("canvas"); el.width = w; el.height = h; draw(el.getContext("2d")!);
  const t = new CanvasTexture(el); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}
function radial(): Texture {
  return canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,.45)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
}
