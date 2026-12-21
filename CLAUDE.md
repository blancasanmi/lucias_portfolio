# CLAUDE.md

Single-page art portfolio ("El gato malo"). Static site: plain HTML/CSS/JS, no framework. The only build step is a Python script that turns the image folders into web images + a data file.

## Design priorities
- **The work is the focal point.** UI is strictly black/white (+ opacity for greys), one typeface (Inter 300/400/500), uppercase micro-labels, 1px lines, no radius. Don't add colour, shadows, gradients or extra fonts.
- **Motion is the identity.** The index rows rise in one after another, the list fades out as a view rises in, the lightbox grows from its thumbnail, pages turn. Keep it calm: small amplitudes, eased curves. Respect `prefers-reduced-motion` in both CSS and JS (`reducedMotion` flag).
- **One viewport, no page scroll** (`html, body { overflow: hidden }`). Everything is fixed/absolute; only the detail view (`#detail`) scrolls.
- **Images:** never stretch. The gallery and the hover preview show every image uncropped at its own ratio (polaroids crop to their window on purpose). Always set `width`/`height` attributes and use `srcset`; lazy-load all but the first few.

## Stack & commands
- Runtime deps are CDN tags in `index.html`: GSAP 3.12.5 (tweens, and `gsap.ticker` for the polaroid drift), StPageFlip (magazines) and Google Fonts Inter.
- **After adding, removing or renaming images: `python tools/build_media.py`** (needs Pillow: `python -m pip install pillow`). It is incremental and prunes orphaned outputs.
- Run: `python -m http.server 8765` (also in `.claude/launch.json` as "portfolio"). Opening `index.html` directly works too, since data is a `<script>`, not a fetch.
- No lint/test tooling.

## Content & media pipeline
- `intro_pic/` — first image becomes the picture on the About page ((00)) and its hover preview.
- `projects/<Folder Name>/` — one folder = one project. Title is derived from the folder name (`_`/`-` → spaces, Title Case). Images are sorted **naturally** (IMG_2 < IMG_10). A file named `COVER` (any case/extension) is the project's cover (`project.cover` = its index; shown on hover in the index) and sorts first unless `tools/order.json` says otherwise. `order.json` (folder name → filenames) sets the page order for the magazines (front cover first, back cover last, following printed page numbers); unlisted files follow. Editing it renames outputs, so those projects re-encode.
- `tools/build_media.py` → `media/<slug>/NNN-<name>-{sm,lg}.webp` (640px / 1600px longest edge, EXIF rotation applied) + `projects-data.js` (`window.PORTFOLIO = { intro, projects: [{ id, title, cover, images: [{ sm, smW, lg, lgW, w, h, box, source }] }] }`). **Never edit `projects-data.js` or `media/` by hand.**
- The script skips empty files, exact duplicates (by content hash) and unreadable images, with a printed note.
- **Orientation:** the EXIF rotation flag is applied automatically. Images whose pixels are stored sideways (no flag) are fixed in `tools/rotations.json` (path inside `projects/` → clockwise degrees), which the build applies as exact quarter turns. Never fix orientation with CSS `rotate`: the box keeps the wrong shape. Editing `rotations.json` makes the next build re-encode everything.
- Originals in `projects/` are huge (~350 MB, some 10 MB JPGs) and git-ignored. The site only ever loads `media/`.

## Code structure
- `index.html` — `.bar` header (name = back to the index), `#index` (`<ol id="index-list">`, rows injected; `inert` while a view is open), `#preview` (hover cover), `#detail` (`role="dialog"`: sticky head + `#about`, `.gallery` or `#magazine`), `#lightbox`.
- `styles.css` — BEM-ish (`.index__row`, `.gallery__item`), tokens in `:root` (`--bar-h`, `--pad`). One breakpoint (600px).
- `script.js` — numbered sections: 1 `DATA`/`PROJECTS`, 2 `CONFIG` (magazines, polaroids, strip speed, preview size), 3 state/DOM + `ITEMS`, 4 helpers, 5 index + hover preview, 6 detail view (`fillDetail`, `openView`, `closeView`, polaroid drift), 7 magazine, 8 lightbox, 9 history, 10 events, 11 start.

