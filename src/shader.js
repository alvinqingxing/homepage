const VERTEX_SHADER_SOURCE = `#version 300 es
  in vec2 aPosition;
  void main() {
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER_SOURCE = `#version 300 es
  precision highp float;

  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uScroll;
  uniform vec3 uPointer; // xy in shader space, z = damped interaction energy [0..1]

  out vec4 fragColor;

  // Sin-free 2D hash for consistent precision across mobile and desktop GPUs
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
      mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  // Lightweight 3-octave fBM with slight octave rotation to avoid grid artifacts
  float fbm3(vec2 p) {
    const mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    float sum = 0.0;
    float amp = 0.54;
    for (int i = 0; i < 3; i++) {
      sum += amp * valueNoise(p);
      p = rot * p * 2.02 + vec2(11.3, 7.1);
      amp *= 0.48;
    }
    return sum;
  }

  void main() {
    float norm = 0.25 * (uResolution.x + uResolution.y);
    vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / max(norm, 1.0);

    // Slow, meditative drift coupled gently to vertical scroll
    float t = uTime * 0.065;
    vec2 scrollOffset = vec2(uScroll * 0.18, -uScroll * 0.42);
    vec2 sp = p + scrollOffset;

    // Soft pointer/touch ripple bends the silk currents locally
    vec2 toPointer = p - uPointer.xy;
    float ptrDist2 = dot(toPointer, toPointer);
    float ptrFalloff = exp(-ptrDist2 * 2.6) * uPointer.z;
    vec2 ptrWarp = toPointer * ptrFalloff * 0.32;

    // Two-stage domain warp for flowing silk drapery
    vec2 q = vec2(
      fbm3(sp * 1.15 + vec2(t * 0.65, -t * 0.42) + ptrWarp),
      fbm3(sp * 1.15 + vec2(4.7, 1.9) + vec2(-t * 0.48, t * 0.36) - ptrWarp)
    );

    vec2 r = vec2(
      fbm3(sp * 1.35 + 1.55 * q + vec2(1.7, 9.2) + vec2(t * 0.35, t * 0.22)),
      fbm3(sp * 1.35 + 1.55 * q + vec2(8.3, 2.8) + vec2(-t * 0.28, t * 0.31))
    );

    float field = fbm3(sp * 1.2 + 1.35 * r + ptrWarp * 0.7);

    // Directional silk fold wave (echoing the draped indigo silk of the Cambodia cover)
    float foldPhase = (sp.x * 1.85 - sp.y * 1.15) + (field * 4.6 + q.x * 2.1);
    float silkFold = 0.5 + 0.5 * sin(foldPhase);
    float silkRidge = pow(silkFold, 2.4);
    float silkSheen = pow(silkFold, 7.5);

    // Palette: Equatorial Twilight (midnight indigo, Prussian sapphire, cerulean, champagne gold)
    vec3 colAbyss    = vec3(0.022, 0.045, 0.095);
    vec3 colIndigo   = vec3(0.048, 0.115, 0.225);
    vec3 colPrussian = vec3(0.088, 0.225, 0.425);
    vec3 colCerulean = vec3(0.220, 0.465, 0.735);
    vec3 colAmber    = vec3(0.895, 0.715, 0.380);
    vec3 colDuskWarm = vec3(0.580, 0.335, 0.210);

    // Scroll-responsive light position: shifts gracefully from upper-right to horizon dusk
    vec2 lightPos = vec2(
      mix(0.65, -0.45, uScroll) + sin(t * 0.7) * 0.14,
      mix(0.55, -0.35, uScroll) + cos(t * 0.55) * 0.10
    );
    float lightDist = length(p - lightPos);
    float lightGlow = exp(-lightDist * lightDist * 0.72);

    // Base silk shading
    vec3 color = mix(colAbyss, colIndigo, smoothstep(0.18, 0.78, field));
    color = mix(color, colPrussian, silkRidge * (0.58 + 0.32 * lightGlow));
    color += colCerulean * silkSheen * (0.28 + 0.26 * lightGlow);

    // Warm equatorial dusk wash (strongest subtly through the middle/Books section)
    float midScrollBoost = sin(clamp(uScroll, 0.0, 1.0) * 3.14159);
    float horizonMask = smoothstep(-1.1, 0.65, -p.y + field * 0.65);
    float duskWarmth = (0.14 + 0.20 * midScrollBoost) * lightGlow * horizonMask;
    color = mix(color, color + colDuskWarm * 0.42, duskWarmth);

    // Champagne-gold caustic glints along select crests
    float causticMask = smoothstep(0.72, 0.98, silkFold) * smoothstep(0.42, 0.84, r.y);
    float goldStrength = (0.16 + 0.22 * lightGlow + 0.14 * midScrollBoost + 0.18 * ptrFalloff);
    color += colAmber * causticMask * goldStrength * 0.52;

    // Ultra-delicate gilded topographic contour lines (cartographic/editorial accent)
    float contourCoord = (field * 0.78 + r.x * 0.22) * 10.5;
    float contourFrac = abs(fract(contourCoord - 0.5) - 0.5);
    float contourWidth = max(fwidth(contourCoord), 0.0012);
    float contourLine = 1.0 - smoothstep(contourWidth * 0.75, contourWidth * 1.95, contourFrac);
    float contourMask = (0.045 + 0.095 * lightGlow + 0.12 * ptrFalloff) * smoothstep(0.25, 0.75, field);
    color = mix(color, colAmber, contourLine * contourMask);

    // Soft pointer luminous bloom
    color += mix(colCerulean, colAmber, 0.45) * ptrFalloff * 0.11;

    // Gentle framing vignette to keep foreground editorial content crisp
    float edgeLen = length(p * vec2(0.62, 0.58));
    float vignette = smoothstep(1.85, 0.28, edgeLen);
    color *= mix(0.76, 1.0, vignette);

    // Micro-dither to eliminate 8-bit banding on dark indigo gradients
    float dither = (hash12(gl_FragCoord.xy + fract(uTime) * 31.7) - 0.5) / 255.0;
    color = clamp(color + dither, 0.0, 1.0);

    fragColor = vec4(color, 1.0);
  }
