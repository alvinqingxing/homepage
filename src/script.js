import { initContactForm, refreshFormToken } from "./contact.js";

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

// Deferred Non-Critical Fonts & Heading Font Carousel (kept out of inline <script> for strict CSP)
onWindowLoad(() => {
  const fontStyle = document.createElement("style");
  let css = `
    @font-face {
      font-family: "Patrick Hand";
      src: url("/fonts/PatrickHand.woff2") format("woff2");
      font-weight: normal;
      font-style: normal;
      font-display: swap;
    }
  `;

  if (!prefersReducedMotion.matches) {
    css += `
      @font-face {
        font-family: "Bungee Shade";
        src: url("/fonts/BungeeShade.woff2") format("woff2");
        font-weight: normal;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: "Henny Penny";
        src: url("/fonts/HennyPenny.woff2") format("woff2");
        font-weight: normal;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: "Kablammo";
        src: url("/fonts/Kablammo.woff2") format("woff2");
        font-weight: normal;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: "Monoton";
        src: url("/fonts/Monoton.woff2") format("woff2");
        font-weight: normal;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: "Rubik Moonrocks";
        src: url("/fonts/RubikMoonrocks.woff2") format("woff2");
        font-weight: normal;
        font-style: normal;
        font-display: swap;
      }
      @font-face {
        font-family: "Water Brush";
        src: url("/fonts/WaterBrush.woff2") format("woff2");
        font-weight: normal;
        font-style: normal;
        font-display: swap;
      }

      h1 {
        animation-name: font-carousel;
        animation-duration: 10s;
        animation-iteration-count: infinite;
        animation-timing-function: ease-in-out;
        animation-direction: alternate;
      }

      @keyframes font-carousel {
        0% { font-family: "Monoton", "Courier New", monospace; }
        20% { font-family: "Water Brush", "Brush Script MT", cursive; }
        40% { font-family: "Rubik Moonrocks", "Garamond", serif; }
        60% { font-family: "Kablammo", "Georgia", serif; }
        80% { font-family: "Bungee Shade", "Trebuchet MS", sans-serif; }
        100% { font-family: "Henny Penny", "Tahoma", sans-serif; }
      }
    `;
  }

  fontStyle.textContent = css;
  document.head.appendChild(fontStyle);
});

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

// Write column-major Ry(angleY) * Rx(angleX) mat3 into a Float32Array(9)
function writeRotationMatrix3(out, angleX, angleY) {
  const cx = Math.cos(angleX);
  const sx = Math.sin(angleX);
  const cy = Math.cos(angleY);
  const sy = Math.sin(angleY);

  // Column 0
  out[0] = cy;
  out[1] = 0;
  out[2] = sy;
  // Column 1
  out[3] = sx * sy;
  out[4] = cx;
  out[5] = -sx * cy;
  // Column 2
  out[6] = -cx * sy;
  out[7] = sx;
  out[8] = cx * cy;
}

