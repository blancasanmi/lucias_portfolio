/* ==========================================================================
   MINIMAL B&W PORTFOLIO — behaviour
   --------------------------------------------------------------------------
   • Home: a sheet split in two — a slideshow of the random portfolio on the
     left, a stop-motion portrait and the description on the right. Scroll, swipe up, ↓ or the cue slide
     it up to reveal the index; scrolling up, swiping down, ↑ or the
     header name brings it back.
   • Index: a numbered list, centred — (00) About, then one row per project.
     Numbers and titles both step down to the right. Images only appear once
     a project is opened.
   • Open: the list fades away and the detail view rises in: a gallery, a
     polaroid strip or a flipbook magazine, depending on the project.
   • About: one long sheet; scrolling moves a pen along the red line and
     the pieces fade in as it reaches them.
   • Lightbox: click a gallery photo to see it as large as the screen allows.
   • History: each opened view is a #hash entry, so Back closes it.
   ========================================================================== */

/* ---------------------------------------------------------------------------
   1. CONTENT — generated into projects-data.js by tools/build_media.py from
      intro_pic/ and projects/<folder>/. Each project:
        { id, title, cover, images: [...] }   images[cover] = cover image
   --------------------------------------------------------------------------- */
const DATA = window.PORTFOLIO || { introPics: [], projects: [] };
const PROJECTS = DATA.projects;

/* ---------------------------------------------------------------------------
   2. CONFIG
   --------------------------------------------------------------------------- */
const CONFIG = {
  // projects (ids = slugs of the folder names) that open as a magazine instead of a gallery
  magazines: ["banquete", "paraules-perdudes", "some-friends-clouds"],
  pageTurn: 0.9,       // seconds for one page turn
  // projects shown as a horizontal strip of polaroids
  polaroids: ["fotografia"],
  // text + pictures: a column of pictures flowing down on the left, the text on the right
  // (text from projects/<folder>/text.txt, a placeholder until there is one)
  split: ["objetos"],
  // three pictures at a time, the middle one bigger
  trio: ["calcografia", "dibujos"],
  flowSpeed: 40,       // px per second those pictures move down by themselves
  stripSpeed: 26,      // px per second the polaroid strip drifts by itself
  slideFrame: 2500,   // ms between pictures in the home's left half
  introFrame: 500,    // ms each home picture stays (intro_pic/ loop)
  doorFrame: 250,     // ms per drawing of the close door (as in the artist's video)
  penAt: 0.75,         // About: where on the screen (0–1) the pen draws
  penSpeed: 1900,      // About: how fast it draws, in sheet units per second (a drawing is 3508 wide)
  nudgeAfter: [2, 5],  // About: seconds of calm before the page slides on by itself, once and once more
  homeLeaveAt: 0.18,   // how far (0–1) a scroll / drag must lift the home sheet before it goes
  homeBackAt: 0.07,    // the same for a scroll up on the index: a gentle two-finger swipe is enough
};

/* ---------------------------------------------------------------------------
   3. STATE & DOM
   --------------------------------------------------------------------------- */
const $ = (id) => document.getElementById(id);
const index = { root: $("index"), list: $("index-list"), rows: [] };
const bar = document.querySelector(".bar");
const home = { root: $("home"), v: 0, open: true, away: false };   // away: fully gone, can be pulled back
const detail = {
  root:  $("detail"),
  head:  document.querySelector(".detail__head"),
  title: $("detail-title"),
  about: $("about"),
  gallery: $("detail-gallery"),
  text:  $("split-text"),
  close: $("detail-close")
};
const mag = {
  root:  $("magazine"),
  stage: $("magazine-stage"),
  count: $("magazine-count"),
  images: [], ratio: 1.5, pf: null, peeked: false
};

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let W = window.innerWidth;
let H = window.innerHeight;

/* Everything the index lists: (00) About first, then the projects (01…). */
const ITEMS = [
  { id: "about", title: "About", about: true, images: [] },
  ...PROJECTS
];
const state = { open: null };          // the item whose detail view is showing

/* ---------------------------------------------------------------------------
   4. HELPERS
   --------------------------------------------------------------------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad2 = (n) => String(n).padStart(2, "0");
const srcset = (im) => `${im.sm} ${im.smW}w, ${im.lg} ${im.lgW}w`;

/* ---------------------------------------------------------------------------
   4b. LANGUAGES — every word on the page, in Spanish, English and Catalan.
       index.html marks the elements: data-i18n (text), -label (aria-label), -title.
   --------------------------------------------------------------------------- */
const TEXTS = {
  es: {
    catalogue: "Catálogo",
    keepOn: "sigue deslizando",          // handwritten on the About page: only letters that PEN has
    intro: "Artista multidisciplinar que trabaja con la imagen, el objeto y el espacio. Esta es una selección de proyectos recientes.",
    projects: "Proyectos", about: "Sobre mí", language: "Idioma", home: "Volver al inicio",
    open: (title) => `Abrir ${title}`, close: "Cerrar y volver a los proyectos", closePhoto: "Cerrar la foto",
    prev: "Foto anterior", next: "Foto siguiente", photo: (title, k, n) => `${title}, imagen ${k} de ${n}`,
    placeholder: "Aquí irá el texto explicativo del proyecto.",
    aboutArt: "Collage que se recorre de lado, cosido por una línea roja: una criatura con una mochila enorme, un mapa antiguo de Castelldefels y un oso de peluche; cabezas de escayola, el mar, un plano de calles y una silla de plástico; un patio con arcos y una catedral."
  },
  en: {
    catalogue: "Catalogue",
    keepOn: "keep scrolling",          // handwritten on the About page: only letters that PEN has
    intro: "Multidisciplinary artist working across image, object and space. This is a selection of recent projects.",
    projects: "Projects", about: "About", language: "Language", home: "Back to the start",
    open: (title) => `Open ${title}`, close: "Close, back to the projects", closePhoto: "Close the photo",
    prev: "Previous photo", next: "Next photo", photo: (title, k, n) => `${title}, image ${k} of ${n}`,
    placeholder: "The text explaining the project will go here.",
    aboutArt: "A collage that runs sideways, joined by one red line: a small child with a huge backpack, an old map of Castelldefels and a teddy bear; plaster heads, the sea, a street map and a plastic chair; a courtyard with arches and a cathedral."
  },
  ca: {
    catalogue: "Catàleg",
    keepOn: "segueix lliscant",          // handwritten on the About page: only letters that PEN has
    intro: "Artista multidisciplinar que treballa amb la imatge, l'objecte i l'espai. Aquesta és una selecció de projectes recents.",
    projects: "Projectes", about: "Sobre mi", language: "Idioma", home: "Tornar a l'inici",
    open: (title) => `Obrir ${title}`, close: "Tancar i tornar als projectes", closePhoto: "Tancar la foto",
    prev: "Foto anterior", next: "Foto següent", photo: (title, k, n) => `${title}, imatge ${k} de ${n}`,
    placeholder: "Aquí anirà el text explicatiu del projecte.",
    aboutArt: "Collage que es recorre de costat, cosit per una línia vermella: una criatura amb una motxilla enorme, un mapa antic de Castelldefels i un ós de peluix; caps de guix, el mar, un plànol de carrers i una cadira de plàstic; un pati amb arcs i una catedral."
  }
};
/* Project titles that are plain words; the others are names of works and stay as they are. */
const TITLES = {
  fotografia:  { es: "Fotografía",  en: "Photography", ca: "Fotografia" },
  dibujos:     { es: "Dibujos",     en: "Drawings",    ca: "Dibuixos" },
  calcografia: { es: "Calcografía", en: "Intaglio",    ca: "Calcografia" },
  objetos:     { es: "Objetos",     en: "Objects",     ca: "Objectes" }
};
const store = {                        // private windows may refuse storage
  get: () => { try { return localStorage.getItem("lang"); } catch { return null; } },
  set: (l) => { try { localStorage.setItem("lang", l); } catch { /* not remembered */ } }
};
/* the visitor's last choice, else the first browser language we have, else English */
let lang = [store.get(), ...(navigator.languages || []).map((l) => l.slice(0, 2).toLowerCase())].find((l) => Object.hasOwn(TEXTS, l)) || "en";
const t = (k, ...args) => typeof TEXTS[lang][k] === "function" ? TEXTS[lang][k](...args) : TEXTS[lang][k];
const titleOf = (item) => item.about ? t("about") : item.heading || TITLES[item.id]?.[lang] || item.title;

function buildLangSwitch() {
  for (const box of document.querySelectorAll(".lang")) {
    box.append(...Object.keys(TEXTS).map((l) => {
      const b = document.createElement("button"), s = document.createElement("span");
      b.type = "button";
      b.lang = l;
      b.dataset.lang = l;
      b.setAttribute("aria-label", { es: "Español", en: "English", ca: "Català" }[l]);
      s.textContent = l.toUpperCase();
      b.append(s);
      b.addEventListener("click", () => { store.set(l); setLang(l); });
      return b;
    }));
  }
}

/** Put every word on the page in language l; an open project stays where it is. */
function setLang(l) {
  lang = l;
  document.documentElement.lang = l;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-label]")) el.setAttribute("aria-label", t(el.dataset.i18nLabel));
  for (const el of document.querySelectorAll("[data-i18n-title]")) el.title = t(el.dataset.i18nTitle);
  for (const box of document.querySelectorAll(".lang")) {
    box.setAttribute("aria-label", t("language"));
    for (const b of box.children) b.setAttribute("aria-pressed", b.dataset.lang === l);
  }
  index.rows.forEach((row, i) => {
    row.lastElementChild.textContent = titleOf(ITEMS[i]);
    row.setAttribute("aria-label", ITEMS[i].about ? t("about") : t("open", titleOf(ITEMS[i])));
  });
  about.language();
  const item = state.open;
  if (!item) return;
  detail.title.textContent = titleOf(item);
  if (!detail.text.hidden) fillSplitText(item);
  if (item.page) fillPageText(item);
  for (const img of detail.gallery.querySelectorAll("img[data-i]")) {
    img.alt = t("photo", titleOf(item), +img.dataset.i + 1, item.images.length);
  }
}

