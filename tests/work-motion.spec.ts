import { test, expect, type Page } from '@playwright/test';

/* Work section: scroll reveal of the three project articles (script.js workCtx, style.css section 8).
   Picture curtain (clip-path, scrubbed), picture parallax (yPercent, scrubbed), text reveal once (data-reveal, .is-in).
   Contract: claude.md sections 5 and 6. Site files are never edited here. Chromium, one worker. */

const ARTICLES = ['skerrie-house', 'kettleness', 'annat-street'] as const;
const art = (id: string) => `article[data-project="${id}"]`;
const fig = (id: string) => `${art(id)} .project__image`;
const img = (id: string) => `${art(id)} .project__image img`;
const text = (id: string) => `${art(id)} .project__text`;

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    if (/favicon\.ico$/.test(m.location().url)) return;
    errors.push('console: ' + m.text());
  });
});

test.afterEach(() => {
  expect(errors, 'console or page errors').toEqual([]);
});

/* ------------------------------------------------------------------ helpers */

async function waitMotion(page: Page) {
  await page.waitForFunction(() => !!(window as any).__seq, undefined, { timeout: 30_000 });
}

/* Jump (no glide) so that element `sel` sits `target` px (or vh fraction) from the viewport top. */
async function placeEl(page: Page, sel: string, target: number, unit: 'px' | 'vh') {
  const y = await page.evaluate(([sel, target, unit]) => {
    const el = document.querySelector(sel) as HTMLElement;
    const r = el.getBoundingClientRect();
    const px = unit === 'vh' ? target * innerHeight : target;
    const max = document.documentElement.scrollHeight - innerHeight;
    return Math.max(0, Math.min(max, Math.round(scrollY + r.top - px)));
  }, [sel, target, unit] as const);
  await jump(page, y);
}

async function jump(page: Page, y: number) {
  await page.evaluate(y => (window as any).__seq.lenis.scrollTo(y, { immediate: true, force: true }), y);
  await page.waitForTimeout(250);
}

type PartState = { reveal: boolean; opacity: number; transform: string };

async function state(page: Page, id: string) {
  return page.evaluate(([sel]) => {
    const a = document.querySelector(sel) as HTMLElement;
    const parts = [...a.querySelectorAll('.project__intro > *, .project__data > div')] as HTMLElement[];
    return {
      isIn: a.classList.contains('is-in'),
      parts: parts.map(p => ({
        reveal: p.hasAttribute('data-reveal'),
        opacity: parseFloat(getComputedStyle(p).opacity),
        transform: getComputedStyle(p).transform,
      })) as PartState[],
    };
  }, [art(id)] as const);
}

async function allPartsVisible(page: Page, id: string) {
  const s = await state(page, id);
  expect(s.parts.length, `${id} has text parts`).toBeGreaterThan(1);
  for (const p of s.parts) {
    expect(p.opacity, `${id} part opacity`).toBe(1);
    expect(p.transform, `${id} part transform`).toBe('none');
  }
}

async function clipBottom(page: Page, id: string) {
  const c = await page.evaluate(sel => getComputedStyle(document.querySelector(sel) as HTMLElement).clipPath, fig(id));
  const m = c.match(/^inset\(([^)]+)\)$/);
  if (!m) throw new Error(`clip-path is not an inset: "${c}"`);
  // CSS shorthand: 1-4 values; Chrome drops the left value when it equals the right, so 3 values is common.
  const v = m[1].trim().split(/\s+/).map(x => parseFloat(x));
  const top = v[0], right = v[1] ?? top, bottom = v[2] ?? top;
  return { top, right, bottom, raw: c };
}

async function imgTransform(page: Page, id: string) {
  return page.evaluate(sel => {
    const t = getComputedStyle(document.querySelector(sel) as HTMLElement).transform;
    if (t === 'none') return { a: 1, d: 1, f: 0, raw: t };
    const m = new DOMMatrixReadOnly(t);
    return { a: m.a, d: m.d, f: m.f, raw: t };
  }, img(id));
}

