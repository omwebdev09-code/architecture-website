/* =========================================================================
   Ord & Lisle, Architects — script.js  (ES module, loaded after the deferred
   CDN globals Lenis, gsap, ScrollTrigger; always feature-check them).

   Phase 1 (Opus 5.5): stubs. Phase 2a (Opus 5.5): Env, Solar, Spring, Scroll,
   SunScene, Captions, Readout, Poses, Boot. WorkTrack is left for Sonnet.
   Contract lives in claude.md. Summary:
   - ONE frame driver: gsap.ticker -> lenis.raf(time*1000) -> spring -> render.
     (Native fallback: one requestAnimationFrame loop running the same frame.)
   - Lenis (autoRaf:false) only drives the sun study and the Work track;
     Method/Practice/Contact/Footer carry data-lenis-prevent-wheel.
   - GSAP + ScrollTrigger: DOM motion only (Work track scrub). The 3D scene
     never uses GSAP; it follows its own critically damped spring on p.
   - three.js is reached only through dynamic import('three'), so a CDN or
     WebGL failure leaves the SVG poster and static captions in place.
   - No layout reads in scroll callbacks. Cache rects with ResizeObserver and
     derive pinned positions from Math.round(lenis.scroll).
   ========================================================================= */

/* -------------------------------------------------------------------------
   DOM hooks defined in index.html (do not rename without updating claude.md)
   -------------------------------------------------------------------------
   #site-header                      fixed 64px header
   #readout                          live readout <p>, aria-live="off"
     [data-readout-site]             wrapper for date + latitude (hidden < 800px)
     [data-readout-date]             "21 DEC"
     [data-readout-lat]              "56.0°N"
     [data-readout-time]             "11:42"  (HH:MM, tabular)
     [data-readout-alt]              "10.4°"  (one decimal + degree sign)
   #main                             <main>, skip-link target
   #top                              anchor at the top of the sun study
   #sun-study                        tall section; [data-state] loading|live|fallback|reduced
                                     JS also sets [data-scene] loading|ready|failed
                                     and [data-sky] day|dusk (p > 0.86)
   #sun-stage                        sticky 100svh stage
   #sun-figure                       stacking box for poster + canvas
   #sun-poster                       inline SVG poster (viewBox 0 0 1600 900)
     [data-poster-status]            <text> "Loading model" inside the poster
   #sun-canvas                       WebGL canvas, aria-hidden
   #hero, #hero-title                hero block and H1
   #sun-study-desc                   sr-only description of the study
   #sun-captions                     <ol> of captions
     [data-caption]                  dawn | noon | section | dusk
     [data-p-from] [data-p-to]       p range owned by each caption
   #sun-poses                        reduced-motion pose group ([hidden] by default)
     [data-pose]                     0900 | 1100 | section | 1500 ; aria-pressed
   #work, #work-title                Work section
   [data-project-link]               index anchors, value = project id
   #work-pin                         sticky frame for the desktop track
   #work-track                       flex row of panels
   [data-project]                    skerrie-house | kettleness | annat-street
                                     (each <article> also has that id)
   #method, #practice, #contact      native-scroll sections (data-lenis-prevent-wheel)
   #site-footer                      footer (data-lenis-prevent-wheel)
   <html data-scroll="smooth|native"> set by Scroll.init
   ------------------------------------------------------------------------- */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* -------------------------------------------------------------------------
   1. Env       feature detection: WebGL2, coarse pointer, DPR cap
                (min(dpr, 1.75); 1.5 on coarse pointers), reduced motion,
                globals present (window.Lenis, window.gsap, window.ScrollTrigger).
                Media queries are live: subscribers hear about changes.
   ------------------------------------------------------------------------- */
const Env = (() => {
  const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mqCoarse = window.matchMedia('(pointer: coarse)');
  const listeners = new Set();

  const env = {
    reduced: mqReduced.matches,
    coarse: mqCoarse.matches,
    get hasLenis() { return typeof window.Lenis === 'function'; },
    get hasGsap() { return !!window.gsap && typeof window.gsap.ticker === 'object'; },
    get hasScrollTrigger() { return !!window.ScrollTrigger; },
    get smoothCapable() { return this.hasLenis && this.hasGsap && this.hasScrollTrigger; },
    dprCap() {
      return Math.min(window.devicePixelRatio || 1, this.coarse ? 1.5 : 1.75);
    },
    hasWebGL2() {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2');
        if (!gl) return false;
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        return true;
      } catch (_) {
        return false;
      }
    },
    /** fn(kind) with kind 'reduced' | 'coarse' */
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };

  const emit = (kind) => listeners.forEach((fn) => fn(kind));
  mqReduced.addEventListener('change', (e) => { env.reduced = e.matches; emit('reduced'); });
  mqCoarse.addEventListener('change', (e) => { env.coarse = e.matches; emit('coarse'); });
  return env;
})();

/* -------------------------------------------------------------------------
   2. Solar     pure functions, no DOM, no allocation in position().
                position(minutes, out) writes { alt, az } in degrees
                (azimuth clockwise from north). Standard formulas:
                sin(alt) = sin(lat) sin(decl) + cos(lat) cos(decl) cos(H)
                az = atan2(sin H, cos H sin lat - tan decl cos lat) + 180°.
                Hour angle H from 12:11 local solar noon. p maps 08:42 -> 15:40.
   ------------------------------------------------------------------------- */
const Solar = (() => {
  const DEG = Math.PI / 180;
  const LAT = 55.95;
  const DECL = -23.44;
  const NOON = 12 * 60 + 11; // 12:11
  const START = 8 * 60 + 42; // 08:42
  const END = 15 * 60 + 40;  // 15:40
  const sinLat = Math.sin(LAT * DEG), cosLat = Math.cos(LAT * DEG);
  const sinDec = Math.sin(DECL * DEG), cosDec = Math.cos(DECL * DEG), tanDec = Math.tan(DECL * DEG);

  return {
    LAT, DECL, NOON, START, END,
    minutesForP(p) { return START + (END - START) * clamp01(p); },
    pForMinutes(m) { return clamp01((m - START) / (END - START)); },
    position(minutes, out) {
      const H = ((minutes - NOON) / 60) * 15 * DEG;
      const cosH = Math.cos(H);
      const sinAlt = sinLat * sinDec + cosLat * cosDec * cosH;
      out.alt = Math.asin(sinAlt) / DEG;
      out.az = (Math.atan2(Math.sin(H), cosH * sinLat - tanDec * cosLat) / DEG + 180 + 360) % 360;
      return out;
    },
    /** "HH:MM" from minutes (rounded to the minute). */
    formatTime(minutes) {
      const m = Math.round(minutes);
      const h = (m / 60) | 0;
      const mm = m - h * 60;
      return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
    },
    /** "10.4°"; below the horizon reads 0.0° (the readout is about light). */
    formatAlt(alt) { return (alt < 0 ? 0 : alt).toFixed(1) + '°'; },
  };
})();

/* -------------------------------------------------------------------------
   3. Spring    critically damped spring on p. zeta 1.0, response 0.45s,
                k = (2*PI/0.45)^2 ~ 195, c = 2*sqrt(k) ~ 27.9, mass 1.
                Semi-implicit Euler; dt clamped to 1/30. settled when
                |x - target| < 1e-4 and |v| < 1e-4 (then x snaps to target).
   ------------------------------------------------------------------------- */
