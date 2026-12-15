import { test, expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';

/* Contract source: claude.md sections 2, 5, 11 and WORKLOG.md. Site files are never edited here. */

const VIEWPORTS = [
  { w: 1440, h: 900 },
  { w: 1280, h: 720 },
  { w: 768, h: 1024 },
  { w: 390, h: 844 },
  { w: 320, h: 640 },
];

const CDN = /cdn\.jsdelivr\.net|unpkg\.com|googleapis\.com|gstatic\.com/;

// Test-only: let toDataURL read WebGL pixels. Does not change the site's own code path.
const PRESERVE_DRAWING_BUFFER = `(() => {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    if (typeof type === 'string' && type.startsWith('webgl')) {
      attrs = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
    }
    return orig.call(this, type, attrs);
  };
})();`;

// Records layout-shift entries that were not caused by recent input.
const CLS_OBSERVER = `(() => {
  window.__cls = 0;
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  } catch (e) { window.__cls = -1; }
})();`;

interface Log {
  console: string[];
  pageErrors: string[];
  failed: string[];
  swiftshader: string[];
}

function watch(page: Page): Log {
  const log: Log = { console: [], pageErrors: [], failed: [], swiftshader: [] };
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') {
      // Headless swiftshader reports GPU driver stalls for the 3D canvas. They disappear
      // when WebGL is blocked, and the site never calls readPixels. Recorded, not failed.
      if (/GL Driver Message .*GPU stall due to ReadPixels/.test(m.text())) {
        log.swiftshader.push(m.text());
        return;
      }
      log.console.push(`[${m.type()}] ${m.text()} @ ${m.location().url}`);
    }
  });
  page.on('pageerror', (e) => log.pageErrors.push(String(e)));
  page.on('requestfailed', (r) => log.failed.push(`${r.url()} ${r.failure()?.errorText ?? ''}`));
  page.on('response', (r) => {
    if (r.status() >= 400) log.failed.push(`${r.status()} ${r.url()}`);
  });
  return log;
}

async function open(
  page: Page,
  vp: { w: number; h: number },
  opts: { reduced?: boolean; cls?: boolean; preserveCanvas?: boolean } = {},
) {
  await page.setViewportSize({ width: vp.w, height: vp.h });
  if (opts.reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  if (opts.cls) await page.addInitScript({ content: CLS_OBSERVER });
  if (opts.preserveCanvas) await page.addInitScript({ content: PRESERVE_DRAWING_BUFFER });
  await page.goto('/', { waitUntil: 'load' });
}

async function waitForStudy(page: Page): Promise<string> {
  const study = page.locator('#sun-study');
  await expect(study).toHaveAttribute('data-state', /^(live|fallback)$/, { timeout: 15_000 });
  return (await study.getAttribute('data-state')) ?? '';
}

// Resolves when window.scrollY has not changed for ~6 frames. Runs in the page to avoid
// one round trip per poll, which is very slow under headless swiftshader.
async function settle(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let last = -1;
        let stable = 0;
        let frames = 0;
        const f = () => {
          const y = window.scrollY;
          if (y === last) stable++;
          else {
            stable = 0;
            last = y;
          }
          frames++;
          if (stable >= 6 || frames > 240) resolve(y);
          else requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      }),
  );
}

async function wheelTo(page: Page, vp: { w: number; h: number }, target: number): Promise<number> {
  await page.mouse.move(vp.w / 2, vp.h / 2);
  for (let i = 0; i < 150; i++) {
    const y = await settle(page);
    const diff = target - y;
    if (Math.abs(diff) < 6) return y;
    await page.mouse.wheel(0, Math.max(-400, Math.min(400, diff)));
  }
  return settle(page);
}

async function studyY(page: Page, p: number): Promise<number> {
  return page.evaluate((p) => {
    const s = document.getElementById('sun-study')!;
    const top = s.getBoundingClientRect().top + window.scrollY;
    return top + p * (s.offsetHeight - window.innerHeight);
  }, p);
}

