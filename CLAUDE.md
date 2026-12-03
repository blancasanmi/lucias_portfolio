# CLAUDE.md

Single-page art portfolio ("El gato malo"). Static site: plain HTML/CSS/JS, no framework. The only build step is a Python script that turns the image folders into web images + a data file.

## Design priorities
- **The work is the focal point.** UI is strictly black/white (+ opacity for greys), one typeface (Inter 300/400/500), uppercase micro-labels, 1px lines, no radius. Don't add colour, shadows, gradients or extra fonts.
- **Motion is the identity.** Cover slide-up, the intro choreography (arrive → orbit → expand), the press spring, the ripple when a card opens. Keep it calm: small amplitudes, eased springs. Respect `prefers-reduced-motion` in both CSS and JS (`reducedMotion` flag).
- **One viewport, no page scroll** (`html, body { overflow: hidden }`). Everything is fixed/absolute; only the gallery (`#detail`) scrolls.
- **Images:** never stretch. Cards crop the cover with `object-fit: cover`; the gallery shows every image uncropped at its own ratio. Always set `width`/`height` attributes and use `srcset`; lazy-load all but the first few.

## Stack & commands
- Runtime deps are CDN tags in `index.html`: GSAP 3.12.5 (tweens, timelines, and `gsap.ticker`, which drives the frame loop) and Google Fonts Inter.
- **After adding, removing or renaming images: `python tools/build_media.py`** (needs Pillow: `python -m pip install pillow`). It is incremental and prunes orphaned outputs.
- Run: `python -m http.server 8765` (also in `.claude/launch.json` as "portfolio"). Opening `index.html` directly works too, since data is a `<script>`, not a fetch.
- No lint/test tooling.

## Content & media pipeline
- `intro_pic/` — first image becomes the small picture on the cover.
- `projects/<Folder Name>/` — one folder = one project. Title is derived from the folder name (`_`/`-` → spaces, Title Case). Images are sorted **naturally** (IMG_2 < IMG_10). The first image is the card cover, and the gallery shows all images, cover first. To choose a cover, rename it to sort first (e.g. `00-cover.jpg`); many folders use GUID filenames, so their current cover is effectively arbitrary.
- `tools/build_media.py` → `media/<slug>/NNN-<name>-{sm,lg}.webp` (640px / 1600px longest edge, EXIF rotation applied) + `projects-data.js` (`window.PORTFOLIO = { intro, projects: [{ id, title, images: [{ sm, smW, lg, lgW, w, h, source }] }] }`). **Never edit `projects-data.js` or `media/` by hand.**
- The script skips empty files, exact duplicates (by content hash) and unreadable images, with a printed note.
- **Orientation:** the EXIF rotation flag is applied automatically. Images whose pixels are stored sideways (no flag) are fixed in `tools/rotations.json` (path inside `projects/` → clockwise degrees), which the build applies as exact quarter turns. Never fix orientation with CSS `rotate`: the box keeps the wrong shape. Editing `rotations.json` makes the next build re-encode everything.
- Originals in `projects/` are huge (~350 MB, some 10 MB JPGs) and git-ignored. The site only ever loads `media/`.

## Code structure
- `index.html` — `#cover` (black sheet: `#cover-pic`, about text, name, cue), `.bar` header, `#field` (cards injected, `inert` while the cover is up or a gallery is open), `#detail` (`role="dialog"`: sticky head + `.gallery`), `#hint`.
- `styles.css` — BEM-ish (`.cloud__frame`, `.gallery__item`), state class `is-focused`, tokens in `:root`. One breakpoint (600px).
- `script.js` — numbered sections: 1 `DATA`/`PROJECTS` (from `window.PORTFOLIO`), 2 `LAYOUT` + `pickSlots()`, 3 `CONFIG` (all tunables: insets, `cardScale`, `focusMargin`, motion), then state, helpers (`focusRect`, `placeDetail`), card build, intro, cover, frame `step()`/`render()`, focus/close, events, start.