const Spring = (() => {
  const omega = (2 * Math.PI) / 0.45;
  const K = omega * omega;
  const C = 2 * omega;
  return {
    x: 0, v: 0, target: 0, settled: true,
    setTarget(t) {
      if (t !== this.target) { this.target = t; this.settled = false; }
    },
    snap(t) { this.target = t; this.x = t; this.v = 0; this.settled = true; },
    /** Advance; returns true while moving. */
    step(dt) {
      if (this.settled) return false;
      if (dt > 1 / 30) dt = 1 / 30;
      if (dt <= 0) return true;
      this.v += (K * (this.target - this.x) - C * this.v) * dt;
      this.x += this.v * dt;
      if (Math.abs(this.target - this.x) < 1e-4 && Math.abs(this.v) < 1e-4) {
        this.x = this.target; this.v = 0; this.settled = true;
      }
      return true;
    },
  };
})();

/* -------------------------------------------------------------------------
   4. Scroll    Lenis({ autoRaf:false }) ; gsap.ticker.add(frame) where frame
                calls lenis.raf(time*1000) first ; lenis.on('scroll',
                ScrollTrigger.update) ; gsap.ticker.lagSmoothing(0).
                Sun-study progress p = clamp((round(scroll) - top) / (height - stageH)).
                Section top/height cached by ResizeObserver (never read in frame).
                Fallback: native scroll + one rAF loop when any global is missing.
                Other modules subscribe with Scroll.onFrame(fn(dtSeconds, dtMs)).
   ------------------------------------------------------------------------- */
const Scroll = (() => {
  const subs = [];
  const geo = { top: 0, height: 0, stageH: 0 };
  let lenis = null;
  let smooth = false;
  let scrollY = 0;
  let lastTimeMs = -1;
  let rafId = 0;

  const api = {
    get lenis() { return lenis; },
    get smooth() { return smooth; },
    get scroll() { return scrollY; },
    /** raw scroll progress through the pinned sun study, 0..1 */
    p: 0,
    geo,
    onFrame(fn) { subs.push(fn); },
    /** Scroll to an element, selector or number (uses Lenis when present). */
    scrollTo(target, opts) {
      if (lenis) { lenis.scrollTo(target, opts); return; }
      const el = typeof target === 'string' ? document.querySelector(target) : target;
      if (typeof el === 'number') window.scrollTo(0, el);
      else if (el) el.scrollIntoView();
    },
    measure,
    init,
  };

  function measure() {
    const study = $('#sun-study');
    const stage = $('#sun-stage');
    if (!study) return;
    const sy = window.scrollY;
    const r = study.getBoundingClientRect();
    geo.top = r.top + sy;
    geo.height = r.height;
    geo.stageH = (stage && stage.offsetHeight) || window.innerHeight;
  }

  function readScroll() {
    // Math.round everywhere so a sticky offset and p never disagree by 1px.
    scrollY = Math.round(lenis ? lenis.scroll : window.scrollY);
    const range = geo.height - geo.stageH;
    api.p = range > 1 ? clamp01((scrollY - geo.top) / range) : 0;
  }

  // The single per-frame function. With GSAP: (time s, deltaTime ms).
  function frame(timeSec, deltaMs) {
    if (lenis) lenis.raf(timeSec * 1000);
    readScroll();
    const dt = deltaMs / 1000;
    for (let i = 0; i < subs.length; i++) subs[i](dt, deltaMs);
  }

  function rafLoop(t) {
    const d = lastTimeMs < 0 ? 16.67 : t - lastTimeMs;
    lastTimeMs = t;
    frame(t / 1000, d);
    rafId = requestAnimationFrame(rafLoop);
  }

  function bindAnchors() {
    const header = $('#site-header');
    if (!header) return;
    header.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (!a || !lenis) return;
      const hash = a.getAttribute('href');
      const target = hash === '#top' ? null : document.getElementById(hash.slice(1));
      if (hash !== '#top' && !target) return;
      e.preventDefault();
      lenis.scrollTo(target || 0, {
        onComplete: () => {
          if (!target) return;
          if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
          target.focus({ preventScroll: true });
        },
      });
      history.replaceState(null, '', hash);
    });
  }

  function init() {
    smooth = Env.smoothCapable;
    document.documentElement.dataset.scroll = smooth ? 'smooth' : 'native';

    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(document.body);
    const study = $('#sun-study');
    if (study) ro.observe(study);
    window.addEventListener('load', measure, { once: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

    if (smooth) {
      const { gsap, ScrollTrigger, Lenis } = window;
      gsap.registerPlugin(ScrollTrigger);
      lenis = new Lenis({ autoRaf: false, lerp: 0.1, smoothWheel: true });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(frame);
      gsap.ticker.lagSmoothing(0);
      bindAnchors();
    } else {
      rafId = requestAnimationFrame(rafLoop);
    }
    readScroll();
  }

  return api;
})();

/* -------------------------------------------------------------------------
   5. SunScene  (Opus, phase 2) dynamic import('three') with 8s timeout.
                Procedural white card model of Skerrie House, DirectionalLight
                + PCFSoft shadows (2048 / 1024 mobile), hemisphere fill,
                clipping-plane section with BackSide poché in --ink, dusk.
                frame() is called from the same ticker AFTER lenis.raf, renders
                only while #sun-study intersects the viewport and p moved (or
                something invalidated the frame). First frame -> live.
                Failure -> data-state="fallback" and leave the poster.

   World: 1 unit = 1 m, +Y up, +X east, +Z south. The stone bar runs E-W.
   ------------------------------------------------------------------------- */
