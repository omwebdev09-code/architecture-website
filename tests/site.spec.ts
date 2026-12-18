import { test, expect, type Page } from '@playwright/test';
import * as fs from 'node:fs';

/* Contract: claude.md sections 5 and 6. Replaces the obsolete three.js tests.
   Site files are never edited here. Run with one worker (see playwright.config.ts). */

const SHOTS = 'C:/Users/aarti/AppData/Local/Temp/claude/s/047819291623/scratchpad/shots';
fs.mkdirSync(SHOTS, { recursive: true });

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 320, height: 640 },
  { width: 844, height: 390 },
];

const CDN_BLOCK = /cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com/;
const CDN_LIBS = [
  'cdn.jsdelivr.net/npm/lenis@1.3.30/dist/lenis.css',
  'cdn.jsdelivr.net/npm/lenis@1.3.30/dist/lenis.min.js',
  'cdn.jsdelivr.net/npm/gsap@3.15.1/dist/gsap.min.js',
  'cdn.jsdelivr.net/npm/gsap@3.15.1/dist/ScrollTrigger.min.js',
];

// Scroll positions (section progress 0..1) at which beats are checked.
const PROGRESS_POINTS = [0, 0.05, 0.15, 0.22, 0.27, 0.36, 0.46, 0.52, 0.57, 0.66, 0.75, 0.81, 0.87, 0.95, 1];
const FICTION = 'Ord & Lisle is a fictional practice. The people, projects and drawings here were invented for a design study.';
const AI_IMAGES = 'The pictures of the three buildings, including the moving sequence at the top of the page, are AI-generated.';

/* ------------------------------------------------------------------ helpers */

type Watch = { errors: string[]; pageErrors: string[]; failed: string[]; cdn: string[] };

function watch(page: Page): Watch {
  const w: Watch = { errors: [], pageErrors: [], failed: [], cdn: [] };
  page.on('console', m => { if (m.type() === 'error') w.errors.push(m.text()); });
  page.on('pageerror', e => w.pageErrors.push(e.message));
  page.on('requestfailed', r => w.failed.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));
  page.on('response', r => {
    if (r.status() >= 400) w.failed.push(`${r.status()} ${r.url()}`);
    if (CDN_LIBS.some(u => r.url().includes(u))) w.cdn.push(`${r.status()} ${r.url()}`);
  });
  return w;
}

const openSite = (page: Page) => page.goto('/', { waitUntil: 'load' });

async function waitMotion(page: Page) {
  await page.waitForFunction(() => !!(window as any).__seq, undefined, { timeout: 30_000 });
}

async function waitReady(page: Page) {
  await page.waitForFunction(() => document.getElementById('sequence')!.dataset.state === 'ready', undefined, { timeout: 90_000 });
}

async function progress(page: Page): Promise<number> {
  return page.evaluate(() => (window as any).__seq.st.progress);
}

/* Jump the pinned sequence to section progress p through Lenis, then wait until ScrollTrigger agrees. */
async function seekTo(page: Page, p: number) {
  await page.evaluate(p => {
    const s = (window as any).__seq;
    s.lenis.scrollTo(Math.round(s.st.start + p * (s.st.end - s.st.start)), { immediate: true, force: true });
  }, p);
  await page.waitForFunction(p => Math.abs((window as any).__seq.st.progress - p) < 0.01, p, { timeout: 10_000 });
}

async function settle(page: Page) {
  await page.waitForFunction(() => !(window as any).__seq || !(window as any).__seq.lenis.isScrolling, undefined, { timeout: 10_000 });
  await page.waitForTimeout(250);
}

/* 8x8 grid of mean brightness of the canvas (0..255). Blank canvas = all near 0. */
async function canvasGrid(page: Page) {
  return page.evaluate(() => {
    const c = document.getElementById('seq-canvas') as HTMLCanvasElement;
    const ctx = c.getContext('2d')!;
    const W = c.width, H = c.height;
    const d = ctx.getImageData(0, 0, W, H).data;
    const sum = new Array(64).fill(0), cnt = new Array(64).fill(0);
    for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) {
      const gx = Math.min(7, Math.floor((x * 8) / W)), gy = Math.min(7, Math.floor((y * 8) / H));
      const i = (y * W + x) * 4;
      sum[gy * 8 + gx] += (d[i] + d[i + 1] + d[i + 2]) / 3;
      cnt[gy * 8 + gx]++;
    }
    const grid = sum.map((v, k) => (cnt[k] ? v / cnt[k] : 0));
    return { W, H, grid, mean: grid.reduce((a, b) => a + b, 0) / 64 };
  });
}

