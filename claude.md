# Ord & Lisle, Architects: build notes for every agent

Read this whole file before touching anything. Then read the latest entries in `WORKLOG.md`.

**Every agent must append an entry to `WORKLOG.md` when it finishes (latest entry first):** who (model + phase), what changed (files), why, decisions made and rejected, test status. No entry, not done.

---

## 1. Purpose and the fiction rule

A one-page static website for a fictional architecture practice. Its job is to let a visitor browse three projects and judge the practice's taste and capability.

**Everything is invented**: the firm, its two founders, the nine staff, the three projects, the drawings. The user explicitly granted fictional freedom, which supersedes PRODUCT.md's "never invent firm facts / do not fabricate". The footer states plainly that the practice is fictional; that sentence must never be removed. Even inside the fiction: no invented testimonials, awards, press, client quotes or stats bands.

- Firm: **Ord & Lisle, Architects**. Nine people. Leith, Edinburgh. Founded 2014 by Tamsin Ord and Benedikt Lisle.
- Position: **"Architecture for a low sun."** At 56°N the December noon sun is about 10.6° up. Every building starts with a sun study and one section drawing.
- Email `studio@ord-lisle.example` (reserved .example domain, never a real one). Address: "Leith, Edinburgh" only.

### Facts already used in copy (keep consistent; all computed, not guessed)

| Item | Value | Note |
|---|---|---|
| Studio latitude | 56.0°N (scene uses 55.95°) | Leith |
| Dec 21 noon altitude, 56°N | 10.6° | 90 − 56 − 23.44 |
| Dec 21 solar noon, Leith | 12:11 GMT | lon −3.2°, equation of time ≈ +1.7 min |
| Readout default | `21 DEC · 56.0°N · 11:42 · SUN 10.4°` | 11:42 gives ≈10.3–10.4° |
| Sunrise / sunset, Leith, Dec 21 | 08:42 / 15:40, bearings 135° / 225° | sun-study time range |
| June noon altitude, 56°N | 57.4° | Method step 2 |
| Skerrie House | Shetland, 60.2°N, in construction 2025, 96 m², stone + zinc + larch lining, weaver's one-bed house. Noon 6.4° at 12:03, day 5 h 46 m | 1 h 12 m shorter day than Leith |
| Kettleness Ferry Shelter | Caithness coast, 58.5°N, 2023, 42 m², larch frame + lime render. Clerestory aimed at bearing 205°, 14:00 sun 5° up. Bench sun 2 h 50 m on Dec 21 | |
| Annat Street Reading Room | Dundee, 56.5°N, 2024, 610 m², brick + steel sawtooth roof + oak. December noon 10.1°; north light only on tables | library extension |
| Studio sun | direct sun 10:50–13:20 in December | Practice paragraph |

---

## 2. File map

| File | Owner | State |
|---|---|---|
| `index.html` | Opus (copy, structure) | complete, final copy. SVG placeholders marked `<!-- SVG: ... (Sonnet phase) -->` |
| `style.css` | Opus foundations (sections 1–6); Sonnet sections 7–11 | complete |
| `script.js` | Opus (3D engine, Spring, Solar, Scroll driver); Sonnet (Captions, Readout, WorkTrack, Poses) | stubs + hook list |
| `claude.md` | everyone may append; do not delete contracts without noting it in WORKLOG | this file |
| `WORKLOG.md` | everyone appends, newest first | |
| `PRODUCT.md` | read-only context (partly superseded, see section 1) | |
| `playwright.config.ts`, `tests/` | Haiku (tests). Others: do not touch | `tests/` does not exist yet |
| `package.json` | devDeps: @playwright/test; gsap and lenis are installed locally only as reference, the page loads them from CDN | |

### DOM hooks (index.html)

