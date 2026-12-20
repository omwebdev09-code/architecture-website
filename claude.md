# Ord & Lisle, Architects (fictional practice, one static page)
Stack: vanilla HTML/CSS/JS. Lenis 1.3.30, GSAP 3.15.1 + ScrollTrigger from pinned jsDelivr URLs. No other dependencies.
Dev: `python -m http.server 4173`
Test: `npx playwright test --workers=1` (Chromium, about 8 min)
Deploy: Cloudflare Worker `ord-lisle`, assets only, no Wrangler config, use `cf`. Stage index.html, style.css, script.js, assets/sequence, assets/sequence-mobile, assets/img into a folder named `ord-lisle`, run `cf deploy .` there. Never Vercel.
Paths: index.html, style.css, script.js, tests/, assets/source/ (originals), WORKLOG.md, docs/CONTRACTS.md (design, copy facts, DOM hooks, scroll contract: read before touching script.js, layout or copy).
Never:
- modify or upload assets/source, tests/ or docs/
- remove the footer's fiction, AI-image or "concept by Rovain" sentences
- add testimonials, awards, press, stats or a phone number; email stays not-a-real-address@ord-lisle.example
- change DOM hooks, add a second smoother or pin, or use CSS scroll-behavior
- let the narrow/portrait media query differ between script.js, index.html and style.css
- commit my-claude-setup.md, or push to git unless asked
After each change append an entry to WORKLOG.md (write only; never read it at startup).
Limit: this file stays under 1,500 characters. Never add status, logs or sections; move old details to docs/ or WORKLOG.md when editing.