const SunScene = (() => {
  const COL = {
    paper: 0xE3E6E4, ink: 0x14181B, graphite: 0x475052, card: 0xF3F4F2,
    zinc: 0xE0E3E3, stone: 0xE1E4E0, shadow: 0x3A4756,
    duskEdge: 0x8D97A4, paneDark: 0x2B3038, paneWarm: 0xF4B66A,
  };
  const BASE = 1.28;       // top of the contour plinth, house floor level
  const CUT_OPEN = 8.6;    // clip constant that cuts nothing
  const CUT_AT = -1.0;     // section line (x), through the lean-to and table
  const OUT = 30;

  // Camera keyframes: p -> position / target (before aspect scaling).
  const KP = [0.0, 0.15, 0.32, 0.50, 0.62, 0.78, 0.90, 1.0];
  const orbit = (deg, dist, h) => [Math.sin(deg * Math.PI / 180) * dist, h, Math.cos(deg * Math.PI / 180) * dist];
  const KPOS = [
    orbit(52, 46, 21), orbit(44, 44, 17.5), orbit(26, 42, 15), orbit(8, 40, 12.5),
    [18.4, 4.0, 10.2], [16.6, 3.8, 9.4], [12, 10, 34], orbit(-14, 48, 15),
  ];
  const KTGT = [
    [0, 2.6, 0.8], [0, 2.6, 1.0], [0, 2.7, 1.2], [0, 2.8, 1.4],
    [-1.6, 2.9, 1.5], [-1.6, 2.9, 1.5], [0, 2.8, 1.2], [0, 2.6, 1.0],
  ];

  const st = {
    status: 'idle', // idle | loading | ready | failed
    T: null, renderer: null, scene: null, camera: null,
    sun: null, hemi: null, clip: null, pocheMeshes: [], panes: null,
    mats: null, posCurve: null, tgtCurve: null,
    v: null, // scratch vectors / colours
    visible: true, dirty: true, lastX: -1, lastSunKey: NaN, lastCut: NaN,
    lost: false, lostTimer: 0, loadTimer: 0,
    width: 0, height: 0, dpr: 1, shadowSize: 2048,
    ft: new Float32Array(30), ftSorted: new Float32Array(30), ftN: 0, lastRenderFrame: -2, frameNo: 0, warm: 0,
    disposables: [], cleanups: [], sky: '', studyEl: null,
  };
  const sunPos = { alt: 0, az: 0 };
  const study = () => $('#sun-study');

  /* ---- deterministic randomness for the drystone wall ---- */
  function mulberry32(seed) {
    return () => {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---- geometry helpers (build time only) ---- */

  // A wall profile in (u, v): bottom edge u0..u1 at v=0 with door notches,
  // `top` = points from u1 back to u0, window holes as [u0,u1,v0,v1].
  function profile(T, u0, u1, top, notches = [], holes = []) {
    const s = new T.Shape();
    s.moveTo(u0, 0);
    notches.slice().sort((a, b) => a[0] - b[0]).forEach(([a, b, h]) => {
      s.lineTo(a, 0); s.lineTo(a, h); s.lineTo(b, h); s.lineTo(b, 0);
    });
    s.lineTo(u1, 0);
    top.forEach(([u, v]) => s.lineTo(u, v));
    s.closePath();
    holes.forEach(([a, b, c, d]) => {
      const h = new T.Path();
      h.moveTo(a, c); h.lineTo(a, d); h.lineTo(b, d); h.lineTo(b, c); h.closePath();
      s.holes.push(h);
    });
    return s;
  }

  function polyShape(T, pts) {
    const s = new T.Shape();
    pts.forEach(([u, v], i) => (i ? s.lineTo(u, v) : s.moveTo(u, v)));
    s.closePath();
    return s;
  }

  function extrude(T, shape, depth) {
    const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
    st.disposables.push(g);
    return g;
  }

  // Add a solid: card mesh + graphite edges + BackSide ink poché (for the cut).
  function solid(parent, geo, mat, { x = 0, y = 0, z = 0, ry = 0, rx = 0, poche = true, edges = true, edgeMat = null, cast = true } = {}) {
    const T = st.T;
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.set(rx, ry, 0);
    const m = new T.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    g.add(m);
    if (edges) {
      const eg = new T.EdgesGeometry(geo, 20);
      st.disposables.push(eg);
      g.add(new T.LineSegments(eg, edgeMat || st.mats.edge));
    }
    if (poche) {
      const pm = new T.Mesh(geo, st.mats.poche);
      pm.visible = false;
      pm.renderOrder = -1;
      g.add(pm);
      st.pocheMeshes.push(pm);
    }
    parent.add(g);
    return g;
  }

  // Walls running along X: shape in (x, y), extruded along +Z from z0.
  function wallX(parent, mat, shape, z0, thick) {
    return solid(parent, extrude(st.T, shape, thick), mat, { z: z0 });
  }
  // Walls/roofs whose profile is drawn in (z, y): rotated so the extrusion
  // runs toward -X, starting at xStart.
  function wallZ(parent, mat, shape, xStart, thick, opts = {}) {
    return solid(parent, extrude(st.T, shape, thick), mat, { x: xStart, ry: -Math.PI / 2, ...opts });
  }

  function box(parent, mat, x0, x1, y0, y1, z0, z1, opts = {}) {
    const T = st.T;
    const g = new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    st.disposables.push(g);
    return solid(parent, g, mat, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, ...opts });
  }

  /* ---- the contour plinth ---- */
  const LAYERS = [
    { cx: 2.2, cz: 2.4, rx: 25, rz: 17.5, ph: 0.0 },
    { cx: 1.2, cz: 1.2, rx: 22, rz: 15.0, ph: 1.1 },
    { cx: 0.2, cz: 0.2, rx: 19, rz: 12.8, ph: 2.3 },
    { cx: -0.6, cz: -0.4, rx: 16.6, rz: 11.3, ph: 3.2 },
  ];
  const LAYER_T = BASE / LAYERS.length;
  function blobR(th, ph) {
    return 1 + 0.05 * Math.sin(3 * th + 1.3 + ph) + 0.03 * Math.sin(5 * th + 0.4 + 2 * ph) + 0.018 * Math.sin(7 * th + 1.7 * ph);
  }
  function blobXZ(L, th, scale, out) {
    const r = blobR(th, L.ph) * scale;
    out[0] = L.cx + L.rx * r * Math.cos(th);
    out[1] = L.cz + L.rz * r * Math.sin(th);
    return out;
  }

  function buildPlinth(root) {
    const T = st.T;
    const tmp = [0, 0];
    LAYERS.forEach((L, i) => {
      const pts = [];
      const N = 120;
      for (let k = 0; k < N; k++) {
        blobXZ(L, (k / N) * Math.PI * 2, 1, tmp);
        pts.push([tmp[0], -tmp[1]]); // shape y = -world z (rotated -90° about X)
      }
      const geo = extrude(T, polyShape(T, pts), LAYER_T);
      solid(root, geo, st.mats.ground, { y: i * LAYER_T, rx: -Math.PI / 2, poche: false, edgeMat: st.mats.edgeSoft, cast: false });
    });
    // No shadow-catching paper plane: at 4° the house throws a 100 m shadow
    // and it read as a ghost silhouette on the page. The model ends at its plinth.
  }

  /* ---- drystone wall on the top contour, west and north of the house ---- */
  function buildDrystone(root) {
    const T = st.T;
    const L = LAYERS[3];
    const rand = mulberry32(5602);
    // sample the path
    const S = 480, xs = new Float32Array(S), zs = new Float32Array(S), ss = new Float32Array(S);
    const th0 = -0.22, th1 = -4.05, tmp = [0, 0];
    for (let i = 0; i < S; i++) {
      blobXZ(L, lerp(th0, th1, i / (S - 1)), 0.86, tmp);
      xs[i] = tmp[0]; zs[i] = tmp[1];
      ss[i] = i ? ss[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]) : 0;
    }
    const total = ss[S - 1];
    let j = 0;
    const at = (s, o) => {
      while (j < S - 2 && ss[j + 1] < s) j++;
      while (j > 0 && ss[j] > s) j--;
      const t = clamp01((s - ss[j]) / (ss[j + 1] - ss[j]));
      o.x = lerp(xs[j], xs[j + 1], t); o.z = lerp(zs[j], zs[j + 1], t);
      const dx = xs[j + 1] - xs[j], dz = zs[j + 1] - zs[j], dl = Math.hypot(dx, dz) || 1;
      o.tx = dx / dl; o.tz = dz / dl;
      return o;
    };
    const items = [];
    const o = { x: 0, z: 0, tx: 1, tz: 0 };
    const courses = [
      { h: 0.32, w: 0.64 }, { h: 0.29, w: 0.56 }, { h: 0.26, w: 0.48 },
    ];
    let y = BASE;
    courses.forEach((c, ci) => {
      j = 0;
      let s = ci * 0.21;
      while (s < total - 0.2) {
        const len = 0.36 + rand() * 0.32;
        const mid = Math.min(s + len / 2, total);
        at(mid, o);
        const lat = (rand() - 0.5) * 0.05;
        items.push({
          x: o.x - o.tz * lat, z: o.z + o.tx * lat,
          y: y + c.h / 2, yaw: Math.atan2(-o.tz, o.tx) + (rand() - 0.5) * 0.08,
          sx: len - 0.035, sy: c.h - 0.02 - rand() * 0.03, sz: c.w - rand() * 0.06,
        });
        s += len;
      }
      y += c.h;
    });
    // cope stones set on edge
    j = 0;
    for (let s = 0.1; s < total - 0.1; s += 0.17) {
      at(s, o);
      items.push({
        x: o.x, z: o.z, y: y + 0.15, yaw: Math.atan2(-o.tz, o.tx) + (rand() - 0.5) * 0.12,
        sx: 0.12, sy: 0.3 - rand() * 0.05, sz: 0.4 - rand() * 0.05,
      });
    }
    const g = new T.BoxGeometry(1, 1, 1);
    st.disposables.push(g);
    const mesh = new T.InstancedMesh(g, st.mats.stone, items.length);
    const m = new T.Matrix4(), q = new T.Quaternion(), p = new T.Vector3(), sc = new T.Vector3(), up = new T.Vector3(0, 1, 0);
    items.forEach((it, i) => {
      q.setFromAxisAngle(up, it.yaw);
      p.set(it.x, it.y, it.z); sc.set(it.sx, it.sy, it.sz);
      m.compose(p, q, sc);
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  /* ---- Skerrie House ---- */
  function buildHouse(root) {
    const T = st.T;
    const { card, zinc } = st.mats;
    const house = new T.Group();
    house.position.y = BASE;
    root.add(house);

    // Stone bar: 16.0 x 6.0 m outside, 600 mm walls, eaves 3.0, ridge 5.6.
    const HX = 8.0, HZ = 3.0, W = 0.6, EAVE = 3.0, RIDGE = 5.6;
    const tanP = (RIDGE - EAVE) / HZ;
    const IX = HX - W; // long walls run between the gables

    // south wall: main window east, wide opening into the lean-to
    wallX(house, card, profile(T, -IX, IX, [[IX, EAVE], [-IX, EAVE]],
      [[-4.4, -1.6, 2.3]],
      [[3.5, 5.6, 0.7, 2.5]]), HZ - W, W);
    // north wall: three small deep windows
    wallX(house, card, profile(T, -IX, IX, [[IX, EAVE], [-IX, EAVE]], [],
      [[-6.2, -5.4, 1.0, 2.0], [0.4, 1.2, 1.0, 2.0], [5.0, 5.8, 1.0, 2.0]]), -HZ, W);
    // gables (profile u = world z)
    const gableTop = [[HZ, EAVE], [0, RIDGE], [-HZ, EAVE]];
    wallZ(house, card, profile(T, -HZ, HZ, gableTop, [],
      [[-0.45, 0.45, 0.9, 2.4], [-0.3, 0.3, 3.6, 4.3]]), HX, W);           // east
    wallZ(house, card, profile(T, -HZ, HZ, gableTop, [[-1.7, -0.7, 2.1]], []), -IX, W); // west, door
    // wall plates filling the wedge between wall head and roof soffit
    const wedge = W * tanP;
    wallZ(house, card, polyShape(T, [[HZ - W, EAVE], [HZ, EAVE], [HZ - W, EAVE + wedge]]), IX, IX * 2);
    wallZ(house, card, polyShape(T, [[-HZ + W, EAVE], [-HZ + W, EAVE + wedge], [-HZ, EAVE]]), IX, IX * 2);
    // roof: chevron slab, 300 mm, 200 mm eaves overhang, 250 mm verge
    const RT = 0.3, OV = 0.2;
    const yl = (z) => EAVE + (HZ - Math.abs(z)) * tanP;
    wallZ(house, card, polyShape(T, [
      [-HZ - OV, yl(HZ + OV)], [0, RIDGE], [HZ + OV, yl(HZ + OV)],
      [HZ + OV, yl(HZ + OV) + RT], [0, RIDGE + RT], [-HZ - OV, yl(HZ + OV) + RT],
    ]), HX + 0.25, (HX + 0.25) * 2);
    // chimney on the west gable
    box(house, card, -HX, -HX + 0.85, 4.2, RIDGE + 1.05, -0.42, 0.42);

    // Zinc lean-to on the south side: x -6.0..2.5, z 3.0..6.0, 250 mm walls.
    const LX0 = -6.0, LX1 = 2.5, LZ1 = 6.0, LW = 0.25, LHI = 2.6, SL = 0.2;
    const lroof = (z) => LHI - (z - HZ) * SL;
    wallX(house, zinc, profile(T, LX0, LX1, [[LX1, lroof(LZ1)], [LX0, lroof(LZ1)]], [],
      [[-4.9, 0.9, 0.75, 1.8]]), LZ1 - LW, LW);                          // long loom window
    const endTop = [[LZ1 - LW, lroof(LZ1 - LW)], [HZ, LHI]];
    wallZ(house, zinc, profile(T, HZ, LZ1 - LW, endTop, [[3.5, 4.4, 2.0]], []), LX1, LW);  // east, door
    wallZ(house, zinc, profile(T, HZ, LZ1 - LW, endTop, [], []), LX0 + LW, LW);           // west
    const LRT = 0.16, LOV = 0.3;
    wallZ(house, zinc, polyShape(T, [
      [HZ, LHI], [LZ1 + LOV, lroof(LZ1 + LOV)], [LZ1 + LOV, lroof(LZ1 + LOV) + LRT], [HZ, LHI + LRT],
    ]), LX1 + 0.2, (LX1 - LX0) + 0.4);
    // standing seams
    {
      const slope = Math.atan(SL);
      const len = (LZ1 + LOV - HZ) / Math.cos(slope);
      const g = new T.BoxGeometry(0.035, 0.05, len);
      st.disposables.push(g);
      const n = Math.floor((LX1 - LX0 + 0.2) / 0.5);
      const seams = new T.InstancedMesh(g, zinc, n);
      const m = new T.Matrix4(), q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), slope);
      const zc = (HZ + LZ1 + LOV) / 2;
      for (let i = 0; i < n; i++) {
        const x = LX0 + 0.05 + i * 0.5;
        m.compose(new T.Vector3(x, lroof(zc) + LRT + 0.025, zc), q, new T.Vector3(1, 1, 1));
        seams.setMatrixAt(i, m);
      }
      seams.castShadow = true;
      house.add(seams);
    }

    // Interior, revealed by the cut: partition, table, loom, bed.
    wallZ(house, card, profile(T, -HZ + W, HZ - W, [[HZ - W, 2.6], [-HZ + W, 2.6]], [[0.7, 1.6, 2.05]], []), -4.54, 0.12);
    box(house, card, -3.7, -1.9, 0, 0.76, -1.95, -1.05);   // table
    box(house, card, -3.3, -1.7, 0, 1.35, 3.85, 5.0);      // loom block
    box(house, card, -7.3, -5.4, 0, 0.48, -2.35, -0.75);   // bed

    // Window panes: invisible by day, warm at dusk.
    const pg = new T.PlaneGeometry(1, 1);
    st.disposables.push(pg);
    const panes = new T.Group();
    const pane = (cx, cy, cz, w, h, ry) => {
      const m = new T.Mesh(pg, st.mats.pane);
      m.position.set(cx, cy, cz); m.scale.set(w, h, 1); m.rotation.y = ry;
      panes.add(m);
    };
    pane(4.55, 1.6, HZ - W / 2, 2.1, 1.8, 0);
    [[-5.8], [0.8], [5.4]].forEach(([cx]) => pane(cx, 1.5, -HZ + W / 2, 0.8, 1.0, 0));
    pane(HX - W / 2, 1.65, 0, 0.9, 1.5, Math.PI / 2);
    pane(HX - W / 2, 3.95, 0, 0.6, 0.7, Math.PI / 2);
    pane(-2.0, 1.275, LZ1 - LW / 2, 5.8, 1.05, 0);
    panes.visible = false;
    house.add(panes);
    st.panes = panes;
  }

  function buildScene(T) {
    st.T = T;
    const clip = new T.Plane(new T.Vector3(-1, 0, 0), OUT);
    st.clip = clip;
    const clipping = { clippingPlanes: [clip], clipShadows: true };
    const offset = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
    st.mats = {
      card: new T.MeshStandardMaterial({ color: COL.card, roughness: 0.9, metalness: 0, ...offset, ...clipping }),
      zinc: new T.MeshStandardMaterial({ color: COL.zinc, roughness: 0.75, metalness: 0, ...offset, ...clipping }),
      ground: new T.MeshStandardMaterial({ color: COL.card, roughness: 0.95, metalness: 0, ...offset }),
      stone: new T.MeshStandardMaterial({ color: COL.stone, roughness: 1, metalness: 0 }),
      poche: new T.MeshBasicMaterial({ color: COL.ink, side: T.BackSide, clippingPlanes: [clip] }),
      edge: new T.LineBasicMaterial({ color: COL.graphite, clippingPlanes: [clip] }),
      edgeSoft: new T.LineBasicMaterial({ color: COL.graphite, transparent: true, opacity: 0.45 }),
      pane: new T.MeshBasicMaterial({ color: COL.paneDark, side: T.DoubleSide, clippingPlanes: [clip] }),
    };
    Object.values(st.mats).forEach((m) => st.disposables.push(m));

    const scene = new T.Scene();
    st.scene = scene;
    const root = new T.Group();
    scene.add(root);
    buildPlinth(root);
    buildDrystone(root);
    buildHouse(root);

    // light
    const hemi = new T.HemisphereLight(0xEEF2F4, 0xCDD3D0, 2.45);
    scene.add(hemi);
    st.hemi = hemi;
    const sun = new T.DirectionalLight(0xFFE7CF, 2.6);
    sun.castShadow = true;
    const sc = sun.shadow.camera;
    sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32; sc.near = 1; sc.far = 220;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.035;
    sun.shadow.mapSize.set(st.shadowSize, st.shadowSize);
    sun.target.position.set(0, BASE, 1);
    scene.add(sun, sun.target);
    st.sun = sun;

    st.camera = new T.PerspectiveCamera(30, 16 / 9, 0.5, 500);
    const v3 = (a) => new T.Vector3(a[0], a[1], a[2]);
    st.posCurve = new T.CatmullRomCurve3(KPOS.map(v3), false, 'centripetal');
    st.tgtCurve = new T.CatmullRomCurve3(KTGT.map(v3), false, 'centripetal');

    st.v = {
      pos: new T.Vector3(), tgt: new T.Vector3(), dir: new T.Vector3(),
      clear: new T.Color(), c0: new T.Color(COL.paper), c1: new T.Color(COL.shadow),
      sunLow: new T.Color(0xFFD2A6), sunHigh: new T.Color(0xFFF1E2),
      skyDay: new T.Color(0xEEF2F4), skyDusk: new T.Color(0x7A8798),
      gndDay: new T.Color(0xCDD3D0), gndDusk: new T.Color(0x4A505A),
      edgeDay: new T.Color(COL.graphite), edgeDusk: new T.Color(COL.duskEdge),
      paneDark: new T.Color(COL.paneDark), paneWarm: new T.Color(COL.paneWarm),
    };
  }

  /* ---- per-frame state (no allocation) ---- */
  function cutFor(p) {
    if (p < 0.5) return OUT;
    if (p < 0.62) return lerp(CUT_OPEN, CUT_AT, easeInOut((p - 0.5) / 0.12));
    if (p < 0.78) return CUT_AT;
    if (p < 0.88) return lerp(CUT_AT, CUT_OPEN, easeInOut((p - 0.78) / 0.1));
    return OUT;
  }

  function cameraParam(p) {
    const n = KP.length;
    let i = 0;
    while (i < n - 2 && p > KP[i + 1]) i++;
    const t = clamp01((p - KP[i]) / (KP[i + 1] - KP[i]));
    return (i + t) / (n - 1);
  }

  function update(p) {
    const { v, sun, hemi, camera, renderer, mats } = st;

    // sun
    Solar.position(Solar.minutesForP(p), sunPos);
    const altVis = Math.max(sunPos.alt, 4) * (Math.PI / 180);
    const az = sunPos.az * (Math.PI / 180);
    v.dir.set(Math.cos(altVis) * Math.sin(az), Math.sin(altVis), -Math.cos(altVis) * Math.cos(az));
    sun.position.copy(sun.target.position).addScaledVector(v.dir, 90);
    const lightUp = smoothstep(-1.2, 5, sunPos.alt);
    sun.intensity = lerp(0.9, 2.2, lightUp);
    sun.color.lerpColors(v.sunLow, v.sunHigh, smoothstep(2, 10, sunPos.alt));

    // dusk
    const d = smoothstep(0.8, 1.0, p);
    v.clear.lerpColors(v.c0, v.c1, d);
    renderer.setClearColor(v.clear, 1);
    hemi.intensity = lerp(2.45, 1.6, d);
    sun.intensity *= 1 - 0.8 * d;
    hemi.color.lerpColors(v.skyDay, v.skyDusk, d);
    hemi.groundColor.lerpColors(v.gndDay, v.gndDusk, d);
    mats.edge.color.lerpColors(v.edgeDay, v.edgeDusk, d);
    mats.edgeSoft.color.copy(mats.edge.color);
    const w = smoothstep(0.82, 0.96, p);
    st.panes.visible = w > 0.001;
    mats.pane.color.lerpColors(v.paneDark, v.paneWarm, w);
    const sky = p > 0.86 ? 'dusk' : 'day';
    if (sky !== st.sky) { st.sky = sky; if (st.studyEl) st.studyEl.dataset.sky = sky; }

    // section cut
    const c = cutFor(p);
    st.clip.constant = c;
    const showPoche = c < CUT_OPEN - 0.2;
    for (let i = 0; i < st.pocheMeshes.length; i++) st.pocheMeshes[i].visible = showPoche;

    // camera along the CatmullRom path; pull back on narrow aspects
    const u = cameraParam(p);
    st.posCurve.getPoint(u, v.pos);
    st.tgtCurve.getPoint(u, v.tgt);
    const aspect = st.width / Math.max(1, st.height);
    const k = Math.min(2.4, Math.max(1, Math.pow(1.6 / aspect, 0.75)));
    if (k !== 1) v.pos.sub(v.tgt).multiplyScalar(k).add(v.tgt);
    camera.position.copy(v.pos);
    camera.lookAt(v.tgt);
    // while the hero is up on a wide screen, slide the model right of the text
    const film = aspect > 1.2 ? -3.2 * (1 - smoothstep(0.04, 0.18, p)) : 0;
    if (film !== camera.filmOffset) { camera.filmOffset = film; camera.updateProjectionMatrix(); }

    // shadows only when the sun or the cut moved
    const sunKey = sunPos.alt * 1000 + sunPos.az;
    if (sunKey !== st.lastSunKey || c !== st.lastCut || st.dirty) {
      renderer.shadowMap.needsUpdate = true;
      st.lastSunKey = sunKey; st.lastCut = c;
    }
  }

  /* ---- sizing, quality, governor ---- */
  function applySize() {
    const fig = $('#sun-figure') || $('#sun-stage');
    let w = fig ? fig.clientWidth : 0, h = fig ? fig.clientHeight : 0;
    if (!w || !h) { w = window.innerWidth; h = window.innerHeight; }
    st.width = w; st.height = h;
    if (!st.renderer) return;
    st.renderer.setPixelRatio(st.dpr);
    st.renderer.setSize(w, h, false);
    st.camera.aspect = w / h;
    st.camera.updateProjectionMatrix();
    st.dirty = true;
  }

  function setShadowSize(n) {
    st.shadowSize = n;
    if (!st.sun) return;
    st.sun.shadow.mapSize.set(n, n);
    if (st.sun.shadow.map) { st.sun.shadow.map.dispose(); st.sun.shadow.map = null; }
    st.dirty = true;
  }

  function applyQuality() {
    st.dpr = Env.dprCap();
    setShadowSize(Env.coarse ? 1024 : 2048);
    applySize();
  }

  function governor(dtMs) {
    // count only consecutive rendered frames, after a warm-up
    if (st.lastRenderFrame !== st.frameNo - 1) { st.lastRenderFrame = st.frameNo; return; }
    st.lastRenderFrame = st.frameNo;
    if (st.warm < 20) { st.warm++; return; }
    // a throttled or backgrounded tab is not a slow GPU: ignore those gaps
    if (dtMs > 50 || document.hidden) return;
    st.ft[st.ftN++] = dtMs;
    if (st.ftN < 30) return;
    st.ftN = 0;
    st.ftSorted.set(st.ft);
    st.ftSorted.sort();
    const median = (st.ftSorted[14] + st.ftSorted[15]) / 2;
    if (median <= 20) return;
    if (st.dpr > 1.0) {
      st.dpr = Math.max(1.0, st.dpr - 0.25);
      applySize();
    } else if (st.shadowSize > 512) {
      setShadowSize(st.shadowSize / 2);
    }
    st.warm = 0;
  }

  /* ---- lifecycle ---- */
  function setStudy(attr, value) {
    const el = study();
    if (el && el.dataset[attr] !== value) el.dataset[attr] = value;
  }

  function onFirstFrame() {
    clearTimeout(st.loadTimer);
    st.status = 'ready';
    setStudy('scene', 'ready');
    if (!Env.reduced) setStudy('state', 'live');
    Boot.syncState();
  }

  function fail(reason) {
    if (st.status === 'failed') return;
    st.status = 'failed';
    clearTimeout(st.loadTimer);
    setStudy('scene', 'failed');
    setStudy('state', 'fallback');
    const status = $('[data-poster-status]');
    if (status) status.textContent = '';
    const poses = $('#sun-poses');
    if (poses) poses.hidden = true;
    destroy();
    Boot.syncState();
    if (reason) document.documentElement.dataset.sceneFail = reason;
  }

  async function load() {
    if (st.status !== 'idle') return;
    st.status = 'loading';
    st.studyEl = study();
    setStudy('scene', 'loading');
    const canvas = $('#sun-canvas');
    if (!canvas || !Env.hasWebGL2()) { fail('webgl'); return; }
    st.loadTimer = setTimeout(() => fail('timeout'), 8000);

    let T;
    try {
      T = await import('three');
    } catch (_) {
      fail('import');
      return;
    }
    if (st.status !== 'loading') return; // timed out meanwhile

    try {
      const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
      st.renderer = renderer;
      renderer.localClippingEnabled = true;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.toneMapping = T.NoToneMapping;
      canvas.style.width = '100%';
      canvas.style.height = '100%';

      st.dpr = Env.dprCap();
      st.shadowSize = Env.coarse ? 1024 : 2048;
      buildScene(T);
      applySize();
    } catch (_) {
      fail('init');
      return;
    }

    // context loss
    const onLost = (e) => {
      e.preventDefault();
      st.lost = true;
      st.lostTimer = setTimeout(() => fail('context'), 5000);
    };
    const onRestored = () => {
      clearTimeout(st.lostTimer);
      st.lost = false;
      st.dirty = true;
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    st.cleanups.push(() => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    });

    // visibility + size
    const el = study();
    if (el && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        st.visible = entries[entries.length - 1].isIntersecting;
        if (st.visible) st.dirty = true;
      });
      io.observe(el);
      st.cleanups.push(() => io.disconnect());
    }
    const fig = $('#sun-figure');
    if (fig) {
      const ro = new ResizeObserver(() => applySize());
      ro.observe(fig);
      st.cleanups.push(() => ro.disconnect());
    }
    st.cleanups.push(Env.onChange((kind) => { if (kind === 'coarse') applyQuality(); }));

    // first frame happens on the next ticker tick
    st.status = 'building';
    st.dirty = true;
  }

  /** Called every ticker frame after lenis.raf + spring. */
  function frame(x, dtMs) {
    st.frameNo++;
    if (!st.renderer || st.lost || (st.status !== 'building' && st.status !== 'ready')) return;
    if (!st.visible && st.status === 'ready') return;
    if (!st.dirty && x === st.lastX) return;
    try {
      update(x);
      st.renderer.render(st.scene, st.camera);
    } catch (_) {
      fail('render');
      return;
    }
    st.lastX = x;
    st.dirty = false;
    if (st.status === 'building') onFirstFrame();
    else governor(dtMs);
  }

  function invalidate() { st.dirty = true; }

  function destroy() {
    st.cleanups.forEach((fn) => fn());
    st.cleanups.length = 0;
    st.disposables.forEach((d) => d.dispose && d.dispose());
    st.disposables.length = 0;
    st.pocheMeshes.length = 0;
    if (st.sun && st.sun.shadow.map) st.sun.shadow.map.dispose();
    if (st.renderer) {
      st.renderer.dispose();
      st.renderer = null;
    }
    st.scene = null;
  }

  return {
    load, frame, invalidate, destroy, fail,
    get status() { return st.status; },
  };
})();

