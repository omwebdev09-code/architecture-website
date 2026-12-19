import { test, expect, type Page, type CDPSession } from '@playwright/test';

/* Touch swipes on a phone: one swipe = one rest point inside the sequence, short slow drags go back,
   below Work the page scrolls freely. Contract: claude.md sections 5 and 6; script.js createStepper, touchGesture.
   Real touch input is sent over CDP (Input.dispatchTouchEvent). Chromium only, one worker, 390x844 touch. */

type Rest = { points: number[]; work: number; beats: Record<string, number> };

/* Rest points computed the same way createStepper does: beat holds (frame-rounded), then the Work top. */
async function restPoints(page: Page): Promise<Rest> {
  return page.evaluate(() => {
    const s = (window as any).__seq;
    const header = document.getElementById('site-header')!;
    const work = Math.round(document.getElementById('work')!.getBoundingClientRect().top + window.scrollY - header.offsetHeight);
    const beats: Record<string, number> = {};
    const points: number[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('[data-beat]')) {
      const [a, b, c, d] = el.dataset.show!.split(/\s+/).map(Number);
      const p = b <= a ? 0 : d <= c ? 1 : (b + c) / 2;
      const q = Math.round(p * (s.config.count - 1)) / (s.config.count - 1);
      const y = Math.round(s.st.start + q * (s.st.end - s.st.start));
      beats[el.dataset.beat!] = y;
      points.push(y);
    }
    points.push(work);
    return { points: [...new Set(points)].sort((x, y) => x - y), work, beats };
  });
}

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

/* A finger: touchStart, touchMove in steps (gapMs between them), touchEnd. dy < 0 moves the finger up (page goes down). */
async function drag(page: Page, cdp: CDPSession, x: number, y0: number, dy: number, steps: number, gapMs: number) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  for (let i = 1; i <= steps; i++) {
    if (gapMs) await page.waitForTimeout(gapMs);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: Math.round(y0 + (dy * i) / steps) }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const swipeUp = (page: Page, cdp: CDPSession, dist = 120) => drag(page, cdp, 195, 700, -dist, 8, 16);
const swipeDown = (page: Page, cdp: CDPSession, dist = 120) => drag(page, cdp, 195, 300, dist, 8, 16);

/* Jump with no glide (test setup only). */
async function placeAt(page: Page, y: number) {
  await page.evaluate(y => (window as any).__seq.lenis.scrollTo(y, { immediate: true, force: true }), y);
  await page.waitForTimeout(200);
}

