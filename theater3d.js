/* Kursi bioskop 3D untuk memilih kursi batch.
   Visual digambar three.js; klik dan keyboard tetap memakai tombol HTML (data-bseat) yang ditempatkan
   tepat di atas tiap kursi, jadi aksesibilitas dan logika booking tidak berubah.
   Kursi kosong: dudukan terlipat ke atas. Dipilih: dudukan turun pelan, kursi menyala amber. Batal: terlipat lagi. */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
let R = null; // satu renderer dipakai ulang; canvas dipindah ke host baru tiap render

function cssColor(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  try { return new THREE.Color(v || fallback); } catch (e) { return new THREE.Color(fallback); }
}

function build() {
  const canvas = document.createElement("canvas");
  canvas.className = "th3d-canvas";
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(30, 2, 0.1, 60);
  const look = new THREE.Vector3(0, 0.55, -0.2);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3f3e, 0.45));
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(2.5, 6, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -4; key.shadow.camera.right = 4; key.shadow.camera.top = 4; key.shadow.camera.bottom = -4;
  key.shadow.radius = 6;
  scene.add(key);
  // cahaya dari arah meja trainer (depan), memberi rona brand ke lantai
  const front = new THREE.PointLight(0xffffff, 6, 12, 2);
  front.position.set(0, 1.2, 4.2);
  scene.add(front);
  // lampu sorot untuk kursi yang dipilih
  const spot = new THREE.SpotLight(0xffc36b, 0, 8, 0.38, 0.6, 1.5);
  spot.position.set(0, 4.2, 1.6);
  spot.castShadow = false;
  scene.add(spot, spot.target);

  // lantai bertingkat + strip lampu tangga
  const floorMat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const tierMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const tier = new THREE.Mesh(new THREE.BoxGeometry(10, 0.42, 3), tierMat);
  tier.position.set(0, 0.21, -2.35);
  tier.receiveShadow = true;
  scene.add(tier);
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(10, 0.025, 0.025), stripMat);
  strip.position.set(0, 0.405, -0.85);
  scene.add(strip);
  const aisleMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55 });
  const aisles = [];
  for (const x of [-3.2, 3.2]) {
    for (let k = 0; k < 4; k++) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(0.035, 12), aisleMat);
      d.rotation.x = -Math.PI / 2;
      d.position.set(x, 0.006, 1.6 - k * 0.7);
      scene.add(d); aisles.push(d);
    }
  }

  const geo = {
    cushion: new RoundedBoxGeometry(0.92, 0.2, 0.78, 4, 0.08),
    back: new RoundedBoxGeometry(0.96, 1.05, 0.2, 4, 0.09),
    head: new RoundedBoxGeometry(0.86, 0.16, 0.22, 3, 0.06),
    arm: new RoundedBoxGeometry(0.12, 0.09, 0.84, 3, 0.04),
    side: new RoundedBoxGeometry(0.09, 0.62, 0.78, 3, 0.03),
    cup: new THREE.CylinderGeometry(0.055, 0.045, 0.05, 20, 1, true),
  };
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2f2e, roughness: 0.45, metalness: 0.55 });
  const cupMat = new THREE.MeshStandardMaterial({ color: 0x111414, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide });

  R = { renderer, canvas, scene, camera, look, key, front, spot, floorMat, tierMat, stripMat, aisleMat, geo, frameMat, cupMat,
    chairs: [], count: 0, host: null, buttons: [], hover: -1, mx: 0, my: 0, tmx: 0, tmy: 0, raf: 0, batch: null, intro: 0 };
  paint();
  new MutationObserver(() => { paint(); kick(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if (finePointer && !reduce) addEventListener("pointermove", (e) => {
    if (!R.host || !R.host.isConnected) return;
    const r = R.host.getBoundingClientRect();
    if (e.clientY < r.top - 80 || e.clientY > r.bottom + 80) return;
    R.tmx = ((e.clientX - r.left) / r.width - 0.5) * 2; R.tmy = ((e.clientY - r.top) / r.height - 0.5) * 2; kick();
  }, { passive: true });
  new ResizeObserver(() => { size(); kick(); }).observe(document.documentElement);
}

function paint() {
  const dark = document.documentElement.dataset.theme === "dark";
  // kain kursi: teal tua di kedua tema (aksen mode gelap terlalu terang untuk beludru), amber pekat untuk kursimu
  R.accent = dark ? cssColor("--accent", "#4FC3B2").lerp(new THREE.Color(0x0b2421), 0.55) : cssColor("--accent", "#0E4F4C").lerp(new THREE.Color(0x2f8f86), 0.18);
  R.amber = new THREE.Color(0xd99a2b).lerp(new THREE.Color(0x6b3f05), dark ? 0.1 : 0.22);
  R.taken = cssColor("--seat-taken", "#CFCAC0");
  R.floorMat.color = cssColor("--board", "#F8F6F1").multiplyScalar(dark ? 0.9 : 0.9);
  R.tierMat.color = cssColor("--bg-2", "#E6E2D9");
  R.aisleMat.color = R.amber.clone();
  R.stripMat.color = R.amber.clone().lerp(new THREE.Color(0xffffff), 0.25);
  R.front.color = R.accent.clone().lerp(new THREE.Color(0xffffff), dark ? 0.35 : 0.55);
  R.front.intensity = dark ? 9 : 5;
  R.key.intensity = dark ? 1.1 : 1.6;
  R.dark = dark;
  R.chairs.forEach((c) => { c.dirty = true; });
}

function makeChair() {
  const g = new THREE.Group();
  const fabric = new THREE.MeshPhysicalMaterial({ roughness: 0.78, sheen: 1, sheenRoughness: 0.45, clearcoat: 0, emissive: new THREE.Color(0x000000) });
  const back = new THREE.Mesh(R.geo.back, fabric);
  back.position.set(0, 0.98, -0.34); back.rotation.x = -0.14; back.castShadow = true;
  const head = new THREE.Mesh(R.geo.head, fabric);
  head.position.set(0, 1.5, -0.42); head.rotation.x = -0.14; head.castShadow = true;
  // dudukan lipat: pivot di tepi belakang dudukan
  const pivot = new THREE.Group();
  pivot.position.set(0, 0.5, -0.28);
  const cushion = new THREE.Mesh(R.geo.cushion, fabric);
  cushion.position.set(0, 0, 0.38); cushion.castShadow = true;
  pivot.add(cushion);
  const parts = [back, head, pivot];
  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(R.geo.side, R.frameMat);
    side.position.set(sx * 0.53, 0.31, 0); side.castShadow = true;
    const arm = new THREE.Mesh(R.geo.arm, R.frameMat);
    arm.position.set(sx * 0.53, 0.66, 0.02); arm.castShadow = true;
    const cup = new THREE.Mesh(R.geo.cup, R.cupMat);
    cup.position.set(sx * 0.53, 0.69, 0.3);
    parts.push(side, arm, cup);
  }
  g.add(...parts);
  return { g, fabric, pivot, fold: 0, tfold: 0, glow: 0, tglow: 0, lift: 0, tlift: 0, rise: 1, state: "", dirty: true };
}

function layout(n) {
  R.chairs.forEach((c) => R.scene.remove(c.g));
  R.chairs = [];
  const gap = 1.22, focusZ = 7;
  for (let i = 0; i < n; i++) {
    const c = makeChair();
    const x = (i - (n - 1) / 2) * gap;
    const z = 0.09 * x * x; // lengkung barisan menghadap meja trainer
    c.g.position.set(x, 0, z);
    c.g.rotation.y = -Math.atan2(x, focusZ - z); // tiap kursi sedikit menghadap ke tengah meja trainer
    c.base = new THREE.Vector3(x, 0, z);
    R.scene.add(c.g);
    R.chairs.push(c);
  }
  R.count = n;
}

function size() {
  if (!R || !R.host || !R.host.isConnected) return;
  const w = R.host.clientWidth, h = R.host.clientHeight;
  if (!w || !h) return;
  R.renderer.setSize(w, h, false);
  R.camera.aspect = w / h;
  // kamera mundur di layar sempit supaya 4 kursi muat
  const ratio = w / h;
  R.camDist = ratio < 1.25 ? 7.8 : ratio < 1.6 ? 6.6 : 5.6;
  R.camera.updateProjectionMatrix();
}

const v = new THREE.Vector3(), v2 = new THREE.Vector3();
function placeButtons() {
  const w = R.host.clientWidth, h = R.host.clientHeight;
  R.chairs.forEach((c, i) => {
    const b = R.buttons[i];
    if (!b) return;
    v.set(0, 0.95, -0.05).applyMatrix4(c.g.matrixWorld).project(R.camera);
    v2.set(0.55, 0.95, -0.05).applyMatrix4(c.g.matrixWorld).project(R.camera);
    const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
    const half = Math.max(26, Math.abs(v2.x - v.x) * 0.5 * w);
    b.style.left = (x - half) + "px"; b.style.top = (y - half * 1.25) + "px";
    b.style.width = half * 2 + "px"; b.style.height = half * 2.6 + "px";
  });
}

function step() {
  let busy = false;
  const k = reduce ? 1 : 0.16;
  R.mx += (R.tmx - R.mx) * 0.08; R.my += (R.tmy - R.my) * 0.08;
  if (Math.abs(R.tmx - R.mx) > 0.002 || Math.abs(R.tmy - R.my) > 0.002) busy = true;
  const d = R.camDist || 5.6;
  R.camera.position.set(R.mx * 0.35, 2.45 + R.my * -0.12, d);
  R.camera.lookAt(R.look);
  let mine = null;
  R.chairs.forEach((c, i) => {
    const st = c.state;
    c.tfold = st === "free" ? (R.hover === i ? 0.22 : 0) : 1;
    c.tglow = st === "mine" ? 0.32 : R.hover === i && st === "free" ? 0.16 : 0;
    c.tlift = st === "mine" ? 0.06 : R.hover === i && st === "free" ? 0.03 : 0;
    for (const key of ["fold", "glow", "lift"]) {
      const t = c["t" + key], cur = c[key], nx = cur + (t - cur) * k;
      c[key] = Math.abs(t - nx) < 0.001 ? t : nx;
      if (c[key] !== t) busy = true;
    }
    if (c.rise < 1) { c.rise = Math.min(1, c.rise + (reduce ? 1 : 0.045)); busy = true; }
    const e = 1 - Math.pow(1 - Math.max(0, Math.min(1, c.rise * 1.6 - i * 0.18)), 3);
    c.g.position.set(c.base.x, c.lift - (1 - e) * 0.6, c.base.z);
    c.g.scale.setScalar(0.85 + 0.15 * e);
    // terlipat = -1.35 rad (dudukan berdiri), turun = 0
    c.pivot.rotation.x = -1.35 * (1 - c.fold);
    if (c.dirty) {
      const col = st === "mine" ? R.amber : st === "taken" ? R.taken : st === "held" ? R.amber.clone().lerp(R.taken, 0.55) : R.accent;
      c.fabric.color.copy(col);
      c.fabric.sheenColor = col.clone().lerp(new THREE.Color(0xffffff), 0.35);
      c.fabric.opacity = st === "held" ? 0.82 : 1; c.fabric.transparent = st === "held";
      c.dirty = false;
    }
    c.fabric.emissive.copy(st === "mine" ? R.amber : R.accent).multiplyScalar(c.glow);
    if (st === "mine") mine = c;
  });
  // lampu sorot mengikuti kursi yang dipilih
  const tSpot = mine ? (R.dark ? 26 : 16) : 0;
  R.spot.intensity += (tSpot - R.spot.intensity) * k;
  if (Math.abs(tSpot - R.spot.intensity) > 0.05) busy = true;
  if (mine) { R.spot.position.set(mine.base.x, 4.2, mine.base.z + 1.4); R.spot.target.position.set(mine.base.x, 0.4, mine.base.z); }
  R.scene.updateMatrixWorld();
  placeButtons();
  R.renderer.render(R.scene, R.camera);
  return busy;
}

function kick() {
  if (!R || R.raf) return;
  const loop = () => { R.raf = 0; if (!R.host || !R.host.isConnected) return; if (step()) R.raf = requestAnimationFrame(loop); };
  R.raf = requestAnimationFrame(loop);
}

/** Dipanggil BatchPicker setiap kali ia menggambar ulang kartu yang terbuka. */
function mount(host, state) {
  try {
    if (!R) build();
  } catch (e) {
    host.classList.add("no3d");
    return false;
  }
  const fresh = R.batch !== state.batch || R.count !== state.seats;
  R.batch = state.batch;
  if (R.count !== state.seats) layout(state.seats);
  if (fresh) R.chairs.forEach((c) => { c.rise = reduce ? 1 : 0; c.fold = 0; c.dirty = true; });
  R.host = host;
  host.prepend(R.canvas);
  host.classList.add("is3d");
  R.buttons = Array.from(host.querySelectorAll("[data-bseat]"));
  R.chairs.forEach((c, i) => {
    const n = i + 1;
    const s = state.mine === n ? "mine" : state.held.includes(n) ? "held" : state.taken.includes(n) ? "taken" : "free";
    if (s !== c.state) { c.state = s; c.dirty = true; }
  });
  R.buttons.forEach((b, i) => {
    b.addEventListener("pointerenter", () => { R.hover = i; kick(); });
    b.addEventListener("pointerleave", () => { if (R.hover === i) { R.hover = -1; kick(); } });
    b.addEventListener("focus", () => { R.hover = i; kick(); });
    b.addEventListener("blur", () => { if (R.hover === i) { R.hover = -1; kick(); } });
  });
  R.hover = -1;
  size();
  kick();
  return true;
}

window.Theater3D = { mount };
document.dispatchEvent(new Event("theater3d-ready"));