/* -------------------------------------------------------------------------
   6. Captions  opacity crossfades keyed to [data-p-from/to] (raw scroll p, so
                they move with the document); hero exit finishes by p = 0.08.
                Only opacity is written, and only when the rounded value changes.
                fallback / reduced: inline styles cleared (CSS static list).
   ------------------------------------------------------------------------- */
const Captions = (() => {
  const W = 0.015; // half-width of a crossfade, in p
  let items = [];
  let hero = null;
  let heroLast = -1;
  let active = false;
  let heroActive = false;

  function init() {
    hero = $('#hero');
    items = $$('#sun-captions [data-caption]').map((el, i, all) => ({
      el,
      from: parseFloat(el.dataset.pFrom) || 0,
      to: parseFloat(el.dataset.pTo) || 1,
      first: i === 0,
      last: i === all.length - 1,
      o: -1,
    }));
  }

  function opacityFor(it, p) {
    const fadeIn = it.first ? smoothstep(it.from - 0.01, it.from + 0.02, p) : smoothstep(it.from - W, it.from + W, p);
    const fadeOut = it.last ? 0 : smoothstep(it.to - W, it.to + W, p);
    return fadeIn * (1 - fadeOut);
  }

  function clearInline() {
    items.forEach((it) => { it.el.style.opacity = ''; it.o = -1; });
  }

  /** mode: captions animate in loading/live; hero exit everywhere but reduced. */
  function setMode(state) {
    const nextActive = state === 'loading' || state === 'live';
    const nextHero = nextActive; // fallback/reduced: sticky is off, hero stays put
    if (active && !nextActive) clearInline();
    if (heroActive && !nextHero && hero) { hero.style.opacity = ''; hero.style.visibility = ''; heroLast = -1; }
    active = nextActive;
    heroActive = nextHero;
  }

  function update(p) {
    if (heroActive && hero) {
      const o = Math.round((1 - smoothstep(0.015, 0.07, p)) * 1000) / 1000;
      if (o !== heroLast) {
        hero.style.opacity = o === 1 ? '' : String(o);
        hero.style.visibility = o === 0 ? 'hidden' : '';
        heroLast = o;
      }
    }
    if (!active) return;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const o = Math.round(opacityFor(it, p) * 1000) / 1000;
      if (o !== it.o) {
        it.el.style.opacity = String(o);
        it.o = o;
      }
    }
  }

  return { init, update, setMode };
})();

