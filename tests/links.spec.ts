import { test, expect, type Page } from '@playwright/test';

/* In-page links, back/forward, the step scroller, reduced motion and the skip button.
   Contract: claude.md sections 5, 6 and 7; script.js go(), cancelGlide(), popstate, createStepper.
   Site files are never edited here. Chromium only (PW_CHANNEL=msedge for Edge), one worker, 1440x900. */

test.use({
  viewport: { width: 1440, height: 900 },
  channel: process.env.PW_CHANNEL || undefined,
});

type Trace = [number, number][]; // [performance.now() ms, scrollY]

const HEADER = '#site-header a';
const LINKS = [
  { name: 'header Work', sel: `${HEADER}[href="#work"]`, id: 'work' },
  { name: 'header Practice', sel: `${HEADER}[href="#practice"]`, id: 'practice' },
  { name: 'header Contact', sel: `${HEADER}[href="#contact"]`, id: 'contact' },
  { name: 'skip button', sel: 'a[data-skip]', id: 'work' },
  { name: 'See the three buildings', sel: 'a.seq__link', id: 'work' },
  { name: 'wordmark #top', sel: 'a.wordmark', id: 'top' },
];

/* ------------------------------------------------------------------ helpers */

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
});

test.afterEach(() => {
  expect(errors, 'console or page errors').toEqual([]);
});

async function waitMotion(page: Page) {
  await page.waitForFunction(() => !!(window as any).__seq, undefined, { timeout: 30_000 });
}

/* Place the page at the top or bottom, or at an absolute y, with no glide. */
async function placeAt(page: Page, where: 'top' | 'bottom' | number) {
  await page.evaluate(w => {
    const y = w === 'top' ? 0 : w === 'bottom' ? document.documentElement.scrollHeight : w;
    (window as any).__seq.lenis.scrollTo(y, { immediate: true, force: true });
  }, where);
  await page.waitForTimeout(200);
}

/* Absolute scroll position that puts the element under the fixed header (scroll-padding-top); #top is 0. */
function targetYOf(page: Page, id: string) {
  return page.evaluate(id => {
    if (id === 'top') return 0;
    const el = document.getElementById(id)!;
    const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    return Math.min(max, Math.max(0, Math.round(el.getBoundingClientRect().top + scrollY - pad)));
  }, id);
}

/* Sampler in the page: scrollY every 50 ms (timer runs in the page so the timing is not skewed by round trips). */
async function startSampler(page: Page) {
  await page.evaluate(() => {
    const w = window as any;
    clearInterval(w.__sampId);
    w.__samp = [];
    w.__sampId = setInterval(() => w.__samp.push([performance.now(), window.scrollY]), 50);
  });
}

/* Wait until scrollY has held still for 400 ms (and at least 600 ms has been sampled), then return the trace. */
async function settleSampler(page: Page): Promise<Trace> {
  await page.waitForFunction(() => {
    const s = (window as any).__samp as [number, number][];
    if (s.length < 12) return false;
    const l = s.slice(-8);
    return l.every(p => p[1] === l[0][1]);
  }, undefined, { timeout: 15_000, polling: 50 });
  return page.evaluate(() => {
    clearInterval((window as any).__sampId);
    return (window as any).__samp as [number, number][];
  });
}

type Analysis = {
  startY: number; finalY: number; arrival: number; distinct: number; changes: number; monotonic: boolean;
};

function analyse(s: Trace): Analysis {
  const startY = s[0][1], finalY = s[s.length - 1][1];
  let first = -1, last = -1, changes = 0;
  for (let i = 1; i < s.length; i++) {
    if (s[i][1] !== s[i - 1][1]) { changes++; if (first < 0) first = i; last = i; }
  }
  if (first < 0) return { startY, finalY, arrival: 0, distinct: 1, changes: 0, monotonic: true };
  const sign = Math.sign(finalY - startY);
  let monotonic = true;
  for (let i = first; i <= last; i++) if ((s[i][1] - s[i - 1][1]) * sign < -0.5) monotonic = false;
  const distinct = new Set(s.slice(first - 1).map(p => Math.round(p[1]))).size;
  return { startY, finalY, arrival: (s[last][0] - s[first][0]) / 1000, distinct, changes, monotonic };
}

/* Click a link the way a user would when it is on screen; otherwise dispatch the click (a fixed-position
   or faded link sitting off the viewport must not make Playwright scroll the page first). */
