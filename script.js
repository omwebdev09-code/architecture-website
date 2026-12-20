/* =========================================================================
   Ord & Lisle, Architects. script.js
   1. Config         frame set, count, filename pattern, loader and window sizes
   2. Player         fetch -> Blob, sliding window of decoded ImageBitmaps, canvas draw
   3. Motion         Lenis + GSAP ticker + ScrollTrigger (one frame driver), beats
   4. Navigation     go(): every in-page link and back/forward glide 0.6-0.9 s, focus moves to the target
   5. Boot           mode switching (motion / static), live reduced-motion toggle
   No allocations and no layout reads in the per-frame path (tick -> update -> draw).
   ========================================================================= */

/* -------------------------------------------------------------------------
   1. Config: the one place for frame directory, count and filename pattern.
   ------------------------------------------------------------------------- */
const CONFIG = {
  sets: {
    desktop: { dir: 'assets/sequence/',        width: 1284, height: 724 },
    /* pan: on tall screens the crop slides sideways so it ends on the loom. x = source px to
       centre on, from/to = section progress over which it moves. */
    mobile:  { dir: 'assets/sequence-mobile/', width: 960,  height: 724, pan: { x: 808, from: 0.56, to: 0.82 } },
  },
  /* Narrow or portrait: mobile frames + picture-top layout. Same query as style.css and the <picture> sources. */
  mobileQuery: '(max-width: 47.99rem), (orientation: portrait)',
  count: 145,            // frames in the sequence
  firstNumber: 1,        // number in the first filename
  pad: 4,                // frame-0001
  prefix: 'frame-',
  ext: '.webp',
  focus: [0.5, 0.5],     // cover-fit focal point, object-position semantics (matches .seq__poster)
  loadSteps: [8, 4, 2, 1],   // fetch every 8th frame first, then fill in
  fetchConcurrency: 6,
  decodeConcurrency: 2,
  decodeAhead: 12,       // decoded frames kept ahead of the position (in scroll direction)
  decodeBehind: 6,       // and behind it
  keyStep: 8,            // every 8th frame stays decoded as a fallback (about 19 frames)
  blend: true,           // cross-blend neighbouring frames for in-between positions
  blendLevels: 12,       // blend alpha is quantised to 1/12 steps (fewer redraws)
};

const frameUrl = (set, i) =>
  set.dir + CONFIG.prefix + String(i + CONFIG.firstNumber).padStart(CONFIG.pad, '0') + CONFIG.ext;

const S_IDLE = 0, S_FETCHING = 1, S_FETCHED = 2, S_DECODING = 3, S_DECODED = 4;


/* -------------------------------------------------------------------------
   2. Player
   ------------------------------------------------------------------------- */
