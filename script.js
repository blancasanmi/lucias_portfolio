/* ==========================================================================
   MINIMAL B&W PORTFOLIO — behaviour
   --------------------------------------------------------------------------
   • Cover: artist name + short presentation. Scroll / swipe / drag / key /
     click slides it up and hands over to the project field.
   • GSAP drives the cover, the intro choreography, the focus/close tweens
     and the ticker.
   • Intro: cards stream in from the top-left, gather in the centre, orbit
     around themselves, then expand into the fixed layout defined in LAYOUT.
   • Idle: each card rests on its own spot and only floats a few pixels.
   • Click: the card is pressed, springs open with a slight tilt, the other
     cards are pushed away like a ripple and settle back on close.
   ========================================================================== */

/* ---------------------------------------------------------------------------
   1. CONTENT — generated into projects-data.js by tools/build_media.py from
      intro_pic/ and projects/<folder>/. Each project:
        { id, title, images: [{ sm, smW, lg, lgW, w, h }] }   images[0] = cover
   --------------------------------------------------------------------------- */
const DATA = window.PORTFOLIO || { intro: null, projects: [] };
const PROJECTS = DATA.projects;

/* ---------------------------------------------------------------------------
   2. LAYOUT — final positions, measured from the reference image.
      Each row is [x, y, width, height] inside a 314 × 305 reference frame.
      The frame is scaled uniformly to fit the viewport.
   --------------------------------------------------------------------------- */
const LAYOUT = [
  [110,  15, 28, 20],
  [210,  22, 32, 42],
  [ 97,  53, 35, 50],
  [128,  52, 22, 28],
  [240,  72, 28, 28],
  [ 57,  93, 26, 35],
  [175, 113, 22, 32],
  [217,  98, 38, 40],
  [ 35, 138, 32, 45],
  [ 90, 150, 18, 30],
  [277, 142, 32, 44],
  [135, 193, 40, 50],
  [220, 172, 26, 35],
  [ 51, 198, 25, 35],
  [229, 228, 34, 44],
  [186, 248, 26, 38],
  [107, 258, 30, 38]
];
const REF = { cx: 157, cy: 140, w: 290, h: 275 };   // centre and extent of the layout

/* With fewer projects than slots, pick slots that are spread out over the
   layout (farthest-point sampling from the slot nearest the centre), then
   number them in reading order. Deterministic: same count → same layout. */
function pickSlots(count) {
  if (count > LAYOUT.length) {
    console.warn(`${count} projects but only ${LAYOUT.length} LAYOUT slots: extra projects are not shown.`);
  }
  const n = Math.min(count, LAYOUT.length);
  const all = LAYOUT.map((_, i) => i);
  if (n === LAYOUT.length) return all;

  const dist = (a, b) => Math.hypot(LAYOUT[a][0] - LAYOUT[b][0], LAYOUT[a][1] - LAYOUT[b][1]);
  const centreDist = (i) => Math.hypot(LAYOUT[i][0] - REF.cx, LAYOUT[i][1] - REF.cy);
  const chosen = [];
  if (n > 0) chosen.push(all.reduce((a, b) => (centreDist(b) < centreDist(a) ? b : a)));
  while (chosen.length < n) {
    let best = -1, bestD = -1;
    for (const i of all) {
      if (chosen.includes(i)) continue;
      const d = Math.min(...chosen.map((c) => dist(i, c)));
      if (d > bestD) { bestD = d; best = i; }
    }
    chosen.push(best);
  }
  return chosen.sort((a, b) => LAYOUT[a][1] - LAYOUT[b][1] || LAYOUT[a][0] - LAYOUT[b][0]);
}

/* ---------------------------------------------------------------------------
   3. CONFIG
   --------------------------------------------------------------------------- */
const CONFIG = {
  topInset: 80,        // keeps cards clear of the header (phones: 64)
  bottomInset: 64,     // keeps captions clear of the hint (phones: 56)
  captionSpace: 26,    // room under each window for its caption (px)
  minSide: 40,         // smallest card side (px)
  maxCardShare: 0.42,  // a window's longest side is at most this share of the free area
  layout: "cloud",     // "cloud": loose, irregular cluster of varied sizes (settled so nothing touches)
                       // "grid": staggered grid, windows as large as the screen allows
                       // "composition": the hand-placed LAYOUT shape (smaller windows; portrait screens use the grid)
  cloudScale: 0.8,     // cloud window size relative to the biggest grid window
  cloudVariety: 0.4,   // how much cloud window sizes differ (0 = all alike)
  cloudGap: 1.6,       // cloud spacing, as a multiple of the normal gap between windows
  cloudTilt: 1.6,      // max resting tilt of a cloud window (deg); 0 = all straight
  gridCols: 0,         // grid columns; 0 = pick the count that gives the biggest windows
  gridVariety: 0.14,   // how much window sizes vary in the grid (0 = all fill their cell)
  maxStretch: 1,       // composition only: 1 = keep the group's shape, centred; >1 lets it stretch to fill the screen
  focusMargin: 28,     // gap between the opened card and the viewport edges (px)
  float: 4,            // idle float amplitude (px) — keep small for a calm look
  follow: 0.08,        // how quickly cards settle onto their target (0–1)
  cursorRadius: 130,   // cursor avoidance range (px)
  cursorPush: 12,      // max sideways nudge from the cursor (px)

  pressScale: 0.93,    // card scale while the pointer is held down
  ripplePush: 36,      // max distance other cards are pushed when one opens (px)
  coverLeaveAt: 0.2    // cover progress (0–1) past which it finishes sliding off
};

