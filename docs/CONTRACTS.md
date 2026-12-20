# Ord & Lisle: design, copy facts, DOM hooks and scroll contract

Moved out of CLAUDE.md (2026-12-20) so CLAUDE.md stays under 1,500 characters. Read this before touching script.js, scroll behaviour, layout or copy. Verbatim copy of the old CLAUDE.md follows; the status log is WORKLOG.md.

---

# Ord & Lisle, Architects: build notes for every agent

Read this whole file before touching anything, then the latest entries in `WORKLOG.md`.

**Every agent appends an entry to `WORKLOG.md` when it finishes (newest first):** who (model + phase), what changed (files), why, decisions made and rejected, test status. No entry, not done.

Rewritten 2026-12-15 (Opus 5.5, sequence rebuild). The three.js sun study, live readout, SVG drawings, horizontal Work track and their contracts are gone for good; the old text is in git (commit 488e381) and WORKLOG Entries 1 to 12.

---

## 1. Purpose and the fiction rule

A one-page static website for a fictional architecture practice: a scroll-driven film of Skerrie House at the top, then three projects, method, practice, contact.

**Everything is invented**: the firm, its two founders, the nine staff, the three projects, the pictures. The user granted fictional freedom (supersedes PRODUCT.md's "never invent firm facts"). The footer states that the practice is fictional and that the images are AI-generated; the sentence "Ord & Lisle is a fictional practice. The people, projects and drawings here were invented for a design study." must never be removed. Even inside the fiction: no invented testimonials, awards, press, client quotes or stats bands.

- Firm: **Ord & Lisle, Architects**. Nine people. Leith, Edinburgh. Founded 2014 by Tamsin Ord and Benedikt Lisle.
- Position: **"Architecture for a low sun."** At 56°N the December noon sun is about 10.6° up.
- Email `not-a-real-address@ord-lisle.example` (reserved domain, deliberately unbelievable). No phone number. Address: "Leith, Edinburgh" only.
- The footer's last paragraph says the site is a concept, everything on it is invented, and it was created by Rovain to showcase web design. Never remove it (user request, 2026-12-19).

### Facts used in copy (keep consistent; computed, not guessed)

| Item | Value |
|---|---|
| Dec 21 noon altitude, 56°N | 10.6° (90 − 56 − 23.44) |
| June noon altitude, 56°N | 57.4° |
| Skerrie House | Shetland, 60.2°N, in construction 2025, 96 m², long single storey, vertical charred larch, pale concrete base, single-slope dark roof, one three-pane window, larch ceiling; one-bed house for a weaver, loom at the window. Noon 6.4° at 12:03 on 21 Dec, day 5 h 46 m |
| Kettleness Ferry Shelter | Caithness coast, 58.5°N, 2023, 42 m², larch frame + lime render, glazed strip under the roof, open front, one long bench. Bench sun 2 h 50 m on 21 Dec. No compass bearing in copy |
| Annat Street Reading Room | Dundee, 56.5°N, 2024, 610 m², pale brick, dark steel sawtooth roof glazed on the north side of each tooth, oak tables. December noon 10.1°. Do not say the light is the same all day (December is dark by about 15:40) |
| Studio sun | direct sun 10:50–13:20 in December |

## 2. Copy voice

Plain, exact, a little dry. Every sentence names a physical thing: a window, an hour, a material, an angle. Banned: "crafting spaces", "timeless", "bespoke", lorem ipsum, emoji, testimonials, stats bands, card grids, glass/blur, gradient text, eyebrow kickers above headings, decorative section numbers (Method is numbered because the order is the method), Unicode-glyph icons.

## 3. Look

Copy must match the pictures in `assets/source/`; do not claim directions or materials they contradict.

Dark palette A: `--ground #12171B`, `--panel #232B31`, `--secondary #9DA9AE`, `--text #E9ECEA`, `--accent #F0A65A` (focus ring, link hover, loading line; 9.1:1 on ground, so it may also be text), `--rule #34404A`. Newsreader (display, headings), Hanken Grotesk (body, UI), IBM Plex Mono for measurements only (`.mono`, tabular numerals). Premium architectural portfolio; minimal navigation (wordmark + Work, Practice, Contact). No live sun readout.

## 4. Files

| File | Owner | Notes |
|---|---|---|
| `index.html` | structure + hooks (Opus); copy and layout polish (Sonnet) | |
| `style.css` | 1–6 foundations, 7 sequence, 8–11 page below (layout pass done, WORKLOG 14) | |
| `script.js` | Opus (player, scroll system). Change only with this contract in mind | |
| `assets/sequence/frame-0001…0145.webp` | 1284×724, 7.3 MB | desktop/landscape set (watermarks patched, WORKLOG 12) |
| `assets/sequence-mobile/` | 960×724 centre crop, 5.0 MB | narrow/portrait set |
| `assets/img/*.webp` | web copies of the PNG stills (house, house-end, kettleness, annat-street; two widths each) | made with FFmpeg from `assets/source/` |
| `assets/source/` | originals (PNG stills, `house.mp4`). **Never modify.** | |
| `tests/`, `playwright.config.ts` | Haiku only. `site.spec.ts` (104 tests, sections 5 and 6), `quality.spec.ts` (8: beat contrast 4.5:1 at six viewports, cold network, LCP) and `links.spec.ts` (15: link glide timing and landing, back/forward, wheel, reduced motion) and `touch.spec.ts` (10: phone swipes, 390x844, CDP touch) and `work-motion.spec.ts` (22: Work scroll animation). 159 tests, one worker, Chromium | |

Libraries from pinned jsDelivr URLs: `lenis@1.3.30` (css + js), `gsap@3.15.1` + ScrollTrigger. No three.js, no importmap, no new dependencies. `node_modules/` holds local reference copies only.

## 5. DOM hooks (keep these; Sonnet may restyle freely around them)

| Hook | What it is |
|---|---|
| `html[data-seq]` | `motion` (pinned sequence) or `static` (stills, no pin). Set by the inline head script before first paint, corrected by script.js; no attribute = no JS = static |
| `#site-header`, `[data-over="sequence|page"]` | fixed header; transparent over the picture, solid after (motion mode); always solid in static mode |
| `#sequence` (`.seq`) | the film section. `data-state="idle|loading|ready"` (frame loading), `data-canvas="off|on"` (canvas holds a drawn frame) |
| `#top` | anchor at the top of the sequence (wordmark link) |
| `#seq-stage` (`.seq__stage`) | sticky 100svh stage in motion mode |
| `#seq-media` (`.seq__media`) | picture box: full stage on wide screens, top box (`--seq-media-h`) on narrow/portrait; on portrait 78svh with a fade, text over its lower part |
| `#seq-poster` (`.seq__poster`) | `<img>` of frame 1 inside a `<picture>` (mobile source for the narrow query); LCP element and still 1 |
| `#seq-canvas` | the canvas, `aria-hidden` |
| `#seq-progress` | thin loading line (`--seq-loaded` 0..1) |
| `#seq-desc` | sr-only description; the section's `aria-describedby` |
| `[data-beat]` | the four text beats `intro`, `house`, `window`, `arrive`. `data-show="a b c d"`: fade in over progress a→b, fade out over c→d (`0 0` = visible from the start, `1 1` = stays) |
| `.seq__still[data-still]` | stills 2 and 3 (frames 100 and 145), shown only in static mode |
| `#work`, `#method`, `#practice`, `#contact` | sections, `tabindex="-1"` so header links can move focus |
| `[data-project]` | the three `<article>`s: `skerrie-house`, `kettleness`, `annat-street` |
| `#site-footer` | footer with the fiction and AI-image sentences |

Layout of the beats: on wide landscape the intro is a full-height flex column (H1 on one line in the sky above the roof, lede low over the grass); narrow landscape puts text under the picture; portrait has a large fading picture (68svh under 44rem tall) with text over its lower part and the intro H1 in the sky; `max-height: 32rem` landscape has smaller type and a stronger scrim. Text over the picture must stay at 4.5:1.

## 6. Player and scroll contract (script.js)

- **Config in one place**: `CONFIG` at the top of script.js (frame dirs and sizes per set, count, number padding, prefix/extension, focal point, load steps, concurrency, decode window, blending). `CONFIG.mobileQuery` = `(max-width: 47.99rem), (orientation: portrait)` must match the `<picture>` sources and the narrow layout queries in style.css.
- **One frame driver**: `new Lenis({ autoRaf:false })`; `lenis.on('scroll', ScrollTrigger.update)`; `gsap.ticker.add(tick)` where tick = `lenis.raf(time*1000)` then `player.update(st.progress)`; `gsap.ticker.lagSmoothing(0)`. Lenis is the only smoothing system: beats use `scrub: true` (no numeric scrub), never CSS `scroll-behavior: smooth`.
- **Pinning** is CSS `position: sticky` (`.seq` is `100svh + --seq-run`, 500svh by default, 350svh on narrow/portrait). On portrait the mobile crop pans to the loom (`CONFIG.sets.mobile.pan`). On coarse pointers Lenis runs `syncTouch`. ScrollTrigger only measures progress (`start: 'top top', end: 'bottom bottom'`). Do not add a second pinned section.
- **Step scrolling** (`createStepper`, all pointers): one wheel gesture or arrow/Page/Space key goes to the next rest point (start, each beat hold, end, Work top) via `lenis.scrollTo`; rest points come from `data-show`, rounded to whole frames; native scrolls settle on the nearest (fine pointers only); below Work scrolls normally. **Touch** (`touchGesture`, fed by Lenis `virtualScroll` touch events): the picture follows the finger (syncTouch); on release a swipe (28 px travel or 0.35 px/ms) lands on the next rest point in its direction from where the touch began (0.7 s), a shorter slower drag returns to the starting point; Lenis touch inertia is swallowed inside the sequence. Below Work touch scrolls freely, but a drag or fling that would end inside the sequence lands on the last beat point (or Work top for a small drag).
- **Loading**: the `<img>` poster paints frame 1 first. Frames are fetched as Blobs: every 8th first (high priority), then the decode window around the position, then every 4th, 2nd, 1st, nearest first, ahead weighted over behind. All compressed frames stay in memory (7.3 MB); only a window is decoded to `ImageBitmap` (12 ahead, 6 behind in the scroll direction, plus every 8th frame as fallback, about 35 bitmaps ≈ 130 MB desktop); evicted bitmaps are `close()`d. If the wanted frame is not decoded, the nearest decoded one is drawn; nothing ever blanks (canvas stays hidden until it holds a frame).
- **Drawing**: only when the quantised position changes (frame index × 12 blend levels) or a nearer frame finishes decoding. Neighbouring frames are cross-blended for in-between positions (checked by eye at 50%: no visible ghosting). No allocations or layout reads per frame.
- **Canvas**: cover fit with `CONFIG.focus` (object-position semantics, same as the poster's `object-position`). Backing store = min(css × DPR, source pixels in the crop), so never more than the 724 px source; the compositor upscales. Sized by a ResizeObserver that redraws in the same callback. svh units keep mobile URL-bar changes from resizing anything; `ScrollTrigger.config({ ignoreMobileResize: true })`.
- **Modes**: motion needs Lenis + gsap + ScrollTrigger + createImageBitmap and no reduced-motion preference. Reduced motion toggles live (`keepPlace` holds the reader's section across the switch; inside the sequence it maps to the nearest still, frames 1/100/145, and back); static mode destroys Lenis, triggers, bitmaps and fetches. If script.js never boots, the head script falls back to static after 8 s. Test hook: `window.__seqForceStatic(true|false)` runs the same path as a reduced-motion change. `window.__seq` exposes `{ player, lenis, st, config }` and `player.stats` for measurement.
- **Link scrolling**: one function `go(dest, { immediate })` in script.js. Every `a[href^="#"]` click and `popstate` goes through it: Lenis `scrollTo` with duration `clamp(0.6, 0.5 + 0.25 * distance / viewport height, 0.9)` s, ease-in-out, `force: true`; instant only for a hash on load, static mode (reduced motion), or zero distance; coarse pointers use `window.scrollTo({ behavior: 'smooth' })`. A wheel or key during a glide cancels it (`cancelGlide`); the stepper ignores `settle()` while a glide runs. `history.scrollRestoration` is `manual` while the page is shown.
- **Work scroll animation** (`workCtx`, a `gsap.context` made in `startMotion`, reverted in `stopMotion`; motion mode only): per project, the picture's frame (`.project__image`, `overflow:hidden`) is scrubbed by the scroll with a `clip-path` curtain (`inset(0 0 14% 0)` to `inset(0)`, figure top 92% to 50% of the viewport) and the `<img>` runs a parallax (`yPercent` -4 to 4 at constant `scale(1.1)`); the text parts (`.project__intro > *`, `.project__data > div`) are hidden from first paint by CSS keyed on `html[data-seq="motion"]` and revealed once by adding `.is-in` to the article (ScrollTrigger, `end: 'max'`), a 500 ms `--ease-out` transition with 45 ms stagger (`--i`). No second pin; Lenis is still the only smoother. Static and reduced-motion modes show everything untouched.
- **Navigation**: in-page links go through `lenis.scrollTo` (honours `scroll-padding-top`) and then move focus to the target (`tabindex="-1"`). Keyboard focus inside a faded beat scrolls to where that beat is fully shown.

## 7. How to run

- Serve: `python -m http.server 4173` in the project folder (or the `site` entry in `.claude/launch.json`), open http://localhost:4173. Playwright starts `python tests/serve.py 4173` instead: the stock server has a 5-connection backlog and refuses some of Chromium's parallel frame requests (net::ERR_CONNECTION_REFUSED), which looked like random test flakes (WORKLOG 27). If a stale server is already on 4173 the suite reuses it, so stop stale ones first.
- Measure in a visible Browser pane only: a hidden pane throttles rAF to 30 fps with 400+ ms stalls.

## 8. Open questions

1. User review of the Sonnet copy and layout pass (WORKLOG 14).
2. LCP is the intro H1 (`#seq-title`) on fast loads, not the poster; `quality.spec.ts` accepts either and asserts under 2500 ms on localhost.
3. Font fallback metric overrides are estimates; measure.
4. Cold-network loading is tested with 150 ms per frame only; real throttled networks and real phones are untested.
