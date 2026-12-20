# WORKLOG

Full archive, newest entry on top, never delete history. New entries: `## YYYY-MM-DD — Title` then Status/Live, Changed, Files, Next (max 6 lines). Keep live state and next steps in the first 30 lines. Read only the top 30 lines. Entries below this line from before 2026-12-20 are in the older long format.

## 2026-12-20 — Current state and worklog format
- Status/Live: https://ord-lisle.omwebdev09.workers.dev (Worker `ord-lisle`, version 96c9a38c); GitHub `main` 7865b99; 159 of 159 tests pass; only `HANDOFF.md` (stale) is untracked.
- Changed: worklog rules set (short entries, status in the first 30 lines); the site has touch step scrolling, the Work scroll animation and the concept footer.
- Files: WORKLOG.md, claude.md
- Next: ask before acting on these: delete stray Worker `deploy`; find who deployed to `ord-lisle` at 02:18 on 2026-12-18; check glides in Edge and on real phones (swipe thresholds, animation feel); watermark and Kling terms; drop or refresh HANDOFF.md.

---

## Entry 28: CLAUDE.md compressed to 1,420 characters (Claude Sonnet 5.5), 2026-12-20

**What changed** (user request: under 1,500 characters, save tokens every session)
- `claude.md` (CLAUDE.md): rewritten to stack, dev/test/deploy commands, key paths and the never-do list, plus a permanent rule: stay under 1,500 characters, never add status, logs or sections, move old detail out when editing. It no longer tells agents to read WORKLOG.md at startup (write-only).
- `docs/CONTRACTS.md` (new): the whole old CLAUDE.md, verbatim (fiction rule, copy facts, look, files, DOM hooks, player/scroll/touch/Work-animation contract, how to run, open questions). Read it before touching `script.js`, layout or copy. Not uploaded to the site.
- `~/.claude/CLAUDE.md` (global): added the same 1,500-character rule.
- No site file changed; no deploy needed.

**Decision**: kept the "never" guardrails and commands in the short file, moved everything descriptive out; rejected deleting the old text (it stays in `docs/` and git).

---

## Entry 27: Test server flake fixed (Claude Sonnet 5.5), 2026-12-20

**Cause found**: the intermittent `net::ERR_CONNECTION_REFUSED` failures (a failed frame fetch, a boot timeout, a console error in `links.spec.ts` "wheel during a link glide", `touch.spec.ts` g) came from the test server, not the site. `python -m http.server` listens with a backlog of 5; Chromium opens many connections at once while the 145 frames load and the overflow is refused. A 12-load script reproduced one refused frame in 12 loads on the stock server and 0 in 12 on the new one.

**What changed**
- `tests/serve.py` (new): `ThreadingHTTPServer` with `request_queue_size = 256`, serves the project folder.
- `playwright.config.ts`: `webServer.command` is `python tests/serve.py 4173`.
- `claude.md` section 7: why, and to stop stale servers on 4173 (the suite reuses one if present).
- No site file changed.

**Test status**: full suite 159 of 159 passed in one run (10.2 min, one worker, Chromium) on the new server, the first clean run since the Work animation. Before the fix, the same code failed 1 to 3 tests per run on connection refusals.

**Pushed and deployed** at the user's instruction. No site file changed, so the Worker content is the same as Entry 26; see the deploy line below if the version changed.

---

## Entry 26: Scroll animation for the three buildings (Claude Sonnet 5.5 code; Haiku 5.5 tests), 2026-12-20

**What changed**
- `script.js`: `workCtx` (a `gsap.context`) in `startMotion`, reverted in `stopMotion`. Per project: a scrubbed `clip-path` curtain on the picture frame (`inset(0 0 14% 0)` to `inset(0)`, figure top 92% to 50% of the viewport), a scrubbed parallax on the `<img>` (`yPercent` -4 to 4, constant `scale(1.1)`), and a one-time reveal of the text parts (class `.is-in` on the article via a ScrollTrigger with `end: 'max'`, so a reload far down the page still reveals). Lenis stays the only smoother; no new pin; nothing runs in static or reduced-motion mode.
- `style.css` section 8: frame `overflow:hidden` in motion mode; text hidden from first paint by CSS keyed on `html[data-seq="motion"]`; 500 ms `--ease-out` transition with 45 ms stagger (`--i`, set by script.js). Transitions, not keyframes, so fast scrolling back and forth retargets instead of restarting.
- `tests/work-motion.spec.ts` (new, Haiku): 22 tests (initial hidden state, per-article reveal, stagger, curtain values and reversal, parallax, picture always covers its frame, reload at the bottom, static and reduced motion, 390x844 touch, no JS). 22 of 22 passed standalone.
- `tests/site.spec.ts`: the horizontal-overflow check ignores `.project__image` descendants (the scaled parallax picture is clipped by its overflow:hidden frame; `scrollWidth` is still asserted).
- `claude.md`: Work animation contract and test row.