/* ---------------------------------------------------------------------------
   4. STATE & DOM
   --------------------------------------------------------------------------- */
const field = document.getElementById("field");
const bar = document.querySelector(".bar");
const detail = {
  root:  document.getElementById("detail"),
  index: document.getElementById("detail-index"),
  title: document.getElementById("detail-title"),
  meta:  document.getElementById("detail-meta"),
  gallery: document.getElementById("detail-gallery"),
  close: document.getElementById("detail-close")
};
const cover = {
  root:  document.getElementById("cover"),
  inner: document.getElementById("cover-inner"),
  lines: document.querySelectorAll(".cover__name .line > span"),
  pic:   document.getElementById("cover-pic"),
  about: document.getElementById("cover-about"),
  cue:   document.getElementById("cover-cue")
};
const hint = document.getElementById("hint");
document.getElementById("project-count").textContent =
  `(${String(PROJECTS.length).padStart(2, "0")})`;

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let W = window.innerWidth;
let H = window.innerHeight;
let cx = W / 2;
let cy = H / 2;

const pointer = { x: -9999, y: -9999 };
// phase: "intro" (cards arriving / waiting for the cover) → "idle"
// cover: "open" → "leaving" → "gone"
const state = { phase: "intro", cover: "open", focus: null, focusAt: 0, floatK: 0 };
const nodes = [];

/* ---------------------------------------------------------------------------
   5. HELPERS
   --------------------------------------------------------------------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeInOut = gsap.parseEase("power3.inOut");
const easeOut = gsap.parseEase("power3.out");

/** Size and home position of every card for the current viewport.
    The slots' arrangement is stretched to fill the free area (width and height
    separately, within CONFIG.maxStretch), then every window is made as large as
    it can be without touching a neighbour or its caption. Each window takes the
    aspect ratio of its cover image, so covers are barely cropped. */
function applyLayout() {
  if (!nodes.length) return;
  const phone = W < 600;
  const pad = phone ? 16 : 40;
  const gap = phone ? 12 : 22;                          // min space between windows
  const cap = phone ? CONFIG.captionSpace + 12 : CONFIG.captionSpace;   // phone names can wrap to two lines
  const top = phone ? 64 : CONFIG.topInset;
  const bottom = phone ? 56 : CONFIG.bottomInset;
  const box = { x0: pad, y0: top, w: W - pad * 2, h: H - top - bottom };

  // window shapes in slot units: the slot's area, the cover image's ratio
  const shapes = nodes.map((n) => {
    const [, , lw, lh] = LAYOUT[n.slot];
    const im = n.project.images[0];
    const r = clamp(im.w / im.h, 0.55, 2.4);             // follow the cover's shape, so it is barely cropped
    return { w: Math.sqrt(lw * lh * r), h: Math.sqrt((lw * lh) / r) };
  });
  const lxs = nodes.map((n) => LAYOUT[n.slot][0]);
  const lys = nodes.map((n) => LAYOUT[n.slot][1]);
  const spanX = Math.max(...lxs) - Math.min(...lxs) || 1;
  const spanY = Math.max(...lys) - Math.min(...lys) || 1;
  const maxSide = Math.max(...shapes.map((s) => Math.max(s.w, s.h)));
  const kCap = (Math.min(box.w, box.h) * CONFIG.maxCardShare) / maxSide;
  const stretch = CONFIG.maxStretch;
  const capW = nodes.map((n) => n.el.querySelector(".cloud__caption").offsetWidth);   // names can be wider than windows

  if (CONFIG.layout === "cloud") return cloudLayout(box, gap, cap, shapes, lxs, lys, spanX, spanY);
  if (CONFIG.layout === "grid" || H > W * 1.15) return gridLayout(box, gap, cap, shapes, lxs, lys, spanX, spanY);

  // centres for a given window scale k: biggest window half-size kept inside the box
  const place = (k) => {
    const hw = Math.max(...shapes.map((s) => s.w)) * k / 2;
    const hh = Math.max(...shapes.map((s) => s.h)) * k / 2;
    let sx = Math.max(0, box.w - hw * 2) / spanX;
    let sy = Math.max(0, box.h - hh * 2 - cap) / spanY;
    sx = Math.min(sx, sy * stretch);                     // keep the composition recognisable
    sy = Math.min(sy, sx * stretch);
    const ox = box.x0 + box.w / 2 - ((Math.min(...lxs) + Math.max(...lxs)) / 2) * sx;
    const oy = box.y0 + (box.h - cap) / 2 - ((Math.min(...lys) + Math.max(...lys)) / 2) * sy;
    return lxs.map((lx, i) => ({ x: ox + lx * sx, y: oy + lys[i] * sy }));
  };
  // per-window scale: each grows until it would touch its nearest neighbour
  // (for every pair, both scales stay under the pair's shared limit, so no two
  // windows or captions overlap, and windows with room around them get bigger)
  const fit = (pos) => shapes.map((si, i) => {
    let k = kCap;
    shapes.forEach((sj, j) => {
      if (i === j) return;
      const dx = Math.abs(pos[i].x - pos[j].x), dy = Math.abs(pos[i].y - pos[j].y);
      // side by side only works if the two names fit between the centres too
      // (only matters for windows roughly level with each other)
      const namesClash = dy < cap * 3 && dx - gap < (capW[i] + capW[j]) / 2;
      const kx = namesClash ? -Infinity : (dx - gap) / ((si.w + sj.w) / 2);
      const ky = (dy - gap - cap) / ((si.h + sj.h) / 2);
      k = Math.min(k, Math.max(kx, ky));
    });
    return Math.max(k, 0);
  });

  // bigger windows push the centres inwards, so settle the scale by iterating
  let kMax = kCap;
  for (let it = 0; it < 12; it++) kMax = Math.min(kMax, (kMax + Math.max(...fit(place(kMax)))) / 2);
  const pos = place(kMax);
  const ks = fit(pos).map((k) => Math.min(k, kMax));      // smaller windows only add space

  nodes.forEach((n, i) => {
    n.baseW = Math.max(CONFIG.minSide, shapes[i].w * ks[i]);
    n.baseH = Math.max(CONFIG.minSide, shapes[i].h * ks[i]);
    n.home = pos[i];
    if (n !== state.focus) { n.w = n.baseW; n.h = n.baseH; }
  });
}