/* ---------------------------------------------------------------------------
   5. INDEX — one row per item; --i drives the staircase in styles.css
   --------------------------------------------------------------------------- */
function buildIndex() {
  index.list.style.setProperty("--last", ITEMS.length - 1);
  ITEMS.forEach((item, i) => {
    const li = document.createElement("li");
    const row = document.createElement("button");
    row.type = "button";
    row.className = "index__row";
    row.style.setProperty("--i", i);

    const num = document.createElement("span");
    num.className = "index__num";
    num.textContent = `(${pad2(i)})`;
    const title = document.createElement("span");
    title.className = "index__title";
    row.append(num, title);

    row.addEventListener("click", () => openView(item));

    li.appendChild(row);
    index.list.appendChild(li);
    index.rows.push(row);
  });
}

/** Entrance: the rows rise in one after another, numbers and titles together. */
function introIndex(delay) {
  if (reducedMotion) return;
  gsap.fromTo(index.rows, { autoAlpha: 0, y: 14 },
    { autoAlpha: 1, y: 0, duration: 1.1, ease: "expo.out", stagger: 0.07, delay, overwrite: true });
}

/* ---------------------------------------------------------------------------
   5b. HOME — the sheet over the index. home.v is how far it has slid up
       (0 = covering the screen, 1 = gone).
   --------------------------------------------------------------------------- */
const applyHome = () => gsap.set(home.root, { yPercent: -home.v * 100 });

/** Show the pictures `frames` one after another in `img`, a direct cut every `ms`. The
    next picture is decoded before its turn, so a cut never shows a half-loaded picture
    (if it isn't ready yet, the current one stays a beat longer). Pauses while the home
    sheet is away. Reduced motion: the first one, still. */
function slideshow(img, frames, ms, sizes) {
  const show = (q) => {
    img.src = q.sm;
    img.srcset = srcset(q);
    img.sizes = sizes;
    img.width = q.w;
    img.height = q.h;
    // crops (object-fit: cover) centre on the picture's detail, from the build
    img.style.objectPosition = q.focus ? `${q.focus[0] * 100}% ${q.focus[1] * 100}%` : "";
  };
  show(frames[0]);
  img.hidden = false;
  if (frames.length < 2 || reducedMotion) return;
  let i = 0, ready = null;
  const preload = () => {
    const q = frames[(i + 1) % frames.length], im = new Image();
    im.sizes = sizes;
    im.srcset = srcset(q);
    im.src = q.sm;
    ready = null;
    im.decode().catch(() => {}).then(() => { ready = q; });
  };
  preload();
  setInterval(() => {
    if (!home.open || document.hidden || !ready) return;   // nobody looking / not loaded
    i = (i + 1) % frames.length;
    show(ready);
    preload();
  }, ms);
}

/** Left half: the random portfolio pictures, shuffled on every visit, filling it edge
    to edge (cropped around each one's focus point). */
function setupSlides() {
  const frames = [...(DATA.slides || [])];
  if (!frames.length) return;
  for (let i = frames.length - 1; i > 0; i--) {       // Fisher–Yates
    const j = Math.floor(Math.random() * (i + 1));
    [frames[i], frames[j]] = [frames[j], frames[i]];
  }
  slideshow($("home-slide"), frames, CONFIG.slideFrame, "(max-width: 600px) 100vw, max(50vw, 150vh)");
}

/** Right half: the intro_pic/ portrait, in folder order. */
function setupHomePic() {
  const frames = DATA.introPics || [];
  if (frames.length) slideshow($("home-pic"), frames, CONFIG.introFrame, "(max-width: 600px) 50vw, 460px");
}

/** Slide the sheet away and show the index (push: add a history entry). */
function leaveHome(push = true, fast = false) {
  if (!home.open) return;
  home.open = false;
  if (push) pushView("projects");
  const dur = reducedMotion || fast ? 0.4 : 1.2;
  gsap.to(home, {
    v: 1, duration: dur, ease: "power4.inOut", overwrite: true, onUpdate: applyHome,
    onComplete: () => { home.root.style.visibility = "hidden"; home.away = true; }
  });
  home.root.inert = true;
  index.root.inert = !!state.open;
  gsap.to(bar, { autoAlpha: 1, duration: 0.8, delay: dur * 0.6, overwrite: true });
  introIndex(dur * 0.45);
}

/** The sheet slides back down over the index (scroll / swipe down, header name, Back). */
function returnHome() {
  closeView(true);
  if (home.open) return;
  home.open = true;
  home.away = false;
  home.root.style.visibility = "";
  home.root.inert = false;
  index.root.inert = true;
  gsap.to(bar, { autoAlpha: 0, duration: 0.4, overwrite: true });
  home.coming = gsap.to(home, { v: 0, duration: reducedMotion ? 0.4 : 1.1, ease: "power4.inOut", overwrite: true, onUpdate: applyHome });
}

const springHomeBack = () => {
  if (home.open) gsap.to(home, { v: 0, duration: 0.8, ease: "elastic.out(1, 0.6)", onUpdate: applyHome, overwrite: true });
};

/* wheel / trackpad: the sheet lifts a little with each event, goes past the
   threshold, and springs back after a short pause otherwise */
let wheelTarget = 0, wheelTimer = 0;
window.addEventListener("wheel", (e) => {
  if (!home.open) return wheelOnIndex(e);
  if (home.coming?.isActive()) return;    // still sliding in: the tail of the scroll that called it
  const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1);   // Firefox: lines/pages
  if (!wheelTimer) wheelTarget = home.v;
  wheelTarget = clamp(wheelTarget + clamp(px, -120, 120) / (H * 0.9), 0, 1);
  clearTimeout(wheelTimer);
  if (wheelTarget >= CONFIG.homeLeaveAt) { wheelTimer = 0; return leaveHome(); }
  gsap.to(home, { v: wheelTarget, duration: 0.45, ease: "power3.out", onUpdate: applyHome, overwrite: true });
  wheelTimer = setTimeout(() => { wheelTimer = 0; springHomeBack(); }, 220);
}, { passive: true });

/* swipe up / drag: the sheet follows the finger; a quick flick up also opens */
let drag = null;
home.root.addEventListener("pointerdown", (e) => {
  if (!home.open || e.target.closest("a, button")) return;
  drag = { y: e.clientY, v: home.v, lastY: e.clientY, lastT: e.timeStamp, vel: 0 };
  home.root.setPointerCapture(e.pointerId);
  gsap.killTweensOf(home);
});
home.root.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dt = e.timeStamp - drag.lastT;
  if (dt > 0) drag.vel = drag.vel * 0.6 + ((drag.lastY - e.clientY) / dt) * 0.4;   // px/ms, up = positive
  drag.lastY = e.clientY;
  drag.lastT = e.timeStamp;
  home.v = clamp(drag.v + (drag.y - e.clientY) / (H * 0.6), 0, 1);
  applyHome();
});
const endDrag = () => {
  if (!drag) return;
  const flick = drag.vel > 0.5;
  drag = null;
  if (home.v >= CONFIG.homeLeaveAt || flick) leaveHome(); else springHomeBack();
};
home.root.addEventListener("pointerup", endDrag);
home.root.addEventListener("pointercancel", endDrag);
$("home-cue").addEventListener("click", () => leaveHome());

/* …and back: on the index, scrolling up or pulling down (finger or mouse) brings the
   sheet back from the top. The same thresholds as leaving, mirrored. */
const canPull = () => home.away && !state.open;

function pullTo(v, dur = 0) {
  home.root.style.visibility = "";
  gsap.killTweensOf(home);
  if (dur) gsap.to(home, { v, duration: dur, ease: "power3.out", onUpdate: applyHome });
  else { home.v = v; applyHome(); }      // follows the finger exactly
}
function pullDone() {
  home.away = false;                    // one gesture, one return
  goHome();
}
const springHomeAway = () => {
  if (!canPull()) return;
  gsap.to(home, {
    v: 1, duration: 0.5, ease: "power3.out", onUpdate: applyHome, overwrite: true,
    onComplete: () => { home.root.style.visibility = "hidden"; }
  });
};

let backTarget = 1, backTimer = 0;
function wheelOnIndex(e) {
  if (!canPull() || pull || e.ctrlKey) return;         // ctrl + wheel = zoom
  const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1);
  if (!backTimer) {
    if (px >= 0) return;
    backTarget = home.v;
  }
  backTarget = clamp(backTarget + clamp(px, -120, 120) / (H * 0.9), 0, 1);
  clearTimeout(backTimer);
  backTimer = 0;
  if (backTarget <= 1 - CONFIG.homeBackAt) return pullDone();
  pullTo(backTarget, 0.45);
  backTimer = setTimeout(() => { backTimer = 0; springHomeAway(); }, 400);   // slow two-finger scrolls have gaps
}

