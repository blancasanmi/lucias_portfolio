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
   1. CONTENT — one entry per card. The entry at index i uses LAYOUT[i].
   --------------------------------------------------------------------------- */
const PROJECTS = [
  { title: "Project 01", category: "Category", year: "2026", description: "Short placeholder description. Explain the idea, your role and the outcome in two or three sentences.", tags: ["Tag A", "Tag B"], link: "#" },
  { title: "Project 02", category: "Category", year: "2026", description: "Short placeholder description. Replace this text with the real story behind the project.", tags: ["Tag A", "Tag C"], link: "#" },
  { title: "Project 03", category: "Category", year: "2025", description: "Short placeholder description. Mention the tools, the constraints and what you learned.", tags: ["Tag B", "Tag D"], link: "#" },
  { title: "Project 04", category: "Category", year: "2025", description: "Short placeholder description. Keep it concise; the panel is designed for brief reads.", tags: ["Tag A"], link: "#" },
  { title: "Project 05", category: "Category", year: "2024", description: "Short placeholder description. Add a link below if the project is live or documented.", tags: ["Tag C", "Tag D"], link: "#" },
  { title: "Project 06", category: "Category", year: "2024", description: "Short placeholder description. Add or remove projects freely.", tags: ["Tag B"], link: "#" },
  { title: "Project 07", category: "Category", year: "2024", description: "Short placeholder description.", tags: ["Tag A"], link: "#" },
  { title: "Project 08", category: "Category", year: "2023", description: "Short placeholder description.", tags: ["Tag B"], link: "#" },

];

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

/* ---------------------------------------------------------------------------
   3. CONFIG
   --------------------------------------------------------------------------- */