| Hook | What it is |
|---|---|
| `#site-header` | fixed 64px header (+ safe-area-inset-top) |
| `#readout` | live readout `<p aria-live="off">` |
| `[data-readout-site]` | wrapper for date + lat (hidden below 800px; whole readout hidden below 600px) |
| `[data-readout-date]`, `[data-readout-lat]`, `[data-readout-time]`, `[data-readout-alt]` | readout fields; write textContent only when the string changes |
| `#main` | `<main tabindex="-1">`, skip-link target |
| `#top` | anchor at the top of the sun study (wordmark link) |
| `#sun-study` | tall section. `data-state="loading|live|fallback|reduced"` (starts `loading`) |
| `#sun-stage` | sticky 100svh stage |
| `#sun-figure` | stacking box for poster + canvas |
| `#sun-poster` | inline SVG poster, `viewBox="0 0 1600 900"`, `preserveAspectRatio="xMidYMid slice"` |
| `[data-poster-status]` | `<text>` "Loading model" in the poster; hide on `live`, replace with nothing on `fallback` |
| `#sun-canvas` | WebGL canvas, `aria-hidden="true"` |
| `#hero`, `#hero-title` | hero block and H1 |
| `#sun-study-desc` | sr-only sentence; section `aria-describedby` points to it |
| `#sun-captions` > `[data-caption]` | `dawn`, `noon`, `section`, `dusk`; each has `data-p-from` / `data-p-to` |
| `#sun-poses` > `[data-pose]` | reduced motion only; `0900`, `1100`, `section`, `1500`; `aria-pressed`; group `[hidden]` by default |
| `#work`, `#work-title` | Work section |
| `[data-project-link]` | project index anchors (value = project id) |
| `#work-pin` | sticky frame for the desktop track |
| `#work-track` | flex row of panels |
| `[data-project]` | `<article>`s with ids `skerrie-house`, `kettleness`, `annat-street` |
| `.project__drawing` | figure holding the 4:5 SVG slot and the `<!-- ASSET: project photo, 4:5, 1600px -->` comment |
| `.project__data` | `<dl>` with five rows: Place, Year, Area, Materials, Sun |
| `#method`, `#practice`, `#contact` | native-scroll sections, carry `data-lenis-prevent-wheel` |
| `.margin-note` | mono margin note in each method step |
| `#site-footer` | footer, carries `data-lenis-prevent-wheel` |

Script order at the end of body: lenis.min.js, gsap.min.js, ScrollTrigger.min.js (all `defer`), then `<script type="module" src="script.js">`. Deferred classic scripts and module scripts run in document order, so the globals exist when script.js runs, unless the CDN failed: always check `window.Lenis`, `window.gsap`, `window.ScrollTrigger` and degrade to native scroll.

---

## 3. Tokens

| Token | Value | Use |
|---|---|---|
| `--paper` | `#E3E6E4` | page ground, theme-color |
| `--paper-2` | `#D4D9D6` | drawing slot ground, scrollbar track |
| `--ink` | `#14181B` | text, section poché in 3D |
| `--graphite` | `#475052` | secondary text, edge lines, labels |
| `--rule` | `#B4BCB9` | hairlines, underline colour at rest |
| `--sun` | `#B5541C` | **only accent**: sun lines, readout dot, focus ring, link hover |
| `--shadow` | `#3A4756` | 3D shadow tint and dusk sky only, never UI |
| `--card` | `#F3F4F2` | 3D card material, poster model fill |
| `--ease-out` | `cubic-bezier(0.23,1,0.32,1)` | entrances, hovers |
| `--ease-in-out` | `cubic-bezier(0.77,0,0.175,1)` | on-screen moves |
| `--dur-fast` / `--dur-base` / `--dur-canvas-fade` | 160 / 240 / 400 ms | |

Spacing scale: 4, 8, 12, 16, 24, 32, 48, 72, 112, 160 (`--s-*`). Grid: 12 columns, max 1440px, margins `clamp(20px,4vw,64px)`, gutter 24px (`.grid`).