let pull = null, pulled = false;        // pulled: the click that ends a drag must not open a project
for (const el of [index.root, bar]) {
  el.addEventListener("pointerdown", (e) => {
    pulled = false;
    if (!canPull() || !e.isPrimary || e.button) return;
    pull = { y: e.clientY, on: false, lastY: e.clientY, lastT: e.timeStamp, vel: 0 };
  });
  el.addEventListener("pointermove", (e) => {
    if (!pull || !e.isPrimary) return;
    const dy = e.clientY - pull.y;
    if (!pull.on) {
      if (Math.abs(dy) < 8) return;                    // still a tap
      pull.on = pulled = true;
      el.setPointerCapture(e.pointerId);
    }
    const dt = e.timeStamp - pull.lastT;
    if (dt > 0) pull.vel = pull.vel * 0.6 + ((e.clientY - pull.lastY) / dt) * 0.4;   // px/ms, down = positive
    pull.lastY = e.clientY;
    pull.lastT = e.timeStamp;
    pullTo(clamp(1 - dy / (H * 0.6), 0, 1));
  });
  const end = (e) => {
    if (!pull || !e.isPrimary) return;
    const p = pull;
    pull = null;
    if (!p.on) return;
    const flick = e.type === "pointerup" && p.vel > 0.5;
    if (canPull() && (home.v <= 1 - CONFIG.homeLeaveAt || flick)) pullDone(); else springHomeAway();
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("click", (e) => {
    if (pulled) { e.stopPropagation(); e.preventDefault(); }
    pulled = false;
  }, true);
}

/* ---------------------------------------------------------------------------
   6. DETAIL VIEW — fill, open, close
   --------------------------------------------------------------------------- */
/** Header + body for an item: the about text, a magazine, a polaroid strip or a gallery. */
function fillDetail(item) {
  detail.title.textContent = titleOf(item);
  detail.root.classList.toggle("is-about", !!item.about);

  const magazine = !item.about && isMagazine(item);
  const strip = !item.about && !magazine && CONFIG.polaroids.includes(item.id);
  const split = !item.about && !magazine && !strip && CONFIG.split.includes(item.id);
  const three = !item.about && CONFIG.trio.includes(item.id);
  flow.on = false;
  closeTrio();
  stripState.on = false;                          // the polaroid drift must not outlive its project
  detail.root.classList.toggle("is-magazine", magazine);
  detail.root.classList.toggle("is-strip", strip);
  detail.root.classList.toggle("is-split", split);
  detail.text.hidden = !split;
  if (split) fillSplitText(item);
  detail.gallery.classList.toggle("gallery--polaroid", strip);
  detail.gallery.classList.toggle("gallery--flow", split);
  detail.root.classList.toggle("is-trio", three);
  detail.gallery.classList.toggle("gallery--trio", three);
  detail.gallery.classList.toggle("trio-stage", three);
  detail.gallery.classList.toggle("gallery--page", !!item.page);
  detail.root.classList.toggle("is-page", !!item.page);
  detail.about.hidden = !item.about;
  detail.gallery.hidden = item.about || magazine;
  mag.root.hidden = !magazine;
  detail.gallery.replaceChildren();
  detail.root.scrollTop = 0;

  if (item.about) return about.open();
  if (magazine) return openMagazine(item);
  if (item.page) return openPage(item);

  detail.gallery.replaceChildren(...item.images.map((im, k) => {
    const fig = document.createElement("figure");
    fig.className = strip ? "polaroid" : "gallery__item";
    if (strip) {                                    // each card sways on its own rhythm
      fig.style.setProperty("--tilt", `${(k % 2 ? 1 : -1) * (0.4 + (k * 0.37) % 0.5)}deg`);
      fig.style.setProperty("--d", `${-((k * 1.7) % 7)}s`);
      fig.style.setProperty("--sway", `${6 + (k * 0.9) % 3}s`);
    }
    const img = document.createElement("img");
    img.src = im.lg;
    img.srcset = srcset(im);
    img.sizes = strip ? "(max-width: 600px) 62vw, 26vw"
      : split || three ? "(max-width: 600px) 92vw, 45vw"
      : "(max-width: 600px) 92vw, (max-width: 1100px) 45vw, 30vw";
    img.width = im.w;
    img.height = im.h;
    img.alt = t("photo", titleOf(item), k + 1, item.images.length);
    img.dataset.i = k;                    // lightbox: which photo this is (clones keep it)
    img.loading = strip || split || three || k < 6 ? "eager" : "lazy";   // these move: no empty pictures sliding in
    if (split && (k < 3 || k > item.images.length - 3)) img.fetchPriority = "high";   // on screen first (the last ones come in from the top)
    img.decoding = "async";
    fig.appendChild(img);
    return fig;
  }));
  if (split) openFlow();
  if (three) openTrio();
  detail.gallery.scrollLeft = 0;
  stripState.period = 0;                            // the ticker places it at the first card
  stripState.touching = false;
  stripState.pauseUntil = 0;
  stripState.on = strip && !reducedMotion;
  // endless strip, both ways: a copy before and a copy after, and the scroll stays around the middle one
  if (stripState.on) {
    const cards = [...detail.gallery.children];
    const copy = () => cards.map((f) => {
      const c = f.cloneNode(true);
      c.setAttribute("aria-hidden", "true");
      return c;
    });
    detail.gallery.prepend(...copy());
    detail.gallery.append(...copy());
  }
}

/** Right column of a split project: its text (text.<lang>.txt, else text.txt), or a placeholder. */
function fillSplitText(item) {
  const paras = item.text?.[lang] || item.text?.any || [t("placeholder")];
  detail.text.replaceChildren(...paras.map((words) => {
    const p = document.createElement("p");
    p.textContent = words;
    return p;
  }));
}

function openView(item, push = true) {
  if (!item || state.open === item) return;
  if (state.open) closeView(true);
  if (push) pushView(item.id);
  state.open = item;

  index.root.inert = true;                // keep Tab inside the detail view
  gsap.to(index.root, { autoAlpha: 0, y: reducedMotion ? 0 : -10, duration: 0.45, ease: "power2.in", overwrite: true });

  detail.root.setAttribute("aria-hidden", "false");
  gsap.killTweensOf(detail.root);
  gsap.set(detail.root, { autoAlpha: 1 });
  fillDetail(item);                       // after it is visible: the magazine measures its stage

  // header first, then the body rises
  const body = item.about ? detail.about : isMagazine(item) ? mag.root : detail.gallery;
  const parts = [...detail.head.children, ...(detail.text.hidden ? [] : [detail.text]), body];
  gsap.killTweensOf(parts);
  gsap.fromTo(parts,
    { autoAlpha: 0, y: reducedMotion ? 0 : 18 },
    // no transform left behind: the catalogue of a page must be able to pass over the head
    { autoAlpha: 1, y: 0, duration: 0.8, delay: 0.25, ease: "power3.out", stagger: 0.06, clearProps: "transform" }
  );
  if (body === mag.root) gsap.delayedCall(reducedMotion ? 0 : 1.4, () => { if (state.open === item) peekMagazine(); });
  detailDoor.reset();
  gsap.delayedCall(1, () => { if (state.open === item) detailDoor.peek(); });
  // focus Close once it is visible (hidden elements can't take focus)
  gsap.delayedCall(0.5, () => { if (state.open === item) detail.close.focus({ preventScroll: true }); });
}

function closeView(instant = false) {
  const item = state.open;
  if (!item) return;
  state.open = null;
  stripState.on = false;
  flow.on = false;
  closeTrio();
  about.close();
  if (mag.pf) { mag.pf.destroy(); mag.pf = null; }
  closeLightbox(true);

  detail.root.setAttribute("aria-hidden", "true");
  gsap.killTweensOf(detail.root);
  gsap.to(detail.root, { autoAlpha: 0, duration: instant ? 0 : 0.35, ease: "power2.in" });

  index.root.inert = false;
  gsap.to(index.root, { autoAlpha: 1, y: 0, duration: instant ? 0 : 0.8, delay: instant ? 0 : 0.2, ease: "power3.out", overwrite: true });
  index.rows[ITEMS.indexOf(item)]?.focus({ preventScroll: true });   // back to the row that was opened
}

/* ---------------------------------------------------------------------------
   6b. DOOR — the close buttons play the artist's drawings, at the pace of the video:
       0 closed, 1-3 opening, 4-5 closing, 6 closed again. Opens under the mouse and
       stays open until it leaves; keyboard focus plays it through once.
   --------------------------------------------------------------------------- */
const canHover = window.matchMedia("(hover: hover)").matches;
const DOOR = { open: 3, last: 6 };
function setupDoor(button) {
  const door = button.firstElementChild;
  let f = 0, timer = 0;
  const show = (k) => { f = k; door.style.setProperty("--f", k); };
  const play = (to) => {                  // one drawing after another, the first at once
    clearInterval(timer);
    if (reducedMotion) return show(to);
    const step = () => { if (f === to) clearInterval(timer); else show(f + 1); };
    timer = setInterval(step, CONFIG.doorFrame);
    step();
  };
  // interrupted half-way, it carries on from the drawing that is just as open (1 = 5, 2 = 4)
  const open = () => { if (f > DOOR.open) show(DOOR.last - f); play(DOOR.open); };
  const close = () => { if (f % DOOR.last === 0) return; if (f < DOOR.open) show(DOOR.last - f); play(DOOR.last); };
  /** Opens and closes once by itself: phones have no hover to discover it with. */
  const peek = () => { if (!reducedMotion && f % DOOR.last === 0) { show(0); play(DOOR.last); } };
  if (canHover) {
    button.addEventListener("pointerenter", open);
    button.addEventListener("pointerleave", close);
  }
  button.addEventListener("focus", () => { if (button.matches(":focus-visible")) peek(); });
  return {
    peek,
    reset() { clearInterval(timer); show(0); }
  };
}
const detailDoor = setupDoor(detail.close);

/* a photo that failed to load (a dropped connection) tries again, up to three times */
detail.gallery.addEventListener("error", (e) => {
  const img = e.target;
  const tries = Number(img.dataset.tries || 0);
  if (img.tagName !== "IMG" || tries >= 3) return;
  img.dataset.tries = tries + 1;
  setTimeout(() => { if (img.isConnected) img.src = img.src; }, 600 * (tries + 1));
}, true);

/* polaroid strip drift: moves on its own and waits while the visitor scrolls, for as long as
   the strip keeps moving (a finger down, a swipe still gliding) and 1.6 s more.
   x = position, seen = where the strip was left: if it is elsewhere, the visitor moved it. */
const stripState = { on: false, x: 0, seen: 0, period: 0, movedAt: 0, touching: false, pauseUntil: 0 };
gsap.ticker.add((time, dt) => {
  if (!stripState.on || !state.open || lb.open) return;
  const s = stripState, g = detail.gallery, now = performance.now();
  const n = g.children.length / 3;
  if (!n) return;
  const period = g.children[n].getBoundingClientRect().left - g.children[0].getBoundingClientRect().left;
  if (period <= 0) return;
  const put = (x) => { s.x = x; g.scrollLeft = x; s.seen = g.scrollLeft; };
  if (Math.abs(period - s.period) > 2) {            // just opened, or the window changed size
    put(s.period ? (s.x / s.period) * period : period);
    s.period = period;
    return;
  }
  const at = g.scrollLeft;
  if (Math.abs(at - s.seen) > 1) {
    s.x = s.seen = at;
    s.movedAt = now;
    pauseStrip();
  }
  // back to the middle copy: it looks the same there. Not during a swipe (it would stop the
  // glide), unless the strip is about to run out.
  const still = !s.touching && now - s.movedAt > 120;
  const end = at < 2 || at > g.scrollWidth - g.clientWidth - 2;
  if (still || end) {
    if (s.x < period * 0.5) put(s.x + period);
    else if (s.x >= period * 1.5) put(s.x - period);
  }
  if (s.touching || now < s.pauseUntil) return;
  s.x += (CONFIG.stripSpeed * Math.min(dt, 50)) / 1000;
  if (Math.abs(g.scrollLeft - s.x) > 0.5) put(s.x);
});
const pauseStrip = () => { stripState.pauseUntil = performance.now() + 1600; };
detail.gallery.addEventListener("pointerdown", pauseStrip, { passive: true });
detail.gallery.addEventListener("touchstart", () => { stripState.touching = true; }, { passive: true });
["touchend", "touchcancel"].forEach((type) => window.addEventListener(type, (e) => {
  if (!stripState.touching || e.touches.length) return;
  stripState.touching = false;
  stripState.movedAt = performance.now();           // it may go on gliding
  pauseStrip();
}, { passive: true }));

/* polaroid strip: the wheel (and trackpad's vertical swipe) scrolls it sideways */
detail.gallery.addEventListener("wheel", (e) => {
  if (!detail.gallery.classList.contains("gallery--polaroid")) return;
  pauseStrip();
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;   // already horizontal
  e.preventDefault();
  const by = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? W : 1);
  const p = stripState.on ? stripState.period : 0;
  let x = detail.gallery.scrollLeft + by;
  if (p && x < p * 0.5) x += p;                     // the wheel has no glide to lose: hop at once
  else if (p && x >= p * 1.5) x -= p;
  detail.gallery.scrollLeft = x;
}, { passive: false });