async function clickLink(page: Page, selector: string) {
  const loc = page.locator(selector).first();
  const onScreen = await loc.evaluate(el => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.width > 0 && r.top + r.height / 2 >= 0 && r.top + r.height / 2 <= innerHeight && !!hit && el.contains(hit);
  });
  if (onScreen) await loc.click();
  else await loc.evaluate(el => (el as HTMLElement).click());
}

const hashOf = (page: Page) => page.evaluate(() => location.hash);
const activeIdOf = (page: Page) => page.evaluate(() => document.activeElement?.id ?? '');

/* ------------------------------------------------------------------ 1. in-page links: arrival, monotonic, landing, focus */

for (const L of LINKS) {
  for (const from of ['top', 'bottom'] as const) {
    test(`${L.name} glides from ${from}`, async ({ page }) => {
      await waitMotion(page);
      await placeAt(page, from);
      const target = await targetYOf(page, L.id);
      await startSampler(page);
      await clickLink(page, L.sel);
      const trace = await settleSampler(page);
      const a = analyse(trace);
      const trip = Math.abs(target - a.startY);
      console.log(`[links] ${L.name} from ${from}: start=${a.startY} target=${target} final=${a.finalY} trip=${trip}px ` +
        `arrival=${a.arrival.toFixed(3)}s changes=${a.changes} distinct=${a.distinct} monotonic=${a.monotonic}`);

      if (trip < 2) {
        // Zero-distance link (wordmark at the top): nothing should move.
        expect(a.changes, 'zero-distance link must not move').toBe(0);
      } else {
        expect(a.arrival, 'arrival (first to last movement)').toBeGreaterThanOrEqual(trip < 300 ? 0.4 : 0.55);
        expect(a.arrival, 'arrival (first to last movement)').toBeLessThanOrEqual(1.05);
        expect(a.monotonic, 'no backward movement').toBe(true);
        expect(Math.abs(a.finalY - target), 'final position vs target').toBeLessThanOrEqual(2);
        expect(a.distinct, 'distinct positions').toBeGreaterThanOrEqual(trip >= 2000 ? 15 : 10);
      }
      expect(await hashOf(page)).toBe(L.id === 'top' ? '#top' : `#${L.id}`);
      expect(await activeIdOf(page)).toBe(L.id === 'top' ? 'sequence' : L.id);
    });
  }
}

/* ------------------------------------------------------------------ 2. zero-distance click */

test('zero-distance click on Work does not move or error', async ({ page }) => {
  await waitMotion(page);
  const y = await targetYOf(page, 'work');
  await placeAt(page, y);
  await startSampler(page);
  await clickLink(page, `${HEADER}[href="#work"]`);
  const a = analyse(await settleSampler(page));
  expect(a.changes).toBe(0);
  expect(Math.abs(a.finalY - y)).toBeLessThanOrEqual(2);
  expect(await hashOf(page)).toBe('#work');
});

/* ------------------------------------------------------------------ 3. back and forward */

test('back and forward glide to the earlier hash', async ({ page }) => {
  await waitMotion(page);
  await placeAt(page, 'top');
  const practiceY = await targetYOf(page, 'practice');
  const contactY = await targetYOf(page, 'contact');
  await startSampler(page);
  await clickLink(page, `${HEADER}[href="#practice"]`);
  await settleSampler(page);
  await startSampler(page);
  await clickLink(page, `${HEADER}[href="#contact"]`);
  await settleSampler(page);

  await startSampler(page);
  await page.evaluate(() => history.back());
  const back = analyse(await settleSampler(page));
  console.log(`[links] back: start=${back.startY} final=${back.finalY} target=${practiceY} distinct=${back.distinct} arrival=${back.arrival.toFixed(3)}s`);
  expect(back.distinct).toBeGreaterThan(1);
  expect(Math.abs(back.finalY - practiceY)).toBeLessThanOrEqual(2);
  expect(await hashOf(page)).toBe('#practice');

  await startSampler(page);
  await page.evaluate(() => history.forward());
  const fwd = analyse(await settleSampler(page));
  console.log(`[links] forward: start=${fwd.startY} final=${fwd.finalY} target=${contactY} distinct=${fwd.distinct} arrival=${fwd.arrival.toFixed(3)}s`);
  expect(fwd.distinct).toBeGreaterThan(1);
  expect(Math.abs(fwd.finalY - contactY)).toBeLessThanOrEqual(2);
  expect(await hashOf(page)).toBe('#contact');
});

/* ------------------------------------------------------------------ 4. wheel */