const gridDiff = (a: number[], b: number[]) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;

type Beat = { name: string; a: number; b: number; c: number; d: number; opacity: number; top: number; bottom: number; headerBottom: number; innerH: number; fontSize: number };

async function readBeats(page: Page): Promise<Beat[]> {
  return page.evaluate(() => {
    const headerBottom = document.getElementById('site-header')!.getBoundingClientRect().bottom;
    return [...document.querySelectorAll<HTMLElement>('[data-beat]')].map(el => {
      const [a, b, c, d] = el.dataset.show!.split(/\s+/).map(Number);
      const r = el.getBoundingClientRect();
      const p = el.querySelector('p');
      return {
        name: el.dataset.beat!, a, b, c, d,
        opacity: parseFloat(getComputedStyle(el).opacity),
        top: r.top, bottom: r.bottom, headerBottom, innerH: innerHeight,
        fontSize: p ? parseFloat(getComputedStyle(p).fontSize) : 99,
      };
    });
  });
}

/* ------------------------------------------------------------ per viewport */

for (const vp of VIEWPORTS) {
  const label = `${vp.width}x${vp.height}`;

  test.describe(`motion at ${label}`, () => {
    test.use({ viewport: vp });

    test('loads with no console errors, failed requests or exceptions; CDN libraries load', async ({ page }) => {
      const w = watch(page);
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);
      const state = await page.evaluate(() => ({
        lenis: typeof (window as any).Lenis,
        gsap: !!(window as any).gsap,
        st: typeof (window as any).ScrollTrigger,
        mode: document.documentElement.dataset.seq,
      }));
      expect(state).toEqual({ lenis: 'function', gsap: true, st: 'function', mode: 'motion' });
      for (const lib of CDN_LIBS) {
        expect(w.cdn.some(s => s.startsWith('200 ') && s.includes(lib)), `${lib} not loaded (200)`).toBe(true);
      }
      expect(w.pageErrors).toEqual([]);
      expect(w.errors).toEqual([]);
      expect(w.failed).toEqual([]);
    });

    test('poster paints first; canvas turns on only after its poster is loaded; frames are fetched coarse-first', async ({ page }) => {
      await page.addInitScript(() => {
        (window as any).__firstOn = null;
        const mo = new MutationObserver(() => {
          const s = document.getElementById('sequence');
          if (s && s.dataset.canvas === 'on' && (window as any).__firstOn === null) {
            const img = document.getElementById('seq-poster') as HTMLImageElement | null;
            (window as any).__firstOn = { posterDone: !!img && img.complete && img.naturalWidth > 0, fetched: (window as any).__seq ? (window as any).__seq.player.fetchedCount : -1 };
          }
        });
        mo.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-canvas'] });
      });
      await openSite(page);
      const posterVisible = await page.evaluate(() => {
        const img = document.getElementById('seq-poster') as HTMLImageElement;
        return { shown: getComputedStyle(img).display !== 'none', canvasOpacity: getComputedStyle(document.getElementById('seq-canvas')!).opacity };
      });
      expect(posterVisible.shown).toBe(true);
      await waitMotion(page);
      await waitReady(page);
      const first = await page.evaluate(() => (window as any).__firstOn);
      expect(first, 'canvas was never turned on').not.toBeNull();
      expect(first.posterDone, 'canvas turned on before the poster had loaded').toBe(true);

      const frames = await page.evaluate(() => {
        const names = performance.getEntriesByType('resource').map(e => e as PerformanceResourceTiming)
          .filter(e => /assets\/sequence(-mobile)?\/frame-\d+\.webp/.test(e.name))
          .sort((a, b) => a.startTime - b.startTime)
          .map(e => Number(/frame-(\d+)\.webp/.exec(e.name)![1]));
        const unique = [...new Set(names)];
        return { first: unique.slice(0, 6), count: unique.length };
      });
      expect(frames.count).toBe(145);
      // The first requests are the coarse pass (every 8th frame: 1, 9, 17, ...), not a sequential crawl.
      for (const n of frames.first) expect((n - 1) % 8, `frame ${n} requested early`).toBe(0);
      const st = await page.evaluate(() => { const p = (window as any).__seq.player; return { fetched: p.fetchedCount, failed: p.failed || 0 }; });
      expect(st).toEqual({ fetched: 145, failed: 0 });
    });

    test('canvas is drawn and never blank; scrolling down advances the frame and scrolling back up returns it', async ({ page }) => {
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);
      await expect.poll(() => page.evaluate(() => document.getElementById('sequence')!.dataset.canvas)).toBe('on');
      await page.waitForTimeout(300);

      const top = await canvasGrid(page);
      expect(top.W).toBeGreaterThan(0);
      expect(top.mean, 'canvas blank at top').toBeGreaterThan(8);

      await page.mouse.move(vp.width / 2, vp.height / 2);
      for (let k = 0; k < 80 && (await progress(page)) < 0.5; k++) { await page.mouse.wheel(0, 250); await page.waitForTimeout(60); }
      await expect.poll(() => progress(page)).toBeGreaterThanOrEqual(0.5);
      await page.waitForTimeout(400);
      const mid = await canvasGrid(page);
      expect(mid.mean, 'canvas blank mid-sequence').toBeGreaterThan(8);
      const idx = await page.evaluate(() => (window as any).__seq.player.idx);
      expect(idx, 'frame index did not advance').toBeGreaterThan(50);
      expect(gridDiff(top.grid, mid.grid), 'picture did not change while scrolling').toBeGreaterThan(20);

      for (let k = 0; k < 200 && (await progress(page)) > 0.01; k++) { await page.mouse.wheel(0, -400); await page.waitForTimeout(60); }
      await expect.poll(() => progress(page)).toBeLessThan(0.02);
      await page.waitForTimeout(400);
      const back = await canvasGrid(page);
      expect(await page.evaluate(() => (window as any).__seq.player.idx), 'frame index did not return').toBeLessThanOrEqual(1);
      expect(gridDiff(top.grid, back.grid), 'scrolling back did not return the first frame').toBeLessThan(4);
    });

    test('text beats fade in and out in their ranges, never overlap, and are readable', async ({ page }) => {
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);

      // The declared ranges themselves must not overlap.
      const ranges = (await readBeats(page)).sort((x, y) => x.a - y.a);
      for (let i = 0; i + 1 < ranges.length; i++) {
        expect(ranges[i].c, `${ranges[i].name} fades out after ${ranges[i + 1].name} starts`).toBeLessThanOrEqual(ranges[i + 1].a);
      }

      for (const p of PROGRESS_POINTS) {
        await seekTo(page, p);
        const beats = await readBeats(page);
        const shown = beats.filter(b => b.opacity > 0.5);
        expect(shown.length, `more than one beat readable at p=${p}: ${shown.map(b => b.name)}`).toBeLessThanOrEqual(1);
        for (const b of beats) {
          const inside = p >= b.b + 0.005 && p <= b.c - 0.005;
          const outside = p < b.a - 0.005 || p > b.d + 0.005;
          if (inside) expect(b.opacity, `${b.name} should be shown at p=${p}`).toBeGreaterThan(0.97);
          if (outside) expect(b.opacity, `${b.name} should be hidden at p=${p}`).toBeLessThan(0.03);
          if (b.opacity > 0.97) {
            expect(b.top, `${b.name} starts under the header at p=${p}`).toBeGreaterThanOrEqual(b.headerBottom - 1);
            expect(b.bottom, `${b.name} runs off the bottom of the screen at p=${p}`).toBeLessThanOrEqual(b.innerH + 1);
            expect(b.fontSize, `${b.name} text too small`).toBeGreaterThanOrEqual(15);
          }
        }
        const grid = await canvasGrid(page);
        expect(grid.mean, `canvas blank at p=${p}`).toBeGreaterThan(8);
      }
    });

    test('only Lenis smooths scrolling: no CSS smooth scrolling, one pinned element, no other ScrollTrigger pins', async ({ page }) => {
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);
      const r = await page.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('*')];
        return {
          smooth: all.filter(el => getComputedStyle(el).scrollBehavior === 'smooth').map(el => el.tagName + '#' + el.id),
          htmlSmooth: getComputedStyle(document.documentElement).scrollBehavior,
          sticky: all.filter(el => getComputedStyle(el).position === 'sticky').map(el => el.id || el.className),
          pins: (window as any).ScrollTrigger.getAll().filter((t: any) => t.pin).length,
          lenisClass: document.documentElement.className.includes('lenis'),
        };
      });
      expect(r.smooth).toEqual([]);
      expect(r.htmlSmooth).not.toBe('smooth');
      expect(r.sticky).toEqual(['seq-stage']);
      expect(r.pins).toBe(0);
      expect(r.lenisClass, 'Lenis is not running on the root').toBe(true);
    });

    test('header links scroll to their sections and move focus', async ({ page }) => {
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);
      for (const [text, id] of [['Work', 'work'], ['Practice', 'practice'], ['Contact', 'contact']] as const) {
        await page.locator('.site-nav a', { hasText: text }).click();
        await page.waitForFunction(id => document.activeElement?.id === id, id, { timeout: 10_000 });
        await settle(page);
        const m = await page.evaluate(id => ({
          top: document.getElementById(id)!.getBoundingClientRect().top,
          atEnd: scrollY >= document.documentElement.scrollHeight - innerHeight - 2,
        }), id);
        expect(m.atEnd || Math.abs(m.top - 64) < 30, `${text}: section top at ${m.top}`).toBe(true);
      }
      await page.locator('.wordmark').click();
      await page.waitForFunction(() => document.activeElement?.id === 'sequence', undefined, { timeout: 10_000 });
      await settle(page);
      expect(await page.evaluate(() => scrollY)).toBeLessThan(2);
    });

    test('keyboard: tab order runs through the header and into the sequence link; focus ring shows; faded link brings its beat into view', async ({ page }) => {
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);
      const names = ['Skip to content', 'Ord & Lisle', 'Work', 'Practice', 'Contact', 'Skip to content', 'See the three buildings'];
      const seen: string[] = [];
      for (let k = 0; k < names.length; k++) {
        await page.keyboard.press('Tab');
        seen.push(await page.evaluate(() => { const a = document.activeElement as HTMLElement; return (a.textContent || '').trim(); }));
        const ring = await page.evaluate(() => { const cs = getComputedStyle(document.activeElement!); return { style: cs.outlineStyle, width: cs.outlineWidth }; });
        expect(ring.style, `no focus ring on "${seen[k]}"`).toBe('solid');
        expect(ring.width).toBe('2px');
      }
      expect(seen).toEqual(names);

      await settle(page);
      const beat = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('[data-beat="arrive"]')!;
        const r = el.getBoundingClientRect();
        return { opacity: parseFloat(getComputedStyle(el).opacity), top: r.top, bottom: r.bottom, innerH: innerHeight };
      });
      expect(beat.opacity, 'focused link sits in a faded beat').toBeGreaterThan(0.97);
      expect(beat.bottom).toBeLessThanOrEqual(beat.innerH + 1);
    });

    test('no horizontal overflow at any point in the sequence or at the bottom of the page', async ({ page }) => {
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);
      const check = () => page.evaluate(() => {
        const offenders = [...document.querySelectorAll<HTMLElement>('body *')]
          .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !el.closest('.sr-only, .skip-link, .seq__canvas'); })
          .map(el => el.tagName + '#' + el.id + '.' + el.className);
        return { scrollW: document.documentElement.scrollWidth, inner: innerWidth, offenders: offenders.slice(0, 5) };
      });
      for (const p of [0, 0.3, 0.6, 1]) {
        await seekTo(page, p);
        const r = await check();
        expect(r.scrollW, `page width at p=${p}`).toBeLessThanOrEqual(r.inner);
        expect(r.offenders, `elements past the right edge at p=${p}`).toEqual([]);
      }
      await page.evaluate(() => (window as any).__seq.lenis.scrollTo(document.documentElement.scrollHeight, { immediate: true, force: true }));
      await page.waitForTimeout(400);
      const r = await check();
      expect(r.scrollW).toBeLessThanOrEqual(r.inner);
      expect(r.offenders).toEqual([]);
    });

    test('tap targets are at least 44 by 44 CSS px', async ({ page }) => {
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea')]
          .filter(el => !el.closest('.sr-only, .skip-link'))
          .map(el => { const r = el.getBoundingClientRect(); return { t: (el.textContent || '').trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) }; })
          .filter(x => x.w < 44 || x.h < 44));
      expect(small).toEqual([]);
    });

    test('layout shift stays under 0.02 while loading and scrolling', async ({ page }) => {
      await page.addInitScript(() => {
        (window as any).__cls = 0;
        try {
          new PerformanceObserver(list => {
            for (const e of list.getEntries() as any[]) if (!e.hadRecentInput) (window as any).__cls += e.value;
          }).observe({ type: 'layout-shift', buffered: true } as any);
        } catch { /* unsupported */ }
      });
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);
      await page.waitForTimeout(1500);
      for (const p of [0.5, 1]) await seekTo(page, p);
      await page.evaluate(() => (window as any).__seq.lenis.scrollTo(document.documentElement.scrollHeight, { immediate: true, force: true }));
      await page.waitForTimeout(1200);
      const cls = await page.evaluate(() => (window as any).__cls as number);
      expect(cls).toBeLessThan(0.02);
    });

    test('footer states the fiction and the AI-image sentence', async ({ page }) => {
      await openSite(page);
      const text = await page.locator('#site-footer').evaluate(el => el.textContent || '');
      expect(text).toContain(FICTION);
      expect(text).toContain(AI_IMAGES);
    });

    test('Method, Practice and Contact keep room around their text (screenshots saved)', async ({ page }) => {
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);
      for (const id of ['method', 'practice', 'contact']) {
        const m = await page.evaluate(id => {
          const sec = document.getElementById(id)!;
          const first = sec.querySelector('.wrap > *')!.getBoundingClientRect();
          const last = [...sec.querySelectorAll('.wrap > *')].pop()!.getBoundingClientRect();
          const s = sec.getBoundingClientRect();
          return { top: Math.round(first.top - s.top), bottom: Math.round(s.bottom - last.bottom) };
        }, id);
        expect(m.top, `${id}: space above text`).toBeGreaterThanOrEqual(48);
        expect(m.bottom, `${id}: space below text`).toBeGreaterThanOrEqual(48);
        await page.locator('#' + id).screenshot({ path: `${SHOTS}/${label}-${id}.png` });
      }
    });
  });

  test.describe(`static layout at ${label}`, () => {
    test.use({ viewport: vp, reducedMotion: 'reduce' });

    test('no pin, three stills, all text visible, no horizontal overflow', async ({ page }) => {
      const w = watch(page);
      await openSite(page);
      await page.waitForLoadState('load');
      const r = await page.evaluate(() => {
        const all = [...document.querySelectorAll<HTMLElement>('*')];
        return {
          mode: document.documentElement.dataset.seq,
          seq: !!(window as any).__seq,
          sticky: all.filter(el => getComputedStyle(el).position === 'sticky').length,
          lenis: document.documentElement.className.includes('lenis'),
          poster: (() => { const el = document.getElementById('seq-poster')!; return { shown: getComputedStyle(el).display !== 'none', h: el.getBoundingClientRect().height }; })(),
          stills: [...document.querySelectorAll<HTMLElement>('.seq__still')].map(el => ({ shown: getComputedStyle(el).display !== 'none', h: el.getBoundingClientRect().height })),
          beats: [...document.querySelectorAll<HTMLElement>('[data-beat]')].map(el => ({ name: el.dataset.beat, op: getComputedStyle(el).opacity, disp: getComputedStyle(el).display })),
          scrollW: document.documentElement.scrollWidth, inner: innerWidth,
        };
      });
      expect(r.mode).toBe('static');
      expect(r.seq).toBe(false);
      expect(r.sticky, 'something is pinned').toBe(0);
      expect(r.lenis).toBe(false);
      expect(r.poster.shown && r.poster.h > 0, 'still 1 (poster) missing').toBe(true);
      expect(r.stills.length).toBe(2);
      for (const s of r.stills) expect(s.shown && s.h > 0).toBe(true);
      expect(r.beats.length).toBe(4);
      for (const b of r.beats) {
        expect(b.disp, b.name).not.toBe('none');
        expect(b.op, `${b.name} text hidden`).toBe('1');
      }
      expect(r.scrollW).toBeLessThanOrEqual(r.inner);
      expect(w.pageErrors).toEqual([]);
      await page.screenshot({ path: `${SHOTS}/${label}-static-top.png`, fullPage: false });
    });

    test('static CLS stays under 0.02 while scrolling the page', async ({ page }) => {
      await page.addInitScript(() => {
        (window as any).__cls = 0;
        try {
          new PerformanceObserver(list => {
            for (const e of list.getEntries() as any[]) if (!e.hadRecentInput) (window as any).__cls += e.value;
          }).observe({ type: 'layout-shift', buffered: true } as any);
        } catch { /* unsupported */ }
      });
      await openSite(page);
      await page.waitForLoadState('load');
      for (let y = 0; y < 20000; y += 400) {
        await page.evaluate(y => window.scrollTo(0, y), y);
        await page.waitForTimeout(40);
      }
      await page.waitForTimeout(1200);
      expect(await page.evaluate(() => (window as any).__cls as number)).toBeLessThan(0.02);
    });

    test('header links work without the sequence', async ({ page }) => {
      await openSite(page);
      await page.waitForLoadState('load');
      await page.locator('.site-nav a', { hasText: 'Practice' }).click();
      await page.waitForFunction(() => document.activeElement?.id === 'practice', undefined, { timeout: 5000 });
      const top = await page.evaluate(() => document.getElementById('practice')!.getBoundingClientRect().top);
      expect(Math.abs(top - 64)).toBeLessThan(30);
    });

    test('tap targets are at least 44 by 44 CSS px', async ({ page }) => {
      await openSite(page);
      await page.waitForLoadState('load');
      const small = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('a[href]')]
          .filter(el => !el.closest('.sr-only, .skip-link'))
          .filter(el => el.getClientRects().length > 0) // .seq__skip is display:none in static mode
          .map(el => { const r = el.getBoundingClientRect(); return { t: (el.textContent || '').trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) }; })
          .filter(x => x.w < 44 || x.h < 44));
      expect(small).toEqual([]);
    });
  });
}

