/* Tumpukan 3D di bagian kurikulum: tiga lempeng = tiga level (Pemula paling bawah), empat tombol di
   atas tiap lempeng = empat pertemuan. Level yang dipilih tertarik keluar seperti laci, lempeng di
   atasnya terangkat supaya isinya terlihat. Pertemuan yang terbuka menyala amber.
   Visual saja: tab dan daftar sesi di HTML tetap jadi kontrol utama (keyboard dan pembaca layar). */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const host = document.getElementById("stack3d");
const LEVELS = ["beginner", "mid", "advanced"];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
if (host) {
  try { init(); } catch (e) { console.warn("[stack3d]", e); host.classList.add("off"); }
}

function cssColor(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  try { return new THREE.Color(v || fallback); } catch (e) { return new THREE.Color(fallback); }
}
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

function init() {
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
  const look = new THREE.Vector3(0, 0.95, 0.2);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x445250, 0.5);
  const key = new THREE.DirectionalLight(0xffffff, 1.5);
  key.position.set(3, 7, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 16 });
  key.shadow.radius = 5;
  key.shadow.bias = -0.0008;
  const glow = new THREE.PointLight(0xffb347, 0, 3.2, 2);
  scene.add(hemi, key, glow);

  // bayangan lembut di bawah tumpukan
  const sc = document.createElement("canvas"); sc.width = sc.height = 128;
  const g = sc.getContext("2d"), grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grd.addColorStop(0, "rgba(0,0,0,.42)"); grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.2;
  scene.add(shadow);

  const W = 3, H = 0.26, D = 2, GAP = 0.5;
  const slabGeo = new RoundedBoxGeometry(W, H, D, 4, 0.1);
  const keyGeo = new RoundedBoxGeometry(0.46, 0.14, 0.46, 3, 0.06);
  const railGeo = new THREE.BoxGeometry(2.1, 0.012, 0.03);
  const edgeGeo = new THREE.BoxGeometry(W - 0.5, 0.022, 0.012);
  const stack = new THREE.Group();
  scene.add(stack);

  const slabs = LEVELS.map((lv, i) => {
    const grp = new THREE.Group();
    const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.35 });
    const body = new THREE.Mesh(slabGeo, mat);
    body.castShadow = body.receiveShadow = true;
    body.userData = { level: i };
    grp.add(body);
    const edgeMat = new THREE.MeshBasicMaterial({ transparent: true });
    const edge = new THREE.Mesh(edgeGeo, edgeMat);
    edge.position.set(0.18, -0.02, D / 2 + 0.004);
    grp.add(edge);
    // nomor level di muka depan
    const lc = document.createElement("canvas"); lc.width = 256; lc.height = 128;
    const tex = new THREE.CanvasTexture(lc); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.22), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    label.position.set(-W / 2 + 0.36, 0, D / 2 + 0.006);
    grp.add(label);
    const rail = new THREE.Mesh(railGeo, new THREE.MeshBasicMaterial({ transparent: true }));
    rail.position.set(0, H / 2 + 0.006, 0.08);
    grp.add(rail);
    const keys = [0, 1, 2, 3].map((k) => {
      const m = new THREE.Mesh(keyGeo, new THREE.MeshPhysicalMaterial({ roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.25 }));
      m.position.set(-1.05 + k * 0.7, H / 2 + 0.07, 0.08);
      m.castShadow = true; m.receiveShadow = true;
      m.userData = { level: i, key: k };
      grp.add(m);
      return { m, lift: 0, glow: 0 };
    });
    stack.add(grp);
    return { grp, body, mat, edge, edgeMat, label, lc, tex, rail, keys, y: i * GAP, z: 0, hover: 0, act: 0 };
  });

  const state = { level: 0, session: 0, hoverKey: null, hoverSlab: null, hoverSlabKey: null };
  let C = {};
  function paintLabel(s, i, on) {
    const c = s.lc.getContext("2d");
    c.clearRect(0, 0, 256, 128);
    c.font = '500 64px "JetBrains Mono", ui-monospace, monospace';
    c.textBaseline = "middle";
    c.fillStyle = on ? "#" + C.accentHi.getHexString() : "#" + C.muted.getHexString();
    c.fillText("0" + (i + 1), 8, 68);
    s.tex.needsUpdate = true;
  }
  function theme() {
    const dark = document.documentElement.dataset.theme === "dark";
    C = {
      dark,
      slab: cssColor("--board-hi", "#ffffff").lerp(cssColor("--bg", "#eeebe4"), dark ? 0.1 : 0.25),
      slabOn: cssColor("--board-hi", "#ffffff").lerp(cssColor("--accent", "#0e4f4c"), dark ? 0.16 : 0.15),
      key: cssColor("--bg-2", "#e6e2d9").lerp(new THREE.Color(dark ? 0x2a3a38 : 0xcfc9bd), 0.5),
      accent: dark ? cssColor("--accent", "#4fc3b2").lerp(new THREE.Color(0x0b2421), 0.35) : cssColor("--accent", "#0e4f4c").lerp(new THREE.Color(0x2f8f86), 0.25),
      accentHi: cssColor("--accent", "#0e4f4c"),
      amber: new THREE.Color(0xe0a134).lerp(new THREE.Color(0x6b3f05), dark ? 0.05 : 0.15),
      muted: cssColor("--muted", "#5a5e59"),
      line: cssColor("--line-hi", "#999999"),
    };
    renderer.toneMappingExposure = dark ? 1.05 : 0.95;
    hemi.intensity = dark ? 0.55 : 0.6;
    shadow.material.opacity = dark ? 0.9 : 0.55;
    slabs.forEach((s, i) => paintLabel(s, i, i === state.level));
    kick();
  }

  let w = 0, h = 0;
  function resize() {
    const r = host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    w = r.width; h = r.height;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const dist = camera.aspect < 1.25 ? 11.2 : camera.aspect < 1.7 ? 10.2 : 9.4;
    const dir = new THREE.Vector3(0.62, 0.5, 0.78).normalize();
    camera.position.copy(look).addScaledVector(dir, dist);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    kick();
  }

  // pointer: paralaks kecil + hover/klik pada lempeng dan tombol
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let px = 0, py = 0, tx = 0, ty = 0;
  const pickables = slabs.flatMap((s) => [s.body, ...s.keys.map((k) => k.m)]);
  function hit(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.intersectObjects(pickables, false)[0];
    return o ? o.object.userData : null;
  }
  canvas.addEventListener("pointermove", (e) => {
    if (finePointer) {
      const r = canvas.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2; ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
    }
    const u = hit(e);
    state.hoverSlab = u ? u.level : null;
    state.hoverSlabKey = u && u.key != null ? u : null;
    canvas.style.cursor = u ? "pointer" : "";
    kick();
  });
  canvas.addEventListener("pointerleave", () => { tx = ty = 0; state.hoverSlab = state.hoverSlabKey = null; canvas.style.cursor = ""; kick(); });
  canvas.addEventListener("click", (e) => {
    const u = hit(e);
    if (!u) return;
    document.dispatchEvent(new CustomEvent("stack3d-pick", { detail: { level: LEVELS[u.level], session: u.key != null ? u.key : null } }));
  });

  let raf = 0, last = 0, visible = true, settle = 0;
  function kick() { settle = 1.6; if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const k = reduce ? 1e3 : 9;
    px = damp(px, tx, 4, dt); py = damp(py, ty, 4, dt);
    const tAll = now / 1000;
    stack.rotation.y = -0.05 + px * 0.12 + (reduce ? 0 : Math.sin(tAll * 0.35) * 0.03);
    stack.rotation.x = py * 0.04;
    stack.position.y = reduce ? 0 : Math.sin(tAll * 0.9) * 0.03;
    slabs.forEach((s, i) => {
      const on = i === state.level;
      const ty2 = i * GAP + (i > state.level ? 0.42 : 0) + (on ? 0.08 : 0) + (state.hoverSlab === i && !on ? 0.06 : 0);
      const tz = on ? 0.55 : 0;
      s.y = damp(s.y, ty2, k, dt); s.z = damp(s.z, tz, k, dt);
      s.act = damp(s.act, on ? 1 : 0, k, dt);
      s.grp.position.set(0, s.y, s.z);
      s.mat.color.copy(C.slab).lerp(C.slabOn, s.act);
      s.edgeMat.color.copy(C.line).lerp(C.accentHi, s.act);
      s.edgeMat.opacity = 0.35 + s.act * 0.65;
      s.rail.material.color.copy(C.line); s.rail.material.opacity = 0.4 + s.act * 0.4;
      s.keys.forEach((kk, j) => {
        const mine = on && j === state.session;
        const hov = (on && state.hoverKey === j) || (state.hoverSlabKey && state.hoverSlabKey.level === i && state.hoverSlabKey.key === j);
        kk.lift = damp(kk.lift, mine ? 0.12 : hov ? 0.06 : 0, k, dt);
        kk.glow = damp(kk.glow, mine ? 1 : 0, k, dt);
        kk.m.position.y = H / 2 + 0.07 + kk.lift;
        const base = new THREE.Color().copy(C.key).lerp(C.accent, s.act * (0.85 - 0.0));
        kk.m.material.color.copy(base).lerp(C.amber, kk.glow);
        kk.m.material.emissive.copy(C.amber).multiplyScalar(kk.glow * (C.dark ? 0.35 : 0.18));
      });
    });
    // titik cahaya amber mengikuti tombol pertemuan yang aktif
    const a = slabs[state.level], km = a.keys[state.session].m;
    glow.position.set(km.position.x, a.y + 0.7, a.z + 0.2);
    glow.intensity = C.dark ? 2.2 : 1.2;
    renderer.render(scene, camera);
    settle -= dt;
    const idle = !reduce && visible;
    raf = settle > 0 || idle ? requestAnimationFrame(frame) : 0;
  }

  new ResizeObserver(resize).observe(host);
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) kick(); }, { rootMargin: "80px" }).observe(host);
  new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  document.fonts && document.fonts.ready.then(() => slabs.forEach((s, i) => paintLabel(s, i, i === state.level)));
  theme(); resize();
  host.classList.add("on");

  window.Stack3D = {
    set(level, session) {
      const li = Math.max(0, LEVELS.indexOf(level));
      const prev = state.level;
      state.level = li; state.session = session || 0;
      if (prev !== li) slabs.forEach((s, i) => paintLabel(s, i, i === li));
      kick();
    },
    hover(i) { state.hoverKey = i; kick(); },
  };
  document.dispatchEvent(new Event("stack3d-ready"));
}