/* picture flow (split projects): the column moves down on its own, for ever; the page never
   moves. The wheel and the arrow keys push it their way (scroll down = pictures down, faster;
   scroll up = pictures up), then it goes back to its calm flow down; a finger drags it, and a flick keeps gliding. y = how far it has moved, 0…period (one copy). */
const flow = { on: false, track: null, y: 0, period: 0, push: 0, touch: null, dragged: false };
const FLOW_MAX = 3000;                                // px per second, at the most
function openFlow() {
  const track = document.createElement("div");
  track.className = "flow__track";
  const figs = [...detail.gallery.children];
  track.append(...figs, ...figs.map((f) => {          // a second copy closes the loop
    const c = f.cloneNode(true);
    c.setAttribute("aria-hidden", "true");
    return c;
  }));
  detail.gallery.replaceChildren(track);
  Object.assign(flow, { on: true, track, y: 0, period: 0, push: 0, touch: null, dragged: false });
}
gsap.ticker.add((time, delta) => {
  if (!flow.on || !state.open || lb.open) return;
  const kids = flow.track.children;
  const period = kids[kids.length / 2].offsetTop - kids[0].offsetTop;
  if (period <= 0) return;
  if (period !== flow.period) {                       // just opened, or the window changed size
    if (flow.period) flow.y *= period / flow.period;
    flow.period = period;
  }
  const dt = Math.min(delta, 50) / 1000;
  if (!flow.touch) {
    flow.y += ((reducedMotion ? 0 : CONFIG.flowSpeed) + flow.push) * dt;
    flow.push *= Math.exp(-dt / 0.5);
    if (Math.abs(flow.push) < 1) flow.push = 0;
  }
  flow.y = ((flow.y % period) + period) % period;
  gsap.set(flow.track, { y: flow.y - period, force3D: true });
});
const pushFlow = (px) => {
  if (reducedMotion) { flow.y += px; return; }        // no gliding: a plain scroll
  if (flow.push * px < 0) flow.push = 0;              // turned round: answer at once
  flow.push = clamp(flow.push + px * 2.4, -FLOW_MAX, FLOW_MAX);
};
detail.root.addEventListener("wheel", (e) => {
  if (!flow.on || e.ctrlKey) return;                  // ctrl + wheel = zoom
  if (detail.text.contains(e.target) && detail.text.scrollHeight > detail.text.clientHeight + 1) return;   // a long text scrolls
  pushFlow(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1));
}, { passive: true });
detail.gallery.addEventListener("pointerdown", (e) => {
  flow.dragged = false;
  if (!flow.on || e.pointerType === "mouse" || !e.isPrimary) return;
  flow.touch = { id: e.pointerId, y0: e.clientY, y: e.clientY, t: e.timeStamp, vel: 0 };
  flow.push = 0;
});
window.addEventListener("pointermove", (e) => {
  const f = flow.touch;
  if (!f || e.pointerId !== f.id) return;
  if (!flow.dragged && Math.abs(e.clientY - f.y0) < 6) return;   // still a tap
  flow.dragged = true;
  const dy = e.clientY - f.y, dt = e.timeStamp - f.t;
  if (dt > 0) f.vel = f.vel * 0.6 + (dy / dt) * 0.4;  // px/ms, down = positive
  f.y = e.clientY;
  f.t = e.timeStamp;
  flow.y += dy;
});
["pointerup", "pointercancel"].forEach((type) => window.addEventListener(type, (e) => {
  const f = flow.touch;
  if (!f || e.pointerId !== f.id) return;
  flow.touch = null;
  const resting = e.timeStamp - f.t > 100;            // the finger stopped before letting go
  if (flow.dragged && !resting && !reducedMotion) flow.push = clamp(f.vel * 1000, -FLOW_MAX, FLOW_MAX);
}));

/* three pictures (CONFIG.trio): always three in view, the middle one bigger. Scrolling down
   brings the next one up, and it grows as it reaches the middle; at rest one picture is always
   exactly there. Endless loop. p = the picture in the middle (a fraction while moving, never
   wrapped), to = where it is heading.
   In a page (section set: the catalogue of Fluctus Vitae) the stage sticks to the screen while
   the page scrolls on through the section, and that scroll says which picture is in the middle. */