test.describe('touch swipes on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  let errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => {
      if (m.type() !== 'error') return;
      if (/favicon\.ico$/.test(m.location().url)) return;
      errors.push('console: ' + m.text());
    });
    await page.goto('/', { waitUntil: 'load' });
    await page.waitForFunction(() => !!(window as any).__seq, undefined, { timeout: 30_000 });
    await page.waitForFunction(() => document.getElementById('sequence')!.dataset.state === 'ready', undefined, { timeout: 90_000 });
    expect(await page.getAttribute('html', 'data-seq')).toBe('motion');
    expect(await page.evaluate(() => (window as any).__seq.lenis.options.syncTouch)).toBe(true);
  });

  test.afterEach(() => {
    expect(errors, 'console or page errors').toEqual([]);
  });

  test('a. swipe up from the top lands on the house beat, then one swipe per point down to Work', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const first = await restPoints(page);
    expect(await scrollY(page)).toBe(0);
    await swipeUp(page, cdp);
    await page.waitForTimeout(1500);
    // rest points: 1 = start, 2 = house, 3 = window ...
    expect(first.points[1]).toBe(first.beats.house);
    expect(Math.abs((await scrollY(page)) - first.beats.house)).toBeLessThanOrEqual(3);
    for (let i = 0; i < 12; i++) {
      const cur = await scrollY(page);
      if (cur >= first.work - 2) break;
      const r = await restPoints(page);
      const next = r.points.find(v => v > cur + 4) ?? r.work;
      await swipeUp(page, cdp);
      await page.waitForTimeout(1500);
      const y = await scrollY(page);
      expect(Math.abs(y - next), `swipe from ${cur} should land on ${next}, got ${y}`).toBeLessThanOrEqual(3);
    }
    expect(Math.abs((await scrollY(page)) - first.work)).toBeLessThanOrEqual(3);
  });

  test('b. swipe down walks back up one point per swipe', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const r0 = await restPoints(page);
    await placeAt(page, r0.beats.window);
    await page.waitForTimeout(300);
    for (let i = 0; i < 6; i++) {
      const cur = await scrollY(page);
      if (cur <= 2) break;
      const r = await restPoints(page);
      const prev = [...r.points].reverse().find(v => v < cur - 4) ?? 0;
      await swipeDown(page, cdp);
      await page.waitForTimeout(1500);
      const y = await scrollY(page);
      expect(Math.abs(y - prev), `swipe down from ${cur} should land on ${prev}, got ${y}`).toBeLessThanOrEqual(3);
    }
    expect(await scrollY(page)).toBeLessThanOrEqual(2);
  });

  test('c. a short slow drag at the top returns to 0 and stays there', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    expect(await scrollY(page)).toBe(0);
    await drag(page, cdp, 195, 500, 10, 10, 30); // 10 px, about 0.03 px/ms
    await page.waitForTimeout(1500);
    expect(Math.abs(await scrollY(page))).toBeLessThanOrEqual(3);
    await page.waitForTimeout(500);
    expect(Math.abs(await scrollY(page))).toBeLessThanOrEqual(3);
  });

  test('d. a fast short flick (20 px in about 40 ms) counts as a swipe', async ({ page }) => {
    /* CDP round trips take about 370 ms for a 20 px drag, which is too slow to be a flick, so the flick is
       dispatched as synthetic touch events inside one page task (touchstart, 3 moves 10 ms apart, touchend). */
    const r = await restPoints(page);
    await page.evaluate(async () => {
      const el = document.body;
      const mk = (y: number) => new Touch({ identifier: 7, target: el, clientX: 195, clientY: y });
      const fire = (type: string, y: number | null) => {
        const t = y === null ? [] : [mk(y)];
        el.dispatchEvent(new TouchEvent(type, {
          bubbles: true, cancelable: true, touches: t, targetTouches: t, changedTouches: t.length ? t : [mk(0)],
        }));
      };
      const wait = (ms: number) => new Promise(res => setTimeout(res, ms));
      const t0 = performance.now();
      fire('touchstart', 700);
      await wait(10); fire('touchmove', 690);
      await wait(10); fire('touchmove', 680);
      await wait(10); fire('touchmove', 680);
      fire('touchend', null);
      return performance.now() - t0;
    });
    await page.waitForTimeout(1500);
    expect(Math.abs((await scrollY(page)) - r.beats.house)).toBeLessThanOrEqual(3);
  });

  test('e1. at the Work top a swipe that moves the page back up (finger down, 150 px) lands on the last beat', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const r = await restPoints(page);
    await placeAt(page, r.work);
    await page.waitForTimeout(300);
    await swipeDown(page, cdp, 150);
    await page.waitForTimeout(1800);
    expect(Math.abs((await scrollY(page)) - r.beats.arrive)).toBeLessThanOrEqual(3);
  });

  test('e2. at the Work top a finger-up swipe (page moves down) scrolls freely below Work', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const r = await restPoints(page);
    await placeAt(page, r.work);
    await page.waitForTimeout(300);
    await swipeUp(page, cdp, 150);
    await page.waitForTimeout(1800);
    expect(await scrollY(page)).toBeGreaterThanOrEqual(r.work + 100);
  });

  test('e3. a fast swipe from deep in the page (Method) with inertia never parks inside the sequence', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const r = await restPoints(page);
    const method = await page.evaluate(() => {
      const h = document.getElementById('site-header')!.offsetHeight;
      return Math.round(document.getElementById('method')!.getBoundingClientRect().top + window.scrollY - h);
    });
    for (const dir of [1, -1] as const) {
      await placeAt(page, method);
      await page.waitForTimeout(200);
      await drag(page, cdp, 195, dir > 0 ? 700 : 300, -dir * 160, 4, 8); // finger flick, strong inertia
      await page.waitForTimeout(2000);
      const y = await scrollY(page);
      const onRest = r.points.some(p => Math.abs(p - y) <= 3);
      expect(y >= r.work - 2 || onRest, `dir ${dir}: parked at ${y}, work ${r.work}`).toBe(true);
    }
  });

  test('f. below Work a swipe scrolls freely by about the finger travel', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const r = await restPoints(page);
    await placeAt(page, r.work + 300);
    await page.waitForTimeout(300);
    const before = await scrollY(page);
    await swipeUp(page, cdp, 200);
    await page.waitForTimeout(1500);
    const delta = (await scrollY(page)) - before;
    expect(delta).toBeGreaterThanOrEqual(120);
  });

  test('g. header Work and Contact taps still scroll to their sections; no horizontal overflow', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const r = await restPoints(page);
    await page.locator('#site-header a[href="#work"]').tap();
    await page.waitForTimeout(2500);
    expect(Math.abs((await scrollY(page)) - r.work)).toBeLessThanOrEqual(3);
    await swipeUp(page, cdp);
    await page.waitForTimeout(1200);
    const ow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(ow).toBeLessThanOrEqual(0);
    await page.locator('#site-header a[href="#contact"]').tap();
    await page.waitForTimeout(2500);
    const contactY = await page.evaluate(() => Math.round(document.getElementById('contact')!.getBoundingClientRect().top + scrollY
      - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop || '0')));
    const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    expect(Math.abs((await scrollY(page)) - Math.min(contactY, max))).toBeLessThanOrEqual(3);
  });

  test('h. while the finger is down inside the sequence the page follows it', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    expect(await scrollY(page)).toBe(0);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 700 }] });
    for (let i = 1; i <= 6; i++) {
      await page.waitForTimeout(16);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195, y: 700 - i * 10 }] });
    }
    await page.waitForTimeout(400);
    const during = await scrollY(page);
    expect(during, 'page should follow the finger before touchEnd').toBeGreaterThanOrEqual(20);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(1500);
    const r = await restPoints(page);
    const y = await scrollY(page);
    expect(r.points.some(p => Math.abs(p - y) <= 3), `settles on a rest point, got ${y}`).toBe(true);
  });
});
