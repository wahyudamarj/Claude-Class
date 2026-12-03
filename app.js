/* Kelas Claude · Skillactiv. Vanilla JS, tanpa build step. Teks ada di i18n.js, data kontak di config.js. */
(function () {
  "use strict";
  const C = window.CLASS_CONFIG || {};
  const D = window.I18N || { id: {}, en: {} };
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const TZ = "Asia/Jakarta";
  const LIVE = !!(C.APPS_SCRIPT_URL && /^https:\/\//.test(C.APPS_SCRIPT_URL));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const LEVELS = ["beginner", "mid", "advanced"];
  const SESSIONS = C.SESSIONS || 4;
  let LANG = document.documentElement.lang === "en" ? "en" : "id";
  let PRICES = Object.assign({ semi: 250000, semiEarly: 150000, trial: 250000, private: 500000, customMin: 750000, customMax: 1000000 }, C.PRICES || {});
  let RULES = {
    start: "2026-12-14", seats: 4, sessions: SESSIONS, leadHours: 24,
    levelDays: { 0: LEVELS, 1: ["beginner"], 2: ["mid"], 3: ["beginner"], 4: ["mid"], 5: ["advanced"], 6: LEVELS },
    weekdayTimes: ["09:00", "19:30"], weekendTimes: ["09:00", "13:00", "15:30"], afternoon: "15:00", privateFirst: "07:00", privateLast: "20:30", perWeek: 2,
  };

  /* ---------- helpers ---------- */
  const t = (k, v) => {
    let s = (D[LANG] && D[LANG][k]) != null ? D[LANG][k] : D.id[k] != null ? D.id[k] : k;
    if (v) s = s.replace(/\{(\w+)\}/g, (_, n) => (v[n] != null ? v[n] : ""));
    return s;
  };
  const rp = (n) => "Rp" + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const rpShort = (n) => (n >= 1e6 ? "Rp" + (n / 1e6).toString().replace(".", ",") + (LANG === "en" ? "m" : "jt") : "Rp" + Math.round(n / 1e3) + (LANG === "en" ? "k" : "rb"));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const loc = () => (LANG === "en" ? "en-GB" : "id-ID");
  const fmt = (d, o) => new Intl.DateTimeFormat(loc(), Object.assign({ timeZone: TZ }, o)).format(new Date(d));
  const dayLong = (d) => fmt(d, { weekday: "long", day: "numeric", month: "long" });
  const dayShort = (d) => fmt(d, { weekday: "short", day: "numeric", month: "short" });
  const hm = (d) => { const p = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d)); return LANG === "en" ? p : p.replace(":", "."); };
  const hmStr = (s) => (LANG === "en" ? s : s.replace(":", "."));
  const ymdOf = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
  const ymOf = (d) => ymdOf(d).slice(0, 7);
  const addYm = (ym, n) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0"); };
  // Senin dari minggu tanggal itu (WIB), dipakai untuk aturan maks sesi per minggu
  const weekOf = (d) => { const [y, m, dd] = ymdOf(d).split("-").map(Number); const t0 = Date.UTC(y, m - 1, dd); return new Date(t0 - ((new Date(t0).getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10); };
  const wib = (ymd, time) => new Date(ymd + "T" + time + ":00+07:00");
  const isSeat = (v) => /^\d+$/.test(String(v));
  const waNumber = String(C.WHATSAPP || "").replace(/[^\d]/g, "");
  const waLink = (text) => (waNumber.length > 8 ? `https://wa.me/${waNumber}${text ? "?text=" + encodeURIComponent(text) : ""}` : null);
  const scrollTo = (el) => el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });

  /* ---------- i18n ---------- */
  function applyI18n() {
    document.documentElement.lang = LANG;
    document.title = t("meta.title");
    $$("[data-i18n]").forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
    $$("[data-i18n-attr]").forEach((el) => el.dataset.i18nAttr.split(";").forEach((pair) => { const [a, k] = pair.split(":"); el.setAttribute(a, t(k)); }));
    const lg = $("#lang");
    lg.dataset.l = LANG;
    $$("button", lg).forEach((b) => b.setAttribute("aria-pressed", b.dataset.l === LANG));
    setThemeLabel();
  }
  $("#lang").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-l]");
    if (!b || b.dataset.l === LANG) return;
    LANG = b.dataset.l;
    try { localStorage.setItem("kc-lang", LANG); } catch (err) {}
    refreshAll();
  });

  /* ---------- theme ---------- */
  const themeBtn = $("#theme");
  function setThemeLabel() {
    const dark = document.documentElement.dataset.theme === "dark";
    themeBtn.setAttribute("aria-label", t(dark ? "theme.toLight" : "theme.toDark"));
    $('meta[name="theme-color"]').setAttribute("content", dark ? "#0A1110" : "#EEEBE4");
  }
  themeBtn.addEventListener("click", () => {
    const th = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = th;
    try { localStorage.setItem("kc-theme", th); } catch (e) {}
    setThemeLabel();
  });

  /* ---------- header + reveal ---------- */
  const hdr = $("#hdr");
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => hdr.classList.toggle("on", !e.isIntersecting)).observe($("#top-sentinel"));
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.1, rootMargin: "0px 0px -6% 0px" });
    $$(".rv").forEach((el) => io.observe(el));
  } else { hdr.classList.add("on"); $$(".rv").forEach((el) => el.classList.add("in")); }

  /* ---------- contacts ---------- */
  function paintContacts() {
    const wf = $("#wa-foot"), wo = $("#wa-offline");
    if (waLink()) { wf.href = waLink(t("wa.general")); wo.href = waLink(t("wa.offline")); } else { wf.hidden = true; wo.hidden = true; }
    $$(".try-wa").forEach((el) => { if (waLink()) el.href = waLink(t("wa.try")); else el.hidden = true; });
    const email = C.EMAIL || "skillactiv@gmail.com";
    $("#mail-foot").href = "mailto:" + email; $("#mail-foot").textContent = email;
    $("#mail-offline").href = "mailto:" + email + "?subject=" + encodeURIComponent(t("mail.offline"));
    if (C.PORTFOLIO_URL) $("#portfolio").href = C.PORTFOLIO_URL;
  }

  /* ---------- curriculum ---------- */
  const PFX = { beginner: "b", mid: "m", advanced: "a" };
  let curLevel = "beginner";
  /* Kurikulum: sesi dibuka satu per satu. Sesi yang terbuka menampilkan contoh hasil praktiknya:
     prompt diketik pelan, lalu hasilnya muncul baris demi baris (sekali per sesi). */
  const KIND = { b: ["list", "code", "list", "list"], m: ["code", "chart", "list", "code"], a: ["term", "term", "code", "steps"] };
  const openSess = { beginner: 0, mid: 0, advanced: 0 };
  const played = new Set();
  const hl = (x) => esc(x).replace(/(\{[^}]+\})/g, "<em>$1</em>").replace(/(&lt;\/?[a-z]+&gt;)/g, "<i>$1</i>").replace(/^(\s*)(&quot;[^&]+&quot;)(:)/, "$1<i>$2</i>$3").replace(/^(name|description)(:)/, "<i>$1</i>$2");
  function previewHtml(p, n) {
    const kind = KIND[p][n - 1], lines = t(`${p}.s${n}.out`).split("|");
    let out;
    if (kind === "chart") {
      const bars = lines.slice(0, -1).map((x) => x.split(":")), max = Math.max(...bars.map((x) => +x[1]));
      out = `<div class="pv-chart">${bars.map(([m, v], k) => `<span style="--k:${k};--h:${(v / max).toFixed(3)}"><b>${esc(v)}</b><i></i><small>${esc(m)}</small></span>`).join("")}</div><p class="pv-line pv-cap" style="--k:${bars.length}">${esc(lines[lines.length - 1])}</p>`;
    } else if (kind === "list") {
      out = `<ul class="pv-list">${lines.map((x, k) => `<li class="pv-line" style="--k:${k}">${esc(x).replace(/\[(\d)\]/g, "<sup>$1</sup>")}</li>`).join("")}</ul>`;
    } else if (kind === "steps") {
      out = `<ol class="pv-steps">${lines.map((x, k) => { const m = x.match(/^(\S+)\s+(.*)$/); return `<li class="pv-line${m[1] === "✓" ? " ok" : ""}" style="--k:${k}"><span>${esc(m[1])}</span>${esc(m[2])}</li>`; }).join("")}</ol>`;
    } else {
      out = `<pre class="pv-code ${kind}">${lines.map((x, k) => `<span class="pv-line${/^✓/.test(x) ? " ok" : ""}" style="--k:${k}">${kind === "term" ? esc(x).replace(/^([●✓])/, "<i>$1</i>") : hl(x)}</span>`).join("")}</pre>`;
    }
    const q = esc(t(`${p}.s${n}.ex`));
    return `<figure class="pv" data-kind="${kind}">
      <figcaption><span>${t("cur.preview")}</span><code>${esc(t(`${p}.s${n}.f`))}</code></figcaption>
      <div class="pv-ask"><span class="pv-who">${kind === "term" ? "&gt;" : t("cur.you")}</span><p class="pv-q" data-q="${q}">${q}</p></div>
      <div class="pv-out">${out}</div></figure>`;
  }
  function renderCurriculum() {
    $("#levels").innerHTML = LEVELS.map((lv) => {
      const p = PFX[lv];
      return `<article class="level" id="lv-${lv}" role="tabpanel" aria-labelledby="tab-${lv}" data-level="${lv}"${lv === curLevel ? "" : " hidden"}>
        <div class="lv-meta"><div class="who"><h3>${t("who.h")}</h3><ul>${[1, 2, 3].map((i) => `<li>${t(`${p}.who${i}`)}</li>`).join("")}</ul></div>
          <p class="take"><span>${t("take.h")}</span>${t(`${p}.take`)}</p></div>
        <ol class="sessions">${[1, 2, 3, 4].map((i) => {
          const on = openSess[lv] === i - 1;
          return `<li class="ss${on ? " open" : ""}">
            <button type="button" class="ss-h" id="ss-${lv}-${i}" aria-expanded="${on}" aria-controls="ssb-${lv}-${i}" data-ss="${i - 1}">
              <span class="ss-n">0${i}</span><span class="ss-t"><b>${t(`${p}.s${i}.h`)}</b><small>${t(`${p}.s${i}.do`)}</small></span><span class="ss-x" aria-hidden="true"></span></button>
            <div class="ss-b" id="ssb-${lv}-${i}" role="region" aria-labelledby="ss-${lv}-${i}"><div class="ss-in"${on ? "" : " inert"}>
              <p class="ss-p">${t(`${p}.s${i}.p`)}</p>${previewHtml(p, i)}</div></div></li>`;
        }).join("")}</ol>
      </article>`;
    }).join("");
    $$(".pv").forEach((f) => { if (reduce || played.has(pvKey(f.closest(".ss")))) f.classList.add("done"); });
  }
  const pvKey = (li) => `${li.closest(".level").dataset.level}-${$$(".ss", li.parentNode).indexOf(li)}-${LANG}`;
  function play(li) {
    const f = $(".pv", li), key = pvKey(li);
    if (!f || played.has(key)) return;
    played.add(key);
    if (reduce) { f.classList.add("done"); return; }
    const q = $(".pv-q", f), full = q.dataset.q, dur = Math.min(1100, full.length * 24), t0 = performance.now();
    f.classList.remove("done"); f.classList.add("typing");
    q.textContent = "";
    const step = (now) => {
      if (!q.isConnected) return;
      const k = Math.min(1, (now - t0) / dur);
      q.textContent = full.slice(0, Math.round(full.length * k));
      if (k < 1) requestAnimationFrame(step);
      else setTimeout(() => { f.classList.remove("typing"); f.classList.add("done"); }, 180);
    };
    requestAnimationFrame(step);
  }
  // pratinjau pertama baru diputar saat bagian kurikulum terlihat
  let curSeen = false;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((es, o) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      curSeen = true; o.disconnect();
      const li = $(`#lv-${curLevel} .ss.open`);
      if (li) play(li);
    }), { threshold: 0.3 }).observe($("#levels"));
  } else curSeen = true;
  function openSession(level, i, fromStack) {
    openSess[level] = i;
    const panel = $(`#lv-${level}`), items = $$(".ss", panel);
    items.forEach((li, k) => {
      const on = k === i;
      li.classList.toggle("open", on);
      $(".ss-h", li).setAttribute("aria-expanded", on);
      $(".ss-in", li).inert = !on;
    });
    syncStack();
    if (items[i]) {
      play(items[i]);
      if (fromStack && innerWidth < 900) items[i].scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
    }
  }
  $("#levels").addEventListener("click", (e) => {
    const btn = e.target.closest(".ss-h");
    if (btn) openSession(btn.closest(".level").dataset.level, +btn.dataset.ss);
  });
  $("#levels").addEventListener("pointerover", (e) => {
    const btn = e.target.closest(".ss-h");
    if (window.Stack3D) window.Stack3D.hover(btn ? +btn.dataset.ss : null);
  });
  $("#levels").addEventListener("pointerleave", () => window.Stack3D && window.Stack3D.hover(null));
  function syncStack() { if (window.Stack3D) window.Stack3D.set(curLevel, openSess[curLevel]); }
  document.addEventListener("stack3d-ready", syncStack);
  document.addEventListener("stack3d-pick", (e) => {
    const { level, session } = e.detail;
    if (level !== curLevel) { selectLevel(level); setRadio("level", level); }
    if (session != null) openSession(level, session, true);
  });
  const tabs = $("#lvtabs"), tabBtns = $$('[role="tab"]', tabs);
  function selectLevel(level, focus) {
    const i = LEVELS.indexOf(level);
    if (i < 0) return;
    const changed = curLevel !== level;
    curLevel = level;
    tabs.style.setProperty("--i", i);
    tabBtns.forEach((b, j) => { b.setAttribute("aria-selected", j === i); b.tabIndex = j === i ? 0 : -1; });
    $$(".level").forEach((p) => {
      const on = p.dataset.level === level;
      if (on && p.hidden) {
        p.hidden = false;
        [...$$(".lv-meta > *", p), ...$$(".sessions > li", p)].forEach((el, k) => el.style.setProperty("--k", k));
        p.classList.remove("enter"); void p.offsetWidth; p.classList.add("enter");
      } else if (!on) p.hidden = true;
    });
    syncStack();
    if (changed && curSeen) { const li = $(`#lv-${level} .ss.open`); if (li) setTimeout(() => play(li), reduce ? 0 : 420); }
    if (focus) tabBtns[i].focus();
  }
  tabBtns.forEach((b, i) => {
    b.addEventListener("click", () => { selectLevel(b.dataset.level); setRadio("level", b.dataset.level); });
    b.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      selectLevel(LEVELS[(i + d + 3) % 3], true);
    });
  });

  /* ---------- API ---------- */
  const api = LIVE ? liveApi() : demoApi();
  function liveApi() {
    const timed = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(t("err.net"))), ms))]);
    const get = async (params) => {
      const u = new URL(C.APPS_SCRIPT_URL);
      Object.entries(params).forEach(([k, v]) => u.searchParams.set(k, v));
      return (await timed(fetch(u.toString()), 30000)).json();
    };
    const post = async (body) => (await timed(fetch(C.APPS_SCRIPT_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) }), 60000)).json();
    return {
      info: () => get({ action: "info" }),
      month: (ym, pkg, level) => get({ action: "month", ym, package: pkg, level: level || "" }),
      batches: (level) => get({ action: "batches", level }),
      options: (code, email) => post({ action: "options", code, email }),
      makeup: (code, email, n, batch) => post({ action: "makeup", code, email, n, batch }),
      move: (code, email, batch) => post({ action: "move", code, email, batch }),
      upgrade: (code, email) => post({ action: "upgrade", code, email }),
      book: (b) => post(Object.assign({ action: "book" }, b)),
      manage: (code, email) => post({ action: "manage", code, email }),
      add: (code, email, sessions) => post({ action: "add", code, email, sessions }),
      drop: (code, email, start) => post({ action: "drop", code, email, start }),
      cancel: (code, email) => post({ action: "cancel", code, email }),
    };
  }
  function demoApi() {
    // Contoh lokal kalau APPS_SCRIPT_URL kosong. Kursi terisi dibuat acak supaya tampilan bisa dicoba.
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const hash = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
    return {
      info: async () => { await wait(250); return { ok: true, demo: true, earlyBird: { quota: 8, used: 0, left: 8 }, prices: PRICES, rules: RULES }; },
      batches: async (level) => {
        await wait(300);
        const out = [];
        for (let k = 0; k < 2; k++) {
          const d0 = new Date(Date.now() + (5 + k * 2) * 864e5), ymd = ymdOf(d0), tm = k ? "19:30" : "09:00";
          const sessions = [0, 1, 2, 3].map((w) => { const s = new Date(wib(ymd, tm).getTime() + w * 7 * 864e5).toISOString(); return { start: s, n: w + 1, title: "", taken: k ? [] : [2], held: [] }; });
          out.push({ id: "DEMO-B0" + (k + 1), title: `${t("lv." + level)} · Batch 0${k + 1}`, no: k + 1, level, slot: tm, bucket: k ? "evening" : "day", seats: 4, sessions,
            seatsLeft: k ? 4 : 3, pkgFree: k ? [1, 2, 3, 4] : [1, 3, 4], trialFree: k ? [1, 2, 3, 4] : [1, 3, 4], canPackage: true, canTrial: true, next: null });
        }
        return { ok: true, level, batches: out };
      },
      options: async () => ({ ok: true, makeup: {}, move: [] }),
      makeup: async () => ({ ok: false, error: "Demo" }),
      move: async () => ({ ok: false, error: "Demo" }),
      upgrade: async () => ({ ok: false, error: "Demo" }),
      month: async (ym, pkg, level) => {
        await wait(350);
        const [y, m] = ym.split("-").map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const min = Math.max(Date.now() + RULES.leadHours * 36e5, wib(RULES.start, "00:00").getTime());
        const days = [];
        for (let d = 1; d <= n; d++) {
          const ymd = `${ym}-${String(d).padStart(2, "0")}`, dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
          if (pkg === "semi" && !(RULES.levelDays[dow] || []).includes(level)) continue;
          const semiT = dow === 0 || dow === 6 ? RULES.weekendTimes : RULES.weekdayTimes;
          const mins = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3));
          const flex = [];
          for (let mm = mins(RULES.privateFirst); mm <= mins(RULES.privateLast); mm += 30) if (!semiT.some((x) => Math.abs(mins(x) - mm) < 105)) flex.push(String(Math.floor(mm / 60)).padStart(2, "0") + ":" + String(mm % 60).padStart(2, "0"));
          const times = pkg === "semi" ? semiT : flex;
          const slots = times.map((tm) => {
            const s = wib(ymd, tm);
            if (s.getTime() < min) return null;
            const h = hash(ymd + tm + level), taken = pkg === "semi" ? [1, 2, 3, 4].filter((k) => (h >> k) % 3 === 0) : [];
            if (pkg !== "semi" && h % 4 === 0) return null;
            return { start: s.toISOString(), time: tm, level, taken, seats: pkg === "semi" ? 4 : 1, open: taken.length < 4 };
          }).filter(Boolean);
          if (slots.length) days.push({ date: ymd, slots });
        }
        return { ok: true, ym, days };
      },
      book: async (b) => {
        await wait(600);
        const code = "DEMO-" + Math.random().toString(36).slice(2, 6).toUpperCase();
        if (b.package === "custom") return { ok: true, code, status: "quote", package: "custom", sessions: b.sessions, credits: 1 };
        const per = b.package === "semi" ? PRICES.semiEarly : PRICES.private;
        return { ok: true, code, status: "pending", package: b.package, level: b.level, earlyBird: b.package === "semi", perSession: per, total: per * SESSIONS,
          deadline: new Date(Date.now() + 864e5).toISOString(), credits: SESSIONS, sessions: b.sessions };
      },
      manage: async () => ({ ok: false, error: "Demo", reason: "auth" }),
      add: async () => ({ ok: false, error: "Demo" }),
      drop: async () => ({ ok: false, error: "Demo" }),
      cancel: async () => ({ ok: true }),
    };
  }
  const errText = (r) => (r && r.reason === "full" ? (LANG === "id" && r.error ? r.error : t("err.full")) : r && (r.reason === "week" || r.reason === "need") ? (LANG === "id" && r.error ? r.error : t(r.reason === "week" ? "err.week" : "err.need", { w: RULES.perWeek, n: SESSIONS, have: "" })) : r && r.reason === "slot" ? (LANG === "id" && r.error ? r.error : t("err.slot")) : r && r.reason === "auth" ? t("manage.auth") : (r && r.error) || t("err.net"));

  /* ---------- pricing + early-bird ---------- */
  let INFO = null;
  function paintPricing() {
    const known = !!(INFO && !INFO.failed);
    const q = known ? INFO.earlyBird.quota : C.EARLY_BIRD_QUOTA || 8;
    const left = known ? INFO.earlyBird.left : q;
    const open = left > 0;
    $("#p-semi").textContent = rp(open ? PRICES.semiEarly : PRICES.semi);
    const old = $("#p-semi-old"); old.textContent = rp(PRICES.semi); old.hidden = !open;
    $("#p-private").textContent = rp(PRICES.private);
    $("#p-custom").textContent = `${rpShort(PRICES.customMin)}-${rpShort(PRICES.customMax).replace("Rp", "")}`;
    $("#t-semi").textContent = open ? t("semi.totalEarly", { total: rp(PRICES.semiEarly * SESSIONS), normal: rp(PRICES.semi) }) : t("semi.total", { total: rp(PRICES.semi * SESSIONS) });
    $("#t-private").textContent = t("priv.total", { total: rp(PRICES.private * SESSIONS) });
    $("#seats-text").innerHTML = !known ? t("early.unknown", { q }) : open ? t("early.left", { left, q, normal: rp(PRICES.semi) }) : t("early.gone");
    const ticks = $("#ticks");
    if (known) {
      const used = q - left;
      ticks.innerHTML = Array.from({ length: q }, (_, k) => `<i class="${k < used ? "taken" : ""}" style="--k:${k}"></i>`).join("");
      if (!ticks.dataset.popped) { ticks.dataset.popped = 1; ticks.classList.add("pop"); }
    }
  }
  const earlyOpen = () => !(INFO && !INFO.failed && INFO.earlyBird.left <= 0);

  /* ---------- booking state ---------- */
  const form = $("#bk");
  const B = { step: 1, pkg: "semi", level: "beginner", last: null };
  function setRadio(name, value) {
    const r = $(`input[name="${name}"][value="${value}"]`, form);
    if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); }
  }
  function segIndex(seg) { seg.style.setProperty("--i", Math.max(0, $$("input", seg).findIndex((x) => x.checked))); }
  $$(".panel .seg").forEach((seg) => { segIndex(seg); seg.addEventListener("change", () => segIndex(seg)); });

  function paintWeek() {
    if (B.pkg === "semi") { $("#week").innerHTML = `<p class="week-times">${t("week.semi")}</p>`; return; }
    if (B.pkg === "trial") { $("#week").innerHTML = `<p class="week-times">${t("week.trial", { price: rp(PRICES.trial || 250000) })}</p>`; return; }
    $("#week").innerHTML = `<p class="week-times">${t("week.private", { from: hmStr(RULES.privateFirst), to: hmStr(RULES.privateLast) })}</p>`;
  }


  /* ---------- picker: calendar + seats ---------- */
  function Picker(root, opts) {
    const S = { ym: null, cache: {}, loading: {}, day: null, open: null, anim: null, picks: [], err: "", dir: 0 };
    const pkg = () => opts.pkg(), level = () => (pkg() === "custom" ? "" : opts.level());
    const max = () => opts.max();
    const existing = () => (opts.existing ? opts.existing() : []);
    const minYm = () => { const now = ymOf(new Date()); return RULES.start.slice(0, 7) > now ? RULES.start.slice(0, 7) : now; };
    const key = () => `${pkg()}|${level()}|${S.ym}`;
    S.ym = minYm();

    async function load(ym) {
      const k = `${pkg()}|${level()}|${ym}`;
      if (S.cache[k] || S.loading[k]) return;
      S.loading[k] = true;
      try {
        const r = await api.month(ym, pkg(), level());
        if (!r.ok) throw new Error(r.error);
        S.cache[k] = r;
      } catch (e) { S.cache[k] = { error: true }; }
      S.loading[k] = false;
      if (k === key()) { autoDay(); render(); }
    }
    function autoDay() {
      const data = S.cache[key()];
      if (!data || data.error) return;
      if (S.day && data.days.some((d) => d.date === S.day)) return;
      const ex = existing();
      const d = data.days.find((x) => x.slots.some((s) => s.open && !ex.includes(new Date(s.start).getTime()))) || data.days[0];
      S.day = d ? d.date : null;
      S.open = null;
    }
    const pickOf = (start) => S.picks.find((p) => p.start === start);
    const weekCount = (d) => { const w = weekOf(d); return S.picks.filter((p) => weekOf(p.start) === w).length + existing().filter((k) => weekOf(k) === w).length; };

    function slotHtml(s) {
      const mine = pickOf(s.start), done = existing().includes(new Date(s.start).getTime());
      const extra = s.extra ? `<span class="tag">${t("slot.extra")}</span>` : "";
      if (pkg() !== "semi") {
        return `<div class="slot"><div class="slot-row static"><span class="slot-time">${hm(s.start)}</span><span class="slot-meta"><small>${done ? t("slot.already") : t("slot.solo")}</small></span>
          ${done ? "" : `<button type="button" class="grab${mine ? " on" : ""}" data-take="${s.start}" data-f="take-${s.start}" aria-pressed="${!!mine}">${mine ? "✓ " + t("slot.picked") : t("slot.take")}</button>`}</div></div>`;
      }
      const taken = s.taken.length, open = s.open && !done;
      const held = s.held || [];
      const bar = Array.from({ length: s.seats }, (_, i) => `<i class="${held.includes(i + 1) ? "h" : s.taken.includes(i + 1) ? "t" : mine && Number(mine.seat) === i + 1 ? "m" : ""}"></i>`).join("");
      const isOpen = S.open === s.start && open;
      const seats = Array.from({ length: s.seats }, (_, i) => {
        const n = i + 1, tk = s.taken.includes(n), hd = held.includes(n), me = mine && Number(mine.seat) === n;
        return `<button type="button" class="seat${tk ? (hd ? " held" : " taken") : ""}${me ? " mine" : ""}" data-seat="${n}" data-start="${s.start}" data-f="seat-${s.start}-${n}"${tk ? " disabled" : ""}
          aria-pressed="${!!me}" aria-label="${esc(t(hd ? "seat.ariaHeld" : tk ? "seat.ariaTaken" : "seat.aria", { n }))}" style="--k:${i}"><span>${n}</span></button>`;
      }).join("");
      return `<div class="slot${open ? "" : " is-full"}${isOpen ? " expanded" : ""}${isOpen && S.anim === s.start ? " anim" : ""}">
        <button type="button" class="slot-row" data-slot="${s.start}" data-f="slot-${s.start}" aria-expanded="${isOpen}"${open ? "" : " disabled"}>
          <span class="slot-time">${hm(s.start)}</span>
          <span class="slot-meta"><span class="seatbar" aria-hidden="true">${bar}</span><small>${done ? t("slot.already") : open ? t("slot.taken", { n: taken, max: s.seats }) : t("slot.full")}</small></span>
          ${extra}${mine ? `<span class="tag mine">${t("slot.yours", { n: mine.seat })}</span>` : open ? '<span class="chev" aria-hidden="true"></span>' : ""}
        </button>
        ${isOpen ? `<div class="seatmap"><p class="seatmap-h">${t("seat.pick")}</p><div class="desk">${t("seat.desk")}</div><div class="seats">${seats}</div>
          <p class="legend"><span><i></i>${t("seat.open")}</span><span><i class="h"></i>${t("seat.held")}</span><span><i class="t"></i>${t("seat.taken")}</span><span><i class="m"></i>${t("seat.mine")}</span></p></div>` : ""}
      </div>`;
    }

    function render() {
      const data = S.cache[key()], loading = S.loading[key()];
      const [y, m] = S.ym.split("-").map(Number);
      const first = new Date(Date.UTC(y, m - 1, 1, 12));
      const nDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const offset = (first.getUTCDay() + 6) % 7;
      const today = ymdOf(new Date());
      const dows = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(loc(), { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + i, 12))));
      let cells = "";
      for (let i = 0; i < offset; i++) cells += '<span class="d pad"></span>';
      for (let d = 1; d <= nDays; d++) {
        const date = `${S.ym}-${String(d).padStart(2, "0")}`;
        const info = data && data.days ? data.days.find((x) => x.date === date) : null;
        const anyOpen = info && info.slots.some((s) => s.open);
        const picked = S.picks.some((p) => ymdOf(p.start) === date);
        const wkFull = pkg() !== "custom" && !picked && weekCount(date + "T12:00:00+07:00") >= RULES.perWeek;
        const dots = !info ? "" : pkg() !== "semi" ? '<span class="dots"><b></b></span>' : `<span class="dots">${info.slots.map((s) => `<b class="${s.open ? (s.taken.length ? "some" : "") : "full"}"></b>`).join("")}</span>`;
        cells += `<button type="button" class="d${info ? " has" : ""}${info && !anyOpen ? " full" : ""}${date === S.day ? " sel" : ""}${picked ? " picked" : ""}${wkFull ? " wkfull" : ""}${date === today ? " today" : ""}"
          data-day="${date}" data-f="day-${date}" ${info ? "" : "disabled"} aria-pressed="${date === S.day}" aria-label="${esc(dayLong(date + "T12:00:00+07:00"))}"><span class="n">${d}</span>${dots}</button>`;
      }
      let dayHtml;
      if (!data || loading) dayHtml = `<p class="day-msg">${t("cal.loading")}</p>`;
      else if (data.error) dayHtml = `<p class="day-msg">${t("cal.error")} <button type="button" class="link" data-act="retry">${t("cal.retry")}</button></p>`;
      else if (!data.days.length) dayHtml = `<p class="day-msg">${t("cal.empty")} <button type="button" class="link" data-act="next">${t("cal.nextMonth")} →</button></p>`;
      else if (!S.day) dayHtml = `<p class="day-msg">${t("cal.pickDay")}</p>`;
      else {
        const info = data.days.find((x) => x.date === S.day);
        const head = `<h4 class="day-h">${esc(dayLong(S.day + "T12:00:00+07:00"))}</h4>`;
        if (pkg() !== "semi") {
          const ex = existing();
          const chipsT = (info ? info.slots : []).map((s) => {
            const on = !!pickOf(s.start), done = ex.includes(new Date(s.start).getTime());
            return `<button type="button" class="tm${on ? " on" : ""}" data-take="${s.start}" data-f="take-${s.start}" aria-pressed="${on}"${done ? " disabled" : ""}>${hm(s.start)}</button>`;
          }).join("");
          const wa = waLink(t("wa.request", { date: dayLong(S.day + "T12:00:00+07:00") }));
          dayHtml = `${head}<p class="tm-h">${t("slot.flex")}</p><div class="tms" role="group">${chipsT}</div>
            ${wa ? `<p class="req">${t("slot.request")} <a class="link" href="${wa}" target="_blank" rel="noopener">${t("slot.requestLink")} <span class="arr" aria-hidden="true">→</span></a></p>` : ""}`;
        } else dayHtml = `${head}<div class="slots">${info ? info.slots.map(slotHtml).join("") : ""}</div>`;
      }
      const label = new Intl.DateTimeFormat(loc(), { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
      const chips = S.picks.map((p) => `<li class="chip${p.fresh ? " fresh" : ""}"><span>${esc(dayShort(p.start))}, ${hm(p.start)}${isSeat(p.seat) ? " · " + t("tray.seat", { n: p.seat }) : ""}</span>
        <button type="button" class="x" data-rm="${p.start}" data-f="rm-${p.start}" aria-label="${esc(t("tray.remove"))}">×</button></li>`).join("");
      const later = "";
      const prog = `<span class="prog" aria-hidden="true">${Array.from({ length: max() }, (_, i) => `<i class="${i < S.picks.length ? "on" : ""}"></i>`).join("")}</span>`;
      const focusKey = document.activeElement && root.contains(document.activeElement) ? document.activeElement.dataset.f : null;
      root.innerHTML = `<div class="picker">
        <div class="cal">
          <div class="cal-head">
            <button type="button" class="nav" data-act="prev" data-f="prev" aria-label="${esc(t("cal.prev"))}"${S.ym <= minYm() ? " disabled" : ""}>‹</button>
            <b aria-live="polite">${esc(label)}</b>
            <button type="button" class="nav" data-act="next" data-f="next" aria-label="${esc(t("cal.next"))}">›</button>
          </div>
          <div class="cal-dow" aria-hidden="true">${dows.map((x) => `<span>${x}</span>`).join("")}</div>
          <div class="cal-grid${loading || !data ? " loading" : ""}${S.dir ? (S.dir > 0 ? " from-r" : " from-l") : ""}">${cells}</div>
        </div>
        <div class="day">${dayHtml}</div>
      </div>
      <div class="tray">
        <div class="tray-head"><b>${t("tray.h")}</b><span>${prog}${t("tray.count", { n: S.picks.length, max: max() })}</span></div>
        ${S.picks.length ? `<ul class="chips">${chips}</ul>` : `<p class="tray-empty">${t("tray.empty")}</p>`}
        ${later}<p class="err" role="alert">${esc(S.err)}</p>
      </div>`;
      S.dir = 0; S.anim = null;
      S.picks.forEach((p) => delete p.fresh);
      if (focusKey) { const el = root.querySelector(`[data-f="${CSS.escape(focusKey)}"]`); if (el) el.focus({ preventScroll: true }); }
      if (!data && !loading) load(S.ym);
    }

    function pick(start, seat) {
      S.err = "";
      const cur = pickOf(start);
      if (cur) { if (cur.seat === seat && pkg() !== "semi") S.picks = S.picks.filter((p) => p !== cur); else cur.seat = seat; }
      else if (S.picks.length >= max()) { S.err = t("err.max", { max: max() }); render(); return; }
      else if (pkg() !== "custom" && weekCount(start) >= RULES.perWeek) { S.err = t("err.week", { w: RULES.perWeek }); render(); return; }
      else S.picks.push({ start, seat, fresh: true });
      S.picks.sort((a, b) => new Date(a.start) - new Date(b.start));
      if (pkg() === "semi") S.open = null;
      render(); opts.onChange && opts.onChange();
    }

    root.addEventListener("click", (e) => {
      const el = e.target.closest("[data-act],[data-day],[data-slot],[data-seat],[data-take],[data-rm]");
      if (!el || el.disabled) return;
      if (el.dataset.act === "prev" || el.dataset.act === "next") {
        const d = el.dataset.act === "next" ? 1 : -1;
        S.ym = addYm(S.ym, d); S.dir = d; S.day = null; S.open = null; S.err = "";
        render(); autoDay(); render();
        load(addYm(S.ym, 1));
      } else if (el.dataset.act === "retry") { delete S.cache[key()]; render(); }
      else if (el.dataset.day) { S.day = el.dataset.day; S.open = null; render(); }
      else if (el.dataset.slot) { S.open = S.open === el.dataset.slot ? null : el.dataset.slot; S.anim = S.open; render(); }
      else if (el.dataset.seat) pick(el.dataset.start, Number(el.dataset.seat));
      else if (el.dataset.take) pick(el.dataset.take, pkg() === "private" ? "Privat" : "Custom");
      else if (el.dataset.rm) { S.picks = S.picks.filter((p) => p.start !== el.dataset.rm); S.err = ""; render(); opts.onChange && opts.onChange(); }
    });

    return {
      render,
      picks: () => S.picks.map((p) => ({ start: p.start, seat: p.seat })),
      reset() { S.cache = {}; S.loading = {}; S.picks = []; S.day = null; S.open = null; S.err = ""; S.ym = minYm(); render(); opts.onChange && opts.onChange(); },
      clear() { S.picks = []; S.err = ""; S.open = null; render(); opts.onChange && opts.onChange(); },
      invalidate() { S.cache = {}; S.loading = {}; render(); },
      error(msg) { S.err = msg; render(); },
      dropPicks(starts) { S.picks = S.picks.filter((p) => !starts.includes(p.start)); render(); },
    };
  }

  /* ---------- batch picker: kelas semi-privat & sesi coba ---------- */
  function BatchPicker(root, opts) {
    const S = { cache: {}, loading: {}, open: undefined, sel: null, err: "", pop: null, off: null, enter: null }; // open undefined = buka otomatis batch pertama yang tersedia
    const mode = () => opts.mode(), level = () => opts.level();
    const avail = (b) => (mode() === "trial" ? b.canTrial : b.canPackage);
    const freeSeats = (b) => (mode() === "trial" ? b.trialFree : b.pkgFree);
    async function load() {
      const lv = level();
      if (S.cache[lv] || S.loading[lv]) return;
      S.loading[lv] = true;
      try { const r = await api.batches(lv); if (!r.ok) throw new Error(r.error); S.cache[lv] = r.batches; }
      catch (e) { S.cache[lv] = { error: true }; }
      S.loading[lv] = false;
      if (lv === level()) { S.enter = S.open === undefined ? "auto" : S.enter; render(); }
    }
    function seatsHtml(b) {
      const free = freeSeats(b), s1 = b.sessions[0];
      const held = new Set(mode() === "trial" ? s1.held : b.sessions.flatMap((x) => x.held));
      return Array.from({ length: b.seats }, (_, i) => {
        const n = i + 1, ok = free.includes(n), hd = !ok && held.has(n), me = S.sel && S.sel.batch === b.id && S.sel.seat === n;
        const cls = `chair${!ok ? (hd ? " held" : " taken") : ""}${me ? " mine" : ""}${me && S.pop === b.id + n ? " pop" : ""}${!me && S.off === b.id + n ? " off" : ""}`;
        return `<button type="button" class="${cls}" data-bseat="${n}" data-b="${b.id}" data-f="bseat-${b.id}-${n}"${ok ? "" : " disabled"}
          aria-pressed="${!!me}" aria-label="${esc(t(hd ? "seat.ariaHeld" : ok ? "seat.aria" : "seat.ariaTaken", { n }))}" style="--k:${i}"><span class="sh"></span><span class="bk"></span><span class="st"><b>${n}</b></span><span class="num">${n}</span></button>`;
      }).join("");
    }
    function card(b, list) {
      const ok = avail(b), open = S.open === b.id, s1 = b.sessions[0];
      const free = freeSeats(b).length;
      const chosen = S.sel && S.sel.batch === b.id;
      const seatsTxt = !ok ? (mode() === "trial" && b.canPackage ? t("bt.trialClosed") : t("bt.full")) : free === 1 ? t("bt.leftOne") : t("bt.left", { n: free });
      const bar = Array.from({ length: b.seats }, (_, i) => `<i class="${freeSeats(b).includes(i + 1) ? "" : "t"}"></i>`).join("");
      const sess = b.sessions.map((x) => `<li class="${mode() === "trial" && x.n > 1 ? "dim" : ""}"><span class="n">${x.n}</span><span><b>${esc(t(`${PFX[b.level]}.s${x.n}.h`))}</b><small>${esc(dayShort(x.start))}, ${hm(x.start)} WIB${mode() === "trial" && x.n > 1 ? " · " + t("bt.later") : ""}</small></span></li>`).join("");
      let body = "";
      if (open) {
        body = `<div class="bt-body${ok ? "" : " one"}"><div class="bt-left"><p class="seatmap-h">${t("bt.schedule")}</p><ol class="bt-sess">${sess}</ol></div>`;
        if (ok) body += `<div class="seatmap"><p class="seatmap-h">${t("seat.pick")}</p>
          <div class="th3d${S.enter === b.id ? " enter" : ""}" data-th="${b.id}"><div class="row">${seatsHtml(b)}</div></div>
          <div class="trainer" aria-hidden="true"><i></i><span>${t("seat.desk")}</span></div>
          <p class="seat-hint" aria-live="polite">${chosen && S.sel.seat ? t("seat.again") : t("seat.tap")}</p>
          <p class="legend"><span><i></i>${t("seat.open")}</span><span><i class="h"></i>${t("seat.held")}</span><span><i class="t"></i>${t("seat.taken")}</span><span><i class="m"></i>${t("seat.mine")}</span></p></div>`;
        else {
          const nx = b.next ? list.find((x) => x.id === b.next.id) : null;
          body += `<div class="bt-full">${b.next ? `<p>${t("bt.fullNext", { title: esc(b.next.title), date: esc(dayShort(b.next.start)) })}</p>` : ""}
            <div class="bt-actions">${nx ? `<button type="button" class="btn" data-goto="${nx.id}">${t("bt.goNext")} <span class="arr" aria-hidden="true">→</span></button>` : ""}
            ${mode() === "semi" ? `<button type="button" class="link${chosen && S.sel.waitlist ? " on" : ""}" data-wait="${b.id}">${chosen && S.sel.waitlist ? "✓ " + t("bt.waitlistOn") : t("bt.waitlist")}</button>` : ""}</div></div>`;
        }
        body += `</div>`;
      }
      return `<article class="bt${open ? " open" : ""}${ok ? "" : " is-full"}${chosen ? " chosen" : ""}">
        <button type="button" class="bt-head" data-bt="${b.id}" data-f="bt-${b.id}" aria-expanded="${open}">
          <span class="bt-top"><b class="bt-title">${esc(b.title)}</b><em class="tag">${t("bucket." + b.bucket)}</em></span>
          <span class="bt-meta">${t("bt.start", { date: esc(dayLong(s1.start)), time: hm(s1.start) })}</span>
          <span class="bt-seats${ok && free <= 2 ? " hot" : ""}"><span class="seatbar" aria-hidden="true">${bar}</span>${seatsTxt}${chosen && S.sel.seat ? ` · <b>${t("tray.seat", { n: S.sel.seat })}</b>` : ""}</span>
          <span class="chev" aria-hidden="true"></span>
        </button>${body}</article>`;
    }
    function mount3d() {
      const host = root.querySelector(".th3d");
      if (!host || !window.Theater3D) return;
      const list = S.cache[level()], b = Array.isArray(list) ? list.find((x) => x.id === host.dataset.th) : null;
      if (!b) return;
      const free = freeSeats(b), s1 = b.sessions[0];
      const held = mode() === "trial" ? s1.held : [...new Set(b.sessions.flatMap((x) => x.held))];
      const taken = Array.from({ length: b.seats }, (_, i) => i + 1).filter((n) => !free.includes(n));
      window.Theater3D.mount(host, { batch: b.id, seats: b.seats, taken, held, mine: S.sel && S.sel.batch === b.id ? S.sel.seat || null : null });
    }
    document.addEventListener("theater3d-ready", () => mount3d());
    function render() {
      const list = S.cache[level()];
      if (Array.isArray(list) && S.open === undefined) { const f = list.find(avail); S.open = f ? f.id : null; if (S.enter === "auto") S.enter = S.open; }
      let html;
      if (!list || S.loading[level()]) html = `<div class="skel"><i></i><i></i></div>`;
      else if (list.error) html = `<p class="day-msg">${t("cal.error")} <button type="button" class="link" data-act="retry">${t("cal.retry")}</button></p>`;
      else if (!list.length) html = `<p class="day-msg">${t("bt.empty")}</p>`;
      else html = `<div class="bt-list">${list.map((b) => card(b, list)).join("")}</div>`;
      const focusKey = document.activeElement && root.contains(document.activeElement) ? document.activeElement.dataset.f : null;
      root.innerHTML = html + `<p class="err" role="alert">${esc(S.err)}</p>`;
      S.pop = S.off = S.enter = null;
      mount3d();
      if (focusKey) { const el = root.querySelector(`[data-f="${CSS.escape(focusKey)}"]`); if (el) el.focus({ preventScroll: true }); }
      if (!list && !S.loading[level()]) load();
    }
    root.addEventListener("click", (e) => {
      const el = e.target.closest("[data-bt],[data-bseat],[data-wait],[data-goto],[data-act]");
      if (!el || el.disabled) return;
      S.err = "";
      if (el.dataset.act === "retry") { delete S.cache[level()]; render(); return; }
      if (el.dataset.bt) { S.open = S.open === el.dataset.bt ? null : el.dataset.bt; S.enter = S.open; render(); return; }
      if (el.dataset.goto) { S.open = el.dataset.goto; render(); const c = root.querySelector(`[data-bt="${el.dataset.goto}"]`); if (c) c.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" }); return; }
      if (el.dataset.wait) { S.sel = S.sel && S.sel.waitlist && S.sel.batch === el.dataset.wait ? null : { batch: el.dataset.wait, waitlist: true }; }
      if (el.dataset.bseat) {
        const n = Number(el.dataset.bseat), same = S.sel && S.sel.batch === el.dataset.b && S.sel.seat === n;
        if (S.sel && S.sel.seat) S.off = S.sel.batch + S.sel.seat;
        S.sel = same ? null : { batch: el.dataset.b, seat: n }; // klik kursi yang sama lagi = batal
        if (!same) { S.pop = el.dataset.b + n; S.off = S.off === S.pop ? null : S.off; }
      }
      render(); opts.onChange && opts.onChange();
    });
    return {
      render,
      sel: () => S.sel,
      selBatch: () => { const list = S.cache[level()]; return S.sel && Array.isArray(list) ? list.find((b) => b.id === S.sel.batch) : null; },
      reset() { S.sel = null; S.open = undefined; S.err = ""; render(); opts.onChange && opts.onChange(); },
      invalidate() { S.cache = {}; S.loading = {}; S.open = undefined; render(); },
      error(msg) { S.err = msg; render(); },
      clear() { S.sel = null; S.err = ""; render(); opts.onChange && opts.onChange(); },
    };
  }

  const picker = Picker($("#picker"), { mode: "book", pkg: () => B.pkg, level: () => B.level, max: () => (B.pkg === "custom" ? 1 : SESSIONS), onChange: () => { paintSum(); paintRule(); $("#err1").textContent = ""; } });
  const bpicker = BatchPicker($("#bpicker"), { mode: () => B.pkg, level: () => B.level, onChange: () => { paintSum(); paintRule(); $("#err1").textContent = ""; } });
  const isBatch = () => B.pkg === "semi" || B.pkg === "trial";
  let lastPass = "";
  const passKey = () => (bpicker.sel() ? bpicker.sel().batch + "|" + (bpicker.sel().seat || "w") : "");
  const need = () => (B.pkg === "custom" ? 1 : SESSIONS);
  const bsel = () => bpicker.sel();
  const selOk = () => (isBatch() ? !!(bsel() && (bsel().seat || bsel().waitlist)) : picker.picks().length === need());
  function showPicker() { $("#picker").hidden = isBatch(); $("#bpicker").hidden = !isBatch(); }
  // tanda aturan di awal: batch (pilih 1 batch + kursi) atau privat/custom (pilih N jadwal, maks per minggu)
  function paintRule() {
    const ok = selOk();
    if (isBatch()) {
      const sb = bpicker.selBatch();
      $("#rule").innerHTML = `<span class="rule-dots" aria-hidden="true"><i class="${ok ? "on" : ""}"></i></span>
        <span>${bsel() && bsel().waitlist ? t("rule.wait") : t(B.pkg === "trial" ? "rule.trial" : "rule.semi")}</span>${ok && sb ? `<b class="pass${passKey() !== lastPass ? " fresh" : ""}">${esc(sb.title)}${bsel().seat ? " · " + t("tray.seat", { n: bsel().seat }) : ""}</b>` : `<b>${t("rule.pick")}</b>`}`;
      lastPass = passKey();
    } else {
      const n = picker.picks().length;
      $("#rule").innerHTML = `<span class="rule-dots" aria-hidden="true">${Array.from({ length: need() }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span>
        <span>${B.pkg === "custom" ? t("rule.custom") : t("rule.p", { n: need(), w: RULES.perWeek })}</span><b>${t("rule.count", { n, max: need() })}</b>`;
    }
    $("#rule").classList.toggle("ok", ok);
    $("#next1").classList.toggle("wait", !ok);
    $("#next1").setAttribute("aria-disabled", String(!ok));
    $("#reset1").hidden = isBatch() ? !bsel() : picker.picks().length === 0;
  }
  $("#reset1").addEventListener("click", () => (isBatch() ? bpicker.clear() : picker.clear()));

  form.addEventListener("change", (e) => {
    const el = e.target;
    if (el.name === "package") { B.pkg = el.value; $("#f-level").hidden = B.pkg === "custom"; showPicker(); paintWeek(); if (isBatch()) bpicker.reset(); else picker.reset(); paintRule(); paintSum(); }
    if (el.name === "level") { B.level = el.value; paintWeek(); if (isBatch()) bpicker.reset(); else picker.reset(); paintRule(); }
  });
  $$("[data-pick]").forEach((a) => a.addEventListener("click", () => { setRadio("package", a.dataset.pick); if (B.step !== 1) goStep(1, true); }));

  function priceLine() {
    if (isBatch() && bsel() && bsel().waitlist) return t("sum.wait");
    if (B.pkg === "trial") return t("sum.trial", { price: rp(PRICES.trial || 250000) });
    if (B.pkg === "custom") return t("sum.custom", { range: `${rpShort(PRICES.customMin)}-${rpShort(PRICES.customMax).replace("Rp", "")}` });
    const per = B.pkg === "private" ? PRICES.private : earlyOpen() ? PRICES.semiEarly : PRICES.semi;
    return t("sum.line", { per: rp(per), total: rp(per * SESSIONS) }) + (B.pkg === "semi" && earlyOpen() ? t("sum.early") : "");
  }
  function paintSum() { $("#sum").innerHTML = priceLine(); $("#sum2").innerHTML = priceLine(); }

  const stepsEl = $$("#steps li");
  // langkah di atas bisa diklik untuk mundur (atau maju kalau syaratnya sudah terpenuhi)
  stepsEl.forEach((li, i) => {
    li.tabIndex = 0; li.setAttribute("role", "button");
    const go = () => {
      if (B.step === 3 || i + 1 === B.step) return;
      if (i === 0) goStep(1, true);
      else if (i === 1 && B.step === 1) $("#next1").click();
    };
    li.addEventListener("click", go);
    li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });
  function goStep(n, back) {
    B.step = n;
    $$(".step", form).forEach((el) => {
      const on = Number(el.dataset.step) === n;
      el.hidden = !on;
      if (on) { el.classList.remove("in", "back-in"); void el.offsetWidth; el.classList.add("in"); if (back) el.classList.add("back-in"); }
    });
    stepsEl.forEach((li, i) => { li.classList.toggle("on", i === n - 1); li.classList.toggle("done", i < n - 1); li.classList.toggle("nav", n !== 3 && i < 2 && i !== n - 1); if (i === n - 1) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
    const top = form.getBoundingClientRect().top;
    if (top < 0 || top > innerHeight * 0.6) scrollTo(form);
  }

  function noteLabels() {
    const custom = B.pkg === "custom";
    $("#lbl-note").textContent = t(custom ? "f.topic" : "f.note");
    $("#f-note").placeholder = t(custom ? "f.topicPh" : "f.notePh");
  }
  $("#next1").addEventListener("click", () => {
    const have = picker.picks().length;
    if (isBatch() && !selOk()) { $("#err1").textContent = t("err.batch"); $("#rule").classList.remove("shake"); void $("#rule").offsetWidth; $("#rule").classList.add("shake"); return; }
    if (!isBatch() && have !== need()) { $("#err1").textContent = t("err.need", { n: need(), have }); $("#rule").classList.remove("shake"); void $("#rule").offsetWidth; $("#rule").classList.add("shake"); return; }
    $("#err1").textContent = "";
    noteLabels();
    goStep(2);
    setTimeout(() => $("#f-name").focus({ preventScroll: true }), 60);
  });
  $("#back2").addEventListener("click", () => goStep(1, true));

  function validate() {
    const rules = [
      ["#f-name", (v) => v.trim().length >= 2, "v.name"],
      ["#f-email", (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()), "v.email"],
      ["#f-wa", (v) => v.replace(/[^\d]/g, "").length >= 9, "v.wa"],
      ["#f-note", (v) => B.pkg !== "custom" || v.trim().length >= 5, "v.topic"],
    ];
    for (const [sel, ok, msg] of rules) {
      const el = $(sel), good = ok(el.value);
      el.setAttribute("aria-invalid", !good);
      if (!good) { $("#err2").textContent = t(msg); el.focus(); return false; }
    }
    $("#err2").textContent = "";
    return true;
  }
  $$("#f-name,#f-email,#f-wa,#f-note").forEach((el) => el.addEventListener("input", () => el.removeAttribute("aria-invalid")));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (B.step !== 2 || !validate()) return;
    const btn = $("#submit");
    btn.disabled = true; btn.textContent = t("btn.sending");
    const body = {
      package: B.pkg, level: B.pkg === "custom" ? "" : B.level, sessions: isBatch() ? [] : picker.picks(),
      batch: isBatch() && bsel() ? bsel().batch : "", seat: isBatch() && bsel() ? bsel().seat || "" : "", waitlist: !!(isBatch() && bsel() && bsel().waitlist),
      name: $("#f-name").value.trim(), email: $("#f-email").value.trim(), whatsapp: $("#f-wa").value.trim(), note: $("#f-note").value.trim(), website: form.website.value,
    };
    try {
      const r = await api.book(body);
      if (!r.ok) {
        if (r.reason === "slot" || r.reason === "full") { const pk = isBatch() ? bpicker : picker; pk.invalidate(); goStep(1, true); pk.error(errText(r)); }
        else $("#err2").textContent = errText(r);
        return;
      }
      B.last = { r, body }; bpicker.invalidate(); bpicker.clear();
      renderDone();
      goStep(3);
      $("#done").focus({ preventScroll: true });
      loadInfo();
    } catch (err) {
      $("#err2").textContent = (err && err.message) || t("err.net");
    } finally {
      btn.disabled = false; btn.textContent = t("btn.submit");
    }
  });

  const copyBtn = (value, label) => `<button type="button" class="copy" data-copy="${esc(value)}" aria-label="${esc(t("copy") + " " + label)}">${t("copy")}</button>`;
  const schedHtml = (sessions) => !sessions || !sessions.length ? "" : `<div class="sched"><p class="lbl">${t("done.sched")}</p><ul>${sessions.map((s) =>
    `<li>${s.n ? `<span class="sn">${t("sess.n", { n: s.n })} · ${esc(sessTitle(s))}</span>` : ""}<span>${esc(dayLong(s.start))}</span><span>${hm(s.start)} WIB${isSeat(s.seat) ? " · " + t("tray.seat", { n: s.seat }) : ""}</span></li>`).join("")}</ul></div>`;
  const sessTitle = (s, lv) => { const L = lv || (B.last && B.last.r.level) || (M.data && M.data.level) || B.level; return t(`${PFX[L] || "b"}.s${s.n}.h`); };
  const waBtn = (text, label) => { const href = waLink(text); return href ? `<a class="btn" href="${href}" target="_blank" rel="noopener">${label} <span class="arr" aria-hidden="true">→</span></a>` : ""; };

  // tombol utama: form bukti bayar dengan kode peserta sudah terisi. Cadangan: WhatsApp.
  function proofBtn(url, body, r) {
    if (url) return `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${t("done.proof")} <span class="arr" aria-hidden="true">→</span></a>`;
    return waBtn(t("wa.paid", { name: body ? body.name : "", code: r.code, total: rp(r.total) }), t("done.wa"));
  }

  function doneActions(r) {
    return `<div class="done-actions">
      <button type="button" class="link danger" data-act="cancel-booking">${t("btn.cancelBooking")}</button>
      <button type="button" class="link" data-act="again">${t("btn.again")} <span class="arr" aria-hidden="true">→</span></button></div>`;
  }
  function renderDone() {
    if (!B.last) return;
    const { r, body } = B.last, el = $("#done");
    if (B.last.cancelled) {
      el.innerHTML = `<div class="done"><h3>${t("cancel.h")}</h3><p>${t("cancel.p", { code: esc(r.code) })}</p>
        <div class="next"><button type="button" class="btn" data-act="again">${t("btn.again")} <span class="arr" aria-hidden="true">→</span></button></div></div>`;
      return;
    }
    if (r.status === "waitlist") {
      el.innerHTML = `<div class="done"><h3>${t("wait.h")}</h3><p>${t("wait.p", { code: esc(r.code), title: esc(r.batch ? r.batch.title : "") })}</p>${doneActions(r)}</div>`;
      return;
    }
    if (r.status === "quote") {
      el.innerHTML = `<div class="done"><h3>${t("quote.h")}</h3><p>${t("quote.p", { code: esc(r.code) })}</p>${schedHtml(r.sessions)}
        <div class="next">${waBtn(t("wa.quote", { name: body.name, code: r.code }), t("quote.wa"))}</div>${doneActions(r)}</div>`;
      return;
    }
    const Bk = C.BANK || {};
    const deadline = r.deadline ? `${dayLong(r.deadline)}, ${hm(r.deadline)} WIB` : "";
    const qris = C.QRIS_IMAGE ? `<figure class="qris"><img src="${esc(C.QRIS_IMAGE)}" alt="QRIS" width="320" height="320"></figure>` : "";
    const left = (r.credits || SESSIONS) - (r.sessions || []).length;
    el.innerHTML = `<div class="done">
      <h3>${t("done.h")}</h3>
      ${r.batch ? `<p class="bt-chip">${esc(r.batch.title)}</p>` : ""}
      <p>${t("done.p", { code: esc(r.code), deadline: esc(deadline) })}${r.earlyBird ? t("done.early") : ""}</p>
      <div class="pay"><dl class="rows">
        <div class="row"><dt>${t("pay.total")}</dt><dd class="big">${rp(r.total)}</dd>${copyBtn(String(r.total), t("pay.total"))}</div>
        <div class="row"><dt>${t("pay.bank")}</dt><dd>${esc(Bk.name)}</dd></div>
        <div class="row"><dt>${t("pay.acct")}</dt><dd class="mono">${esc(Bk.number)}</dd>${copyBtn(String(Bk.number || "").replace(/\s/g, ""), t("pay.acct"))}</div>
        <div class="row"><dt>${t("pay.holder")}</dt><dd>${esc(Bk.holder)}</dd></div>
        <div class="row"><dt>${t("pay.ref")}</dt><dd class="code">${esc(r.code)}</dd>${copyBtn(r.code, t("pay.ref"))}</div>
      </dl>${qris}</div>
      ${schedHtml(r.sessions)}
      ${r.package === "trial" ? `<p class="note">${t("done.trialNext")}</p>` : left > 0 && r.package === "private" ? `<p class="note">${t("done.left", { n: left })}</p>` : ""}
      <div class="next">${proofBtn(r.proofUrl, body, r)}<p>${t("done.after", { email: esc(body.email) })}</p></div>
      ${waLink() ? `<p class="req">${t("done.help")} <a class="link" href="${waLink(t("wa.general"))}" target="_blank" rel="noopener">WhatsApp <span class="arr" aria-hidden="true">→</span></a></p>` : ""}
      ${doneActions(r)}
    </div>`;
  }
  function startOver() {
    B.last = null; picker.clear(); form.reset();
    $$(".panel .seg").forEach(segIndex);
    B.pkg = "semi"; B.level = $('input[name="level"]:checked', form).value; $("#f-level").hidden = false;
    showPicker(); paintWeek(); bpicker.invalidate(); bpicker.reset(); picker.reset(); paintRule(); paintSum(); goStep(1, true);
  }
  $("#done").addEventListener("click", async (e) => {
    const act = e.target.closest("[data-act]");
    if (act && act.dataset.act === "again") { startOver(); return; }
    if (act && act.dataset.act === "cancel-booking") {
      if (!confirm(t("cancel.confirm"))) return;
      act.disabled = true;
      try {
        const r = await api.cancel(B.last.r.code, B.last.body.email);
        if (!r.ok) { alert(errText(r)); act.disabled = false; return; }
        B.last.cancelled = true; renderDone(); picker.invalidate(); loadInfo();
      } catch (err) { alert(t("err.net")); act.disabled = false; }
      return;
    }
    const b = e.target.closest(".copy");
    if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = t("copied"); b.classList.add("ok"); } catch (err) { /* clipboard ditolak */ }
    setTimeout(() => { b.textContent = t("copy"); b.classList.remove("ok"); }, 1600);
  });

  /* ---------- manage (atur jadwal) ---------- */
  const M = { code: "", email: "", data: null, picker: null, msg: "", err: "", opts: null, optsFor: null, swapN: null };
  const mToggle = $("#manage-toggle"), mBody = $("#manage-body");
  function openManage(scroll) {
    mBody.hidden = false; mToggle.setAttribute("aria-expanded", "true"); mToggle.classList.add("open");
    if (scroll) scrollTo($("#atur"));
  }
  mToggle.addEventListener("click", () => { if (mBody.hidden) openManage(); else { mBody.hidden = true; mToggle.setAttribute("aria-expanded", "false"); mToggle.classList.remove("open"); } });
  addEventListener("hashchange", () => { if (location.hash === "#atur") openManage(true); });

  $("#manage-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    M.code = $("#m-code").value.trim().toUpperCase(); M.email = $("#m-email").value.trim();
    if (!M.code || !M.email) { $("#m-err").textContent = t("manage.auth"); return; }
    const btn = $("#m-open"); btn.disabled = true;
    try {
      const r = await api.manage(M.code, M.email);
      if (!r.ok) { $("#m-err").textContent = errText(r); M.data = null; $("#manage-out").innerHTML = ""; return; }
      $("#m-err").textContent = ""; M.data = r; M.msg = ""; M.err = ""; renderManage();
    } catch (err) { $("#m-err").textContent = t("err.net"); }
    finally { btn.disabled = false; }
  });

  function renderManage() {
    const r = M.data, out = $("#manage-out");
    if (!r) { out.innerHTML = ""; return; }
    const dl = r.deadline ? `${dayLong(r.deadline)}, ${hm(r.deadline)} WIB` : "";
    const status = r.status === "paid" ? t("manage.paid") : r.status === "pending" ? t("manage.pending", { deadline: dl }) : r.status === "verify" ? t("manage.verify", { deadline: dl })
      : r.status === "quote" ? t("manage.quote") : r.status === "waitlist" ? t("manage.waitlist") : t("manage.closed");
    const live = r.status === "paid" || r.status === "pending" || r.status === "verify";
    const isB = !!r.batch, left = r.credits - r.sessions.length;
    // pilihan sesi pengganti & pindah batch dimuat sekali per data
    if (isB && live && M.optsFor !== r) { M.optsFor = r; M.opts = null; api.options(M.code, M.email).then((o) => { if (M.optsFor === r) { M.opts = o.ok ? o : { makeup: {}, move: [] }; renderManage(); } }).catch(() => {}); }
    const opts = M.opts;
    const sessLi = (s) => {
      const label = `${s.n ? `<b>${t("sess.n", { n: s.n })} · ${esc(sessTitle(s, r.level))}</b><br>` : ""}${esc(dayLong(s.start))} · ${hm(s.start)} WIB${isSeat(s.seat) ? " · " + t("tray.seat", { n: s.seat }) : ""}${s.type === "Pengganti" ? ` <em class="tag">${t("manage.makeup")}</em>` : ""}`;
      let act = "";
      if (isB && live && s.n) {
        const alt = opts && opts.makeup ? opts.makeup[s.n] || [] : null;
        act = alt === null ? "" : alt.length ? `<button type="button" class="link" data-mk="${s.n}" aria-expanded="${M.swapN === s.n}">${t("manage.swap")}</button>` : `<small>${t("manage.swapNone")}</small>`;
      } else if (live && s.canDrop) act = `<button type="button" class="link danger" data-drop="${s.start}">${t("manage.drop")}</button>`;
      else if (!isB && !s.canDrop) act = `<small>${t("manage.noDrop")}</small>`;
      const swap = isB && M.swapN === s.n && opts && opts.makeup[s.n] ? `<div class="m-opts"><p>${t("manage.swapH", { n: s.n })}</p>${opts.makeup[s.n].map((o) =>
        `<button type="button" class="m-opt" data-mkdo="${s.n}|${o.batch}"><b>${esc(o.title)}</b><span>${esc(dayLong(o.start))} · ${hm(o.start)} WIB</span></button>`).join("")}</div>` : "";
      return `<li><span>${label}</span>${act}${swap}</li>`;
    };
    const moveHtml = isB && live && r.package === "semi" && opts && opts.move && opts.move.length ? `<div class="m-block"><h4>${t("manage.moveH")}</h4><p>${t("manage.moveP")}</p>
      <div class="m-opts">${opts.move.map((o) => `<button type="button" class="m-opt" data-mv="${o.batch}" data-mvt="${esc(o.title)}"><b>${esc(o.title)}</b><span>${t("bt.start", { date: esc(dayLong(o.start)), time: hm(o.start) })} · ${t("bt.left", { n: o.free })}</span></button>`).join("")}</div></div>` : "";
    const estDue = Math.max(0, (earlyOpen() ? PRICES.semiEarly : PRICES.semi) * SESSIONS - (r.paid || 0));
    const upHtml = r.canUpgrade ? `<div class="m-block hl"><h4>${t("manage.upH")}</h4><p>${t("manage.upP", { due: rp(estDue) })}</p><button type="button" class="btn" data-up="1">${t("manage.upBtn")} <span class="arr" aria-hidden="true">→</span></button></div>` : "";
    out.innerHTML = `<div class="m-res">
      <h4>${t("manage.hi", { name: esc(r.name) })}</h4>
      ${r.batch ? `<p class="bt-chip">${esc(r.batch.title)}</p>` : ""}
      <p class="m-status">${status}${r.status !== "waitlist" ? " " + t("manage.count", { used: r.sessions.length, credits: r.credits }) : ""}${r.status === "pending" && r.due && r.paid ? " " + t("manage.due", { due: rp(r.due) }) : ""}</p>
      ${r.status === "pending" && r.proofUrl ? `<div class="next">${proofBtn(r.proofUrl, null, r)}</div>` : ""}
      <p class="err" role="alert">${esc(M.err)}</p>
      <p class="sum ok">${esc(M.msg)}</p>
      ${r.sessions.length ? `<ul class="m-list">${r.sessions.map(sessLi).join("")}</ul>` : ""}
      ${upHtml}${moveHtml}
      ${live && r.package === "private" ? (left > 0 ? `<h4 class="m-add">${t("manage.add")}</h4><div id="m-picker"></div>
        <div class="foot"><button type="button" class="btn" id="m-save">${t("manage.save")}</button></div>` : `<p class="note">${t("manage.full")}</p>`) : ""}
      ${["pending", "verify", "quote", "waitlist"].includes(r.status) && !r.paid ? `<div class="done-actions"><button type="button" class="link danger" data-mcancel="1">${t("btn.cancelBooking")}</button></div>` : ""}
    </div>`;
    if (live && left > 0 && r.package === "private") {
      M.picker = Picker($("#m-picker"), { mode: "manage", pkg: () => r.package, level: () => r.level, max: () => r.credits - r.sessions.length,
        existing: () => r.sessions.map((s) => new Date(s.start).getTime()) });
      M.picker.render();
      $("#m-save").addEventListener("click", saveManage);
    }
  }
  async function saveManage() {
    const picks = M.picker.picks();
    if (!picks.length) { M.picker.error(t("err.none")); return; }
    const btn = $("#m-save"); btn.disabled = true; btn.textContent = t("btn.sending");
    try {
      const r = await api.add(M.code, M.email, picks);
      if (!r.ok) { if (r.reason === "slot") M.picker.invalidate(); M.picker.error(errText(r)); return; }
      M.data = r; M.msg = t("manage.saved"); renderManage(); picker.invalidate();
    } catch (err) { M.picker.error(t("err.net")); }
    finally { const b = $("#m-save"); if (b) { b.disabled = false; b.textContent = t("manage.save"); } }
  }
  $("#manage-out").addEventListener("click", async (e) => {
    const mk = e.target.closest("[data-mk]"), mkdo = e.target.closest("[data-mkdo]"), mv = e.target.closest("[data-mv]"), up = e.target.closest("[data-up]");
    const run = async (el, call) => {
      el.disabled = true;
      try { const r = await call(); if (!r.ok) { M.err = errText(r); renderManage(); return; } M.data = r; M.err = ""; M.swapN = null; M.msg = t("manage.saved"); renderManage(); bpicker.invalidate(); loadInfo(); }
      catch (err) { M.err = t("err.net"); renderManage(); }
    };
    if (mk) { M.swapN = M.swapN === Number(mk.dataset.mk) ? null : Number(mk.dataset.mk); renderManage(); return; }
    if (mkdo) { const [n, batch] = mkdo.dataset.mkdo.split("|"); if (!confirm(t("manage.swapConfirm", { n }))) return; return run(mkdo, () => api.makeup(M.code, M.email, Number(n), batch)); }
    if (mv) { if (!confirm(t("manage.moveConfirm", { title: mv.dataset.mvt }))) return; return run(mv, () => api.move(M.code, M.email, mv.dataset.mv)); }
    if (up) { if (!confirm(t("manage.upConfirm"))) return; return run(up, () => api.upgrade(M.code, M.email)); }
    const mc = e.target.closest("[data-mcancel]");
    if (mc) {
      if (!confirm(t("cancel.confirm"))) return;
      mc.disabled = true;
      try {
        const r = await api.cancel(M.code, M.email);
        if (!r.ok) { M.err = errText(r); renderManage(); return; }
        M.data = r; M.msg = ""; M.err = ""; renderManage(); picker.invalidate(); loadInfo();
      } catch (err) { M.err = t("err.net"); renderManage(); }
      return;
    }
    const b = e.target.closest("[data-drop]");
    if (!b) return;
    if (!confirm(t("manage.confirmDrop", { date: `${dayLong(b.dataset.drop)}, ${hm(b.dataset.drop)}` }))) return;
    b.disabled = true;
    try {
      const r = await api.drop(M.code, M.email, b.dataset.drop);
      if (!r.ok) { M.err = errText(r); renderManage(); return; }
      M.data = r; M.msg = ""; M.err = ""; renderManage(); picker.invalidate();
    } catch (err) { M.err = t("err.net"); renderManage(); }
  });

  /* ---------- tiket harga: miring halus mengikuti kursor ---------- */
  if (matchMedia("(hover: hover) and (pointer: fine)").matches && !reduce) {
    $$("[data-tilt]").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--ry", (((e.clientX - r.left) / r.width - 0.5) * 5).toFixed(2) + "deg");
        el.style.setProperty("--rx", (-((e.clientY - r.top) / r.height - 0.5) * 4).toFixed(2) + "deg");
      });
      el.addEventListener("pointerleave", () => { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); });
    });
  }

  /* ---------- boot ---------- */
  async function loadInfo() {
    try {
      const r = await api.info();
      if (!r.ok) throw new Error(r.error);
      INFO = r;
      if (r.prices) PRICES = Object.assign(PRICES, r.prices);
      if (r.rules) RULES = Object.assign(RULES, r.rules);
    } catch (err) {
      console.warn("[Kelas Claude] info:", err);
      INFO = { failed: true };
    }
    paintPricing(); paintSum(); paintWeek();
  }

  function refreshAll() {
    applyI18n();
    renderCurriculum(); selectLevel(curLevel);
    paintContacts(); paintPricing(); paintWeek(); paintSum();
    showPicker(); if (isBatch()) bpicker.render(); else picker.render(); paintRule(); renderDone(); renderManage();
    if (B.step === 2) noteLabels();
  }

  if (!LIVE) $("#demo").hidden = false;
  refreshAll();
  if (location.hash === "#atur") openManage(true);
  loadInfo();
})();