## Architecture patterns
- **Node objects own animation state** (`x, y, w, h, rot, tilt, sc, kx, ky`). GSAP tweens those numbers; `render()` writes them to the DOM once per tick. Don't tween `.cloud` styles directly (opacity is the only exception).
- **Slots:** `LAYOUT` has 17 hand-placed slots in a 314×305 frame. With fewer projects, `pickSlots()` picks a spread-out subset (farthest-point from centre, numbered in reading order). More than 17 projects → extras are dropped with a console warning; add slots instead.
- **Sizing (`applyLayout`):** every window takes its cover image's ratio (clamped 0.55–2.4) and the slot's area.
  - Default `CONFIG.layout: "cloud"`: `cloudLayout()` places windows of varied sizes (`cloudScale` 0.8 of the best grid size, `cloudVariety`) at their slots stretched to the screen. It then relaxes them: 300 passes with a gentle pull toward the centre and their slot, then pure separation (stuck pairs alternate push direction), with a shrink only if they truly can't fit (`state.cloudShrink`). Spacing uses window or name width, whichever is wider. Windows rest tilted up to `cloudTilt`°, and the opened one straightens. On phones, names wrap to two lines (max 130px).
  - `layout: "grid"`: `gridLayout()` builds a staggered grid. It picks the column count giving the biggest windows (`gridCols: 0`; 4 on a laptop, 2 on a phone for 7 projects), and takes size variety (`gridVariety`) and offsets from each slot.
  - `layout: "composition"`: the hand-placed group shape (`maxStretch: 1` keeps it), with each window grown until it would touch a neighbour or a neighbour's caption (`fit()`). Windows are much smaller this way. Portrait screens always use the grid.
  - Captions are measured, so re-run `applyLayout` after anything changes their text or font (already done on `document.fonts.ready`).
- **Performance:** `render()` writes styles only when a value changed. While a gallery is open, the cards behind it freeze after 1.8 s (`state.focusAt`), so scrolling the gallery does no animation work.
- **Cover wheel:** wheel events move `wheelTarget` and `cp.v` eases toward it (deltas normalised for Firefox's line mode), springing back after 220 ms idle. A quick upward flick on touch also opens the cover.
- **Open = card grows into `focusRect()`** (below the header, `focusMargin` from the edges), then `#detail` is placed exactly inside its border by `placeDetail()`. The open card doesn't drift or tilt, because the gallery must stay aligned. Change the frame geometry only in `focusRect()`.
- `state.phase` (`intro` → `idle`) and `state.cover` (`open` → `leaving` → `gone`) gate all input; cards can't open during the intro.
- Build DOM with `createElement`/`textContent` (folder names reach the page), not `innerHTML`.
- Tweens on shared elements (e.g. `hint`) use `overwrite: true` so overlapping calls can't fight.
- Commits are the version history ("v2", "v3"); messages are in Spanish.

## Gotchas / tech debt
- **Placeholder copy:** cover name ("Your / Name") and the about text in `index.html`. The header and `<title>` say "El gato malo". Projects have no description/year yet; the gallery head shows only index, title and image count.
- **Git:** originals (`projects/`, `intro_pic/`) are git-ignored and live only on this machine. `media/` + `projects-data.js` are committed, so the site works from a clone, but rebuilding needs the originals. Back them up elsewhere.
- Card size is animated via `width`/`height` (layout every frame while a card opens/closes).
- No lightbox: gallery images are as large as their column (`columns: 3 300px`).
- A11y: focus moves to Close on open and back to the card on close; `#field` is inert while open. `#hint` says "Click"/"Esc" even on touch devices.
- Resizing during the intro doesn't recompute `start`/`cluster` positions.
- `window` `pointerleave` rarely fires, so the cursor-avoidance point can stick after the mouse leaves.
- CDN failure = blank page (no fallback for `gsap`). No SRI hashes.
- `lang="en"`. No meta description/OG tags, no favicon. The README is a single line.
- Windows checkout: git warns about LF→CRLF.
