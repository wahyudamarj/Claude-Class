/* Hero 3D: tiga cincin yang saling mengait (Pemula, Menengah, Lanjutan).
   Saat halaman dibuka, cincin datang dari arah berbeda lalu mengunci jadi satu rantai. */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const canvas = document.getElementById("art");
if (canvas) init().catch((e) => console.warn("[hero3d]", e));

async function init() {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  let running = false, visible = true, raf = 0;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 9.2);

  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(3, 4, 5);
  scene.add(key, new THREE.AmbientLight(0xffffff, 0.25));

  const geo = new THREE.TorusGeometry(1, 0.27, 64, 200);
  const palette = {
    light: [0x0e4f4c, 0xf4f1ea, 0xc98a16],
    dark: [0x4fc3b2, 0xe9ede9, 0xe9b04a],
  };
  const mats = [0, 1, 2].map((i) => new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: i === 1 ? 0.32 : 0.22, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.18, sheen: 0.4, sheenRoughness: 0.6,
  }));
  const paint = () => {
    const p = palette[document.documentElement.dataset.theme === "dark" ? "dark" : "light"];
    mats.forEach((m, i) => m.color.setHex(p[i]));
  };
  paint();

  // posisi akhir: rantai tiga cincin, yang tengah tegak lurus
  const finals = [
    { pos: new THREE.Vector3(-1.32, 0, 0), rot: new THREE.Euler(0, 0, 0) },
    { pos: new THREE.Vector3(0, 0, 0), rot: new THREE.Euler(Math.PI / 2, 0, 0) },
    { pos: new THREE.Vector3(1.32, 0, 0), rot: new THREE.Euler(0, 0, 0) },
  ];
  const starts = [
    { pos: new THREE.Vector3(-3.6, 1.6, -1.5), rot: new THREE.Euler(0.9, -1.2, 0.6) },
    { pos: new THREE.Vector3(0, -2.6, 1.2), rot: new THREE.Euler(-0.6, 1.4, 0) },
    { pos: new THREE.Vector3(3.6, 1.9, -1), rot: new THREE.Euler(-1.1, 0.8, -0.5) },
  ];
  const group = new THREE.Group();
  const rings = mats.map((m) => { const r = new THREE.Mesh(geo, m); group.add(r); return r; });
  group.rotation.set(0.42, -0.5, -0.32);
  scene.add(group);

  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const place = (k) => rings.forEach((r, i) => {
    const t = Math.min(1, Math.max(0, (k - i * 0.12) / 0.76)); // cincin datang bergantian
    const e = 1 - Math.pow(1 - t, 4);
    r.position.lerpVectors(starts[i].pos, finals[i].pos, e);
    qa.setFromEuler(starts[i].rot); qb.setFromEuler(finals[i].rot);
    r.quaternion.slerpQuaternions(qa, qb, e);
    r.scale.setScalar(0.7 + 0.3 * e);
  });

  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = w / h < 0.9 ? 11.5 : 9.2; // layar sempit: mundurkan kamera supaya rantai muat
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(() => { size(); if (!running) render(); }).observe(canvas);
  size();

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  if (finePointer && !reduce) {
    addEventListener("pointermove", (e) => { pointer.tx = (e.clientX / innerWidth - 0.5) * 2; pointer.ty = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });
  }

  const render = () => renderer.render(scene, camera);
  new MutationObserver(() => { paint(); if (!running) render(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  if (reduce) { place(1); render(); canvas.classList.add("on"); return; }

  const t0 = performance.now();
  const INTRO = 1700;
  const tick = (now) => {
    const el = now - t0;
    place(Math.min(1, el / INTRO));
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;
    const s = el / 1000;
    group.rotation.y = -0.5 + Math.sin(s * 0.22) * 0.32 + pointer.x * 0.25; // ayun pelan, rantai tetap terbaca
    group.rotation.x = 0.42 + Math.sin(s * 0.6) * 0.05 + pointer.y * 0.15;
    group.position.y = Math.sin(s * 0.9) * 0.08;
    rings[1].rotation.y = Math.min(1, el / INTRO) >= 1 ? Math.sin(s * 0.7) * 0.12 : rings[1].rotation.y;
    render();
    raf = running ? requestAnimationFrame(tick) : 0;
  };
  const start = () => { if (running || !visible || document.hidden) return; running = true; raf = requestAnimationFrame(tick); };
  const stop = () => { running = false; cancelAnimationFrame(raf); };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); }).observe(canvas);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  canvas.classList.add("on");
  start();
}