/** Cloud: windows of clearly different sizes start from their hand-placed slots
    (stretched to the screen's shape), then a short relaxation pushes apart any
    that touch (caption included) and draws the group loosely together. If they
    can't all fit, everything shrinks a little and settles again. Deterministic:
    the same screen always gives the same cloud. */
function cloudLayout(box, gap, cap, shapes, lxs, lys, spanX, spanY) {
  const N = nodes.length;
  const g = gap * CONFIG.cloudGap;
  let best = 0;
  for (let c = 1; c <= N; c++) best = Math.max(best, gridWindowWidth(c, box, gap, cap));
  const maxArea = Math.max(...shapes.map((s) => s.w * s.h));
  const minLx = Math.min(...lxs), minLy = Math.min(...lys);
  const v = CONFIG.cloudVariety;

  // sizes: area from the grid's best window, varied by slot size and a fixed per-card wobble
  const base = shapes.map((s, i) => {
    const r = s.w / s.h;
    const wobble = (i * 0.618034 + 0.3) % 1;
    const f = CONFIG.cloudScale * (1 - v + v * (0.5 * Math.sqrt((s.w * s.h) / maxArea) + 0.5 * wobble));
    const area = ((best * best) / 1.33) * f * f;
    let w = Math.sqrt(area * r), h = w / r;
    if (w > box.w * 0.9) { w = box.w * 0.9; h = w / r; }
    if (h > box.h * 0.55) { h = box.h * 0.55; w = h * r; }
    return { w, h };
  });

  const cx0 = box.x0 + box.w / 2, cy0 = box.y0 + (box.h - cap) / 2;
  const capW = nodes.map((n) => n.el.querySelector(".cloud__caption").offsetWidth);
  let dims, pos;
  for (let shrink = 1; shrink > 0.4; shrink *= 0.95) {
    state.cloudShrink = shrink;
    // spacing width: the window or its name, whichever is wider
    dims = base.map((d, i) => ({ w: d.w * shrink, h: d.h * shrink, sw: Math.max(d.w * shrink, capW[i]) }));
    // start where the hand-placed composition puts them, stretched to the box
    pos = lxs.map((lx, i) => ({
      x: box.x0 + box.w * (0.1 + 0.8 * (lx - minLx) / spanX),
      y: box.y0 + (box.h - cap) * (0.1 + 0.8 * (lys[i] - minLy) / spanY)
    }));
    const home = pos.map((p) => ({ ...p }));

    // first settle with gentle pulls, then only separate: the pulls would keep
    // re-creating tiny overlaps and force a needless shrink
    const PULL_ITERS = 300, MAX_ITERS = 1500;
    const pull = H > W ? 0.0015 : 0.004;               // tall screens: spread out more
    let clash = true;
    for (let it = 0; it < MAX_ITERS; it++) {
      if (it >= PULL_ITERS && !clash) break;
      clash = false;
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          const a = pos[i], b = pos[j];
          // each window's box runs from its top to the bottom of its caption
          const ox = (dims[i].sw + dims[j].sw) / 2 + g - Math.abs(a.x - b.x);
          const ay = a.y + cap / 2, by = b.y + cap / 2;
          const oy = (dims[i].h + dims[j].h) / 2 + cap + g - Math.abs(ay - by);
          if (ox <= 0 || oy <= 0) continue;
          clash = true;
          // push along the shallower overlap; if that keeps failing (pinned to an
          // edge), alternate directions so the pair can slip past the other way
          const stuck = it > PULL_ITERS + 150 && (i + j + it) % 2 === 0;
          if ((ox < oy) !== stuck) {
            const s = (a.x < b.x || (a.x === b.x && i < j) ? -1 : 1) * (ox / 2 + 0.5);
            a.x += s; b.x -= s;
          } else {
            const s = (a.y < b.y || (a.y === b.y && i < j) ? -1 : 1) * (oy / 2 + 0.5);
            a.y += s; b.y -= s;
          }
        }
      }
      pos.forEach((p, i) => {
        if (it < PULL_ITERS) {
          // loosely drawn together, loosely held near the hand-placed spot
          p.x += (cx0 - p.x) * pull + (home[i].x - p.x) * 0.006;
          p.y += (cy0 - p.y) * pull + (home[i].y - p.y) * 0.006;
        }
        p.x = clamp(p.x, box.x0 + dims[i].sw / 2, box.x0 + box.w - dims[i].sw / 2);
        p.y = clamp(p.y, box.y0 + dims[i].h / 2, box.y0 + box.h - dims[i].h / 2 - cap);
      });
    }
    if (!clash) break;
  }

  nodes.forEach((n, i) => {
    n.baseW = Math.max(CONFIG.minSide, dims[i].w);
    n.baseH = Math.max(CONFIG.minSide, dims[i].h);
    n.home = pos[i];
    n.restTilt = CONFIG.cloudTilt * Math.sin(i * 2.1 + 0.7);   // fixed, gentle, alternating
    if (n !== state.focus) { n.w = n.baseW; n.h = n.baseH; }
  });
}

