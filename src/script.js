import { initContactForm, refreshFormToken } from "./contact.js";
import { initBilliardsBackground } from "./billiards.js";

const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
);

function onWindowLoad(callback) {
  if (document.readyState === "complete") {
    callback();
  } else {
    window.addEventListener("load", callback, { once: true });
  }
}

// Initialize Menu Elements
const about = document.getElementById("about");
const publications = document.getElementById("publications");
const contact = document.getElementById("contact");

const aboutToggle = document.getElementById("aboutMenuItem");
const publicationsToggle = document.getElementById("publicationsMenuItem");
const contactToggle = document.getElementById("contactMenuItem");

// Dynamic Section & Navigation Mapping
const sections = { about, publications, contact };
const navButtons = {
  about: aboutToggle,
  publications: publicationsToggle,
  contact: contactToggle,
};

let turnstileLoaded = false;
let contactObserver = null;

function loadTurnstile() {
  if (turnstileLoaded) return;
  turnstileLoaded = true;

  if (contactObserver) {
    contactObserver.disconnect();
    contactObserver = null;
  }

  const script = document.createElement("script");
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
  refreshFormToken();
}

function showSection(requestedKey, { updateHash = true } = {}) {
  const activeKey = Object.hasOwn(sections, requestedKey)
    ? requestedKey
    : "about";

  Object.keys(sections).forEach((key) => {
    const sectionEl = sections[key];
    const btnEl = navButtons[key];
    const isActive = key === activeKey;

    if (sectionEl) {
      sectionEl.hidden = !isActive;
    }

    if (btnEl) {
      if (isActive) {
        btnEl.setAttribute("aria-current", "page");
      } else {
        btnEl.removeAttribute("aria-current");
      }
    }
  });

  if (activeKey === "contact") {
    loadTurnstile();
  }

  if (updateHash) {
    const targetUrl =
      activeKey === "about" ? window.location.pathname : `#${activeKey}`;
    const currentHash = window.location.hash;
    const desiredHash = activeKey === "about" ? "" : `#${activeKey}`;
    if (currentHash !== desiredHash) {
      window.history.pushState(null, "", targetUrl);
    }
  }
}

// Initialize contact form first so any ?status=... redirect param is processed
const hadRedirectStatus = initContactForm();

// Determine Initial Section (redirect status > URL hash > default "about")
const initialHashKey = window.location.hash.slice(1);
if (hadRedirectStatus) {
  showSection("contact", { updateHash: false });
} else if (Object.hasOwn(sections, initialHashKey)) {
  showSection(initialHashKey, { updateHash: false });
} else {
  showSection("about", { updateHash: false });
}

// Menu Event Listeners
aboutToggle?.addEventListener("click", () => showSection("about"));
publicationsToggle?.addEventListener("click", () =>
  showSection("publications"),
);
contactToggle?.addEventListener("click", () => showSection("contact"));

// Sync with browser Back/Forward and hash links
window.addEventListener("hashchange", () => {
  const hashKey = window.location.hash.slice(1) || "about";
  showSection(hashKey, { updateHash: false });
});

window.addEventListener("popstate", () => {
  const hashKey = window.location.hash.slice(1) || "about";
  showSection(hashKey, { updateHash: false });
});

// Lazy-load Turnstile if the contact section ever enters the viewport
if (contact && !turnstileLoaded) {
  contactObserver = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) {
      loadTurnstile();
    }
  });
  contactObserver.observe(contact);
}

// Boop Animation
const alvin = document.getElementById("alvin");

if (alvin) {
  alvin.addEventListener("pointerenter", () => {
    if (!prefersReducedMotion.matches) {
      alvin.classList.add("boop");
    }
  });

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

// Fire GA4 only when a real user interacts with the page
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

// WebGL2 Billiards Table Shader Background
onWindowLoad(() => {
  initBilliardsBackground({
    canvas: document.getElementById("webgl-background"),
    prefersReducedMotion,
  });
});