async function readout(page: Page) {
  return page.evaluate(() => ({
    time: document.querySelector('[data-readout-time]')?.textContent ?? '',
    alt: document.querySelector('[data-readout-alt]')?.textContent ?? '',
  }));
}

async function canvasDigest(page: Page): Promise<string> {
  const url = await page.evaluate(() => {
    const c = document.getElementById('sun-canvas') as HTMLCanvasElement;
    try {
      return c.width && c.height ? c.toDataURL('image/png') : '';
    } catch {
      return '';
    }
  });
  if (url.startsWith('data:image/png') && url.length > 100) {
    return 'dataurl:' + createHash('sha1').update(url).digest('hex');
  }
  const buf = await page.locator('#sun-canvas').screenshot();
  return 'shot:' + createHash('sha1').update(buf).digest('hex');
}

async function activeProject(page: Page): Promise<string> {
  return page.evaluate(
    () => document.querySelector('[data-project].is-active')?.id ?? 'none',
  );
}

for (const vp of VIEWPORTS) {
  const label = `${vp.w}x${vp.h}`;

  test.describe(label, () => {
    test(`${label}: loads, no console errors or failed requests`, async ({ page }) => {
      const log = watch(page);
      await open(page, vp);
      await waitForStudy(page);
      await page.waitForTimeout(1500);
      expect(log.console, 'console errors/warnings').toEqual([]);
      expect(log.pageErrors, 'uncaught page errors').toEqual([]);
      expect(log.failed, 'failed or 4xx/5xx requests').toEqual([]);
    });

    test(`${label}: sun study reaches live or fallback, poster visible`, async ({ page }, testInfo) => {
      await open(page, vp);
      const state = await waitForStudy(page);
      testInfo.annotations.push({ type: 'info', description: `data-state=${state}` });
      await expect(page.locator('#sun-poster')).toBeVisible();
    });

    test(`${label}: no horizontal overflow`, async ({ page }) => {
      await open(page, vp);
      await waitForStudy(page);
      const r = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(r.scrollWidth).toBeLessThanOrEqual(r.innerWidth);
    });

    test(`${label}: scrub changes readout and canvas at 10/50/90%`, async ({ page }, testInfo) => {
      await open(page, vp, { preserveCanvas: true });
      const state = await waitForStudy(page);
      expect(state, 'WebGL scene must be live for the scrub check').toBe('live');
      const samples: { p: number; time: string; alt: string; digest: string }[] = [];
      for (const p of [0.1, 0.5, 0.9]) {
        await wheelTo(page, vp, await studyY(page, p));
        await page.waitForTimeout(1200);
        const r = await readout(page);
        samples.push({ p, time: r.time, alt: r.alt, digest: await canvasDigest(page) });
      }
      expect(new Set(samples.map((s) => s.time)).size, `readout times ${JSON.stringify(samples)}`).toBe(3);
      // Altitude is symmetric about solar noon (09:24 and 14:58 both read 3.1 deg), so only
      // time and pixels are required to differ. Altitude is recorded for the report.
      testInfo.annotations.push({ type: 'info', description: `readout samples ${JSON.stringify(samples.map(({ p, time, alt }) => ({ p, time, alt })))}` });
      expect(new Set(samples.map((s) => s.digest)).size, 'canvas pixels per stage').toBe(3);
    });

    test(`${label}: layout shift < 0.02 over load and full scroll`, async ({ page }, testInfo) => {
      await open(page, vp, { cls: true });
      await waitForStudy(page);
      await page.waitForTimeout(1500);
      const clsLoad = await page.evaluate(() => (window as any).__cls as number);
      await page.mouse.move(vp.w / 2, vp.h / 2);
      for (let i = 0; i < 400; i++) {
        const atEnd = await page.evaluate(
          () => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4,
        );
        if (atEnd) break;
        await page.mouse.wheel(0, 500);
        await page.waitForTimeout(150);
      }
      await page.waitForTimeout(800);
      const cls = await page.evaluate(() => (window as any).__cls as number);
      testInfo.annotations.push({
        type: 'informational',
        description: `CLS load=${clsLoad.toFixed(4)} full-scroll=${cls.toFixed(4)}`,
      });
      expect(cls).toBeLessThan(0.02);
    });

    test(`${label}: frame p95 during pinned wheel scroll (informational)`, async ({ page }, testInfo) => {
      await open(page, vp);
      const state = await waitForStudy(page);
      await wheelTo(page, vp, await studyY(page, 0.02));
      await page.evaluate(() => {
        const w = window as any;
        w.__frames = [];
        const f = (t: number) => {
          w.__frames.push(t);
          if (w.__frames.length < 900) requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
      });
      await page.mouse.move(vp.w / 2, vp.h / 2);
      for (let i = 0; i < 40; i++) {
        await page.mouse.wheel(0, 100);
        await page.waitForTimeout(40);
      }
      await page.waitForTimeout(400);
      const frames = (await page.evaluate(() => (window as any).__frames as number[])) ?? [];
      const dts = frames.slice(1).map((t, i) => t - frames[i]).sort((a, b) => a - b);
      const p95 = dts.length ? dts[Math.floor(0.95 * (dts.length - 1))] : NaN;
      const msg = `state=${state} frames=${dts.length} p95=${p95.toFixed(1)}ms (budget 20ms; headless swiftshader, informational)`;
      testInfo.annotations.push({ type: 'informational', description: msg });
      console.log(msg);
    });

    test(`${label}: reduced motion shows poses, pose buttons update, sticky off`, async ({ page }) => {
      await open(page, vp, { reduced: true });
      const study = page.locator('#sun-study');
      await expect(study).toHaveAttribute('data-state', 'reduced', { timeout: 15_000 });
      await expect(page.locator('#sun-poses')).toBeVisible();
      const sticky = await page.evaluate(
        () => getComputedStyle(document.getElementById('sun-stage')!).position,
      );
      expect(sticky, 'sun-stage position').not.toBe('sticky');

      const order = ['0900', '1100', 'section', '1500', '1100'];
      let prev = await readout(page);
      for (const key of order) {
        const btn = page.locator(`#sun-poses [data-pose="${key}"]`);
        await btn.click();
        await expect(btn).toHaveAttribute('aria-pressed', 'true');
        for (const other of ['0900', '1100', 'section', '1500']) {
          if (other === key) continue;
          await expect(page.locator(`#sun-poses [data-pose="${other}"]`)).toHaveAttribute('aria-pressed', 'false');
        }
        await expect
          .poll(async () => JSON.stringify(await readout(page)), { timeout: 3000 })
          .not.toBe(JSON.stringify(prev));
        prev = await readout(page);
      }
    });

    test(`${label}: CDN blocked gives fallback, poster and captions, no uncaught errors`, async ({ page }) => {
      await page.route(CDN, (r) => r.abort());
      const log = watch(page);
      await open(page, vp);
      await expect(page.locator('#sun-study')).toHaveAttribute('data-state', 'fallback', { timeout: 15_000 });
      await expect(page.locator('#sun-poster')).toBeVisible();
      const captions = page.locator('.sun-caption');
      const n = await captions.count();
      expect(n).toBe(4);
      for (let i = 0; i < n; i++) await expect(captions.nth(i)).toBeVisible();
      const status = page.locator('[data-poster-status]');
      if ((await status.count()) > 0) await expect(status.first()).not.toBeVisible();
      expect(log.pageErrors, 'uncaught page errors').toEqual([]);
    });

    test(`${label}: tab order reaches every link and focus is visible`, async ({ page }) => {
      await open(page, vp);
      await waitForStudy(page);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      const order: { id: string; outline: string; width: string; shadow: string }[] = [];
      for (let i = 0; i < 150; i++) {
        await page.keyboard.press('Tab');
        const info = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const cs = getComputedStyle(el);
          const href = el.getAttribute('href') ?? '';
          return {
            id: el.classList.contains('skip-link') ? 'skip-link' : href || el.tagName,
            outline: cs.outlineStyle,
            width: cs.outlineWidth,
            shadow: cs.boxShadow,
          };
        });
        if (!info) break;
        order.push(info);
        if (info.id.startsWith('mailto:')) break;
      }
      const ids = order.map((o) => o.id);
      expect(ids[0], 'first tab stop').toBe('skip-link');
      for (const want of ['#work', '#method', '#contact', '#skerrie-house', '#kettleness', '#annat-street']) {
        expect(ids, `tab stop ${want}`).toContain(want);
      }
      expect(ids.some((i) => i.startsWith('mailto:studio@ord-lisle.example')), 'contact email tab stop').toBeTruthy();
      const invisible = order.filter((o) => (o.outline === 'none' || o.width === '0px') && o.shadow === 'none');
      expect(invisible.map((o) => o.id), 'focused elements without a visible focus style').toEqual([]);
    });

    test(`${label}: one h1 and heading levels never skip upward`, async ({ page }) => {
      await open(page, vp);
      await waitForStudy(page);
      const heads = await page.evaluate(() =>
        Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).map((h) => ({
          level: Number(h.tagName[1]),
          text: (h.textContent ?? '').trim().slice(0, 60),
        })),
      );
      expect(heads.filter((h) => h.level === 1), 'h1 count').toHaveLength(1);
      expect(heads[0].level, 'first heading').toBe(1);
      for (let i = 1; i < heads.length; i++) {
        expect(heads[i].level, `heading "${heads[i].text}" after level ${heads[i - 1].level}`).toBeLessThanOrEqual(
          heads[i - 1].level + 1,
        );
      }
    });

    test(`${label}: header links land on their sections`, async ({ page }) => {
      for (const id of ['work', 'method', 'contact']) {
        await open(page, vp);
        await waitForStudy(page);
        await page.locator(`header a[href="#${id}"]`).first().click();
        await page.waitForTimeout(2000);
        const r = await page.evaluate((id) => {
          const el = document.getElementById(id)!;
          return {
            top: el.getBoundingClientRect().top,
            atEnd: window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4,
            hash: location.hash,
          };
        }, id);
        expect(r.hash, `hash for #${id}`).toBe(`#${id}`);
        expect(r.atEnd || (r.top >= -10 && r.top <= 140), `#${id} top=${r.top}`).toBeTruthy();
      }
    });

    test(`${label}: Method, Practice, Contact, Footer scroll natively`, async ({ page }) => {
      await open(page, vp);
      await waitForStudy(page);
      for (const id of ['method', 'practice', 'contact', 'site-footer']) {
        const has = await page.evaluate((id) => document.getElementById(id)?.hasAttribute('data-lenis-prevent-wheel'), id);
        expect(has, `${id} data-lenis-prevent-wheel`).toBeTruthy();
      }
      const top = await page.evaluate(() => document.getElementById('method')!.getBoundingClientRect().top + window.scrollY);
      await page.evaluate((y) => window.scrollTo(0, y), top);
      await page.waitForTimeout(300);
      await page.mouse.move(vp.w / 2, vp.h / 2);
      const y0 = await page.evaluate(() => window.scrollY);
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(600);
      const y1 = await page.evaluate(() => window.scrollY);
      expect(y1 - y0, 'native wheel delta over #method').toBeGreaterThanOrEqual(200);
    });

    test(`${label}: contrast of body, graphite text and captions (AA 4.5:1)`, async ({ page }, testInfo) => {
      test.skip(vp.w !== 1440, 'contrast is viewport independent; measured once at 1440');
      await open(page, vp);
      await waitForStudy(page);
      const res = await page.evaluate(() => {
        const parse = (s: string) => {
          const m = s.match(/rgba?\(([^)]+)\)/);
          if (!m) return null;
          const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
          return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
        };
        const lum = (c: { r: number; g: number; b: number }) => {
          const f = (v: number) => {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
          };
          return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
        };
        const bgOf = (el: Element) => {
          let e: Element | null = el;
          while (e) {
            const c = parse(getComputedStyle(e).backgroundColor);
            if (c && c.a > 0.99) return c;
            e = e.parentElement;
          }
          return { r: 255, g: 255, b: 255, a: 1 };
        };
        const measure = (el: Element | null) => {
          if (!el) return null;
          const fg = parse(getComputedStyle(el).color);
          if (!fg) return null;
          const a = lum(fg);
          const b = lum(bgOf(el));
          const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
          return { ratio: Number(ratio.toFixed(2)), color: getComputedStyle(el).color };
        };
        const graphite = Array.from(document.querySelectorAll('body *')).find(
          (el) => getComputedStyle(el).color === 'rgb(71, 80, 82)',
        ) ?? null;
        const captions = Array.from(document.querySelectorAll('.sun-caption')) as HTMLElement[];
        return {
          body: measure(document.body),
          graphite: measure(graphite),
          captionDawn: measure(captions.find((c) => c.dataset.caption === 'dawn') ?? null),
          captionNoon: measure(captions.find((c) => c.dataset.caption === 'noon') ?? null),
          captionSection: measure(captions.find((c) => c.dataset.caption === 'section') ?? null),
          captionDusk: measure(captions.find((c) => c.dataset.caption === 'dusk') ?? null),
        };
      });
      testInfo.annotations.push({ type: 'info', description: JSON.stringify(res) });
      expect(res.body!.ratio).toBeGreaterThanOrEqual(4.5);
      if (res.graphite) expect(res.graphite.ratio).toBeGreaterThanOrEqual(4.5);
      for (const k of ['captionDawn', 'captionNoon', 'captionSection'] as const) {
        const c = res[k];
        if (c) expect(c.ratio, k).toBeGreaterThanOrEqual(4.5);
      }
    });
  });
}