`;

export function initTwilightBackground({ canvas, prefersReducedMotion }) {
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
    enableFallback();
    return;
  }

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    enableFallback();
  });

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

  const vertexShader = createShader(gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const fragmentShader = createShader(
    gl.FRAGMENT_SHADER,
    FRAGMENT_SHADER_SOURCE,
  );

  if (!vertexShader || !fragmentShader) {
    enableFallback();
    return;
  }

  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("Could not initialize twilight shader program.");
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

  const positionLocation = gl.getAttribLocation(program, "aPosition");
  if (positionLocation !== -1) {
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
  }

  const resolutionLocation = gl.getUniformLocation(program, "uResolution");
  const timeLocation = gl.getUniformLocation(program, "uTime");
  const scrollLocation = gl.getUniformLocation(program, "uScroll");
  const pointerLocation = gl.getUniformLocation(program, "uPointer");

  // Smoothly damped scroll & pointer state
  const state = {
    elapsed: 4.2, // Curated starting phase for frame 0 and reduced-motion static render
    scrollTarget: 0,
    scrollCurrent: 0,
    ptrTargetX: 0,
    ptrTargetY: 0,
    ptrX: 0,
    ptrY: 0,
    ptrEnergy: 0,
    ptrTargetEnergy: 0,
  };

  function computeScrollProgress() {
    const maxScroll = Math.max(
      document.documentElement.scrollHeight - window.innerHeight,
      1,
    );
    return Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
  }

  state.scrollTarget = computeScrollProgress();
  state.scrollCurrent = state.scrollTarget;

  function handleScroll() {
    state.scrollTarget = computeScrollProgress();
    if (prefersReducedMotion.matches) {
      state.scrollCurrent = state.scrollTarget;
      drawFrame();
    }
  }

  function handlePointerMove(e) {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    const norm = 0.25 * (w + h);
    state.ptrTargetX = (e.clientX - 0.5 * w) / Math.max(norm, 1);
    state.ptrTargetY = (0.5 * h - e.clientY) / Math.max(norm, 1);
    state.ptrTargetEnergy = 1.0;
  }

  function handlePointerLeave() {
    state.ptrTargetEnergy = 0.0;
  }

  window.addEventListener("scroll", handleScroll, { passive: true });
  window.addEventListener("pointermove", handlePointerMove, { passive: true });
  window.addEventListener("pointerdown", handlePointerMove, { passive: true });
  document.addEventListener("pointerleave", handlePointerLeave, {
    passive: true,
  });

  function drawFrame() {
    gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
    gl.uniform1f(timeLocation, state.elapsed);
    gl.uniform1f(scrollLocation, state.scrollCurrent);
    gl.uniform3f(pointerLocation, state.ptrX, state.ptrY, state.ptrEnergy);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function resizeCanvas() {
    const dprCap = window.innerWidth < 768 ? 1.0 : 1.5;
    const dpr = Math.min(window.devicePixelRatio || 1.0, dprCap);
    const targetWidth = Math.max(1, Math.floor(window.innerWidth * dpr));
    const targetHeight = Math.max(1, Math.floor(window.innerHeight * dpr));

    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      gl.viewport(0, 0, canvas.width, canvas.height);
      state.scrollTarget = computeScrollProgress();

      if (prefersReducedMotion.matches) {
        state.scrollCurrent = state.scrollTarget;
        drawFrame();
      }
    }
  }

  window.addEventListener("resize", resizeCanvas, { passive: true });
  resizeCanvas();

  let lastTimestamp = 0;

  function render(time) {
    if (document.hidden || prefersReducedMotion.matches) {
      rafId = null;
      return;
    }

    if (lastTimestamp === 0) lastTimestamp = time;
    const dt = Math.min((time - lastTimestamp) * 0.001, 0.1);
    lastTimestamp = time;

    state.elapsed += dt;

    // Frame-rate independent exponential smoothing
    const smoothScroll = 1.0 - Math.exp(-dt * 5.0);
    const smoothPtr = 1.0 - Math.exp(-dt * 4.5);
    const decayEnergy = 1.0 - Math.exp(-dt * 1.4);

    state.scrollCurrent += (state.scrollTarget - state.scrollCurrent) * smoothScroll;
    state.ptrX += (state.ptrTargetX - state.ptrX) * smoothPtr;
    state.ptrY += (state.ptrTargetY - state.ptrY) * smoothPtr;
    state.ptrEnergy += (state.ptrTargetEnergy - state.ptrEnergy) * smoothPtr;
    state.ptrTargetEnergy *= 1.0 - decayEnergy * 0.65;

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
      state.ptrEnergy = 0;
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
}