Palette changed 2026-12-15 from warm cream (#EEEBE4) to a cool mineral ground (tracing paper / lime-wash grey); the old cream was flagged as a stock default. Contrast (measured): `--ink` on `--paper` 14.2:1; `--graphite` on `--paper` 6.6:1, on `--paper-2` 5.8:1 (body-safe); `--paper` on `--shadow` (dusk caption) 7.5:1. `--sun` on `--paper` is **3.93:1**, under AA for text: use it for lines, the readout dot, the focus ring (non-text, needs 3:1) and the link-hover underline. Never set text in `--sun`.

## 4. Type stack

- **Newsreader** (variable, opsz 6–72, wght 300–600): display, h2, h3, wordmark. `font-optical-sizing:auto`.
- **Hanken Grotesk** (wght 400–700): body and UI.
- **IBM Plex Mono** (400, 500): measurements only (sun angle, time, m², coordinates, scales) with `font-variant-numeric: tabular-nums`. Never as "technical" decoration.
- Scale: display `clamp(3.25rem,8.5vw,6rem)`, tracking −0.025em, `text-wrap:balance`; h2 `clamp(2.25rem,4.2vw,3.5rem)`; body 1.0625rem/1.55 at 66ch; mono 0.8125rem.
- Fallback `@font-face` blocks (Georgia, Arial, Courier New) carry size-adjust / ascent / descent overrides. **The values are first-pass estimates**; verify the swap with the fix-layout-shift skill and tune.

---

## 5. Scroll tech contract

Lenis 1.3.30 applies ONLY on the sun study and the Work track; Method / Practice / Contact / Footer carry `data-lenis-prevent-wheel` so they scroll natively. GSAP 3.15.1 + ScrollTrigger handle DOM motion only (Work track scrub, caption crossfades, hero exit); the 3D scene uses its own critically damped spring (damping ratio 1.0) on `p` and never uses GSAP.

ONE frame driver: `new Lenis({ autoRaf:false })`; `gsap.ticker.add(t => lenis.raf(t * 1000))`; `lenis.on('scroll', ScrollTrigger.update)`; `gsap.ticker.lagSmoothing(0)`; the 3D render runs from that same ticker AFTER `lenis.raf`. `lenis.css` is linked in the head; do not override html/body height.

Pinning is CSS `position: sticky` with `overflow: clip` (never `hidden`) on ancestors. No layout reads in scroll callbacks: cache section tops/heights and track width with ResizeObserver; derive pinned positions from `Math.round(lenis.scroll)`.

Libraries load from pinned jsDelivr URLs: three@0.169.0 via the importmap (`three`, `three/addons/`) and dynamic `import()` only, so a CDN failure never breaks the page; `lenis@1.3.30` css + js; `gsap@3.15.1` + ScrollTrigger. Do not float versions.

Caveat to verify in phase 2: `data-lenis-prevent-wheel` makes Lenis ignore wheel events inside those sections; the browser scrolls the window natively and Lenis resyncs from the native scroll event. Check that crossing the Work/Method boundary in both directions has no jump, and that `lenis.scrollTo('#contact')` from the header still works.

### Sun-study progress `p` (0..1 across the pinned section)

| p | Sun / time | Camera | DOM |
|---|---|---|---|
| 0.00–0.15 | dawn, 08:42 onward, sun just up at 135° | wide three-quarter aerial | hero text fully gone by 0.08; `dawn` caption 0.08–0.15 |
| 0.15–0.50 | sun climbs through 12:11 (10.6°) | orbits about 35° on a CatmullRom path | `noon` caption |
| 0.50–0.78 | afternoon | clipping plane sweeps the house; cut filled with BackSide MeshBasicMaterial in `--ink` (poché); push to eye level | `section` caption |
| 0.78–1.00 | dusk to 15:40, sun sets at 225° | pull back | clear colour lerps to `--shadow`; windows emissive warm; `dusk` caption |

Sun time is linear in p: 08:42 → 15:40. Position from standard solar formulas, lat 55.95°, declination −23.44°, hour angle from 12:11 local solar noon. (Open question 1: Skerrie is at 60.2°N; the copy handles this honestly by saying the model is lit for 56°N and the real site's day is 1 h 12 m shorter. Do not change the latitude without changing the dusk caption.)

### Spring (3D only)

Critically damped: damping ratio ζ = 1.0, response 0.45 s, mass 1. ω = 2π / 0.45 ≈ 13.96; k = ω² ≈ 195; c = 2ω ≈ 27.9. Integrate semi-implicit Euler (`v += (k*(target − x) − c*v) * dt; x += v * dt`), dt clamped to 1/30. Settled when |target − x| < 1e-4 and |v| < 1e-4; stop rendering while settled.

### 3D scene (phase 2, Opus)

Skerrie House as a procedural white card model: MeshStandardMaterial `#F3F4F2`, graphite EdgesGeometry lines; long gabled stone bar + lower zinc lean-to on the south side; plinth with stepped contours; drystone wall via InstancedMesh boxes; one DirectionalLight with PCFSoft shadows (2048 desktop, 1024 mobile) + HemisphereLight fill; shadow tint toward `--shadow`.

### Perf budgets

- DPR cap `min(devicePixelRatio, 1.75)`, 1.5 on coarse pointers.
- Adaptive governor: if the median frame time over 30 frames exceeds 20 ms, step DPR down by 0.25 (floor 1.0), then drop the shadow map one size.
- Render only while `#sun-study` intersects the viewport (IntersectionObserver) and the spring is not settled.
- three.js loaded only after first paint; poster is LCP. Target CLS 0 (poster reserves the stage, readout fixed width, tabular numerals).
- JS main-thread work in scroll callbacks: no layout reads, no allocations per frame.

### Reduced motion and fallback contract

- `prefers-reduced-motion: reduce`: Lenis `respectReducedMotion` default on; `#sun-study[data-state="reduced"]`; sticky off; one still frame; `#sun-poses` unhidden with buttons 09:00, 11:00, Section, 15:00 (11:00 pressed by default); captions shown as a static list; no Work-track scrub (scroll-snap row at all widths).
- Poster SVG paints first; canvas fades in over 400 ms after its first rendered frame (`data-state="live"`).
- No WebGL, `import()` failure, or 8 s timeout: `data-state="fallback"`; poster + static caption list remain; poster status text is removed.
- Lenis/GSAP missing: native scroll, captions static, Work track uses scroll-snap row.

---

## 6. Copy voice

Plain, exact, a little dry. Every sentence names a physical thing: a window, an hour, a material, an angle. Numbers are real computations (see the facts table).

Banned: "crafting spaces", "timeless", "bespoke", lorem ipsum, emoji, invented testimonials, stats band, card grids, glass/blur, gradient text, eyebrow kickers above headings, decorative section numbers (the Method list is numbered because the order is the method). No icons from Unicode glyphs. No new claims (awards, press, clients) without the user asking.

Visual world: a white card study model under low sun on a drawing-paper ground. Light theme. One accent (`--sun`).

---

## 7. Who owns what

| Phase | Agent | Scope |
|---|---|---|
| 1 | Opus 5.5 | foundations: copy, index.html, style.css 1–6, script.js stubs, claude.md, WORKLOG.md (done) |
| 2a | Opus | script.js: Env, Solar, Spring, Scroll driver, SunScene (3D engine) |
| 2b | Sonnet | style.css 7–11; the four SVG drawings (poster + three projects); Captions, Readout, WorkTrack, Poses modules in script.js |
| 3 | Haiku | Playwright tests in `tests/` (hooks exist, no console errors, fallback with three blocked, reduced motion, CLS, mobile scroll-snap) |
| 4 | Opus | review against this file |

## 8. How to run

- Serve: `python -m http.server 4173` in the project folder, open http://localhost:4173.
- Tests: `npx playwright test` (set `baseURL: 'http://localhost:4173'` and a `webServer` entry in playwright.config.ts during the Haiku phase; only Haiku edits that file).

## 9. Skills to consult

In `.agents/skills/`: `apple-design` (springs, reduced motion, type), `choreograph` (caption and hero-exit sequencing), `mobile-native` (svh, safe areas, hover gating, scroll-snap row), `fix-layout-shift` (font fallback metrics, poster reservation), `gsap-scrolltrigger`, `gsap-performance`, `animation-performance`, `interrupt-ui`, `review-animations`. Impeccable craft floor: `C:/Users/aarti/.claude/plugins/cache/impeccable/impeccable/4.13.16/skills/impeccable/reference/craft-floor.md`.

## 10. Open questions

1. Latitude: the plan fixes the scene at 55.95° (Leith sun, 08:42–15:40) while Skerrie House is at 60.2°N. Copy currently reconciles it (dusk caption). Confirm with the user or keep.
2. Readout outside the sun study: freeze on the last study value, or show today's live Leith sun? Default proposal: freeze at the dusk value once past the study.
3. Header below 600px hides the readout entirely (no room beside the wordmark and three links at 375px). Alternative: move it into the stage corner. Sonnet may propose.
4. Font fallback metric overrides are estimates; measure.
5. No real photos exist; `<!-- ASSET -->` comments mark the 4:5 slots.

## 11. WorkTrack notes (Sonnet, 2026-12-15)

- `WorkTrack` (script.js section 8) is an object declared above Boot. Desktop mode = media query `(min-width:64rem) and (pointer:fine) and (prefers-reduced-motion:no-preference)` AND `Scroll.smooth` AND no `.work--native`; switches live. Otherwise the row is native scroll-snap, untouched (no transform, `--work-*` vars removed). `.work--native` is added to `#work` when Lenis/GSAP/ScrollTrigger are missing.
- No ScrollTrigger and no second frame driver: it subscribes with `Scroll.onFrame`, reads `Scroll.scroll` (already `Math.round(lenis.scroll)`), and writes `--work-x` on `#work-track` only when the rounded px changes. Distance `d = track.offsetWidth - pin.clientWidth` is measured in a ResizeObserver (work, pin, track), written as `--work-distance` on `#work`. Pin start = `work.bottom - pin.clientHeight - d` (the pin is the last in-flow child before the `::after` runway).
- Active panel = panel centre nearest the pin centre (desktop) or IntersectionObserver at 60% (native row). Sets `.project.is-active` and `aria-current="true"` on the matching `[data-project-link]`.
- Index links: desktop `lenis.scrollTo(y)` centring the panel, then focus the article; native row scrolls the page to the row and the row sideways. Keyboard focus inside an off-screen panel scrolls it into view (desktop). A `#project` hash on load is honoured on desktop.

## 12. Next phase: Blender-rendered frames (decided 2026-12-15, not started)

The user wants the sun study to look photographic and chose to build the scenes in Blender together with Claude in a later session. Full plan and rationale: WORKLOG.md Entry 5.

Summary for a future chat:
- Blender and ffmpeg are not installed yet. Ask before any download or install.
- Build Skerrie House as bpy scripts (suggest a `blender/` folder), match the three.js model's dimensions, use the same solar formula and camera story as the p table.
- Render 150 to 300 frames to WebP in `frames/` (needs user approval, since the site is otherwise three root files), scrubbed on a canvas by the same Lenis scroll plus spring.
- Keep the existing three.js scene as fallback, keep reduced-motion stills and pose buttons, keep the readout in sync with the real sun maths.
- No photographs (user decision). No AI video route unless the user changes their mind; a Higgsfield prompt pack exists in the chat history only.