class SequencePlayer {
  constructor(section, canvas) {
    this.section = section;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: false });
    this.progressEl = section.querySelector('.seq__progress');
    const n = CONFIG.count;
    this.n = n;
    this.state = new Uint8Array(n);
    this.blobs = new Array(n).fill(null);
    this.bitmaps = new Array(n).fill(null);
    this.urls = new Array(n).fill('');
    this.isKey = new Uint8Array(n);
    for (let i = 0; i < n; i += CONFIG.keyStep) this.isKey[i] = 1;
    this.isKey[n - 1] = 1;

    this.pos = 0;           // fractional frame position
    this.idx = 0;           // integer frame position (for window bookkeeping)
    this.dir = 1;
    this.fetching = 0;
    this.decoding = 0;
    this.fetchedCount = 0;
    this.generation = 0;
    this.abort = null;
    this.dirty = true;
    this.lastKey = -1;
    this.drawn = false;
    this.active = true;     // section on screen
    this.destroyed = false;

    // crop rectangle in source pixels, recomputed on resize only
    this.sx = 0; this.sy = 0; this.sw = 1; this.sh = 1;
    this.sxFrom = 0; this.sxTo = 0;   // horizontal crop at the start and end of the pan
    this.cssW = 0; this.cssH = 0;

    // stats for honest measurement (window.__seq)
    this.stats = { draws: 0, blends: 0, fallbacks: 0, bytes: 0, decodeMs: 0, decodes: 0, maxDecoded: 0 };

    this.ro = new ResizeObserver(entries => this.onResize(entries[0]));
    this.ro.observe(canvas);
    this.io = new IntersectionObserver(e => { this.active = e[0].isIntersecting; if (this.active) this.dirty = true; });
    this.io.observe(section);

    this.setSet(matchMedia(CONFIG.mobileQuery).matches ? CONFIG.sets.mobile : CONFIG.sets.desktop);
  }

  /* Switch frame set (desktop <-> mobile). Drops everything and starts loading again. */
  setSet(set) {
    if (this.set === set) return;
    this.set = set;
    this.generation++;
    if (this.abort) this.abort.abort();
    this.abort = new AbortController();
    for (let i = 0; i < this.n; i++) {
      if (this.bitmaps[i]) this.bitmaps[i].close();
      this.bitmaps[i] = null;
      this.blobs[i] = null;
      this.state[i] = S_IDLE;
      this.urls[i] = frameUrl(set, i);
    }
    this.fetching = 0;
    this.decoding = 0;
    this.fetchedCount = 0;
    this.stats.bytes = 0;
    this.drawn = false;
    this.section.dataset.canvas = 'off';
    this.section.dataset.state = 'loading';
    this.writeLoaded();
    this.computeCrop();
    this.pump();
  }

  /* ---- loading --------------------------------------------------------- */

  pickFetch() {
    const n = this.n, st = this.state, cur = this.idx, dir = this.dir;
    // 1. coarse pass (every loadSteps[0]-th frame, plus the last), nearest first
    // 2. then the decode window around the position, at full density
    // 3. then the finer passes, nearest first, ahead weighted over behind
    const steps = CONFIG.loadSteps;
    let best = -1, bestD = 1e9;
    const coarse = steps[0];
    for (let i = 0; i < n; i++) {
      if (st[i] !== S_IDLE || !(i % coarse === 0 || i === n - 1)) continue;
      const d = this.weigh(i - cur, dir);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) return best;
    const lo = dir >= 0 ? cur - CONFIG.decodeBehind : cur - CONFIG.decodeAhead;
    const hi = dir >= 0 ? cur + CONFIG.decodeAhead : cur + CONFIG.decodeBehind;
    for (let i = Math.max(0, lo); i <= Math.min(n - 1, hi); i++) {
      if (st[i] !== S_IDLE) continue;
      const d = this.weigh(i - cur, dir);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) return best;
    for (let s = 1; s < steps.length; s++) {
      const step = steps[s];
      for (let i = 0; i < n; i += step) {
        if (st[i] !== S_IDLE) continue;
        const d = this.weigh(i - cur, dir);
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  weigh(delta, dir) {
    // distance in the scroll direction counts once, behind counts twice
    return delta * dir >= 0 ? Math.abs(delta) : Math.abs(delta) * 2;
  }

  inWindow(i) {
    const cur = this.idx;
    if (this.dir >= 0) return i >= cur - CONFIG.decodeBehind && i <= cur + CONFIG.decodeAhead;
    return i >= cur - CONFIG.decodeAhead && i <= cur + CONFIG.decodeBehind;
  }

  pickDecode() {
    const n = this.n, st = this.state, cur = this.idx, dir = this.dir;
    let best = -1, bestD = 1e9;
    // window first
    for (let i = 0; i < n; i++) {
      if (st[i] !== S_FETCHED || !this.inWindow(i)) continue;
      const d = this.weigh(i - cur, dir);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) return best;
    // then the key frames (fallbacks for fast scrolls)
    for (let i = 0; i < n; i++) {
      if (st[i] !== S_FETCHED || !this.isKey[i]) continue;
      const d = this.weigh(i - cur, dir);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  pump() {
    if (this.destroyed) return;
    while (this.fetching < CONFIG.fetchConcurrency) {
      const i = this.pickFetch();
      if (i < 0) break;
      this.fetchFrame(i);
    }
    while (this.decoding < CONFIG.decodeConcurrency) {
      const i = this.pickDecode();
      if (i < 0) break;
      this.decodeFrame(i);
    }
  }

  fetchFrame(i) {
    const gen = this.generation;
    this.state[i] = S_FETCHING;
    this.fetching++;
    // The coarse pass is what the user sees first, so it gets high priority.
    const priority = this.isKey[i] ? 'high' : 'low';
    fetch(this.urls[i], { signal: this.abort.signal, priority })
      .then(r => { if (!r.ok) throw new Error(r.status + ' ' + this.urls[i]); return r.blob(); })
      .then(blob => {
        if (gen !== this.generation || this.destroyed) return;
        this.fetching--;
        this.blobs[i] = blob;
        this.state[i] = S_FETCHED;
        this.fetchedCount++;
        this.stats.bytes += blob.size;
        this.writeLoaded();
        this.pump();
      })
      .catch(err => {
        if (gen !== this.generation || this.destroyed) return;
        this.fetching--;
        if (err && err.name === 'AbortError') return;
        // A missing frame is skipped for good (state stays FETCHING so it is not retried);
        // the nearest decoded frame is drawn in its place.
        console.warn('[sequence] frame failed:', err && err.message);
        this.failed = (this.failed || 0) + 1;
        this.pump();
      });
  }

  decodeFrame(i) {
    const gen = this.generation;
    this.state[i] = S_DECODING;
    this.decoding++;
    const t0 = performance.now();
    createImageBitmap(this.blobs[i])
      .then(bmp => {
        this.decoding--;
        if (gen !== this.generation || this.destroyed) { bmp.close(); return; }
        this.stats.decodeMs += performance.now() - t0;
        this.stats.decodes++;
        if (!this.inWindow(i) && !this.isKey[i]) {
          // scrolled away while decoding
          bmp.close();
          this.state[i] = S_FETCHED;
        } else {
          this.bitmaps[i] = bmp;
          this.state[i] = S_DECODED;
          // a nearer frame may now be available
          if (Math.abs(i - this.pos) < 16) this.dirty = true;
        }
        this.pump();
      })
      .catch(() => {
        this.decoding--;
        if (gen !== this.generation) return;
        this.state[i] = S_FETCHED;
      });
  }

  evict() {
    let decoded = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.state[i] !== S_DECODED) continue;
      if (this.isKey[i] || this.inWindow(i) || i === this.shownA || i === this.shownB) { decoded++; continue; }
      this.bitmaps[i].close();
      this.bitmaps[i] = null;
      this.state[i] = S_FETCHED;
    }
    if (decoded > this.stats.maxDecoded) this.stats.maxDecoded = decoded;
  }

  writeLoaded() {
    const f = this.fetchedCount / this.n;
    if (this.progressEl) this.progressEl.style.setProperty('--seq-loaded', f.toFixed(3));
    if (this.fetchedCount >= this.n - (this.failed || 0)) this.section.dataset.state = 'ready';
  }

  /* ---- geometry -------------------------------------------------------- */

  onResize(entry) {
    const box = entry.contentBoxSize && entry.contentBoxSize[0];
    const w = box ? box.inlineSize : entry.contentRect.width;
    const h = box ? box.blockSize : entry.contentRect.height;
    if (w < 1 || h < 1) return;
    this.cssW = w;
    this.cssH = h;
    this.computeCrop();
    // Draw now (ResizeObserver runs before paint), so the cleared canvas never shows.
    this.dirty = true;
    this.draw();
  }

  computeCrop() {
    const set = this.set, w = this.cssW, h = this.cssH;
    if (!set || !w || !h) return;
    // cover fit: scale = css px per source px
    const scale = Math.max(w / set.width, h / set.height);
    const sw = w / scale, sh = h / scale;
    this.sw = sw; this.sh = sh;
    const room = set.width - sw;
    this.sxFrom = room * CONFIG.focus[0];
    this.sxTo = set.pan ? Math.min(room, Math.max(0, set.pan.x - sw / 2)) : this.sxFrom;
    this.applyPan();
    this.sy = (set.height - sh) * CONFIG.focus[1];
    // Backing store: never more pixels than the source crop holds (the source is 724 px tall),
    // never more than css * devicePixelRatio. The compositor scales the rest for free.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const density = Math.min(dpr, 1 / scale);
    const bw = Math.max(1, Math.round(w * density));
    const bh = Math.max(1, Math.round(h * density));
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;   // clears the canvas; the caller redraws in the same task
      this.canvas.height = bh;
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = 'high';
      this.drawn = false;
    }
    this.lastKey = -1;
  }

  /* ---- per frame (no allocation, no layout reads) ---------------------- */

  applyPan() {
    const pan = this.set.pan;
    let t = pan ? (this.pos / (this.n - 1) - pan.from) / (pan.to - pan.from) : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const sx = this.sxFrom + (this.sxTo - this.sxFrom) * t * t * (3 - 2 * t);
    if (sx !== this.sx) { this.sx = sx; this.lastKey = -1; }
  }

  update(progress) {
    const n = this.n;
    const pos = progress * (n - 1);
    if (pos !== this.pos) {
      if (pos > this.pos) this.dir = 1; else this.dir = -1;
      this.pos = pos;
      this.applyPan();
      const idx = pos + 0.5 | 0;
      if (idx !== this.idx) {
        this.idx = idx;
        this.evict();
        this.pump();
      }
      this.dirty = true;
    }
    if (this.dirty && this.active) this.draw();
  }

  nearestDecoded(i) {
    if (this.state[i] === S_DECODED) return i;
    for (let d = 1; d < this.n; d++) {
      // look in the scroll direction first
      const a = i + d * this.dir, b = i - d * this.dir;
      if (a >= 0 && a < this.n && this.state[a] === S_DECODED) return a;
      if (b >= 0 && b < this.n && this.state[b] === S_DECODED) return b;
    }
    return -1;
  }

  draw() {
    this.dirty = false;
    if (!this.cssW) return;
    const n = this.n, pos = this.pos;
    let a = pos | 0;
    if (a > n - 1) a = n - 1;
    let frac = pos - a;
    let q = CONFIG.blend ? Math.round(frac * CONFIG.blendLevels) : (frac < 0.5 ? 0 : CONFIG.blendLevels);
    if (q === CONFIG.blendLevels) { a = Math.min(a + 1, n - 1); q = 0; }
    const b = a + 1;

    const showA = this.nearestDecoded(a);
    if (showA < 0) return; // nothing decoded yet: poster stays visible
    const canBlend = q > 0 && showA === a && b < n && this.state[b] === S_DECODED;
    const showB = canBlend ? b : -1;
    const key = (showA * 64 + (canBlend ? q : 0)) * 2 + (canBlend ? 1 : 0);
    if (key === this.lastKey && this.drawn) return;
    this.lastKey = key;

    const ctx = this.ctx, cw = this.canvas.width, ch = this.canvas.height;
    const sx = this.sx, sy = this.sy, sw = this.sw, sh = this.sh;
    ctx.globalAlpha = 1;
    ctx.drawImage(this.bitmaps[showA], sx, sy, sw, sh, 0, 0, cw, ch);
    if (canBlend) {
      ctx.globalAlpha = q / CONFIG.blendLevels;
      ctx.drawImage(this.bitmaps[showB], sx, sy, sw, sh, 0, 0, cw, ch);
      ctx.globalAlpha = 1;
      this.stats.blends++;
    }
    if (showA !== a) this.stats.fallbacks++;
    this.stats.draws++;
    this.shownA = showA;
    this.shownB = showB;
    if (!this.drawn) {
      this.drawn = true;
      this.section.dataset.canvas = 'on';
    }
  }

  destroy() {
    this.destroyed = true;
    this.generation++;
    if (this.abort) this.abort.abort();
    this.ro.disconnect();
    this.io.disconnect();
    for (let i = 0; i < this.n; i++) {
      if (this.bitmaps[i]) this.bitmaps[i].close();
      this.bitmaps[i] = null;
      this.blobs[i] = null;
    }
    this.section.dataset.canvas = 'off';
    this.section.dataset.state = 'idle';
  }
}


/* -------------------------------------------------------------------------
   3. Motion: Lenis + GSAP ticker + ScrollTrigger. One frame driver.
   ------------------------------------------------------------------------- */
const root = document.documentElement;
const section = document.getElementById('sequence');
const canvas = document.getElementById('seq-canvas');
const header = document.getElementById('site-header');

const motion = {
  on: false,
  lenis: null,
  st: null,
  tl: null,
  player: null,
  tick: null,
  mobileMq: null,
  onMobileChange: null,
};

function libsReady() {
  return typeof window.Lenis === 'function' && window.gsap && window.ScrollTrigger;
}

/* Mouse, keyboard and touch: one scroll gesture moves to the next resting point (the start, each
   text beat, the end, then Work), playing the frames in between. On touch the picture follows the
   finger while it is down; on release one swipe lands on the next point in its direction, a short
   slow drag falls back to the point it began at. Below Work, touch scrolls freely.
   It only chooses Lenis scroll targets, so Lenis stays the only smoother. */
function createStepper(st) {
  const DUR = 1.1;        // seconds per step
  const QUIET = 200;      // ms without wheel events that ends a gesture (covers trackpad momentum)
  const work = document.getElementById('work');
  const points = [...section.querySelectorAll('[data-beat]')].map(el => {
    const [a, b, c, d] = el.dataset.show.split(/\s+/).map(Number);
    const p = b <= a ? 0 : d <= c ? 1 : (b + c) / 2;
    return Math.round(p * (CONFIG.count - 1)) / (CONFIG.count - 1); // rest on a whole, sharp frame
  });
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  let lenis = null, dest = 0, stepAt = -1e9, lastAt = -1e9, lastSize = 0, lastDir = 0, used = false, settleTimer = 0;

  const workY = () => Math.round(work.getBoundingClientRect().top + window.scrollY - header.offsetHeight);
  const stops = () => [...points.map(p => Math.round(st.start + p * (st.end - st.start))), workY()];
  const moving = () => performance.now() - stepAt < DUR * 1000 && Math.abs(lenis.targetScroll - dest) < 2;
  const here = () => (moving() ? dest : lenis.targetScroll);
  /* True when a move of d px from y belongs to the page below, which scrolls normally. */
  const free = (y, d) => {
    const w = workY();
    return d > 0 ? y >= w - 2 : y > w + 2 && y + d >= w;
  };

  function go(target, duration = DUR) {
    dest = target;
    stepAt = performance.now();
    lenis.scrollTo(target, { duration, easing: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2) });
  }
  function step(dir, origin) {
    const from = origin === undefined ? here() : origin, list = stops();
    const target = dir > 0 ? list.find(y => y > from + 4) : list.reverse().find(y => y < from - 4);
    if (target !== undefined) go(target);
  }

  /* Touch. Lenis (syncTouch) moves the page under the finger; on release we replace its inertia
     with one step. A swipe is 28 px of travel or a quick flick; anything less returns to the start. */
  const touch = { on: false, from: 0, y0: 0, t0: 0, y: 0, free: false };
  const SWIPE_PX = 28, FLICK_PX_PER_MS = 0.35, TOUCH_DUR = 0.7;
  function touchGesture({ event }) {
    const t = (event.changedTouches || event.targetTouches || [])[0];
    if (event.type === 'touchstart') {
      if (glide.on) cancelGlide();
      touch.on = !!t;
      if (!t) return true;
      touch.from = here(); touch.y0 = touch.y = t.clientY; touch.t0 = performance.now();
      return true;
    }
    if (!touch.on) return true;
    if (event.type === 'touchmove') { if (t) touch.y = t.clientY; return true; }
    if (event.type !== 'touchend' && event.type !== 'touchcancel') return true;
    touch.on = false;
    if (t) touch.y = t.clientY;
    const travel = touch.y0 - touch.y;               // > 0: finger moved up, page goes down
    const speed = Math.abs(travel) / Math.max(1, performance.now() - touch.t0);
    const dir = Math.sign(travel);
    const swipe = Math.abs(travel) >= SWIPE_PX || speed >= FLICK_PX_PER_MS;
    const w = workY();
    // Started and ended below Work: ordinary scrolling, unless the inertia would carry into the sequence.
    if (touch.from >= w - 2 || here() >= w - 2) {
      const carry = dir < 0 ? -Math.pow(Math.abs(lenis.velocity), 1.5) : 0;
      if (touch.from < w - 2 || lenis.targetScroll + carry >= w - 2) return true;
      // Dragged or flung up from the page into the sequence: land on a point, never between.
      if (swipe) step(-1, lenis.targetScroll); else go(w, 0.35);
      return false;
    }
    if (swipe && dir) step(dir, touch.from);
    else {
      const near = stops().reduce((a, b) => (Math.abs(b - touch.from) < Math.abs(a - touch.from) ? b : a));
      go(near, 0.45);
    }
    return false;                                     // swallow Lenis's touch inertia
  }

  function wheel(data) {
    const { deltaY: d, event } = data;
    if (event.type.indexOf('touch') === 0) return touchGesture(data);
    if (event.type !== 'wheel' || event.ctrlKey || !d) return true;
    // A wheel during a link glide stops the glide; the wheel then counts as a new gesture.
    if (glide.on) { cancelGlide(); lastAt = -1e9; }
    const now = performance.now(), size = Math.abs(d), dir = Math.sign(d);
    // New gesture: after a pause, on a change of direction, or a wheel still turning after the step ended.
    const fresh = now - lastAt > QUIET || dir !== lastDir || (now - stepAt > DUR * 900 && size >= 40 && size >= lastSize);
    lastAt = now; lastSize = size; lastDir = dir;
    if (fresh) used = false;
    if (!used) {
      if (free(here(), d)) return true;
      used = true;
      step(dir);
    }
    event.preventDefault(); // the rest of the gesture is swallowed
    return false;
  }

  function onKey(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const space = e.key === ' ';
    if (space && e.target.closest('a, button, input, textarea, select, [contenteditable]')) return;
    const dir = e.key === 'ArrowDown' || e.key === 'PageDown' || (space && !e.shiftKey) ? 1
      : e.key === 'ArrowUp' || e.key === 'PageUp' || (space && e.shiftKey) ? -1 : 0;
    if (!dir) return;
    cancelGlide();
    if (free(here(), dir * window.innerHeight * 0.9)) return;
    e.preventDefault();
    if (!e.repeat || !moving()) step(dir);
  }

  /* Scrollbar drags and other native scrolls: once they pause, settle on the nearest point. */
  function settle() {
    clearTimeout(settleTimer);
    if (!fine && lenis.isScrolling === 'native' && !glide.on) return;
    if (lenis.isScrolling === 'native' && !glide.on) settleTimer = setTimeout(() => {
      const y = window.scrollY;
      if (y > workY() - 2) return;
      const near = stops().reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a));
      if (Math.abs(near - y) > 4) go(near, 0.6);
    }, 250);
  }

  return {
    wheel,
    start(instance) {
      lenis = instance;
      lenis.on('scroll', settle);
      window.addEventListener('keydown', onKey);
    },
    stop() {
      clearTimeout(settleTimer);
      window.removeEventListener('keydown', onKey);
    },
  };
}