const trio = { on: false, stage: null, section: null, count: 0, at: -Infinity, top: 0, touching: false, figs: [], p: 0, to: 0, dir: 0, w: 0, h: 0, drawn: null, timer: 0, touch: null, dragged: false };
const TRIO_SIDE = 0.64;                               // size of the upper and lower pictures
const TRIO_GAP = 14;
const TRIO_SCROLL = 300;                              // in a page: px of scroll from one picture to the next
const mod = (a, n) => ((a % n) + n) % n;
function openTrio(stage = detail.gallery, section = null) {
  const own = [...stage.children];
  while (stage.children.length < 6) {                 // the loop needs six: few pictures come round again
    stage.append(...own.map((f) => {
      const c = f.cloneNode(true);
      c.setAttribute("aria-hidden", "true");
      return c;
    }));
  }
  Object.assign(trio, {
    on: true, stage, section, count: own.length, at: -Infinity, top: 0, touching: false, figs: [...stage.children],
    p: 0, to: 0, dir: 0, w: 0, h: 0, drawn: null, touch: null, dragged: false
  });
}
/** In a page: which picture the scroll is at (below 0: the catalogue has not arrived yet). */
const trioScroll = () => (trio.top - trio.section.getBoundingClientRect().top + detail.root.getBoundingClientRect().top) / TRIO_SCROLL;
function scrollTrioTo(j, smooth) {
  detail.root.scrollTo({
    top: detail.root.scrollTop + (j - trioScroll()) * TRIO_SCROLL,
    behavior: smooth && !reducedMotion ? "smooth" : "instant"
  });
}
function closeTrio() { trio.on = false; clearTimeout(trio.timer); }
/** Full (middle) size of every picture, uncropped, so that three fit in the height. */
function sizeTrio() {
  const maxH = (trio.h - 2 * TRIO_GAP - 24) / (1 + 2 * TRIO_SIDE);
  const maxW = W <= 600 ? trio.w - 32 : trio.w * 0.5;   // the title sits at the left
  for (const f of trio.figs) {
    const im = state.open.images[+f.firstElementChild.dataset.i], ratio = im.w / im.h;
    f.fullH = Math.min(maxH, maxW / ratio);
    f.style.width = `${f.fullH * ratio}px`;
    f.style.height = `${f.fullH}px`;
  }
}
function drawTrio() {
  const n = trio.figs.length, i = Math.floor(trio.p), part = trio.p - i;
  const at = (j) => trio.figs[mod(j, n)];
  const scale = (j) => {
    const near = Math.max(0, 1 - Math.abs(j - trio.p));
    return TRIO_SIDE + (1 - TRIO_SIDE) * near * near * (3 - 2 * near);
  };
  const step = (j) => (at(j).fullH * scale(j) + at(j + 1).fullH * scale(j + 1)) / 2 + TRIO_GAP;   // centre to centre
  const y = { [i]: -part * step(i) };
  for (let j = i + 1; j <= i + 3; j++) y[j] = y[j - 1] + step(j - 1);
  for (let j = i - 1; j >= i - 2; j--) y[j] = y[j + 1] - step(j);
  const middle = Math.round(trio.p);
  for (let j = i - 2; j <= i + 3; j++) {
    const f = at(j), away = Math.abs(j - trio.p);
    const seen = clamp((1.6 - away) / 0.6, 0, 1);     // a fourth one never shows at rest
    f.style.transform = `translate(-50%, -50%) translateY(${y[j]}px) scale(${scale(j)})`;
    f.style.opacity = seen;
    f.style.visibility = seen ? "" : "hidden";
    f.classList.toggle("is-middle", j === middle);
    f.trioAt = j;
  }
  for (let j = i + 4; j < i - 2 + n; j++) at(j).style.visibility = "hidden";
}
gsap.ticker.add((time, delta) => {
  if (!trio.on || !state.open || lb.open) return;
  if (trio.section) trio.top = W <= 600 ? detail.head.offsetHeight : 0;   // phones: below the title
  const w = trio.stage.clientWidth, h = trio.section ? detail.root.clientHeight - trio.top : trio.stage.clientHeight;
  if (w !== trio.w || h !== trio.h) {                 // just opened, or the window changed size
    trio.w = w;
    trio.h = h;
    if (trio.section) {
      trio.stage.style.top = `${trio.top}px`;
      trio.stage.style.height = `${h}px`;
      trio.section.style.height = `${h + (trio.count - 1) * TRIO_SCROLL}px`;
      if (trio.at > -0.2) scrollTrioTo(Math.round(trio.to), false);   // resized: stay on the same picture
    }
    sizeTrio();
    trio.drawn = null;
  }
  if (trio.section) {
    trio.at = trioScroll();
    trio.to = clamp(trio.at, 0, trio.count - 1);
    if (reducedMotion) trio.to = Math.round(trio.to);
  }
  if (!trio.touch && !(reducedMotion && trio.timer)) {
    trio.p += (trio.to - trio.p) * (reducedMotion ? 1 : 1 - Math.exp(-Math.min(delta, 50) / 150));
    if (Math.abs(trio.to - trio.p) < 0.0005) trio.p = trio.to;
  }
  if (trio.p === trio.drawn) return;
  trio.drawn = trio.p;
  drawTrio();
});
/** Come to rest on a picture: a small scroll is enough to go on to the next one. */
function settleTrio() {
  trio.timer = 0;
  trio.to = trio.dir > 0 ? Math.ceil(trio.to - 0.12) : trio.dir < 0 ? Math.floor(trio.to + 0.12) : Math.round(trio.to);
  trio.dir = 0;
}
function stepTrio(dir) {
  if (trio.section) {
    const j = Math.round(trio.to) + dir, k = mod(j, trio.count);
    trio.p += k - j;                                  // past an end: the same view, one lap away
    return scrollTrioTo(k, k === j);
  }
  clearTimeout(trio.timer);
  trio.timer = 0;
  trio.to = Math.round(trio.to) + dir;
}
/** Put photo k in the middle at once (behind the lightbox, before it shrinks back). */
function showInTrio(k) {
  if (!trio.on) return;
  const near = Math.round(trio.p), n = trio.figs.length;
  for (let d = 0; d <= n; d++) {
    const j = [near + d, near - d].find((q) => +trio.figs[mod(q, n)].firstElementChild.dataset.i === k);
    if (j === undefined) continue;
    if (trio.section) {
      if (trioScroll() < -0.5) return;                // the visitor is up at the board: stay there
      trio.p = trio.to = trio.drawn = mod(j, trio.count);
      scrollTrioTo(trio.p, false);
      return drawTrio();
    }
    trio.p = trio.to = trio.drawn = j;
    return drawTrio();
  }
}
detail.root.addEventListener("wheel", (e) => {
  if (!trio.on || trio.section || e.ctrlKey || !e.deltaY) return;     // ctrl + wheel = zoom
  const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H : 1);
  trio.to += clamp(px, -240, 240) / 320;
  trio.dir = Math.sign(px);
  clearTimeout(trio.timer);
  trio.timer = setTimeout(settleTrio, 160);
}, { passive: true });
detail.gallery.addEventListener("pointerdown", (e) => {
  trio.dragged = false;
  if (!trio.on || trio.section || e.pointerType === "mouse" || !e.isPrimary) return;
  clearTimeout(trio.timer);
  trio.timer = 0;
  trio.touch = { id: e.pointerId, y0: e.clientY, p0: trio.p };
});
window.addEventListener("pointermove", (e) => {
  const f = trio.touch;
  if (!f || e.pointerId !== f.id) return;
  const dy = e.clientY - f.y0;
  if (!trio.dragged && Math.abs(dy) < 6) return;      // still a tap
  trio.dragged = true;
  trio.p = trio.to = f.p0 - dy / (trio.h * 0.36);     // about one picture for the way between two
  trio.dir = -Math.sign(dy);
});
["pointerup", "pointercancel"].forEach((type) => window.addEventListener(type, (e) => {
  if (!trio.touch || e.pointerId !== trio.touch.id) return;
  trio.touch = null;
  settleTrio();
}));

/* in a page: once the scroll rests between two pictures, it goes on to the next one */
let trioLast = 0;
function restTrio() {
  if (!trio.on || !trio.section || trio.touching || lb.open) return;
  const at = trioScroll();
  if (at <= 0 || at >= trio.count - 1) return;
  const j = clamp(trio.dir > 0 ? Math.ceil(at - 0.12) : Math.floor(at + 0.12), 0, trio.count - 1);
  if (Math.abs(j - at) * TRIO_SCROLL > 1) scrollTrioTo(j, true);
}
const waitTrio = () => { clearTimeout(trio.timer); trio.timer = setTimeout(() => { trio.timer = 0; restTrio(); }, 160); };
detail.root.addEventListener("scroll", () => {
  const y = detail.root.scrollTop;
  if (y !== trioLast) trio.dir = Math.sign(y - trioLast);
  trioLast = y;
  if (trio.on && trio.section) waitTrio();
}, { passive: true });
detail.root.addEventListener("touchstart", () => { trio.touching = true; }, { passive: true });
["touchend", "touchcancel"].forEach((type) => window.addEventListener(type, (e) => {
  if (!trio.touching || e.touches.length) return;
  trio.touching = false;
  if (trio.on && trio.section) waitTrio();
}, { passive: true }));

/* ---------------------------------------------------------------------------
   6c. ABOUT — three drawings side by side on one long sheet, joined by a red line.
       Scrolling (wheel, swipe, drag, arrow keys) moves the sheet sideways; the pen
       draws the line up to CONFIG.penAt of the screen, and each piece fades in once
       the pen gets to it. Scrolling back undraws it. If nobody scrolls, the page nudges
       itself on (twice at most) to show that there is more. DATA.about comes from
       tools/about.json (pieces) and tools/about-line.json (the line).
   --------------------------------------------------------------------------- */
/* Handwriting for the note next to the line: each letter as pen strokes (baseline y = 0,
   small letters 10 high) and the room it takes. "→" is the arrow after the words. */
const PEN = {
  a: [11, "M8-8.5C6-10.8 .5-10 .4-4.6C.3 .8 6 1 8-4L8.2-9C8-5 7.8-.5 10.5-.2"],
  c: [9.5, "M8-8C6-11 .5-9.8 .4-4.6C.3 .8 6 1 8.6-2"],
  d: [11.5, "M8-8C6-10.8 .5-10 .4-4.6C.3 .8 6.2 1 8-4L8.8-18C8.2-10 7.8-.8 10.6-.2"],
  e: [9.5, "M.8-4.8C4-4.6 8-5.6 7.6-8C7.2-10.8 .6-10.6 .5-4.6C.4 .9 6 .8 8.8-2"],
  g: [11, "M8-8.5C6-10.8 .5-10 .4-4.8C.3 .2 6 .6 8-4L8.3-9C8.4-2 8.6 4 7 6.4C5 9 .5 8 .6 5.4C1 3 6 2 10.4-.6"],
  i: [4.6, "M1-9.2C.8-5 .4-.4 3.4-.2", "M1.4-13.6L1.7-13.2"],
  k: [9.4, "M1.4-18C1-11 .7-5 .6 0", "M7.4-9.6C5-7.4 3-6 .9-4.8C3.6-4.2 5.4-.6 8.6-.2"],
  l: [5, "M1.6-18C1.1-11 0-.4 3.6-.2"],
  n: [10.6, "M.6-9.4C.9-6 .8-3 .7 0C1-6 3.6-10 6-9.4C9-8.4 6.6-.4 9.8-.2"],
  o: [10, "M5-9.4C1.6-10 .3-7 .4-4.4C.6 1.2 8.4 1.2 8.6-4.8C8.7-8.6 6.4-10 4-9.2"],
  p: [10.4, "M.8-9.4C1.2-3 .9 3 .7 8", "M1-6C2.6-10.6 8.8-11 8.9-5.4C9 .4 3 1.2 1-2"],
  r: [7, "M.6-9.4C1-6 .8-3 .7 0C.8-5.6 3-9.8 6.4-9"],
  s: [8.2, "M6.6-8.6C4.6-10.6 .8-9.6 1-7.2C1.2-4.8 7-5.4 6.9-2.4C6.8 .6 2 .8 .2-1.4"],
  t: [6.6, "M2.6-15C2.2-9 1-.4 5.2-.6", "M-.4-9.6C2-9.8 4-9.8 6-10.2"],
  u: [10.8, "M.7-9.4C.4-5 .2 0 3.6-.1C6.4-.2 7.4-5 7.6-9.4C7.4-5 7.4-.4 10-.2"],
  x: [9, "M.4-9.4C3-6.6 5-2.6 8-.1", "M7.6-9.6C5-6.6 2.6-3 .2 0"],
  z: [9.2, "M.6-9C3-9.4 5.4-9.4 7.4-9.2C5-6 2.6-3 .5-.4C3-.8 5.6-.6 8-.4"],
  " ": [7],
  "→": [23, "M0-4.6C6-6.2 14-6 22-5", "M16.4-10C18.4-8 20.4-6.2 22-5C20-3.4 18-1.6 16.6 .6"]
};

