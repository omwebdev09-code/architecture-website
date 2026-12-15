# WORKLOG

Latest entry first. Every agent appends an entry when it finishes: who, what changed, why, decisions made and rejected, test status.

## Entry 5: Decision, move toward Blender-rendered frames (Claude, orchestrator), 2026-12-15

**Context**
The user asked how to turn the live three.js card model into something photographic. Options discussed: (1) richer live three.js materials, (2) pre-rendered frame sequence, (3) glTF model plus HDRI. AI video (Higgsfield or free alternatives) was considered and a prompt pack was written, but the user then chose to build the scenes in Blender instead, together with Claude, in a later session. No Blender work has started.

**Plan for the Blender session**
1. Install Blender (free, blender.org). Neither Blender nor ffmpeg is currently installed on this machine (checked 2026-12-15). Ask the user before any download or install, naming file, source and size. ffmpeg is only needed for a video route; Blender can write image frames directly.
2. Test render to confirm Blender runs from the command line on this machine.
3. Write the scene as Blender Python (bpy) scripts kept in the project (suggest `blender/`): Skerrie House (gabled rough-stone bar plus zinc lean-to, deep-set windows, larger south-gable window), stepped grass terraces, drystone wall, ground and sky. Match the dimensions of the three.js model (16 x 6 m bar, 600 mm walls, 5.6 m ridge). Use free PBR textures only with the user's OK per download (for example CC0 sources).
4. Sun from the same solar formula as the site (lat 55.95 deg, declination -23.44 deg, 08:42 to 15:40, readout values must agree). Camera path follows the p table in claude.md: dawn wide aerial, orbit about 35 deg, push-in to eye level with the section cut, dusk pull-back with warm windows.
5. Render a small test sequence, then the full set (about 150 to 300 frames), convert to WebP with desktop and smaller mobile sets in `frames/`.
6. Wire into the site: canvas draws the frame for scroll position using the same Lenis scroll and spring. Keep the existing three.js scene as the fallback if frames fail, and keep the reduced-motion stills and pose buttons. The user must approve adding the `frames/` folder (it goes beyond the three root files).
7. Haiku tests, Opus reviews, log everything here.

**Decisions and open points**
- The Higgsfield CLI v1.2.2 is installed globally, but sign-in timed out and the companion skills were not installed. It is no longer on the critical path.
- Keeping the live section cut is easy in Blender (a boolean or cutaway render).
- Scripted modelling will look clean and architectural, not weathered. Texture realism depends on PBR textures.
- Rendering time depends on the user's GPU.
- Photos remain out of scope: the user chose no photographs.

**Test status**
Not applicable, planning only. Haiku 5.5's Playwright run of the current build was still in progress when this was written.

---

## Entry 4: Phase 3b WorkTrack and cool palette (Sonnet 5.5), 2026-12-15

**What changed**
- `script.js` section 8: `WorkTrack` implemented (see claude.md section 11). Palette colours in SunScene updated (paper, ink, graphite, card, stone, zinc, hemisphere sky/ground cool-shifted).
- `style.css`: tokens moved to a cool mineral palette; dusk caption rule now keys on `data-sky="dusk"`; added `.sun-study[data-state="reduced"]:not([data-scene="ready"]) .sun-canvas { opacity: 0 }`.
- `index.html`: theme-color and every hardcoded SVG stroke/fill (poster + three drawings) remapped.
- `claude.md`: token table, contrast numbers, file map, new section 11.

**Palette** (old to new): paper #EEEBE4 to #E3E6E4; paper-2 #E4E0D6 to #D4D9D6; ink #1B1C1E to #14181B; graphite #56574F to #475052; rule #CBC5B9 to #B4BCB9; card #F2EFE9 to #F3F4F2; sun and shadow unchanged. Contrast: ink/paper 14.2, graphite/paper 6.58, graphite/paper-2 5.79, paper/shadow 7.54, sun/paper 3.93 (non-text only).

**Decisions**
- Plain matchMedia, not gsap.matchMedia or ScrollTrigger: CSS sticky pins, progress is arithmetic on `Scroll.scroll`, so nothing can smooth twice.
- Rejected: dimming inactive panels (unchanged from Entry 2).