function startMotion() {
  const { gsap, ScrollTrigger, Lenis } = window;
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });

  root.dataset.seq = 'motion';

  // Progress is measured by this trigger (CSS sticky does the pinning).
  const st = ScrollTrigger.create({ trigger: section, start: 'top top', end: 'bottom bottom' });
  const stepper = createStepper(st);

  // Touch screens: Lenis also smooths the finger and damps flicks. Still the only smoother.
  const lenis = new Lenis({
    autoRaf: false,
    syncTouch: matchMedia('(pointer: coarse)').matches,
    syncTouchLerp: 0.1,
    touchInertiaExponent: 1.5,
    virtualScroll: data => stepper.wheel(data),
  });
  stepper.start(lenis);
  lenis.on('scroll', ScrollTrigger.update);

  const player = new SequencePlayer(section, canvas);


  // Header: transparent while the picture is under it, solid once the sequence has gone past it.
  // (An IntersectionObserver misses the case where a header link lands Work exactly at the header edge.)
  const headerSt = ScrollTrigger.create({
    trigger: section,
    start: 'top top',
    end: () => 'bottom top+=' + (header.offsetHeight + 1),
    onLeave: () => { header.dataset.over = 'page'; },
    onEnterBack: () => { header.dataset.over = 'sequence'; },
  });
  header.dataset.over = headerSt.progress >= 1 ? 'page' : 'sequence';

  // Beats: one GSAP timeline, duration 1 = section progress, scrubbed directly by the scroll.
  const tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: section, start: 'top top', end: 'bottom bottom', scrub: true },
  });
  section.querySelectorAll('[data-beat]').forEach(el => {
    const [a, b, c, d] = (el.dataset.show || '0 0 1 1').split(/\s+/).map(Number);
    if (b > a) tl.fromTo(el, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: b - a, ease: 'power1.out' }, a);
    else gsap.set(el, { opacity: 1, y: 0 });
    if (d > c) tl.to(el, { opacity: 0, y: -24, duration: d - c, ease: 'power1.in' }, c);
  });
  tl.set({}, {}, 1); // pin the timeline length to exactly 1

  /* Work: each picture is scrubbed in by the scroll (a clip-path curtain that opens 14% from the
     bottom, and a slow parallax inside the frame), then its text is revealed once by a CSS
     transition. Transform, opacity and clip-path only. Reverted in stopMotion. */
  const workCtx = gsap.context(() => {
    document.querySelectorAll('[data-project]').forEach(article => {
      const fig = article.querySelector('.project__image');
      const img = fig && fig.querySelector('img');
      if (fig && img) {
        gsap.fromTo(fig, { clipPath: 'inset(0% 0% 14% 0%)' }, {
          clipPath: 'inset(0% 0% 0% 0%)', ease: 'none',
          scrollTrigger: { trigger: fig, start: 'top 92%', end: 'top 50%', scrub: true },
        });
        gsap.fromTo(img, { yPercent: -4, scale: 1.1 }, {
          yPercent: 4, scale: 1.1, ease: 'none',
          scrollTrigger: { trigger: fig, start: 'top bottom', end: 'bottom top', scrub: true },
        });
      }
      const parts = article.querySelectorAll('.project__intro > *, .project__data > div');
      parts.forEach((el, i) => { el.setAttribute('data-reveal', ''); el.style.setProperty('--i', i); });
      ScrollTrigger.create({
        trigger: article.querySelector('.project__text'),
        start: 'top 88%',
        end: 'max',           // stays active below, so a reload far down still reveals the text
        once: true,
        onEnter: () => article.classList.add('is-in'),
      });
    });
  });

  const tick = time => {
    lenis.raf(time * 1000);         // Lenis first: scrolls, fires 'scroll' -> ScrollTrigger.update
    player.update(st.progress);     // then the canvas, from the same frame's progress
  };
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  const mobileMq = matchMedia(CONFIG.mobileQuery);
  const onMobileChange = () => player.setSet(mobileMq.matches ? CONFIG.sets.mobile : CONFIG.sets.desktop);
  mobileMq.addEventListener('change', onMobileChange);

  Object.assign(motion, { on: true, stepper, lenis, st, headerSt, tl, workCtx, player, tick, mobileMq, onMobileChange });
  window.__seq = { player, lenis, st, config: CONFIG };

  // Fonts change the height of everything below the sequence.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => motion.on && ScrollTrigger.refresh());
}