**Decisions**: hidden state keyed on `data-seq` instead of an attribute added later (the first version flashed visible and faded out on load, found by Haiku). Rejected: a time-based picture reveal (scrub ties it to the scroll and Lenis), a pinned or horizontal Work track (CLAUDE.md forbids a second pin).

**Test status**: full run 156 of 159 passed (159 = 137 + 22 new). The 3 failures (two `site.spec.ts` motion tests at 1280x720, one `touch.spec.ts` test) were connection refusals, a failed frame fetch and a boot timeout during a run that spanned a machine sleep (2.6 h) while stale Playwright runs from the test agent were still alive. Re-run alone: `site.spec.ts:124` 6 of 6, `site.spec.ts:144`, `touch.spec.ts:201` and all of `work-motion.spec.ts` passed except 2 work-motion tests that failed once in that batch and then passed 2 of 2 alone. No full green run on the final code in one go: flaky under load, not proven otherwise. Not tested: real phones, how the parallax feels at real scroll speeds.

**Pushed and deployed** at the user's instruction: GitHub `main` 93832b6, Worker `ord-lisle` version 730ac00f. Live check by curl: new script and CSS served, concept sentence present, `assets/source/house.mp4` 404.

---

## Entry 25: Concept notice and unbelievable contact address (Claude Sonnet 5.5), 2026-12-19

**What changed** (user asked: state at the bottom that everything is concept and created by Rovain to showcase web design; make emails and phone numbers as unbelievable as possible)
- `index.html`: new last footer paragraph "This site is a concept. Everything on it, including the contact address above, is invented, and none of it can be used to reach anyone. It was created by Rovain to showcase web design." The contact email is now `not-a-real-address@ord-lisle.example` (reserved `.example` domain, cannot be delivered). The two existing footer sentences are untouched.
- `style.css`: `.contact__email` may wrap (`overflow-wrap: anywhere`) because the address is longer; the wide footer credits block spans three rows.
- `claude.md`: contact rule and the new footer rule.

**Decisions**: no phone number exists on the page, so none was added (rejected: inventing one just to mark it fake). The address keeps its `mailto:` link so the contact test still passes.

**Test status**: `site.spec.ts` 104 of 104 (includes no-overflow at 320 px and tap targets). Other specs not re-run: this change does not touch scripts or the sequence.

**Pushed and deployed** at the user's instruction without further confirmation: GitHub `main` 09de395, Worker `ord-lisle` version 90b064b4. Live check by curl: concept sentence and new address present, old `studio@` address and `data-skip` absent, both earlier footer sentences present, `assets/source/house.mp4` 404.

---

## Entry 24: Snappy step scrolling on phones (Claude Sonnet 5.5 code; Haiku 5.5 tests), 2026-12-19

**What changed**
- `script.js`: `createStepper` is now built for every device and gained `touchGesture`. On touch (Lenis `syncTouch` still moves the picture under the finger) the release replaces Lenis's inertia with one step: a swipe of 28 px or a flick over 0.35 px/ms goes to the next rest point in its direction (0.7 s, same `step` as the mouse), a smaller slower drag returns to the point it began at (0.45 s). Below Work scrolling is free, except that a drag or fling that would end inside the sequence is landed on the last beat point (a small drag goes back to Work top). `settle()` (nearest-point settling of native scrolls) stays fine-pointer only. `startMotion` and `stopMotion` no longer null-check the stepper.
- `tests/touch.spec.ts` (new, Haiku): 10 tests at 390x844 with real CDP touch events: one point per swipe down and up, slow short drag returns, fast flick counts, Work-top swipes, fling from Method never parks inside the sequence, free scroll below Work, header taps, page follows the finger.
- `claude.md`: step-scrolling contract and test row.

