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
  // text + pictures: an explanatory text on the left, the pictures on the right
  // (text from projects/<folder>/text.txt, a placeholder until there is one)
  split: ["objetos"],
  stripSpeed: 26,      // px per second the polaroid strip drifts by itself
  slideFrame: 2500,   // ms between pictures in the home's left half
  introFrame: 500,    // ms each home picture stays (intro_pic/ loop)
  doorFrame: 250,     // ms per drawing of the close door (as in the artist's video)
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
    intro: "Artista multidisciplinar que trabaja con la imagen, el objeto y el espacio. Esta es una selección de proyectos recientes.",
    projects: "Proyectos", about: "Sobre mí", language: "Idioma", home: "Volver al inicio",
    open: (title) => `Abrir ${title}`, close: "Cerrar y volver a los proyectos", closePhoto: "Cerrar la foto",
    prev: "Foto anterior", next: "Foto siguiente", photo: (title, k, n) => `${title}, imagen ${k} de ${n}`,
    placeholder: "Aquí irá el texto explicativo del proyecto.",
    note: "Psst… por aquí. Sí, tú. Te doy la bienvenida a mi portfolio, una mezcla de proyectos de todos estos años. Encontrarás de todo, desde piezas de diseño gráfico hasta ilustración y fotografía. Espero que los disfrutes tanto como yo. ¡Hasta luego, caribú! Lucía"
  },
  en: {
    intro: "Multidisciplinary artist working across image, object and space. This is a selection of recent projects.",
    projects: "Projects", about: "About", language: "Language", home: "Back to the start",
    open: (title) => `Open ${title}`, close: "Close, back to the projects", closePhoto: "Close the photo",
    prev: "Previous photo", next: "Next photo", photo: (title, k, n) => `${title}, image ${k} of ${n}`,
    placeholder: "The text explaining the project will go here.",
    note: "Psst… over here. Yes, you. Welcome to my portfolio, a mix of projects from over the years. You'll find everything from graphic design pieces to illustration and photography. I hope you enjoy them as much as I do. Toodle-oo, caribou! Lucía"
  },
  ca: {
    intro: "Artista multidisciplinar que treballa amb la imatge, l'objecte i l'espai. Aquesta és una selecció de projectes recents.",
    projects: "Projectes", about: "Sobre mi", language: "Idioma", home: "Tornar a l'inici",
    open: (title) => `Obrir ${title}`, close: "Tancar i tornar als projectes", closePhoto: "Tancar la foto",
    prev: "Foto anterior", next: "Foto següent", photo: (title, k, n) => `${title}, imatge ${k} de ${n}`,
    placeholder: "Aquí anirà el text explicatiu del projecte.",
    note: "Psst… per aquí. Sí, tu. Et dono la benvinguda al meu portfolio, una barreja de projectes de tots aquests anys. Hi trobaràs de tot, des de peces de disseny gràfic fins a il·lustració i fotografia. Espero que en gaudeixis tant com jo. A reveure, caribú! Lucía"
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
const titleOf = (item) => item.about ? t("about") : TITLES[item.id]?.[lang] || item.title;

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
  $("about-art").alt = TEXTS.en.note;                  // what the picture says
  $("about-note").textContent = t("note");
  $("about-note").hidden = l === "en";
  const item = state.open;
  if (!item) return;
  detail.title.textContent = titleOf(item);
  if (!detail.text.hidden) fillSplitText(item);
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
  stripState.on = false;                          // the polaroid drift must not outlive its project
  detail.root.classList.toggle("is-magazine", magazine);
  detail.root.classList.toggle("is-strip", strip);
  detail.root.classList.toggle("is-split", split);
  detail.text.hidden = !split;
  if (split) fillSplitText(item);
  detail.gallery.classList.toggle("gallery--polaroid", strip);
  detail.about.hidden = !item.about;
  detail.gallery.hidden = item.about || magazine;
  mag.root.hidden = !magazine;
  detail.gallery.replaceChildren();
  detail.root.scrollTop = 0;

  if (item.about) return;
  if (magazine) return openMagazine(item);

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
      : split ? "(max-width: 600px) 92vw, 30vw"
      : "(max-width: 600px) 92vw, (max-width: 1100px) 45vw, 30vw";
    img.width = im.w;
    img.height = im.h;
    img.alt = t("photo", titleOf(item), k + 1, item.images.length);
    img.dataset.i = k;                    // lightbox: which photo this is (clones keep it)
    img.loading = k < 6 ? "eager" : "lazy";
    img.decoding = "async";
    fig.appendChild(img);
    return fig;
  }));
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

/** The About collage: the wide picture, and a tall one for phones. Loaded once the home
    pictures are in, so it is there when the page opens. */