// WebGL2 Distributed 3D Shapes Shader Background
onWindowLoad(() => {
  const canvas = document.getElementById("webgl-background");
  if (!canvas) return;

  let rafId = null;

  function enableFallback() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    canvas.classList.add("hidden");
    document.body.classList.add("webgl-fallback");
  }

  const gl = canvas.getContext("webgl2", {
    powerPreference: "low-power",
    preserveDrawingBuffer: false,
    alpha: false,
    depth: false,
    stencil: false,
    antialias: false,
  });

  if (!gl) {
    console.warn(
      "WebGL2 not supported or context creation failed. Triggering fallback.",
    );
    enableFallback();
    return;
  }

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    enableFallback();
  });

  const vsSource = `#version 300 es
    in vec2 position;
    void main() {
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `;

  const fsSource = `#version 300 es
    precision highp float;

    uniform vec2 uResolution;
    uniform mat3 uRotPyramid;
    uniform mat3 uRotCube;
    uniform mat3 uRotSphere;
    uniform vec2 uMouse;
    uniform float uOffset;

    out vec4 fragColor;

    float sdSphere(vec3 p, float r) { return length(p) - r; }

    float sdBox(vec3 p, vec3 b) {
      vec3 q = abs(p) - b;
      return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
    }

    float sdPyramid(vec3 p, float size, float h) {
      vec3 aP = abs(p);
      float sides = max(aP.x + p.y * (size / h) - size, aP.z + p.y * (size / h) - size);
      return max(max(sides, -p.y - 0.1), p.y - h);
    }

    float getSolidGrid(vec3 localP, float scale) {
      vec3 waves = abs(sin(localP * scale * 3.14159));
      float threshold = 0.06;
      return max(
        max(smoothstep(threshold, 0.0, waves.x), smoothstep(threshold, 0.0, waves.y)),
        smoothstep(threshold, 0.0, waves.z)
      );
    }

    float mapDistance(vec3 p) {
      float wrappedX = mod(p.x + uOffset + 5.0, 10.0) - 5.0;
      vec3 wp = vec3(wrappedX, p.y, p.z);

      float dPyramid = sdPyramid(uRotPyramid * (wp - vec3(-3.333, -0.2, 0.0)), 0.6, 0.9);
      float dCube    = sdBox(uRotCube * wp, vec3(0.6));
      float dSphere  = sdSphere(uRotSphere * (wp - vec3(3.333, 0.0, 0.0)), 0.7);

      return min(min(dPyramid, dCube), dSphere);
    }

    float evalHitGrid(vec3 p) {
      float wrappedX = mod(p.x + uOffset + 5.0, 10.0) - 5.0;
      vec3 wp = vec3(wrappedX, p.y, p.z);

      vec3 pPyramid = uRotPyramid * (wp - vec3(-3.333, -0.2, 0.0));
      vec3 pCube    = uRotCube * wp;
      vec3 pSphere  = uRotSphere * (wp - vec3(3.333, 0.0, 0.0));

      float dPyramid = sdPyramid(pPyramid, 0.6, 0.9);
      float dCube    = sdBox(pCube, vec3(0.6));
      float dSphere  = sdSphere(pSphere, 0.7);

      if (dPyramid <= dCube && dPyramid <= dSphere) return getSolidGrid(pPyramid, 2.0);
      if (dCube <= dSphere) return getSolidGrid(pCube, 2.0);
      return getSolidGrid(pSphere, 3.0);
    }

    void main() {
      vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution.xy) / uResolution.y;
      vec3 ro = vec3(0.0, 0.0, 6.0);
      vec3 rd = normalize(vec3(uv, -1.8));

      float t = 0.0;
      bool hit = false;
      vec3 hitP = vec3(0.0);

      for (int i = 0; i < 32; i++) {
        vec3 p = ro + rd * t;
        float d = mapDistance(p);
        if (d < 0.002) {
          hit = true;
          hitP = p;
          break;
        }
        t += d;
        if (t > 10.0) break;
      }

      vec3 bgColor = vec3(0.15, 0.18, 0.20);
      vec3 finalColor = bgColor;

      if (hit) {
        float finalLine = evalHitGrid(hitP);
        float distToPointer = distance(gl_FragCoord.xy, uMouse);
        float proximity = smoothstep(150.0, 40.0, distToPointer);
        vec3 targetLineColor = mix(vec3(1.0), vec3(1.0, 0.84, 0.0), proximity);
        finalColor = mix(bgColor, targetLineColor, finalLine * 0.85);
      }

      fragColor = vec4(finalColor, 1.0);
    }
  `;

  function createShader(type, source) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  const vertexShader = createShader(gl.VERTEX_SHADER, vsSource);
  const fragmentShader = createShader(gl.FRAGMENT_SHADER, fsSource);

  if (!vertexShader || !fragmentShader) {
    enableFallback();
    return;
  }

  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("Could not initialize shaders");
    enableFallback();
    return;
  }

  gl.useProgram(program);

  const positionBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([
      -1.0, -1.0, 1.0, -1.0, -1.0, 1.0, -1.0, 1.0, 1.0, -1.0, 1.0, 1.0,
    ]),
    gl.STATIC_DRAW,
  );

  const positionLocation = gl.getAttribLocation(program, "position");
  if (positionLocation !== -1) {
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
  }

  const resolutionLocation = gl.getUniformLocation(program, "uResolution");
  const rotPyramidLocation = gl.getUniformLocation(program, "uRotPyramid");
  const rotCubeLocation = gl.getUniformLocation(program, "uRotCube");
  const rotSphereLocation = gl.getUniformLocation(program, "uRotSphere");
  const mouseLocation = gl.getUniformLocation(program, "uMouse");
  const offsetLocation = gl.getUniformLocation(program, "uOffset");

  const rotPyramidMat = new Float32Array(9);
  const rotCubeMat = new Float32Array(9);
  const rotSphereMat = new Float32Array(9);

  let pointerX = -1000.0;
  let pointerY = -1000.0;
  let rotTimelineX = 0.0;
  let rotTimelineY = 0.0;
  let horizontalOffset = 0.0;
  let lastTimestamp = 0;
  let currentDpr = Math.min(window.devicePixelRatio || 1.0, 1.5);

  function drawFrame() {
    writeRotationMatrix3(
      rotPyramidMat,
      rotTimelineX * 0.4,
      rotTimelineY * 0.2,
    );
    writeRotationMatrix3(rotCubeMat, rotTimelineX * 0.3, rotTimelineY * 0.5);
    writeRotationMatrix3(rotSphereMat, rotTimelineX * 0.2, rotTimelineY * 0.4);

    gl.uniformMatrix3fv(rotPyramidLocation, false, rotPyramidMat);
    gl.uniformMatrix3fv(rotCubeLocation, false, rotCubeMat);
    gl.uniformMatrix3fv(rotSphereLocation, false, rotSphereMat);
    gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
    gl.uniform2f(mouseLocation, pointerX, pointerY);
    gl.uniform1f(offsetLocation, horizontalOffset);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function updatePointer(e) {
    pointerX = e.clientX * currentDpr;
    pointerY = (window.innerHeight - e.clientY) * currentDpr;
  }

  window.addEventListener("pointermove", updatePointer, { passive: true });

  function resizeCanvas() {
    currentDpr = Math.min(window.devicePixelRatio || 1.0, 1.5);
    const targetWidth = Math.floor(window.innerWidth * currentDpr);
    const targetHeight = Math.floor(window.innerHeight * currentDpr);

    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (prefersReducedMotion.matches) {
        drawFrame();
      }
    }
  }

  window.addEventListener("resize", resizeCanvas, { passive: true });
  resizeCanvas();

  function render(time) {
    if (document.hidden || prefersReducedMotion.matches) {
      rafId = null;
      return;
    }

    if (lastTimestamp === 0) lastTimestamp = time;
    const dt = Math.min((time - lastTimestamp) * 0.001, 0.1);
    lastTimestamp = time;

    rotTimelineX += dt * -1.0;
    rotTimelineY += dt * -1.0;
    horizontalOffset += dt * 0.4;

    drawFrame();
    rafId = requestAnimationFrame(render);
  }

  function startLoop() {
    if (rafId !== null || document.hidden || prefersReducedMotion.matches) {
      return;
    }
    lastTimestamp = 0;
    rafId = requestAnimationFrame(render);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTimestamp = 0;
    } else {
      startLoop();
    }
  });

  prefersReducedMotion.addEventListener("change", () => {
    if (prefersReducedMotion.matches) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      drawFrame();
    } else {
      startLoop();
    }
  });

  canvas.style.opacity = "1";
  if (prefersReducedMotion.matches) {
    drawFrame();
  } else {
    startLoop();
  }
});
