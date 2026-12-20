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
  uniform vec2 uParallax; // smooth pointer parallax in [-1, 1]

  out vec4 fragColor;

  // Sin-free hashes for consistent star & cloud noise across mobile/desktop GPUs
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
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

  // 4-octave rotated fBM for sculpted cloud billows
  float fbm4(vec2 p) {
    const mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    float sum = 0.0;
    float amp = 0.52;
    for (int i = 0; i < 4; i++) {
      sum += amp * valueNoise(p);
      p = rot * p * 2.04 + vec2(13.7, 9.2);
      amp *= 0.49;
    }
    return sum;
  }

  // Crisp tiled star layer with organic twinkle & occasional 4-point glint
  vec3 starLayer(vec2 p, float scale, float density, float time, float seed) {
    vec2 gv = p * scale;
    vec2 id = floor(gv);
    vec2 f = fract(gv) - 0.5;

    float rnd = hash12(id + seed);
    if (rnd > density) return vec3(0.0);

    vec2 jitter = (hash22(id + seed * 1.7) - 0.5) * 0.72;
    vec2 d = f - jitter;
    float dist = length(d);

    float size = mix(0.028, 0.072, fract(rnd * 37.3));
    float core = smoothstep(size, 0.0, dist);
    float glow = exp(-dist * dist / (size * size * 2.4)) * 0.35;

    // Gentle twinkle
    float twinkleSpeed = mix(1.1, 3.2, fract(rnd * 91.7));
    float twinklePhase = fract(rnd * 53.1) * 6.28318;
    float twinkle = 0.68 + 0.32 * sin(time * twinkleSpeed + twinklePhase);

    // Subtle 4-point diffraction sparkle on the brightest stars
    float sparkle = 0.0;
    if (rnd < density * 0.16) {
      float sx = exp(-abs(d.x) * 34.0) * exp(-abs(d.y) * 7.5);
      float sy = exp(-abs(d.y) * 34.0) * exp(-abs(d.x) * 7.5);
      sparkle = (sx + sy) * 0.42 * twinkle;
    }

    // Natural stellar color temperature (warm champagne, crisp white, pale sapphire)
    float temp = fract(rnd * 17.9);
    vec3 starCol = mix(
      vec3(0.76, 0.87, 1.0),
      vec3(1.0, 0.91, 0.74),
      smoothstep(0.25, 0.85, temp)
    );

    float brightness = mix(0.45, 1.15, fract(rnd * 123.4));
    return starCol * (core + glow + sparkle) * twinkle * brightness;
  }

  // Sculpted cloud density field: combines broad cloud banks with billowy edges
  float sampleCloudBank(vec2 uv, float t) {
    vec2 drift = vec2(-t * 0.022, t * 0.004);
    float base = fbm4(uv * vec2(0.85, 1.45) + drift);
    float detail = fbm4(uv * vec2(2.05, 3.10) + drift * 1.65 + vec2(4.1, 2.7));
    float billow = base * 0.72 + detail * 0.28;
    // Carve clear sky openings so distinct clouds & stars breathe
    return smoothstep(0.46, 0.80, billow);
  }

  // High wispy cirrus streaks
  float sampleCirrus(vec2 uv, float t) {
    vec2 drift = vec2(-t * 0.011, 0.0);
    float warp = valueNoise(uv * vec2(0.9, 1.8) + drift);
    float wisp = fbm4(uv * vec2(0.65, 2.8) + drift + vec2(warp * 0.55, 0.0));
    return smoothstep(0.55, 0.86, wisp) * 0.55;
  }

  void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 uv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
    // Aspect-corrected sky coordinates: y in [-1, 1], x in [-aspect, aspect]
    vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / max(0.5 * uResolution.y, 1.0);
    float px = 2.0 / max(uResolution.y, 1.0);

    // 1. Nocturnal sky dome gradient (deep zenith -> twilight navy -> subtle dusk horizon)
    float skyY = clamp(uv.y - uScroll * 0.08, 0.0, 1.0);
    vec3 colZenith  = vec3(0.016, 0.032, 0.075);
    vec3 colMidSky  = vec3(0.038, 0.082, 0.168);
    vec3 colHorizon = vec3(0.085, 0.165, 0.290);
    vec3 colDuskRim = vec3(0.240, 0.175, 0.145);

    vec3 sky = mix(colHorizon, colMidSky, smoothstep(0.0, 0.52, skyY));
    sky = mix(sky, colZenith, smoothstep(0.42, 1.0, skyY));
    sky += colDuskRim * exp(-pow(skyY * 3.8, 2.0)) * (0.28 + 0.18 * uScroll);

    // 2. Analytic waxing crescent moon positioned clear of the centered cards on desktop
    float moonX = (aspect > 1.05) ? min(aspect * 0.74, 1.28) : (aspect * 0.56);
    float moonY = mix(0.60, 0.36, uScroll);
    vec2 moonPos = vec2(moonX, moonY) - uParallax * 0.035;

    vec2 toMoon = p - moonPos;
    float moonDist = length(toMoon);
    float moonRadius = (aspect > 1.05) ? 0.115 : 0.105;

    // Soft layered atmospheric lunar corona
    float haloTight = exp(-moonDist * 4.8) * 0.42;
    float haloWide  = exp(-moonDist * 1.45) * 0.20;
    vec3 moonGlowCol = vec3(0.95, 0.85, 0.65);
    vec3 haloCoolCol = vec3(0.32, 0.52, 0.82);
    sky += moonGlowCol * haloTight + haloCoolCol * haloWide;

    // Crescent disc (lit outer circle minus offset shadow circle) + faint earthshine
    float discMask = 1.0 - smoothstep(moonRadius - px * 1.6, moonRadius + px * 1.6, moonDist);
    vec2 shadowCenter = vec2(-moonRadius * 0.46, moonRadius * 0.16);
    float shadowDist = length(toMoon - shadowCenter);
    float shadowCut = smoothstep(moonRadius * 0.90 - px * 2.0, moonRadius * 0.90 + px * 2.0, shadowDist);
    float crescentMask = discMask * shadowCut;

    // Subtle lunar surface texture on the lit crescent & natural dark-side occlusion
    float maria = valueNoise(toMoon * 24.0 + vec2(2.3, 1.7)) * 0.12;
    vec3 litMoon = vec3(0.99, 0.94, 0.82) * (0.94 + maria);
    vec3 darkMoon = mix(colZenith, vec3(0.055, 0.095, 0.175), 0.35);

    // 3. Multi-layer twinkling starfield (dimmed near the moon's glare & horizon)
    vec2 starP = p - uParallax * 0.018 + vec2(0.0, uScroll * 0.12);
    float horizonFade = smoothstep(0.04, 0.38, uv.y);
    float moonGlareFade = smoothstep(moonRadius * 1.35, moonRadius * 4.5, moonDist);

    vec3 stars = vec3(0.0);
    stars += starLayer(starP, 7.5,  0.22, uTime, 11.3) * 1.0;
    stars += starLayer(starP, 14.0, 0.28, uTime, 47.9) * 0.72;
    stars += starLayer(starP, 24.0, 0.32, uTime, 83.1) * 0.44;
    stars *= horizonFade * mix(0.2, 1.0, moonGlareFade);

    // Subtle occasional shooting star high in the sky (every ~14s)
    float meteorCycle = mod(uTime, 14.0);
    if (meteorCycle < 1.15) {
      float mt = meteorCycle / 1.15;
      float seed = floor(uTime / 14.0);
      vec2 startPos = vec2(
        mix(-aspect * 0.65, aspect * 0.35, hash12(vec2(seed, 3.1))),
        mix(0.45, 0.85, hash12(vec2(seed, 7.7)))
      );
      vec2 dir = normalize(vec2(0.82, -0.34));
      vec2 head = startPos + dir * (mt * 0.95);
      vec2 rel = p - head;
      float along = dot(rel, -dir);
      float perp = length(rel + dir * clamp(along, 0.0, 0.26));
      float trail = smoothstep(0.0055, 0.0, perp) * smoothstep(0.26, 0.0, along) * step(0.0, along);
      float fadeEnv = sin(mt * 3.14159);
      stars += vec3(0.98, 0.92, 0.78) * trail * fadeEnv * 1.15;
    }

    vec3 color = sky + stars;
    color = mix(color, darkMoon, discMask * (1.0 - shadowCut) * 0.78);
    color = mix(color, litMoon, crescentMask);

    // 4. High wispy cirrus clouds (distant layer)
    vec2 cirrusUV = p * 1.15 - uParallax * 0.045 + vec2(0.0, uScroll * 0.16);
    float cirrusMask = smoothstep(-0.35, 0.85, p.y) * (1.0 - smoothstep(0.88, 1.15, p.y));
    float cirrus = sampleCirrus(cirrusUV, uTime) * cirrusMask;
    float cirrusMoonLight = exp(-moonDist * 1.35);
    vec3 cirrusCol = mix(vec3(0.14, 0.24, 0.42), vec3(0.76, 0.72, 0.64), cirrusMoonLight * 0.62);
    color = mix(color, cirrusCol, cirrus * 0.42);

    // 5. Lower sculpted cumulus cloud deck with directional moonlit silver-lining
    vec2 cloudP = p - uParallax * 0.095 + vec2(0.0, uScroll * 0.28);
    // Concentrate main cloud banks across the lower-to-mid sky with gentle upper drift
    float deckEnvelope = smoothstep(0.95, -0.25, p.y) * 0.85 + 0.22;
    float d0 = sampleCloudBank(cloudP * 1.25 + vec2(0.0, 0.35), uTime) * deckEnvelope;

    // Directional lighting sample stepped toward the moon
    vec2 toMoonDir = normalize(moonPos - p + vec2(1e-4));
    float dLight = sampleCloudBank((cloudP + toMoonDir * 0.065) * 1.25 + vec2(0.0, 0.35), uTime) * deckEnvelope;
    float rimLight = clamp((d0 - dLight) * 2.4 + 0.22, 0.0, 1.0);

    // Forward-scattering lunar silver/champagne glow on clouds near the moon
    float moonScatter = exp(-moonDist * 1.65);
    float cloudEdgeGlow = smoothstep(0.05, 0.42, d0) * (1.0 - smoothstep(0.42, 0.92, d0));

    vec3 cloudDark  = vec3(0.032, 0.062, 0.125);
    vec3 cloudMid   = vec3(0.105, 0.188, 0.335);
    vec3 cloudRim   = mix(vec3(0.44, 0.60, 0.82), vec3(0.94, 0.82, 0.58), 0.35 + 0.55 * moonScatter);

    vec3 cloudCol = mix(cloudDark, cloudMid, rimLight * 0.82);
    cloudCol += cloudRim * (rimLight * 0.32 + cloudEdgeGlow * (0.28 + 0.55 * moonScatter));

    float cloudAlpha = clamp(d0 * 0.86, 0.0, 0.88);
    color = mix(color, cloudCol, cloudAlpha);

    // Subtle foreground low-altitude mist bank near the bottom edge
    vec2 lowCloudP = p * 1.55 - uParallax * 0.14 + vec2(-uTime * 0.034, uScroll * 0.38 + 1.8);
    float lowMask = smoothstep(-0.15, -1.02, p.y);
    float lowDensity = smoothstep(0.42, 0.78, fbm4(lowCloudP * vec2(0.75, 1.4))) * lowMask;
    vec3 lowCol = mix(vec3(0.028, 0.056, 0.115), vec3(0.16, 0.26, 0.42), 0.45 + 0.4 * moonScatter);
    color = mix(color, lowCol, lowDensity * 0.65);

    // Gentle dithering to prevent 8-bit sky gradient banding
    float dither = (hash12(gl_FragCoord.xy + fract(uTime) * 29.3) - 0.5) / 255.0;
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
    console.error("Could not initialize night sky shader program.");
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
  const parallaxLocation = gl.getUniformLocation(program, "uParallax");

  const state = {
    elapsed: 6.4, // Curated starting cloud/star phase (away from meteor burst)
    scrollTarget: 0,
    scrollCurrent: 0,
    pxTarget: 0,
    pyTarget: 0,
    px: 0,
    py: 0,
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
    state.pxTarget = (e.clientX / w - 0.5) * 2.0;
    state.pyTarget = (0.5 - e.clientY / h) * 2.0;
  }

  function handlePointerLeave() {
    state.pxTarget = 0;
    state.pyTarget = 0;
  }

  window.addEventListener("scroll", handleScroll, { passive: true });
  window.addEventListener("pointermove", handlePointerMove, { passive: true });
  document.addEventListener("pointerleave", handlePointerLeave, {
    passive: true,
  });

  function drawFrame() {
    gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
    gl.uniform1f(timeLocation, state.elapsed);
    gl.uniform1f(scrollLocation, state.scrollCurrent);
    gl.uniform2f(parallaxLocation, state.px, state.py);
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

    const smoothScroll = 1.0 - Math.exp(-dt * 5.0);
    const smoothParallax = 1.0 - Math.exp(-dt * 3.5);

    state.scrollCurrent +=
      (state.scrollTarget - state.scrollCurrent) * smoothScroll;
    state.px += (state.pxTarget - state.px) * smoothParallax;
    state.py += (state.pyTarget - state.py) * smoothParallax;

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
      state.px = 0;
      state.py = 0;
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
