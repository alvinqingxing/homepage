import { initAppsCarousel } from "./carousel.js?v=1";
import {
  initContactForm,
  refreshFormToken,
  renderTurnstileWidget,
  setTurnstileTheme,
} from "./contact.js?v=5";
import { initTwilightBackground } from "./shader.js?v=6";

const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
);

const THEME_STORAGE_KEY = "theme";
const THEME_COLORS = {
  dark: "#070d19",
  light: "#327fd1",
};

const themeToggleBtn = document.getElementById("themeToggle");
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
let currentTheme =
  document.documentElement.dataset.theme === "light" ? "light" : "dark";
let shaderController = null;

function syncThemeToggleUi(theme) {
  if (!themeToggleBtn) return;
  const isLight = theme === "light";
  const label = isLight ? "Switch to dark mode" : "Switch to light mode";
  themeToggleBtn.setAttribute("aria-label", label);
  themeToggleBtn.setAttribute("title", label);
  themeToggleBtn.setAttribute("aria-pressed", String(isLight));
}

function applyTheme(nextTheme, { persist = true } = {}) {
  currentTheme = nextTheme === "light" ? "light" : "dark";

  if (currentTheme === "light") {
    document.documentElement.dataset.theme = "light";
  } else {
    delete document.documentElement.dataset.theme;
  }

  if (themeColorMeta) {
    themeColorMeta.setAttribute("content", THEME_COLORS[currentTheme]);
  }

  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, currentTheme);
    } catch {
      // Ignore storage errors in private browsing or restricted contexts
    }
  }

  syncThemeToggleUi(currentTheme);
  setTurnstileTheme(currentTheme);
  if (shaderController) {
    shaderController.setTheme(currentTheme);
  }
}

syncThemeToggleUi(currentTheme);

if (themeToggleBtn) {
  themeToggleBtn.addEventListener("click", () => {
    applyTheme(currentTheme === "light" ? "dark" : "light");
  });
}

function onWindowLoad(callback) {
  if (document.readyState === "complete") {
    callback();
  } else {
    window.addEventListener("load", callback, { once: true });
  }
}

const sectionList = [
  { key: "about", el: document.getElementById("about"), nav: document.getElementById("aboutMenuItem") },
  { key: "publications", el: document.getElementById("publications"), nav: document.getElementById("publicationsMenuItem") },
  { key: "apps", el: document.getElementById("apps"), nav: document.getElementById("appsMenuItem") },
  { key: "contact", el: document.getElementById("contact"), nav: document.getElementById("contactMenuItem") },
].filter((item) => item.el && item.nav);

const contactEl = document.getElementById("contact");

let turnstileLoaded = false;
let contactObserver = null;

function loadTurnstile() {
  if (turnstileLoaded) return;
  turnstileLoaded = true;

  if (contactObserver) {
    contactObserver.disconnect();
    contactObserver = null;
  }

  window.onTurnstileApiLoad = () => {
    renderTurnstileWidget(currentTheme);
  };

  const script = document.createElement("script");
  script.src =
    "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileApiLoad";
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
  refreshFormToken();
}

let activeKey = "about";

function setActiveNav(nextKey) {
  if (nextKey === activeKey) return;
  activeKey = nextKey;

  sectionList.forEach(({ key, nav }) => {
    if (key === activeKey) {
      nav.setAttribute("aria-current", "location");
    } else {
      nav.removeAttribute("aria-current");
    }
  });
}

function updateActiveSectionFromScroll() {
  if (sectionList.length === 0) return;

  const atBottom =
    window.scrollY + window.innerHeight >=
    document.documentElement.scrollHeight - 24;
  if (atBottom) {
    setActiveNav(sectionList[sectionList.length - 1].key);
    return;
  }

  const anchorOffset = Math.min(window.innerHeight * 0.35, 220);
  let currentKey = sectionList[0].key;

  for (const { key, el } of sectionList) {
    if (el.getBoundingClientRect().top <= anchorOffset) {
      currentKey = key;
    }
  }

  setActiveNav(currentKey);
}

let scrollSpyRaf = null;
function scheduleScrollSpy() {
  if (scrollSpyRaf !== null) return;
  scrollSpyRaf = requestAnimationFrame(() => {
    scrollSpyRaf = null;
    updateActiveSectionFromScroll();
  });
}

window.addEventListener("scroll", scheduleScrollSpy, { passive: true });
window.addEventListener("resize", scheduleScrollSpy, { passive: true });

sectionList.forEach(({ key, nav }) => {
  nav.addEventListener("click", () => {
    setActiveNav(key);
    if (key === "contact") {
      loadTurnstile();
    }
  });
});

// Initialize contact form first so any ?status=... redirect param is processed
const hadRedirectStatus = initContactForm();

if (hadRedirectStatus && contactEl) {
  loadTurnstile();
  setActiveNav("contact");
  contactEl.scrollIntoView({
    behavior: prefersReducedMotion.matches ? "auto" : "smooth",
  });
} else {
  const initialHashKey = window.location.hash.slice(1);
  if (initialHashKey === "contact") {
    loadTurnstile();
    setActiveNav("contact");
  } else if (sectionList.some((s) => s.key === initialHashKey)) {
    setActiveNav(initialHashKey);
  } else {
    updateActiveSectionFromScroll();
  }
}

window.addEventListener("hashchange", () => {
  const hashKey = window.location.hash.slice(1) || "about";
  if (sectionList.some((s) => s.key === hashKey)) {
    setActiveNav(hashKey);
    if (hashKey === "contact") {
      loadTurnstile();
    }
  }
});

// Lazy-load Turnstile as the visitor approaches the contact section
if (contactEl && !turnstileLoaded) {
  contactObserver = new IntersectionObserver(
    (entries) => {
      if (entries[0].isIntersecting) {
        loadTurnstile();
      }
    },
    { rootMargin: "220px 0px" },
  );
  contactObserver.observe(contactEl);
}

// Apps Carousel
initAppsCarousel({
  root: document.querySelector("#apps .apps-carousel"),
  prefersReducedMotion,
});

// Portrait Boop Animation (desktop hover + mobile tap)
const alvin = document.getElementById("alvin");

function triggerBoop() {
  if (!alvin || prefersReducedMotion.matches) return;
  alvin.classList.remove("boop");
  void alvin.offsetWidth;
  alvin.classList.add("boop");
}

if (alvin) {
  alvin.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "touch") {
      triggerBoop();
    }
  });

  alvin.addEventListener("click", triggerBoop);

  alvin.addEventListener("animationend", () => {
    alvin.classList.remove("boop");
  });
}

// Strict User-Interaction GA4 Loading
let gtmLoaded = false;

function loadGTM() {
  if (gtmLoaded) return;
  gtmLoaded = true;

  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  gtag("js", new Date());
  gtag("config", "G-2945KEEG0G");

  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=G-2945KEEG0G";
  document.head.appendChild(script);
}

const triggerGTMEvents = [
  "pointerdown",
  "mousemove",
  "scroll",
  "keydown",
  "touchstart",
];

function scheduleGTM() {
  triggerGTMEvents.forEach((event) =>
    window.removeEventListener(event, scheduleGTM),
  );
  loadGTM();
}

triggerGTMEvents.forEach((event) =>
  window.addEventListener(event, scheduleGTM, { passive: true }),
);

// WebGL2 Celestial Sky & Drifting Clouds Shader Background
onWindowLoad(() => {
  shaderController = initTwilightBackground({
    canvas: document.getElementById("webgl-background"),
    prefersReducedMotion,
    initialTheme: currentTheme,
  });
});