function stopMotion() {
  const { gsap } = window;
  cancelGlide();
  gsap.ticker.remove(motion.tick);
  motion.mobileMq.removeEventListener('change', motion.onMobileChange);
  motion.tl.scrollTrigger && motion.tl.scrollTrigger.kill();
  motion.tl.kill();
  motion.st.kill();
  motion.headerSt.kill();
  motion.workCtx.revert();
  document.querySelectorAll('[data-project]').forEach(a => {
    a.classList.remove('is-in');
    a.querySelectorAll('[data-reveal]').forEach(el => { el.removeAttribute('data-reveal'); el.style.removeProperty('--i'); });
  });
  delete header.dataset.over; // static CSS keeps the header solid
  motion.player.destroy();
  motion.stepper.stop();
  motion.lenis.destroy();
  section.querySelectorAll('[data-beat]').forEach(el => gsap.set(el, { clearProps: 'opacity,transform' }));
  Object.assign(motion, { on: false, lenis: null, st: null, headerSt: null, tl: null, workCtx: null, player: null, tick: null });
  root.dataset.seq = 'static';
  window.__seq = null;
}

/* Section progress of the three static stills (frames 1, 100 and 145). */
const STILL_PROGRESS = [0, 99 / (CONFIG.count - 1), 1];
const stillEls = () => [document.getElementById('seq-media'), ...section.querySelectorAll('.seq__still')];