/* Rest points of the step scroller, computed as createStepper does in script.js:
   each beat rests at the midpoint of its plateau (b+c)/2 (or 0 / 1 for one-sided beats),
   rounded to a whole frame, plus the section start and end and the Work top. */
async function restPointsOf(page: Page) {
  return page.evaluate(() => {
    const s = (window as any).__seq;
    const count: number = s.config.count;
    const span = s.st.end - s.st.start;
    const pts: number[] = [s.st.start, s.st.end];
    document.querySelectorAll<HTMLElement>('#sequence [data-beat]').forEach(el => {
      const [a, b, c, d] = (el.dataset.show || '').split(/\s+/).map(Number);
      const p = b <= a ? 0 : d <= c ? 1 : (b + c) / 2;
      const frameP = Math.round(p * (count - 1)) / (count - 1);
      pts.push(s.st.start + frameP * span);
    });
    const work = document.getElementById('work')!;
    const header = document.getElementById('site-header')!;
    pts.push(work.getBoundingClientRect().top + scrollY - header.offsetHeight);
    return pts.map(Math.round);
  });
}

test('wheel: ten 120 px notches step down and land on a rest point', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await waitMotion(page);
  await placeAt(page, 'top');
  await page.mouse.move(720, 450);
  const workY = await targetYOf(page, 'work');
  await startSampler(page);
  for (let i = 0; i < 10; i++) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(300); // a new gesture after the quiet gap
  }
  const a = analyse(await settleSampler(page));
  const pts = await restPointsOf(page);
  const nearest = Math.min(...pts.map(p => Math.abs(p - a.finalY)));
  const lenisTarget = await page.evaluate(() => Math.round((window as any).__seq.lenis.targetScroll));
  console.log(`[links] wheel: final=${a.finalY} workY=${workY} nearestRestPointDelta=${nearest}px lenisTarget=${lenisTarget}`);
  expect(a.finalY).toBeGreaterThan(a.startY);
  expect(Math.abs(lenisTarget - a.finalY)).toBeLessThanOrEqual(2);
  // Below Work the page scrolls normally, so a rest point is only required above it.
  if (a.finalY < workY - 2) expect(nearest, 'landed on a rest point').toBeLessThanOrEqual(30);
  expect(errors, 'console or page errors').toEqual([]);
});

test('wheel during a link glide interrupts it', async ({ page }) => {
  await waitMotion(page);
  await placeAt(page, 'top');
  await page.mouse.move(720, 450);
  const contactY = await targetYOf(page, 'contact');
  await startSampler(page);
  await clickLink(page, `${HEADER}[href="#contact"]`);
  await page.waitForTimeout(200);
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 120);
  const a = analyse(await settleSampler(page));
  console.log(`[links] wheel interrupt: final=${a.finalY} contactTarget=${contactY} distinct=${a.distinct}`);
  expect(a.finalY, 'scrollY stops short of the link target').toBeLessThan(contactY - 2);
});

/* ------------------------------------------------------------------ 5. reduced motion */

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('Contact jumps in one step; skip button is hidden', async ({ page }) => {
    const contactY = await targetYOf(page, 'contact');
    await startSampler(page);
    await clickLink(page, `${HEADER}[href="#contact"]`);
    const a = analyse(await settleSampler(page));
    console.log(`[links] reduced motion contact: changes=${a.changes} arrival=${a.arrival.toFixed(3)}s final=${a.finalY} target=${contactY}`);
    expect(a.changes, 'one step').toBeLessThanOrEqual(1);
    expect(Math.abs(a.finalY - contactY)).toBeLessThanOrEqual(2);
    const display = await page.locator('a[data-skip]').evaluate(el => getComputedStyle(el).display);
    expect(display).toBe('none');
  });
});

/* ------------------------------------------------------------------ 6. skip button */

test('skip button is visible, large enough, and lands on Work', async ({ page }) => {
  await waitMotion(page);
  await placeAt(page, 'top');
  const skip = page.locator('a[data-skip]');
  await expect(skip).toBeVisible();
  const box = await skip.boundingBox();
  console.log(`[links] skip button box=${JSON.stringify(box)} text="${(await skip.textContent())?.trim()}"`);
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);
  expect((await skip.textContent())?.trim()).toBe('Skip to content');
  const workY = await targetYOf(page, 'work');
  await startSampler(page);
  await clickLink(page, 'a[data-skip]');
  const a = analyse(await settleSampler(page));
  expect(Math.abs(a.finalY - workY)).toBeLessThanOrEqual(2);
  expect(await hashOf(page)).toBe('#work');
  expect(await activeIdOf(page)).toBe('work');
});