async function staticState(page: Page) {
  return page.evaluate(() => ({
    seq: document.documentElement.dataset.seq,
    reveal: document.querySelectorAll('[data-reveal]').length,
    isIn: document.querySelectorAll('.is-in').length,
    clips: [...document.querySelectorAll('[data-project] .project__image')].map(f => getComputedStyle(f).clipPath),
    imgs: [...document.querySelectorAll('[data-project] .project__image img')].map(i => getComputedStyle(i).transform),
    opacities: [...document.querySelectorAll('[data-project] .project__intro > *, [data-project] .project__data > div')]
      .map(p => parseFloat(getComputedStyle(p).opacity)),
  }));
}

/* ------------------------------------------------------------------ desktop, motion mode */

test.describe('desktop motion', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test.beforeEach(async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    await waitMotion(page);
  });

  test('1. before Work: every text part has data-reveal and opacity 0, nothing is .is-in', async ({ page }) => {
    expect(await page.evaluate(() => document.documentElement.dataset.seq)).toBe('motion');
    expect(await page.locator('.is-in').count()).toBe(0);
    for (const id of ARTICLES) {
      const s = await state(page, id);
      expect(s.isIn).toBe(false);
      expect(s.parts.length).toBeGreaterThan(1);
      for (const p of s.parts) {
        expect(p.reveal, `${id} part has data-reveal`).toBe(true);
        expect(p.opacity, `${id} part opacity`).toBe(0);
      }
    }
  });

  for (const [n, id] of ARTICLES.entries()) {
    test(`2.${n + 1} ${id}: text at ~500 px reveals; articles below stay hidden`, async ({ page }) => {
      await placeEl(page, text(id), 500, 'px');
      await page.waitForTimeout(1200);
      const s = await state(page, id);
      expect(s.isIn, `${id} is-in`).toBe(true);
      await allPartsVisible(page, id);
      for (const below of ARTICLES.slice(n + 1)) {
        const b = await state(page, below);
        expect(b.isIn, `${below} must not be is-in yet`).toBe(false);
      }
    });

    test(`3.${n + 1} ${id}: stagger, last part lags first, all end at 1`, async ({ page }) => {
      const y = await page.evaluate(([sel]) => {
        const r = (document.querySelector(sel) as HTMLElement).getBoundingClientRect();
        return Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, Math.round(scrollY + r.top - 500)));
      }, [text(id)] as const);
      const samples = await page.evaluate(async ([artSel, y]) => {
        const a = document.querySelector(artSel) as HTMLElement;
        const parts = [...a.querySelectorAll('.project__intro > *, .project__data > div')] as HTMLElement[];
        const first = parts[0], last = parts[parts.length - 1];
        (window as any).__seq.lenis.scrollTo(y, { immediate: true, force: true });
        const out: { in: boolean; f: number; l: number }[] = [];
        const t0 = performance.now();
        while (performance.now() - t0 < 400) {
          out.push({
            in: a.classList.contains('is-in'),
            f: parseFloat(getComputedStyle(first).opacity),
            l: parseFloat(getComputedStyle(last).opacity),
          });
          await new Promise(r => setTimeout(r, 30));
        }
        return out;
      }, [art(id), y] as const);
      expect(samples.some(s => s.in), 'is-in reached during sampling').toBe(true);
      const after = samples.filter(s => s.in);
      const lagged = after.some(s => s.f - s.l > 0.05);
      expect(lagged, 'last part lags the first at some sample').toBe(true);
      for (const s of after) expect(s.l, 'last never ahead of first').toBeLessThanOrEqual(s.f + 0.02);
      await page.waitForTimeout(1200);
      await allPartsVisible(page, id);
    });

    test(`4.${n + 1} ${id}: picture curtain 14% at 95%, open at 40%, mid at 70%, reverses`, async ({ page }) => {
      await placeEl(page, fig(id), 0.95, 'vh');
      await page.waitForTimeout(250);
      const at95 = await clipBottom(page, id);
      expect(at95.raw, 'computed clip-path contains 14').toContain('14');
      expect(Math.abs(at95.bottom - 14)).toBeLessThan(1);

      await placeEl(page, fig(id), 0.7, 'vh');
      await page.waitForTimeout(250);
      const at70 = await clipBottom(page, id);
      expect(at70.bottom).toBeGreaterThan(0.5);
      expect(at70.bottom).toBeLessThan(13.5);

      await placeEl(page, fig(id), 0.4, 'vh');
      await page.waitForTimeout(250);
      const at40 = await clipBottom(page, id);
      expect(at40.bottom).toBeLessThan(0.5);
      expect(at40.top).toBeLessThan(0.5);

      // scrub reverses: going up and down again gives monotonic values.
      const down: number[] = [], up: number[] = [];
      for (let f = 0.95; f >= 0.4 - 1e-9; f -= 0.05) {
        await placeEl(page, fig(id), f, 'vh');
        await page.waitForTimeout(80);
        down.push((await clipBottom(page, id)).bottom);
      }
      for (let f = 0.4; f <= 0.95 + 1e-9; f += 0.05) {
        await placeEl(page, fig(id), f, 'vh');
        await page.waitForTimeout(80);
        up.push((await clipBottom(page, id)).bottom);
      }
      for (let i = 1; i < down.length; i++) expect(down[i], 'bottom inset falls as the picture rises').toBeLessThanOrEqual(down[i - 1] + 0.05);
      for (let i = 1; i < up.length; i++) expect(up[i], 'bottom inset rises on the way back').toBeGreaterThanOrEqual(up[i - 1] - 0.05);
    });

    test(`5.${n + 1} ${id}: parallax moves the image; scale stays 1.1`, async ({ page }) => {
      await placeEl(page, fig(id), 0.9, 'vh');
      await page.waitForTimeout(250);
      const a = await imgTransform(page, id);
      await placeEl(page, fig(id), -0.1, 'vh');
      await page.waitForTimeout(250);
      const b = await imgTransform(page, id);
      expect(Math.abs(a.f - b.f), `ty differs (${a.f} vs ${b.f})`).toBeGreaterThan(2);
      expect(a.a).toBeCloseTo(1.1, 2);
      expect(a.d).toBeCloseTo(1.1, 2);
      expect(b.a).toBeCloseTo(1.1, 2);
      expect(b.d).toBeCloseTo(1.1, 2);
    });

    test(`6.${n + 1} ${id}: image always covers the figure at the parallax extremes`, async ({ page }) => {
      const rects = async () => page.evaluate(([f, i]) => {
        const a = (document.querySelector(f) as HTMLElement).getBoundingClientRect();
        const b = (document.querySelector(i) as HTMLElement).getBoundingClientRect();
        return {
          fig: { t: a.top, b: a.bottom, l: a.left, r: a.right },
          img: { t: b.top, b: b.bottom, l: b.left, r: b.right },
        };
      }, [fig(id), img(id)] as const);
      const check = (r: Awaited<ReturnType<typeof rects>>, label: string) => {
        const tol = 1;
        expect(r.img.t, `${label} img top covers`).toBeLessThanOrEqual(r.fig.t + tol);
        expect(r.img.b, `${label} img bottom covers`).toBeGreaterThanOrEqual(r.fig.b - tol);
        expect(r.img.l, `${label} img left covers`).toBeLessThanOrEqual(r.fig.l + tol);
        expect(r.img.r, `${label} img right covers`).toBeGreaterThanOrEqual(r.fig.r - tol);
      };
      await placeEl(page, fig(id), 1.0, 'vh');
      await page.waitForTimeout(250);
      check(await rects(), 'figure top at 100%');
      // figure bottom at the top edge: the end of the parallax pass
      const bottomFrac = await page.evaluate(sel => (document.querySelector(sel) as HTMLElement).getBoundingClientRect().height, fig(id));
      await placeEl(page, fig(id), -bottomFrac, 'px');
      await page.waitForTimeout(250);
      check(await rects(), 'figure bottom at the top edge');
    });
  }

  test('7. reload far down, or load with #contact: all three articles revealed', async ({ page }) => {
    await page.goto('/#contact', { waitUntil: 'load' });
    await waitMotion(page);
    await page.waitForTimeout(300);
    // Work is above contact; bring the reader down through it the way a reader would, then wait.
    await jump(page, await page.evaluate(() => document.documentElement.scrollHeight - innerHeight));
    await page.waitForTimeout(1200);
    for (const id of ARTICLES) {
      expect((await state(page, id)).isIn, `${id} is-in after #contact load`).toBe(true);
      await allPartsVisible(page, id);
    }
  });

  test('7b. reload with the page scrolled to the bottom: nothing stuck invisible', async ({ page }) => {
    await jump(page, await page.evaluate(() => document.documentElement.scrollHeight));
    await page.reload({ waitUntil: 'load' });
    await waitMotion(page);
    await jump(page, await page.evaluate(() => document.documentElement.scrollHeight));
    await page.waitForTimeout(1200);
    for (const id of ARTICLES) {
      expect((await state(page, id)).isIn, `${id} is-in after reload`).toBe(true);
      await allPartsVisible(page, id);
    }
  });

  test('8. static mode via __seqForceStatic: no reveal, no clip, no transform; back to motion restores', async ({ page }) => {
    await page.evaluate(() => (window as any).__seqForceStatic(true));
    await page.waitForFunction(() => document.documentElement.dataset.seq === 'static', undefined, { timeout: 10_000 });
    let s = await staticState(page);
    expect(s.reveal).toBe(0);
    expect(s.isIn).toBe(0);
    expect(s.clips.every(c => c === 'none')).toBe(true);
    expect(s.imgs.every(t => t === 'none')).toBe(true);
    expect(s.opacities.length).toBeGreaterThan(0);
    expect(s.opacities.every(o => o === 1)).toBe(true);

    await page.evaluate(() => (window as any).__seqForceStatic(false));
    await page.waitForFunction(() => document.documentElement.dataset.seq === 'motion', undefined, { timeout: 15_000 });
    await waitMotion(page);
    s = await staticState(page);
    expect(s.reveal).toBeGreaterThan(0);
  });
});