function setupAbout() {
  const art = DATA.about;
  if (!art) return;
  const fill = () => {
    const img = $("about-art"), phone = $("about-phone");
    phone.sizes = "100vw";
    phone.srcset = srcset(art.phone);
    phone.width = art.phone.w;
    phone.height = art.phone.h;
    img.width = art.wide.w;
    img.height = art.wide.h;
    img.sizes = "max(680px, min(96vw, 145vh))";   // also its natural size: not below the CSS minimum height
    img.srcset = srcset(art.wide);
    img.src = art.wide.lg;
  };
  if (document.readyState === "complete" || location.hash === "#about") fill();
  else window.addEventListener("load", fill, { once: true });
}

/** Left column of a split project: its text (text.<lang>.txt, else text.txt), or a placeholder. */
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
    { autoAlpha: 1, y: 0, duration: 0.8, delay: 0.25, ease: "power3.out", stagger: 0.06 }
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

/* polaroid strip drift: moves on its own, pauses briefly while the user scrolls */
const stripState = { on: false, x: 0, pauseUntil: 0 };
gsap.ticker.add((time, dt) => {
  if (!stripState.on || !state.open || lb.open) return;
  const g = detail.gallery;
  const n = g.children.length / 2;
  if (!n) return;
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
  detail.gallery.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? W : 1);
}, { passive: false });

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
      is more; clicking a slice (or ← →) slides the row along. The middle or
      Esc closes it, and the photo shrinks back to its spot.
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
  if (!img || lb.open || !state.open) return;
  openLightbox(Number(img.dataset.i), img);
});
const lbStep = (dir) => (e) => {
  e.stopPropagation();
  if (lbDrag.moved) return;                          // the end of a swipe, not a click
  const i = lb.i + dir;
  if (i < 0 || i >= lb.images.length) closeLightbox(); else showLightbox(i);
};
lb.prev.addEventListener("click", lbStep(-1));
lb.next.addEventListener("click", lbStep(1));
lb.root.addEventListener("click", () => { if (!lbDrag.moved) closeLightbox(); });   // the middle closes

/* swipe (finger, or drag with the mouse): the row of photos follows the pointer
   sideways; let go past a quarter of the slice width, or with a quick flick,
   and it slides on to the next / previous photo, otherwise it springs back.
   At the first and last photo it only gives a little (rubber band). */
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
  const edge = (dx > 0 && lb.i === 0) || (dx < 0 && lb.i === lb.images.length - 1);
  if (edge) dx *= 0.3;
  lbDrag.dx = dx;
  gsap.set(lb.imgs, { x: dx });
});
const endLbDrag = () => {
  if (!lbDrag.on) return;
  lbDrag.on = false;
  if (!lbDrag.moved) return;
  const dir = lbDrag.dx < 0 || (lbDrag.dx === 0 && lbDrag.vel < 0) ? 1 : -1;   // swipe left → next
  const far = Math.abs(lbDrag.dx) > Math.max(40, lbSlice() / 4) || Math.abs(lbDrag.vel) > 0.5;
  const i = lb.i + dir;
  if (far && i >= 0 && i < lb.images.length) showLightbox(i);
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
    showLightbox(lb.i + (lbWheelX > 0 ? 1 : -1));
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
    if (e.key === "ArrowRight") { e.preventDefault(); showLightbox(lb.i + 1); }
    if (e.key === "ArrowLeft")  { e.preventDefault(); showLightbox(lb.i - 1); }
    return;
  }
  if (!state.open) {                                 // index: ↑ / Page Up bring the sheet back
    if (["ArrowUp", "PageUp"].includes(e.key) && canPull()) { e.preventDefault(); pullDone(); }
    return;
  }
  if (e.key === "Escape") return closeFromUI();
  if (mag.root.hidden) return;
  if (e.key === "ArrowRight") { e.preventDefault(); turnPage(1); }
  if (e.key === "ArrowLeft")  { e.preventDefault(); turnPage(-1); }
});

window.addEventListener("resize", () => {
  W = window.innerWidth;
  H = window.innerHeight;
  if (mag.pf && !mag.root.hidden) buildBook(mag.pf.getCurrentPageIndex());   // rebuild at the current page
  if (lb.open) setLightboxImage(lb.i);
});

/* ---------------------------------------------------------------------------
   11. START
   --------------------------------------------------------------------------- */
buildIndex();
buildLangSwitch();
setLang(lang);
setupAbout();
setupSlides();
setupHomePic();
gsap.set(index.rows, { autoAlpha: 0 });      // they rise in when the home sheet leaves

// #projects or #<id> in the address skips home; history: home → index → view
const startId = location.hash.slice(1);
history.replaceState(null, "", location.pathname + location.search);
if (startId === "projects" || byId(startId)) leaveHome(true, true);
if (byId(startId)) openView(byId(startId));
