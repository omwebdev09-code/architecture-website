# Ord & Lisle, Architects (fictional practice, one static page)
Stack: vanilla HTML/CSS/JS. Lenis 1.3.30, GSAP 3.15.1 + ScrollTrigger from pinned jsDelivr URLs. No other dependencies.
Dev: `python -m http.server 4173`
Test: `npx playwright test --workers=1`
Deploy: Cloudflare Worker `ord-lisle`, assets only, no Wrangler config, use `cf`. Stage index.html, style.css, script.js, assets/sequence, assets/sequence-mobile, assets/img into a folder named `ord-lisle`, run `cf deploy .` there. Never Vercel.
Paths: index.html, style.css, script.js, tests/, assets/source/ (originals), docs/CONTRACTS.md (design, copy facts, DOM hooks, scroll contract: read before touching script.js, layout or copy).
Never:
- modify or upload assets/source, tests/ or docs/
- remove the footer's fiction, AI-image or "concept by Rovain" sentences
- add testimonials, awards, press, stats or a phone number; email stays not-a-real-address@ord-lisle.example
- change DOM hooks, add a second smoother or pin, or use CSS scroll-behavior
- let the narrow/portrait media query differ between script.js, index.html and style.css
- commit my-claude-setup.md, or push to git unless asked
WORKLOG.md: full archive, newest entry on top, never delete history. Entry: `## YYYY-MM-DD — Title` + Status/Live, Changed, Files, Next (max 6 lines). Live state and next steps stay in the first 30 lines; read only `limit: 30`.
Limit: under 1,500 characters. Never add status, logs or sections here; move old detail to docs/ or WORKLOG.md.
