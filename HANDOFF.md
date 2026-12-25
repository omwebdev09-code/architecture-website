# Handoff: Ord & Lisle, Architects (2026-12-18)

Start a new session in this folder and say: "Read CLAUDE.md, then HANDOFF.md, then WORKLOG.md entries 22 to 19, then continue." Do not change anything until the user confirms.

## Where things stand

- Live: https://ord-lisle.omwebdev09.workers.dev (Cloudflare Worker `ord-lisle`, assets only, no Wrangler config, use the `cf` CLI). Current live version contains the "Skip to content" hero button, because it was deployed before the user asked for it to be removed.
- GitHub: omwebdev09-code/architecture-website, `main` at `9f4cb2c` (pushed).
- Uncommitted, in the working tree: the removal of the skip button the user asked for ("Just remove the skip to content button, it's fine"). Changed: `index.html` (the `a.seq__skip[data-skip]` line), `style.css` (the `.seq__skip` block), `tests/links.spec.ts` (skip-button link entry, its hidden-in-static assertion, and the skip-button test), `tests/site.spec.ts` (Tab-order list back to six names; the first "Skip to content" is the normal `.skip-link`, which stays), `claude.md` (the hook row). A grep shows no remaining `seq__skip` or `data-skip`. The suite was NOT re-run after the removal, and WORKLOG has no entry for it.
- Not committed or pushed or deployed: the removal. `my-claude-setup.md` is excluded from Git; never commit it. `HANDOFF.md` is new and untracked; commit or delete as the user prefers.

## Next steps, in order

1. Run the full suite (`npx playwright test --workers=1`, about 4 minutes; the dev server is `python -m http.server 4173`). Expected 126 tests (130 minus the 4 skip-button tests: one links entry x2 click cases, the hidden check, the visible/size test; count may differ slightly). Fix any failure.
2. Add WORKLOG Entry 23 (newest first): skip button removed at the user's request, test counts, what is live.
3. Commit, then deploy (stage only index.html, style.css, script.js, assets/sequence, assets/sequence-mobile, assets/img into a folder named `ord-lisle` and run `cf deploy .` there; assets/source and tests are never uploaded). The user said earlier "commit and push without asking" for the previous task; for this one ask once if unsure. Push to GitHub only when asked.
4. After a deploy, check the live site with curl: the page lacks `data-skip`, `assets/source/house.mp4` returns 404, both footer sentences are present. Right after a deploy edges can briefly serve the old version.

## Done in this session (all in Entries 20 to 22)

- Annat Street copy no longer claims a north-facing glazing; it states the 10.1 degree December noon and dark by about 15:40.
- 768x1024 empty band fixed (portrait screens 5:8 and wider get a full-height picture).
- Intro H1 contrast at 320x640 raised from 3.76:1 to above 7:1 with a stronger portrait top scrim.
- New tests: `quality.spec.ts` (beat contrast at six viewports, cold network, LCP) and `links.spec.ts` (link glide timing, back/forward, wheel, reduced motion).
- In-page link scrolling: `go(dest, { immediate })` in `script.js` (Lenis `scrollTo`, clamp(0.6, 0.5 + 0.25 * distance / vh, 0.9) s, ease-in-out; instant for load-with-hash, reduced motion, zero distance; `window.scrollTo` smooth on touch). Wheel or key cancels a glide; popstate goes through it.
- Last full run before the removal: 130 of 130 pass (Chromium, one worker).

## Open items

1. Edge: in an Edge run (scratch config at `C:\Users\aarti\AppData\Local\Temp\claude\s\270059896201\scratchpad\pw.msedge.config.js`, `msedge` channel) "See the three buildings" from the bottom once stopped at 10943 of 5336 after 3 movements, and some glides counted 13 to 14 distinct positions against the 15 asked for. The investigation was stopped before a cause was found. Real interruption, sampler or machine load is unknown. Under heavy machine load the Chromium "header Contact glides from top" test also counts 11 to 14 positions; on a quiet machine it counts 19. Re-test on a quiet machine and in a visible Edge.
2. The live browser check of the glide on the deployed site was never completed (only curl checks were done).
3. Real phones: verify the phone scroll, the pan to the loom, and the darker portrait top scrim by eye.
4. Watermarks and the Kling plan terms (the live desktop frames have the marks patched out). Consider a clean or vertical video.
5. Delete the stray Worker `deploy` (https://deploy.omwebdev09.workers.dev), created by mistake in Entry 19. Needs the user's OK.
6. Another deploy to `ord-lisle` was made with Wrangler at 02:18 on 2026-12-18 that this session did not make; another session may be deploying to the same Worker.
7. CLAUDE.md section 8 still lists font fallback metric estimates and real throttled-network loading as unmeasured.

## Rules that carried over from the user

- Deploy to Cloudflare only (cf CLI), never Vercel. Never modify `assets/source`. Never remove the footer's fiction and AI-image sentences. Copy must match the pictures; no invented testimonials, awards, press or stats. Append a WORKLOG entry for every change (newest first) and keep CLAUDE.md current. Use Opus and Sonnet for code and Haiku for tests and debugging when the user asks for that split. Do not stop programs this session did not start.