/** Window width that fits a cell of the given column count (typical 4:3 cover). */
function gridWindowWidth(cols, box, gap, cap) {
  const rows = Math.ceil(nodes.length / cols);
  return Math.min(box.w / cols - gap, (box.h / rows - gap - cap) * 1.33);
}

/** Staggered grid: the column count that gives the biggest windows (4 on a
    laptop, 2 on a phone for 7 projects). Each window fills most of its cell in
    its cover's ratio, with size and offset taken from its LAYOUT slot so the
    grid still looks scattered. */
function gridLayout(box, gap, cap, shapes, lxs, lys, spanX, spanY) {
  let cols = CONFIG.gridCols;
  if (!cols) {
    cols = 1;
    for (let c = 2; c <= nodes.length; c++) {
      if (gridWindowWidth(c, box, gap, cap) > gridWindowWidth(cols, box, gap, cap)) cols = c;
    }
  }
  cols = Math.min(cols, nodes.length);
  const rows = Math.ceil(nodes.length / cols);
  const cellW = box.w / cols;
  const cellH = box.h / rows;
  const minLx = Math.min(...lxs), minLy = Math.min(...lys);
  const maxArea = Math.max(...shapes.map((s) => s.w * s.h));

  nodes.forEach((n, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, nodes.length - row * cols);   // a short last row is centred
    const col = i % cols + (cols - inRow) / 2;
    const r = shapes[i].w / shapes[i].h;
    const v = CONFIG.gridVariety;
    const f = 1 - v + v * Math.sqrt((shapes[i].w * shapes[i].h) / maxArea);   // bigger slot, bigger window
    let w = Math.min(cellW - gap, (cellH - gap - cap) * r) * f;
    let h = w / r;
    const slackX = cellW - gap - w, slackY = cellH - gap - cap - h;
    const fx = (lxs[i] - minLx) / spanX - 0.5;                  // −0.5…0.5 from the slot's position
    const fy = (lys[i] - minLy) / spanY - 0.5;
    n.baseW = Math.max(CONFIG.minSide, w);
    n.baseH = Math.max(CONFIG.minSide, h);
    n.home = {
      x: box.x0 + (col + 0.5) * cellW + fx * slackX,
      y: box.y0 + row * cellH + (cellH - cap) / 2 + fy * slackY * 0.8
    };
    if (n !== state.focus) { n.w = n.baseW; n.h = n.baseH; }
  });
}

/** Rect of the opened card: a large frame under the header that holds the gallery. */
function focusRect() {
  const m = W < 600 ? 12 : CONFIG.focusMargin;
  const top = W < 600 ? 48 : 60;           // clears the fixed header
  const r = { x: m, y: top, w: W - m * 2, h: H - top - m };
  r.cx = r.x + r.w / 2;
  r.cy = r.y + r.h / 2;
  return r;
}
const focusSize = focusRect;

/** The gallery sits exactly inside the opened frame's 1px border. */
function placeDetail() {
  const r = focusRect();
  Object.assign(detail.root.style, {
    left: `${r.x + 1}px`, top: `${r.y + 1}px`,
    width: `${r.w - 2}px`, height: `${r.h - 2}px`
  });
}

const pad2 = (n) => String(n).padStart(2, "0");