const about = (() => {
  const box = detail.about, sheet = $("about-sheet"), art = DATA.about;
  const SVG = "http://www.w3.org/2000/svg";
  const paths = [];                 // { el, from, len }: from = length of the line before it
  const pieces = [];                // { el, x, w }: see showsAt
  const track = [];                 // the whole line as { s, x }: x = furthest right after length s
  let on = false, drawn = 0, total = 0, x = 0, to = 0, gliding = false;

  const max = () => Math.max(0, box.scrollWidth - box.clientWidth);
  const view = () => (box.clientWidth / box.clientHeight) * art.h;       // width of the screen, in sheet units
  const penStart = () => Math.min(view() * CONFIG.penAt, art.w);         // where the pen waits before any scroll
  /** The pen's x at which a piece fades in: a third into it, sooner on narrow screens. */
  const showsAt = ({ x: left, w }) => left + Math.min(w * 0.35, view() * 0.12);

  // the still page (reduced motion) has no nudge: a small arrow says there is more
  let hint = null;
  if (art && reducedMotion) {
    hint = document.createElement("span");
    hint.className = "about__hint";
    hint.textContent = "→";
    hint.setAttribute("aria-hidden", "true");
    hint.hidden = true;
    detail.root.append(hint);
    box.addEventListener("scroll", () => { if (box.scrollLeft > 20) hint.hidden = true; });
  }

  /** Value of `out` where `by` reaches v, along the track (both only ever grow). */
  function look(v, by, out) {
    let a = 0, b = track.length - 1;
    if (v <= track[0][by]) return track[0][out];
    if (v >= track[b][by]) return track[b][out];
    while (b - a > 1) { const m = (a + b) >> 1; if (track[m][by] <= v) a = m; else b = m; }
    const p = track[a], q = track[b];
    return p[out] + (q[out] - p[out]) * (q[by] > p[by] ? (v - p[by]) / (q[by] - p[by]) : 0);
  }

  function setup() {
    if (!art) return;
    sheet.style.aspectRatio = `${art.w} / ${art.h}`;
    const svgs = {};
    for (const layer of ["under", "over"]) {
      const svg = svgs[layer] = document.createElementNS(SVG, "svg");
      svg.setAttribute("viewBox", `0 0 ${art.w} ${art.h}`);
      svg.setAttribute("stroke-width", art.line.width);
      svg.classList.add("about__line", `about__line--${layer}`);
    }
    let furthest = -Infinity;
    for (const { d, layer } of art.line.paths) {
      const el = document.createElementNS(SVG, "path");
      el.setAttribute("d", d);
      svgs[layer].append(el);
      const len = el.getTotalLength(), n = Math.ceil(len / 25);
      for (let i = 0; i <= n; i++) {
        furthest = Math.max(furthest, el.getPointAtLength((len * i) / n).x);
        track.push({ s: total + (len * i) / n, x: furthest });
      }
      el.style.strokeDasharray = `${len} ${len}`;
      paths.push({ el, from: total, len });
      total += len;
    }
    const imgs = [];
    for (const p of art.pieces) {
      const el = document.createElement(p.lg ? "img" : "div");
      el.className = "about__piece";
      el.classList.toggle("about__piece--top", p.layer === "top");
      el.classList.toggle("about__piece--empty", !p.lg);
      Object.assign(el.style, {
        left: `${(p.x / art.w) * 100}%`, top: `${(p.y / art.h) * 100}%`,
        width: `${(p.w / art.w) * 100}%`, height: `${(p.h / art.h) * 100}%`
      });
      if (p.lg) {
        el.alt = "";                                 // the sheet's label describes them all
        el.draggable = false;
        el.decoding = "async";
        imgs.push([el, p]);
      }
      pieces.push({ el, x: p.x, w: p.w });
      sheet.append(el);
    }
    sheet.append(svgs.under, svgs.over);
    // loaded once the home pictures are in, so they are there when the page opens
    const fill = () => imgs.forEach(([el, p]) => {
      el.sizes = `${Math.ceil((p.w / art.h) * 100)}vh`;
      if (p.smW < p.lgW) el.srcset = srcset(p);
      el.src = p.lg;
    });
    if (document.readyState === "complete" || location.hash === "#about") fill();
    else window.addEventListener("load", fill, { once: true });
  }

  /** Show the first s units of the line, and the pieces the pen has reached. */
  function render(s) {
    drawn = s;
    for (const { el, from, len } of paths) {
      const part = clamp(s - from, 0, len);
      el.style.visibility = part > 0 ? "visible" : "hidden";   // round ends would leave a dot
      el.style.strokeDashoffset = len - part;
    }
    const pen = look(s, "s", "x");
    for (const p of pieces) p.el.classList.toggle("is-in", pen >= showsAt(p));
  }

  /** How much of the line belongs on screen at this scroll position: all of it at the end. */
  function wanted() {
    const m = max(), start = penStart();
    const p = m ? clamp(box.scrollLeft / m, 0, 1) : 1;
    return look(start + (art.w - start) * p, "x", "s");
  }

  /* the nudge: once the pen rests and nobody has touched anything, the page slides on
     slowly until the next piece shows; then a second, smaller push. Any input ends it. */
  const nudge = { done: 0, wait: null, tween: null };
  function stopNudge() {
    nudge.done = CONFIG.nudgeAfter.length;
    nudge.wait?.kill();
    nudge.tween?.kill();
    nudge.wait = nudge.tween = null;
    if (note.on) clearNote(0.6);                       // understood: the drawing is clean again
  }
  function push() {
    nudge.wait = null;
    const px = box.clientHeight / art.h, start = penStart(), pen = look(drawn, "s", "x");
    let by = view() * 0.15;                            // the second push
    if (nudge.done++ === 0) {                          // the first: as far as the next piece needs
      const next = Math.min(...pieces.map(showsAt).filter((at) => at > pen));
      const need = Number.isFinite(next) ? ((next + 60 - start) / (art.w - start)) * (max() / px) : 0;
      by = clamp(need, view() * 0.12, view() * 0.6);
    }
    const slide = { x: box.scrollLeft };
    nudge.tween = gsap.to(slide, {
      x: Math.min(slide.x + by * px, max()), duration: 2.6, ease: "sine.inOut",
      onUpdate: () => { box.scrollLeft = slide.x; },
      onComplete: () => { nudge.tween = null; if (nudge.done === 1) writeNote(); }
    });
  }

  /* "keep scrolling", written by the pen next to the line after the first nudge. Two empty
     places on the first drawing: over the dip of the line, or under the girl's photo (narrow
     screens). x, y = where the words begin (their baseline), w = room for them. */
  const SPOTS = [{ x: 2570, y: 1600, w: 1000 }, { x: 930, y: 1745, w: 880 }];
  const note = { svg: null, tl: null, on: false };
  function clearNote(fade = 0) {
    note.on = false;
    note.tl?.kill();
    note.tl = null;
    if (!note.svg) return;
    const old = note.svg;
    note.svg = null;
    gsap.to(old, { autoAlpha: 0, duration: fade, onComplete: () => old.remove() });
  }
  function writeNote(instant = false) {
    clearNote();
    const left = (box.scrollLeft / box.clientHeight) * art.h;
    const spot = SPOTS.find((p) => p.x > left && p.x + p.w < left + view());
    if (!spot) return;
    const strokes = [];
    let at = 0;
    [...`${t("keepOn")} →`].forEach((ch, i) => {
      const [room, ...ds] = PEN[ch] || PEN[" "];
      const up = (((i * 7) % 5) - 2) * 0.3, turn = ((i * 3) % 5) - 2;     // not perfectly even: a hand
      for (const d of ds) strokes.push({ d, where: `translate(${at.toFixed(1)} ${up}) rotate(${turn})` });
      at += room + 1;
    });
    const size = Math.min(3.6, spot.w / at);
    const svg = document.createElementNS(SVG, "svg"), g = document.createElementNS(SVG, "g");
    svg.setAttribute("viewBox", `0 0 ${art.w} ${art.h}`);
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("about__line", "about__line--note");
    g.setAttribute("transform", `translate(${spot.x} ${spot.y}) rotate(-2) scale(${size})`);
    g.setAttribute("stroke-width", (art.line.width * 0.7) / size);       // thinner than the line: close together, thick strokes look darker
    svg.append(g);
    sheet.append(svg);
    note.svg = svg;
    note.on = true;
    if (!instant) note.tl = gsap.timeline();
    for (const { d, where } of strokes) {
      const el = document.createElementNS(SVG, "path");
      el.setAttribute("d", d);
      el.setAttribute("transform", where);
      g.append(el);
      if (instant) continue;
      const len = el.getTotalLength();
      el.style.strokeDasharray = `${len} ${len}`;
      el.style.visibility = "hidden";                                    // round ends would leave a dot
      note.tl.set(el, { visibility: "visible" })
        .fromTo(el, { strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.012 + len / 800, ease: "sine.inOut" });
    }
  }

  gsap.ticker.add((time, dt) => {
    if (!on) return;
    dt = Math.min(dt, 50) / 1000;
    if (gliding) {                                   // ease towards where the wheel / keys asked
      x += (to - x) * (1 - Math.exp(-dt * 9));
      if (Math.abs(to - x) < 0.5) { x = to; gliding = false; }
      box.scrollLeft = x;
    }
    const gap = wanted() - drawn, far = Math.abs(gap);
    if (far < 0.5) {
      if (!nudge.wait && !nudge.tween && nudge.done < CONFIG.nudgeAfter.length) nudge.wait = gsap.delayedCall(CONFIG.nudgeAfter[nudge.done], push);
      return;
    }
    // a steady hand: constant speed, quicker when far behind, slowing down to stop
    const speed = Math.min(Math.max(CONFIG.penSpeed, far * 2.5), far * 7 + 40);
    render(drawn + Math.sign(gap) * Math.min(far, speed * dt));
  });

  function glide(by) {
    stopNudge();
    if (!gliding) x = to = box.scrollLeft;
    to = clamp(to + by, 0, max());
    if (reducedMotion) { box.scrollLeft = to; return; }
    gliding = true;
  }

  box.addEventListener("wheel", (e) => {
    if (e.ctrlKey) return;                           // pinch zoom
    e.preventDefault();
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    glide(d * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? W : 1));
  }, { passive: false });

  // mouse: drag the sheet. Finger: sideways is the browser's own scroll; up / down moves it too
  const drag = { id: null, last: 0, t: 0, vel: 0 };
  const along = (e) => e.pointerType === "mouse" ? e.clientX : e.clientY;
  box.addEventListener("pointerdown", (e) => {
    stopNudge();
    if (e.button > 0 || drag.id !== null) return;
    gliding = false;
    Object.assign(drag, { id: e.pointerId, last: along(e), t: e.timeStamp, vel: 0 });
    if (e.pointerType === "mouse") { box.setPointerCapture(e.pointerId); box.classList.add("is-dragging"); }
  });
  box.addEventListener("pointermove", (e) => {
    if (e.pointerId !== drag.id) return;
    const by = (drag.last - along(e)) * (e.pointerType === "mouse" ? 1 : 1.5);
    const dt = e.timeStamp - drag.t;
    if (dt > 0) drag.vel = drag.vel * 0.6 + (by / dt) * 0.4;     // px/ms
    Object.assign(drag, { last: along(e), t: e.timeStamp });
    box.scrollLeft += by;
  });
  const drop = (e) => {
    if (e.pointerId !== drag.id) return;
    drag.id = null;
    box.classList.remove("is-dragging");
    // let go while moving: it glides on
    if (e.type === "pointerup" && e.timeStamp - drag.t < 80 && Math.abs(drag.vel) > 0.1 && !reducedMotion) glide(clamp(drag.vel, -2, 2) * 260);
  };
  box.addEventListener("pointerup", drop);
  box.addEventListener("pointercancel", drop);       // the browser took over: a sideways swipe

  return {
    setup,
    open() {
      if (!art) return;
      gliding = false;
      stopNudge();
      clearNote();
      nudge.done = 0;
      if (hint) hint.hidden = false;
      box.scrollLeft = 0;
      render(reducedMotion ? total : 0);
      gsap.delayedCall(0.6, () => { on = !!state.open?.about && !reducedMotion; });
    },
    close() { on = gliding = false; stopNudge(); if (hint) hint.hidden = true; },
    resize() { gliding = false; if (note.on) writeNote(true); },   // the pen catches up by itself
    language() { if (note.on) writeNote(true); },
    key(e) {
      const step = { ArrowRight: 0.3, ArrowDown: 0.3, ArrowLeft: -0.3, ArrowUp: -0.3, PageDown: 0.8, PageUp: -0.8, " ": 0.8, Home: -1e4, End: 1e4 }[e.key];
      if (!step || e.ctrlKey || e.altKey || e.metaKey || (e.key === " " && e.target.closest("button"))) return;
      e.preventDefault();
      glide(step * box.clientWidth);
    }
  };
})();

