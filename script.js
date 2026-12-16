/* =========================================================================
   Ord & Lisle, Architects. script.js
   1. Config         frame set, count, filename pattern, loader and window sizes
   2. Player         fetch -> Blob, sliding window of decoded ImageBitmaps, canvas draw
   3. Motion         Lenis + GSAP ticker + ScrollTrigger (one frame driver), beats
   4. Navigation     in-page links through Lenis, focus moves to the target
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

function startMotion() {
  const { gsap, ScrollTrigger, Lenis } = window;
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });

  root.dataset.seq = 'motion';

  // Touch screens: Lenis also smooths the finger and damps flicks. Still the only smoother.
  const lenis = new Lenis({
    autoRaf: false,
    syncTouch: matchMedia('(pointer: coarse)').matches,
    syncTouchLerp: 0.1,
    touchInertiaExponent: 1.5,
  });
  lenis.on('scroll', ScrollTrigger.update);

  const player = new SequencePlayer(section, canvas);

  // Progress of the pinned run (CSS sticky does the pinning; ScrollTrigger only measures).
  const st = ScrollTrigger.create({ trigger: section, start: 'top top', end: 'bottom bottom' });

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

  const tick = time => {
    lenis.raf(time * 1000);         // Lenis first: scrolls, fires 'scroll' -> ScrollTrigger.update
    player.update(st.progress);     // then the canvas, from the same frame's progress
  };
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  const mobileMq = matchMedia(CONFIG.mobileQuery);
  const onMobileChange = () => player.setSet(mobileMq.matches ? CONFIG.sets.mobile : CONFIG.sets.desktop);
  mobileMq.addEventListener('change', onMobileChange);

  Object.assign(motion, { on: true, lenis, st, headerSt, tl, player, tick, mobileMq, onMobileChange });
  window.__seq = { player, lenis, st, config: CONFIG };

  // Fonts change the height of everything below the sequence.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => motion.on && ScrollTrigger.refresh());
}

function stopMotion() {
  const { gsap } = window;
  gsap.ticker.remove(motion.tick);
  motion.mobileMq.removeEventListener('change', motion.onMobileChange);
  motion.tl.scrollTrigger && motion.tl.scrollTrigger.kill();
  motion.tl.kill();
  motion.st.kill();
  motion.headerSt.kill();
  delete header.dataset.over; // static CSS keeps the header solid
  motion.player.destroy();
  motion.lenis.destroy();
  section.querySelectorAll('[data-beat]').forEach(el => gsap.set(el, { clearProps: 'opacity,transform' }));
  Object.assign(motion, { on: false, lenis: null, st: null, headerSt: null, tl: null, player: null, tick: null });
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
   4. Navigation: in-page links scroll through Lenis when it runs, then move focus.
   ------------------------------------------------------------------------- */
function focusTarget(el) {
  if (!el.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const id = a.getAttribute('href').slice(1);
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  e.preventDefault();
  const focusEl = id === 'top' ? section : (id === 'main' ? document.getElementById('main') : target);
  if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
  if (motion.on) {
    motion.lenis.scrollTo(id === 'top' ? 0 : target, {
      immediate: id === 'main',
      onComplete: () => focusTarget(focusEl),
    });
  } else {
    if (id === 'top') window.scrollTo(0, 0); else target.scrollIntoView();
    focusTarget(focusEl);
  }
});

/* Keyboard focus inside a beat that is faded out (e.g. the "See the three buildings" link):
   scroll to where that beat is fully shown, so focus is never on invisible text. */
section.addEventListener('focusin', e => {
  if (!motion.on) return;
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
reduceMq.addEventListener('change', () => applyMode(false));
/* Same path as a live reduced-motion change; for tests that cannot emulate the media query. */
window.__seqForceStatic = on => { forcedStatic = !!on; applyMode(false); };