/* ---------------------------------------------------------------------------
   6. BUILD THE CARDS
   Each node carries a few extra animatable values besides x / y / w / h:
     rot   – rotation tween (deg), used when a card opens
     tilt  – rotation that follows the cursor on the open card (deg)
     sc    – scale, used for the press / release spring
     kx,ky – extra offset, used for the ripple when another card opens
   --------------------------------------------------------------------------- */
function buildNodes() {
  const slots = pickSlots(PROJECTS.length);
  PROJECTS.slice(0, slots.length).forEach((project, i) => {
    const el = document.createElement("button");
    el.className = "cloud";
    el.type = "button";
    el.setAttribute("aria-label", `Open ${project.title}`);

    // window: the first image of the folder, cropped to the card; name below it
    const frame = document.createElement("span");
    frame.className = "cloud__frame";
    const cover = project.images[0];
    const img = document.createElement("img");
    img.className = "cloud__img";
    img.src = cover.sm;
    img.width = cover.smW;
    img.height = Math.round(cover.smW * cover.h / cover.w);
    img.alt = "";
    img.decoding = "async";
    img.draggable = false;
    frame.appendChild(img);

    const caption = document.createElement("span");
    caption.className = "cloud__caption";
    const num = document.createElement("span");
    num.className = "cloud__num";
    num.textContent = pad2(i + 1);
    const title = document.createElement("span");
    title.className = "cloud__title";
    title.textContent = project.title;
    caption.append(num, title);

    el.append(frame, caption);
    field.appendChild(el);

    const node = {
      project, el, index: i, slot: slots[i],
      x: cx, y: cy,
      w: 0, h: 0, baseW: 0, baseH: 0,
      lastW: "", lastH: "", lastT: "",
      home: { x: cx, y: cy },
      rot: 0, tilt: 0, sc: 1, kx: 0, ky: 0,
      phase: (i * 2.399) % (Math.PI * 2)   // fixed per-card phase for the idle float
    };

    el.addEventListener("click", (e) => {
      e.stopPropagation();
      if (state.focus === node) return;
      openProject(node);
    });

    // press feedback: the card sinks under the finger / cursor, then springs back
    el.addEventListener("pointerdown", () => {
      if (reducedMotion || state.phase !== "idle" || state.focus === node) return;
      gsap.to(node, { sc: CONFIG.pressScale, duration: 0.14, ease: "power2.out", overwrite: "auto" });
    });
    const release = () => {
      if (node.sc === 1) return;
      gsap.to(node, { sc: 1, duration: 0.9, ease: "elastic.out(1, 0.5)", overwrite: "auto" });
    };
    ["pointerup", "pointerleave", "pointercancel"].forEach((t) => el.addEventListener(t, release));

    nodes.push(node);
  });
  applyLayout();
}

/* ---------------------------------------------------------------------------
   7. INTRO
      arrive from top-left → gather in centre → orbit → expand
      (prepared right away so the cards wait off-screen behind the cover,
       played when the cover starts leaving)
   --------------------------------------------------------------------------- */
const M = { arrive: 0, theta: 0, orbitR: 0, expand: 0 };

function introPosition(n) {
  const last = Math.max(1, nodes.length - 1);
  const k = n.index / last;

  // 1) arrive: each card follows the same diagonal path, one after another
  const ap = easeInOut(clamp(M.arrive * 1.55 - k * 0.55, 0, 1));
  let x = n.start.x + (n.cluster.x - n.start.x) * ap;
  let y = n.start.y + (n.cluster.y - n.start.y) * ap;

  // 2) orbit around the centre
  const a = n.angle + M.theta;
  x += Math.cos(a) * M.orbitR;
  y += Math.sin(a) * M.orbitR;

  // 3) expand into the final layout
  const e = easeOut(clamp(M.expand * 1.4 - k * 0.4, 0, 1));
  return { x: x + (n.home.x - x) * e, y: y + (n.home.y - y) * e };
}

function finishIntro() {
  state.phase = "idle";
  gsap.to(state, { floatK: 1, duration: 2, ease: "power1.inOut" });
  gsap.to(hint, { opacity: 0.6, overwrite: true, duration: 1 });
}

/** Compute start / cluster positions. Cards wait off-screen until playIntro(). */
function prepareIntro() {
  nodes.forEach((n) => {
    const k = n.index / Math.max(1, nodes.length - 1);
    n.angle = (n.index / nodes.length) * Math.PI * 2 - Math.PI / 2;
    // start beyond the top-left corner; later cards start further back along the diagonal
    n.start = { x: -n.baseW - 60 - k * W * 0.25, y: -n.baseH - 60 - k * H * 0.25 };
    // tight cluster in the centre
    const off = (n.index % 3) * 7;
    n.cluster = { x: cx + Math.cos(n.angle) * off, y: cy + Math.sin(n.angle) * off };
  });

  if (reducedMotion) {
    nodes.forEach((n) => { n.x = n.home.x; n.y = n.home.y; });
    state.phase = "idle";
    state.floatK = 0;
  }
}