/* ------------------------------------------------------- live reduced-motion toggle */

test.describe('live reduced-motion switch', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('switching mid-sequence keeps the reader near the same still, both ways', async ({ page }) => {
    const w = watch(page);
    await openSite(page);
    await waitMotion(page);
    await waitReady(page);
    await seekTo(page, 0.6);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => document.documentElement.dataset.seq === 'static', undefined, { timeout: 5000 });
    await page.waitForTimeout(300);
    const top = await page.evaluate(() => document.querySelector('.seq__still[data-still="2"]')!.getBoundingClientRect().top);
    expect(Math.abs(top - 64), `still 2 at ${top}`).toBeLessThan(40);
    expect(await page.evaluate(() => (window as any).__seq ?? null)).toBeNull();

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => document.documentElement.dataset.seq === 'motion', undefined, { timeout: 5000 });
    await waitMotion(page);
    await waitReady(page);
    await page.waitForTimeout(300);
    const p = await progress(page);
    expect(Math.abs(p - 99 / 144), `progress after switching back is ${p}`).toBeLessThan(0.03);
    expect(w.pageErrors).toEqual([]);
  });
});

/* --------------------------------------------------------- blocked CDN */

for (const vp of [VIEWPORTS[0], VIEWPORTS[3]]) {
  test.describe(`blocked CDN at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test('page is readable when the CDN and font hosts are blocked', async ({ page }) => {
      const w = watch(page);
      await page.route(CDN_BLOCK, r => r.abort());
      await openSite(page);
      await page.waitForLoadState('load');
      const r = await page.evaluate(() => ({
        mode: document.documentElement.dataset.seq,
        beats: [...document.querySelectorAll<HTMLElement>('[data-beat]')].map(el => ({ name: el.dataset.beat, op: getComputedStyle(el).opacity })),
        h1: document.querySelector('h1')!.textContent,
        nav: getComputedStyle(document.querySelector('.site-nav')!).display,
      }));
      expect(r.mode).toBe('static');
      expect(r.h1).toBe('Architecture for a low sun.');
      expect(r.nav).not.toBe('none');
      for (const b of r.beats) expect(b.op, `${b.name} hidden`).toBe('1');
      expect(w.pageErrors).toEqual([]);
      expect(w.errors.filter(e => !/Failed to load resource/.test(e))).toEqual([]);
      expect(w.failed.filter(u => !CDN_BLOCK.test(u))).toEqual([]);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/${vp.width}x${vp.height}-blocked.png` });
    });
  });
}

