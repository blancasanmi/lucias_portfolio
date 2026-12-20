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
        { id, title, cover, images: [...] }   images[cover] = card cover (COVER file)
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
  sameSize: true,      // every window has exactly the same size and shape (covers are cropped to fit)
  cardRatio: 1.5,      // width / height of every window when sameSize is on (3:2)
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
  coverLeaveAt: 0.2,   // cover progress (0–1) past which it finishes sliding off

  // projects (ids = slugs of the folder names) that open as a magazine instead of a gallery
  magazines: ["banquete", "paraules-perdudes", "some-friends-clouds", "objetos"],
  pageTurn: 0.9,       // seconds for one page turn
  // projects shown inside as a horizontal strip of polaroids
  polaroids: ["fotos-portfolio"],
  stripSpeed: 26       // px per second the polaroid strip drifts by itself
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
const mag = {
  root:   document.getElementById("magazine"),
  stage:  document.getElementById("magazine-stage"),
  count:  document.getElementById("magazine-count"),
  images: [], i: 0, ratio: 1.5, pf: null, peeked: false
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
    if (CONFIG.sameSize) {                                // one shape and area for every window
      const r = CONFIG.cardRatio;
      return { w: Math.sqrt(900 * r), h: Math.sqrt(900 / r) };
    }
    const [, , lw, lh] = LAYOUT[n.slot];
    const im = n.project.images[n.project.cover || 0];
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
  let ks = fit(pos).map((k) => Math.min(k, kMax));        // smaller windows only add space
  if (CONFIG.sameSize) ks = ks.map(() => Math.min(...ks));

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
  const v = CONFIG.sameSize ? 0 : CONFIG.cloudVariety;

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
    const v = CONFIG.sameSize ? 0 : CONFIG.gridVariety;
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
    const cover = project.images[project.cover || 0];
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
const M = { arrive: 0, theta: 0, orbitR: 0, expand: 0 };   // orbitR: 0 → 1 of orbitRadius()

function introPosition(n) {
  const last = Math.max(1, nodes.length - 1);
  const k = n.index / last;

  // 1) arrive: each card follows the same diagonal path, one after another.
  //    The cluster is taken from the current viewport, so a resize keeps it centred.
  const c = introCentre();
  const cl = { x: c.x + n.cluster.dx, y: c.y + n.cluster.dy };
  const ap = easeInOut(clamp(M.arrive * 1.55 - k * 0.55, 0, 1));
  let x = n.start.x + (cl.x - n.start.x) * ap;
  let y = n.start.y + (cl.y - n.start.y) * ap;

  // 2) orbit around the centre
  const a = n.angle + M.theta;
  const R = orbitRadius();
  x += Math.cos(a) * R.x * M.orbitR;
  y += Math.sin(a) * R.y * M.orbitR;

  // 3) expand into the final layout
  const e = easeOut(clamp(M.expand * 1.4 - k * 0.4, 0, 1));
  return { x: x + (n.home.x - x) * e, y: y + (n.home.y - y) * e };
}

function finishIntro() {
  state.phase = "idle";
  gsap.to(state, { floatK: 1, duration: 2, ease: "power1.inOut" });
  gsap.to(hint, { opacity: 0.6, overwrite: true, duration: 1 });
}

/** Visual centre of the orbit: the middle of the free area between header and hint,
    raised by half a caption so card + name (not just the card) sit centred. */
function introCentre() {
  const phone = W < 600;
  const top = phone ? 64 : CONFIG.topInset;
  const bottom = phone ? 56 : CONFIG.bottomInset;
  const cap = phone ? CONFIG.captionSpace + 12 : CONFIG.captionSpace;
  return { x: W / 2, y: top + (H - top - bottom) / 2 - cap / 2 };
}

/** Orbit radii (x, y): wide enough that neighbouring cards (and names) don't
    overlap, but never so wide that a card leaves the screen on any side. On a
    landscape screen both are equal (a circle); on a narrow phone the width runs
    out first, so the orbit becomes an upright ellipse instead of a cramped circle. */
function orbitRadius() {
  const N = nodes.length;
  if (N < 2) return { x: 0, y: 0 };
  const c = introCentre();
  const cap = W < 600 ? CONFIG.captionSpace + 12 : CONFIG.captionSpace;
  const cw = Math.max(...nodes.map((n) => n.baseW));
  const ch = Math.max(...nodes.map((n) => n.baseH)) + cap;
  const need = (Math.hypot(cw, ch) + 12) / (2 * Math.sin(Math.PI / N));
  const fitX = Math.min(c.x, W - c.x) - cw / 2 - 12;
  const fitY = Math.min(c.y, H - c.y) - ch / 2 - 12;
  const r = Math.max(need, Math.min(W, H) * 0.22);
  const x = Math.max(0, Math.min(r, fitX));
  // squeezed sideways: use all the height there is, to win back the spacing
  const y = Math.max(0, x < r ? fitY : Math.min(r, fitY));
  return { x, y };
}

/** Compute start / cluster positions. Cards wait off-screen until playIntro(). */
function prepareIntro() {
  nodes.forEach((n) => {
    const k = n.index / Math.max(1, nodes.length - 1);
    n.angle = (n.index / nodes.length) * Math.PI * 2 - Math.PI / 2;
    // start beyond the top-left corner; later cards start further back along the diagonal
    n.start = { x: -n.baseW - 60 - k * W * 0.25, y: -n.baseH - 60 - k * H * 0.25 };
    // tight cluster in the centre (offset from introCentre(), resolved every frame)
    const off = (n.index % 3) * 7;
    n.cluster = { dx: Math.cos(n.angle) * off, dy: Math.sin(n.angle) * off };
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

  const tl = gsap.timeline({ onComplete: finishIntro });
  tl.to(M, { arrive: 1, duration: 2.2, ease: "none" })
    .addLabel("orbit")
    .to(M, { orbitR: 1, duration: 0.7, ease: "power2.out" }, "orbit")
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
  pushView("projects");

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
  // the cards start arriving once the sheet is mostly out of the way (only the first time)
  if (!state.introPlayed) gsap.delayedCall(dur * 0.5, playIntro);
  state.introPlayed = true;
}

/** The sheet slides back down over the projects (header name, browser Back). */
function returnCover() {
  if (state.cover === "open") return;
  if (state.focus) closeProject();
  state.cover = "open";
  wheelTarget = 0;
  cover.root.style.visibility = "";
  cover.root.removeAttribute("aria-hidden");
  field.inert = true;
  gsap.to(bar, { opacity: 0, duration: 0.5, overwrite: true });
  gsap.to(cp, { v: 0, duration: reducedMotion ? 0.4 : 1.2, ease: "power4.inOut", overwrite: true, onUpdate: applyCover });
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

  const magazine = isMagazine(p);
  detail.root.classList.toggle("is-magazine", magazine);
  detail.gallery.hidden = magazine;
  mag.root.hidden = !magazine;
  if (magazine) {
    detail.gallery.replaceChildren();
    openMagazine(p);
    return;
  }

  const strip = CONFIG.polaroids.includes(p.id);
  detail.root.classList.toggle("is-strip", strip);
  detail.gallery.classList.toggle("gallery--polaroid", strip);

  detail.gallery.replaceChildren(...p.images.map((im, i) => {
    const fig = document.createElement("figure");
    fig.className = strip ? "polaroid" : "gallery__item";
    if (strip) {                                    // each card sways on its own rhythm
      fig.style.setProperty("--tilt", `${(i % 2 ? 1 : -1) * (0.4 + (i * 0.37) % 0.5)}deg`);
      fig.style.setProperty("--d", `${-((i * 1.7) % 7)}s`);
      fig.style.setProperty("--sway", `${6 + (i * 0.9) % 3}s`);
    }
    const img = document.createElement("img");
    img.src = im.lg;
    img.srcset = `${im.sm} ${im.smW}w, ${im.lg} ${im.lgW}w`;
    img.sizes = strip ? "(max-width: 600px) 62vw, 26vw" : "(max-width: 600px) 92vw, (max-width: 1100px) 45vw, 30vw";
    img.width = im.w;
    img.height = im.h;
    img.alt = `${p.title}, image ${i + 1} of ${p.images.length}`;
    img.dataset.i = i;                    // lightbox: which photo this is (clones keep it)
    img.loading = i < 6 ? "eager" : "lazy";
    img.decoding = "async";
    fig.appendChild(img);
    return fig;
  }));
  detail.root.scrollTop = 0;
  detail.gallery.scrollLeft = 0;
  stripState.x = 0;
  stripState.on = strip && !reducedMotion;
  // endless strip: a second copy follows the first, and the scroll wraps by one copy
  if (stripState.on) {
    const copies = [...detail.gallery.children].map((f) => {
      const c = f.cloneNode(true);
      c.setAttribute("aria-hidden", "true");
      c.querySelector("img").loading = "lazy";
      return c;
    });
    detail.gallery.append(...copies);
  }
}

/* polaroid strip drift: moves on its own, pauses briefly while the user scrolls */
const stripState = { on: false, x: 0, pauseUntil: 0 };
gsap.ticker.add((time, dt) => {
  if (!stripState.on || !state.focus || lb.open) return;
  const g = detail.gallery;
  const n = g.children.length / 2;
  const period = g.children[n].offsetLeft - g.children[0].offsetLeft;   // width of one copy
  if (period <= 0) return;
  if (performance.now() < stripState.pauseUntil) stripState.x = g.scrollLeft;
  else stripState.x += (CONFIG.stripSpeed * Math.min(dt, 50)) / 1000;
  if (stripState.x >= period) stripState.x -= period;
  if (stripState.x < 0) stripState.x += period;
  if (Math.abs(g.scrollLeft - stripState.x) > 0.5) g.scrollLeft = stripState.x;
});
const pauseStrip = () => { stripState.pauseUntil = performance.now() + 1600; };
["pointerdown", "touchstart"].forEach((t) => detail.gallery.addEventListener(t, pauseStrip, { passive: true }));

/* polaroid strip: the wheel (and trackpad's vertical swipe) scrolls it sideways */
detail.gallery.addEventListener("wheel", (e) => {
  if (!detail.gallery.classList.contains("gallery--polaroid")) return;
  pauseStrip();
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;   // already horizontal
  e.preventDefault();
  const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? W : 1);
  detail.gallery.scrollLeft += px;
}, { passive: false });

function openProject(node) {
  if (state.phase !== "idle") return;   // ignore clicks during the intro
  pushView("project", node.project.id);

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
  const body = isMagazine(node.project) ? mag.root : detail.gallery;
  const parts = [...detail.root.querySelector(".detail__head").children, body];
  detail.root.setAttribute("aria-hidden", "false");
  placeDetail();
  if (body === mag.root) {
    placeMagazine();                      // its header is measurable now
    gsap.delayedCall(reducedMotion ? 0 : 1.6, () => { if (state.focus === node) peekMagazine(); });
  }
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
  if (mag.pf) { mag.pf.destroy(); mag.pf = null; }
  closeLightbox(true);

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
   10b. MAGAZINE — one image = one open spread, cut at the spine into a left
        and a right page. The flipping itself is StPageFlip (page-flip, MIT,
        CDN tag in index.html): click a page to turn it, drag a corner, swipe on
        touch, and the corner curls up when the mouse comes near it. On top of
        it: a hand cursor over a page a click would turn, and a one-time
        corner peek when a magazine opens.
   --------------------------------------------------------------------------- */
// without the flipbook library (CDN blocked or failed) a magazine opens as a normal gallery
const isMagazine = (p) => CONFIG.magazines.includes(p.id) && typeof St !== "undefined";

/* Each photo is a product shot: the magazine sits somewhere on a plain background.
   `im.box` (measured by the build) is where it sits; pages zoom to that box, so
   the magazine fills the screen instead of the background. A photo of a closed
   book (box taller than wide) becomes one page; an open spread becomes two. */
const boxRatio = (im) => ((im.box[2] - im.box[0]) * im.w) / ((im.box[3] - im.box[1]) * im.h);
const isSingle = (im) => boxRatio(im) < 0.9;

/** An <img> placed so that the photo's box, widened to `ratio`, fills a
    `fw` × `fh` frame; `shift` moves it left (the right half of a spread). */
function magImg(im, fw, fh, ratio, shift) {
  const ir = im.w / im.h;                                  // in units of the image height
  const [x0, y0, x1, y1] = im.box;
  let bw = (x1 - x0) * ir, bh = y1 - y0;
  if (bw / bh < ratio) bw = bh * ratio; else bh = bw / ratio;
  const cx = ((x0 + x1) / 2) * ir, cy = (y0 + y1) / 2;
  const H = fh / bh;                                       // rendered image height
  const img = document.createElement("img");
  img.src = im.lg;
  img.srcset = `${im.sm} ${im.smW}w, ${im.lg} ${im.lgW}w`;
  img.sizes = `${Math.round(H * ir)}px`;
  img.width = im.w;
  img.height = im.h;
  img.alt = "";
  img.decoding = "async";
  img.draggable = false;
  Object.assign(img.style, {
    width: `${H * ir}px`, height: `${H}px`,
    left: `${-(cx - bw / 2) * H - shift}px`, top: `${-(cy - bh / 2) * H}px`
  });
  return img;
}

function openMagazine(p) {
  mag.images = p.images;
  // spread shape: the typical shape of the open spreads (their boxes, not the photos)
  const rs = p.images.filter((im) => !isSingle(im)).map(boxRatio).sort((a, b) => a - b);
  mag.ratio = clamp(rs.length ? rs[Math.floor(rs.length / 2)] : 1.4, 1, 3.2);
  mag.cover = isSingle(p.images[0]);       // a closed front cover → shown alone, like a real magazine
  mag.peeked = false;
  buildBook(0);
}

/** (Re)create the flipbook at the given page, sized to the stage. */
function buildBook(startPage) {
  if (mag.pf) { mag.pf.destroy(); mag.pf = null; }
  const r = focusRect();
  const head = detail.root.querySelector(".detail__head").offsetHeight || 70;
  const nav = mag.root.querySelector(".magazine__nav").offsetHeight || 30;
  const m = W < 600 ? 8 : 16;
  const aw = r.w - 2 - m * 2;
  const ah = r.h - 2 - head - nav - m;
  const w = Math.max(80, Math.min(aw, ah * mag.ratio));
  const pageW = Math.floor(w / 2), pageH = Math.floor(w / mag.ratio);

  const book = document.createElement("div");       // StPageFlip takes over this element
  book.className = "magazine__book";
  book.style.width = `${pageW * 2}px`;               // two pages wide: always the open spread
  book.style.height = `${pageH}px`;
  mag.stage.replaceChildren(book);

  // pages: spreads start on a left page (odd index with a cover, even without);
  // a blank page fills the gap after a lone closed-book photo
  const pages = [], pageImage = [];
  const leftParity = mag.cover ? 1 : 0;
  const page = (k, ...imgs) => {
    const pg = document.createElement("div");
    pg.className = "magazine__page";
    pg.append(...imgs);
    pages.push(pg);
    pageImage.push(k);
  };
  mag.images.forEach((im, k) => {
    if (isSingle(im)) return page(k, magImg(im, pageW, pageH, pageW / pageH, 0));
    if (pages.length % 2 !== leftParity) page(Math.max(0, k - 1));   // blank, counted with the photo before it
    page(k, magImg(im, pageW * 2, pageH, mag.ratio, 0));
    page(k, magImg(im, pageW * 2, pageH, mag.ratio, pageW));
  });
  if (!mag.cover && pages.length % 2) page(mag.images.length - 1);
  mag.pageImage = pageImage;

  mag.pf = new St.PageFlip(book, {
    width: pageW,
    height: pageH,
    size: "fixed",
    autoSize: false,
    startPage: Math.min(startPage, pages.length - 1),
    showCover: mag.cover,
    usePortrait: false,
    drawShadow: true,
    maxShadowOpacity: 0.35,
    flippingTime: reducedMotion ? 250 : CONFIG.pageTurn * 1000,
    showPageCorners: !reducedMotion,
    mobileScrollSupport: false,
    swipeDistance: 30
  });
  mag.pf.loadFromHTML(pages);
  mag.pf.on("flip", () => { updateMagNav(); updateCursor(); });
  updateMagNav();
}

/** Resize: rebuild at the current page. */
function placeMagazine() {
  if (mag.root.hidden || !mag.pf) return;
  buildBook(mag.pf.getCurrentPageIndex());
}

/** Counter: which photo is open (a blank page counts as its neighbour's). */
function updateMagNav() {
  const p = mag.pf ? mag.pf.getCurrentPageIndex() : 0;
  const k = mag.cover && p === 0 ? 0 : Math.max(mag.pageImage[p] ?? 0, mag.pageImage[p + 1] ?? 0);   // the cover stands alone
  mag.count.textContent = `${pad2(k + 1)} / ${pad2(mag.images.length)}`;
}

/** Keyboard / programmatic turn: 1 forward, -1 back. */
function turnPage(dir) {
  if (!mag.pf) return;
  if (dir > 0) mag.pf.flipNext("bottom"); else mag.pf.flipPrev("bottom");
}

/** One-time hint when a magazine opens: the right page's bottom corner curls up and settles. */
function peekMagazine() {
  if (reducedMotion || mag.peeked || !mag.pf || mag.root.hidden || mag.images.length < 2) return;
  mag.peeked = true;
  const b = mag.pf.getBoundsRect(), fc = mag.pf.getFlipController();
  // StPageFlip's points are relative to its element: the bottom corner of the right page…
  fc.showCorner({ x: b.left + b.width - 4, y: b.top + b.height - 4 });
  // …then a point off the corners, so the page settles back
  gsap.delayedCall(1.1, () => fc.showCorner({ x: b.left + b.width / 2, y: b.top + b.height / 2 }));
}

/* the cursor: a hand over a page that a click would turn; the normal arrow at the
   ends (nothing to turn) and off the book */
let cursorPos = null;
function updateCursor() {
  if (!cursorPos || !mag.pf) return;
  const b = mag.stage.querySelector(".stf__block");
  const r = (b || mag.stage).getBoundingClientRect();
  const inside = cursorPos.x > r.left && cursorPos.x < r.right && cursorPos.y > r.top && cursorPos.y < r.bottom;
  const fwd = cursorPos.x > r.left + r.width / 2;
  const page = mag.pf.getCurrentPageIndex(), last = mag.pf.getPageCount() - 1;
  const step = mag.cover && page === 0 ? 1 : 2;      // the cover stands alone
  const canGo = fwd ? page + step <= last : page > 0;
  mag.stage.classList.toggle("can-turn", inside && canGo);
}
mag.stage.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  cursorPos = { x: e.clientX, y: e.clientY };
  updateCursor();
});
mag.stage.addEventListener("pointerleave", () => {
  cursorPos = null;
  mag.stage.classList.remove("can-turn");
});

/* ---------------------------------------------------------------------------
   10c. LIGHTBOX — click a gallery photo (or a polaroid): it grows from where it
        sits to the largest uncropped size the screen allows. A slice of the
        previous and next photos shows at the screen edges, so it's clear there
        is more; clicking a slice (or ← →) slides the row along. The middle or
        Esc closes it, and the photo shrinks back to its spot.
   --------------------------------------------------------------------------- */
const lb = {
  root:  document.getElementById("lightbox"),
  imgs:  [...document.querySelectorAll(".lightbox__img")],   // slots: previous, current, next
  prev:  document.getElementById("lightbox-prev"),
  next:  document.getElementById("lightbox-next"),
  count: document.getElementById("lightbox-count"),
  close: document.getElementById("lightbox-close"),
  images: [], i: 0, open: false, tl: null
};

/** How much of a neighbour shows at the edge, and the gap to the main photo. */
const lbSlice = () => (W < 600 ? 26 : clamp(W * 0.05, 40, 90));
const lbGap = () => (W < 600 ? 10 : 28);

/** Rect of photo `im` in slot -1 (previous), 0 (centre) or 1 (next).
    All three share the height the centre slot gives that photo. */
function lbRect(im, slot, mid = im) {
  const top = W < 600 ? 52 : 64, bottom = 40;           // room for Close above, the counter below
  const side = lbSlice() + lbGap();
  const aw = W - side * 2, ah = H - top - bottom;
  const fit = (m) => {
    const r = m.w / m.h, w = Math.min(aw, ah * r), h = w / r;
    return { x: (W - w) / 2, y: top + (ah - h) / 2, w, h };
  };
  const r = fit(im);
  if (!slot) return r;
  const c = fit(mid);                                    // neighbours sit right beside the centre photo
  return { ...r, x: slot < 0 ? c.x - lbGap() - r.w : c.x + c.w + lbGap() };
}

function placeImg(el, im, slot) {
  if (!im) { el.hidden = true; return; }
  const r = lbRect(im, slot, lb.images[lb.i]);
  el.hidden = false;
  if (el.dataset.src !== im.lg) {
    el.src = im.lg;
    el.srcset = `${im.sm} ${im.smW}w, ${im.lg} ${im.lgW}w`;
    el.dataset.src = im.lg;
  }
  el.sizes = `${Math.round(r.w)}px`;
  el.alt = slot ? "" : `${detail.title.textContent}, image ${lb.i + 1} of ${lb.images.length}`;
  el.classList.toggle("is-side", slot !== 0);
  Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}

/** Lay out photo i in the centre with its neighbours at the edges. */
function setLightboxImage(i) {
  lb.i = i;
  [-1, 0, 1].forEach((s, k) => placeImg(lb.imgs[k], lb.images[i + s], s));
  gsap.set(lb.imgs, { clearProps: "transform,opacity" });
  lb.count.textContent = `${pad2(i + 1)} / ${pad2(lb.images.length)}`;
  // the side zones cover exactly the margins beside the centre photo
  const c = lbRect(lb.images[i], 0);
  lb.prev.style.width = lb.next.style.width = `${Math.max(c.x, lbSlice() + lbGap())}px`;
  lb.prev.classList.toggle("is-off", i === 0);
  lb.next.classList.toggle("is-off", i === lb.images.length - 1);
  return c;
}

/** Transform that lays a photo placed at rect `r` over rect `t` (uniform scale, centred). */
function toRect(r, t) {
  const sc = Math.max(t.width / r.w, t.height / r.h);
  return { x: t.left + t.width / 2 - (r.x + (r.w * sc) / 2), y: t.top + t.height / 2 - (r.y + (r.h * sc) / 2), scale: sc };
}

/** The thumbnail of photo i that is on screen (polaroid strips hold two copies). */
function thumbFor(i) {
  return [...detail.gallery.querySelectorAll(`img[data-i="${i}"]`)].find((t) => {
    const r = t.getBoundingClientRect();
    return r.width > 0 && r.right > 0 && r.left < W && r.bottom > 0 && r.top < H;
  }) || null;
}

function openLightbox(i, thumb) {
  lb.images = state.focus.project.images;
  lb.open = true;
  lb.root.hidden = false;
  const c = setLightboxImage(i);
  lb.close.focus({ preventScroll: true });
  const [pv, cur, nx] = lb.imgs;
  gsap.killTweensOf([lb.root, ...lb.imgs]);
  gsap.fromTo(lb.root, { backgroundColor: "rgba(255,255,255,0)" },
    { backgroundColor: "rgba(255,255,255,1)", duration: 0.45, ease: "power2.out" });
  if (reducedMotion || !thumb) gsap.fromTo(lb.imgs, { opacity: 0 }, { opacity: (k) => (k === 1 ? 1 : 0.5), duration: 0.3 });
  else gsap.fromTo(cur, { ...toRect(c, thumb.getBoundingClientRect()) }, { x: 0, y: 0, scale: 1, duration: 0.7, ease: "expo.out" });
  // the neighbours slide in from the edges once the photo has landed
  if (!reducedMotion) {
    gsap.fromTo(pv, { x: -lbSlice(), opacity: 0 }, { x: 0, opacity: 0.5, duration: 0.6, delay: 0.35, ease: "power3.out" });
    gsap.fromTo(nx, { x: lbSlice(), opacity: 0 }, { x: 0, opacity: 0.5, duration: 0.6, delay: 0.35, ease: "power3.out" });
  }
}

/** Go to photo i: next/previous slide the row along; anything else jumps. */
function showLightbox(i) {
  if (lb.tl) lb.tl.progress(1);                        // a quick second click: finish this slide first
  if (!lb.open || i < 0 || i >= lb.images.length || i === lb.i) return;
  const dir = i > lb.i ? 1 : -1;
  if (reducedMotion || Math.abs(i - lb.i) > 1) {
    setLightboxImage(i);
    gsap.fromTo(lb.imgs[1], { opacity: 0 }, { opacity: 1, duration: 0.3 });
    return;
  }
  // slide: the centre goes to the opposite edge, the clicked neighbour to the centre,
  // the far neighbour leaves; then everything is re-laid out around the new photo
  const cur = lb.imgs[1], incoming = lb.imgs[1 + dir], leaving = lb.imgs[1 - dir];
  const curIm = lb.images[lb.i], inIm = lb.images[i];
  lb.i = i;
  const asRect = (r) => ({ left: r.x, top: r.y, width: r.w, height: r.h });
  const tl = lb.tl = gsap.timeline({
    defaults: { duration: 0.6, ease: "power3.inOut" },
    onComplete: () => {
      lb.tl = null;
      setLightboxImage(i);
      const fresh = lb.imgs[1 + dir];                      // the new far neighbour eases in
      if (!fresh.hidden) gsap.fromTo(fresh, { x: dir * lbSlice(), opacity: 0 }, { x: 0, opacity: 0.5, duration: 0.45, ease: "power3.out" });
    }
  });
  tl.to(cur, { ...toRect(lbRect(curIm, 0), asRect(lbRect(curIm, -dir, inIm))), opacity: 0.5 }, 0)
    .to(incoming, { ...toRect(lbRect(inIm, dir, curIm), asRect(lbRect(inIm, 0))), opacity: 1 }, 0);
  if (!leaving.hidden) tl.to(leaving, { x: -dir * lbSlice() * 2, opacity: 0 }, 0);
  lb.count.textContent = `${pad2(i + 1)} / ${pad2(lb.images.length)}`;
}

function closeLightbox(instant = false) {
  if (!lb.open) return;
  lb.open = false;
  if (lb.tl) { lb.tl.kill(); lb.tl = null; }
  const done = () => { lb.root.hidden = true; gsap.set(lb.imgs, { clearProps: "transform,opacity" }); };
  gsap.killTweensOf([lb.root, ...lb.imgs]);
  if (instant) return done();
  const thumb = thumbFor(lb.i);
  const [pv, cur, nx] = lb.imgs;
  gsap.to(lb.root, { backgroundColor: "rgba(255,255,255,0)", duration: 0.45, ease: "power2.in" });
  gsap.to([pv, nx], { opacity: 0, duration: 0.25 });
  if (reducedMotion || !thumb) gsap.to(cur, { opacity: 0, duration: 0.3, onComplete: done });
  else gsap.to(cur, { ...toRect(lbRect(lb.images[lb.i], 0), thumb.getBoundingClientRect()), duration: 0.55, ease: "power3.inOut", onComplete: done });
}

detail.gallery.addEventListener("click", (e) => {
  const img = e.target.closest("img[data-i]");
  if (!img || lb.open || !state.focus) return;
  openLightbox(Number(img.dataset.i), img);
});
const lbStep = (dir) => (e) => {
  e.stopPropagation();
  const i = lb.i + dir;
  if (i < 0 || i >= lb.images.length) closeLightbox(); else showLightbox(i);
};
lb.prev.addEventListener("click", lbStep(-1));
lb.next.addEventListener("click", lbStep(1));
lb.root.addEventListener("click", () => closeLightbox());   // the middle closes

/* ---------------------------------------------------------------------------
   11. EVENTS
   --------------------------------------------------------------------------- */
window.addEventListener("pointermove", (e) => { pointer.x = e.clientX; pointer.y = e.clientY; });
window.addEventListener("pointerleave", () => { pointer.x = pointer.y = -9999; });

document.addEventListener("click", (e) => {
  if (!state.focus) return;
  if (detail.root.contains(e.target) || lb.root.contains(e.target)) return;
  closeFromUI();
});

detail.close.addEventListener("click", (e) => { e.stopPropagation(); closeFromUI(); });
window.addEventListener("keydown", (e) => {
  if (lb.open) {                                     // the lightbox takes the keys while it's up
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowRight") { e.preventDefault(); showLightbox(lb.i + 1); }
    if (e.key === "ArrowLeft")  { e.preventDefault(); showLightbox(lb.i - 1); }
    return;
  }
  if (e.key === "Escape" && state.focus) closeFromUI();
  if (!state.focus || mag.root.hidden) return;
  if (e.key === "ArrowRight") { e.preventDefault(); turnPage(1); }
  if (e.key === "ArrowLeft")  { e.preventDefault(); turnPage(-1); }
});

/* ---------------------------------------------------------------------------
   11b. HISTORY — the browser's Back / Forward step through cover → projects →
        open project. Each view change from the page adds an entry (pushView);
        closing from the page goes back one entry, so the history stays a
        straight line, and popstate does the actual change.
   --------------------------------------------------------------------------- */
let fromHistory = false;
const viewNow = () => history.state?.view || "cover";

function pushView(view, id) {
  if (fromHistory) return;
  const url = view === "cover" ? location.pathname : `#${id || view}`;
  if (view === "project" && viewNow() === "project") history.replaceState({ view, id }, "", url);   // switching projects
  else history.pushState({ view, id }, "", url);
}

function closeFromUI() {
  if (viewNow() === "project") history.back(); else closeProject();
}

/** Header name: back to the cover, by unwinding the history to its entry. */
function goHome() {
  const steps = { project: 2, projects: 1 }[viewNow()] || 0;
  if (steps) history.go(-steps); else returnCover();
}

window.addEventListener("popstate", (e) => {
  const view = e.state?.view || "cover";
  fromHistory = true;
  if (view === "cover") returnCover();
  else {
    if (state.cover === "open") leaveCover();          // Forward from the cover
    if (view === "projects" && state.focus) closeProject();
    if (view === "project" && state.focus?.project.id !== e.state.id) {
      const node = nodes.find((n) => n.project.id === e.state.id);
      if (node && state.phase === "idle") openProject(node);
    }
  }
  fromHistory = false;
});
// a reload starts on the cover, so start the history there too
history.replaceState({ view: "cover" }, "", location.pathname);
bar.querySelector(".bar__name").addEventListener("click", (e) => { e.stopPropagation(); goHome(); });   // not also a click "outside" the project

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
    if (isMagazine(state.focus.project)) placeMagazine();
  }
  if (lb.open) setLightboxImage(lb.i);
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