function playIntro() {
  if (reducedMotion) {
    gsap.to(hint, { opacity: 0.6, overwrite: true, duration: 0.6 });
    return;
  }

  const R = Math.min(W, H) * 0.22;   // orbit radius

  const tl = gsap.timeline({ onComplete: finishIntro });
  tl.to(M, { arrive: 1, duration: 2.2, ease: "none" })
    .addLabel("orbit")
    .to(M, { orbitR: R, duration: 0.7, ease: "power2.out" }, "orbit")
    .to(M, { theta: Math.PI * 2, duration: 2.6, ease: "sine.inOut" }, "orbit")
    .to(M, { orbitR: 0, duration: 0.7, ease: "power2.in" }, "orbit+=1.9")
    .to(M, { expand: 1, duration: 2.2, ease: "none" }, ">+0.05");
}

/* ---------------------------------------------------------------------------
   8. COVER — name + presentation, slides up to reveal the field
      cp.v is the slide progress: 0 = covering the screen, 1 = fully gone.
      The inner content lags behind the sheet for a little parallax.
   --------------------------------------------------------------------------- */
const cp = { v: 0 };

function applyCover() {
  gsap.set(cover.root, { yPercent: -cp.v * 100 });
  gsap.set(cover.inner, { yPercent: cp.v * 35 });
}

/** Entrance of the cover itself: name lines rise from their masks, then text and cue fade in. */
function setupCoverPic() {
  const p = DATA.intro;
  if (!p) return;
  cover.pic.src = p.sm;
  cover.pic.srcset = `${p.sm} ${p.smW}w, ${p.lg} ${p.lgW}w`;
  cover.pic.sizes = "180px";
  cover.pic.width = p.w;
  cover.pic.height = p.h;
  cover.pic.hidden = false;
}

function introCover() {
  if (reducedMotion) return;
  gsap.set(cover.lines, { yPercent: 110 });
  gsap.set([cover.about, cover.cue], { autoAlpha: 0 });
  gsap.set(cover.pic, { autoAlpha: 0, clipPath: "inset(100% 0 0 0)" });
  gsap.timeline({ delay: 0.25 })
    .to(cover.lines, { yPercent: 0, duration: 1.4, ease: "expo.out", stagger: 0.12 })
    .to(cover.pic, { autoAlpha: 1, clipPath: "inset(0% 0 0 0)", duration: 1.2, ease: "expo.out" }, "-=1.1")
    .to(cover.about, { autoAlpha: 1, y: 0, duration: 0.9, ease: "power3.out" }, "-=0.9")
    .to(cover.cue, { autoAlpha: 1, duration: 0.8, ease: "power2.out" }, "-=0.5");
}

function springCoverBack() {
  if (state.cover !== "open") return;
  gsap.to(cp, { v: 0, duration: 0.8, ease: "elastic.out(1, 0.6)", onUpdate: applyCover, overwrite: true });
}

function leaveCover() {
  if (state.cover !== "open") return;
  state.cover = "leaving";

  const dur = reducedMotion ? 0.4 : 1.4;
  gsap.to(cp, {
    v: 1, duration: dur, ease: "power4.inOut", overwrite: true,
    onUpdate: applyCover,
    onComplete: () => {
      state.cover = "gone";
      cover.root.style.visibility = "hidden";
      cover.root.setAttribute("aria-hidden", "true");
    }
  });

  field.inert = false;
  gsap.to(bar, { opacity: 1, duration: 1, delay: dur * 0.6 });
  // the cards start arriving once the sheet is mostly out of the way
  gsap.delayedCall(dur * 0.5, playIntro);
}

/* wheel / trackpad: each event moves a target; the sheet eases toward it
   instead of jumping, finishes past the threshold, otherwise springs back */
let wheelTarget = 0;
let wheelTimer = 0;
window.addEventListener("wheel", (e) => {
  if (state.cover !== "open") return;
  // Firefox reports lines/pages instead of pixels
  const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1);
  if (!wheelTimer) wheelTarget = cp.v;                  // new gesture starts from where the sheet is
  wheelTarget = clamp(wheelTarget + clamp(px, -120, 120) / (H * 0.9), 0, 1);
  clearTimeout(wheelTimer);
  if (wheelTarget >= CONFIG.coverLeaveAt) { wheelTimer = 0; leaveCover(); return; }
  gsap.to(cp, { v: wheelTarget, duration: 0.45, ease: "power3.out", onUpdate: applyCover, overwrite: true });
  wheelTimer = setTimeout(() => { wheelTimer = 0; springCoverBack(); }, 220);
}, { passive: true });

/* pointer drag / touch swipe: the sheet follows the finger; a quick flick up also opens */
let drag = null;
cover.root.addEventListener("pointerdown", (e) => {
  if (state.cover !== "open" || e.target.closest("button")) return;
  drag = { y: e.clientY, v: cp.v, lastY: e.clientY, lastT: e.timeStamp, vel: 0 };
  cover.root.setPointerCapture(e.pointerId);
  gsap.killTweensOf(cp);
});
cover.root.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dt = e.timeStamp - drag.lastT;
  if (dt > 0) drag.vel = drag.vel * 0.6 + ((drag.lastY - e.clientY) / dt) * 0.4;   // px/ms, up = positive
  drag.lastY = e.clientY;
  drag.lastT = e.timeStamp;
  cp.v = clamp(drag.v + (drag.y - e.clientY) / (H * 0.6), 0, 1);
  applyCover();
});
const endDrag = () => {
  if (!drag) return;
  const flick = drag.vel > 0.5;
  drag = null;
  if (cp.v >= 0.18 || flick) leaveCover(); else springCoverBack();
};
cover.root.addEventListener("pointerup", endDrag);
cover.root.addEventListener("pointercancel", endDrag);