/* -------------------------------------------------------------------------
   7. Readout   writes [data-readout-time] and [data-readout-alt] from the
                spring value; builds and writes strings only when the minute
                or the tenth of a degree changes. Outside the study it freezes
                on the clamped value (dusk below, dawn above).
   ------------------------------------------------------------------------- */
const Readout = (() => {
  let tEl = null, aEl = null;
  let tKey = -1, aKey = -99999;
  const pos = { alt: 0, az: 0 };

  function init() {
    tEl = $('[data-readout-time]');
    aEl = $('[data-readout-alt]');
  }

  function update(p) {
    if (!tEl || !aEl) return;
    const minutes = Solar.minutesForP(p);
    const mk = Math.round(minutes);
    if (mk !== tKey) {
      tKey = mk;
      tEl.textContent = Solar.formatTime(mk);
    }
    Solar.position(minutes, pos);
    const ak = Math.round(Math.max(0, pos.alt) * 10);
    if (ak !== aKey) {
      aKey = ak;
      aEl.textContent = Solar.formatAlt(ak / 10);
    }
  }

  return { init, update };
})();

/* -------------------------------------------------------------------------
   8. WorkTrack (Sonnet) desktop: ScrollTrigger scrub on #work-track x,
                pinned by CSS sticky on #work-pin; sets .project.is-active and
                aria-current on [data-project-link]. Mobile: native scroll-snap,
                no JS motion. Index links jump with lenis.scrollTo on desktop.

   Implementation: CSS sticky pins #work-pin; this module only writes two CSS
   variables. Distance d = track.offsetWidth - pin.clientWidth, measured in a
   ResizeObserver (never in the frame) and written as --work-distance on #work,
   which sizes the scroll runway. Progress comes from Scroll.scroll (already
   Math.round(lenis.scroll), one frame driver, no second smoothing) against the
   cached pin start; --work-x is written on #work-track only when the rounded
   pixel value changes. Matches the CSS media query exactly, live switching.
   ------------------------------------------------------------------------- */