const CONFIG = {
  topInset: 70,        // keeps cards clear of the header
  bottomInset: 50,     // keeps cards clear of the hint
  minSide: 40,         // smallest card side (px)
  float: 4,            // idle float amplitude (px) — keep small for a calm look
  follow: 0.08,        // how quickly cards settle onto their target (0–1)
  cursorRadius: 130,   // cursor avoidance range (px)
  cursorPush: 12,      // max sideways nudge from the cursor (px)

  pressScale: 0.93,    // card scale while the pointer is held down
  ripplePush: 36,      // max distance other cards are pushed when one opens (px)
  focusTilt: 4,        // max tilt (deg) of the open card following the cursor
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
  desc:  document.getElementById("detail-desc"),
  tags:  document.getElementById("detail-tags"),
  link:  document.getElementById("detail-link"),
  close: document.getElementById("detail-close")
};
const cover = {
  root:  document.getElementById("cover"),
  inner: document.getElementById("cover-inner"),
  lines: document.querySelectorAll(".cover__name .line > span"),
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
const state = { phase: "intro", cover: "open", focus: null, floatK: 0 };
const nodes = [];

/* ---------------------------------------------------------------------------
   5. HELPERS
   --------------------------------------------------------------------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeInOut = gsap.parseEase("power3.inOut");
const easeOut = gsap.parseEase("power3.out");

/** Size and home position of every card for the current viewport. */
function applyLayout() {
  const s = Math.min(
    (W - 80) / REF.w,
    (H - CONFIG.topInset - CONFIG.bottomInset) / REF.h
  );
  const midY = cy + (CONFIG.topInset - CONFIG.bottomInset) / 2;

  nodes.forEach((n) => {
    const [lx, ly, lw, lh] = LAYOUT[n.index];
    n.baseW = Math.max(CONFIG.minSide, lw * s);
    n.baseH = Math.max(CONFIG.minSide, lh * s);
    n.home = { x: cx + (lx - REF.cx) * s, y: midY + (ly - REF.cy) * s };
    n.el.classList.toggle("is-small", n.baseW < 76);
    if (n !== state.focus) { n.w = n.baseW; n.h = n.baseH; }
  });
}

/** Size of the enlarged card behind the detail panel. */
function focusSize() {
  return { w: Math.min(W * 0.88, 520), h: Math.min(H * 0.78, 580) };
}

/* ---------------------------------------------------------------------------
   6. BUILD THE CARDS
   Each node carries a few extra animatable values besides x / y / w / h:
     rot   – rotation tween (deg), used when a card opens
     tilt  – rotation that follows the cursor on the open card (deg)
     sc    – scale, used for the press / release spring
     kx,ky – extra offset, used for the ripple when another card opens
   --------------------------------------------------------------------------- */
function buildNodes() {
  PROJECTS.forEach((project, i) => {
    const el = document.createElement("button");
    el.className = "cloud";
    el.type = "button";
    el.setAttribute("aria-label", `Open ${project.title}`);
    el.innerHTML = `
      <span class="cloud__label">
        <span class="cloud__num">${String(i + 1).padStart(2, "0")}</span>
        <span class="cloud__title">${project.title}</span>
      </span>`;
    field.appendChild(el);

    const node = {
      project, el, index: i,
      x: cx, y: cy,
      w: 0, h: 0, baseW: 0, baseH: 0,
      lastW: -1, lastH: -1,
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
  gsap.to(hint, { opacity: 0.6, duration: 1 });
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
    gsap.to(hint, { opacity: 0.6, duration: 0.6 });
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
function introCover() {
  if (reducedMotion) return;
  gsap.set(cover.lines, { yPercent: 110 });
  gsap.set([cover.about, cover.cue], { autoAlpha: 0 });
  gsap.timeline({ delay: 0.25 })
    .to(cover.lines, { yPercent: 0, duration: 1.4, ease: "expo.out", stagger: 0.12 })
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

/* wheel: accumulate progress, finish past the threshold, otherwise spring back */
let wheelTimer = 0;
window.addEventListener("wheel", (e) => {
  if (state.cover !== "open") return;
  gsap.killTweensOf(cp);
  cp.v = clamp(cp.v + e.deltaY / (H * 0.9), 0, 1);
  applyCover();
  if (cp.v >= CONFIG.coverLeaveAt) { leaveCover(); return; }
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(springCoverBack, 160);
}, { passive: true });

/* pointer drag / touch swipe: the sheet follows the finger */
let drag = null;
cover.root.addEventListener("pointerdown", (e) => {
  if (state.cover !== "open" || e.target.closest("button")) return;
  drag = { y: e.clientY, v: cp.v };
  cover.root.setPointerCapture(e.pointerId);
  gsap.killTweensOf(cp);
});
cover.root.addEventListener("pointermove", (e) => {
  if (!drag) return;
  cp.v = clamp(drag.v + (drag.y - e.clientY) / (H * 0.6), 0, 1);
  applyCover();
});
const endDrag = () => {
  if (!drag) return;
  drag = null;
  if (cp.v >= 0.18) leaveCover(); else springCoverBack();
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
    const px = pointer.x > -9000 ? clamp((pointer.x - cx) / W, -0.5, 0.5) : 0;

    for (const n of nodes) {
      let tx, ty, tiltTarget = 0;

      if (n === focus) {
        // the open card breathes, drifts against the cursor and tilts toward it
        tx = cx - px * 14 + Math.sin(time * 0.5) * 3;
        ty = cy + Math.cos(time * 0.42) * 3;
        if (!reducedMotion) tiltTarget = px * CONFIG.focusTilt + Math.sin(time * 0.8) * 0.3;
      } else {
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

/** Write positions/sizes to the DOM. */
function render() {
  for (const n of nodes) {
    if (n.w !== n.lastW || n.h !== n.lastH) {
      n.el.style.width = n.w.toFixed(1) + "px";
      n.el.style.height = n.h.toFixed(1) + "px";
      n.lastW = n.w;
      n.lastH = n.h;
    }
    n.el.style.transform =
      `translate3d(${(n.x + n.kx - n.w / 2).toFixed(2)}px, ${(n.y + n.ky - n.h / 2).toFixed(2)}px, 0) ` +
      `rotate(${(n.rot + n.tilt).toFixed(3)}deg) scale(${n.sc.toFixed(4)})`;
  }
}

/* ---------------------------------------------------------------------------
   10. FOCUS / CLOSE
   --------------------------------------------------------------------------- */
function fillDetail(node) {
  const p = node.project;
  detail.index.textContent =
    `${String(node.index + 1).padStart(2, "0")} / ${String(PROJECTS.length).padStart(2, "0")}`;
  detail.title.textContent = p.title;
  detail.meta.textContent = `${p.category} · ${p.year}`;
  detail.desc.textContent = p.description;
  detail.tags.innerHTML = (p.tags || []).map((t) => `<li>${t}</li>`).join("");
  detail.link.href = p.link || "#";
  detail.link.style.display = p.link ? "" : "none";
}

function openProject(node) {
  if (state.phase !== "idle") return;   // ignore clicks during the intro

  if (state.focus && state.focus !== node) releaseFocus(state.focus, true);

  state.focus = node;
  fillDetail(node);

  node.el.classList.add("is-focused");
  node.el.style.zIndex = 5;
  const size = focusSize();

  // the card springs open with a small overshoot and a settling tilt
  gsap.killTweensOf(node, "w,h,rot");
  gsap.to(node, { w: size.w, h: size.h, duration: 1.1, delay: 0.05, ease: reducedMotion ? "expo.out" : "back.out(1.3)" });
  if (!reducedMotion) {
    gsap.fromTo(node,
      { rot: (Math.random() < 0.5 ? -1 : 1) * 4 },
      { rot: 0, duration: 1.7, ease: "elastic.out(1, 0.45)" }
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
  gsap.to(hint, { opacity: 0, duration: 0.3 });

  // detail panel: the panel is placed first, then each line rises in turn
  const kids = detail.root.children;
  detail.root.setAttribute("aria-hidden", "false");
  gsap.killTweensOf([detail.root, ...kids]);
  gsap.set(detail.root, { xPercent: -50, yPercent: -50, autoAlpha: 1 });
  gsap.fromTo(kids,
    { autoAlpha: 0, y: 18 },
    { autoAlpha: 1, y: 0, duration: 0.8, delay: 0.4, ease: "power3.out", stagger: 0.07 }
  );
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

  gsap.to(detail.root, { autoAlpha: 0, duration: 0.3, ease: "power2.in" });
  detail.root.setAttribute("aria-hidden", "true");

  releaseFocus(node);
  state.focus = null;

  nodes.forEach((n) => {
    gsap.to(n.el, { opacity: 1, duration: 0.8, ease: "power2.out" });
    // pushed cards spring back to their spots
    gsap.to(n, { kx: 0, ky: 0, duration: 1.3, delay: 0.1, ease: "elastic.out(1, 0.5)", overwrite: "auto" });
  });
  gsap.to(hint, { opacity: 0.6, duration: 0.8, delay: 0.5 });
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
  }
});

/* ---------------------------------------------------------------------------
   12. START
   --------------------------------------------------------------------------- */
buildNodes();
prepareIntro();
applyCover();
introCover();
gsap.ticker.add(step);   // GSAP's ticker passes (time in seconds, deltaTime in ms)