/* click on the cue, or keyboard */
cover.cue.addEventListener("click", leaveCover);
window.addEventListener("keydown", (e) => {
  if (state.cover !== "open") return;
  if (["ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) {
    e.preventDefault();
    leaveCover();
  }
});

/* ---------------------------------------------------------------------------
   9. FRAME STEP (called every frame by gsap.ticker)
   --------------------------------------------------------------------------- */
function step(time, deltaTime) {
  const dt = Math.min(deltaTime, 50) / 16.667;   // normalise to 60fps
  const focus = state.focus;

  if (state.phase === "intro") {
    for (const n of nodes) {
      if (reducedMotion) break;
      const p = introPosition(n);
      n.x = p.x;
      n.y = p.y;
    }
  } else {
    const k = 1 - Math.pow(1 - CONFIG.follow, dt);
    const float = CONFIG.float * state.floatK * (focus ? 0.3 : 1);
    // once the gallery frame has settled, the cards hidden behind it stop moving,
    // so the page does no work while the gallery scrolls
    const frozen = focus && time - state.focusAt > 1.8;

    for (const n of nodes) {
      if (frozen && n !== focus) continue;
      let tx, ty, tiltTarget = 0;

      if (n === focus) {
        // the open card holds the gallery, so it settles into its frame and stays still
        const r = focusRect();
        tx = r.cx;
        ty = r.cy;
      } else {
        tiltTarget = reducedMotion ? 0 : n.restTilt || 0;     // cloud windows rest slightly askew
        // very small, slow float around the home position
        tx = n.home.x + Math.sin(time * 0.35 + n.phase) * float;
        ty = n.home.y + Math.cos(time * 0.30 + n.phase * 1.3) * float;

        // soft nudge away from the cursor
        if (!focus) {
          const dx = n.x - pointer.x, dy = n.y - pointer.y;
          const d = Math.hypot(dx, dy) || 0.001;
          const range = CONFIG.cursorRadius + Math.max(n.w, n.h) / 2;
          if (d < range) {
            const f = 1 - d / range;
            tx += (dx / d) * f * CONFIG.cursorPush;
            ty += (dy / d) * f * CONFIG.cursorPush;
          }
        }
      }

      n.x += (tx - n.x) * k;
      n.y += (ty - n.y) * k;
      n.tilt += (tiltTarget - n.tilt) * k;
    }
  }

  render();
}

/** Write positions/sizes to the DOM, only where they changed (a settled card costs nothing). */
function render() {
  for (const n of nodes) {
    const w = n.w.toFixed(1), h = n.h.toFixed(1);
    if (w !== n.lastW || h !== n.lastH) {
      n.el.style.width = w + "px";
      n.el.style.height = h + "px";
      n.lastW = w;
      n.lastH = h;
    }
    const t =
      `translate3d(${(n.x + n.kx - n.w / 2).toFixed(1)}px, ${(n.y + n.ky - n.h / 2).toFixed(1)}px, 0) ` +
      `rotate(${(n.rot + n.tilt).toFixed(2)}deg) scale(${n.sc.toFixed(3)})`;
    if (t !== n.lastT) {
      n.el.style.transform = t;
      n.lastT = t;
    }
  }
}

/* ---------------------------------------------------------------------------
   10. FOCUS / CLOSE
   --------------------------------------------------------------------------- */
/** Header + one <figure> per image. Images keep their own aspect ratio
    (width/height attributes reserve the space) and load lazily. */
function fillDetail(node) {
  const p = node.project;
  detail.index.textContent = `${pad2(node.index + 1)} / ${pad2(nodes.length)}`;
  detail.title.textContent = p.title;
  detail.meta.textContent = `${p.images.length} ${p.images.length === 1 ? "image" : "images"}`;

  detail.gallery.replaceChildren(...p.images.map((im, i) => {
    const fig = document.createElement("figure");
    fig.className = "gallery__item";
    const img = document.createElement("img");
    img.src = im.lg;
    img.srcset = `${im.sm} ${im.smW}w, ${im.lg} ${im.lgW}w`;
    img.sizes = "(max-width: 600px) 92vw, (max-width: 1100px) 45vw, 30vw";
    img.width = im.w;
    img.height = im.h;
    img.alt = `${p.title}, image ${i + 1} of ${p.images.length}`;
    img.loading = i < 6 ? "eager" : "lazy";
    img.decoding = "async";
    fig.appendChild(img);
    return fig;
  }));
  detail.root.scrollTop = 0;
}

function openProject(node) {
  if (state.phase !== "idle") return;   // ignore clicks during the intro

  if (state.focus && state.focus !== node) releaseFocus(state.focus, true);

  state.focus = node;
  state.focusAt = gsap.ticker.time;
  fillDetail(node);

  node.el.classList.add("is-focused");
  node.el.style.zIndex = 5;
  field.inert = true;                   // keep Tab inside the gallery
  const size = focusSize();

  // the card springs open with a small overshoot and a brief settling tilt
  gsap.killTweensOf(node, "w,h,rot");
  gsap.to(node, { w: size.w, h: size.h, duration: 1.1, delay: 0.05, ease: reducedMotion ? "expo.out" : "back.out(1.15)" });
  if (!reducedMotion) {
    gsap.fromTo(node,
      { rot: (Math.random() < 0.5 ? -1 : 1) * 3 },
      { rot: 0, duration: 1.0, ease: "elastic.out(1, 0.6)" }
    );
  }

  // the other cards: dim, and get pushed away from the opened one like a ripple
  nodes.forEach((n) => {
    if (n === node) return;
    gsap.to(n.el, { opacity: 0.18, duration: 0.6, ease: "power2.out" });
    if (reducedMotion) return;
    const dx = n.home.x - node.home.x, dy = n.home.y - node.home.y;
    const d = Math.hypot(dx, dy) || 1;
    const reach = Math.max(W, H) * 0.6;
    const mag = (0.35 + 0.65 * Math.max(0, 1 - d / reach)) * CONFIG.ripplePush;
    gsap.to(n, {
      kx: (dx / d) * mag, ky: (dy / d) * mag,
      duration: 1.1, ease: "back.out(2.2)",
      delay: Math.min(d / Math.max(W, H), 1) * 0.25,   // wave travels outward
      overwrite: "auto"
    });
  });
  gsap.to(hint, { opacity: 0, overwrite: true, duration: 0.3 });

  // gallery: appears once the frame has opened; header first, then the images rise
  const parts = [...detail.root.querySelector(".detail__head").children, detail.gallery];
  detail.root.setAttribute("aria-hidden", "false");
  placeDetail();
  gsap.killTweensOf([detail.root, ...parts]);
  gsap.set(detail.root, { autoAlpha: 1 });
  gsap.fromTo(parts,
    { autoAlpha: 0, y: 18 },
    { autoAlpha: 1, y: 0, duration: 0.8, delay: reducedMotion ? 0.2 : 0.7, ease: "power3.out", stagger: 0.06 }
  );
  // focus Close once it is visible (hidden elements can't take focus)
  gsap.delayedCall(reducedMotion ? 0.5 : 1.0, () => { if (state.focus === node) detail.close.focus({ preventScroll: true }); });
}

function releaseFocus(node, instant = false) {
  node.el.classList.remove("is-focused");
  node.el.style.zIndex = "";
  gsap.to(node, {
    w: node.baseW, h: node.baseH, rot: 0,
    duration: instant ? 0.4 : 0.9, ease: "power3.inOut"
  });
}

function closeProject() {
  const node = state.focus;
  if (!node) return;

  gsap.killTweensOf(detail.root);
  gsap.to(detail.root, { autoAlpha: 0, duration: 0.3, ease: "power2.in" });
  detail.root.setAttribute("aria-hidden", "true");

  releaseFocus(node);
  state.focus = null;
  field.inert = false;
  node.el.focus({ preventScroll: true });   // back to the card that was opened

  nodes.forEach((n) => {
    gsap.to(n.el, { opacity: 1, duration: 0.8, ease: "power2.out" });
    // pushed cards spring back to their spots
    gsap.to(n, { kx: 0, ky: 0, duration: 1.3, delay: 0.1, ease: "elastic.out(1, 0.5)", overwrite: "auto" });
  });
  gsap.to(hint, { opacity: 0.6, overwrite: true, duration: 0.8, delay: 0.5 });
}

/* ---------------------------------------------------------------------------
   11. EVENTS
   --------------------------------------------------------------------------- */
window.addEventListener("pointermove", (e) => { pointer.x = e.clientX; pointer.y = e.clientY; });
window.addEventListener("pointerleave", () => { pointer.x = pointer.y = -9999; });

document.addEventListener("click", (e) => {
  if (!state.focus) return;
  if (detail.root.contains(e.target)) return;
  closeProject();
});

detail.close.addEventListener("click", (e) => { e.stopPropagation(); closeProject(); });
window.addEventListener("keydown", (e) => { if (e.key === "Escape") closeProject(); });

window.addEventListener("resize", () => {
  W = window.innerWidth;
  H = window.innerHeight;
  cx = W / 2;
  cy = H / 2;
  applyLayout();
  if (state.focus) {
    const size = focusSize();
    state.focus.w = size.w;
    state.focus.h = size.h;
    placeDetail();
  }
});

/* ---------------------------------------------------------------------------
   12. START
   --------------------------------------------------------------------------- */
setupCoverPic();
buildNodes();
// caption widths change once Inter has loaded: lay out again with the real widths
if (document.fonts) document.fonts.ready.then(applyLayout);
prepareIntro();
applyCover();
introCover();
gsap.ticker.add(step);   // GSAP's ticker passes (time in seconds, deltaTime in ms)