/* Keep the reader's place when the layout changes height (motion <-> static).
   Inside the sequence, the pinned position maps to the nearest still and back. */
function keepPlace(change) {
  const blocks = document.querySelectorAll('main > section, .site-footer');
  let anchor = null, offset = 0, inSeq = false;
  for (const el of blocks) {
    const r = el.getBoundingClientRect();
    if (r.bottom > 0) { anchor = el; offset = r.top; inSeq = el === section; break; }
  }
  let still = 0;
  if (inSeq) {
    if (motion.on) {
      const p = motion.st.progress;
      still = STILL_PROGRESS.reduce((best, v, i) => (Math.abs(v - p) < Math.abs(STILL_PROGRESS[best] - p) ? i : best), 0);
    } else {
      stillEls().forEach((el, i) => { if (el.getBoundingClientRect().top < window.innerHeight / 2) still = i; });
    }
  }
  change();
  if (!anchor) return;
  if (inSeq) {
    let y = 0;
    if (motion.on) y = motion.st.start + STILL_PROGRESS[still] * (motion.st.end - motion.st.start);
    else if (still > 0) y = stillEls()[still].getBoundingClientRect().top + window.scrollY - header.offsetHeight;
    window.scrollTo(0, Math.round(y));
    return;
  }
  const top = anchor.getBoundingClientRect().top + window.scrollY;
  window.scrollTo(0, Math.round(top - offset));
}