/* ---------------------------------------------------------------------------
   6d. PAGE — a project with its own composition (tools/pages.json): pictures and
       texts placed on a board, then the catalogue: the other pictures, three at a time
       with the middle one bigger (trio, section 6b), moved by the page's own scroll.
   --------------------------------------------------------------------------- */
function openPage(item) {
  const { size: [bw, bh], items, tiles } = item.page;

  const place = (tag, cls, [x, y, w]) => {          // at its spot, in % of the board
    const box = document.createElement(tag);
    box.className = cls;
    box.style.setProperty("--x", `${(x / bw) * 100}%`);
    box.style.setProperty("--y", `${(y / bh) * 100}%`);
    box.style.setProperty("--w", `${(w / bw) * 100}%`);
    return box;
  };
  const photo = (i, sizes, lazy) => {
    const im = item.images[i], img = document.createElement("img");
    img.loading = lazy ? "lazy" : "eager";             // before src, or it loads at once
    img.decoding = "async";
    img.sizes = sizes;
    img.srcset = srcset(im);
    img.src = im.lg;
    img.width = im.w;
    img.height = im.h;
    img.alt = t("photo", titleOf(item), i + 1, item.images.length);
    img.dataset.i = i;
    return img;
  };
  const picture = (i, [x, y, w, h], [cx, cy, cw, ch], lazy) => {
    const box = place("figure", "board__pic", [x, y, w]);
    const half = w < bw / 3;                           // phones: small pictures go two by two
    box.classList.toggle("board__pic--half", half);
    box.style.aspectRatio = `${w} / ${h}`;
    const img = photo(i, `(max-width: 600px) ${Math.ceil((half ? 50 : 100) / cw)}vw, ${Math.ceil(((w / bw) * 100) / cw)}vw`, lazy);
    Object.assign(img.style, {                         // a crop: the photo is larger than its frame
      width: `${100 / cw}%`, height: `${100 / ch}%`, left: `${(-cx / cw) * 100}%`, top: `${(-cy / ch) * 100}%`
    });
    box.append(img);
    return box;
  };

  const top = document.createElement("div");
  top.className = "board";
  top.style.aspectRatio = `${bw} / ${bh}`;
  items.forEach((it, n) => {
    if (it.i === undefined) {
      const p = place("p", "board__text", it.box);
      p.dataset.text = it.text;
      top.append(p);
    } else top.append(picture(it.i, it.box, it.crop || [0, 0, 1, 1], n > 5));
  });

  const catalogue = document.createElement("section"), stage = document.createElement("div");
  catalogue.id = "catalogue";
  catalogue.className = "catalogue";
  stage.className = "catalogue__stage trio-stage";
  stage.append(...tiles.flatMap((tile) => tile.frames).map((i) => {
    const fig = document.createElement("figure");
    fig.className = "gallery__item";
    fig.append(photo(i, "(max-width: 600px) 92vw, 45vw", false));
    return fig;
  }));
  catalogue.append(stage);

  detail.gallery.replaceChildren(top, catalogue);
  if (stage.children.length) openTrio(stage, catalogue);
  fillPageText(item);
}

/** The words of a page, in the current language. */
function fillPageText(item) {
  const paras = item.text?.[lang] || item.text?.any || item.text?.es || [];
  for (const p of detail.gallery.querySelectorAll("[data-text]")) p.textContent = paras[p.dataset.text] || "";
  $("catalogue").setAttribute("aria-label", t("catalogue"));
}

/* ---------------------------------------------------------------------------
   7. MAGAZINE — one image = one open spread, cut at the spine into a left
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
  const h = fh / bh;                                       // rendered image height
  const img = document.createElement("img");
  img.src = im.lg;
  img.srcset = srcset(im);
  img.sizes = `${Math.round(h * ir)}px`;
  img.width = im.w;
  img.height = im.h;
  img.alt = "";
  img.decoding = "async";
  img.draggable = false;
  Object.assign(img.style, {
    width: `${h * ir}px`, height: `${h}px`,
    left: `${-(cx - bw / 2) * h - shift}px`, top: `${-(cy - bh / 2) * h}px`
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

/** (Re)create the flipbook at the given page, sized to the free space in the detail view. */
function buildBook(startPage) {
  if (mag.pf) { mag.pf.destroy(); mag.pf = null; }
  const head = detail.head.offsetHeight || 70;
  const nav = mag.root.querySelector(".magazine__nav").offsetHeight || 30;
  const m = W < 600 ? 8 : 16;
  const aw = detail.root.clientWidth - m * 2;
  const ah = detail.root.clientHeight - head - nav - m;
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

/** Counter: which photo is open (a blank page counts as its neighbour's). */
function updateMagNav() {
  const p = mag.pf ? mag.pf.getCurrentPageIndex() : 0;
  const k = mag.cover && p === 0 ? 0 : Math.max(mag.pageImage[p] ?? 0, mag.pageImage[p + 1] ?? 0);   // the cover stands alone
  mag.count.textContent = `${pad2(k + 1)} / ${pad2(mag.images.length)}`;
}

/** Keyboard turn: 1 forward, -1 back. */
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
   8. LIGHTBOX — click a gallery photo (or a polaroid): it grows from where it
      sits to the largest uncropped size the screen allows. A slice of the
      previous and next photos shows at the screen edges, so it's clear there
      is more; clicking a slice (or ← →) slides the row along, in an endless loop
      (after the last photo comes the first). The middle or Esc closes it, and the photo shrinks back to its spot.
   --------------------------------------------------------------------------- */
const lb = {
  root:  $("lightbox"),
  imgs:  [...document.querySelectorAll(".lightbox__img")],   // slots: previous, current, next
  prev:  $("lightbox-prev"),
  next:  $("lightbox-next"),
  count: $("lightbox-count"),
  close: $("lightbox-close"),
  images: [], i: 0, open: false, tl: null
};

/** Photo number i of the loop: past the last comes the first, before the first the last. */
const lbWrap = (i) => (i + lb.images.length) % lb.images.length;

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
    el.srcset = srcset(im);
    el.dataset.src = im.lg;
  }
  el.sizes = `${Math.round(r.w)}px`;
  el.alt = slot ? "" : t("photo", detail.title.textContent, lb.i + 1, lb.images.length);
  el.classList.toggle("is-side", slot !== 0);
  Object.assign(el.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}