**Test status**
`node --check` passes. Browser at 1440x900: no console messages; `--work-distance` 2189px; stepping scroll moved `--work-x` 0 to -2189px, active went skerrie, kettleness, annat; index click centred Kettleness and focused it; synthetic focusin on an off-screen panel scrolled it in. Canvas clear colour matches the page ground. At 390x844: native snap row, no transform, no `--work-*` vars, no horizontal page overflow, index click slides the row. Browser pane was throttled so animation timing was not judged. Real keyboard Tab and reduced-motion emulation not tested.

---

## Entry 3: Phase 2a script.js engine (Opus 5.5), 2026-12-15

**What changed**
- `script.js` only. Implemented Env, Solar, Spring, Scroll, SunScene, Captions, Readout, Poses and Boot. The WorkTrack stub comment (section 8) is untouched. Boot calls `WorkTrack.init()` if a `WorkTrack` object is declared in section 8, above Boot. Exports: `$, $$, Env, Solar, Spring, Scroll, SunScene`.
- Scroll: Lenis runs only when Lenis, gsap and ScrollTrigger are all present (`html[data-scroll="smooth"]`); otherwise native scroll with one rAF loop (`data-scroll="native"`). One ticker frame does `lenis.raf`, then reads `Math.round(lenis.scroll)` into p, then the spring, captions, readout and render. Study geometry is cached by a ResizeObserver. Header links (and the wordmark to `#top`) use `lenis.scrollTo`, respect `scroll-padding-top`, then move focus to the target.
- SunScene: three@0.169 by dynamic import. Skerrie House is extruded with real openings: a 16 x 6 m stone bar with 600 mm walls, 5.6 m ridge, chimney and wall plates, plus a zinc lean-to with standing seams. Interior has a partition, table, loom block and bed. The plinth is 4 contour layers, and the drystone wall is an InstancedMesh (about 600 blocks plus cope stones). Edges are graphite EdgesGeometry. Section uses a clipping plane with BackSide ink poché. The camera follows a CatmullRom path keyed to the p table. Dusk lerps the clear colour and turns on warm window panes. The model is set right of the hero on wide screens (camera filmOffset).
- Performance: shadows update only when the sun or the cut moves. Rendering runs only when p moved or the frame was invalidated, and only while the study is in view. DPR is capped and an adaptive governor ignores throttled frames. Context loss is handled; teardown disposes geometries, materials and the renderer.
- New hooks: `#sun-study[data-scene="loading|ready|failed"]` and `[data-sky="day|dusk"]` (dusk when p > 0.86).

**Decisions**
- Lighting uses a minimum sun altitude of 4° so dawn is legible. Readout and solar maths stay exact (08:42 reads SUN 0.0°, 12:11 reads 10.6°).
- No shadow-catching paper plane: at a 4° sun the house shadow ran far off the plinth as a ghost silhouette. Plinth layers do not cast shadows for the same reason.
- Section cut at x = -1.0 m (through the lean-to loom window, the table side). The cut sweeps in over p 0.50–0.62, holds, then closes over p 0.78–0.88 so dusk shows the whole house lit.
- Captions follow raw scroll p (they move with the document); the 3D scene and readout follow the spring. Captions crossfade in loading/live, also on native scroll. In fallback/reduced the inline styles are cleared and the hero stays put.
- Rejected: GSAP for captions (direct opacity writes with change checks are fewer moving parts).

**Test status**
- `node --check script.js` passes. Checked in the browser at http://localhost:4173 (1024x768): the scene goes live with zero console messages. Screenshots at p 0, 0.11, 0.33, 0.66, 0.70 and 0.97 show the model, section poché and dusk. Readout tracks correctly (11:00 at 9.2°, 12:13 at 10.6°, 15:24 at 0.7°).
- Forced `SunScene.fail()` gives state=fallback, empty poster status, poses hidden and caption styles cleared. Header `#contact` lands 80 px down with focus moved; the wordmark returns to 0.
- CPU+GPU cost is about 4.8 ms per render at 1267x960 with shadows. Real fps was not measurable because the browser pane was hidden and rAF was throttled.
- Not tested: real reduced-motion toggling (no emulation available), mobile, and the 8 s timeout. Haiku should cover these.

---

## Entry 2: Phase 3 styling and drawings (Sonnet 5.5) , 2026-12-15

