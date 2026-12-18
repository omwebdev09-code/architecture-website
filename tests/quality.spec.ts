import { test, expect, type Page } from '@playwright/test';

/* Quality gates not covered by site.spec.ts: beat contrast over the picture, cold-network loading, LCP.
   Contract: claude.md sections 5, 6 and 7. Site files are never edited here. Chromium only, one worker. */

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 320, height: 640 },
  { width: 844, height: 390 },
];

const FRAME_URL = /assets\/sequence(-mobile)?\/frame-\d+\.webp$/;
const BEATS = ['intro', 'house', 'window', 'arrive'];

/* ------------------------------------------------------------------ helpers */

const openSite = (page: Page) => page.goto('/', { waitUntil: 'load' });

async function waitMotion(page: Page) {
  await page.waitForFunction(() => !!(window as any).__seq, undefined, { timeout: 30_000 });
}

async function waitReady(page: Page) {
  await page.waitForFunction(() => document.getElementById('sequence')!.dataset.state === 'ready', undefined, { timeout: 90_000 });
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

type TextBox = { tag: string; text: string; x: number; y: number; w: number; h: number; color: [number, number, number]; fontSize: number };

/* Text elements of one beat, with their viewport rectangles and computed colours (read before text is hidden). */
async function beatTextBoxes(page: Page, beat: string): Promise<TextBox[]> {
  return page.evaluate(beat => {
    const root = document.querySelector<HTMLElement>(`[data-beat="${beat}"]`)!;
    const els = [...root.querySelectorAll<HTMLElement>('h1,h2,h3,p,li,a,span')]
      .filter(el => [...el.childNodes].some(n => n.nodeType === 3 && (n.textContent || '').trim()));
    return els.map(el => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(cs.color)!;
      return {
        tag: el.tagName.toLowerCase(),
        text: (el.textContent || '').trim().slice(0, 40),
        x: r.left, y: r.top, w: r.width, h: r.height,
        color: [Number(m[1]), Number(m[2]), Number(m[3])] as [number, number, number],
        fontSize: parseFloat(cs.fontSize),
      };
    });
  }, beat);
}

/* WCAG 2.x contrast ratio between two relative luminances. */
const relLum = ([r, g, b]: [number, number, number]) => {
  const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: [number, number, number], b: [number, number, number]) => {
  const x = relLum(a), y = relLum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/* Decode a PNG screenshot in the page and return the 98th-percentile luminance (0..1) of the pixels under each box.
   The clip origin is (cx, cy) in viewport CSS px; boxes are in the same viewport coordinates. */
async function backdropLuminance(page: Page, pngB64: string, cx: number, cy: number, cw: number, boxes: TextBox[]): Promise<number[]> {
  return page.evaluate(async ({ pngB64, cx, cy, cw, boxes }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + pngB64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const scale = img.width / cw;
    const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return boxes.map(b => {
      const x0 = Math.max(0, Math.floor((b.x - cx) * scale));
      const y0 = Math.max(0, Math.floor((b.y - cy) * scale));
      const x1 = Math.min(img.width, Math.ceil((b.x + b.w - cx) * scale));
      const y1 = Math.min(img.height, Math.ceil((b.y + b.h - cy) * scale));
      const w = x1 - x0, h = y1 - y0;
      if (w <= 0 || h <= 0) return NaN;
      const d = ctx.getImageData(x0, y0, w, h).data;
      const lums: number[] = [];
      for (let i = 0; i < d.length; i += 4) lums.push(0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]));
      lums.sort((p, q) => p - q);
      return lums[Math.min(lums.length - 1, Math.floor(0.98 * (lums.length - 1)))];
    });
  }, { pngB64, cx, cy, cw, boxes });
}

/* Relative luminance of a 98th-percentile backdrop value, as a colour triple for contrast(). */
const lumToRgb = (L: number): [number, number, number] => {
  // Any RGB triple with this relative luminance (grey) works: invert the sRGB curve.
  const c = L <= 0.0031308 ? L * 12.92 : 1.055 * Math.pow(L, 1 / 2.4) - 0.055;
  const v = Math.round(c * 255);
  return [v, v, v];
};

/* ------------------------------------------------------- 1. beat contrast */