const WorkTrack = (() => {
  const QUERY = '(min-width:64rem) and (pointer:fine) and (prefers-reduced-motion:no-preference)';
  const g = { start: 0, d: 0, pinW: 0, panels: [] }; // cached geometry
  let work = null, pin = null, track = null, links = [], panels = [];
  let mq = null, desktop = false, ro = null, io = null;
  let lastX = NaN, lastD = -1, activeIdx = -1;

  function setActive(i) {
    if (i === activeIdx || i < 0) return;
    activeIdx = i;
    for (let k = 0; k < panels.length; k++) {
      panels[k].classList.toggle('is-active', k === i);
      const id = panels[k].dataset.project;
      for (let j = 0; j < links.length; j++) {
        if (links[j].dataset.projectLink !== id) continue;
        if (k === i) links[j].setAttribute('aria-current', 'true');
        else links[j].removeAttribute('aria-current');
      }
    }
  }

  /* Layout reads live here only: called from ResizeObserver, load, fonts, mode switch. */
  function measure() {
    if (!work || !pin || !track) return;
    if (!desktop) return;
    const d = Math.max(0, Math.round(track.offsetWidth - pin.clientWidth));
    if (d !== lastD) {
      lastD = d;
      work.style.setProperty('--work-distance', d + 'px');
    }
    g.d = d;
    g.pinW = pin.clientWidth;
    const sy = window.scrollY;
    // The pin is the last in-flow child before the ::after runway (padding-bottom 0),
    // so it sticks for exactly d px starting at workBottom - pinHeight - d.
    const wr = work.getBoundingClientRect();
    g.start = Math.round(wr.bottom + sy - pin.clientHeight - d);
    const tr = track.getBoundingClientRect();
    for (let i = 0; i < panels.length; i++) {
      const r = panels[i].getBoundingClientRect();
      const o = g.panels[i] || (g.panels[i] = { cx: 0, w: 0 });
      o.cx = r.left - tr.left + r.width / 2; // relative to track: unaffected by the transform
      o.w = r.width;
    }
    lastX = NaN; // force one write with the new geometry
    frame();
  }

  function frame() {
    if (!desktop || !g.panels.length) return;
    const d = g.d;
    const prog = d > 0 ? Math.min(1, Math.max(0, (Scroll.scroll - g.start) / d)) : 0;
    const x = Math.round(-prog * d);
    if (x !== lastX) {
      lastX = x;
      track.style.setProperty('--work-x', x + 'px');
      // nearest panel centre to the centre of the pin
      const mid = g.pinW / 2;
      let best = 0, bestDist = Infinity;
      for (let i = 0; i < g.panels.length; i++) {
        const dist = Math.abs(g.panels[i].cx + x - mid);
        if (dist < bestDist) { bestDist = dist; best = i; }
      }
      setActive(best);
    }
  }

  /** Document scroll position that centres panel i in the pin (clamped to the runway). */
  function targetY(i) {
    const p = g.panels[i];
    if (!p || g.d <= 0) return g.start;
    const x = g.pinW / 2 - p.cx;
    const prog = Math.min(1, Math.max(0, -x / g.d));
    return Math.round(g.start + prog * g.d);
  }

  const reducedBehavior = () => (Env.reduced ? 'auto' : 'smooth');

  function goTo(i, hash) {
    const panel = panels[i];
    if (!panel) return;
    const done = () => {
      if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
      panel.focus({ preventScroll: true });
    };
    if (hash) history.replaceState(null, '', '#' + panel.id);
    if (desktop && Scroll.lenis) {
      Scroll.lenis.scrollTo(targetY(i), { onComplete: done });
      return;
    }
    // Native row: bring the row into view vertically, then slide it sideways.
    const behavior = reducedBehavior();
    if (Scroll.lenis) {
      Scroll.lenis.scrollTo(track, { offset: -(64 + 16), immediate: Env.reduced, onComplete: done });
    } else {
      track.scrollIntoView({ block: 'start', behavior });
      done();
    }
    const tr = track.getBoundingClientRect();
    const pr = panel.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(track).scrollPaddingLeft) || 0;
    track.scrollTo({ left: Math.max(0, pr.left - tr.left + track.scrollLeft - pad), behavior });
  }

  function onClick(e) {
    const a = e.target.closest('[data-project-link]');
    if (!a) return;
    const i = panels.findIndex((p) => p.dataset.project === a.dataset.projectLink);
    if (i < 0) return;
    e.preventDefault();
    goTo(i, true);
  }

  function onFocusIn(e) {
    if (!desktop || !Scroll.lenis) return;
    const panel = e.target.closest && e.target.closest('[data-project]');
    if (!panel) return;
    const i = panels.indexOf(panel);
    const p = g.panels[i];
    if (!p || lastX !== lastX) return;
    const left = p.cx - p.w / 2 + lastX, right = p.cx + p.w / 2 + lastX;
    if (left >= 0 && right <= g.pinW) return; // already fully in view
    Scroll.lenis.scrollTo(targetY(i));
  }

  function observeNative() {
    if (io || !('IntersectionObserver' in window)) return;
    io = new IntersectionObserver((entries) => {
      for (let k = 0; k < entries.length; k++) {
        if (entries[k].isIntersecting) setActive(panels.indexOf(entries[k].target));
      }
    }, { root: track, threshold: 0.6 });
    panels.forEach((p) => io.observe(p));
  }

  function apply() {
    const want = mq.matches && Scroll.smooth && !work.classList.contains('work--native');
    if (want === desktop && (want || io)) return;
    desktop = want;
    activeIdx = -1;
    lastX = NaN;
    if (desktop) {
      if (io) { io.disconnect(); io = null; }
      requestAnimationFrame(() => { measure(); applyHash(); }); // after the layout switch
    } else {
      lastD = -1;
      work.style.removeProperty('--work-distance');
      track.style.removeProperty('--work-x');
      observeNative();
    }
  }

  function applyHash() {
    const id = location.hash.slice(1);
    const i = panels.findIndex((p) => p.id === id);
    if (i >= 0 && desktop && Scroll.lenis && applyHash.once !== true) {
      applyHash.once = true;
      Scroll.lenis.scrollTo(targetY(i), { immediate: true });
    }
  }

  function init() {
    work = $('#work');
    pin = $('#work-pin');
    track = $('#work-track');
    if (!work || !pin || !track) return;
    panels = $$('[data-project]', track);
    links = $$('[data-project-link]');

    // Without the libraries the CSS falls back to the native scroll-snap row.
    if (!Env.smoothCapable) work.classList.add('work--native');

    mq = window.matchMedia(QUERY);
    ro = new ResizeObserver(measure);
    ro.observe(work);
    ro.observe(pin);
    ro.observe(track);
    window.addEventListener('load', measure, { once: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

    mq.addEventListener('change', apply);
    Env.onChange(apply);
    Scroll.onFrame(frame);
    document.addEventListener('click', onClick);
    track.addEventListener('focusin', onFocusIn);
    apply();
    if (!desktop) setActive(0);
  }

  return { init };
})();

/* -------------------------------------------------------------------------
   9. Poses     reduced motion only: unhide #sun-poses, jump the scene to one
                still frame per [data-pose] click (no animation), aria-pressed.
   ------------------------------------------------------------------------- */
const Poses = (() => {
  const P = {
    '0900': Solar.pForMinutes(9 * 60),
    '1100': Solar.pForMinutes(11 * 60),
    section: 0.70,
    '1500': Solar.pForMinutes(15 * 60),
  };
  let group = null;
  let buttons = [];
  let current = '1100';

  function init() {
    group = $('#sun-poses');
    if (!group) return;
    buttons = $$('[data-pose]', group);
    const pressed = buttons.find((b) => b.getAttribute('aria-pressed') === 'true');
    if (pressed) current = pressed.dataset.pose;
    group.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pose]');
      if (!b) return;
      select(b.dataset.pose);
    });
  }

  function select(key) {
    if (!(key in P)) return;
    current = key;
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pose === key)));
    Spring.snap(P[key]);
    SunScene.invalidate();
  }

  function setActive(on) {
    if (!group) return;
    group.hidden = !on;
    if (on) select(current);
  }

  return { init, setActive, get p() { return P[current]; } };
})();