**Decisions**
- Follow the finger, then snap on release (rejected: swallowing touchmove like the wheel, which makes the picture feel unresponsive under a finger). Steps count from where the touch began, so one swipe is always exactly one point.
- Found by me after Haiku's note 4: a slow drag up from Work top (no inertia) was left parked between points; fixed (swipe lands on the last beat point, tiny drag returns to Work top).
- Flick test uses synthetic in-page TouchEvents (CDP is too slow for a 40 ms flick).

**Test status**: 137 tests, 136 passed. One failure in the full run, `links.spec.ts` "See the three buildings glides from bottom" (mouse glide, not touched by this change); alone it passed 3 of 3 (19 distinct positions, 0.85 s). It is the load-sensitive glide flake from Entry 22. Not tested: real phones (finger feel, thresholds 28 px and 0.35 px/ms are estimates), iOS Safari, a slow drag exactly at the Work top with a real finger.

**Deployed** 2026-12-19 with `cf deploy .` from a staged `ord-lisle` folder (301 files): Worker version 94f38147. `cf` reported "No updated asset files to upload" although `script.js` had changed; the live `script.js` does contain `touchGesture`, so the files were already on the Worker. Cause unknown (possibly another deploy to `ord-lisle`, see the 02:18 Wrangler deploy in the open items). Live check by curl: new script served, `assets/source/house.mp4` 404, no `data-skip`.

---

## Entry 23: Skip-to-content hero button removed (Claude Sonnet 5.5), 2026-12-17