/* -------------------------------------------------------------------------
   4. Navigation: every in-page link (a[href^="#"]) and back/forward go through go():
      a visible Lenis glide of 0.6 to 0.9 s on mouse/trackpad, a native smooth scroll on
      touch, an instant jump in static mode, on load with a hash, or for zero distance.
   ------------------------------------------------------------------------- */
const glide = { on: false, token: 0 };   // a link glide is running (the stepper stands aside)
const coarseMq = matchMedia('(pointer: coarse)');
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2);

function focusTarget(el) {
  if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

/* Scroll position that puts el under the fixed header (honours scroll-padding-top). #top is 0. */
function targetY(el) {
  if (!el || el.id === 'top') return 0;
  const pad = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
  const max = Math.max(0, root.scrollHeight - window.innerHeight);
  return Math.min(max, Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - pad)));
}

/* Stop a running glide where it is (a wheel, key or mode change took over). */
function cancelGlide() {
  if (!glide.on) return;
  glide.on = false;
  glide.token++;
  if (motion.on) motion.lenis.reset();
}

/* The one scroll for links and history. dest: a y in px or an element. */
function go(dest, { immediate = false } = {}) {
  const y = typeof dest === 'number' ? dest : targetY(dest);
  const dist = Math.abs(y - window.scrollY);
  const token = ++glide.token;
  glide.on = false;
  if (immediate || dist < 1 || !motion.on) {
    if (motion.on) motion.lenis.scrollTo(y, { immediate: true, force: true });
    else window.scrollTo({ top: y, behavior: 'instant' });
    return;
  }
  if (coarseMq.matches) {
    // Touch: the browser's own smooth scroll; Lenis (syncTouch) follows the native scroll events.
    window.scrollTo({ top: y, behavior: 'smooth' });
    return;
  }
  const duration = Math.min(0.9, Math.max(0.6, 0.5 + 0.25 * dist / window.innerHeight));
  glide.on = true;
  motion.lenis.scrollTo(y, {
    duration,
    easing: easeInOut,
    force: true,
    onComplete: () => { if (glide.token === token) glide.on = false; },
  });
}