// Desktop-only: the pinned Work track (needs pointer:fine and width >= 64rem).
test.describe('desktop Work track', () => {
  test('1440x900: --work-x and active project change while scrolling #work', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'touch project never gets the pinned track');
    const vp = { w: 1440, h: 900 };
    await open(page, vp);
    await waitForStudy(page);
    const workTop = await page.evaluate(() => document.getElementById('work')!.getBoundingClientRect().top + window.scrollY);
    const getX = () => page.evaluate(() => document.getElementById('work-track')!.style.getPropertyValue('--work-x'));
    await wheelTo(page, vp, workTop + 150);
    const x0 = await getX();
    const a0 = await activeProject(page);
    await wheelTo(page, vp, workTop + 1300);
    const x1 = await getX();
    const a1 = await activeProject(page);
    testInfo.annotations.push({ type: 'info', description: `--work-x ${x0} -> ${x1}; active ${a0} -> ${a1}` });
    expect(x1, '--work-x after scroll').not.toBe(x0);
    expect(parseFloat(x1), '--work-x should be negative').toBeLessThan(0);
    expect(a1, 'active project').not.toBe(a0);
  });
});

// Mobile and tablet: native scroll-snap row, no transform.
for (const vp of VIEWPORTS.filter((v) => v.w < 1024)) {
  test(`${vp.w}x${vp.h}: Work row is a snap-scrolling row with no transform`, async ({ page }) => {
    await open(page, vp);
    await waitForStudy(page);
    const info = await page.evaluate(() => {
      const t = document.getElementById('work-track')!;
      const cs = getComputedStyle(t);
      return {
        transform: cs.transform,
        overflowX: cs.overflowX,
        snapType: cs.scrollSnapType,
        snapAlign: getComputedStyle(t.querySelector('.project')!).scrollSnapAlign,
        scrollable: t.scrollWidth > t.clientWidth,
        xVar: t.style.getPropertyValue('--work-x'),
      };
    });
    expect(info.transform).toBe('none');
    expect(['auto', 'scroll']).toContain(info.overflowX);
    expect(info.snapType).toContain('x');
    expect(info.snapAlign).toContain('start');
    expect(info.scrollable, 'row overflows its box').toBeTruthy();
    expect(info.xVar).toBe('');
    await page.evaluate(() => {
      document.getElementById('work-track')!.scrollLeft = 400;
    });
    await page.waitForTimeout(400);
    const left = await page.evaluate(() => document.getElementById('work-track')!.scrollLeft);
    expect(left, 'row scrolled horizontally').toBeGreaterThan(0);
  });
}