**What changed**
- `style.css` sections 7-11 written: sun study (700svh section, sticky 100svh stage with `overflow: clip`, poster + canvas stack, canvas opacity fade on `data-state="live"`, hero bottom-left, captions stacked in one grid cell, pose buttons only in `reduced`), Work (native scroll-snap row by default; pinned desktop scrub gated on `(min-width:64rem) and (pointer:fine) and (prefers-reduced-motion:no-preference)`), Method/Practice/Contact/Footer, states, reduced motion.
- `index.html`: poster and the three project drawings are real inline SVG (hairline ink, ink poche, sun lines in `--sun`, computed sun angles). IDs, data attributes and copy untouched. Removed the SVG placeholder comments.

**Decisions**
- Static layout (fallback, reduced, `scripting: none`) is one rule set emitted under three scopes, so a reduced-motion visitor never sees the 700svh layout before JS sets the state (no CLS).
- Desktop scrub opt-out: add `.work--native` to `#work` when GSAP/Lenis are missing; the row then works as on mobile.
- Captions share one grid cell (no height change). Dusk caption turns `--paper` only in `live` (it sits on the `--shadow` sky).
- Poster house is shifted right so the hero H1 never sits on the ink wall; on phones the poster box is widened and slid so the house is centred and lifted to 62% of the stage height.
- Kettleness: the clerestory is drawn as a low strip at the top of the south wall so a 5 degree ray can honestly reach the bench-back; Skerrie lean-to is drawn "beyond" the cut so the 6.4 degree ray reaches the loom.
- Rejected: pin via GSAP only (CSS sticky per contract); dimming inactive panels (is-active only draws the sun hairline under the name).

**Test status**
Browser-checked on a local server at 1440x900, 390x844 and 320x640: no horizontal overflow, no console errors, mobile row snaps, desktop pin works when `--work-distance` and `--work-x` are set by hand (script not yet driving them), static reduced layout checked by forcing `data-state="reduced"`. 3D canvas, caption fades and scrub not tested here.

---

## Entry 1: Phase 1 foundations (Opus 5.5)

**What changed**
- Removed the empty misnamed `script,js`; created `script.js` with a header, the full DOM-hook list and stubs for 10 modules (Env, Solar, Spring, Scroll, SunScene, Captions, Readout, WorkTrack, Poses, Boot). Boot only sets `data-state="reduced"` under reduced motion.
- Wrote `index.html` complete with final copy: head (viewport-fit=cover, theme-color, Google Fonts, lenis.css, three@0.169.0 importmap), skip link, header with readout, sun study (poster SVG placeholder, canvas, hero, sr-only description, four captions, reduced-motion pose buttons), Work (index + three project panels with SVG placeholders, five-row `<dl>`, ASSET comments), Method, Practice, Contact, Footer; pinned CDN scripts then the module.
- Wrote `style.css` sections 1–6: fallback @font-face, tokens, reset/base (selection, focus ring, scrollbars, skip link, hover gated to fine pointers), 12-col grid, typography, header and readout. Sections 7–11 are empty with written contracts.
- Wrote `claude.md` (the contract for later phases) and this file.

**Why**
Later phases only know what is written down. Copy and structure are fixed now so CSS, SVG and JS can be built against stable hooks.

**Decisions made**
- three.js from a pinned CDN through an importmap and dynamic `import()`. Rejected: raw WebGL (far more code for shadows, clipping and edges, no gain in weight that matters once cached).
- Native scroll kept for most of the page. Rejected: full scroll hijack. Lenis is scoped to the sun study and the Work track; Method/Practice/Contact/Footer carry `data-lenis-prevent-wheel`.
- GSAP for DOM motion only; the 3D scene follows its own critically damped spring so it never fights a tween.
- No testimonials, no stats band, no awards: nothing to back them, and they read as filler even in fiction.
- Three projects, not five: each gets a full panel with a drawing, data and a sun fact instead of five thin ones.
- Readout fixed at 35ch (17ch below 800px), hidden below 600px for room. Open question in claude.md.
- Sun facts computed, not guessed (table in claude.md section 1). The 56°N scene vs Skerrie's 60.2°N is reconciled in the dusk caption.
- Method keeps numbers 1–4 as an `<ol>` because the order is the content.

**Test status**
Not yet tested in a browser. Static check only: HTML parsed well-formed and every id listed in claude.md exists (see report).