for (const vp of VIEWPORTS) {
  const label = `${vp.width}x${vp.height}`;

  test.describe(`beat contrast at ${label}`, () => {
    test.use({ viewport: vp });

    test('every text beat has at least 4.5:1 contrast against the picture behind it', async ({ page }) => {
      await openSite(page);
      await waitMotion(page);
      await waitReady(page);

      const failures: string[] = [];
      const report: string[] = [];
      for (const beat of BEATS) {
        // Use the middle of the range where the beat is fully shown.
        const range = await page.evaluate(beat => {
          const [, b, c] = document.querySelector<HTMLElement>(`[data-beat="${beat}"]`)!.dataset.show!.split(/\s+/).map(Number);
          return { mid: (b + c) / 2 };
        }, beat);
        await seekTo(page, range.mid);
        await settle(page);
        await page.waitForTimeout(400);

        const boxes = await beatTextBoxes(page, beat);
        expect(boxes.length, `${beat} has no text`).toBeGreaterThan(0);

        // Clip to the viewport: the union of the text boxes of this beat.
        const x0 = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.x))));
        const y0 = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.y))));
        const x1 = Math.min(vp.width, Math.ceil(Math.max(...boxes.map(b => b.x + b.w))));
        const y1 = Math.min(vp.height, Math.ceil(Math.max(...boxes.map(b => b.y + b.h))));
        const clip = { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };

        // Hide the text and the header (background only), take the screenshot, then restore.
        const style = await page.addStyleTag({
          content: '[data-beat], [data-beat] * { color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; } #site-header { visibility: hidden !important; }',
        });
        await page.waitForTimeout(150);
        const png = await page.screenshot({ clip, animations: 'disabled' });
        await style.evaluate(n => n.remove());

        const lums = await backdropLuminance(page, png.toString('base64'), clip.x, clip.y, clip.width, boxes);
        boxes.forEach((b, i) => {
          if (Number.isNaN(lums[i])) { failures.push(`${beat} "${b.text}": text box outside the viewport`); return; }
          const bg = lumToRgb(lums[i]);
          const ratio = contrast(b.color, bg);
          const line = `${beat} <${b.tag}> "${b.text}" text rgb(${b.color.join(',')}) ${b.fontSize}px, bg98 L=${lums[i].toFixed(3)}, ratio ${ratio.toFixed(2)}:1`;
          report.push(line);
          if (ratio < 4.5) failures.push(line);
        });
      }
      console.log(`[${label}] contrast\n  ` + report.join('\n  '));
      expect(failures, `below 4.5:1 at ${label}`).toEqual([]);
    });
  });
}

/* --------------------------------------------------- 2. cold network loading */

test.describe('cold network', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('frames delayed 150 ms: poster shows and loads first, canvas turns on after it, no request or console errors', async ({ page }) => {
    const errors: string[] = [];
    const failed: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', r => failed.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));
    page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });

    let delayed = 0;
    await page.route(FRAME_URL, async route => {
      delayed++;
      await new Promise(res => setTimeout(res, 150));
      await route.continue();
    });

    await page.addInitScript(() => {
      (window as any).__firstOn = null;
      const mo = new MutationObserver(() => {
        const s = document.getElementById('sequence');
        if (s && s.dataset.canvas === 'on' && (window as any).__firstOn === null) {
          const img = document.getElementById('seq-poster') as HTMLImageElement | null;
          (window as any).__firstOn = { posterDone: !!img && img.complete && img.naturalWidth > 0, at: performance.now() };
        }
      });
      mo.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-canvas'] });
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const img = document.getElementById('seq-poster') as HTMLImageElement | null;
      return !!img && img.complete && img.naturalWidth > 0;
    }, undefined, { timeout: 30_000 });
    const early = await page.evaluate(() => {
      const img = document.getElementById('seq-poster') as HTMLImageElement;
      const cs = getComputedStyle(img);
      return {
        visible: cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0,
        loaded: img.complete && img.naturalWidth > 0,
        canvasOn: document.getElementById('sequence')!.dataset.canvas,
      };
    });
    expect(early.visible, 'poster not visible').toBe(true);
    expect(early.loaded, 'poster not loaded').toBe(true);
    expect(early.canvasOn, 'canvas drawn before any frame was needed').toBe('off');

    await waitMotion(page);
    await expect.poll(() => page.evaluate(() => document.getElementById('sequence')!.dataset.canvas), { timeout: 90_000 }).toBe('on');
    await waitReady(page);

    const first = await page.evaluate(() => (window as any).__firstOn);
    expect(first, 'canvas never turned on').not.toBeNull();
    expect(first.posterDone, 'canvas turned on before the poster had loaded').toBe(true);
    expect(delayed, 'delay route was never hit').toBeGreaterThan(0);

    expect(failed, 'failed requests').toEqual([]);
    expect(errors, 'console errors').toEqual([]);
  });
});

/* ------------------------------------------------------------------ 3. LCP */

test.describe('largest contentful paint', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  /* Accepted LCP elements: the poster (#seq-poster) or the intro H1 (#seq-title). The H1 is accepted because it paints
     before the picture does: on a fast localhost load the browser reports the text heading as the largest contentful
     paint, and the poster is the LCP only when it lands first. Either way the LCP must be under 2500 ms. */
  test('LCP element is the poster or the intro H1 and LCP is under 2500 ms on localhost', async ({ page }) => {
    await page.addInitScript(() => {
      (window as any).__lcp = [];
      try {
        new PerformanceObserver(list => {
          for (const e of list.getEntries() as any[]) (window as any).__lcp.push({ t: e.startTime, id: e.element ? (e.element as HTMLElement).id : null, inPoster: !!(e.element && e.element.closest && e.element.closest('#seq-poster')), size: e.size });
        }).observe({ type: 'largest-contentful-paint', buffered: true } as any);
      } catch { /* unsupported */ }
    });

    await page.goto('/', { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    const entries: { t: number; id: string | null; inPoster: boolean; size: number }[] = await page.evaluate(() => (window as any).__lcp);
    expect(entries.length, 'no LCP entries recorded').toBeGreaterThan(0);

    const last = entries[entries.length - 1];
    const acceptedLcp = last.inPoster || last.id === 'seq-poster' || last.id === 'seq-title';
    expect(acceptedLcp, `LCP element was #${last.id}, not the poster or the intro H1`).toBe(true);
    expect(last.t, `LCP at ${last.t.toFixed(0)} ms`).toBeLessThan(2500);
  });
});