document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const id = a.getAttribute('href').slice(1);
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  e.preventDefault();
  const focusEl = id === 'top' ? section : target;
  if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
  go(target);
  focusTarget(focusEl);   // preventScroll: the glide does the moving
});

/* Back/forward between hashes: the same glide. The browser must not jump there first. */
if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
  // Reloads and returns from other pages still get the browser's own position restore.
  window.addEventListener('pagehide', () => { history.scrollRestoration = 'auto'; });
  window.addEventListener('pageshow', () => { history.scrollRestoration = 'manual'; });
}
window.addEventListener('popstate', () => {
  const id = location.hash.slice(1);
  const el = id ? document.getElementById(id) : null;
  if (id && !el) return;
  go(el || 0);
});

/* Keyboard focus inside a beat that is faded out (e.g. the "See the three buildings" link):
   scroll to where that beat is fully shown, so focus is never on invisible text.
   Mouse clicks (no :focus-visible) and link glides are left alone. */
section.addEventListener('focusin', e => {
  if (!motion.on || glide.on || !e.target.matches(':focus-visible')) return;
  const beat = e.target.closest('[data-beat]');
  if (!beat) return;
  const [a, b, c, d] = (beat.dataset.show || '0 0 1 1').split(/\s+/).map(Number);
  const p = d > c ? (b + c) / 2 : Math.max(b, Math.min(1, (b + 1) / 2));
  const y = motion.st.start + p * (motion.st.end - motion.st.start);
  motion.lenis.scrollTo(Math.round(y), { immediate: true });
});


/* -------------------------------------------------------------------------
   5. Boot
   ------------------------------------------------------------------------- */
window.__seqBooted = true;

const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');

let forcedStatic = false; // test hook only: window.__seqForceStatic(true|false)

function applyMode(initial) {
  const want = !forcedStatic && !reduceMq.matches && libsReady() && 'createImageBitmap' in window;
  if (want === motion.on && !initial) return;
  if (initial) {
    if (want) startMotion(); else root.dataset.seq = 'static';
    return;
  }
  keepPlace(() => (want ? startMotion() : stopMotion()));
}

applyMode(true);

/* Page load with a hash: jump there at once (no glide), and again once the fonts have
   settled the layout, unless the reader has already moved. */
if (location.hash.length > 1) {
  const el = document.getElementById(location.hash.slice(1));
  if (el) {
    go(el, { immediate: true });
    const landed = window.scrollY;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => {
      if (Math.abs(window.scrollY - landed) < 2) go(el, { immediate: true });
    });
  }
}

reduceMq.addEventListener('change', () => applyMode(false));
/* Same path as a live reduced-motion change; for tests that cannot emulate the media query. */
window.__seqForceStatic = on => { forcedStatic = !!on; applyMode(false); };