**What changed** (at the user's request: "Just remove the skip to content button, it's fine")
- `index.html`: the `a.seq__skip[data-skip]` line is gone. `style.css`: the `.seq__skip` block is gone.
- `tests/links.spec.ts`: skip-button link entry, its hidden-in-static assertion and the skip-button size/text/landing test removed (18 to 15). `tests/site.spec.ts`: Tab-order list back to six names; the normal `.skip-link` stays.
- `claude.md`: hook row and test row updated. No `seq__skip` or `data-skip` remains anywhere.

**Test status**: full suite 127 passed, 0 failed (104 site + 8 quality + 15 links), one worker, Chromium, 5.3 min.

**Deploy**: staged public files into `ord-lisle` and ran `cf deploy .` (Worker version 0f64bfa5; 2 changed files uploaded, 299 unchanged). Pushed to GitHub as 3a3882b. Live check by curl: no `data-skip`, `assets/source/house.mp4` is 404, both footer sentences present. Open items from Entry 22 are unchanged.

---

## Entry 22: Link scrolling, skip button, deploy (Claude Sonnet 5.5 coordinating; Opus 5.5 script.js; Sonnet 5.5 skip button; Haiku 5.5 tests), 2026-12-17

**What changed**
- `script.js`: `go(dest, { immediate })` is the one in-page scroll function (Lenis `scrollTo`, duration `clamp(0.6, 0.5 + 0.25 * distance / vh, 0.9)`, ease-in-out, `force: true`; instant only for load-with-hash, reduced motion, zero distance; `window.scrollTo` smooth on touch). Every `a[href^="#"]` click and `popstate` goes through it. A wheel or key during a glide cancels it; the stepper ignores `settle()` while gliding. `history.scrollRestoration = 'manual'` while shown.
- `index.html`, `style.css`: `a.seq__skip[data-skip]` "Skip to content" link to `#work`, right edge of the hero, vertically centred, 135x44, text on `--panel`, about 11:1; `display:none` in static mode. No overlap with beat text at six viewports.
- Tests: `tests/links.spec.ts` (18); `site.spec.ts` tab-order list gained "Skip to content" and the static tap-target test ignores `display:none` links. Rest-point math in the wheel test now matches `createStepper`.
- `CLAUDE.md`: new hook, link-scroll contract, test list.

**Measured (Chromium, quiet machine)**: arrival 0.80 to 0.86 s for long trips (0.5 to 0.6 s for trips under 700 px), 18 to 19 distinct positions, no backward movement, landing within 2 px, hash and focus correct. Full suite 130 of 130.

**Decisions**
- The stepper moves one rest point per wheel gesture (ten quick notches = one gesture). A diagnosis called that a bug; it is the documented behaviour and was left alone.
- Distinct-position floor is 10 for trips under 2000 px, 15 above.

**Not resolved**
- Edge (scratch config, `msedge` channel): 16 of 18 links tests passed; "See the three buildings" from the bottom once stopped at 10943 of 5336 after 3 movements, and a few glides counted 13 to 14 distinct positions. A repeat investigation was stopped at the user's request to deploy, so the cause (real interruption or sampler or load) is unknown. Under heavy machine load (other browsers running) "header Contact glides from top" also counts 11 to 14 distinct positions in Chromium; on a quiet machine it counts 19.
- Real phones, throttled networks, watermark and Kling terms, stray `deploy` Worker (not deleted).

**Deployed** to https://ord-lisle.omwebdev09.workers.dev from a staged folder with the public files only (see Entry 19). Committed locally; not pushed to GitHub.

---

## Entry 21: Link and history scroll tests (Claude Haiku 5.5), 2026-12-17

**Who:** Haiku 5.5, tests only.

**What changed**
- `tests/links.spec.ts` (new): 18 tests, Chromium, one worker, 1440x900, motion mode unless stated. Glide arrival, monotonic movement, landing within 2 px, hash and focus for the six in-page links (header Work/Practice/Contact, skip button, "See the three buildings", wordmark) from top and bottom; zero-distance click; back/forward; ten 120 px wheel notches; wheel interrupting a glide; reduced motion (one jump, skip hidden); skip button size, text and landing. Every test fails on any console or page error (favicon 404 ignored). Samples scrollY every 50 ms from a timer inside the page.
- No site file touched. Nothing committed.

**Test status**
- Superseded by Entry 22 (the 14 failures were test faults, fixed there).

---

## Entry 20: Open items pass: copy, tablet band, contrast, new tests (Claude Sonnet 5.5 coordinating; Opus 5.5 CSS; Sonnet 5.5 copy; Haiku 5.5 tests), 2026-12-17

**What changed**
- `index.html`: Annat Street sentence rewritten. "Glazed on its north side only, so no sunbeam crosses a page" is gone (the picture shows no compass direction). It now says each tooth has a long window in its upright face above pale brick, and gives the December noon altitude (10.1 degrees) and dark by about 15:40.
- `style.css`: (1) Opus: portrait screens at 5:8 or wider (tablets) get `--seq-media-h: 100svh`, which removes the empty band at 768x1024 (band 186 px to 0). Phones keep 78svh/68svh. The narrow/portrait query is unchanged. (2) Opus: the top scrim under `html[data-seq="motion"] .seq__media::after` on portrait now ends at `max(30%, header + 8.5rem)`, so the two-line intro H1 at 320x640 goes from 3.76:1 to 7.1:1 or better; other sizes 5.8:1 or better.
- `tests/quality.spec.ts` (new, Haiku): beat contrast at 1440x900, 1280x720, 768x1024, 390x844, 320x640, 844x390 (4.5:1); cold network (150 ms per frame, poster first); LCP under 2500 ms.
- `CLAUDE.md`: tests row and open questions updated.

**Decisions**
- LCP: the intro H1 paints before the picture, so it is the LCP element on a fast load. The test accepts the poster or `#seq-title` rather than forcing the poster. Rejected: delaying the H1 to make the image the LCP.
- The first contrast failure on "See the three buildings" (1.70:1) was a test fault: the hiding style left the orange underline visible. Fixed in the test with `text-decoration-color: transparent`.

**Test status**: full suite 112 passed, 0 failed (104 site + 8 quality), one worker, Chromium, 4.3 min. Not tested: real phones, real throttled networks.

**Open**: phone scroll and pan on a real phone; watermark and Kling terms; the stray `deploy` Worker (needs the user's OK to delete); not deployed, not committed. Phones keep a smaller gap under the picture (about 19 to 103 px) and the sky above the house is slightly darker on portrait screens. Look at both on a real phone.

---

## Entry 19: Deployed to Cloudflare (Claude Haiku 5.5), 2026-12-17

Live at https://ord-lisle.omwebdev09.workers.dev (new Worker `ord-lisle`, assets only; no Wrangler config, so `cf` was used). Staged a copy with only the public files: index.html, style.css, script.js, `assets/sequence`, `assets/sequence-mobile`, `assets/img` (301 files, 14 MB). `assets/source` (originals and the watermarked video), tests and docs were not uploaded; the originals return 404. Checked live: page, scripts, frames, images and both footer sentences respond; a headless browser shows the sequence in motion mode, the canvas drawing, no errors.

Mistake: the first upload named the Worker `deploy` (from the parent folder). It is public at https://deploy.omwebdev09.workers.dev and was created by this deploy, so it can be deleted. Not deleted yet: needs the user's OK. The other Workers on the account (`maison-restaurant`, `rovain-studios`) were not touched.

Not committed. Repeat the deploy: stage the same public files into a folder named `ord-lisle` and run `cf deploy .` there.

---

## Entry 18: Step scrolling on PC (Claude Sonnet 5.5), 2026-12-16

The user found dead stretches on PC with a half-blended frame and no text. With a mouse or trackpad, one gesture (or arrow, Page or Space key) now moves to the next rest point: start, house, window, end, then Work (`createStepper` in `script.js`, through Lenis `virtualScroll`/`scrollTo`). Rest points sit on whole frames; scrollbar drags settle on the nearest one. Normal scrolling from Work down. Beat ranges in `index.html` widened so the gaps are gone. Touch is unchanged. Added one test.

Rejected: ScrollTrigger snap (a second smoother) and the Lenis snap add-on (new file to load).

---

## Entry 17: Phone layout for the sequence (Claude Sonnet 5.5), 2026-12-15

The user found the phone animation weak. On portrait screens (`script.js`, `style.css`): the picture is 78svh (68svh when the screen is under 44rem tall) with a fade into the ground and the text over its lower part; the crop pans from the centre to the loom between progress 0.56 and 0.82 (`CONFIG.sets.mobile.pan`). Narrow or portrait screens pin for 350svh instead of 500svh. On touch devices Lenis runs `syncTouch` (still the only smoother). Added one test for this.

Rejected: a full 100svh picture (the text would cover the loom). Open: a vertical video would be sharper than the 720p crop; not tried on a real phone.

---

## Entry 16: Frame timing checked in a visible browser (Claude Sonnet 5.5), 2026-12-15

No site files changed. On the user's laptop, Browser pane visible, 826×734: median 16.7 ms, p95 17.2 ms, max 17.5 ms, no frame over 20 ms (6 s down, 4 s up, 1.2 s full pass). Start, end and Work looked right at 1280×720. Cold-network loading and real phones are still untested.

---

## Entry 15: Playwright suite rewritten for the sequence build (Claude Haiku 5.5, tests), 2026-12-15

**What changed**
- `tests/site.spec.ts`: replaced the three.js tests with 102 tests written against claude.md section 5 and 6. Viewports 1440x900, 1280x720, 768x1024, 390x844, 320x640, 844x390.
  - Per viewport, motion: no console errors, page errors or failed requests; the three pinned CDN files load (200); poster first and canvas on only after the poster loaded; first frame requests are the coarse pass (1, 9, 17, ...); all 145 frames fetched, none failed; canvas drawn and never blank; wheel down advances the frame, wheel up returns the first frame; beats at 15 points: range, opacity, no overlap, inside the screen, text 15px+; only Lenis smooths (no `scroll-behavior: smooth`, one sticky element, no ScrollTrigger pins); header links move focus and land the section at the header edge; Tab order and 2px focus ring; the focused "See the three buildings" link brings its beat into view; no horizontal overflow at four points and at the page bottom; tap targets 44x44; CLS under 0.02; footer sentences; Method, Practice, Contact have 48px+ above and below their text, with screenshots.
  - Static (reduced motion) per viewport: no pin, no Lenis, poster and two stills shown, all four beats at opacity 1; static CLS; header links; tap targets.
  - Live switch mid-sequence (1440x900): motion to static lands on still 2; back to motion returns to progress 0.69.
  - CDN and font hosts blocked (1440x900, 390x844): static mode, text visible, no uncaught errors.
  - JavaScript disabled (1440x900, 390x844, 320x640): readable, header absolute, beats visible.
- `playwright.config.ts`: one chromium project (the Pixel 7 project and the swiftshader flags are gone; the sequence is 2D canvas), one worker, list reporter only, `reuseExistingServer`.
- `style.css`: one stale comment corrected (the header state comes from a ScrollTrigger, not an IntersectionObserver). No rule changed.
- No bugs in index.html, script.js or style.css were found by the suite, so no site code changed.

**Decisions**
- Beat checks read computed opacity after real scrolling (Lenis `scrollTo` immediate, then ScrollTrigger progress confirmed), not the GSAP timeline.
- Canvas checks use an 8x8 brightness grid from `getImageData`; "returns" means the grid is within 4 of the first frame.
- Spacing: the screenshots at 1440x900 (Method, Contact) and 320x640 (Method) and 390x844 (Practice) show no text touching a rule or an edge. Element screenshots show the fixed header and the skip link at odd spots; they are capture artifacts (checked with a live scroll: the skip link sits at top -47 px, the header is solid).

**Test status**
- Run: `npx playwright test --workers=1`, the Playwright Chromium build already installed (chromium-1259, nothing downloaded). 102 passed, 0 failed, 3.7 min. No second run was started while it ran.
- Headless frame timings were not reported (software rendering here).

**Not tested or still open**
- Mutation check (breaking a beat range to see the test fail) was not run; the assertions read computed values.
- Contrast of beat text over the picture is not in the suite (Entry 14 sampled it by hand).
- Cold or throttled network and LCP are not measured. The suite uses the real CDN and Google Fonts (network needed).
- At 844x390 the "Skerrie House" beat box ends 1 px below the screen bottom (391 vs 390). It is within the test's 1 px tolerance; the text itself was not checked for clipping.
- Code review only, not reproduced: in `script.js` `decodeFrame`, a failed decode resets the frame to FETCHED without calling `pump()`; it retries on the next position change. Harmless in practice, not changed.

---

## Entry 14: Design and copy pass (Claude Sonnet 5.5), 2026-12-15

**What changed**
- `style.css`: intro beat on wide screens is now H1 on one line in the sky and lede low over the grass (fixes the lede crossing the roofline); beat type and placement; stronger bottom scrim; lighter fact labels over the picture; short-landscape rules; header links and wordmark 44px, tighter nav under 352px; Work (full-measure image, name and text left, facts right), Method (three-column schedule), Practice, Contact, Footer laid out.
- `index.html`: copy matched to the pictures (no shore path, no compass bearing at Kettleness, no "same light at 16:00" at Annat); window beat heading is now an `h2`; project markup is `.project__text > .project__intro + dl`. Footer unchanged.
- `script.js`: `keepPlace` maps a pinned position to the matching still and back instead of jumping to the top.

**Decisions**
- No entrance effects, captions or new scroll effects below the sequence.
- Rejected: two-column intro, or a smaller H1 stacked with the lede in the sky (the sky is too shallow in 1024x768 and 900x700).

**Test status** (Browser pane)
- Sampled contrast (98th percentile background under each beat text, several progress points): at least 4.5:1 at 1440x900, 1280x720, 1024x768, 900x700, 768x1024, 390x844, 320x640. At 844x390 at least 4.5:1 after the short-landscape rules.
- No horizontal overflow; no link under 44x44 in the header and beats. Reduced-motion switch at progress 0.1 / 0.6 / 0.95 lands on stills 1 / 2 / 3 and returns to 0 / 0.69 / 1.
- Screenshots of the beats, Work, Method, Practice, Contact, static mode. No console errors. `tests/` not run (obsolete). Frame timing not re-measured (no new per-frame work).

**Open**
- Haiku: rewrite tests against claude.md section 5.
- 768x1024 portrait leaves an empty band under the beat text.
- Font fallback metrics and cold-network loading still unmeasured.

---

## Entry 13: Sequence rebuild, core (Claude Opus 5.5), 2026-12-15

**What changed**
- `index.html` rewritten: inline head motion gate (`html[data-seq]`), header (Work, Practice, Contact), `#sequence` with `<picture>` poster (frame 1, mobile source), canvas, loading line, sr-only description, four beats with `data-show` ranges, two static-only stills (frames 100, 145); Work as three stacked articles with WebP images; Method, Practice, Contact kept; footer keeps the fiction sentence and adds an AI-image sentence. three.js, importmap, SVG drawings, readout and pose buttons removed.
- `style.css` rewritten: palette A tokens, base, header, full sequence section (static default, motion layout, narrow/portrait picture-top layout, scrims), plain drafts for Work/Method/Practice/Contact/Footer.
- `script.js` rewritten: `CONFIG`, `SequencePlayer`, Lenis + GSAP ticker + ScrollTrigger driver, beat timeline, header state, anchor links with focus, live reduced-motion switch, test hook.
- `assets/img/`: new WebP copies of the four PNG stills (900/960 and 1600/1672 wide, 39 to 163 KB). Originals untouched.
- `claude.md` replaced with the current contract.

**Decisions**
- Pin with CSS sticky; ScrollTrigger only measures. Beats are one GSAP timeline with `scrub: true`.
- Keep every compressed frame as a Blob (7.3 MB); decode only a direction-aware window plus every 8th frame; draw the nearest decoded frame if the wanted one is missing.
- Cross-blend kept: at a 50% blend (frames 100/101) lamp, chair legs and mullions show no doubling.
- Canvas backing capped at the source crop's pixel count (e.g. 951×724 for a 1009×768 css box at DPR 1.25); the compositor upscales.
- Beats keep opacity only (not visibility) so screen readers get all text; focusing the faded link scrolls to its beat.
- Header state from a ScrollTrigger, not an IntersectionObserver (IO never fires when Work lands exactly on the header edge).
- End beat on wide screens: facts in one row in the dark band under the window (in two columns the labels sat on the bright window).
- Rejected: canvas DPR above source resolution (no gain), decoding all 145 bitmaps (~540 MB), `visibility` toggles on beats, IO-based header.

**Test status** (Browser pane on the user's laptop: Intel UHD 0x8A56, Ice Lake; DPR 1.25)
- Scripted Lenis scroll, pane visible: 6 s down + 3 s up, 539 frames, p50 16.7 ms, p95 17.2, max 17.3, 0 frames over 20 ms; draw call 0.1 ms p50, 0.3 max (CPU side only). Whole sequence in 1 s each way: p95 16.8, max 16.8, 0 fallbacks. Max 35 bitmaps decoded; average decode 11 ms (off main thread).
- With the pane hidden the same runs show 33 ms frames and 430+ ms stalls: browser throttling, not the page.
- Load from localhost (warm cache): all 145 frames in 420 ms; CLS 0.0001; 7.66 MB desktop set. LCP was not reported in the pane; cold or throttled network not measured.
- Checked by screenshot: start, house beat, window beat, end, Work, phone 375×812 (mobile set, picture top, lamp and loom both in frame at the end), static mode, switch back to motion keeps the reader's section, header links move focus, Tab order and focus ring.
- No console errors. `tests/` not run (obsolete).

**Open**
- Sonnet: final copy, beat placement, Work/Method/Practice/Contact layout. The desktop intro lede crosses the roofline in narrow landscape windows.
- Static mode switching from inside the sequence jumps to the page top rather than the matching still.
- Haiku: rewrite tests against claude.md section 5.

---

## Entry 12: Watermarks patched out of desktop frames (Claude Sonnet 5.5), 2026-12-15

At the user's request (after being told Kling's terms may require the marks), re-extracted `assets/sequence/` (145 frames, 7.3 MB): `delogo` on the "AI" badge, and a per-pixel inpaint of the "KlingAI 4.0" logo (temporal-minimum mask, script was temporary). `sequence-mobile/` already crops both out. `house.mp4` is unchanged. Re-run if the video is replaced.

---

## Entry 11: Images chosen, unused assets removed (Claude Sonnet 5.5), 2026-12-15

No site files changed. Project images in `assets/source/`: `kettleness.png`, `annat-street.png` (sawtooth version). At the user's request, sent to the Recycle Bin: two rejected Annat images, `3d models/`, `models/`, `tools/` (the three.js/`.glb` direction in Entries 7 and 8 is dropped). Plan for the canvas build (one pinned sequence, Lenis + ScrollTrigger, vertical Work section) is waiting for approval.

---

## Entry 10: Source video checked (Claude Sonnet 5.5), 2026-12-15

No site files changed. Sources in `assets/source/`: `house.png` (start), `house-end.png` (end), `house.mp4` (Kling, 1284x724, 24 fps, 145 frames, 6.04 s, H.264 with audio). One continuous push-in, no cuts, no visible warping in sampled frames, no stalls. Carries "KlingAI 4.0" (bottom right) and "AI" (top left) marks. User approved FFmpeg 9.0.2 (Gyan essentials, winget). Extracted all 145 frames: `assets/sequence/frame-%04d.webp` (1284x724, q80, 7.7 MB) and `assets/sequence-mobile/` (centre crop 960x724, q76, 5.0 MB; the crop drops both marks), with BT.709 to BT.601 conversion. Re-run if a new `house.mp4` arrives.

---

## Entry 9: New game plan from the user (Claude Sonnet 5.5), 2026-12-15

No site files changed. The user replaced the three.js, `.glb` and Blender directions with: an AI-made video (ChatGPT still, then Kling image-to-video) cut into WebP frames with FFmpeg and scrubbed on a canvas by GSAP ScrollTrigger. Vanilla HTML/CSS/JS, no three.js. Placeholders until the user supplies the video. Explain before major structural changes. Plan proposed, waiting for approval.

---

## Entry 8: Build paused to try Blender (Claude Sonnet 5.5, for Opus 5.5), 2026-12-15

**What changed**
- The user approved the three.js build, then asked to pause and try Blender. The Opus agent was stopped partway. `index.html`, `style.css` and `script.js` are unchanged.
- Left behind: `tools/build-model.mjs` (model shrinker), `tools/_viewer.html`, `models/house.glb` (10.3 MB) and `models/house.glb.gz` (6.0 MB), `.claude/launch.json`. These are unverified: no visual check of the shrunk model was reported.
- The user has installed Blender 5.3.1 (`C:\Program Files\Blender Foundation\Blender 5.3`).

**Test status**
- Not run.

---

## Entry 7: Feasibility check of the user's model (Claude Sonnet 5.5), 2026-12-15

**What changed**
- No site files changed. Tested `3d models/modern_house.glb` in a throwaway page (scratch folder) with three@0.169.0 GLTFLoader.

**Findings**
- 71 MB (18.6 MB gzipped), 1.19M triangles, 296 meshes, 53 materials, 26 small textures (1 MB total). No compression extensions, no cameras, no animation.
- On Intel UHD at 800x600: loads in 0.4 s from localhost, renders with shadows in 10 to 14 ms. A clipping-plane section shows furnished interiors; first cut render took 811 ms (likely shader compile, so precompile). No ink poché tested.
- Licence CC BY 4.0, "modern house" by qurbanova.irade, https://sketchfab.com/3d-models/modern-house-5dd761507e3548b19f186207cde65fbb. The footer must credit it and note changes.
- Feasible with Lenis, GSAP, ScrollTrigger and three.js; Blender not needed for this.

**Open**
- Compression needs a tool download (gltf-transform); ask first.
- The model is a four-storey house, so the Skerrie House copy and data no longer fit. Waiting for user approval of the plan.

---

## Entry 6: Test rerun and change of direction (Claude Sonnet 5.5), 2026-12-15

**What changed**
- No site files and no test files changed. Added an empty `models/` folder for the user's `.glb` files.
- Unzipped the user's `three.js-master.zip` (r187 source) to `C:\Users\aarti\Downloads\three.js-unpacked`, outside the project. Nothing in it was run. The site still loads three@0.169.0 from the CDN.
- `claude.md` section 12 marked as superseded.

**Test status**
- `--project=chromium`, all five viewports: 65 passed, 4 skipped (contrast is measured at 1440 only), 0 failed. The `mobile` project was not run.
- The earlier failures were mostly 180 s timeouts. Likely cause (not proven): four Playwright runs from the stopped Haiku session were running at once. They had ended by the time of this run.
- Frame p95 of 183 to 733 ms is headless software rendering and says nothing about real performance.
- Test weaknesses: blocked-CDN test uses `toBeVisible`, which passes at opacity 0; native-scroll test would also pass if Lenis handled the wheel; the frame test asserts nothing; the `mobile` project repeats desktop sizes on an emulated high-density phone.

**Decisions (user)**
- Palette A, dark slate: `#12171B` ground, `#232B31`, `#9DA9AE` secondary, `#E9ECEA` text, `#F0A65A` accent. Not applied yet.
- Redesign the site around `.glb` models the user will supply, toward modern architecture. Ask before using Blender. No download made.

**Open**
- Waiting for the model files and their source/licence. Plan the redesign after opening them.

---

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