/* -------------------------------------------------------------------------
   10. Boot     poster first (it is in the HTML), then Scroll and DOM modules,
                then three.js after first paint. Reduced motion switches live.
   ------------------------------------------------------------------------- */
const Boot = (() => {
  let reducedMode = false;

  function desiredState() {
    const s = SunScene.status;
    if (s === 'failed') return 'fallback';
    if (Env.reduced) return 'reduced';
    return s === 'ready' ? 'live' : 'loading';
  }

  function syncState() {
    const el = $('#sun-study');
    if (!el) return;
    const state = desiredState();
    if (el.dataset.state !== state) el.dataset.state = state;
    Captions.setMode(state);
    const wantReduced = Env.reduced && state !== 'fallback';
    if (wantReduced !== reducedMode) {
      reducedMode = wantReduced;
      Poses.setActive(wantReduced);
      if (!wantReduced) Spring.setTarget(Scroll.p);
      SunScene.invalidate();
    } else if (state === 'fallback') {
      Poses.setActive(false);
    }
  }

  function onFrame(dt, dtMs) {
    if (!reducedMode) Spring.setTarget(Scroll.p);
    Spring.step(dt);
    Captions.update(Scroll.p);
    Readout.update(Spring.x);
    SunScene.frame(Spring.x, dtMs);
  }

  function start() {
    const study = $('#sun-study');
    if (!study) return;

    Captions.init();
    Readout.init();
    Poses.init();
    Scroll.init();
    Spring.snap(Scroll.p); // start where the page is, no glide from 0
    Scroll.onFrame(onFrame);
    syncState();
    Env.onChange((kind) => { if (kind === 'reduced') syncState(); });

    // Sonnet's WorkTrack (section 8) hooks in here once it exists.
    // eslint-disable-next-line no-undef
    if (typeof WorkTrack !== 'undefined' && WorkTrack && typeof WorkTrack.init === 'function') WorkTrack.init();

    // three.js only after the poster has painted
    const later = () => SunScene.load();
    requestAnimationFrame(() => {
      if ('requestIdleCallback' in window) requestIdleCallback(later, { timeout: 600 });
      else setTimeout(later, 60);
    });
  }

  return { start, syncState };
})();

Boot.start();

export { $, $$, Env, Solar, Spring, Scroll, SunScene };