/* ------------------------------------------------------------------ reduced motion */

test.describe('reduced motion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });

  test('9. reduced motion: static, no reveal, no clip or transform, all text visible', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.seq === 'static', undefined, { timeout: 15_000 });
    const s = await staticState(page);
    expect(s.reveal).toBe(0);
    expect(s.isIn).toBe(0);
    expect(s.clips.every(c => c === 'none')).toBe(true);
    expect(s.imgs.every(t => t === 'none')).toBe(true);
    expect(s.opacities.length).toBeGreaterThan(0);
    expect(s.opacities.every(o => o === 1)).toBe(true);
  });
});

/* ------------------------------------------------------------------ phone, touch */

test.describe('phone touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('10. 390x844 touch: reveals happen after a scroll below Work; no horizontal overflow', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    await waitMotion(page);
    await jump(page, await page.evaluate(() => document.documentElement.scrollHeight - innerHeight));
    await page.waitForTimeout(1200);
    // Pass through the articles in order so each reveal is triggered, then check all three.
    for (const id of ARTICLES) await placeEl(page, text(id), 0.5, 'vh');
    await page.waitForTimeout(1200);
    for (const id of ARTICLES) {
      expect((await state(page, id)).isIn, `${id} is-in on phone`).toBe(true);
      await allPartsVisible(page, id);
    }
    const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    expect(overflow.sw).toBeLessThanOrEqual(overflow.iw);
  });
});

/* ------------------------------------------------------------------ no JavaScript */

test.describe('no JavaScript', () => {
  test.use({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });

  test('11. without JS the project text is fully visible', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    const ops = await page.evaluate(() =>
      [...document.querySelectorAll('[data-project] .project__intro > *, [data-project] .project__data > div')]
        .map(p => parseFloat(getComputedStyle(p).opacity)));
    expect(ops.length).toBeGreaterThan(0);
    expect(ops.every(o => o === 1)).toBe(true);
  });
});