## Architecture patterns
- **Index layout:** `ITEMS` = `{ id: "about", about: true }` + `PROJECTS`; row i shows `(0i)` and the title (uppercase via CSS). Each row sets `--i` and the list `--last`; the number gets `margin-left: i·--step` and the title `margin-right: (last−i)·--step`, so both columns step down to the right (the reference design). Only the two spans take the pointer (the row has `pointer-events: none`), so the empty middle doesn't trigger hover. Hovering one row dims the others' spans (`:has()`); the row's own opacity belongs to the GSAP entrance — don't put a CSS transition on it.
- **Index position:** the list sits on the left (`--index-x`) and is narrow (`--index-w`, 520px) so numbers stay close to their titles. **Hover preview:** `showPreview()` sizes `#preview` to the cover's ratio and centres it in the free space right of the list (`CONFIG.preview`: gap, max width, max share of the height); with less than 160px free it doesn't show. Mouse only; covers are preloaded when idle.
- **Detail view:** fixed below the header (`inset: var(--bar-h) 0 0 0`), filled by `fillDetail()`: About (`#about`: intro picture + text), a magazine, a polaroid strip or the masonry gallery. `openView` fades the index out, shows the detail, then staggers in the head and body; `closeView` reverses and puts focus back on the row.
- **Magazine view:** projects whose id (folder-name slug) is in `CONFIG.magazines` (banquete, paraules-perdudes, some-friends-clouds, objetos) open as a flipbook instead of the gallery (`#magazine` inside `#detail.is-magazine`, which stops scrolling). Flipping is **StPageFlip** (`page-flip@2.0.7`, MIT, CDN tag, global `St.PageFlip`): the build stores `box` per image (`content_box()`: where the object sits on the plain background, as fractions) and pages zoom to it (`magImg()`), so the magazine fills the screen. A photo whose box is taller than wide (`isSingle`, ratio < 0.9: a closed cover) is one page; an open spread is cut into two pages. If the first photo is single it is a cover shown alone (`showCover`); a blank page pads before a spread that would otherwise start on a right page; click a page to turn it, drag a corner, swipe, ←/→ keys (`turnPage`); the corner curls when the mouse nears it (`showPageCorners`). `buildBook()` sizes it to the detail view's free space (ratio = the median box ratio of the spreads, always two pages wide, `usePortrait: false`; the counter maps pages → photos via `mag.pageImage`), is re-run on resize at the current page, and `closeView` destroys it. Extras: the hand cursor over a page a click would turn (`.can-turn`, set in `updateCursor`) and a one-time corner peek 1.4 s after opening (`peekMagazine`). Reduced motion: no peek, no corner curl, 250 ms flips.
- **Polaroid strip:** projects in `CONFIG.polaroids` (fotos-portfolio) show one horizontal row of polaroids (`.gallery--polaroid`, `#detail.is-strip`) styled like real ones (cool off-white card, deep bottom strip, photo cropped to a 1.6 window, soft shadow — the one place with off-white/shadow, asked for). It drifts by itself (`CONFIG.stripSpeed`, a `gsap.ticker` callback writing `scrollLeft`) and loops endlessly via a cloned second copy (`aria-hidden`); wheel/touch scrolling pauses the drift for 1.6 s. Each card also sways a few px via CSS (`polaroid-sway`). Reduced motion: no drift, no sway, no clones.
- **History:** `openView` pushes `#<id>` (`#about`, `#banquete`…); Close, Esc and the header name go *back* (`closeFromUI`) so history stays linear, and `popstate` does the change. Loading a URL with `#<id>` opens that view, with the index one step back.
- Build DOM with `createElement`/`textContent` (folder names reach the page), not `innerHTML`.
- Tweens on shared elements (`preview`, `#index`) use `overwrite: true` so overlapping calls can't fight.
- Commits are the version history ("v2", "v3"); messages are in Spanish.

## Gotchas / tech debt
- **Placeholder copy:** the about text in `index.html` (`#about`). The name "Lucía Arias" (header, `<title>`) is real. Projects have no description/year yet; the detail head shows only index, title and image count.
- **Git:** originals (`projects/`, `intro_pic/`) are git-ignored and live only on this machine. `media/` + `projects-data.js` are committed, so the site works from a clone, but rebuilding needs the originals. Back them up elsewhere.
- **Lightbox** (`#lightbox`, section 8): clicking a gallery photo or a polaroid (`img[data-i]`) grows it from its thumbnail to the largest uncropped size (`lbRect`), white background. A "Close ✕" link sits top right; cursors are thin SVG ×/←/→ (data URIs in `styles.css`). The previous/next photos sit right beside the centre one (`lbRect(im, slot, mid)`), so at least a slice shows at each edge (three `.lightbox__img` slots, `lbSlice`); clicking a slice or ←/→ slides the row along (`showLightbox`; jumps of more than one just swap); the middle or Esc closes it (Esc closes only the lightbox, not the project) and it shrinks back to its thumbnail (`thumbFor` picks the visible copy in the polaroid loop). The polaroid drift pauses while it's open. Magazines don't use it.
- A11y: focus moves to Close on open and back to the row on close; `#index` is inert while a view is open.
- CDN failure = blank page (no fallback for `gsap`; without `page-flip` the magazines don't open). No SRI hashes.
- `lang="en"`. No meta description/OG tags, no favicon. The README is a single line.
- **Cache busting:** `index.html` loads `styles.css`, `projects-data.js` and `script.js` with `?v=N`. Bump N whenever those files change, or browsers may mix cached old and new files (this broke the magazines once).
- Windows checkout: git warns about LF→CRLF.