/* --------------------------------------------------------- JavaScript disabled */

for (const vp of [VIEWPORTS[0], VIEWPORTS[3], VIEWPORTS[4]]) {
  test.describe(`no JavaScript at ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp, javaScriptEnabled: false });

    test('page is readable without JavaScript', async ({ page }) => {
      await page.goto('/', { waitUntil: 'load' });
      const r = await page.evaluate(() => ({
        mode: document.documentElement.getAttribute('data-seq'),
        header: getComputedStyle(document.getElementById('site-header')!).position,
        beats: [...document.querySelectorAll<HTMLElement>('[data-beat]')].map(el => ({ name: el.dataset.beat, op: getComputedStyle(el).opacity })),
        h1: document.querySelector('h1')!.textContent,
        posterW: (document.getElementById('seq-poster') as HTMLImageElement).naturalWidth,
        scrollW: document.documentElement.scrollWidth,
        inner: innerWidth,
      }));
      expect(r.mode).toBeNull();
      expect(r.header).toBe('absolute');
      expect(r.h1).toBe('Architecture for a low sun.');
      expect(r.posterW).toBeGreaterThan(0);
      for (const b of r.beats) expect(b.op, `${b.name} hidden without JS`).toBe('1');
      expect(r.scrollW).toBeLessThanOrEqual(r.inner);
      await expect(page.locator('#work h2')).toBeVisible();
      await expect(page.locator('#contact a.contact__email')).toBeVisible();
    });
  });
}

/* ---------------------------------------------------------------- phones */

test.describe('tall touch screen', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('picture is large, scroll is shorter, touch is smoothed by Lenis, and the crop pans to the loom', async ({ page }) => {
    await openSite(page);
    await waitMotion(page);
    await waitReady(page);
    const at = async (p: number) => {
      await seekTo(page, p);
      await settle(page);
      return page.evaluate(() => {
        const s = (window as any).__seq;
        return {
          sx: s.player.sx as number, sw: s.player.sw as number,
          touch: s.lenis.options.syncTouch as boolean,
          screens: (s.st.end - s.st.start) / innerHeight,
          media: document.getElementById('seq-media')!.getBoundingClientRect().height / innerHeight,
        };
      });
    };
    const start = await at(0);
    expect(start.media).toBeGreaterThan(0.7);
    expect(start.screens).toBeLessThan(3.8);
    expect(start.touch).toBe(true);
    const end = await at(1);
    // loom sits around source x 690..928 of the 960 px mobile frame
    expect(end.sx + end.sw).toBeGreaterThan(928);
    expect(end.sx).toBeLessThan(690);
    expect(end.sx).toBeGreaterThan(start.sx + 100);
    const back = await at(0);
    expect(Math.abs(back.sx - start.sx)).toBeLessThan(1);
  });
});

/* ---------------------------------------------------------- step scrolling */

test.describe('mouse and keyboard step scrolling', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('one gesture moves one text, both ways, and no text gap is left at rest', async ({ page }) => {
    await openSite(page);
    await waitMotion(page);
    await waitReady(page);
    await page.mouse.move(700, 450);
    const shown = async () => {
      await page.waitForTimeout(1500);
      return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-beat]')]
        .filter(e => +getComputedStyle(e).opacity > 0.95).map(e => e.dataset.beat).join());
    };
    for (const name of ['house', 'window', 'arrive']) {
      await page.mouse.wheel(0, 100);
      expect(await shown()).toBe(name);
    }
    for (const name of ['window', 'house', 'intro']) {
      await page.mouse.wheel(0, -100);
      expect(await shown()).toBe(name);
    }
    // a trackpad flick with decaying momentum is one step, not several
    for (let v = 120; v >= 2; v *= 0.93) { await page.mouse.wheel(0, v); await page.waitForTimeout(16); }
    expect(await shown()).toBe('house');
    await page.keyboard.press('PageDown');
    expect(await shown()).toBe('window');
  });
});