/** Lay out photo i in the centre with its neighbours at the edges. */
function setLightboxImage(i) {
  lb.i = i;
  [-1, 0, 1].forEach((s, k) => placeImg(lb.imgs[k], s && lb.images.length < 2 ? null : lb.images[lbWrap(i + s)], s));
  gsap.set(lb.imgs, { clearProps: "transform,opacity" });
  lb.count.textContent = `${pad2(i + 1)} / ${pad2(lb.images.length)}`;
  // the side zones cover exactly the margins beside the centre photo
  const c = lbRect(lb.images[i], 0);
  lb.prev.style.width = lb.next.style.width = `${Math.max(c.x, lbSlice() + lbGap())}px`;
  for (const zone of [lb.prev, lb.next]) zone.classList.toggle("is-off", lb.images.length < 2);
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
  lb.images = state.open.images;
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

/** Slide the row along to the next (dir 1) or previous (-1) photo, round and round. */
function stepLightbox(dir) {
  if (lb.tl) lb.tl.progress(1);                        // a quick second click: finish this slide first
  if (!lb.open || lb.images.length < 2) return;
  const i = lbWrap(lb.i + dir);
  if (reducedMotion) {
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
  showInTrio(lb.i);
  const thumb = thumbFor(lb.i);
  const [pv, cur, nx] = lb.imgs;
  gsap.to(lb.root, { backgroundColor: "rgba(255,255,255,0)", duration: 0.45, ease: "power2.in" });
  gsap.to([pv, nx], { opacity: 0, duration: 0.25 });
  if (reducedMotion || !thumb) gsap.to(cur, { opacity: 0, duration: 0.3, onComplete: done });
  else gsap.to(cur, { ...toRect(lbRect(lb.images[lb.i], 0), thumb.getBoundingClientRect()), duration: 0.55, ease: "power3.inOut", onComplete: done });
}

detail.gallery.addEventListener("click", (e) => {
  const img = e.target.closest("img[data-i]");
  if (!img || lb.open || !state.open || flow.dragged || trio.dragged) return;
  const fig = img.parentElement;
  if (trio.on && trio.figs.includes(fig) && !fig.classList.contains("is-middle")) {   // the upper / lower one comes to the middle first
    return stepTrio(fig.trioAt - Math.round(trio.to));
  }
  openLightbox(Number(img.dataset.i), img);
});
const lbStep = (dir) => (e) => {
  e.stopPropagation();
  if (lbDrag.moved) return;                          // the end of a swipe, not a click
  if (lb.images.length < 2) closeLightbox(); else stepLightbox(dir);
};
lb.prev.addEventListener("click", lbStep(-1));
lb.next.addEventListener("click", lbStep(1));
lb.root.addEventListener("click", () => { if (!lbDrag.moved) closeLightbox(); });   // the middle closes

/* swipe (finger, or drag with the mouse): the row of photos follows the pointer
   sideways; let go past a quarter of the slice width, or with a quick flick,
   and it slides on to the next / previous photo, otherwise it springs back.
   A photo on its own only gives a little (rubber band). */
const lbDrag = { on: false, moved: false, x: 0, dx: 0, lastX: 0, lastT: 0, vel: 0 };
lb.root.addEventListener("pointerdown", (e) => {
  if (!lb.open || e.button > 0 || e.target === lb.close) return;
  if (lb.tl) lb.tl.progress(1);
  Object.assign(lbDrag, { on: true, moved: false, x: e.clientX, dx: 0, lastX: e.clientX, lastT: e.timeStamp, vel: 0 });
  gsap.killTweensOf(lb.imgs, "x");
});
window.addEventListener("pointermove", (e) => {
  if (!lbDrag.on) return;
  let dx = e.clientX - lbDrag.x;
  if (!lbDrag.moved && Math.abs(dx) < 6) return;     // a small wobble is still a click
  lbDrag.moved = true;
  const dt = e.timeStamp - lbDrag.lastT;
  if (dt > 0) lbDrag.vel = lbDrag.vel * 0.6 + ((e.clientX - lbDrag.lastX) / dt) * 0.4;   // px/ms
  lbDrag.lastX = e.clientX;
  lbDrag.lastT = e.timeStamp;
  if (lb.images.length < 2) dx *= 0.3;
  lbDrag.dx = dx;
  gsap.set(lb.imgs, { x: dx });
});
const endLbDrag = () => {
  if (!lbDrag.on) return;
  lbDrag.on = false;
  if (!lbDrag.moved) return;
  const dir = lbDrag.dx < 0 || (lbDrag.dx === 0 && lbDrag.vel < 0) ? 1 : -1;   // swipe left → next
  const far = Math.abs(lbDrag.dx) > Math.max(40, lbSlice() / 4) || Math.abs(lbDrag.vel) > 0.5;
  if (far && lb.images.length > 1) stepLightbox(dir);
  else gsap.to(lb.imgs, { x: 0, duration: 0.5, ease: "power3.out" });
  setTimeout(() => { lbDrag.moved = false; }, 0);    // after the click that ends the gesture
};
window.addEventListener("pointerup", endLbDrag);
window.addEventListener("pointercancel", endLbDrag);

/* laptop trackpad: a two-finger sideways swipe steps once per gesture */
let lbWheelX = 0, lbWheelLock = false, lbWheelTimer = 0;
lb.root.addEventListener("wheel", (e) => {
  if (!lb.open || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
  e.preventDefault();
  clearTimeout(lbWheelTimer);
  lbWheelTimer = setTimeout(() => { lbWheelX = 0; lbWheelLock = false; }, 180);   // gesture over
  if (lbWheelLock) return;
  lbWheelX += e.deltaX;
  if (Math.abs(lbWheelX) > 40) {
    lbWheelLock = true;
    stepLightbox(lbWheelX > 0 ? 1 : -1);
  }
}, { passive: false });

/* ---------------------------------------------------------------------------
   9. HISTORY — home (no entry state) → #projects (the index) → #<id> (a view).
      Leaving home and opening a view add entries; closing from the page and
      the header name go back (so the history stays a straight line) and
      popstate does the actual change. A link to #projects or #<id> opens it.
   --------------------------------------------------------------------------- */
const byId = (id) => ITEMS.find((it) => it.id === id);

function pushView(id) {
  history.pushState({ id }, "", `#${id}`);
}

function closeFromUI() {
  if (byId(history.state?.id)) history.back(); else closeView();
}

/** Header name: back to the home sheet, unwinding the history to its entry. */
function goHome() {
  const steps = (state.open ? 1 : 0) + (home.open ? 0 : 1);
  if (steps && history.state?.id) history.go(-steps); else returnHome();
}

window.addEventListener("popstate", (e) => {
  const id = e.state?.id;
  if (!id) return returnHome();
  leaveHome(false);
  const item = byId(id);
  if (item) openView(item, false); else closeView();
});

/* ---------------------------------------------------------------------------
   10. EVENTS
   --------------------------------------------------------------------------- */
detail.close.addEventListener("click", closeFromUI);
setupDoor(lb.close);
bar.querySelector(".bar__name").addEventListener("click", goHome);

window.addEventListener("keydown", (e) => {
  if (home.open) {                                   // home: ↓ / Page Down / Space lift the sheet
    if (["ArrowDown", "PageDown", " "].includes(e.key) && !e.target.closest("a, button")) {
      e.preventDefault();
      leaveHome();
    }
    return;
  }
  if (lb.open) {                                     // the lightbox takes the keys while it's up
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowRight") { e.preventDefault(); stepLightbox(1); }
    if (e.key === "ArrowLeft")  { e.preventDefault(); stepLightbox(-1); }
    return;
  }
  if (!state.open) {                                 // index: ↑ / Page Up bring the sheet back
    if (["ArrowUp", "PageUp"].includes(e.key) && canPull()) { e.preventDefault(); pullDone(); }
    return;
  }
  if (e.key === "Escape") return closeFromUI();
  if (state.open.about) return about.key(e);
  if (trio.on && !trio.section && ["ArrowDown", "ArrowRight", "PageDown", "ArrowUp", "ArrowLeft", "PageUp"].includes(e.key)) {
    e.preventDefault();
    return stepTrio(["ArrowDown", "ArrowRight", "PageDown"].includes(e.key) ? 1 : -1);
  }
  if (flow.on && ["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(e.key)) {
    e.preventDefault();
    return pushFlow((e.key.startsWith("Page") ? 400 : 120) * (e.key.endsWith("Up") ? -1 : 1));
  }
  if (mag.root.hidden) return;
  if (e.key === "ArrowRight") { e.preventDefault(); turnPage(1); }
  if (e.key === "ArrowLeft")  { e.preventDefault(); turnPage(-1); }
});

window.addEventListener("resize", () => {
  W = window.innerWidth;
  H = window.innerHeight;
  if (mag.pf && !mag.root.hidden) buildBook(mag.pf.getCurrentPageIndex());   // rebuild at the current page
  if (lb.open) setLightboxImage(lb.i);
  about.resize();
});

/* ---------------------------------------------------------------------------
   11. START
   --------------------------------------------------------------------------- */
buildIndex();
buildLangSwitch();
setLang(lang);
about.setup();
setupSlides();
setupHomePic();
gsap.set(index.rows, { autoAlpha: 0 });      // they rise in when the home sheet leaves

// #projects or #<id> in the address skips home; history: home → index → view
const startId = location.hash.slice(1);
history.replaceState(null, "", location.pathname + location.search);
if (startId === "projects" || byId(startId)) leaveHome(true, true);
if (byId(startId)) openView(byId(startId));
